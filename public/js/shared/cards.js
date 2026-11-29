/* Card utilities + fast 7-card hand evaluator. Works in browser (window.PokerCards) and Node (require). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PokerCards = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // card = rank * 4 + suit ; rank 0..12 => 2..A ; suit 0..3 => s h d c
  const RANKS = '23456789TJQKA';
  const SUITS = 'shdc';
  const SUIT_SYMBOLS = ['♠', '♥', '♦', '♣'];
  const RANK_LABEL = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
  const RANK_CN = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

  const rankOf = (c) => c >> 2;
  const suitOf = (c) => c & 3;
  const cardToString = (c) => RANKS[c >> 2] + SUITS[c & 3];
  const parseCard = (s) => (RANKS.indexOf(s[0].toUpperCase()) << 2) | SUITS.indexOf(s[1].toLowerCase());

  // ---- lookup tables over 13-bit rank masks ----
  const POP = new Uint8Array(8192);
  const STRAIGHT_HI = new Int8Array(8192);
  for (let m = 0; m < 8192; m++) {
    let c = 0, x = m;
    while (x) { c += x & 1; x >>= 1; }
    POP[m] = c;
    const mm = (m << 1) | ((m >> 12) & 1); // bit0 = ace-low
    let hi = -1;
    for (let h = 13; h >= 4; h--) {
      if (((mm >> (h - 4)) & 31) === 31) { hi = h - 1; break; }
    }
    STRAIGHT_HI[m] = hi;
  }

  function kickers(mask, n, shift) {
    let v = 0;
    for (let r = 12; r >= 0 && n > 0; r--) {
      if (mask & (1 << r)) { v |= r << shift; shift -= 4; n--; }
    }
    return v;
  }

  const CAT = { HIGH: 0, PAIR: 1, TWO_PAIR: 2, TRIPS: 3, STRAIGHT: 4, FLUSH: 5, FULL_HOUSE: 6, QUADS: 7, STRAIGHT_FLUSH: 8 };
  const cnt = new Uint8Array(13);

  /** Evaluate 5..7 cards. Returns an integer; higher is better. */
  function evaluate(cards) {
    let s0 = 0, s1 = 0, s2 = 0, s3 = 0, mask = 0;
    cnt.fill(0);
    for (let i = 0; i < cards.length; i++) {
      const c = cards[i], r = c >> 2, b = 1 << r;
      cnt[r]++;
      mask |= b;
      switch (c & 3) { case 0: s0 |= b; break; case 1: s1 |= b; break; case 2: s2 |= b; break; default: s3 |= b; }
    }
    const fm = POP[s0] >= 5 ? s0 : POP[s1] >= 5 ? s1 : POP[s2] >= 5 ? s2 : POP[s3] >= 5 ? s3 : 0;
    if (fm) {
      const sh = STRAIGHT_HI[fm];
      if (sh >= 0) return (8 << 20) | (sh << 16);
      return (5 << 20) | kickers(fm, 5, 16);
    }
    let quad = -1, t1 = -1, t2 = -1, p1 = -1, p2 = -1;
    for (let r = 12; r >= 0; r--) {
      const n = cnt[r];
      if (n === 4) quad = r;
      else if (n === 3) { if (t1 < 0) t1 = r; else if (t2 < 0) t2 = r; }
      else if (n === 2) { if (p1 < 0) p1 = r; else if (p2 < 0) p2 = r; }
    }
    if (quad >= 0) return (7 << 20) | (quad << 16) | kickers(mask & ~(1 << quad), 1, 12);
    if (t1 >= 0 && (t2 >= 0 || p1 >= 0)) return (6 << 20) | (t1 << 16) | (Math.max(t2, p1) << 12);
    const sh = STRAIGHT_HI[mask];
    if (sh >= 0) return (4 << 20) | (sh << 16);
    if (t1 >= 0) return (3 << 20) | (t1 << 16) | kickers(mask & ~(1 << t1), 2, 12);
    if (p1 >= 0 && p2 >= 0) return (2 << 20) | (p1 << 16) | (p2 << 12) | kickers(mask & ~(1 << p1) & ~(1 << p2), 1, 8);
    if (p1 >= 0) return (1 << 20) | (p1 << 16) | kickers(mask & ~(1 << p1), 3, 12);
    return kickers(mask, 5, 16);
  }

  const categoryOf = (score) => score >> 20;
  const nib = (score, i) => (score >> (16 - 4 * i)) & 15;

  const CAT_NAMES = ['高牌', '一对', '两对', '三条', '顺子', '同花', '葫芦', '四条', '同花顺'];

  function handName(score) {
    const cat = categoryOf(score);
    const a = RANK_CN[nib(score, 0)], b = RANK_CN[nib(score, 1)];
    switch (cat) {
      case 0: return `高牌 ${a}`;
      case 1: return `一对 ${a}`;
      case 2: return `两对 ${a} 和 ${b}`;
      case 3: return `三条 ${a}`;
      case 4: return `顺子 (到 ${a})`;
      case 5: return `同花 (${a} 高)`;
      case 6: return `葫芦 (${a} 带 ${b})`;
      case 7: return `四条 ${a}`;
      case 8: return nib(score, 0) === 12 ? '皇家同花顺' : `同花顺 (到 ${a})`;
    }
    return '';
  }

  /** Best 5 cards out of 5..7 for highlighting at showdown. */
  function bestFive(cards) {
    const n = cards.length;
    if (n <= 5) return { score: evaluate(cards), cards: cards.slice() };
    let best = -1, bestCards = null;
    const pick = new Array(5);
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) for (let c = b + 1; c < n; c++)
      for (let d = c + 1; d < n; d++) for (let e = d + 1; e < n; e++) {
        pick[0] = cards[a]; pick[1] = cards[b]; pick[2] = cards[c]; pick[3] = cards[d]; pick[4] = cards[e];
        const s = evaluate(pick);
        if (s > best) { best = s; bestCards = pick.slice(); }
      }
    return { score: best, cards: bestCards };
  }

  // ---- preflop strength (Chen formula -> percentile among 1326 combos) ----
  function chen(r1, r2, suited) {
    const hi = Math.max(r1, r2), lo = Math.min(r1, r2);
    const val = (r) => (r === 12 ? 10 : r === 11 ? 8 : r === 10 ? 7 : r === 9 ? 6 : (r + 2) / 2);
    let s = val(hi);
    if (hi === lo) return Math.max(5, s * 2);
    if (suited) s += 2;
    const gap = hi - lo - 1;
    s -= gap === 0 ? 0 : gap === 1 ? 1 : gap === 2 ? 2 : gap === 3 ? 4 : 5;
    if (gap <= 1 && hi < 10) s += 1;
    return Math.ceil(s);
  }
  // PCT[hi*13+lo + (suited?169:0)] = fraction of combos strictly better (0 = best)
  const PCT = new Float32Array(338);
  (function buildPct() {
    const combos = [];
    for (let a = 0; a < 52; a++) for (let b = a + 1; b < 52; b++) {
      const r1 = a >> 2, r2 = b >> 2, suited = (a & 3) === (b & 3);
      // tie-break by high card so ranking is total-ish
      combos.push({ key: idx(r1, r2, suited), v: chen(r1, r2, suited) + Math.max(r1, r2) * 0.01 + Math.min(r1, r2) * 0.001 });
    }
    combos.sort((x, y) => y.v - x.v);
    const seen = new Set();
    for (let i = 0; i < combos.length; i++) {
      if (!seen.has(combos[i].key)) { seen.add(combos[i].key); PCT[combos[i].key] = i / combos.length; }
    }
  })();
  function idx(r1, r2, suited) {
    const hi = Math.max(r1, r2), lo = Math.min(r1, r2);
    return hi * 13 + lo + (suited && hi !== lo ? 169 : 0);
  }
  /** 0 = best possible hand (AA), ~1 = worst (72o) */
  function preflopPercentile(c1, c2) {
    return PCT[idx(c1 >> 2, c2 >> 2, (c1 & 3) === (c2 & 3))];
  }

  return {
    RANKS, SUITS, SUIT_SYMBOLS, RANK_LABEL, CAT, CAT_NAMES,
    rankOf, suitOf, cardToString, parseCard,
    evaluate, categoryOf, handName, bestFive, preflopPercentile, chen,
  };
});
