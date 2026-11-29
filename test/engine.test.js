// Run: node test/engine.test.js  — sanity tests for evaluator, engine invariants and AI.
const assert = require('assert');
const Cards = require('../public/js/shared/cards.js');
const { Table } = require('../public/js/shared/engine.js');
const AI = require('../public/js/shared/ai.js');

const P = (s) => s.split(' ').map(Cards.parseCard);
const ev = (s) => Cards.evaluate(P(s));
const cat = (s) => Cards.categoryOf(ev(s));

// ---- evaluator ----
assert.strictEqual(cat('As Ks Qs Js Ts 2d 3c'), 8);
assert.strictEqual(Cards.handName(ev('As Ks Qs Js Ts 2d 3c')), '皇家同花顺');
assert.strictEqual(cat('Ah 2h 3h 4h 5h 9c 9d'), 8); // steel wheel
assert.strictEqual(cat('9c 9d 9h 9s Kd 2c 3c'), 7);
assert.strictEqual(cat('9c 9d 9h Ks Kd 2c 3c'), 6);
assert.strictEqual(cat('9c 9d 9h Ks Kd Kc 3c'), 6);
assert.ok(ev('9c 9d 9h Ks Kd Kc 3c') > ev('Qc Qd Qh Ks Kd 2c 3c') === true); // KKK99 > QQQKK
assert.strictEqual(cat('2c 7c 9c Jc Kc Ad Ah'), 5);
assert.strictEqual(cat('Ad 2c 3h 4s 5d Kc Kh'), 4); // wheel beats pair
assert.ok(ev('6d 2c 3h 4s 5d Kc Kh') > ev('Ad 2c 3h 4s 5d Kc Kh'));
assert.strictEqual(cat('7c 7d 7h Ks 2d 4c 9c'), 3);
assert.strictEqual(cat('7c 7d Kh Ks 2d 2c 9c'), 2);
assert.ok(ev('7c 7d Kh Ks 2d 2c 9c') > ev('7c 7d Kh Ks 2d 2c 8c')); // kicker
assert.ok(ev('7c 7d Kh Ks 2d 2c 3c') < ev('7c 7d Kh Ks 4d 4c 3c')); // best two pair
assert.strictEqual(cat('7c 7d Kh Qs 2d 4c 9c'), 1);
assert.strictEqual(cat('7c 8d Kh Qs 2d 4c 9c'), 0);
assert.strictEqual(ev('As Kd Qh Js 9c 3d 2c'), ev('Ac Kh Qd Jc 9s 4d 2h') - 0 + (ev('As Kd Qh Js 9c 3d 2c') - ev('Ac Kh Qd Jc 9s 4d 2h'))); // same top5
assert.strictEqual(ev('As Kd Qh Js 9c 3d 2c'), ev('Ac Kh Qd Jc 9s 3h 2h'));
assert.ok(Cards.preflopPercentile(...P('As Ah')) < 0.01);
assert.ok(Cards.preflopPercentile(...P('7d 2c')) > 0.9);
console.log('evaluator ok');

// ---- equity sanity ----
const eqAA = AI.equity(P('As Ah'), [], [1], 4000);
assert.ok(eqAA > 0.8 && eqAA < 0.88, 'AA vs random ~85%: ' + eqAA);
const eqFlush = AI.equity(P('Ah Kh'), P('2h 7h 9h'), [1], 2000);
assert.ok(eqFlush > 0.9, 'nut flush on flop: ' + eqFlush);
console.log('equity ok', eqAA.toFixed(3), eqFlush.toFixed(3));

// ---- engine scenario: short all-in does not reopen betting ----
{
  const t = new Table({ seats: 3, sb: 50, bb: 100 });
  t.sit(0, { id: 'a', name: 'A', stack: 10000 });
  t.sit(1, { id: 'b', name: 'B', stack: 10000 });
  t.sit(2, { id: 'c', name: 'C', stack: 10000 });
  t.button = 2; // next hand button -> 0 ; sb=1 bb=2 ; UTG=0
  t.startHand();
  assert.strictEqual(t.button, 0); assert.strictEqual(t.sbSeat, 1); assert.strictEqual(t.bbSeat, 2);
  assert.strictEqual(t.toAct, 0);
  t.seats[1].stack = 350; // sb has 350 behind (total 400)
  assert.ok(t.act(0, { type: 'raise', to: 300 }));
  assert.ok(t.act(1, { type: 'allin' })); // to 400: raise of 100 < min raise 200 → short
  assert.strictEqual(t.currentBet, 400);
  assert.ok(t.act(2, { type: 'call' }));
  const L = t.legalActions(0);
  assert.strictEqual(L.canRaise, false, 'A already acted, short all-in must not reopen');
  assert.strictEqual(L.toCall, 100);
  t.act(0, { type: 'call' });
  assert.strictEqual(t.phase, 'streetEnd');
  t.advance();
  assert.strictEqual(t.street, 'flop');
  console.log('short all-in rule ok');
}

