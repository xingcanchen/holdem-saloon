// Run: node test/server.test.js — hostile HTTP requests and WebSocket messages must get an error reply or be
// ignored; they must never crash the server (which would drop every table) or leave a room stuck.
const assert = require('assert');
const net = require('net');
const WebSocket = require('ws');
const { startServer } = require('../server/server.js');

// Send one WebSocket text message and resolve with the close code the server answers with.
function wsSend(port, payload) {
  return new Promise((resolve) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    ws.on('error', () => {});
    ws.on('open', () => ws.send(payload));
    ws.on('close', (code) => resolve(code));
    setTimeout(() => { ws.terminate(); resolve('open'); }, 1500);
  });
}

// Send one raw request line and return the status code of the reply (0 if the connection drops).
function raw(port, target) {
  return new Promise((resolve) => {
    const s = net.connect(port, '127.0.0.1', () => s.write(`GET ${target} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`));
    let data = '';
    s.on('data', (d) => { data += d; });
    s.on('error', () => resolve(0));
    s.on('close', () => { const m = /^HTTP\/1\.1 (\d{3})/.exec(data); resolve(m ? Number(m[1]) : 0); });
  });
}

// A bare protocol client: send() takes an object or a raw string, wait() resolves on the first matching message.
function client(port) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  const c = { msgs: [], handlers: [] };
  ws.on('error', () => {});
  ws.on('message', (d) => {
    let m;
    try { m = JSON.parse(d); } catch (e) { return; }
    c.msgs.push(m);
    for (const h of c.handlers.slice()) h(m);
  });
  c.open = new Promise((r) => ws.on('open', r));
  c.send = (m) => ws.send(typeof m === 'string' ? m : JSON.stringify(m));
  c.wait = (pred, ms = 8000, what = 'a message') => new Promise((res, rej) => {
    const found = c.msgs.find(pred);
    if (found) return res(found);
    const t = setTimeout(() => rej(new Error('timeout waiting for ' + what)), ms);
    const h = (m) => { if (pred(m)) { clearTimeout(t); c.handlers.splice(c.handlers.indexOf(h), 1); res(m); } };
    c.handlers.push(h);
  });
  c.close = () => ws.terminate();
  return c;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mySeat = (m) => (m.t === 'batch' || m.t === 'sync') && m.me && m.me.length;

// hello + createRoom; resolves with the client, its seat and the 'joined' reply
async function host(port, cfg, buyIn = 5000) {
  const c = client(port);
  await c.open;
  c.send({ t: 'hello', name: 'Host' });
  await c.wait((m) => m.t === 'welcome');
  c.send({ t: 'createRoom', cfg, buyIn });
  const joined = await c.wait((m) => m.t === 'joined');
  const seat = (await c.wait(mySeat)).me[0];
  return { c, seat, joined };
}

