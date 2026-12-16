/* App shell: screens, skins, profile/bankroll, settings, single-player / hot-seat / online flows. */
(function () {
  'use strict';
  const { $, $$, el, fmt, esc, store } = U;
  const M = (n) => TX.M(n);

  const CLAIM_AMOUNT = 10000;
  const BLINDS = [[10, 20], [50, 100], [250, 500], [1000, 2000], [5000, 10000]];

  const App = {
    profile: null,
    settings: null,
    conn: null,
    mode: null,
    roomInfo: null,
    mySeats: [],
    ui: null,
  };
  window.App = App;

  // ---------------- persistence ----------------
  function loadProfile() {
    const p = store.get('profile', null) || {
      name: '玩家' + Math.floor(1000 + Math.random() * 9000), avatar: 'a2', bankroll: 50000,
      stats: { hands: 0, wins: 0, biggest: 0, claimed: 0 },
    };
    p.avatar = Skins.normAvatar(p.avatar);
    p.stats = Object.assign({ hands: 0, wins: 0, biggest: 0, claimed: 0 }, p.stats || {});
    const pending = store.get('pendingCashout', null);
    if (pending && pending.chips > 0) {
      p.bankroll += pending.chips;
      setTimeout(() => U.toast(T('t.returned', { amt: M(pending.chips) }), 'good'), 600);
    }
    store.del('pendingCashout');
    App.profile = p;
    saveProfile();
  }
  function saveProfile() { store.set('profile', App.profile); refreshProfileUI(); }

  function loadSettings() {
    const raw = store.get('settings', {}) || {};
    const s = Object.assign({
      skin: 'west', dealer: {}, sound: true, volume: 0.7, music: true, musicVolume: 0.45,
      fxSpeed: 'normal', showEquity: false, fourColor: false, serverAddr: '',
    }, raw);
    // migrate the single-theme settings of earlier versions
    if (raw.theme && !raw.skin) s.skin = raw.theme === 'neon' ? 'neon' : 'west';
    if (typeof s.dealer !== 'object' || !s.dealer) {
      const old = String(s.dealer || '');
      s.dealer = {};
      for (const k of Object.keys(Skins.DEALERS)) if (Skins.DEALERS[k].some((d) => d.id === old)) s.dealer[k] = old;
    }
    for (const k of Object.keys(Skins.SKINS)) if (!s.dealer[k]) s.dealer[k] = Skins.SKINS[k].defaultDealer;
    delete s.theme;
    if (!Skins.SKINS[s.skin]) s.skin = 'west';
    App.settings = s;
    const oldCustom = store.get('customDealer', null);
    if (oldCustom && oldCustom.img) {
      const all = store.get('customDealers', {}) || {};
      if (!all.west) all.west = oldCustom;
      store.set('customDealers', all);
      store.del('customDealer');
    }
    store.set('settings', s);
  }
  function saveSettings() { store.set('settings', App.settings); applySettings(); }

  const currentDealer = () => Skins.getDealer(App.settings.dealer[Skins.skin()]);

  /** Switch the whole presentation to a skin: art, wording, fonts, sounds, music. */
  function applySkin() {
    const s = App.settings;
    Skins.setSkin(s.skin);
    const sk = Skins.SKINS[Skins.skin()];
    document.body.dataset.skin = sk.id;
    document.title = T('doc.title');
    document.documentElement.style.setProperty('--card-back', `url("${new URL(sk.cardBack, document.baseURI).href}")`);
    $('#bg-menu').style.backgroundImage = `url("${sk.menuBg}")`;
    $('#bg-game').style.backgroundImage = `url("${sk.tableBg}")`;
    $$('.skin-emblem').forEach((i) => { i.src = sk.emblem; });
    const icon = document.querySelector('link[rel=icon]');
    if (icon) icon.href = sk.emblem;
    $$('.skin-opt').forEach((b) => b.classList.toggle('on', b.dataset.skin === sk.id));
    TX.applyTexts();
    SFX.setSkin(sk.id);
    Music.setSkin(sk.id);
    if (App.ui) { App.ui.applySkin(); App.ui.setDealer(currentDealer()); }
    refreshProfileUI();
    refreshDealerPreview();
    if ($('#conn-status')) setConnStatus(connState.key, connState.ok);
  }

  function applySettings() {
    const s = App.settings;
    document.body.classList.toggle('four-color', !!s.fourColor);
    SFX.setEnabled(!!s.sound);
    SFX.setVolume(s.volume);
    Music.setEnabled(!!s.music);
    Music.setVolume(s.musicVolume);
    $('#btn-sound').classList.toggle('off', !s.sound);
    $('#btn-music').classList.toggle('off', !s.music);
    if (App.ui) App.ui.setDealer(currentDealer());
  }

  function setSkin(id) {
    if (id === App.settings.skin) return;
    App.settings.skin = id;
    store.set('settings', App.settings);
    document.body.classList.add('skin-swap');
    setTimeout(() => {
      applySkin();
      SFX.click();
      setTimeout(() => document.body.classList.remove('skin-swap'), 60);
    }, 220);
  }

  // ---------------- screens ----------------
  function show(id) {
    $$('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
    document.body.dataset.screen = id;
    fit();
  }

  function fit() {
    const stage = $('#stage');
    const area = $('#stage-area');
    if (!stage || !area) return;
    const w = area.clientWidth, h = area.clientHeight;
    const k = Math.min(w / 1600, h / 900);
    stage.style.transform = `translate(-50%, -50%) scale(${k})`;
  }

  // ---------------- profile UI ----------------
  function refreshProfileUI() {
    const p = App.profile;
    if (!p) return;
    $$('.pf-avatar').forEach((i) => { i.src = Skins.avatarImg(p.avatar); });
    $$('.pf-bankroll').forEach((e) => { e.textContent = M(p.bankroll); });
    const nm = $('#pf-name');
    if (nm && document.activeElement !== nm) nm.value = p.name;
    const st = $('#pf-stats');
    if (st) st.textContent = T('pf.stats', { hands: fmt(p.stats.hands), wins: fmt(p.stats.wins), big: M(p.stats.biggest) });
    $$('.pf-claim').forEach((b) => { b.innerHTML = T('pf.claim', { amt: M(CLAIM_AMOUNT) }); });
  }

  function claim() {
    App.profile.bankroll += CLAIM_AMOUNT;
    App.profile.stats.claimed += CLAIM_AMOUNT;
    saveProfile();
    SFX.coin();
    U.toast(T('t.claimed', { amt: M(CLAIM_AMOUNT) }), 'good');
    $$('.pf-bankroll').forEach((e) => { e.classList.remove('bump'); void e.offsetWidth; e.classList.add('bump'); });
  }

  // ---------------- themed modal layers ----------------
  function layer(sel, html, opts = {}) {
    const wrap = $(sel);
    const box = $('.modal-box', wrap);
    box.className = 'modal-box ' + (opts.cls || '');
    box.innerHTML = `<button class="modal-x" title="${esc(T('m.close'))}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>` + html;
    wrap.classList.add('show');
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      wrap.classList.remove('show');
      if (opts.onClose) opts.onClose();
    };
    $('.modal-x', box).onclick = close;
    wrap.onclick = (e) => { if (e.target === wrap && !opts.sticky) close(); };
    return { box, close };
  }
  const modal = (html, opts) => layer('#modal', html, opts);
  function closeModal() { $('#modal').classList.remove('show'); }

  /** Themed replacement for window.confirm */
  function askConfirm(text) {
    return new Promise((resolve) => {
      const { box, close } = layer('#dialog', `<p class="dlg-text">${esc(text)}</p>
        <div class="modal-foot"><button class="btn no">${T('dlg.cancel')}</button><button class="btn gold yes">${T('dlg.ok')}</button></div>`,
      { cls: 'narrow', onClose: () => resolve(false) });
      $('.yes', box).onclick = () => { resolve(true); close(); };
      $('.no', box).onclick = () => close();
      setTimeout(() => $('.yes', box).focus(), 30);
    });
  }
  /** Themed replacement for window.prompt */
  function askText(title, def) {
    return new Promise((resolve) => {
      const { box, close } = layer('#dialog', `<h2>${esc(title)}</h2><div class="field"><input class="dlg-input" maxlength="12" value="${esc(def)}" spellcheck="false"></div>
        <div class="modal-foot"><button class="btn no">${T('dlg.cancel')}</button><button class="btn gold yes">${T('dlg.ok')}</button></div>`,
      { cls: 'narrow', onClose: () => resolve(null) });
      const inp = $('.dlg-input', box);
      setTimeout(() => { inp.focus(); inp.select(); }, 30);
      const ok = () => { resolve(inp.value.trim().slice(0, 12) || def); close(); };
      $('.yes', box).onclick = ok;
      inp.onkeydown = (e) => { if (e.key === 'Enter') ok(); };
      $('.no', box).onclick = () => close();
    });
  }

  function segmented(name, options, value) {
    return `<div class="seg" data-name="${name}">` + options.map(([v, label]) =>
      `<button type="button" data-v="${v}" class="${String(v) === String(value) ? 'on' : ''}">${label}</button>`).join('') + '</div>';
  }
  function bindSeg(root, onChange) {
    $$('.seg', root).forEach((seg) => {
      seg.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        $$('button', seg).forEach((x) => x.classList.toggle('on', x === b));
        SFX.click();
        if (onChange) onChange(seg.dataset.name, b.dataset.v);
      });
    });
  }
  const segVal = (root, name) => { const b = $(`.seg[data-name="${name}"] button.on`, root); return b ? b.dataset.v : null; };
  const seatOpts = () => [2, 3, 4, 5, 6, 7, 8, 9].map((n) => [n, T('n.seats', { n })]);
  const blindOpts = () => BLINDS.map((b, i) => [i, `${M(b[0])}/${M(b[1])}`]);
  const diffOpts = () => ['easy', 'normal', 'hard'].map((d) => [d, T('diff.' + d)]);
  const speedOpts = () => ['fast', 'normal', 'slow'].map((d) => [d, T('spd.' + d)]);

  // ---------------- avatar picker ----------------
  function pickAvatar(current, onPick) {
    const custom = store.get('customAvatar', null);
    const list = Skins.avatarIds().map((id) => `<button class="av-opt ${id === current ? 'on' : ''}" data-id="${id}"><img src="${Skins.avatarImg(id)}"></button>`).join('');
    const { box, close } = modal(`<h2>${T('av.title')}</h2><div class="av-grid">${list}
      ${custom ? `<button class="av-opt ${current === custom ? 'on' : ''}" data-id="__custom"><img src="${custom}"></button>` : ''}
      <label class="av-opt upload"><span class="up-plus">＋</span><span>${T('av.upload')}</span><input type="file" accept="image/*" hidden></label></div>`, { cls: 'narrow' });
    // close first: onPick may open another dialog in the same #modal (the hot-seat setup does)
    $$('.av-opt[data-id]', box).forEach((b) => b.onclick = () => {
      const id = b.dataset.id === '__custom' ? custom : b.dataset.id;
      SFX.click();
      close(); onPick(id);
    });
    $('input[type=file]', box).onchange = async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      const data = await downscale(f, 256, 256, true);
      store.set('customAvatar', data);
      close(); onPick(data);
    };
  }

  function downscale(file, maxW, maxH, square) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        let sw = img.width, sh = img.height, sx = 0, sy = 0;
        if (square) { const m = Math.min(sw, sh); sx = (sw - m) / 2; sy = (sh - m) / 2; sw = sh = m; }
        const k = Math.min(1, maxW / sw, maxH / sh);
        const c = document.createElement('canvas');
        c.width = Math.round(sw * k); c.height = Math.round(sh * k);
        c.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
        URL.revokeObjectURL(img.src);
        resolve(c.toDataURL('image/webp', 0.85));
      };
      img.onerror = reject;
      img.src = URL.createObjectURL(file);
    });
  }

  // ---------------- settings ----------------
  function openSettings(tab) {
    const s = App.settings;
    const sk = Skins.skin();
    const curId = s.dealer[sk];
    const customs = store.get('customDealers', {}) || {};
    const dealers = Skins.dealers().map((d) => dealerCard(d, curId === d.id)).join('') +
      (customs[sk] ? dealerCard(Skins.getDealer('custom'), curId === 'custom') : '') +
      `<label class="dealer-opt upload"><div class="d-img"><span class="up-plus">＋</span></div><div class="d-name">${T('set.upload')}</div><div class="d-bio">${T('set.uploadHint')}</div><input type="file" accept="image/*" hidden></label>`;
    const onOff = (name, v, onLabel) => segmented(name, [['1', onLabel || T('opt.on')], ['0', T('opt.off')]], v ? '1' : '0');
    const { box } = modal(`
      <h2>${T('set.title')}</h2>
      <div class="tabs"><button data-tab="dealer">${T('set.tab.dealer')}</button><button data-tab="look">${T('set.tab.look')}</button><button data-tab="sound">${T('set.tab.sound')}</button><button data-tab="help">${T('set.tab.help')}</button></div>
      <div class="tab" data-tab="dealer"><div class="dealer-grid">${dealers}</div></div>
      <div class="tab" data-tab="look">
        <div class="field"><label>${T('set.fourColor')}</label>${segmented('fourColor', [['0', T('opt.off')], ['1', T('set.fourColorOn')]], s.fourColor ? '1' : '0')}</div>
        <div class="field"><label>${T('set.fx')}</label>${segmented('fxSpeed', speedOpts(), s.fxSpeed)}</div>
        <p class="hint">${T('set.skinNote')}</p>
      </div>
      <div class="tab" data-tab="sound">
        <div class="field"><label>${T('set.music')}</label>${onOff('music', s.music)}</div>
        <div class="field"><label>${T('set.mvol')}</label><input type="range" min="0" max="1" step="0.05" value="${s.musicVolume}" class="mvol"></div>
        <div class="field"><label>${T('set.sound')}</label>${onOff('sound', s.sound)}</div>
        <div class="field"><label>${T('set.vol')}</label><input type="range" min="0" max="1" step="0.05" value="${s.volume}" class="vol"></div>
      </div>
      <div class="tab" data-tab="help">
        <div class="field"><label>${T('set.equity')}</label>${segmented('showEquity', [['0', T('opt.off')], ['1', T('set.equityOn')]], s.showEquity ? '1' : '0')}</div>
        <p class="hint">${T('set.keys')}</p>
      </div>`, { cls: 'wide' });
    const setTab = (t) => {
      $$('.tabs button', box).forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
      $$('.tab', box).forEach((x) => x.classList.toggle('on', x.dataset.tab === t));
    };
    $$('.tabs button', box).forEach((b) => b.onclick = () => { setTab(b.dataset.tab); SFX.click(); });
    setTab(tab || 'dealer');
    $$('.dealer-opt[data-id]', box).forEach((b) => b.onclick = () => {
      s.dealer[sk] = b.dataset.id;
      $$('.dealer-opt', box).forEach((x) => x.classList.toggle('on', x === b));
      saveSettings(); refreshDealerPreview(); SFX.click();
      if (App.ui) App.ui.say('welcome');
    });
    $('.dealer-opt.upload input', box).onchange = async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      const img = await downscale(f, 760, 760, false);
      const nm = await askText(T('set.customName'), T('set.customDef'));
      const all = store.get('customDealers', {}) || {};
      all[sk] = { img, name: (nm || T('set.customDef')).slice(0, 12) };
      store.set('customDealers', all);
      s.dealer[sk] = 'custom';
      saveSettings(); refreshDealerPreview();
      openSettings('dealer');
    };
    bindSeg(box, (name, v) => {
      if (name === 'fourColor') s.fourColor = v === '1';
      if (name === 'fxSpeed') s.fxSpeed = v;
      if (name === 'sound') s.sound = v === '1';
      if (name === 'music') s.music = v === '1';
      if (name === 'showEquity') s.showEquity = v === '1';
      saveSettings();
      if (App.ui && App.ui.snap) App.ui.render(App.ui.snap);
    });
    $('.vol', box).oninput = (e) => { s.volume = Number(e.target.value); saveSettings(); };
    $('.vol', box).onchange = () => SFX.chip(2);
    $('.mvol', box).oninput = (e) => { s.musicVolume = Number(e.target.value); saveSettings(); };
  }
  function dealerCard(d, on) {
    const bio = d.custom ? T('set.customBio') : d.bio;
    return `<button class="dealer-opt ${on ? 'on' : ''}" data-id="${d.id}"><div class="d-img"><img src="${d.img}"></div>
      <div class="d-name">${esc(d.name)}</div><div class="d-bio">${esc(bio)}</div></button>`;
  }
  function refreshDealerPreview() {
    if (!App.settings) return;
    const d = currentDealer();
    $$('.dealer-preview').forEach((e) => { e.src = d.img; });
    $$('.dealer-preview-name').forEach((e) => { e.textContent = d.name; });
  }

  // ---------------- rules ----------------
  function openRules() {
    const P = (s) => s.split(' ').map(PokerCards.parseCard);
    const rows = ['As Ks Qs Js Ts', '9h 8h 7h 6h 5h', 'Qs Qh Qd Qc 7s', 'Kd Kc Ks 4h 4d', 'Ad Jd 8d 5d 2d',
      'Tc 9d 8s 7h 6c', '8s 8h 8c Kd 3s', 'Jh Jc 5s 5d Ac', 'Th Tc As 9d 4c', 'Ah Qd 9c 6s 3h'];
    const neon = Skins.skin() === 'neon';
    const html = rows.map((cs, i) => `<div class="rank-row"><div class="rank-name">${T('rank.' + i)}${neon ? `<small>${TX.RANK_EN[i]}</small>` : ''}</div>
      <div class="rank-cards">${P(cs).map((c) => CardUI.cardEl(c, 'mini').outerHTML).join('')}</div><div class="rank-desc">${T('rank.d' + i)}</div></div>`).join('');
    modal(`<h2>${T('rules.title')}</h2>
      <div class="rules-cols"><div class="rules-text">${T('rules.body')}</div><div class="rank-table">${html}</div></div>`, { cls: 'wide' });
  }

  // ---------------- game setup (single / hot-seat) ----------------
  function openSingleSetup() {
    const p = App.profile;
    const last = store.get('lastSingle', { seats: 6, blinds: 1, buyBB: 100, difficulty: 'normal', speed: 'normal' });
    const { box, close } = modal(`
      <h2>${T('ss.title')}</h2>
      <div class="field"><label>${T('f.seats')}</label>${segmented('seats', seatOpts(), last.seats)}</div>
      <div class="field"><label>${T('f.blinds')}</label>${segmented('blinds', blindOpts(), last.blinds)}</div>
      <div class="field"><label>${T('f.buy')} <span class="buy-val"></span></label><input type="range" class="buy" min="40" max="250" step="10" value="${last.buyBB}"></div>
      <div class="field"><label>${T('f.diff')}</label>${segmented('difficulty', diffOpts(), last.difficulty)}</div>
      <div class="field"><label>${T('f.speed')}</label>${segmented('speed', speedOpts(), last.speed)}</div>
      <div class="field dealer-field"><label>${T('f.dealer')}</label><img class="dealer-preview mini-dealer"><span class="dealer-preview-name"></span><button type="button" class="btn small change-dealer">${T('ss.changeDealer')}</button></div>
      <div class="modal-foot"><span class="hint">${T('ss.balance')}<b class="pf-bankroll"></b></span><button class="btn gold big go">${T('ss.go')}</button></div>`);
    refreshProfileUI(); refreshDealerPreview();
    const updateBuy = () => {
      const bl = BLINDS[Number(segVal(box, 'blinds'))];
      const bb = Number($('.buy', box).value);
      const amt = bl[1] * bb;
      $('.buy-val', box).innerHTML = `${M(amt)} <small>${T('ss.bb', { n: bb })}</small>${amt > p.bankroll ? ` <em class="warn">${T('ss.short')}</em>` : ''}`;
    };
    bindSeg(box, updateBuy);
    $('.buy', box).oninput = updateBuy;
    updateBuy();
    $('.change-dealer', box).onclick = () => openSettings('dealer');
    $('.go', box).onclick = async () => {
      const cfg = {
        seats: Number(segVal(box, 'seats')), blinds: Number(segVal(box, 'blinds')), buyBB: Number($('.buy', box).value),
        difficulty: segVal(box, 'difficulty'), speed: segVal(box, 'speed'),
      };
      const bl = BLINDS[cfg.blinds];
      const buyIn = bl[1] * cfg.buyBB;
      if (buyIn > App.profile.bankroll) {
        if (await askConfirm(T('ss.needClaim', { need: M(buyIn), amt: M(CLAIM_AMOUNT) }))) claim();
        updateBuy();
        return;
      }
      store.set('lastSingle', cfg);
      close();
      startLocal({
        mode: 'single',
        cfg: { name: 'single', seats: cfg.seats, sb: bl[0], bb: bl[1], buyIn: bl[1] * 100, minBuyIn: bl[1] * 20, maxBuyIn: bl[1] * 300, difficulty: cfg.difficulty, speed: cfg.speed },
        players: [{ name: App.profile.name, avatar: App.profile.avatar, buyIn, seat: 0 }],
      });
    };
  }

  function openHotseatSetup() {
    // stored values are checked: 1.0.0 could save an empty setup here after a portrait was picked
    const saved = store.get('lastHotseat', null) || {};
    const humans = [2, 3, 4, 5, 6].includes(saved.humans) ? saved.humans : 2;
    const last = {
      humans,
      seats: Number.isInteger(saved.seats) && saved.seats >= humans && saved.seats <= 9 ? saved.seats : Math.max(6, humans),
      blinds: Number.isInteger(saved.blinds) && saved.blinds >= 0 && saved.blinds < BLINDS.length ? saved.blinds : 1,
      difficulty: ['easy', 'normal', 'hard'].includes(saved.difficulty) ? saved.difficulty : 'normal',
    };
    const players = (store.get('hotseatPlayers', null) || []).map((x) => x && Object.assign({}, x, { avatar: Skins.normAvatar(x.avatar) }));
    const defaults = ['a2', 'a3', 'a1', 'a4', 'a0', 'a7'];
    for (let i = 0; i < 6; i++) if (!players[i]) players[i] = { name: i === 0 ? App.profile.name : T('hs.player', { n: i + 1 }), avatar: defaults[i] };
    const { box, close } = modal(`
      <h2>${T('hs.title')}</h2>
      <p class="hint">${T('hs.hint')}</p>
      <div class="field"><label>${T('hs.humans')}</label>${segmented('humans', [2, 3, 4, 5, 6].map((n) => [n, T('n.seats', { n })]), last.humans)}</div>
      <div class="hs-players"></div>
      <div class="field"><label>${T('hs.seats')}</label>${segmented('seats', seatOpts(), last.seats)}</div>
      <div class="field"><label>${T('f.blinds')}</label>${segmented('blinds', blindOpts(), last.blinds)}</div>
      <div class="field"><label>${T('f.diff')}</label>${segmented('difficulty', diffOpts(), last.difficulty)}</div>
      <div class="modal-foot"><span class="hint">${T('hs.stack')}</span><button class="btn gold big go">${T('hs.go')}</button></div>`);
    const renderPlayers = () => {
      const n = Number(segVal(box, 'humans'));
      const wrap = $('.hs-players', box);
      wrap.innerHTML = '';
      for (let i = 0; i < n; i++) {
        const row = el('div', 'hs-row');
        row.innerHTML = `<button type="button" class="hs-av"><img src="${Skins.avatarImg(players[i].avatar)}"></button><input maxlength="10" value="${esc(players[i].name)}" spellcheck="false">`;
        // read the setup before the picker replaces this dialog's contents
        $('.hs-av', row).onclick = () => { const setup = collect(); pickAvatar(players[i].avatar, (id) => { players[i].avatar = id; reopen(setup); }); };
        $('input', row).oninput = (e) => { players[i].name = e.target.value.trim() || T('hs.player', { n: i + 1 }); };
        wrap.appendChild(row);
      }
      const seats = Number(segVal(box, 'seats'));
      if (seats < n) $$('.seg[data-name=seats] button', box).forEach((b) => b.classList.toggle('on', Number(b.dataset.v) === n));
    };
    const collect = () => ({ humans: Number(segVal(box, 'humans')), seats: Math.max(Number(segVal(box, 'seats')), Number(segVal(box, 'humans'))), blinds: Number(segVal(box, 'blinds')), difficulty: segVal(box, 'difficulty') });
    const reopen = (setup) => { store.set('hotseatPlayers', players); store.set('lastHotseat', setup); openHotseatSetup(); };
    bindSeg(box, renderPlayers);
    renderPlayers();
    $('.go', box).onclick = () => {
      const c = collect();
      store.set('lastHotseat', c);
      store.set('hotseatPlayers', players);
      const bl = BLINDS[c.blinds];
      const ps = [];
      for (let i = 0; i < c.humans; i++) {
        ps.push({ name: players[i].name, avatar: players[i].avatar, buyIn: bl[1] * 100, seat: Math.floor(i * c.seats / c.humans) });
      }
      close();
      startLocal({
        mode: 'hotseat',
        cfg: { name: 'hotseat', seats: c.seats, sb: bl[0], bb: bl[1], buyIn: bl[1] * 100, minBuyIn: bl[1] * 20, maxBuyIn: bl[1] * 300, difficulty: c.difficulty, speed: 'normal' },
        players: ps,
      });
    };
  }

  // ---------------- game session ----------------
  function startLocal({ mode, cfg, players }) {
    teardownConn();
    App.mode = mode;
    const conn = new Net.LocalConn();
    App.conn = conn;
    enterGame();
    conn.onMessage(onMessage);
    if (mode === 'single') {
      App.profile.bankroll -= players[0].buyIn;
      saveProfile();
      store.set('pendingCashout', { chips: players[0].buyIn });
    }
    const room = conn.createRoom(cfg, players);
    room.start();
    App.ui.say('welcome');
  }

  function enterGame() {
    show('scr-game');
    App.ui.reset();
    App.ui.setDealer(currentDealer());
    App.ui.setOnline(App.mode === 'online');
    App.mySeats = [];
    App.roomInfo = null;
    $('#game-title').textContent = '';
    fit();
  }

  const whoName = (w) => Skins.nameOf(w || {});

  function onMessage(m) {
    const ui = App.ui;
    switch (m.t) {
      case 'batch':
      case 'sync': {
        const me = m.me || [];
        const n = (m.snap || (m.events[0] && m.events[0].snap) || {}).seats;
        const numSeats = n ? n.length : ui.numSeats;
        if (me.join() !== App.mySeats.join() || numSeats !== ui.numSeats) {
          App.mySeats = me;
          ui.configure({ numSeats, mySeats: me, hotseat: App.mode === 'hotseat' && me.length > 1 });
        }
        if (m.t === 'sync') {
          ui.push({ sync: true, snap: m.snap, legal: m.legal });
          if (m.turn) ui.timerStart(m.turn.seat, m.turn.ms, m.turn.total);
        } else ui.push({ events: m.events, legal: m.legal });
        const last = m.t === 'sync' ? m.snap : m.events[m.events.length - 1].snap;
        trackChips(last);
        updateTopBar(last);
        break;
      }
      case 'room':
        App.roomInfo = m.info;
        updateRoomInfo();
        break;
      case 'timer': ui.timerStart(m.seat, m.ms, m.total); break;
      case 'notice': {
        const p = m.p || {};
        const text = T('n.' + m.kind, { who: whoName(p.who), next: whoName(p.next), amount: p.amount != null ? M(p.amount) : '', seat: p.seat });
        ui.log(text, 'sys');
        break;
      }
      case 'chat': ui.chat(m.from, m.text); if (m.seat >= 0) ui.chatBubble(m.seat, m.text); break;
      case 'emote': ui.emote(m.seat, m.id); break;
      case 'busted': onBusted(m); break;
      case 'rebuyResult':
        if (m.amount > 0 && App.mode !== 'hotseat') { App.profile.bankroll -= m.amount; saveProfile(); }
        if (m.amount > 0) U.toast(T('t.rebuy', { amt: M(m.amount) }), 'good');
        break;
      case 'cashOut': break;
      case 'leftRoom':
        if (App.mode === 'online') {
          App.profile.bankroll += m.chips || 0;
          store.del('pendingCashout');
          saveProfile();
          if (m.chips) U.toast(T('t.cashout', { amt: M(m.chips) }), 'good');
          show('scr-lobby');
          App.ui.reset();
          App.conn.send({ t: 'listRooms' });
        }
        break;
      case 'joined':
        App.mode = 'online';
        enterGame();
        App.roomInfo = m.info;
        App.profile.bankroll -= m.buyIn || 0;
        store.set('pendingCashout', { chips: m.buyIn || 0 });
        saveProfile();
        updateRoomInfo();
        App.ui.say('welcome');
        break;
      case 'rooms': renderRooms(m.rooms); break;
      case 'error': U.toast(T('err.' + (m.code || 'generic')), 'bad'); break;
      case 'disconnected': U.toast(T('t.disc'), 'bad'); setConnStatus('conn.re'); break;
      case 'reconnected': U.toast(T('t.reconn'), 'good'); setConnStatus('conn.on', true); App.conn.send({ t: 'sync' }); break;
      case 'kicked': U.toast(T('t.left'), 'bad'); show('scr-lobby'); break;
    }
  }

  function trackChips(snap) {
    if (!snap || App.mode === 'hotseat' || !App.mySeats.length) return;
    const s = snap.seats[App.mySeats[0]];
    if (s) store.set('pendingCashout', { chips: s.stack + (s.inHand ? s.bet : 0) });
  }

  function updateTopBar(snap) {
    if (!snap) return;
    App.lastSnap = snap;
    const s = App.mySeats.length ? snap.seats[App.mySeats[0]] : null;
    $('#game-stack').textContent = s && App.mode !== 'hotseat' ? M(s.stack) : '-';
    $('#game-hand').textContent = snap.handNo ? T('game.hand', { n: snap.handNo }) : '';
    $('#game-blinds').textContent = T('game.blinds', { sb: M(snap.sb), bb: M(snap.bb) });
  }

  function updateRoomInfo() {
    const info = App.roomInfo;
    if (!info) return;
    $('#game-title').textContent = App.mode === 'single' ? T('title.single') : App.mode === 'hotseat' ? T('title.hotseat') : info.name;
    const ui = App.ui;
    if (App.mode === 'online' && !info.started) {
      const isHost = App.conn && info.hostId === App.conn.clientId;
      const humans = info.humans.map((h) => `<li>${h.host ? '<i class="host-mark"></i>' : ''}${esc(h.name)}${h.connected ? '' : T('wait.offline')}</li>`).join('');
      const c = ui.centerMsg(`<h3>${esc(info.name)}</h3><p>${T('wait.players', { n: info.humanCount, seats: info.seats })}</p><ul>${humans}</ul>
        ${isHost ? `<button class="btn gold big start-game">${T('wait.start')}</button>` : `<p class="hint">${T('wait.host')}</p>`}
        <p class="hint">${serverShareHint()}</p>`);
      const b = $('.start-game', c);
      if (b) b.onclick = () => { App.conn.send({ t: 'start' }); SFX.click(); };
    } else ui.centerMsg(null);
  }

  function onBusted(m) {
    const info = App.roomInfo;
    if (!info) return;
    const free = App.mode === 'hotseat';
    const def = Math.min(info.buyIn, info.maxBuyIn);
    const snapSeat = App.ui.snap && App.ui.snap.seats[m.seat];
    const who = snapSeat ? Skins.nameOf(snapSeat) : m.name;
    const { box, close } = modal(`<h2>${T('bust.title', { name: esc(who) })}</h2>
      <p>${free ? T('bust.free') : T('bust.paid')}</p>
      <div class="field"><label>${T('bust.amount')} <b class="rb-val"></b></label><input type="range" class="rb" min="${info.minBuyIn}" max="${info.maxBuyIn}" step="${info.bb}" value="${def}"></div>
      <div class="modal-foot">${free ? '' : `<button class="btn claim-btn">${T('bust.claim')}</button>`}<button class="btn sit-out">${T('bust.sitout')}</button><button class="btn gold rebuy">${T('bust.rebuy')}</button></div>`, { cls: 'narrow', sticky: true });
    refreshProfileUI();
    const upd = () => { $('.rb-val', box).textContent = M($('.rb', box).value); };
    $('.rb', box).oninput = upd; upd();
    const cb = $('.claim-btn', box);
    if (cb) cb.onclick = claim;
    $('.sit-out', box).onclick = close;
    $('.rebuy', box).onclick = () => {
      const amt = Number($('.rb', box).value);
      if (!free && amt > App.profile.bankroll) { U.toast(T('t.noMoney'), 'bad'); return; }
      App.conn.send({ t: 'rebuy', seat: m.seat, amount: amt });
      close();
    };
  }

  function openRebuyFromMenu() {
    const info = App.roomInfo;
    const snap = App.ui.snap;
    if (!info || !snap || !App.mySeats.length) return;
    const seat = App.ui.hotseat ? (App.ui.focusSeat >= 0 ? App.ui.focusSeat : App.mySeats[0]) : App.mySeats[0];
    const s = snap.seats[seat];
    if (!s) return;
    if (info.maxBuyIn - s.stack <= 0) { U.toast(T('t.maxBuy'), 'bad'); return; }
    onBusted({ seat, name: s.name });
  }

  function leaveTable() {
    if (!App.conn) { show('scr-menu'); return; }
    if (App.mode === 'online') {
      App.conn.send({ t: 'leaveRoom' });
      return;
    }
    const chips = App.conn.leave();
    if (App.mode === 'single') {
      App.profile.bankroll += chips;
      if (chips) U.toast(T('t.cashout', { amt: M(chips) }), 'good');
    }
    store.del('pendingCashout');
    saveProfile();
    App.conn = null;
    App.ui.reset();
    show('scr-menu');
  }

  function teardownConn() {
    if (App.conn && App.conn.kind === 'local') App.conn.close();
  }

  // ---------------- online lobby ----------------
  const connState = { key: 'conn.off', ok: false };
  function serverShareHint() {
    const info = App.serverInfo;
    if (!info || !info.addresses || !info.addresses.length) return '';
    return T('share.lan', { urls: info.addresses.map((a) => `http://${a}:${info.port}`).join(T('share.or')) });
  }

  function setConnStatus(key, ok) {
    connState.key = key; connState.ok = !!ok;
    const e = $('#conn-status');
    e.textContent = T(key);
    e.classList.toggle('ok', !!ok);
  }

  function renderShare() {
    const box = $('#lobby-share');
    if (location.protocol.startsWith('http')) {
      const info = App.serverInfo;
      box.innerHTML = info && info.addresses && info.addresses.length ? T('lobby.shareHttp', { hint: serverShareHint(), addr: `${info.addresses[0]}:${info.port}` }) : '';
    } else box.innerHTML = T('lobby.shareFile');
  }

  async function openLobby() {
    show('scr-lobby');
    const addrInput = $('#server-addr');
    addrInput.value = App.settings.serverAddr || (location.protocol.startsWith('http') ? location.host : 'localhost:7777');
    if (location.protocol.startsWith('http') && !App.serverInfo) {
      try { const r = await fetch('/api/info'); App.serverInfo = await r.json(); } catch (e) { /* not served by our server */ }
    }
    renderShare();
    if (!App.conn || App.conn.kind !== 'online') connectServer();
    else App.conn.send({ t: 'listRooms' });
  }

  async function connectServer() {
    const addr = $('#server-addr').value.trim();
    App.settings.serverAddr = addr === location.host ? '' : addr;
    store.set('settings', App.settings);
    if (App.conn && App.conn.kind === 'online') App.conn.close();
    const conn = new Net.WsConn(addr);
    App.conn = conn;
    setConnStatus('conn.ing');
    $('#room-list').innerHTML = `<div class="empty-rooms">${T('lobby.connecting')}</div>`;
    try {
      await conn.connect({ name: App.profile.name, avatar: safeAvatar() });
      conn.onMessage(onMessage);
      setConnStatus('conn.on', true);
      conn.send({ t: 'listRooms' });
    } catch (e) {
      setConnStatus('conn.off');
      U.toast(T('err.' + (e.message === 'timeout' ? 'timeout' : 'unreachable')), 'bad');
      renderRooms(null);
    }
  }

  function renderRooms(rooms) {
    const box = $('#room-list');
    App.lastRooms = rooms;
    if (!rooms) { box.innerHTML = `<div class="empty-rooms">${T('lobby.noConn')}</div>`; return; }
    if (!rooms.length) { box.innerHTML = `<div class="empty-rooms">${T('lobby.empty')}</div>`; return; }
    box.innerHTML = rooms.map((r) => `<div class="room-row">
      <div class="rr-name">${r.hasPassword ? '<i class="lock-mark"></i>' : ''}${esc(r.name)}</div>
      <div class="rr-meta">${T('room.meta', { sb: M(r.sb), bb: M(r.bb), seats: r.seats, diff: T('diff.' + r.difficulty) })}</div>
      <div class="rr-players">${T('room.humans', { n: r.humanCount, seats: r.seats })}</div>
      <div class="rr-state">${r.started ? T('room.playing', { n: r.handNo }) : T('room.waiting')}</div>
      <button class="btn gold small" data-id="${r.id}" ${r.freeSeats <= 0 ? 'disabled' : ''}>${r.freeSeats <= 0 ? T('room.full') : T('room.join')}</button></div>`).join('');
    $$('.room-row button', box).forEach((b) => b.onclick = () => joinRoomDialog(rooms.find((r) => r.id === b.dataset.id)));
  }

  function joinRoomDialog(r) {
    const { box, close } = modal(`<h2>${T('join.title', { name: esc(r.name) })}</h2>
      ${r.hasPassword ? `<div class="field"><label>${T('join.pw')}</label><input class="pw" type="password" maxlength="20"></div>` : ''}
      <div class="field"><label>${T('join.buy')} <b class="bv"></b></label><input type="range" class="buy" min="${r.minBuyIn}" max="${r.maxBuyIn}" step="${r.bb}" value="${Math.min(r.buyIn, r.maxBuyIn)}"></div>
      <div class="modal-foot"><span class="hint">${T('ss.balance')}<b class="pf-bankroll"></b></span><button class="btn claim-btn">${T('join.claim')}</button><button class="btn gold big go">${T('join.go')}</button></div>`, { cls: 'narrow' });
    refreshProfileUI();
    const upd = () => { $('.bv', box).textContent = M($('.buy', box).value); };
    $('.buy', box).oninput = upd; upd();
    $('.claim-btn', box).onclick = claim;
    $('.go', box).onclick = () => {
      const buyIn = Number($('.buy', box).value);
      if (buyIn > App.profile.bankroll) { U.toast(T('t.noMoney'), 'bad'); return; }
      App.conn.send({ t: 'joinRoom', roomId: r.id, password: r.hasPassword ? $('.pw', box).value : '', buyIn, name: App.profile.name, avatar: safeAvatar() });
      close();
    };
  }
  /** Uploaded portraits stay on this device; online we send a neutral avatar slot. */
  const safeAvatar = () => (String(App.profile.avatar).startsWith('data:') ? 'a2' : App.profile.avatar);

  function createRoomDialog() {
    if (!App.conn || App.conn.kind !== 'online') { U.toast(T('t.needConn'), 'bad'); return; }
    const last = store.get('lastCreate', { seats: 6, blinds: 1, difficulty: 'normal', speed: 'normal', turnTime: 25 });
    const { box, close } = modal(`<h2>${T('cr.title')}</h2>
      <div class="field"><label>${T('cr.name')}</label><input class="rn" maxlength="16" value="${esc(T('cr.defName', { name: App.profile.name }))}" spellcheck="false"></div>
      <div class="field"><label>${T('f.seats')}</label>${segmented('seats', seatOpts(), last.seats)}</div>
      <div class="field"><label>${T('f.blinds')}</label>${segmented('blinds', blindOpts(), last.blinds)}</div>
      <div class="field"><label>${T('cr.diff')}</label>${segmented('difficulty', diffOpts(), last.difficulty)}</div>
      <div class="field"><label>${T('cr.speed')}</label>${segmented('speed', speedOpts(), last.speed)}</div>
      <div class="field"><label>${T('cr.turn')}</label>${segmented('turnTime', [[15, T('cr.sec', { n: 15 })], [25, T('cr.sec', { n: 25 })], [40, T('cr.sec', { n: 40 })], [0, T('cr.unlimited')]], last.turnTime)}</div>
      <div class="field"><label>${T('cr.pw')}</label><input class="pw" maxlength="20" placeholder="${esc(T('cr.pwPh'))}"></div>
      <div class="field"><label>${T('cr.buy')} <b class="bv"></b></label><input type="range" class="buy" min="40" max="250" step="10" value="100"></div>
      <div class="modal-foot"><span class="hint">${T('ss.balance')}<b class="pf-bankroll"></b></span><button class="btn gold big go">${T('cr.go')}</button></div>`);
    refreshProfileUI();
    const upd = () => { const bl = BLINDS[Number(segVal(box, 'blinds'))]; $('.bv', box).textContent = M(bl[1] * Number($('.buy', box).value)); };
    bindSeg(box, upd);
    $('.buy', box).oninput = upd; upd();
    $('.go', box).onclick = () => {
      const c = { seats: Number(segVal(box, 'seats')), blinds: Number(segVal(box, 'blinds')), difficulty: segVal(box, 'difficulty'), speed: segVal(box, 'speed'), turnTime: Number(segVal(box, 'turnTime')) };
      store.set('lastCreate', c);
      const bl = BLINDS[c.blinds];
      const buyIn = bl[1] * Number($('.buy', box).value);
      if (buyIn > App.profile.bankroll) { U.toast(T('t.noMoney'), 'bad'); return; }
      App.conn.send({
        t: 'createRoom',
        cfg: { name: $('.rn', box).value.trim() || T('cr.defName', { name: App.profile.name }), seats: c.seats, sb: bl[0], bb: bl[1], buyIn: bl[1] * 100, minBuyIn: bl[1] * 20, maxBuyIn: bl[1] * 300, difficulty: c.difficulty, speed: c.speed, turnTime: c.turnTime, password: $('.pw', box).value },
        buyIn, name: App.profile.name, avatar: safeAvatar(),
      });
      close();
    };
  }

  // ---------------- game menu ----------------
  function toggleGameMenu(force) {
    const m = $('#game-menu');
    m.classList.toggle('show', force != null ? force : !m.classList.contains('show'));
  }

  // ---------------- boot ----------------
  function boot() {
    loadSettings();
    Skins.setSkin(App.settings.skin);
    loadProfile();
    App.ui = new TableUI($('#stage'), {
      onAction: (seat, type, to) => App.conn && App.conn.send({ t: 'action', seat, type, to }),
      onChat: (text) => App.conn && App.conn.send({ t: 'chat', text }),
      onEmote: (id) => App.conn && App.conn.send({ t: 'emote', id }),
      showEquity: () => App.settings.showEquity,
      fxSpeed: () => ({ fast: 0.6, normal: 1, slow: 1.4 }[App.settings.fxSpeed] || 1),
      onHandStart: () => {
        if (App.mode !== 'hotseat' && App.mySeats.length) {
          App.profile.stats.hands++;
          store.set('profile', App.profile);
        }
        $('#game-menu').classList.remove('show');
      },
      onWin: (ev, heroWon) => {
        if (heroWon > 0 && App.mode !== 'hotseat') {
          App.profile.stats.wins++;
          App.profile.stats.biggest = Math.max(App.profile.stats.biggest, heroWon);
          store.set('profile', App.profile);
        }
      },
    });
    applySkin();
    applySettings();
    window.addEventListener('resize', fit);
    const unlock = () => { SFX.unlock(); Music.start(); };
    document.addEventListener('pointerdown', unlock, { once: true });
    document.addEventListener('keydown', unlock, { once: true });

    // menu
    $$('.skin-opt').forEach((b) => b.onclick = () => setSkin(b.dataset.skin));
    $('#pf-name').onchange = (e) => { App.profile.name = e.target.value.trim().slice(0, 12) || App.profile.name; saveProfile(); };
    $('#pf-avatar-btn').onclick = () => pickAvatar(App.profile.avatar, (id) => { App.profile.avatar = id; saveProfile(); });
    $$('.claim').forEach((b) => b.onclick = claim);
    $('#go-single').onclick = () => { SFX.click(); openSingleSetup(); };
    $('#go-hotseat').onclick = () => { SFX.click(); openHotseatSetup(); };
    $('#go-online').onclick = () => { SFX.click(); openLobby(); };
    $('#go-settings').onclick = () => { SFX.click(); openSettings('dealer'); };
    $('#go-rules').onclick = () => { SFX.click(); openRules(); };
    $('#menu-dealer').onclick = () => openSettings('dealer');

    // lobby
    $('#lobby-back').onclick = () => { SFX.click(); show('scr-menu'); };
    $('#btn-connect').onclick = connectServer;
    $('#btn-refresh').onclick = () => App.conn && App.conn.kind === 'online' && App.conn.send({ t: 'listRooms' });
    $('#btn-create').onclick = createRoomDialog;
    setConnStatus('conn.off');

    // game top bar
    $('#btn-menu').onclick = (e) => { e.stopPropagation(); toggleGameMenu(); };
    document.addEventListener('click', (e) => { if (!e.target.closest('#game-menu')) toggleGameMenu(false); });
    $('#gm-leave').onclick = async () => { toggleGameMenu(false); if (await askConfirm(T('leave.confirm'))) leaveTable(); };
    $('#gm-rebuy').onclick = () => { toggleGameMenu(false); openRebuyFromMenu(); };
    $('#gm-dealer').onclick = () => { toggleGameMenu(false); openSettings('dealer'); };
    $('#gm-settings').onclick = () => { toggleGameMenu(false); openSettings('look'); };
    $('#gm-rules').onclick = () => { toggleGameMenu(false); openRules(); };
    $('#gm-sitout').onclick = () => {
      toggleGameMenu(false);
      const seat = App.mySeats[0];
      const s = App.ui.snap && App.ui.snap.seats[seat];
      if (s) { App.conn.send({ t: 'sitOut', seat, value: !s.sittingOut }); U.toast(s.sittingOut ? T('t.back') : T('t.sitout')); }
    };
    $('#btn-sound').onclick = () => { App.settings.sound = !App.settings.sound; saveSettings(); };
    $('#btn-music').onclick = () => { App.settings.music = !App.settings.music; saveSettings(); if (App.settings.music) Music.start(); };
    $('#btn-full').onclick = () => {
      if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {});
    };
    $('#btn-log').onclick = () => $('#stage').classList.toggle('log-open');
    window.addEventListener('beforeunload', () => {
      if (App.conn && App.conn.kind === 'local' && App.mode === 'single' && App.ui.snap) trackChips(App.ui.snap);
    });

    show('scr-menu');
    setTimeout(() => document.body.classList.add('ready'), 50);
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
