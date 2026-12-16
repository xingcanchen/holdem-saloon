/* A poker room: owns a Table, seats humans (clients) and AI bots, paces the game with timers.
 * The same class runs in the browser (single-player / hot-seat) and on the Node server (online). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'), require('./ai.js'));
  else root.PokerRoom = factory(root.PokerEngine, root.PokerAI);
})(typeof self !== 'undefined' ? self : this, function (Engine, AI) {
  'use strict';
  const { Table, sanitizeEvent, sanitizeSnap } = Engine;
  const SPEED = { fast: 0.55, normal: 1, slow: 1.5 };
  const ACTIONS = ['fold', 'check', 'call', 'raise', 'bet', 'allin'];
  // client fields are untyped JSON: convert only numbers/strings (Number({toString:1}) throws)
  const num = (v) => (typeof v === 'number' || typeof v === 'string' ? Number(v) : NaN);
  const text = (v) => (typeof v === 'string' ? v : '');

  class Room {
    /**
     * cfg: {id, name, seats, sb, bb, buyIn, minBuyIn, maxBuyIn, difficulty, speed, turnTime(sec, 0=off),
     *       password, autoStart, mode:'local'|'online'}
     */
    constructor(cfg) {
      this.cfg = Object.assign({
        seats: 6, sb: 50, bb: 100, difficulty: 'normal', speed: 'normal', turnTime: 0, autoStart: true, mode: 'local',
      }, cfg);
      const c = this.cfg;
      c.buyIn = c.buyIn || c.bb * 100;
      c.minBuyIn = c.minBuyIn || c.bb * 40;
      c.maxBuyIn = c.maxBuyIn || c.bb * 250;
      this.id = c.id || 'local';
      this.name = c.name || 'Table';
      this.table = new Table({ seats: c.seats, sb: c.sb, bb: c.bb, ante: c.ante || 0 });
      this.clients = new Map();
      this.started = false;
      this.closed = false;
      this.timer = null;
      this.turnTimer = null;
      this.turn = null; // {seat, deadline}
      this.botSerial = 0;
      this.hostId = null;
      this.onEmpty = null;
      this.notices = [];
      for (let i = 0; i < c.seats; i++) this.sitBot(i);
    }

    get speed() { return SPEED[this.cfg.speed] || 1; }

    // ---------------- seats ----------------
    sitBot(i) {
      const t = this.table;
      const used = new Set(t.seats.filter(Boolean).map((s) => s.avatar));
      const pool = AI.PERSONAS.filter((p) => !used.has(p.avatar));
      const list = pool.length ? pool : AI.PERSONAS;
      const per = list[Math.floor(Math.random() * list.length)];
      const profile = AI.makeProfile(per.style, this.cfg.difficulty);
      // name = western name (fallback); clients show the persona's name for their own skin
      t.sit(i, { id: 'bot' + (++this.botSerial), name: per.names.west, persona: AI.PERSONAS.indexOf(per), avatar: per.avatar, stack: this.cfg.buyIn, isBot: true, profile });
      return t.seats[i];
    }

    /** Who-reference for structured notices: clients render the name in their own skin. */
    who(s) { return s ? { name: s.name, persona: s.persona == null ? null : s.persona } : { name: '?', persona: null }; }

    clientForSeat(i) {
      for (const c of this.clients.values()) if (c.seats.includes(i)) return c;
      return null;
    }
    humanCount() { let n = 0; for (const c of this.clients.values()) n += c.seats.length + c.pending.length; return n; }
    freeSeatCount() {
      let n = 0;
      const t = this.table;
      for (let i = 0; i < t.numSeats; i++) {
        const s = t.seats[i];
        if ((!s || s.isBot) && !this.isPendingSeat(i)) n++;
      }
      return n;
    }
    isPendingSeat(i) { for (const c of this.clients.values()) if (c.pending.some((p) => p.seat === i)) return true; return false; }

    addClient(client) {
      // client: {id, name, send(msg)}
      const c = Object.assign({ seats: [], pending: [], connected: true, timeouts: 0 }, client);
      this.clients.set(c.id, c);
      if (!this.hostId) this.hostId = c.id;
      this.sendRoomInfo();
      this.sendSync(c);
      return c;
    }

    /** Seat a human player for a client. player: {name, avatar, buyIn, seat?} → seat index or -1 */
    seatHuman(clientId, player) {
      const c = this.clients.get(clientId);
      if (!c) return -1;
      const t = this.table;
      const buyIn = Math.max(this.cfg.minBuyIn, Math.min(this.cfg.maxBuyIn, Math.floor(player.buyIn || this.cfg.buyIn)));
      let seat = -1;
      const ok = (i) => (!t.seats[i] || t.seats[i].isBot) && !this.isPendingSeat(i);
      if (player.seat != null && ok(player.seat)) seat = player.seat;
      if (seat < 0) for (let i = 0; i < t.numSeats; i++) if (!t.seats[i] && ok(i)) { seat = i; break; }
      if (seat < 0) {
        // replace a bot – prefer one not in the current hand
        for (let i = 0; i < t.numSeats; i++) if (ok(i) && !t.inHandNow(i)) { seat = i; break; }
        if (seat < 0) for (let i = 0; i < t.numSeats; i++) if (ok(i)) { seat = i; break; }
      }
      if (seat < 0) return -1;
      const entry = { seat, name: player.name, avatar: player.avatar, buyIn, id: player.id || c.id + ':' + seat };
      if (t.inHandNow(seat)) {
        t.seats[seat].leaving = true;
        c.pending.push(entry);
        this.notice('joinNext', { who: { name: player.name, persona: null } });
      } else {
        this.placeHuman(c, entry);
      }
      this.sendRoomInfo();
      this.broadcastSync();
      // a started room whose humans all stood up stopped dealing (nextHand returns with no timer): restart it
      if (this.started && (t.phase === 'idle' || t.phase === 'handEnd') && !this.timer) this.tick();
      return seat;
    }

    placeHuman(c, e) {
      const old = this.table.seats[e.seat];
      if (old && old.isBot) this.notice('leave', { who: this.who(old) });
      this.table.sit(e.seat, { id: e.id, name: e.name, avatar: e.avatar, stack: e.buyIn, isBot: false });
      c.seats.push(e.seat);
      this.notice('seat', { who: { name: e.name, persona: null }, seat: e.seat + 1 });
    }

    removeClient(clientId) {
      const c = this.clients.get(clientId);
      if (!c) return 0;
      let cashOut = 0;
      for (const p of c.pending) { const s = this.table.seats[p.seat]; if (s) s.leaving = false; cashOut += p.buyIn; }
      c.pending = [];
      for (const i of c.seats.slice()) cashOut += this.releaseSeat(c, i);
      this.clients.delete(clientId);
      if (this.hostId === clientId) {
        const next = this.clients.keys().next();
        this.hostId = next.done ? null : next.value;
      }
      this.sendRoomInfo();
      if (this.humanCount() === 0 && this.cfg.mode === 'online') {
        this.close();
        if (this.onEmpty) this.onEmpty(this);
      }
      return cashOut;
    }

    /** Remove a human from a seat (cash out). Seat gets an AI replacement (now or after the hand). */
    releaseSeat(c, i) {
      const t = this.table;
      const s = t.seats[i];
      c.seats = c.seats.filter((x) => x !== i);
      if (!s) return 0;
      // the last hand still in has won, but the pot is paid a moment later: pay it now, or it is lost when the
      // seat goes to a bot or the room closes
      const live = t.live();
      if (t.inHandNow(i) && t.phase === 'streetEnd' && live.length === 1 && live[0] === i) {
        t.advance();
        this.flush();
        this.tick();
      }
      // a top-up bought during this hand is still pending: pay it back too, the seat goes to a bot
      const chips = s.stack + (s.pendingRebuy || 0);
      s.pendingRebuy = 0;
      this.notice('leave', { who: this.who(s) });
      if (t.inHandNow(i)) {
        s.stack = 0;
        s.leaving = true;
        s.isBot = false;
        s.away = true;
        // leaving folds the hand now, as the leave dialog says; a live hand could win a pot that then vanishes with the seat
        const wasTurn = t.phase === 'betting' && t.toAct === i;
        if (t.forfeit(i)) {
          this.flush();
          if (wasTurn || t.phase !== 'betting') { this.clearTurnTimer(); this.tick(); }
        }
      } else {
        this.sitBot(i);
        this.notice('botIn', { who: this.who(t.seats[i]) });
        this.broadcastSync();
      }
      return chips;
    }

    /** Between hands: apply pending joins, replace leavers, reload busted bots. */
    processSeatChanges() {
      const t = this.table;
      for (const c of this.clients.values()) {
        for (const p of c.pending) this.placeHuman(c, p);
        c.pending = [];
      }
      for (let i = 0; i < t.numSeats; i++) {
        const s = t.seats[i];
        if (!s) { this.sitBot(i); continue; }
        const owner = this.clientForSeat(i);
        if (s.leaving && !owner) { this.sitBot(i); this.notice('botIn', { who: this.who(t.seats[i]) }); continue; }
        if (s.isBot && s.stack <= 0) {
          const gone = this.who(s);
          this.sitBot(i);
          this.notice('bust', { who: gone, next: this.who(t.seats[i]) });
          continue;
        }
        if (!s.isBot && s.pendingRebuy) { s.stack += s.pendingRebuy; s.pendingRebuy = 0; s.sittingOut = false; }
        if (!s.isBot && s.stack <= 0 && !s.sittingOut) {
          s.sittingOut = true;
          if (owner) owner.send({ t: 'busted', seat: i, name: s.name });
        }
      }
      this.sendRoomInfo();
    }

    // ---------------- control ----------------
    start() {
      if (this.started || this.closed) return;
      this.started = true;
      this.sendRoomInfo();
      this.tick();
    }

    close() {
      this.closed = true;
      clearTimeout(this.timer);
      this.clearTurnTimer();
    }

    schedule(fn, ms) {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => { this.timer = null; if (!this.closed) fn(); }, Math.round(ms * this.speed));
    }

    tick() {
      if (this.closed || !this.started) return;
      const t = this.table;
      if (t.phase === 'idle' || t.phase === 'handEnd') {
        let delay = 800;
        if (t.phase === 'handEnd' && t.lastResult) delay = t.lastResult.uncontested ? 2200 : 4200;
        this.schedule(() => this.nextHand(), delay);
      } else if (t.phase === 'betting') {
        const i = t.toAct;
        const s = t.seats[i];
        if (!s) return;
        if (s.isBot) this.scheduleBot(i);
        else this.awaitHuman(i);
      } else if (t.phase === 'streetEnd') {
        this.schedule(() => { t.advance(); this.flush(); this.tick(); }, t.revealedAll ? 1500 : 950);
      }
    }

    nextHand() {
      if (this.cfg.mode === 'online' && this.humanCount() === 0) return;
      this.processSeatChanges();
      const ok = this.table.startHand();
      this.flush();
      if (!ok) { this.broadcastSync(); this.schedule(() => this.tick(), 1500); return; }
      this.tick();
    }

    scheduleBot(i) {
      const t = this.table;
      const s = t.seats[i];
      let d;
      try { d = AI.decide(t.aiContext(i), s.profile); } catch (e) { d = { type: 'fold' }; if (typeof console !== 'undefined') console.error(e); }
      const L = t.legalActions(i);
      let think = 650 + Math.random() * 900;
      if (d.type === 'raise' || d.type === 'allin') think += 500 + Math.random() * 700;
      if (d.type === 'fold' && t.street === 'preflop') think = 400 + Math.random() * 400;
      if (L && L.callAmt > L.pot * 0.6) think += 600;
      const hand = t.handNo;
      this.schedule(() => {
        if (t.handNo !== hand || t.toAct !== i || t.phase !== 'betting') return this.tick();
        if (!t.act(i, d)) t.act(i, { type: L && L.canCheck ? 'check' : 'fold' });
        this.flush();
        this.tick();
      }, think);
    }

    awaitHuman(i) {
      const t = this.table;
      const s = t.seats[i];
      const c = this.clientForSeat(i);
      if (!c || s.away || s.leaving || !c.connected) {
        // auto-play for absent players
        this.schedule(() => this.autoAct(i), 700);
        return;
      }
      if (this.turn && this.turn.seat === i && this.turn.hand === t.handNo && this.turn.street === t.street && this.turn.bet === t.currentBet) return;
      this.clearTurnTimer();
      const secs = this.cfg.turnTime;
      this.turn = { seat: i, hand: t.handNo, street: t.street, bet: t.currentBet, deadline: secs > 0 ? Date.now() + secs * 1000 : 0 };
      if (secs > 0) {
        this.turnTimer = setTimeout(() => {
          this.turnTimer = null;
          const cc = this.clientForSeat(i);
          if (cc) { cc.timeouts = (cc.timeouts || 0) + 1; if (cc.timeouts >= 2) s.away = true; }
          this.autoAct(i);
        }, secs * 1000);
        this.broadcast({ t: 'timer', seat: i, ms: secs * 1000, total: secs * 1000 });
      }
    }

    autoAct(i) {
      const t = this.table;
      if (t.phase !== 'betting' || t.toAct !== i) return this.tick();
      this.clearTurnTimer();
      const L = t.legalActions(i);
      // a seat whose player has left folds; checking it down could win a pot that then vanishes with the seat
      const owner = this.clientForSeat(i);
      t.act(i, { type: L && L.canCheck && owner ? 'check' : 'fold' });
      this.flush();
      this.tick();
    }

    clearTurnTimer() { if (this.turnTimer) clearTimeout(this.turnTimer); this.turnTimer = null; this.turn = null; }

    // ---------------- client requests ----------------
    handle(clientId, msg) {
      const c = this.clients.get(clientId);
      if (!c) return;
      const t = this.table;
      switch (msg.t) {
        case 'action': {
          const seat = num(msg.seat);
          if (!c.seats.includes(seat) || t.phase !== 'betting' || t.toAct !== seat) return;
          if (!ACTIONS.includes(msg.type)) return; // before the clock is cleared, or a bad type stops the turn clock for good
          const s = t.seats[seat];
          s.away = false; c.timeouts = 0;
          this.clearTurnTimer();
          if (t.act(seat, { type: msg.type, to: num(msg.to) })) { this.flush(); this.tick(); }
          break;
        }
        case 'start':
          if (clientId === this.hostId || this.cfg.mode === 'local') this.start();
          break;
        case 'rebuy': {
          const seat = num(msg.seat);
          if (!c.seats.includes(seat)) return;
          const s = t.seats[seat];
          const amt = Math.max(0, Math.min(Math.floor(num(msg.amount)) || 0, this.cfg.maxBuyIn - s.stack - (s.pendingRebuy || 0)));
          if (amt <= 0) { c.send({ t: 'rebuyResult', seat, amount: 0 }); return; }
          if (t.inHandNow(seat)) s.pendingRebuy = (s.pendingRebuy || 0) + amt;
          else { s.stack += amt; s.sittingOut = false; s.away = false; }
          c.send({ t: 'rebuyResult', seat, amount: amt });
          this.notice('rebuy', { who: this.who(s), amount: amt });
          this.broadcastSync();
          if (this.started && (t.phase === 'idle' || t.phase === 'handEnd') && !this.timer) this.tick();
          break;
        }
        case 'sitOut': {
          const seat = num(msg.seat);
          if (!c.seats.includes(seat)) return;
          const s = t.seats[seat];
          s.sittingOut = !!msg.value;
          if (!msg.value) { s.away = false; c.timeouts = 0; }
          this.broadcastSync();
          break;
        }
        case 'back': {
          for (const i of c.seats) if (t.seats[i]) t.seats[i].away = false;
          c.timeouts = 0;
          break;
        }
        case 'standUp': {
          const seat = num(msg.seat);
          if (!c.seats.includes(seat)) return;
          const chips = this.releaseSeat(c, seat);
          c.send({ t: 'cashOut', seat, chips });
          this.sendRoomInfo();
          break;
        }
        case 'chat': {
          const txt = text(msg.text).slice(0, 120);
          if (!txt.trim()) return;
          const seat = c.seats[0];
          const name = seat != null && t.seats[seat] ? t.seats[seat].name : c.name;
          this.broadcast({ t: 'chat', from: name, seat: seat == null ? -1 : seat, text: txt });
          break;
        }
        case 'emote': {
          const seat = c.seats[0];
          if (seat == null) return;
          this.broadcast({ t: 'emote', seat, id: text(msg.id).slice(0, 16) });
          break;
        }
        case 'sync':
          this.sendSync(c);
          break;
      }
    }

    // ---------------- messaging ----------------
    flush() {
      const evs = this.table.drain();
      if (!evs.length) return;
      const t = this.table;
      for (const c of this.clients.values()) {
        if (!c.connected) continue;
        const events = evs.map((ev) => sanitizeEvent(ev, c.seats));
        const legal = c.seats.includes(t.toAct) ? t.legalActions(t.toAct) : null;
        c.send({ t: 'batch', events, legal, me: c.seats.slice() });
      }
    }

    /** Structured notice {kind, p}; the client words it for its skin. */
    notice(kind, p) {
      this.broadcast({ t: 'notice', kind, p: p || {} });
    }

    broadcast(msg) {
      for (const c of this.clients.values()) if (c.connected) c.send(msg);
    }

    sendSync(c) {
      const t = this.table;
      const snap = sanitizeSnap(t.snapshot(), c.seats);
      const legal = c.seats.includes(t.toAct) ? t.legalActions(t.toAct) : null;
      c.send({ t: 'sync', snap, legal, me: c.seats.slice(), turn: this.turn && this.turn.deadline ? { seat: this.turn.seat, ms: this.turn.deadline - Date.now(), total: this.cfg.turnTime * 1000 } : null });
    }
    broadcastSync() { for (const c of this.clients.values()) if (c.connected) this.sendSync(c); }

    info() {
      const c = this.cfg;
      const humans = [];
      for (const cl of this.clients.values()) {
        humans.push({ id: cl.id, name: cl.name, seats: cl.seats.slice(), pending: cl.pending.map((p) => p.seat), connected: cl.connected, host: cl.id === this.hostId });
      }
      return {
        id: this.id, name: this.name, seats: c.seats, sb: c.sb, bb: c.bb, buyIn: c.buyIn, minBuyIn: c.minBuyIn, maxBuyIn: c.maxBuyIn,
        difficulty: c.difficulty, speed: c.speed, turnTime: c.turnTime, hasPassword: !!c.password, mode: c.mode,
        started: this.started, hostId: this.hostId, humans, humanCount: this.humanCount(), freeSeats: this.freeSeatCount(), handNo: this.table.handNo,
      };
    }
    sendRoomInfo() { this.broadcast({ t: 'room', info: this.info() }); }
  }

  return { Room };
});
