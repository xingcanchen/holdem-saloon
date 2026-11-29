/* AI poker players: personality profiles + decision making (preflop ranges, Monte Carlo equity, pot odds, bluffing). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./cards.js'));
  else root.PokerAI = factory(root.PokerCards);
})(typeof self !== 'undefined' ? self : this, function (Cards) {
  'use strict';

  // vpip/pfr: fraction of hands entered/raised (full ring baseline); aggr: bet/raise tendency;
  // bluff: bluff frequency; sticky: reluctance to fold; skill: equity accuracy & discipline
  const STYLES = {
    rock:    { label: '岩石型·紧弱', vpip: 0.15, pfr: 0.10, aggr: 0.35, bluff: 0.03, sticky: 0.25, skill: 0.75 },
    tag:     { label: '紧凶型',     vpip: 0.21, pfr: 0.17, aggr: 0.68, bluff: 0.10, sticky: 0.35, skill: 0.85 },
    lag:     { label: '松凶型',     vpip: 0.33, pfr: 0.25, aggr: 0.78, bluff: 0.20, sticky: 0.40, skill: 0.80 },
    station: { label: '跟注站',     vpip: 0.45, pfr: 0.07, aggr: 0.18, bluff: 0.03, sticky: 0.85, skill: 0.50 },
    maniac:  { label: '疯子型',     vpip: 0.58, pfr: 0.40, aggr: 0.92, bluff: 0.35, sticky: 0.55, skill: 0.45 },
    novice:  { label: '新手',       vpip: 0.40, pfr: 0.10, aggr: 0.35, bluff: 0.08, sticky: 0.60, skill: 0.30 },
    pro:     { label: '职业高手',   vpip: 0.24, pfr: 0.19, aggr: 0.62, bluff: 0.14, sticky: 0.38, skill: 0.95 },
  };

  const DIFFICULTY_MAP = {
    easy:   { rock: 'novice', tag: 'station', lag: 'maniac', pro: 'novice', station: 'station', maniac: 'maniac', novice: 'novice' },
    normal: { rock: 'rock', tag: 'tag', lag: 'lag', pro: 'tag', station: 'station', maniac: 'maniac', novice: 'novice' },
    hard:   { rock: 'tag', tag: 'pro', lag: 'lag', pro: 'pro', station: 'tag', maniac: 'lag', novice: 'tag' },
  };

  function makeProfile(style, difficulty) {
    const mapped = (DIFFICULTY_MAP[difficulty] || DIFFICULTY_MAP.normal)[style] || style;
    const base = STYLES[mapped] || STYLES.tag;
    const p = Object.assign({ style: mapped }, base);
    if (difficulty === 'hard') p.skill = Math.max(p.skill, 0.9);
    if (difficulty === 'easy') p.skill = Math.min(p.skill, 0.4);
    return p;
  }

  const rnd = Math.random;
  const gauss = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  /** Monte Carlo equity vs opponents with optional range thresholds (preflop percentile cap per opponent). */
  function equity(hole, board, oppRanges, iters) {
    const used = new Uint8Array(52);
    for (const c of hole) used[c] = 1;
    for (const c of board) used[c] = 1;
    const deck = [];
    for (let c = 0; c < 52; c++) if (!used[c]) deck.push(c);
    const n = deck.length;
    const nOpp = oppRanges.length;
    const need = 5 - board.length;
    const work = new Array(n);
    const mine = new Array(7);
    const theirs = new Array(7);
    const oppCards = new Array(nOpp * 2);
    let total = 0;
    for (let it = 0; it < iters; it++) {
      for (let k = 0; k < n; k++) work[k] = deck[k];
      let p = 0;
      for (let o = 0; o < nOpp; o++) {
        const cap = oppRanges[o];
        let a, b, ia, ib;
        for (let tries = 0; tries < 12; tries++) {
          ia = p + Math.floor(rnd() * (n - p));
          do { ib = p + Math.floor(rnd() * (n - p)); } while (ib === ia);
          a = work[ia]; b = work[ib];
          if (cap >= 1 || Cards.preflopPercentile(a, b) <= cap) break;
        }
        // move chosen to front
        work[ia] = work[p]; work[p] = a;
        if (ib === p) ib = ia;
        work[ib] = work[p + 1]; work[p + 1] = b;
        oppCards[o * 2] = a; oppCards[o * 2 + 1] = b;
        p += 2;
      }
      for (let k = 0; k < need; k++) {
        const j = p + Math.floor(rnd() * (n - p));
        const t = work[j]; work[j] = work[p]; work[p] = t; p++;
      }
      // assemble boards
      let bi = 0;
      mine[0] = hole[0]; mine[1] = hole[1];
      for (const c of board) mine[2 + bi++] = c;
      for (let k = 0; k < need; k++) mine[2 + bi++] = work[p - need + k];
      const myScore = Cards.evaluate(mine);
      let best = true, ties = 0;
      for (let o = 0; o < nOpp && best; o++) {
        theirs[0] = oppCards[o * 2]; theirs[1] = oppCards[o * 2 + 1];
        for (let k = 2; k < 7; k++) theirs[k] = mine[k];
        const sc = Cards.evaluate(theirs);
        if (sc > myScore) best = false; else if (sc === myScore) ties++;
      }
      if (best) total += 1 / (ties + 1);
    }
    return total / iters;
  }

  function oppRange(o, style) {
    // rough hand-range cap from what an opponent did this hand
    let cap = 1;
    if (o.pfRaises >= 2) cap = 0.06;
    else if (o.pfRaises === 1) cap = 0.22;
    else if (o.pfCalls > 0) cap = 0.5;
    if (o.postAggr >= 2) cap = Math.min(cap, 0.18);
    else if (o.postAggr === 1) cap = Math.min(cap, 0.4);
    return cap;
  }

  /** Decide an action. Returns {type, to?, think} */
  function decide(ctx, profile) {
    const P = profile || STYLES.tag;
    const L = ctx.legal;
    if (!L) return { type: 'fold' };
    const bb = ctx.bb;
    const stackBB = (ctx.stack + ctx.myBet) / bb;
    const nOpp = Math.max(1, ctx.opponents.length);
    const potAfterCall = ctx.pot + L.callAmt;
    const potOdds = L.callAmt > 0 ? L.callAmt / potAfterCall : 0;
    const checkOrFold = () => (L.canCheck ? { type: 'check' } : { type: 'fold' });
    const call = () => (L.canCheck ? { type: 'check' } : { type: 'call' });
    const raiseTo = (to) => {
      if (!L.canRaise) return call();
      to = Math.round(to / bb * 2) / 2 * bb || to;
      to = clamp(Math.round(to), L.minTo, L.maxTo);
      if (to >= L.maxTo * 0.8) to = L.maxTo; // commit when most of stack
      return { type: to >= L.maxTo ? 'allin' : 'raise', to };
    };

    // ---------------- PREFLOP ----------------
    if (ctx.street === 'preflop') {
      const pct = Cards.preflopPercentile(ctx.hole[0], ctx.hole[1]);
      const noise = (1 - P.skill) * 0.08 * gauss();
      const q = pct + noise; // lower = better
      // fewer players → looser
      const tableFactor = clamp(Math.sqrt(9 / Math.max(2, ctx.players)), 1, 2.2);
      const posFactor = 0.75 + 0.55 * ctx.position;
      const openT = P.pfr * tableFactor * posFactor;
      const vpipT = P.vpip * tableFactor * posFactor;
      const raises = ctx.raisesThisStreet;

      // short stack push/fold
      if (stackBB <= 12) {
        const pushT = clamp(0.08 + (12 - stackBB) * 0.025 + P.aggr * 0.08, 0.08, 0.5) * (raises > 0 ? 0.5 : 1) * tableFactor * 0.8;
        if (q < pushT) return { type: 'allin' };
        if (L.canCheck) return { type: 'check' };
        if (potOdds < 0.2 && q < vpipT) return call();
        return { type: 'fold' };
      }

      if (raises === 0) {
        const limpers = ctx.opponents.filter((o) => o.pfCalls > 0).length;
        if (q < openT) {
          const size = (2.2 + rnd() * 1.0 + P.aggr * 0.5 + limpers) * bb;
          return raiseTo(size);
        }
        if (ctx.isBB && L.canCheck) {
          if (q < openT * 1.4 && rnd() < P.aggr * 0.5) return raiseTo((3 + limpers) * bb);
          return { type: 'check' };
        }
        if (q < vpipT && L.callAmt <= bb) return call();
        if (ctx.isSB && L.callAmt <= bb / 2 + 1 && q < vpipT * 1.6) return call();
        // steal attempt from late position
        if (ctx.position > 0.7 && limpers === 0 && rnd() < P.bluff * 0.8) return raiseTo(2.5 * bb);
        return checkOrFold();
      }

      // facing raise(s)
      const priceFactor = clamp(L.callAmt / (ctx.stack + ctx.myBet), 0, 1); // fraction of stack to call
      const tighten = 1 / (1 + priceFactor * 3) / (raises >= 2 ? 2.2 : 1);
      const threeBetT = P.pfr * 0.38 * tableFactor * tighten;
      const callT = P.vpip * 0.62 * tableFactor * tighten * (1 + P.sticky * 0.5);
      if (q < threeBetT || q < 0.012) {
        if (q < 0.02 || stackBB < 30) return { type: 'allin' };
        return raiseTo(L.currentBet * (2.6 + rnd() * 0.8) + (ctx.pot - L.currentBet) * 0.3);
      }
      if (q < callT) return call();
      if (raises === 1 && pct < 0.55 && rnd() < P.bluff * 0.25 && priceFactor < 0.15) return raiseTo(L.currentBet * 3);
      if (L.callAmt <= bb && q < vpipT) return call();
      return checkOrFold();
    }

    // ---------------- POSTFLOP ----------------
    const ranges = ctx.opponents.map((o) => oppRange(o));
    const iters = Math.round(250 + 450 * P.skill);
    let eq = equity(ctx.hole, ctx.board, ranges, iters);
    eq = clamp(eq + (1 - P.skill) * 0.12 * gauss(), 0, 1);
    const strength = Math.pow(eq, 1 / nOpp); // per-opponent strength
    const potNow = ctx.pot;
    const isRiver = ctx.street === 'river';

    if (L.toCall === 0) {
      // nobody has bet
      const valueT = 0.74 - P.aggr * 0.12;
      if (strength > valueT) {
        if (strength > 0.9 && rnd() < (1 - P.aggr) * 0.35 && !isRiver) return { type: 'check' }; // slowplay
        const frac = 0.45 + rnd() * 0.35 + (strength - valueT) * 0.6;
        return raiseTo(potNow * frac);
      }
      if (ctx.iAmPreflopAggressor && ctx.street === 'flop' && nOpp <= 2 && rnd() < P.aggr * 0.65) {
        return raiseTo(potNow * (0.33 + rnd() * 0.2)); // c-bet
      }
      if (strength > 0.55 && rnd() < P.aggr * 0.4) return raiseTo(potNow * (0.4 + rnd() * 0.25));
      if (rnd() < P.bluff * (nOpp === 1 ? 1 : 0.35) * (0.6 + ctx.position * 0.6)) return raiseTo(potNow * (0.5 + rnd() * 0.3));
      return { type: 'check' };
    }

    // facing a bet
    const raiseT = 0.86 - P.aggr * 0.1;
    if (strength > raiseT && L.canRaise) {
      if (rnd() < 0.25 * (1 - P.aggr) && !isRiver) return call(); // trap
      return raiseTo(L.currentBet * (2.3 + rnd() * 0.7) + potNow * 0.25);
    }
    const margin = 1.0 - P.sticky * 0.35;
    const betSizeFactor = clamp(L.callAmt / Math.max(1, potNow - L.callAmt), 0, 3); // overbets need more
    const required = potOdds * margin + betSizeFactor * 0.03 * P.skill;
    if (eq >= required) {
      if (strength > 0.7 && L.canRaise && rnd() < P.aggr * 0.25) return raiseTo(L.currentBet * 2.5 + potNow * 0.2);
      return call();
    }
    if (!isRiver && nOpp === 1 && L.canRaise && rnd() < P.bluff * 0.22) return raiseTo(L.currentBet * 2.6 + potNow * 0.2);
    if (L.callAmt <= bb && eq > potOdds * 0.6) return call();
    return { type: 'fold' };
  }

  // Bot personas. Each persona is one "slot" with a western and a cyber identity; the client shows the
  // identity of its own skin, so the two skins never mix (avatar 'aN' is drawn per skin too).
  const PERSONAS = [
    { avatar: 'a0', style: 'lag', names: { west: '独狼 Cole', neon: '铁颚 Kade' } },
    { avatar: 'a1', style: 'rock', names: { west: '老警长 Hank', neon: '红眼队长 Rourke' } },
    { avatar: 'a2', style: 'pro', names: { west: '绅士 Sterling', neon: '高管 Sato' } },
    { avatar: 'a3', style: 'tag', names: { west: '红辫子 Annie', neon: '骇客 Nyx' } },
    { avatar: 'a4', style: 'tag', names: { west: '黑寡妇 Vera', neon: '名媛 Celine' } },
    { avatar: 'a5', style: 'station', names: { west: '淘金老汉 Gus', neon: '拾荒者 Moss' } },
    { avatar: 'a6', style: 'maniac', names: { west: '赏金猎人 Rook', neon: '浪人 Kenji' } },
    { avatar: 'a7', style: 'pro', names: { west: '病医生 Wade', neon: '黑市医生 Vex' } },
    { avatar: 'a8', style: 'lag', names: { west: '铁路大亨 Pryce', neon: '赌场大亨 Aurum' } },
    { avatar: 'a9', style: 'novice', names: { west: '夜莺 Lola', neon: '偶像 Pixie' } },
    { avatar: 'a10', style: 'maniac', names: { west: '小牌鬼 Billy', neon: '街头小子 Zip' } },
    { avatar: 'a11', style: 'rock', names: { west: '枪手 Diego', neon: '仿生人 K-9' } },
  ];

  return { STYLES, makeProfile, decide, equity, PERSONAS };
});
