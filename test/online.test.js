// Run: node test/online.test.js — spins up the server, connects two players over WebSocket and plays hands.
const assert = require('assert');
const WebSocket = require('ws');
const { startServer } = require('../server/server.js');

function client(port, name) {
  const ws = new WebSocket(`ws://localhost:${port}/ws`);
  const c = { ws, name, msgs: [], seat: -1, hands: new Set(), legalCount: 0, cashOut: null, handlers: [] };
  ws.on('message', (d) => {
    const m = JSON.parse(d);
    c.msgs.push(m);
    if (m.t === 'batch' || m.t === 'sync') {
      if (m.me && m.me.length) c.seat = m.me[0];
      const evs = m.events || [];
      for (const e of evs) if (e.type === 'handStart') c.hands.add(e.handNo);
      // hidden info check: other players' hole cards must be masked
      for (const e of evs) {
        if (e.type === 'dealHole') for (const [s, cards] of Object.entries(e.cards)) {
          if (Number(s) !== c.seat) assert.ok(cards.every((x) => x === -1), 'opponent cards leaked');
          else assert.ok(cards.every((x) => x >= 0), 'own cards missing');
        }
      }
      if (m.legal) {
        c.legalCount++;
        const L = m.legal;
        const type = L.canCheck ? 'check' : (L.callAmt < L.stack * 0.3 ? 'call' : 'fold');
        setTimeout(() => ws.send(JSON.stringify({ t: 'action', seat: L.seat, type })), 20);
      }
    }
    if (m.t === 'leftRoom') c.cashOut = m.chips;
    for (const h of c.handlers.slice()) h(m);
  });
  c.wait = (pred, ms = 15000) => new Promise((res, rej) => {
    const found = c.msgs.find(pred);
    if (found) return res(found);
    const t = setTimeout(() => rej(new Error(`${name}: timeout waiting`)), ms);
    const h = (m) => { if (pred(m)) { clearTimeout(t); c.handlers.splice(c.handlers.indexOf(h), 1); res(m); } };
    c.handlers.push(h);
  });
  c.send = (m) => ws.send(JSON.stringify(m));
  c.open = new Promise((r) => ws.on('open', r));
  return c;
}

(async () => {
  const srv = await startServer({ port: 17777, log: () => {} });
  const a = client(srv.port, 'Alice');
  const b = client(srv.port, 'Bob');
  await Promise.all([a.open, b.open]);
  a.send({ t: 'hello', name: 'Alice', avatar: 'av_cowgirl' });
  b.send({ t: 'hello', name: 'Bob', avatar: 'av_outlaw' });
  await a.wait((m) => m.t === 'welcome');
  await b.wait((m) => m.t === 'welcome');

  a.send({ t: 'createRoom', cfg: { name: 'Test', seats: 4, sb: 50, bb: 100, difficulty: 'normal', speed: 'fast', turnTime: 5 }, buyIn: 10000, name: 'Alice', avatar: 'av_cowgirl' });
  const joinedA = await a.wait((m) => m.t === 'joined');
  assert.strictEqual(joinedA.buyIn, 10000);
  const rooms = await b.wait((m) => m.t === 'rooms' && m.rooms.length === 1);
  const roomId = rooms.rooms[0].id;
  b.send({ t: 'joinRoom', roomId, buyIn: 8000, name: 'Bob', avatar: 'av_outlaw' });
  await b.wait((m) => m.t === 'joined');
  const info = await a.wait((m) => m.t === 'room' && m.info.humanCount === 2);
  assert.strictEqual(info.info.started, false);
  // bots fill the rest
  const sync = await b.wait((m) => m.t === 'sync' && m.snap.seats.filter((s) => s && s.isBot).length === 2);
  assert.ok(sync);
  // only the host may start
  b.send({ t: 'start' });
  await new Promise((r) => setTimeout(r, 300));
  assert.ok(!a.msgs.some((m) => m.t === 'room' && m.info.started), 'non-host started the game');
  a.send({ t: 'start' });
  await a.wait((m) => m.t === 'room' && m.info.started);

  // chat
  b.send({ t: 'chat', text: '你好' });
  await a.wait((m) => m.t === 'chat' && m.text === '你好' && m.from === 'Bob');

  // play until 4 hands done
  await new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('hands did not progress: ' + a.hands.size)), 60000);
    const iv = setInterval(() => { if (a.hands.size >= 4 && b.hands.size >= 4) { clearInterval(iv); clearTimeout(t); res(); } }, 200);
  });
  assert.ok(a.legalCount > 0 && b.legalCount > 0, 'both humans got turns');

  // disconnect + reconnect Bob with token
  const token = b.msgs.find((m) => m.t === 'welcome').token;
  b.ws.terminate();
  await a.wait((m) => m.t === 'room' && m.info.humans.some((h) => h.name === 'Bob' && !h.connected));
  const b2 = client(srv.port, 'Bob2');
  await b2.open;
  b2.send({ t: 'hello', token, name: 'Bob' });
  const resumed = await b2.wait((m) => m.t === 'joined' && m.resumed);
  assert.ok(resumed);
  await b2.wait((m) => m.t === 'sync' && m.me.length === 1);

  // leave → cash out
  b2.send({ t: 'leaveRoom' });
  const left = await b2.wait((m) => m.t === 'leftRoom');
  assert.ok(typeof left.chips === 'number');
  a.send({ t: 'leaveRoom' });
  await a.wait((m) => m.t === 'leftRoom');
  await new Promise((r) => setTimeout(r, 200));
  assert.strictEqual(srv.rooms.size, 0, 'empty room closed');

  console.log(`online ok: hands=${a.hands.size}, alice turns=${a.legalCount}, bob turns=${b.legalCount}, bob cashout=${left.chips}`);
  a.ws.close(); b2.ws.close();
  srv.close();
  setTimeout(() => process.exit(0), 100);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
