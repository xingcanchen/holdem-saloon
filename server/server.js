/* Hold'em Saloon server: serves the web client and hosts online rooms over WebSocket.
 * Run standalone:  node server/server.js [port]      (default 7777, env PORT also works) */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const { Room } = require('../public/js/shared/room.js');

const PUBLIC = path.join(__dirname, '..', 'public');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.json': 'application/json', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4',
};
const RECONNECT_GRACE_MS = 90 * 1000;
const AVATAR_RE = /^a(\d|1[01])$/; // avatar slots a0..a11 (each skin draws its own portrait)

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')) out.push(a.address);
    }
  }
  return out;
}

// Client fields are untyped JSON: only numbers and strings are ever converted. Converting an object such as
// {"toString":1} (TypeError) or a deeply nested array (RangeError) would throw and stop the whole server.
const prim = (v) => (typeof v === 'number' || typeof v === 'string' ? v : undefined);
const clampInt = (v, lo, hi, def) => {
  const n = Math.floor(Number(prim(v)));
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : def;
};
const str = (v) => (prim(v) === undefined ? '' : String(v));
const cleanName = (s, def) => str(s).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 16) || def;
const cleanAvatar = (v, def) => (typeof v === 'string' && AVATAR_RE.test(v) ? v : def);

function startServer(opts = {}) {
  const log = opts.log || ((...a) => console.log('[server]', ...a));
  const rooms = new Map();
  const clients = new Map(); // token -> client
  let roomSerial = 0;
  let actualPort = 0;

  // ---------------- HTTP ----------------
  const server = http.createServer((req, res) => {
    // A malformed request (bad percent-escape, null byte, broken absolute URL) gets a 400;
    // it must never throw here, because that would take every table on this server down.
    let url, p;
    try {
      url = new URL(req.url, 'http://x');
      p = decodeURIComponent(url.pathname);
    } catch (e) {
      res.writeHead(400); res.end('Bad request'); return;
    }
    if (url.pathname === '/api/info') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ app: 'holdem-saloon', port: actualPort, addresses: lanAddresses(), rooms: rooms.size }));
      return;
    }
    if (p.includes('\0')) { res.writeHead(400); res.end('Bad request'); return; }
    if (p === '/' || p === '') p = '/index.html';
    const file = path.normalize(path.join(PUBLIC, p));
    if (!file.startsWith(PUBLIC + path.sep)) { res.writeHead(403); res.end(); return; }
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) { res.writeHead(404); res.end('Not found'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
    });
  });

  // ---------------- WebSocket ----------------
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });
  // ws re-emits the http server's errors (e.g. EADDRINUSE while probing ports); those are handled in listen below
  wss.on('error', () => {});

  const send = (c, msg) => {
    if (c.ws && c.ws.readyState === 1) c.ws.send(JSON.stringify(msg));
  };
  const roomList = () => Array.from(rooms.values()).map((r) => r.info());
  const broadcastRooms = () => {
    const list = roomList();
    for (const c of clients.values()) if (!c.roomId && c.ws) send(c, { t: 'rooms', rooms: list });
  };

  function leaveCurrent(c) {
    if (!c.roomId) return 0;
    const room = rooms.get(c.roomId);
    c.roomId = null;
    if (!room) return 0;
    const chips = room.removeClient(c.id);
    return chips;
  }

  function joinRoom(c, room, buyIn, player) {
    if (c.roomId) leaveCurrent(c);
    if (room.freeSeatCount() <= 0) { send(c, { t: 'error', code: 'full' }); return; }
    // the default (100 BB) is clamped too: it can lie outside the room's buy-in range, and seatHuman clamps what it seats
    const { minBuyIn, maxBuyIn } = room.cfg;
    const amount = clampInt(buyIn, minBuyIn, maxBuyIn, Math.max(minBuyIn, Math.min(maxBuyIn, room.cfg.buyIn)));
    const name = cleanName(player.name, c.name);
    const avatar = cleanAvatar(player.avatar, c.avatar);
    c.name = name; c.avatar = avatar;
    send(c, { t: 'joined', info: room.info(), buyIn: amount });
    c.roomId = room.id;
    room.addClient({ id: c.id, name, send: (m) => send(c, m) });
    const seat = room.seatHuman(c.id, { name, avatar, buyIn: amount });
    if (seat < 0) {
      room.removeClient(c.id);
      c.roomId = null;
      send(c, { t: 'leftRoom', chips: amount });
      send(c, { t: 'error', code: 'noSeat' });
      return;
    }
    log(`${name} joined room "${room.name}" seat ${seat + 1}`);
    broadcastRooms();
  }

  function createRoom(c, msg) {
    const cfg = msg.cfg || {};
    const bb = clampInt(cfg.bb, 2, 1e7, 100);
    const sb = clampInt(cfg.sb, 1, bb, Math.floor(bb / 2));
    const minBuyIn = clampInt(cfg.minBuyIn, bb * 10, bb * 1000, bb * 20);
    const maxBuyIn = Math.max(minBuyIn, clampInt(cfg.maxBuyIn, bb * 20, bb * 2000, bb * 300));
    const id = 'r' + (++roomSerial) + crypto.randomBytes(2).toString('hex');
    const room = new Room({
      id, mode: 'online', autoStart: false,
      name: cleanName(cfg.name, 'Table ' + roomSerial),
      seats: clampInt(cfg.seats, 2, 9, 6), sb, bb,
      buyIn: bb * 100, minBuyIn, maxBuyIn,
      difficulty: ['easy', 'normal', 'hard'].includes(cfg.difficulty) ? cfg.difficulty : 'normal',
      speed: ['fast', 'normal', 'slow'].includes(cfg.speed) ? cfg.speed : 'normal',
      turnTime: clampInt(cfg.turnTime, 0, 120, 25),
      password: str(cfg.password).slice(0, 20),
    });
    room.onEmpty = (r) => { rooms.delete(r.id); log(`room "${r.name}" closed`); broadcastRooms(); };
    rooms.set(id, room);
    log(`room "${room.name}" created by ${c.name}`);
    joinRoom(c, room, msg.buyIn, msg);
  }

  wss.on('connection', (ws) => {
    let c = null;
    // ws reports bad frames (oversized or invalid) as an 'error' on the socket and then closes it;
    // without a listener that error would be thrown and stop the whole server.
    ws.on('error', () => {});
    ws.on('message', (data) => {
      let msg;
      try { msg = JSON.parse(data); } catch (e) { return; }
      if (!msg || typeof msg.t !== 'string') return;
      // last line of defence: one bad message must never stop every table on the server
      try { onMessage(msg); } catch (e) { log('bad message dropped:', e && e.message); }
    });
    const onMessage = (msg) => {
      if (msg.t === 'hello') {
        // one identity per socket: a second hello would orphan the first identity (and its seat) for good
        if (c) return;
        const existing = msg.token && clients.get(msg.token);
        if (existing) {
          c = existing;
          if (c.ws && c.ws !== ws) try { c.ws.close(); } catch (e) { /* */ }
          c.ws = ws;
          clearTimeout(c.dropTimer);
          const room = c.roomId && rooms.get(c.roomId);
          if (room) {
            const rc = room.clients.get(c.id);
            if (rc) { rc.connected = true; rc.send = (m) => send(c, m); }
          }
          send(c, { t: 'welcome', clientId: c.id, token: c.token, roomId: c.roomId });
          if (room) { send(c, { t: 'joined', info: room.info(), buyIn: 0, resumed: true }); room.sendRoomInfo(); room.sendSync(room.clients.get(c.id)); }
        } else {
          const token = crypto.randomBytes(16).toString('hex');
          c = { id: 'c' + crypto.randomBytes(4).toString('hex'), token, ws, name: cleanName(msg.name, 'Player'), avatar: cleanAvatar(msg.avatar, 'a2'), roomId: null };
          clients.set(token, c);
          send(c, { t: 'welcome', clientId: c.id, token });
        }
        return;
      }
      if (!c) return;
      switch (msg.t) {
        case 'listRooms': send(c, { t: 'rooms', rooms: roomList() }); break;
        case 'createRoom': createRoom(c, msg); break;
        case 'joinRoom': {
          const room = rooms.get(msg.roomId);
          if (!room) { send(c, { t: 'error', code: 'noRoom' }); send(c, { t: 'rooms', rooms: roomList() }); return; }
          if (room.cfg.password && room.cfg.password !== msg.password) { send(c, { t: 'error', code: 'password' }); return; }
          joinRoom(c, room, msg.buyIn, msg);
          break;
        }
        case 'leaveRoom': {
          const chips = leaveCurrent(c);
          send(c, { t: 'leftRoom', chips });
          broadcastRooms();
          break;
        }
        default: {
          const room = c.roomId && rooms.get(c.roomId);
          if (room) {
            room.handle(c.id, msg);
            if (msg.t === 'start') broadcastRooms();
          }
        }
      }
    };
    ws.on('close', () => {
      if (!c || c.ws !== ws) return;
      c.ws = null;
      const room = c.roomId && rooms.get(c.roomId);
      if (room) {
        const rc = room.clients.get(c.id);
        if (rc) rc.connected = false;
        room.sendRoomInfo();
      }
      c.dropTimer = setTimeout(() => {
        if (c.ws) return;
        leaveCurrent(c);
        clients.delete(c.token);
        broadcastRooms();
      }, room ? RECONNECT_GRACE_MS : 5000);
    });
  });

  // ---------------- listen (auto-pick a free port) ----------------
  return new Promise((resolve, reject) => {
    let port = opts.port || 7777;
    const tries = opts.tries || 15;
    let attempt = 0;
    const tryListen = () => {
      server.once('error', (err) => {
        if (err.code === 'EADDRINUSE' && ++attempt < tries) { port++; tryListen(); }
        else reject(err);
      });
      server.listen(port, opts.host || '0.0.0.0', () => {
        actualPort = port;
        resolve({
          port, server, rooms,
          addresses: lanAddresses(),
          close: () => { for (const r of rooms.values()) r.close(); wss.close(); server.close(); },
        });
      });
    };
    tryListen();
  });
}

module.exports = { startServer, lanAddresses };

if (require.main === module) {
  const port = Number(process.argv[2] || process.env.PORT || 7777);
  startServer({ port }).then((s) => {
    console.log(`\n  德州酒馆 Hold'em Saloon 服务器已启动`);
    console.log(`  本机访问:   http://localhost:${s.port}`);
    for (const a of s.addresses) console.log(`  局域网访问: http://${a}:${s.port}`);
    console.log('  (Ctrl+C 退出)\n');
  }).catch((e) => { console.error('启动失败:', e.message); process.exit(1); });
}
