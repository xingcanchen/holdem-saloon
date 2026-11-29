/* Table renderer: seats, dealer, board, chips, animations and the hero action panel.
 * Every word goes through T()/M() and names through Skins.nameOf(), so the table reads in the active skin. */
(function () {
  'use strict';
  const { $, el, esc, sleep, clamp } = U;
  const C = PokerCards;

  const SLOTS = [
    { x: 800, y: 772 }, { x: 405, y: 652 }, { x: 168, y: 540 }, { x: 168, y: 312 }, { x: 440, y: 150 },
    { x: 1160, y: 150 }, { x: 1432, y: 312 }, { x: 1432, y: 540 }, { x: 1195, y: 652 },
  ];
  const BETS = [
    { x: 800, y: 572 }, { x: 545, y: 578 }, { x: 345, y: 520 }, { x: 345, y: 352 }, { x: 545, y: 262 },
    { x: 1055, y: 262 }, { x: 1255, y: 352 }, { x: 1255, y: 520 }, { x: 1055, y: 578 },
  ];
  const DBTN = [
    { x: 690, y: 700 }, { x: 482, y: 600 }, { x: 270, y: 590 }, { x: 270, y: 280 }, { x: 545, y: 205 },
    { x: 1055, y: 205 }, { x: 1330, y: 280 }, { x: 1330, y: 590 }, { x: 1118, y: 600 },
  ];
  const LAYOUT = {
    2: [0, 4], 3: [0, 3, 6], 4: [0, 2, 4, 7], 5: [0, 2, 4, 5, 7], 6: [0, 1, 3, 4, 6, 8],
    7: [0, 1, 3, 4, 5, 6, 8], 8: [0, 1, 2, 3, 5, 6, 7, 8], 9: [0, 1, 2, 3, 4, 5, 6, 7, 8],
  };
  const DEAL_FROM = { x: 800, y: 262 };
  const POT = { x: 800, y: 350 };
  const boardPos = (k) => ({ x: 800 + (k - 2) * 88, y: 442 });

  // chip denominations → colour per skin (clay saloon chips vs neon-ring credits)
  const CHIP_COLORS = {
    west: [[100000, '#6e1424'], [25000, '#24427a'], [5000, '#a8572a'], [1000, '#d6a93c'], [500, '#5b3270'],
      [100, '#1e1b18'], [25, '#2f6b3a'], [5, '#a8322a'], [1, '#ece3cf']],
    neon: [[100000, '#ffffff'], [25000, '#ff3fa4'], [5000, '#ff7a2f'], [1000, '#ffd23e'], [500, '#b04bff'],
      [100, '#3ee6ff'], [25, '#39ff88'], [5, '#ff3b6b'], [1, '#9aa7b8']],
  };
  // engine action labels → neutral keys
  const ACT_KEY = { '弃牌': 'fold', '过牌': 'check', '跟注': 'call', '下注': 'bet', '加注': 'raise', '全下': 'allin', '小盲': 'sb', '大盲': 'bb' };

  function chipBreakdown(amount, max = 7) {
    const out = [];
    let a = amount;
    const list = CHIP_COLORS[Skins.skin()] || CHIP_COLORS.west;
    for (const [v, col] of list) {
      while (a >= v && out.length < max) { out.push(col); a -= v; }
    }
    if (!out.length && amount > 0) out.push(list[list.length - 1][1]);
    return out.reverse();
  }
  function chipStack(amount, max) {
    const s = el('div', 'chipstack');
    chipBreakdown(amount, max).forEach((col, i) => {
      const c = el('i', 'chip');
      c.style.setProperty('--c', col);
      c.style.bottom = i * 4 + 'px';
      s.appendChild(c);
    });
    return s;
  }

  function cardEl(c, cls) {
    const e = el('div', 'card ' + (cls || ''));
    if (c == null || c < 0) { e.classList.add('back'); return e; }
    const r = c >> 2, s = c & 3;
    e.classList.add('s' + s);
    if (s === 1 || s === 2) e.classList.add('red');
    const rank = C.RANK_LABEL[r], suit = C.SUIT_SYMBOLS[s];
    e.dataset.card = c;
    e.innerHTML = `<div class="cr"><b>${rank}</b><i>${suit}</i></div><div class="cs">${suit}</div>`;
    return e;
  }

  const name = (s) => Skins.nameOf(s);
  const M = (n) => TX.M(n);

  class TableUI {
    constructor(stage, hooks) {
      this.stage = stage;
      this.hooks = hooks;
      this.numSeats = 0;
      this.hero = 0;
      this.mySeats = [];
      this.hotseat = false;
      this.focusSeat = -1;
      this.snap = null;
      this.legal = null;
      this.queue = [];
      this.playing = false;
      this.seatEls = [];
      this.betEls = [];
      this.speed = 1;
      this.build();
    }

    // ---------------- static DOM ----------------
    build() {
      const s = this.stage;
      s.innerHTML = `
        <div class="table-wrap"><div class="rail"><div class="rail-light"></div></div><div class="felt"><div class="felt-inner"></div>
          <div class="felt-logo"><img class="skin-emblem" alt=""><span class="felt-title"></span></div></div></div>
        <div class="dealer"><div class="dealer-glow"></div><img class="dealer-img" alt="dealer"><div class="dealer-name"></div></div>
        <div class="bubble"></div>
        <div class="board"></div>
        <div class="pot"><div class="pot-chips"></div><div class="pot-label"><span class="pot-t"></span> <b>0</b></div><div class="side-pots"></div></div>
        <div class="seats"></div><div class="bets"></div>
        <div class="dbtn"><span>D</span></div>
        <div class="fx"></div>
        <div class="hero-hand"><div class="hh-name"></div><div class="hh-eq"></div></div>
        <div class="focus-hand"><div class="fh-title"></div><div class="fh-cards"></div><div class="fh-name"></div></div>
        <div class="banner"><div class="banner-title"></div><div class="banner-sub"></div></div>
        <div class="center-msg"></div>
        <div class="pass-screen"><div class="pass-box"><div class="pass-title"></div><div class="pass-sub"></div><button class="btn gold pass-btn"></button></div></div>
        <div class="action-panel">
          <div class="ap-row ap-presets"></div>
          <div class="ap-row ap-slider"><button class="sl-minus">−</button><input type="range" class="raise-range"><button class="sl-plus">+</button><input type="number" class="raise-input"></div>
          <div class="ap-row ap-main">
            <button class="btn act-fold"></button>
            <button class="btn act-call"></button>
            <button class="btn act-raise gold"></button>
          </div>
        </div>
        <div class="pre-actions">
          <label><input type="checkbox" class="pa-cf"> <span class="pa-cf-t"></span></label>
          <label><input type="checkbox" class="pa-call"> <span class="pa-call-t"></span></label>
        </div>
        <div class="log-box"><div class="log-lines"></div><form class="chat-form"><input class="chat-input" maxlength="80"><div class="emotes"></div></form></div>`;
      this.$ = (q) => $(q, s);
      const board = this.$('.board');
      for (let k = 0; k < 5; k++) {
        const slot = el('div', 'board-slot');
        const p = boardPos(k);
        slot.style.left = p.x + 'px'; slot.style.top = p.y + 'px';
        board.appendChild(slot);
      }
      this.bindActions();
      this.$('.chat-form').onsubmit = (e) => {
        e.preventDefault();
        const inp = this.$('.chat-input');
        if (inp.value.trim() && this.hooks.onChat) this.hooks.onChat(inp.value.trim());
        inp.value = '';
      };
      this.$('.pass-btn').onclick = () => this.unlockFocus();
      this.applySkin();
    }

    /** Re-word the static parts of the table for the active skin. */
    applySkin() {
      const sk = Skins.SKINS[Skins.skin()];
      this.$('.felt-logo img').src = sk.emblem;
      this.$('.felt-title').textContent = T('felt.title');
      this.$('.pot-t').textContent = T('pot.label');
      this.$('.pass-sub').textContent = T('pass.sub');
      this.$('.pa-cf-t').textContent = T('pa.cf');
      this.$('.pa-call-t').textContent = T('pa.call');
      this.$('.chat-input').placeholder = T('chat.ph');
      const em = this.$('.emotes');
      em.innerHTML = '';
      T('emotes').split('|').forEach((label, i) => {
        const b = el('button', 'emote', esc(label)); b.type = 'button';
        b.onclick = () => this.hooks.onEmote && this.hooks.onEmote('e' + i);
        em.appendChild(b);
      });
      if (this.snap) this.render(this.snap);
    }

    setDealer(d) {
      const img = this.$('.dealer-img');
      img.src = d.img;
      this.$('.dealer-name').textContent = d.name;
      this.dealer = d;
    }

    setOnline(on) { this.stage.classList.toggle('online', !!on); }

    configure({ numSeats, mySeats, hotseat }) {
      const changed = numSeats !== this.numSeats;
      this.numSeats = numSeats;
      this.mySeats = mySeats || [];
      this.hotseat = !!hotseat;
      this.hero = this.mySeats.length ? this.mySeats[0] : 0;
      if (changed || !this.seatEls.length) this.buildSeats();
      else this.positionSeats();
    }

    slotOf(seat) {
      const lay = LAYOUT[this.numSeats] || LAYOUT[9];
      const d = (seat - this.hero + this.numSeats) % this.numSeats;
      return lay[d];
    }
    seatPos(seat) { return SLOTS[this.slotOf(seat)]; }
    betPos(seat) { return BETS[this.slotOf(seat)]; }

    buildSeats() {
      const box = this.$('.seats'), bets = this.$('.bets');
      box.innerHTML = ''; bets.innerHTML = '';
      this.seatEls = []; this.betEls = [];
      for (let i = 0; i < this.numSeats; i++) {
        const e = el('div', 'seat empty');
        e.dataset.seat = i;
        e.innerHTML = `<div class="avatar-wrap"><svg class="timer" viewBox="0 0 100 100"><circle cx="50" cy="50" r="47"></circle></svg>
          <img class="avatar" alt=""><div class="seat-status"></div></div>
          <div class="seat-cards"></div>
          <div class="plate"><div class="pname"></div><div class="pstack"></div></div>
          <div class="act-tag"></div><div class="hand-tag"></div><div class="emote-pop"></div>`;
        box.appendChild(e);
        this.seatEls.push(e);
        const b = el('div', 'bet');
        bets.appendChild(b);
        this.betEls.push(b);
      }
      this.positionSeats();
    }

    positionSeats() {
      for (let i = 0; i < this.numSeats; i++) {
        const p = this.seatPos(i), bp = this.betPos(i), slot = this.slotOf(i);
        const e = this.seatEls[i];
        e.style.left = p.x + 'px'; e.style.top = p.y + 'px';
        e.classList.toggle('hero', slot === 0 && this.mySeats.includes(i) && !this.hotseat);
        e.classList.toggle('mine', this.mySeats.includes(i));
        e.classList.toggle('right-side', p.x > 800);
        e.classList.toggle('top-side', p.y < 200);
        const b = this.betEls[i];
        b.style.left = bp.x + 'px'; b.style.top = bp.y + 'px';
      }
    }

    // ---------------- render from snapshot ----------------
    render(snap) {
      if (!snap) return;
      this.snap = snap;
      if (snap.seats.length !== this.numSeats) this.configure({ numSeats: snap.seats.length, mySeats: this.mySeats, hotseat: this.hotseat });
      const handActive = snap.phase === 'betting' || snap.phase === 'streetEnd';
      snap.seats.forEach((s, i) => this.renderSeat(i, s, snap, handActive));
      // board
      const slots = this.stage.querySelectorAll('.board-slot');
      slots.forEach((slot, k) => {
        const c = snap.board[k];
        const cur = slot.firstChild ? Number(slot.firstChild.dataset.card) : null;
        if (c == null) { if (slot.firstChild) slot.innerHTML = ''; }
        else if (cur !== c) { slot.innerHTML = ''; slot.appendChild(cardEl(c, 'board-card')); }
      });
      // pot
      const collected = (snap.pots || []).reduce((a, p) => a + p.amount, 0);
      const potBox = this.$('.pot');
      potBox.classList.toggle('show', snap.pot > 0 && snap.phase !== 'handEnd');
      this.$('.pot-label b').textContent = M(snap.pot);
      const pc = this.$('.pot-chips');
      const pkey = Skins.skin() + collected;
      if (pc.dataset.amt !== pkey) { pc.innerHTML = ''; if (collected > 0) pc.appendChild(chipStack(collected, 10)); pc.dataset.amt = pkey; }
      const sp = this.$('.side-pots');
      sp.innerHTML = (snap.pots || []).length > 1 ? snap.pots.map((p, k) => `<span>${esc(k === 0 ? T('pot.main') : T('pot.side', { k }))} ${M(p.amount)}</span>`).join('') : '';
      // dealer button
      const db = this.$('.dbtn');
      if (snap.button >= 0 && snap.seats[snap.button]) {
        const p = DBTN[this.slotOf(snap.button)];
        db.style.left = p.x + 'px'; db.style.top = p.y + 'px'; db.classList.add('show');
      } else db.classList.remove('show');
      this.renderHeroInfo(snap);
      this.renderPreActions(snap);
    }

    visibleCards(i, s) {
      if (!s.cards || !s.cards.length) return [];
      if (this.hotseat && this.mySeats.includes(i) && !s.revealed && i !== this.focusSeat) return s.cards.map(() => -1);
      return s.cards;
    }

    renderSeat(i, s, snap, handActive) {
      const e = this.seatEls[i];
      if (!e) return;
      const b = this.betEls[i];
      if (!s) {
        e.className = e.className.replace(/\b(folded|allin|acting|sitout|away|winner|bot)\b/g, '');
        e.classList.add('empty');
        $('.pname', e).textContent = T('seat.empty');
        $('.pstack', e).textContent = '';
        $('.seat-cards', e).innerHTML = '';
        b.innerHTML = ''; b.classList.remove('show');
        return;
      }
      e.classList.remove('empty');
      const img = $('.avatar', e);
      const src = Skins.avatarImg(s.avatar);
      if (img.getAttribute('src') !== src) img.src = src;
      $('.pname', e).textContent = name(s);
      $('.pstack', e).textContent = s.stack > 0 || s.inHand ? M(s.stack) : (s.sittingOut ? T('seat.sitout') : M(0));
      e.title = s.isBot ? T('seat.ai', { style: T('style.' + (s.style || 'tag')) }) : T('seat.human');
      e.classList.toggle('bot', !!s.isBot);
      e.classList.toggle('folded', !!(s.inHand && s.folded));
      e.classList.toggle('allin', !!(s.inHand && s.allIn && !s.folded));
      e.classList.toggle('acting', snap.toAct === i && snap.phase === 'betting');
      e.classList.toggle('sitout', !!(s.sittingOut || (!s.inHand && handActive)));
      e.classList.toggle('away', !!s.away);
      const st = $('.seat-status', e);
      st.textContent = s.allIn && s.inHand && !s.folded ? T('seat.allin') : s.sittingOut ? T('seat.sitout') : s.away ? T('seat.away') : '';
      // action tag
      const tag = $('.act-tag', e);
      const label = s.inHand ? s.lastAction : null;
      const key = label ? ACT_KEY[label] || 'x' : '';
      const tagKey = key + '|' + Skins.skin();
      if (label && tagKey !== tag.dataset.label) { tag.textContent = T('tag.' + key); tag.dataset.label = tagKey; tag.className = 'act-tag show t-' + key; }
      else if (!label) { tag.className = 'act-tag'; tag.dataset.label = ''; }
      // cards
      const cards = s.inHand && (!s.folded || this.mySeats.includes(i)) ? this.visibleCards(i, s) : [];
      const holder = $('.seat-cards', e);
      const ckey = cards.join(',') + (s.revealed ? 'r' : '') + (s.folded ? 'f' : '');
      if (holder.dataset.key !== ckey) {
        holder.innerHTML = '';
        holder.dataset.key = ckey;
        const big = e.classList.contains('hero');
        cards.forEach((c) => holder.appendChild(cardEl(c, big ? 'hero-card' : 'seat-card')));
        holder.classList.toggle('revealed', !!s.revealed && !big);
      }
      // bet
      if (s.bet > 0) {
        const bkey = Skins.skin() + s.bet;
        if (b.dataset.amt !== bkey) {
          b.innerHTML = '';
          b.appendChild(chipStack(s.bet));
          b.appendChild(el('span', 'bet-amt', M(s.bet)));
          b.dataset.amt = bkey;
        }
        b.classList.add('show');
      } else { b.innerHTML = ''; b.dataset.amt = ''; b.classList.remove('show'); }
    }

    renderHeroInfo(snap) {
      const box = this.$('.hero-hand');
      const seat = this.hotseat ? this.focusSeat : this.hero;
      const s = seat >= 0 ? snap.seats[seat] : null;
      const fh = this.$('.focus-hand');
      if (this.hotseat && s && s.inHand && seat === this.focusSeat) {
        fh.classList.add('show');
        this.$('.fh-title').textContent = T('fh.title', { name: name(s) });
        const fc = this.$('.fh-cards');
        const key = s.cards.join(',');
        if (fc.dataset.key !== key) { fc.innerHTML = ''; s.cards.forEach((c) => fc.appendChild(cardEl(c, 'hero-card'))); fc.dataset.key = key; }
        this.$('.fh-name').textContent = s.cards[0] >= 0 ? handLabel(s.cards, snap.board) : '';
      } else fh.classList.remove('show');
      if (this.hotseat || !s || !s.inHand || s.folded || !s.cards.length || s.cards[0] < 0) { box.classList.remove('show'); return; }
      box.classList.add('show');
      this.$('.hh-name').textContent = handLabel(s.cards, snap.board);
      const eqBox = this.$('.hh-eq');
      if (this.hooks.showEquity && this.hooks.showEquity()) {
        const key = s.cards.join() + '|' + snap.board.join() + '|' + snap.seats.filter((x) => x && x.inHand && !x.folded).length + Skins.skin();
        if (this._eqKey !== key) {
          this._eqKey = key;
          const opp = snap.seats.filter((x, j) => x && x.inHand && !x.folded && j !== seat).length;
          if (opp > 0) {
            const eq = PokerAI.equity(s.cards, snap.board, new Array(opp).fill(1), 600);
            eqBox.textContent = T('eq', { p: (eq * 100).toFixed(0), n: opp });
          } else eqBox.textContent = '';
        }
      } else eqBox.textContent = '';
    }

    renderPreActions(snap) {
      const box = this.$('.pre-actions');
      const s = snap.seats[this.hero];
      const show = !this.hotseat && s && s.inHand && !s.folded && !s.allIn && snap.phase === 'betting' && snap.toAct !== this.hero && !this.legal;
      box.classList.toggle('show', !!show);
    }

    // ---------------- event queue ----------------
    push(batch) {
      this.queue.push(batch);
      if (!this.playing) this.pump();
    }

    async pump() {
      this.playing = true;
      while (this.queue.length) {
        const b = this.queue.shift();
        if (b.sync) {
          this.render(b.snap);
          this.legal = b.legal || null;
          this.updateActionPanel();
          continue;
        }
        this.legal = null;
        this.hideActions();
        for (const ev of b.events) {
          const fast = document.hidden ? 0.02 : this.queue.length > 1 ? 0.25 : 1;
          this.speed = fast * (this.hooks.fxSpeed ? this.hooks.fxSpeed() : 1);
          try { await this.play(ev); } catch (e) { console.error(e); }
          this.render(ev.snap);
        }
        this.legal = b.legal || null;
        if (this.queue.length === 0 || !this.queue.some((q) => !q.sync)) this.updateActionPanel();
      }
      this.playing = false;
    }

    wait(ms) { return sleep(ms * this.speed); }

    async play(ev) {
      const snap = ev.snap;
      switch (ev.type) {
        case 'handStart': {
          this.clearHighlights();
          this.hideBanner();
          this.focusSeat = -1;
          this.$('.pa-cf').checked = false; this.$('.pa-call').checked = false;
          this.stage.querySelectorAll('.seat-cards').forEach((h) => { h.innerHTML = ''; h.dataset.key = ''; });
          this.stage.querySelectorAll('.hand-tag').forEach((h) => { h.className = 'hand-tag'; });
          this.stage.querySelectorAll('.board-slot').forEach((h) => { h.innerHTML = ''; });
          this.hooks.onHandStart && this.hooks.onHandStart(ev);
          SFX.shuffle();
          this.dealerAnim('shuffle');
          this.say('newHand');
          this.log(T('log.hand', { n: ev.handNo, sb: M(ev.sb), bb: M(ev.bb) }), 'sys');
          await this.wait(550);
          break;
        }
        case 'blind': {
          SFX.chip(2);
          await this.flyChips(this.seatPos(ev.seat), this.betPos(ev.seat), ev.amount, 260);
          break;
        }
        case 'dealHole': {
          const n = ev.order.length;
          this.dealerAnim('deal');
          for (let r = 0; r < 2; r++) {
            for (let k = 0; k < n; k++) {
              const seat = ev.order[k];
              SFX.card();
              this.flyCard(DEAL_FROM, this.cardTarget(seat, r), null, 300, -1);
              await this.wait(55);
            }
          }
          await this.wait(300);
          if (this.mySeats.length && !this.hotseat) setTimeout(() => SFX.flip(), 50);
          break;
        }
        case 'turn': {
          if (this.mySeats.includes(ev.seat) && this.hotseat && this.mySeats.length > 1) this.requestFocus(ev.seat, snap);
          break;
        }
        case 'action': {
          const s = snap.seats[ev.seat];
          const who = s ? name(s) : '';
          this.timerStop(ev.seat);
          this.popTag(ev.seat);
          if (ev.action === 'fold') {
            SFX.fold();
            this.foldAnim(ev.seat);
            this.log(T('log.fold', { name: who }));
          } else if (ev.action === 'check') {
            SFX.check();
            this.log(T('log.check', { name: who }));
          } else {
            if (ev.action === 'allin') { SFX.allin(); this.say('allin'); this.dealerAnim('react'); }
            else SFX.chip(ev.action === 'call' ? 2 : 4);
            await this.flyChips(this.seatPos(ev.seat), this.betPos(ev.seat), ev.amount, 280);
            const key = { call: 'log.call', bet: 'log.bet', raise: 'log.raise', allin: 'log.allin' }[ev.action] || 'log.bet';
            this.log(T(key, { name: who, amt: M(ev.action === 'call' ? ev.amount : ev.to) }), ev.action === 'allin' ? 'hot' : '');
          }
          if (this.focusSeat === ev.seat && this.hotseat) { this.focusSeat = -1; }
          await this.wait(120);
          break;
        }
        case 'collect': {
          const prev = this.snap;
          if (!prev) break;
          if (ev.returned) {
            await this.flyChips(this.betPos(ev.returned.seat), this.seatPos(ev.returned.seat), ev.returned.amount, 300);
          }
          const flights = [];
          prev.seats.forEach((s, i) => {
            if (s && s.bet > 0) {
              const amt = ev.returned && ev.returned.seat === i ? s.bet - ev.returned.amount : s.bet;
              if (amt > 0) flights.push(this.flyChips(this.betPos(i), POT, amt, 380));
              this.betEls[i].classList.remove('show');
            }
          });
          if (flights.length) { SFX.chips(); await Promise.all(flights); }
          break;
        }
        case 'board': {
          this.say(ev.street);
          this.dealerAnim('deal');
          const start = ev.board.length - ev.cards.length;
          for (let k = 0; k < ev.cards.length; k++) {
            SFX.card();
            this.flyCard(DEAL_FROM, boardPos(start + k), ev.cards[k], 360, start + k);
            await this.wait(ev.cards.length > 1 ? 140 : 60);
          }
          await this.wait(420);
          this.log(T('log.board', { street: T('st.' + ev.street), cards: ev.board.map(cardText).join(' ') }), 'board');
          break;
        }
        case 'reveal': {
          if (!ev.runout) this.say('showdown');
          SFX.flip();
          for (const h of ev.hands) {
            const tag = $('.hand-tag', this.seatEls[h.seat]);
            const hn = h.score != null ? TX.handName(h.score) : h.name;
            if (hn) { tag.textContent = hn; tag.className = 'hand-tag show'; }
            const s = snap.seats[h.seat];
            if (hn) this.log(T('log.show', { name: s ? name(s) : '', cards: h.cards.map(cardText).join(' '), hand: hn }));
          }
          await this.wait(ev.runout ? 700 : 500);
          break;
        }
        case 'win': {
          const prevSnap = this.snap;
          const pots = ev.pots;
          const handOf = (seat, fallback) => {
            const h = (ev.hands || []).find((x) => x.seat === seat);
            return h && h.score != null ? TX.handName(h.score) : fallback;
          };
          const nm = (seat) => (prevSnap && prevSnap.seats[seat] ? name(prevSnap.seats[seat]) : '?');
          let heroWon = 0;
          for (let k = 0; k < pots.length; k++) {
            const p = pots[k];
            const flights = p.winners.map((w) => this.flyChips(POT, this.seatPos(w.seat), w.amount, 600));
            p.winners.forEach((w) => {
              this.seatEls[w.seat].classList.add('winner');
              if (this.mySeats.includes(w.seat)) heroWon += w.amount;
            });
            if (k === 0) this.potHide();
            SFX.chips();
            await Promise.all(flights);
          }
          const main = pots[0];
          const names = main.winners.map((w) => nm(w.seat));
          const total = pots.reduce((a, p) => a + p.amount, 0);
          if (!ev.uncontested && main.best) this.highlightBest(main.best, main.winners.map((w) => w.seat));
          const title = main.winners.length > 1 ? T('ban.split', { names: names.join(T('names.sep')) }) : T('ban.win', { name: names[0], amt: M(total) });
          this.showBanner(title, ev.uncontested ? T('ban.fold') : handOf(main.winners[0].seat, main.handName), heroWon > 0);
          if (main.winners.length > 1) this.say('split'); else this.say('win', { name: names[0], amount: M(total) });
          this.dealerAnim('react');
          if (heroWon > 0 && !this.hotseat) SFX.win();
          else if (this.mySeats.some((i) => prevSnap && prevSnap.seats[i] && prevSnap.seats[i].inHand && !prevSnap.seats[i].folded) && !this.hotseat) SFX.lose();
          pots.forEach((p, k) => p.winners.forEach((w) => {
            const potName = pots.length > 1 ? T('log.winPot', { p: k === 0 ? T('pot.main') : T('pot.side', { k }) }) : '';
            const hn = !ev.uncontested ? handOf(w.seat, p.handName) : null;
            this.log(T('log.win', { name: nm(w.seat), pot: potName, amt: M(w.amount), hand: hn ? ' · ' + hn : '' }), 'win');
          }));
          this.hooks.onWin && this.hooks.onWin(ev, heroWon, prevSnap);
          await this.wait(900);
          break;
        }
        case 'handEnd':
          this.hooks.onHandEnd && this.hooks.onHandEnd(ev);
          break;
        default:
          break;
      }
    }

    cardTarget(seat, r) {
      const p = this.seatPos(seat);
      const hero = this.seatEls[seat] && this.seatEls[seat].classList.contains('hero');
      if (hero) return { x: p.x - 26 + r * 52, y: p.y - 108 };
      const side = p.x > 800 ? -1 : 1;
      return { x: p.x + side * 34 + r * 18, y: p.y - 30 };
    }

    // ---------------- animations ----------------
    flyCard(from, to, card, dur, boardIndex) {
      const fx = this.$('.fx');
      const c = cardEl(-1, 'fly-card');
      c.style.left = from.x + 'px'; c.style.top = from.y + 'px';
      fx.appendChild(c);
      const d = dur * this.speed;
      const rot = (Math.random() - 0.5) * 30;
      const a = c.animate([
        { transform: 'translate(-50%,-50%) scale(.6) rotate(0deg)', opacity: 0.6 },
        { transform: `translate(calc(-50% + ${to.x - from.x}px), calc(-50% + ${to.y - from.y}px)) scale(1) rotate(${rot}deg)`, opacity: 1 },
      ], { duration: Math.max(60, d), easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' });
      return settle(a, d).then(() => {
        if (card != null && boardIndex >= 0) {
          const slot = this.stage.querySelectorAll('.board-slot')[boardIndex];
          const face = cardEl(card, 'board-card flip-in');
          slot.innerHTML = '';
          slot.appendChild(face);
          SFX.flip();
        }
        c.remove();
      }).catch(() => c.remove());
    }

    flyChips(from, to, amount, dur) {
      if (!amount) return Promise.resolve();
      const fx = this.$('.fx');
      const st = chipStack(amount, 4);
      st.classList.add('fly-chips');
      st.style.left = from.x + 'px'; st.style.top = from.y + 'px';
      fx.appendChild(st);
      const a = st.animate([
        { transform: 'translate(-50%,-50%)', opacity: 0.9 },
        { transform: `translate(calc(-50% + ${to.x - from.x}px), calc(-50% + ${to.y - from.y}px))`, opacity: 1 },
      ], { duration: Math.max(60, dur * this.speed), easing: 'cubic-bezier(.3,.6,.3,1)', fill: 'forwards' });
      return settle(a, dur * this.speed).then(() => st.remove());
    }

    foldAnim(seat) {
      const holder = $('.seat-cards', this.seatEls[seat]);
      if (!holder || this.mySeats.includes(seat)) return;
      const p = this.cardTarget(seat, 0);
      const fx = this.$('.fx');
      for (let r = 0; r < 2; r++) {
        const c = cardEl(-1, 'fly-card');
        c.style.left = (p.x + r * 18) + 'px'; c.style.top = p.y + 'px';
        fx.appendChild(c);
        c.animate([
          { transform: 'translate(-50%,-50%) rotate(0)', opacity: 1 },
          { transform: `translate(calc(-50% + ${DEAL_FROM.x - p.x}px), calc(-50% + ${DEAL_FROM.y + 40 - p.y}px)) rotate(${180 + r * 40}deg) scale(.5)`, opacity: 0 },
        ], { duration: 420 * this.speed, easing: 'ease-in', fill: 'forwards' });
        setTimeout(() => c.remove(), 420 * this.speed + 120);
      }
      holder.innerHTML = '';
    }

    popTag(seat) {
      const t = $('.act-tag', this.seatEls[seat]);
      t.classList.remove('pop'); void t.offsetWidth; t.classList.add('pop');
    }

    potHide() { this.$('.pot').classList.remove('show'); }

    highlightBest(best, winners) {
      const bset = new Set(best);
      this.stage.classList.add('showdown-hl');
      this.stage.querySelectorAll('.board-slot .card, .seat-cards .card').forEach((c) => {
        const v = Number(c.dataset.card);
        const inWinner = winners.some((w) => this.seatEls[w].contains(c)) || c.closest('.board-slot');
        c.classList.toggle('hl', bset.has(v) && !!inWinner);
      });
    }
    clearHighlights() {
      this.stage.classList.remove('showdown-hl');
      this.stage.querySelectorAll('.card.hl').forEach((c) => c.classList.remove('hl'));
      this.seatEls.forEach((e) => e.classList.remove('winner'));
    }

    showBanner(title, sub, good) {
      const b = this.$('.banner');
      this.$('.banner-title').textContent = title;
      this.$('.banner-sub').textContent = sub || '';
      b.classList.toggle('good', !!good);
      b.classList.add('show');
      clearTimeout(this._bannerT);
      this._bannerT = setTimeout(() => b.classList.remove('show'), 3400);
    }
    hideBanner() { this.$('.banner').classList.remove('show'); }

    dealerAnim(kind) {
      const d = this.$('.dealer');
      d.classList.remove('a-deal', 'a-react', 'a-shuffle');
      void d.offsetWidth;
      d.classList.add('a-' + kind);
    }

    say(key, vars) {
      const d = this.dealer;
      if (!d || !d.lines || !d.lines[key]) return;
      let text = U.rand(d.lines[key]);
      if (vars) text = text.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? vars[k] : m));
      this.sayText(text);
    }
    sayText(text) {
      const b = this.$('.bubble');
      b.textContent = text;
      b.classList.remove('show'); void b.offsetWidth;
      this.keepClearOfTopbar(b);
      b.classList.add('show');
      clearTimeout(this._sayT);
      this._sayT = setTimeout(() => b.classList.remove('show'), 2600);
    }

    /** The top bar lives outside the scaled stage, so on wide windows it can cover stage content; nudge the bubble below it. */
    keepClearOfTopbar(el) {
      el.style.marginTop = '';
      const bars = document.querySelectorAll('.topbar > *');
      if (!bars.length) return;
      el.style.transition = 'none'; el.style.transform = 'none'; // measure the final (shown) box
      const r = el.getBoundingClientRect();
      el.style.transform = ''; void el.offsetWidth; el.style.transition = '';
      const scale = r.height ? el.offsetHeight / r.height : 1; // screen px -> stage px
      let push = 0;
      for (const bar of bars) {
        const t = bar.getBoundingClientRect();
        if (!t.width || r.right < t.left || r.left > t.right) continue;
        push = Math.max(push, t.bottom + 8 - r.top);
      }
      if (push > 0) el.style.marginTop = Math.ceil(push * scale) + 'px';
    }

    /** emote ids are neutral ('e0'..'e7'); each skin shows its own wording */
    emote(seat, id) {
      const e = this.seatEls[seat];
      if (!e) return;
      const m = /^e(\d)$/.exec(id || '');
      const labels = T('emotes').split('|');
      if (!m || !labels[Number(m[1])]) return;
      const p = $('.emote-pop', e);
      p.textContent = labels[Number(m[1])];
      p.classList.add('text');
      p.classList.remove('show'); void p.offsetWidth; p.classList.add('show');
    }
    chatBubble(seat, text) {
      const e = this.seatEls[seat];
      if (!e) return;
      const p = $('.emote-pop', e);
      p.textContent = text.length > 16 ? text.slice(0, 16) + '…' : text;
      p.classList.add('text');
      p.classList.remove('show'); void p.offsetWidth; p.classList.add('show');
    }

    timerStart(seat, ms, total) {
      this.seatEls.forEach((e) => e.classList.remove('timing'));
      const e = this.seatEls[seat];
      if (!e) return;
      const circle = $('.timer circle', e);
      e.classList.add('timing');
      const frac = clamp(ms / total, 0, 1);
      const len = 295.3;
      const cs = getComputedStyle(this.stage);
      const c1 = cs.getPropertyValue('--timer-1').trim() || '#7ddc7a';
      const c2 = cs.getPropertyValue('--timer-2').trim() || '#e8c24a';
      const c3 = cs.getPropertyValue('--timer-3').trim() || '#e0483a';
      if (this._timerAnim) this._timerAnim.cancel();
      this._timerAnim = circle.animate([
        { strokeDashoffset: (1 - frac) * len, stroke: c1 },
        { strokeDashoffset: len * 0.6, stroke: c2, offset: 0.6 },
        { strokeDashoffset: len, stroke: c3 },
      ], { duration: ms, fill: 'forwards' });
      clearInterval(this._tickT);
      if (this.mySeats.includes(seat)) {
        this._tickT = setInterval(() => {
          const left = this._timerAnim && this._timerAnim.currentTime != null ? ms - this._timerAnim.currentTime : 0;
          if (left < 5000 && left > 0) SFX.tick();
        }, 1000);
      }
    }
    timerStop() {
      this.seatEls.forEach((e) => e.classList.remove('timing'));
      if (this._timerAnim) this._timerAnim.cancel();
      clearInterval(this._tickT);
    }

    // ---------------- hot-seat privacy ----------------
    requestFocus(seat, snap) {
      const s = snap.seats[seat];
      this.pendingFocus = seat;
      this.$('.pass-title').textContent = T('pass.title', { name: s ? name(s) : '' });
      this.$('.pass-btn').textContent = T('pass.btn', { name: s ? name(s) : '' });
      this.$('.pass-screen').classList.add('show');
    }
    unlockFocus() {
      this.$('.pass-screen').classList.remove('show');
      this.focusSeat = this.pendingFocus;
      if (this.snap) this.render(this.snap);
      this.updateActionPanel();
      SFX.flip();
    }

    // ---------------- action panel ----------------
    bindActions() {
      const ap = this.$('.action-panel');
      const range = this.$('.raise-range'), input = this.$('.raise-input');
      const setVal = (v) => {
        const L = this.legal;
        if (!L) return;
        v = clamp(Math.round(v), L.minTo, L.maxTo);
        range.value = v; input.value = v;
        this.updateRaiseLabel();
      };
      this.setRaiseVal = setVal;
      range.oninput = () => setVal(Number(range.value));
      input.onchange = () => setVal(Number(input.value));
      this.$('.sl-minus').onclick = () => setVal(Number(range.value) - (this.legal ? this.legal.bb : 0));
      this.$('.sl-plus').onclick = () => setVal(Number(range.value) + (this.legal ? this.legal.bb : 0));
      this.$('.act-fold').onclick = () => this.doAction('fold');
      this.$('.act-call').onclick = () => this.doAction(this.legal && this.legal.canCheck ? 'check' : 'call');
      this.$('.act-raise').onclick = () => {
        const L = this.legal;
        if (!L) return;
        const v = Number(range.value);
        this.doAction(v >= L.maxTo ? 'allin' : 'raise', v);
      };
      ap.addEventListener('wheel', (e) => { if (this.legal && this.legal.canRaise) { e.preventDefault(); setVal(Number(range.value) + (e.deltaY < 0 ? 1 : -1) * this.legal.bb); } }, { passive: false });
      this.$('.pa-cf').onchange = (e) => { if (e.target.checked) this.$('.pa-call').checked = false; };
      this.$('.pa-call').onchange = (e) => { if (e.target.checked) this.$('.pa-cf').checked = false; };
      document.addEventListener('keydown', (e) => {
        if (!this.legal || !this.stage.offsetParent) return;
        if (e.target && (e.target.tagName === 'INPUT' && e.target.type !== 'range')) return;
        const k = e.key.toLowerCase();
        if (k === 'f') { if (!this.legal.canCheck) this.doAction('fold'); }
        else if (k === 'c' || k === ' ') { e.preventDefault(); this.$('.act-call').click(); }
        else if (k === 'r' || k === 'enter') { if (this.legal.canRaise) this.$('.act-raise').click(); }
        else if (k === 'arrowup') { e.preventDefault(); setVal(Number(range.value) + this.legal.bb); }
        else if (k === 'arrowdown') { e.preventDefault(); setVal(Number(range.value) - this.legal.bb); }
      });
    }

    doAction(type, to) {
      const L = this.legal;
      if (!L) return;
      SFX.click();
      this.legal = null;
      this.hideActions();
      this.hooks.onAction(L.seat, type, to);
    }

    hideActions() { this.$('.action-panel').classList.remove('show'); }

    updateActionPanel() {
      const L = this.legal;
      const ap = this.$('.action-panel');
      if (this.snap) this.renderPreActions(this.snap);
      if (!L || !this.snap || this.snap.toAct !== L.seat) { ap.classList.remove('show'); return; }
      if (this.hotseat && this.mySeats.length > 1 && this.focusSeat !== L.seat) {
        if (!this.$('.pass-screen').classList.contains('show')) this.requestFocus(L.seat, this.snap);
        ap.classList.remove('show');
        return;
      }
      // pre-actions
      if (!this.hotseat) {
        if (this.$('.pa-cf').checked) { this.$('.pa-cf').checked = false; return this.doAction(L.canCheck ? 'check' : 'fold'); }
        if (this.$('.pa-call').checked) { this.$('.pa-call').checked = false; return this.doAction(L.canCheck ? 'check' : 'call'); }
      }
      ap.classList.add('show');
      SFX.turn();
      const fold = this.$('.act-fold'), call = this.$('.act-call'), raise = this.$('.act-raise');
      fold.style.display = L.canCheck ? 'none' : '';
      fold.innerHTML = `<span class="bl">${T('btn.fold')}</span><kbd>F</kbd>`;
      const callText = L.canCheck ? T('btn.check') : (L.callAmt >= L.stack ? T('btn.callAllin', { amt: M(L.callAmt) }) : T('btn.call', { amt: M(L.callAmt) }));
      call.innerHTML = `<span class="bl">${callText}</span><kbd>C</kbd>`;
      const range = this.$('.raise-range'), input = this.$('.raise-input');
      ap.classList.toggle('no-raise', !L.canRaise);
      raise.style.display = L.canRaise ? '' : 'none';
      if (L.canRaise) {
        range.min = L.minTo; range.max = L.maxTo; range.step = 1;
        input.min = L.minTo; input.max = L.maxTo;
        this.setRaiseVal(L.minTo);
        const pr = this.$('.ap-presets');
        pr.innerHTML = '';
        const potAfterCall = L.pot + L.toCall;
        const mk = (label, to) => {
          const b = el('button', 'btn small', label);
          b.onclick = () => { this.setRaiseVal(to); SFX.click(); };
          pr.appendChild(b);
        };
        if (this.snap.street === 'preflop' && L.currentBet <= L.bb) {
          mk('2.5BB', L.bb * 2.5); mk('3BB', L.bb * 3); mk('4BB', L.bb * 4);
        } else if (this.snap.street === 'preflop') {
          mk(T('pre.x3'), L.currentBet * 3); mk(T('pre.half'), L.currentBet + potAfterCall * 0.5);
        } else {
          mk(T('pre.third'), L.currentBet + potAfterCall / 3); mk(T('pre.half'), L.currentBet + potAfterCall * 0.5); mk(T('pre.3q'), L.currentBet + potAfterCall * 0.75);
        }
        mk(T('pre.pot'), L.currentBet + potAfterCall);
        mk(T('pre.allin'), L.maxTo);
      } else this.$('.ap-presets').innerHTML = '';
    }

    updateRaiseLabel() {
      const L = this.legal;
      if (!L) return;
      const v = Number(this.$('.raise-range').value);
      const raise = this.$('.act-raise');
      const t = v >= L.maxTo ? T('btn.allin', { amt: M(v) }) : T(L.isBet ? 'btn.bet' : 'btn.raise', { amt: M(v) });
      raise.innerHTML = `<span class="bl">${t}</span><kbd>R</kbd>`;
    }

    // ---------------- misc ----------------
    log(text, cls) {
      const box = this.$('.log-lines');
      const line = el('div', 'll ' + (cls || ''), esc(text));
      box.appendChild(line);
      while (box.children.length > 60) box.firstChild.remove();
      box.scrollTop = box.scrollHeight;
    }
    chat(from, text) { this.log(T('log.chat', { from, text }), 'chat'); }

    centerMsg(html) {
      const c = this.$('.center-msg');
      if (!html) { c.classList.remove('show'); c.innerHTML = ''; return c; }
      c.innerHTML = html;
      c.classList.add('show');
      return c;
    }

    reset() {
      this.queue = [];
      this.legal = null;
      this.snap = null;
      this.focusSeat = -1;
      this.hideActions();
      this.hideBanner();
      this.clearHighlights();
      this.timerStop();
      this.$('.pass-screen').classList.remove('show');
      this.$('.fx').innerHTML = '';
      this.$('.log-lines').innerHTML = '';
      this.$('.bubble').classList.remove('show');
      this.centerMsg(null);
    }
  }

  /** Resolve when an animation ends – or after its duration, since hidden pages pause animation timelines. */
  function settle(anim, ms) {
    return Promise.race([anim.finished.catch(() => {}), sleep(Math.max(60, ms) + 80)]);
  }

  function cardText(c) { return C.RANK_LABEL[c >> 2] + C.SUIT_SYMBOLS[c & 3]; }
  function handLabel(hole, board) {
    if (!hole || hole.length < 2 || hole[0] < 0) return '';
    if (board.length >= 3) return TX.handName(C.evaluate(hole.concat(board)));
    const pct = C.preflopPercentile(hole[0], hole[1]);
    const r1 = hole[0] >> 2, r2 = hole[1] >> 2;
    const suited = (hole[0] & 3) === (hole[1] & 3);
    const nm = r1 === r2 ? T('hl.pair', { r: C.RANK_LABEL[r1] }) : `${C.RANK_LABEL[Math.max(r1, r2)]}${C.RANK_LABEL[Math.min(r1, r2)]} ${suited ? T('hl.suited') : T('hl.off')}`;
    return `${nm} · ${T('hl.top', { p: Math.max(1, Math.round(pct * 100)) })}`;
  }

  window.TableUI = TableUI;
  window.CardUI = { cardEl, chipStack, cardText, handLabel };
})();