(async () => {
  const srv = await startServer({ port: 18900, host: '127.0.0.1', log: () => {} });
  const port = srv.port;
  const alive = async (why) => assert.strictEqual(await raw(port, '/'), 200, `server must still be up after ${why}`);
  try {
    // ---- HTTP ----
    const bad = ['/%', '/%E0%A4%A', '/%FF', '/%C0%80', '/%00', '/index.html%00.png', 'http://[::1'];
    for (const t of bad) {
      const code = await raw(port, t);
      assert.ok(code >= 400 && code < 500, `${t} should get a 4xx reply, got ${code}`);
    }
    assert.strictEqual(await raw(port, '/..%2Fserver%2Fserver.js'), 403, 'path traversal must be refused');
    assert.strictEqual(await raw(port, '/..%2Fpublic-old%2Fx'), 403, 'sibling folders of public/ must be refused');
    assert.strictEqual(await raw(port, '/nope.webp'), 404);
    assert.strictEqual(await raw(port, '/assets/ui/card_back.webp'), 200);
    await alive('malformed HTTP requests');

    // ---- WebSocket: frames and wrong-typed fields ----
    // an oversized message (limit 16 KB) closes only that connection (1009)
    assert.strictEqual(await wsSend(port, 'x'.repeat(20000)), 1009, 'oversized message should close the socket with 1009');
    const deep = '['.repeat(5000) + ']'.repeat(5000);
    const lobbyBad = [
      '{"t":"hello","name":{"toString":1}}',
      '{"t":"hello","avatar":{"toString":1}}',
      `{"t":"hello","name":${deep}}`,
    ];
    for (const p of lobbyBad) { const c = client(port); await c.open; c.send(p); await sleep(100); c.close(); }
    await alive('wrong-typed hello fields');
    {
      const c = client(port); await c.open;
      c.send({ t: 'hello', name: 'P' }); await c.wait((m) => m.t === 'welcome');
      c.send('{"t":"createRoom","cfg":{"bb":{"toString":1},"name":{"toString":1},"password":{"toString":1}},"buyIn":{"toString":1}}');
      await sleep(200); c.close();
    }
    await alive('wrong-typed createRoom fields');
    {
      const { c } = await host(port, { seats: 2 });
      for (const p of [
        '{"t":"chat","text":{"toString":1}}', '{"t":"emote","id":{"toString":1}}',
        '{"t":"rebuy","seat":{"toString":1}}', '{"t":"rebuy","seat":0,"amount":{"toString":1}}',
        '{"t":"sitOut","seat":{"toString":1}}', '{"t":"standUp","seat":{"toString":1}}', '{"t":"action","seat":{"toString":1}}',
      ]) c.send(p);
      await sleep(300); c.close();
    }
    await alive('wrong-typed in-room fields');

    // ---- WebSocket: protocol misuse ----
    { // a second hello on the same socket is ignored (it used to leave a ghost player behind)
      const c = client(port); await c.open;
      c.send({ t: 'hello', name: 'A' }); await c.wait((m) => m.t === 'welcome');
      c.send({ t: 'hello', name: 'B' }); await sleep(400);
      assert.strictEqual(c.msgs.filter((m) => m.t === 'welcome').length, 1, 'second hello must be ignored');
      c.close();
    }
    { // a non-numeric rebuy is refused and the stack stays a number
      const { c, seat } = await host(port, { seats: 3 }, 5000);
      c.send({ t: 'rebuy', seat, amount: 'abc' });
      assert.strictEqual((await c.wait((m) => m.t === 'rebuyResult')).amount, 0);
      c.send({ t: 'leaveRoom' });
      assert.strictEqual((await c.wait((m) => m.t === 'leftRoom')).chips, 5000, 'cash-out after a bad rebuy');
      c.close();
    }
    { // minBuyIn above maxBuyIn is corrected, so joiners are never charged more than the maximum
      const { c, joined } = await host(port, { bb: 100, minBuyIn: 1e9 }, 5000);
      assert.ok(joined.info.maxBuyIn >= joined.info.minBuyIn, 'maxBuyIn must not be below minBuyIn');
      assert.ok(joined.buyIn <= joined.info.maxBuyIn, 'buy-in must not exceed maxBuyIn');
      c.close();
    }
    { // with no buy-in given, the charge is the chips actually seated (the 100 BB default can be below minBuyIn)
      const c = client(port); await c.open;
      c.send({ t: 'hello', name: 'P' }); await c.wait((m) => m.t === 'welcome');
      c.send({ t: 'createRoom', cfg: { bb: 100, minBuyIn: 20000, maxBuyIn: 30000 } });
      const joined = await c.wait((m) => m.t === 'joined');
      assert.strictEqual(joined.buyIn, 20000, 'default buy-in must be raised to minBuyIn');
      await c.wait(mySeat);
      c.send({ t: 'leaveRoom' });
      assert.strictEqual((await c.wait((m) => m.t === 'leftRoom')).chips, 20000, 'cash-out must equal the charged buy-in');
      c.close();
    }
    { // an unknown action type on your own turn must not stop the turn clock
      const { c, seat } = await host(port, { seats: 2, speed: 'fast', turnTime: 2 }, 5000);
      c.send({ t: 'start' });
      const turn = await c.wait((m) => (m.t === 'batch' || m.t === 'sync') && m.legal && m.legal.seat === seat, 15000, 'my turn');
      c.send({ t: 'action', seat: turn.legal.seat, type: 'dance' });
      const acted = (m) => m.t === 'batch' && (m.events || []).some((e) => e.type === 'action' && e.seat === seat);
      c.msgs.length = 0;
      await c.wait(acted, 8000, 'the turn timer to act'); // the turn timer still acts for the player
      c.close();
    }
    await alive('protocol misuse');

    // ---- leaving and topping up ----
    const join = async (roomId, name) => {
      const c = client(port); await c.open;
      c.send({ t: 'hello', name }); await c.wait((m) => m.t === 'welcome');
      c.send({ t: 'joinRoom', roomId, buyIn: 5000 }); await c.wait((m) => m.t === 'joined');
      const seat = (await c.wait(mySeat)).me[0];
      return { c, seat };
    };
    const isTurn = (seat) => (m) => (m.t === 'batch' || m.t === 'sync') && m.legal && m.legal.seat === seat;
    const actionBy = (seat) => (m) => m.t === 'batch' && (m.events || []).some((e) => e.type === 'action' && e.seat === seat);
    const handWon = (m) => m.t === 'batch' && (m.events || []).some((e) => e.type === 'win');
    const winOf = (m) => m.events.find((e) => e.type === 'win');
    { // a player who leaves mid-hand folds at once, also out of turn; it used to check on and could win a pot that then vanished
      const A = await host(port, { seats: 2, speed: 'fast', turnTime: 0 }, 5000);
      const B = await join(A.joined.info.id, 'B');
      // A plays along until it is B's turn (with no turn clock the table would otherwise wait on A)
      let aPlays = true;
      A.c.handlers.push((m) => { if (aPlays && isTurn(A.seat)(m)) A.c.send({ t: 'action', seat: A.seat, type: m.legal.canCheck ? 'check' : 'call' }); });
      A.c.send({ t: 'start' });
      await B.c.wait(isTurn(B.seat), 15000, "B's turn");
      aPlays = false;
      B.c.msgs.length = 0;
      A.c.send({ t: 'leaveRoom' }); await A.c.wait((m) => m.t === 'leftRoom');
      const ev = (await B.c.wait(actionBy(A.seat), 8000, "the leaver's fold")).events.find((e) => e.type === 'action' && e.seat === A.seat);
      assert.strictEqual(ev.action, 'fold', `a seat whose player left must fold, got ${ev.action}`);
      const win = winOf(await B.c.wait(handWon, 8000, 'the hand to end'));
      assert.ok(win.pots.every((p) => p.winners.every((w) => w.seat === B.seat)), 'the player still in wins the pot');
      A.c.close(); B.c.close();
    }
    { // an all-in player who leaves gives the hand up too: the whole pot goes to the player still in, none of it vanishes
      const A = await host(port, { seats: 2, speed: 'fast', turnTime: 0 }, 5000);
      const B = await join(A.joined.info.id, 'B');
      let bPlays = true;
      B.c.handlers.push((m) => { if (bPlays && isTurn(B.seat)(m)) B.c.send({ t: 'action', seat: B.seat, type: m.legal.canCheck ? 'check' : 'call' }); });
      A.c.send({ t: 'start' });
      await A.c.wait(isTurn(A.seat), 15000, "A's turn");
      bPlays = false;
      A.c.send({ t: 'action', seat: A.seat, type: 'allin' });
      await B.c.wait(isTurn(B.seat), 8000, "B's turn facing the all-in");
      B.c.msgs.length = 0;
      A.c.send({ t: 'leaveRoom' });
      assert.strictEqual((await A.c.wait((m) => m.t === 'leftRoom')).chips, 0, 'an all-in player has nothing left to cash out');
      const win = winOf(await B.c.wait(handWon, 8000, 'the hand to end'));
      const total = win.pots.reduce((a, p) => a + p.amount, 0);
      assert.ok(win.pots.every((p) => p.winners.every((w) => w.seat === B.seat)), 'the player still in wins the pot');
      assert.ok(total >= 5000 + 50, `the leaver's whole all-in stays in the pot, pot was ${total}`);
      A.c.close(); B.c.close();
    }
    { // the last player still in leaves before the pot is paid out: they take the pot with them
      const A = await host(port, { seats: 2, speed: 'slow', turnTime: 0 }, 5000);
      const B = await join(A.joined.info.id, 'B');
      let bPlays = true;
      B.c.handlers.push((m) => { if (bPlays && isTurn(B.seat)(m)) B.c.send({ t: 'action', seat: B.seat, type: m.legal.canCheck ? 'check' : 'call' }); });
      A.c.send({ t: 'start' });
      await A.c.wait(isTurn(A.seat), 20000, "A's turn");
      bPlays = false;
      A.c.send({ t: 'action', seat: A.seat, type: 'allin' });
      await B.c.wait(isTurn(B.seat), 8000, "B's turn facing the all-in");
      A.c.send({ t: 'leaveRoom' }); await A.c.wait((m) => m.t === 'leftRoom');
      B.c.send({ t: 'leaveRoom' }); // within the 1.4 s before the pot is paid
      assert.strictEqual((await B.c.wait((m) => m.t === 'leftRoom')).chips, 10000, 'the winner takes the whole pot when leaving');
      A.c.close(); B.c.close();
    }
    { // a top-up bought during a hand is paid back when the player leaves before the hand ends
      const A = await host(port, { seats: 2, speed: 'fast', turnTime: 0 }, 5000);
      A.c.send({ t: 'start' });
      const turn = await A.c.wait(isTurn(A.seat), 15000, "A's turn"); // the hand is running and waiting for A
      A.c.send({ t: 'rebuy', seat: A.seat, amount: 2000 });
      assert.strictEqual((await A.c.wait((m) => m.t === 'rebuyResult')).amount, 2000);
      A.c.send({ t: 'leaveRoom' });
      const chips = (await A.c.wait((m) => m.t === 'leftRoom')).chips;
      assert.strictEqual(chips, turn.legal.stack + 2000, 'cash-out must include the 2000 top-up');
      A.c.close();
    }
    { // a started room where every human stood up deals again when someone sits down
      const A = await host(port, { seats: 3, speed: 'fast', turnTime: 2 }, 5000);
      A.c.send({ t: 'start' });
      await A.c.wait((m) => m.t === 'batch' && (m.events || []).some((e) => e.type === 'handStart'), 15000);
      A.c.msgs.length = 0;
      A.c.send({ t: 'standUp', seat: A.seat }); await A.c.wait((m) => m.t === 'cashOut');
      await A.c.wait(handWon, 20000, 'the bots to finish the hand');
      await sleep(3000); // the next deal is due within 4.2 s x 0.55 (fast) of the hand's end; with no human it never comes
      const B = await join(A.joined.info.id, 'B');
      B.c.msgs.length = 0;
      await B.c.wait((m) => m.t === 'batch' && (m.events || []).some((e) => e.type === 'handStart'), 10000, 'a new hand after sitting down');
      A.c.close(); B.c.close();
    }
    await alive('leave and top-up cases');
    console.log(`server ok: ${bad.length} bad HTTP requests, 1 oversized frame, ${lobbyBad.length + 8} wrong-typed messages, 5 misuse and 5 leave/top-up cases handled`);
  } finally {
    srv.close();
  }
  process.exit(0); // reconnect-grace timers of the closed test sockets would keep the process alive for 90 s
})().catch((e) => { console.error(e); process.exit(1); });
