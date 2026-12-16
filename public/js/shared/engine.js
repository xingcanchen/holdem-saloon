/* No-Limit Texas Hold'em table state machine (standard rules: blinds, heads-up rules, min-raise,
 * short all-in non-reopening, uncalled-bet return, side pots, split pots, odd chips).
 * Shared between browser (window.PokerEngine) and Node (require). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./cards.js'));
  else root.PokerEngine = factory(root.PokerCards);
})(typeof self !== 'undefined' ? self : this, function (Cards) {
  'use strict';

  function randomInt(n) {
    const c = typeof globalThis !== 'undefined' ? globalThis.crypto : null;
    if (c && c.getRandomValues) {
      const buf = new Uint32Array(1);
      const lim = Math.floor(0x100000000 / n) * n;
      let x;
      do { c.getRandomValues(buf); x = buf[0]; } while (x >= lim);
      return x % n;
    }
    return Math.floor(Math.random() * n);
  }

  function shuffledDeck() {
    const d = [];
    for (let i = 0; i < 52; i++) d.push(i);
    for (let i = 51; i > 0; i--) {
      const j = randomInt(i + 1);
      const t = d[i]; d[i] = d[j]; d[j] = t;
    }
    return d;
  }

  const STREETS = ['preflop', 'flop', 'turn', 'river'];
  const STREET_CN = { preflop: '翻牌前', flop: '翻牌', turn: '转牌', river: '河牌' };

  function handFields() {
    return {
      inHand: false, cards: [], folded: false, allIn: false,
      bet: 0, total: 0, acted: false, facedBet: 0, lastAction: null, revealed: false, won: 0,
    };
  }

  class Table {
    constructor(opts) {
      this.numSeats = opts.seats;
      this.sb = opts.sb;
      this.bb = opts.bb;
      this.ante = opts.ante || 0;
      this.seats = new Array(this.numSeats).fill(null);
      this.button = -1;
      this.sbSeat = -1;
      this.bbSeat = -1;
      this.handNo = 0;
      this.phase = 'idle'; // idle | betting | streetEnd | handEnd
      this.street = null;
      this.board = [];
      this.deck = [];
      this.currentBet = 0;
      this.minRaise = 0;
      this.toAct = -1;
      this.lastAggressor = -1;
      this.preflopAggressor = -1;
      this.raisesThisStreet = 0;
      this.events = [];
      this.history = []; // {seat, street, type, to}
      this.lastResult = null;
      this.revealedAll = false;
    }

    // ---------- seating ----------
    sit(i, p) {
      this.seats[i] = Object.assign({
        id: p.id, name: p.name, avatar: p.avatar, stack: p.stack, isBot: !!p.isBot,
        persona: p.persona == null ? null : p.persona,
        profile: p.profile || null, sittingOut: !!p.sittingOut, away: false, leaving: false,
      }, handFields());
    }
    stand(i) { this.seats[i] = null; }
    inHandNow(i) { const s = this.seats[i]; return !!(s && s.inHand && this.phase !== 'idle' && this.phase !== 'handEnd'); }

    // ---------- helpers ----------
    emit(ev) { ev.snap = this.snapshot(); this.events.push(ev); }
    drain() { const e = this.events; this.events = []; return e; }
    live() { return this.seats.map((s, i) => i).filter((i) => this.seats[i] && this.seats[i].inHand && !this.seats[i].folded); }
    canActList() { return this.live().filter((i) => !this.seats[i].allIn); }
    nextIdx(from, pred) {
      for (let k = 1; k <= this.numSeats; k++) {
        const i = (from + k) % this.numSeats;
        if (pred(i)) return i;
      }
      return -1;
    }
    totalPot() { let t = 0; for (const s of this.seats) if (s) t += s.total; return t; }

    // ---------- hand lifecycle ----------
    eligible(i) { const s = this.seats[i]; return !!(s && s.stack > 0 && !s.sittingOut && !s.leaving); }

    startHand() {
      const elig = [];
      for (let i = 0; i < this.numSeats; i++) if (this.eligible(i)) elig.push(i);
      if (elig.length < 2) return false;
      this.handNo++;
      for (const s of this.seats) if (s) Object.assign(s, handFields());
      for (const i of elig) this.seats[i].inHand = true;

      this.button = this.button < 0 ? elig[randomInt(elig.length)] : this.nextIdx(this.button, (i) => this.seats[i] && this.seats[i].inHand);
      const headsUp = elig.length === 2;
      const inH = (i) => this.seats[i] && this.seats[i].inHand;
      this.sbSeat = headsUp ? this.button : this.nextIdx(this.button, inH);
      this.bbSeat = this.nextIdx(this.sbSeat, inH);
      this.deck = shuffledDeck();
      this.board = [];
      this.street = 'preflop';
      this.history = [];
      this.lastResult = null;
      this.revealedAll = false;
      this.lastAggressor = -1;
      this.preflopAggressor = -1;
      this.raisesThisStreet = 0;
      this.phase = 'betting';
      this.toAct = -1;

      this.emit({ type: 'handStart', handNo: this.handNo, button: this.button, sbSeat: this.sbSeat, bbSeat: this.bbSeat, sb: this.sb, bb: this.bb });

      if (this.ante > 0) {
        for (const i of elig) {
          const s = this.seats[i], a = Math.min(this.ante, s.stack);
          s.stack -= a; s.total += a;
          if (s.stack === 0) s.allIn = true;
        }
        this.emit({ type: 'ante', amount: this.ante });
      }
      this.postBlind(this.sbSeat, this.sb, 'sb');
      this.postBlind(this.bbSeat, this.bb, 'bb');
      this.currentBet = this.bb;
      this.minRaise = this.bb;

      // deal two rounds starting left of the button (SB)
      const order = [];
      let i = this.sbSeat;
      for (let k = 0; k < elig.length; k++) { order.push(i); i = this.nextIdx(i, inH); }
      for (let r = 0; r < 2; r++) for (const j of order) this.seats[j].cards.push(this.deck.pop());
      this.emit({ type: 'dealHole', order, cards: Object.fromEntries(order.map((j) => [j, this.seats[j].cards.slice()])) });

      this.toAct = this.bbSeat;
      this.advanceTurn(this.bbSeat, true);
      return true;
    }

    postBlind(i, amt, kind) {
      const s = this.seats[i];
      const a = Math.min(amt, s.stack);
      s.stack -= a; s.bet += a; s.total += a;
      if (s.stack === 0) s.allIn = true;
      s.lastAction = kind === 'sb' ? '小盲' : '大盲';
      this.emit({ type: 'blind', seat: i, kind, amount: a });
    }

    legalActions(i) {
      const s = this.seats[i];
      if (!s || this.phase !== 'betting' || this.toAct !== i) return null;
      const toCall = Math.max(0, this.currentBet - s.bet);
      const callAmt = Math.min(toCall, s.stack);
      const othersCanAct = this.canActList().filter((j) => j !== i).length;
      const maxTo = s.bet + s.stack;
      const reopened = !s.acted || this.currentBet - s.facedBet >= this.minRaise;
      const canRaise = s.stack > toCall && othersCanAct > 0 && reopened;
      const minTo = Math.min(this.currentBet + this.minRaise, maxTo);
      return {
        seat: i, toCall, callAmt, canCheck: toCall === 0, canRaise, minTo, maxTo,
        isBet: this.currentBet === 0, currentBet: this.currentBet, myBet: s.bet, stack: s.stack,
        pot: this.totalPot(), bb: this.bb,
      };
    }

    /** action: {type:'fold'|'check'|'call'|'raise'|'allin', to?:number} ; returns true if accepted */
    act(i, action) {
      const L = this.legalActions(i);
      if (!L) return false;
      const s = this.seats[i];
      let type = action.type;
      let to = Math.floor(Number(action.to) || 0);
      if (type === 'bet') type = 'raise';
      if (type === 'check' && !L.canCheck) type = L.toCall > 0 ? 'fold' : 'check';
      if (type === 'raise' && !L.canRaise) type = L.toCall > 0 ? 'call' : 'check';
      if (type === 'allin') {
        if (L.canRaise && L.maxTo > this.currentBet) { type = 'raise'; to = L.maxTo; }
        else type = L.toCall > 0 ? 'call' : 'check';
      }
      if (type === 'call' && L.toCall === 0) type = 'check';

      let label, amount = 0, evType = type;
      const prevBet = this.currentBet;
      if (type === 'fold') {
        s.folded = true; label = '弃牌';
      } else if (type === 'check') {
        label = '过牌';
      } else if (type === 'call') {
        amount = L.callAmt;
        s.stack -= amount; s.bet += amount; s.total += amount;
        if (s.stack === 0) { s.allIn = true; label = '全下'; evType = 'allin'; } else label = '跟注';
      } else if (type === 'raise') {
        to = Math.max(L.minTo, Math.min(to, L.maxTo));
        amount = to - s.bet;
        s.stack -= amount; s.bet = to; s.total += amount;
        const raiseSize = to - this.currentBet;
        if (raiseSize >= this.minRaise) this.minRaise = raiseSize; // full raise
        this.currentBet = Math.max(this.currentBet, to);
        this.lastAggressor = i;
        if (this.street === 'preflop') this.preflopAggressor = i;
        this.raisesThisStreet++;
        evType = prevBet === 0 ? 'bet' : 'raise';
        label = prevBet === 0 ? '下注' : '加注';
        if (s.stack === 0) { s.allIn = true; label = '全下'; evType = 'allin'; }
      } else return false;

      s.acted = true;
      s.facedBet = this.currentBet;
      s.lastAction = label;
      this.history.push({ seat: i, street: this.street, type: evType, to: s.bet, amount });
      this.emit({ type: 'action', seat: i, action: evType, label, amount, to: s.bet, stack: s.stack });
      this.advanceTurn(i, false);
      return true;
    }

    /** A player leaving mid-hand gives the hand up now, also out of turn and when all-in (an all-in hand gets no
     *  turn to fold at). Not when it is the last hand still in: that one has already won. Returns true if folded. */
    forfeit(i) {
      const s = this.seats[i];
      if (!this.inHandNow(i) || s.folded || this.live().length <= 1) return false;
      if (this.phase === 'betting' && this.toAct === i) return this.act(i, { type: 'fold' });
      s.folded = true;
      s.lastAction = '弃牌';
      this.history.push({ seat: i, street: this.street, type: 'fold', to: s.bet, amount: 0 });
      this.emit({ type: 'action', seat: i, action: 'fold', label: '弃牌', amount: 0, to: s.bet, stack: s.stack });
      if (this.phase === 'betting' && this.live().length <= 1) this.endBettingRound();
      return true;
    }

    needsAction(j) {
      const s = this.seats[j];
      return s && s.inHand && !s.folded && !s.allIn && (!s.acted || s.bet < this.currentBet);
    }

    advanceTurn(from, initial) {
      const live = this.live();
      if (live.length <= 1) { this.endBettingRound(); return; }
      const canAct = live.filter((j) => !this.seats[j].allIn);
      let complete;
      if (canAct.length === 0) complete = true;
      // only one player can still act: he only needs to act when facing a bet
      else if (canAct.length === 1) complete = this.seats[canAct[0]].bet >= this.currentBet;
      else complete = canAct.every((j) => !this.needsAction(j));
      if (complete) { this.endBettingRound(); return; }
      const nxt = this.nextIdx(from, (j) => this.needsAction(j));
      if (nxt < 0) { this.endBettingRound(); return; }
      this.toAct = nxt;
      this.emit({ type: 'turn', seat: nxt, street: this.street });
    }

    endBettingRound() {
      this.toAct = -1;
      this.phase = 'streetEnd';
    }

    /** Return uncalled part of the largest bet this street. */
    returnUncalled() {
      // Only a hand still in gets its uncalled bet back: a folded hand's bet stays in the pot. In normal play the
      // top bet is never folded; a player who leaves mid-hand folds out of turn (forfeit) and can hold it, and
      // returning it to their empty seat would lose it.
      let top = -1, topBet = 0, second = 0;
      this.seats.forEach((s, i) => { if (s && s.inHand && !s.folded && s.bet > topBet) { topBet = s.bet; top = i; } });
      this.seats.forEach((s, i) => { if (s && s.inHand && i !== top && s.bet > second) second = s.bet; });
      if (top >= 0 && topBet > second) {
        const s = this.seats[top], back = topBet - second;
        s.bet -= back; s.total -= back; s.stack += back;
        if (s.stack > 0) s.allIn = false;
        return { seat: top, amount: back };
      }
      return null;
    }

    computePots(useCollectedOnly) {
      const remaining = this.seats.map((s) => (s && s.inHand ? (useCollectedOnly ? s.total - s.bet : s.total) : 0));
      const pots = [];
      for (let guard = 0; guard < 20; guard++) {
        const liveWith = [];
        for (let i = 0; i < this.numSeats; i++) {
          const s = this.seats[i];
          if (s && s.inHand && !s.folded && remaining[i] > 0) liveWith.push(i);
        }
        const leftover = remaining.reduce((a, b) => a + b, 0);
        if (leftover === 0) break;
        if (liveWith.length === 0) {
          if (pots.length) pots[pots.length - 1].amount += leftover; else pots.push({ amount: leftover, eligible: this.live() });
          break;
        }
        const level = Math.min(...liveWith.map((i) => remaining[i]));
        let amount = 0;
        for (let i = 0; i < this.numSeats; i++) {
          const take = Math.min(remaining[i], level);
          amount += take; remaining[i] -= take;
        }
        const prev = pots[pots.length - 1];
        if (prev && prev.eligible.join() === liveWith.join()) prev.amount += amount;
        else pots.push({ amount, eligible: liveWith });
      }
      return pots;
    }

    /** Called by the runner after a betting round has ended (phase === 'streetEnd'). */
    advance() {
      if (this.phase !== 'streetEnd') return;
      const returned = this.returnUncalled();
      for (const s of this.seats) if (s) s.bet = 0;
      this.emit({ type: 'collect', returned, pots: this.computePots(false) });

      const live = this.live();
      if (live.length === 1) { this.awardUncontested(live[0]); return; }

      const canAct = live.filter((j) => !this.seats[j].allIn);
      if (this.street === 'river') { this.showdown(); return; }

      if (canAct.length <= 1 && !this.revealedAll) {
        this.revealedAll = true;
        for (const j of live) this.seats[j].revealed = true;
        this.emit({ type: 'reveal', hands: live.map((j) => ({ seat: j, cards: this.seats[j].cards.slice() })), runout: true });
      }

      const nextStreet = STREETS[STREETS.indexOf(this.street) + 1];
      this.deck.pop(); // burn
      const n = nextStreet === 'flop' ? 3 : 1;
      const newCards = [];
      for (let k = 0; k < n; k++) newCards.push(this.deck.pop());
      this.board.push(...newCards);
      this.street = nextStreet;
      this.currentBet = 0;
      this.minRaise = this.bb;
      this.raisesThisStreet = 0;
      this.lastAggressor = -1;
      for (const s of this.seats) if (s && s.inHand) {
        s.acted = false; s.facedBet = 0;
        if (!s.folded && !s.allIn) s.lastAction = null;
      }
      this.emit({ type: 'board', street: nextStreet, cards: newCards, board: this.board.slice() });

      if (canAct.length <= 1) { this.phase = 'streetEnd'; return; } // keep running out
      this.phase = 'betting';
      const first = this.nextIdx(this.button, (j) => this.needsAction(j));
      this.toAct = first;
      this.emit({ type: 'turn', seat: first, street: this.street });
    }

    awardUncontested(w) {
      const amount = this.totalPot();
      const s = this.seats[w];
      s.stack += amount; s.won = amount;
      for (const x of this.seats) if (x) x.total = 0;
      this.lastResult = { uncontested: true, pots: [{ amount, winners: [{ seat: w, amount }], handName: null }] };
      this.emit({ type: 'win', uncontested: true, pots: this.lastResult.pots });
      this.finishHand();
    }

    showdown() {
      const live = this.live();
      const scores = {};
      const hands = [];
      for (const j of live) {
        const s = this.seats[j];
        const all = s.cards.concat(this.board);
        const best = Cards.bestFive(all);
        scores[j] = best.score;
        hands.push({ seat: j, cards: s.cards.slice(), score: best.score, name: Cards.handName(best.score), best: best.cards });
        s.revealed = true;
      }
      this.emit({ type: 'reveal', hands, runout: false });

      const pots = this.computePots(false);
      const result = [];
      for (const pot of pots) {
        let bestScore = -1;
        for (const j of pot.eligible) bestScore = Math.max(bestScore, scores[j]);
        let winners = pot.eligible.filter((j) => scores[j] === bestScore);
        // order winners clockwise from the button (odd chip goes to first left of button)
        winners.sort((a, b) => ((a - this.button - 1 + this.numSeats) % this.numSeats) - ((b - this.button - 1 + this.numSeats) % this.numSeats));
        const share = Math.floor(pot.amount / winners.length);
        let odd = pot.amount - share * winners.length;
        const ws = winners.map((j) => {
          const amt = share + (odd > 0 ? 1 : 0);
          if (odd > 0) odd--;
          this.seats[j].stack += amt; this.seats[j].won += amt;
          return { seat: j, amount: amt };
        });
        const h = hands.find((x) => x.seat === winners[0]);
        result.push({ amount: pot.amount, eligible: pot.eligible, winners: ws, handName: h.name, best: h.best });
      }
      for (const x of this.seats) if (x) x.total = 0;
      this.lastResult = { uncontested: false, pots: result, hands };
      this.emit({ type: 'win', uncontested: false, pots: result, hands });
      this.finishHand();
    }

    finishHand() {
      this.phase = 'handEnd';
      this.toAct = -1;
      this.emit({ type: 'handEnd', handNo: this.handNo });
    }

    // ---------- views ----------
    /** Full (unsanitized) snapshot – sanitized per viewer by sanitizeSnap(). */
    snapshot() {
      return {
        handNo: this.handNo, phase: this.phase, street: this.street, board: this.board.slice(),
        button: this.button, sbSeat: this.sbSeat, bbSeat: this.bbSeat, toAct: this.toAct,
        sb: this.sb, bb: this.bb, currentBet: this.currentBet,
        pot: this.totalPot(), pots: this.computePots(true),
        seats: this.seats.map((s) => s && {
          id: s.id, name: s.name, avatar: s.avatar, stack: s.stack, isBot: s.isBot, persona: s.persona,
          style: s.profile ? s.profile.style : null, sittingOut: s.sittingOut, away: s.away,
          inHand: s.inHand, folded: s.folded, allIn: s.allIn, bet: s.bet, lastAction: s.lastAction,
          cards: s.cards.slice(), revealed: s.revealed, won: s.won,
        }),
      };
    }

    /** Context for AI decisions */
    aiContext(i) {
      const s = this.seats[i];
      const L = this.legalActions(i);
      const live = this.live();
      const inHandOrder = [];
      let k = this.button;
      for (let n = 0; n < this.numSeats; n++) { k = (k + 1) % this.numSeats; if (this.seats[k] && this.seats[k].inHand) inHandOrder.push(k); }
      const pos = inHandOrder.indexOf(i);
      const opp = live.filter((j) => j !== i).map((j) => {
        const acts = this.history.filter((h) => h.seat === j);
        const pfRaises = acts.filter((h) => h.street === 'preflop' && (h.type === 'raise' || h.type === 'bet' || (h.type === 'allin' && h.to > this.bb))).length;
        const pfCalls = acts.filter((h) => h.street === 'preflop' && h.type === 'call').length;
        const postAggr = acts.filter((h) => h.street !== 'preflop' && (h.type === 'raise' || h.type === 'bet' || h.type === 'allin')).length;
        return { seat: j, stack: this.seats[j].stack, allIn: this.seats[j].allIn, pfRaises, pfCalls, postAggr };
      });
      return {
        seat: i, hole: s.cards.slice(), board: this.board.slice(), street: this.street, legal: L,
        pot: this.totalPot(), bb: this.bb, sb: this.sb, stack: s.stack, myBet: s.bet,
        players: inHandOrder.length, position: inHandOrder.length > 1 ? pos / (inHandOrder.length - 1) : 1,
        isButton: i === this.button, isBB: i === this.bbSeat, isSB: i === this.sbSeat,
        opponents: opp, raisesThisStreet: this.raisesThisStreet,
        iAmPreflopAggressor: this.preflopAggressor === i, iAmLastAggressor: this.lastAggressor === i,
        currentBet: this.currentBet, history: this.history.slice(),
      };
    }
  }

  /** Strip hidden information for a viewer. viewerSeats: array of seat indices the viewer may see. */
  function sanitizeSnap(snap, viewerSeats) {
    if (!snap) return snap;
    const vs = new Set(viewerSeats || []);
    const out = Object.assign({}, snap);
    out.seats = snap.seats.map((s, i) => {
      if (!s) return null;
      const c = Object.assign({}, s);
      if (!(vs.has(i) || s.revealed)) c.cards = s.inHand && !s.folded ? s.cards.map(() => -1) : [];
      if (s.folded && !vs.has(i)) c.cards = [];
      return c;
    });
    return out;
  }

  function sanitizeEvent(ev, viewerSeats) {
    const vs = new Set(viewerSeats || []);
    const out = Object.assign({}, ev);
    if (ev.type === 'dealHole') {
      out.cards = {};
      for (const k of Object.keys(ev.cards)) out.cards[k] = vs.has(Number(k)) ? ev.cards[k] : ev.cards[k].map(() => -1);
    }
    if (ev.snap) out.snap = sanitizeSnap(ev.snap, viewerSeats);
    return out;
  }

  return { Table, sanitizeSnap, sanitizeEvent, shuffledDeck, randomInt, STREET_CN };
});