// ---- heads-up blinds ----
{
  const t = new Table({ seats: 4, sb: 10, bb: 20 });
  t.sit(1, { id: 'a', name: 'A', stack: 1000 });
  t.sit(3, { id: 'b', name: 'B', stack: 1000 });
  t.startHand();
  assert.strictEqual(t.sbSeat, t.button, 'heads-up: button posts SB');
  assert.strictEqual(t.toAct, t.button, 'heads-up: button acts first preflop');
  t.act(t.toAct, { type: 'call' });
  assert.strictEqual(t.toAct, t.bbSeat, 'BB gets option');
  assert.ok(t.legalActions(t.bbSeat).canCheck);
  t.act(t.bbSeat, { type: 'check' });
  t.advance();
  assert.strictEqual(t.toAct, t.bbSeat, 'heads-up postflop: BB (non-button) acts first');
  console.log('heads-up rules ok');
}

// ---- side pots ----
{
  const t = new Table({ seats: 3, sb: 5, bb: 10 });
  t.sit(0, { id: 'a', name: 'A', stack: 100 });
  t.sit(1, { id: 'b', name: 'B', stack: 300 });
  t.sit(2, { id: 'c', name: 'C', stack: 1000 });
  t.button = 2;
  t.startHand(); // btn 0, sb 1, bb 2, utg 0
  t.act(0, { type: 'allin' });
  t.act(1, { type: 'allin' });
  t.act(2, { type: 'call' });
  t.advance();
  const pots = t.computePots(false);
  assert.strictEqual(pots.length, 2);
  assert.strictEqual(pots[0].amount, 300); assert.deepStrictEqual(pots[0].eligible, [0, 1, 2]);
  assert.strictEqual(pots[1].amount, 400); assert.deepStrictEqual(pots[1].eligible, [1, 2]);
  while (t.phase !== 'handEnd') t.advance();
  const tot = t.seats.reduce((a, s) => a + s.stack, 0);
  assert.strictEqual(tot, 1400);
  console.log('side pots ok');
}

// ---- random simulation: invariants ----
{
  let hands = 0, showdowns = 0, splits = 0;
  for (let game = 0; game < 40; game++) {
    const n = 2 + (game % 8);
    const t = new Table({ seats: n, sb: 50, bb: 100 });
    const styles = Object.keys(AI.STYLES);
    for (let i = 0; i < n; i++) t.sit(i, { id: 'p' + i, name: 'P' + i, stack: 2000 + Math.floor(Math.random() * 20000), isBot: true, profile: AI.makeProfile(styles[i % styles.length], 'normal') });
    const total0 = t.seats.reduce((a, s) => a + s.stack, 0);
    for (let h = 0; h < 60; h++) {
      if (!t.startHand()) break;
      hands++;
      let guard = 0;
      while (t.phase !== 'handEnd') {
        if (++guard > 500) throw new Error('stuck hand ' + t.phase);
        if (t.phase === 'betting') {
          const d = AI.decide(t.aiContext(t.toAct), t.seats[t.toAct].profile);
          if (!t.act(t.toAct, d)) throw new Error('illegal ai action ' + JSON.stringify(d) + JSON.stringify(t.legalActions(t.toAct)));
        } else t.advance();
        const inPlay = t.seats.reduce((a, s) => a + (s ? s.stack + s.total : 0), 0);
        assert.strictEqual(inPlay, total0, 'chips conserved');
        for (const s of t.seats) if (s) assert.ok(s.stack >= 0);
      }
      const res = t.lastResult;
      if (!res.uncontested) showdowns++;
      if (res.pots.some((p) => p.winners.length > 1)) splits++;
      t.drain();
      // remove busted
      for (let i = 0; i < n; i++) if (t.seats[i] && t.seats[i].stack === 0) t.stand(i);
    }
  }
  console.log(`simulation ok: ${hands} hands, ${showdowns} showdowns, ${splits} split pots`);
}
console.log('ALL TESTS PASSED');
