/* Small DOM / storage helpers shared by the client scripts. */
(function () {
  'use strict';
  const U = {};
  U.$ = (sel, root) => (root || document).querySelector(sel);
  U.$$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  U.el = (tag, cls, html) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  };
  U.fmt = (n) => (Math.round(n) || 0).toLocaleString('en-US');
  U.short = (n) => {
    n = Math.round(n) || 0;
    if (n >= 1e8) return (n / 1e8).toFixed(n % 1e8 ? 1 : 0) + '亿';
    if (n >= 1e5) return (n / 1e4).toFixed(n % 1e4 ? 1 : 0) + '万';
    return U.fmt(n);
  };
  U.esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  U.sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  U.clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  U.rand = (arr) => arr[Math.floor(Math.random() * arr.length)];
  U.uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

  U.store = {
    get(key, def) {
      try { const v = localStorage.getItem('holdem.' + key); return v == null ? def : JSON.parse(v); } catch (e) { return def; }
    },
    set(key, val) { try { localStorage.setItem('holdem.' + key, JSON.stringify(val)); } catch (e) { /* ignore */ } },
    del(key) { try { localStorage.removeItem('holdem.' + key); } catch (e) { /* ignore */ } },
  };

  U.toast = (text, kind) => {
    const box = U.$('#toasts');
    if (!box) return;
    const t = U.el('div', 'toast ' + (kind || ''), U.esc(text));
    box.appendChild(t);
    setTimeout(() => t.classList.add('out'), 2600);
    setTimeout(() => t.remove(), 3100);
  };

  window.U = U;
})();
