/* Transports: LocalConn runs a Room in the browser; WsConn talks to the Node server. Same message API. */
(function () {
  'use strict';

  class Emitter {
    constructor() { this.handlers = []; }
    onMessage(fn) { this.handlers.push(fn); }
    emit(msg) { for (const h of this.handlers.slice()) { try { h(msg); } catch (e) { console.error(e); } } }
  }

  /** Single-player / hot-seat: the whole room lives in this page. */
  class LocalConn extends Emitter {
    constructor() { super(); this.kind = 'local'; this.room = null; }
    createRoom(cfg, players) {
      const room = new PokerRoom.Room(Object.assign({ mode: 'local' }, cfg));
      this.room = room;
      room.addClient({ id: 'me', name: players[0].name, send: (m) => setTimeout(() => this.emit(m), 0) });
      for (const p of players) room.seatHuman('me', p);
      return room;
    }
    send(msg) { if (this.room) setTimeout(() => this.room.handle('me', msg), 0); }
    leave() {
      if (!this.room) return 0;
      const chips = this.room.removeClient('me');
      this.room.close();
      this.room = null;
      return chips;
    }
    close() { if (this.room) this.room.close(); this.room = null; }
  }

  /** Online: WebSocket to server/server.js */
  class WsConn extends Emitter {
    constructor(addr) {
      super();
      this.kind = 'online';
      this.addr = WsConn.normalize(addr);
      this.ws = null;
      this.closedByUser = false;
      this.queue = [];
      this.retry = 0;
      this.token = sessionStorage.getItem('holdem.token') || '';
    }
    static normalize(addr) {
      addr = String(addr || '').trim();
      if (!addr) addr = location.host || 'localhost:7777';
      if (/^https?:\/\//.test(addr)) addr = addr.replace(/^http/, 'ws');
      if (!/^wss?:\/\//.test(addr)) addr = (location.protocol === 'https:' ? 'wss://' : 'ws://') + addr;
      if (!/\/ws$/.test(addr)) addr = addr.replace(/\/$/, '') + '/ws';
      return addr;
    }
    connect(hello) {
      this.hello = hello;
      return new Promise((resolve, reject) => {
        let settled = false;
        const ws = new WebSocket(this.addr);
        this.ws = ws;
        const timer = setTimeout(() => { if (!settled) { settled = true; ws.close(); reject(new Error('timeout')); } }, 6000);
        ws.onopen = () => {
          ws.send(JSON.stringify(Object.assign({ t: 'hello', token: this.token }, this.hello)));
          for (const m of this.queue) ws.send(JSON.stringify(m));
          this.queue = [];
        };
        ws.onmessage = (e) => {
          let m; try { m = JSON.parse(e.data); } catch (err) { return; }
          if (m.t === 'welcome') {
            this.token = m.token; sessionStorage.setItem('holdem.token', m.token); this.clientId = m.clientId; this.retry = 0;
            if (!settled) { settled = true; clearTimeout(timer); resolve(m); }
          }
          this.emit(m);
        };
        ws.onerror = () => { if (!settled) { settled = true; clearTimeout(timer); reject(new Error('unreachable')); } };
        ws.onclose = () => {
          if (this.closedByUser) return;
          this.emit({ t: 'disconnected' });
          if (settled && this.retry < 8) {
            this.retry++;
            setTimeout(() => this.connect(this.hello).then(() => this.emit({ t: 'reconnected' })).catch(() => {}), 1000 * this.retry);
          }
        };
      });
    }
    send(msg) {
      if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(msg));
      // a bet clicked while offline is dropped, not replayed: after reconnecting it could land on a later turn.
      // The reconnect sync brings back the current legal actions.
      else if (msg.t !== 'action') this.queue.push(msg);
    }
    close() { this.closedByUser = true; if (this.ws) this.ws.close(); }
  }

  window.Net = { LocalConn, WsConn };
})();
