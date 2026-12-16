/* Sound effects are synthesized live with Web Audio: two complete sets (frontier saloon vs. neon casino).
 * Music: one looping track per theme, recorded from scores played with MuseScore Studio's Muse Sounds instruments. */
(function () {
  'use strict';
  let ctx = null, sfxBus = null, musicBus = null, noiseBuf = null;
  let volume = 0.7, enabled = true, skin = 'west';

  function init() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    sfxBus = ctx.createGain(); sfxBus.gain.value = volume; sfxBus.connect(ctx.destination);
    musicBus = ctx.createGain(); musicBus.gain.value = 0; musicBus.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return ctx;
  }
  function ready() {
    if (!enabled) return false;
    if (!init()) return false;
    if (ctx.state === 'suspended') ctx.resume();
    return true;
  }

  // ---------------- synthesis helpers ----------------
  function noise(t, dur, { type = 'bandpass', freq = 3000, q = 1, gain = 0.4, attack = 0.002, sweepTo = null, out = sfxBus } = {}) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(out);
    src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.05);
    return g;
  }
  function tone(t, freq, dur, { type = 'sine', gain = 0.3, attack = 0.005, slideTo = null, out = sfxBus, detune = 0 } = {}) {
    const o = ctx.createOscillator();
    o.type = type; o.frequency.setValueAtTime(freq, t); o.detune.value = detune;
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(out);
    o.start(t); o.stop(t + dur + 0.05);
    return g;
  }
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

  // ---------------- SFX: frontier saloon ----------------
  const WEST = {
    card(t) { noise(t, 0.08, { freq: 2100 + Math.random() * 600, q: 0.8, gain: 0.32 }); },
    flip(t) { noise(t, 0.05, { freq: 3200, q: 1.1, gain: 0.22 }); noise(t + 0.03, 0.06, { freq: 1500, q: 1, gain: 0.18 }); },
    shuffle(t) { for (let i = 0; i < 16; i++) noise(t + i * 0.032 + Math.random() * 0.01, 0.045, { freq: 1700 + Math.random() * 1600, q: 1, gain: 0.16 }); },
    chip(t, n) { // heavy clay chips: dull "thock"
      for (let i = 0; i < n; i++) {
        const tt = t + i * 0.05 + Math.random() * 0.015;
        tone(tt, 1500 + Math.random() * 500, 0.06, { type: 'triangle', gain: 0.12 });
        tone(tt, 420 + Math.random() * 80, 0.05, { gain: 0.1 });
        noise(tt, 0.03, { freq: 3000, q: 2, gain: 0.1 });
      }
    },
    check(t) { for (const d of [0, 0.12]) { tone(t + d, 150, 0.09, { gain: 0.55, slideTo: 85 }); noise(t + d, 0.05, { type: 'lowpass', freq: 800, gain: 0.32 }); } },
    fold(t) { noise(t, 0.24, { type: 'bandpass', freq: 1100, sweepTo: 380, q: 0.7, gain: 0.24, attack: 0.03 }); },
    turn(t) { // saloon desk bell
      [1, 2.76, 5.4].forEach((h, i) => tone(t, 1046.5 * h, 1.1 / (i + 1), { gain: 0.11 / (i + 1), attack: 0.002 }));
    },
    tick(t) { tone(t, 880, 0.035, { type: 'triangle', gain: 0.08 }); noise(t, 0.02, { freq: 2400, q: 4, gain: 0.08 }); },
    allin(t) { // big drum + spur jingle
      tone(t, 90, 0.9, { gain: 0.65, slideTo: 42 });
      noise(t, 0.5, { type: 'lowpass', freq: 300, gain: 0.35, attack: 0.005 });
      for (let i = 0; i < 6; i++) tone(t + 0.12 + i * 0.045, 4200 + Math.random() * 1500, 0.12, { type: 'triangle', gain: 0.035 });
    },
    win(t) { // honky-tonk piano run + coins
      [57, 61, 64, 69, 73, 76].forEach((m, i) => {
        tone(t + i * 0.07, mtof(m), 0.6, { type: 'triangle', gain: 0.12 });
        tone(t + i * 0.07, mtof(m), 0.6, { type: 'triangle', gain: 0.06, detune: 14 });
      });
      for (let i = 0; i < 8; i++) tone(t + 0.4 + i * 0.05, 2800 + Math.random() * 1200, 0.08, { type: 'triangle', gain: 0.06 });
    },
    lose(t) { // falling harmonica sigh
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1400; f.connect(sfxBus);
      tone(t, mtof(64), 0.45, { type: 'sawtooth', gain: 0.07, slideTo: mtof(62), out: f });
      tone(t + 0.35, mtof(60), 0.8, { type: 'sawtooth', gain: 0.06, slideTo: mtof(57), out: f });
    },
    coin(t) { tone(t, 2637, 0.5, { gain: 0.07 }); tone(t, 3951, 0.4, { gain: 0.05 }); tone(t + 0.07, 3520, 0.6, { gain: 0.05 }); },
    click(t) { tone(t, 420, 0.04, { type: 'triangle', gain: 0.12 }); noise(t, 0.02, { freq: 1800, q: 3, gain: 0.08 }); },
  };

  // ---------------- SFX: neon casino ----------------
  const NEON = {
    card(t) { noise(t, 0.05, { type: 'highpass', freq: 4000, gain: 0.18 }); tone(t, 1300, 0.05, { gain: 0.06, slideTo: 2300 }); },
    flip(t) { noise(t, 0.04, { type: 'highpass', freq: 6000, gain: 0.16 }); tone(t + 0.01, 2400, 0.06, { type: 'square', gain: 0.03, slideTo: 1600 }); },
    shuffle(t) { for (let i = 0; i < 12; i++) tone(t + i * 0.035, 900 + i * 90, 0.03, { type: 'square', gain: 0.03 }); },
    chip(t, n) { // synthetic credit pips
      for (let i = 0; i < n; i++) {
        const tt = t + i * 0.045 + Math.random() * 0.01;
        tone(tt, 2200 + Math.random() * 900, 0.05, { gain: 0.09 });
        tone(tt, 4400, 0.025, { type: 'square', gain: 0.02 });
      }
    },
    check(t) { for (const d of [0, 0.1]) { tone(t + d, 110, 0.12, { gain: 0.5, slideTo: 60 }); tone(t + d, 1800, 0.02, { type: 'square', gain: 0.03 }); } },
    fold(t) { noise(t, 0.25, { type: 'bandpass', freq: 2400, sweepTo: 300, q: 2, gain: 0.18, attack: 0.01 }); tone(t, 700, 0.25, { gain: 0.05, slideTo: 180 }); },
    turn(t) { tone(t, 880, 0.28, { gain: 0.12 }); tone(t + 0.1, 1318.5, 0.36, { gain: 0.11 }); tone(t + 0.1, 1318.5, 0.36, { type: 'square', gain: 0.015 }); },
    tick(t) { tone(t, 2000, 0.03, { type: 'square', gain: 0.04 }); },
    allin(t) { // sub drop + riser
      tone(t, 82, 1.0, { gain: 0.6, slideTo: 32 });
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(5000, t + 0.6); f.connect(sfxBus);
      tone(t, 220, 0.7, { type: 'sawtooth', gain: 0.06, slideTo: 880, out: f });
      noise(t, 0.6, { type: 'highpass', freq: 3000, gain: 0.08, attack: 0.4 });
    },
    win(t) { // bright synth arpeggio
      [62, 66, 69, 74, 78, 81].forEach((m, i) => {
        tone(t + i * 0.065, mtof(m), 0.45, { type: 'square', gain: 0.045 });
        tone(t + i * 0.065, mtof(m), 0.45, { type: 'sawtooth', gain: 0.03, detune: 9 });
      });
      tone(t + 0.4, mtof(86), 0.9, { gain: 0.08 });
    },
    lose(t) { tone(t, 330, 0.7, { type: 'sawtooth', gain: 0.05, slideTo: 110 }); tone(t, 333, 0.7, { type: 'sawtooth', gain: 0.04, slideTo: 112 }); },
    coin(t) { tone(t, 1568, 0.09, { type: 'square', gain: 0.05 }); tone(t + 0.08, 2093, 0.35, { type: 'square', gain: 0.05 }); },
    click(t) { tone(t, 1200, 0.03, { gain: 0.09 }); },
  };

  const play = (name, arg) => {
    if (!ready()) return;
    const set = skin === 'neon' ? NEON : WEST;
    set[name](ctx.currentTime, arg);
  };

  const S = {
    card: () => play('card'), flip: () => play('flip'), shuffle: () => play('shuffle'),
    chip: (n = 2) => play('chip', n), chips: () => play('chip', 6),
    check: () => play('check'), fold: () => play('fold'), turn: () => play('turn'), tick: () => play('tick'),
    allin: () => play('allin'), win: () => play('win'), lose: () => play('lose'), coin: () => play('coin'), click: () => play('click'),
    setVolume(v) { volume = v; if (sfxBus) sfxBus.gain.value = v; },
    setEnabled(e) { enabled = e; },
    setSkin(s) { skin = s === 'neon' ? 'neon' : 'west'; },
    get enabled() { return enabled; },
    unlock() { init(); if (ctx && ctx.state === 'suspended') ctx.resume(); },
  };
  window.SFX = S;

  // =====================================================================
  // MUSIC – one looping track per theme: assets/music/<theme>.ogg (.m4a where Ogg Vorbis is not supported).
  // Composed as scores and played with MuseScore Studio 4's Muse Sounds instruments.
  // =====================================================================
  const MUSIC_DIR = 'assets/music/';
  const TRACKS = { west: { gain: 0.65 }, neon: { gain: 0.65 } }; // files are mastered to -18 LUFS
  const MUSIC_LEVEL = 0.55; // music volume slider (0..1) -> bus gain
  const FADE_IN = 1.6;
  let mVolume = 0.45, mEnabled = true, mSkin = 'west', started = false;
  let cur = null; // the playing track: { id, stop(fade, remember) }
  const resumeAt = {}; // theme -> seconds into its loop, kept while music is paused so it carries on from there

  let musicExt = null;
  function musicUrl(id) {
    if (!musicExt) {
      const a = document.createElement('audio');
      musicExt = a.canPlayType && a.canPlayType('audio/ogg; codecs="vorbis"') ? 'ogg' : 'm4a';
    }
    return MUSIC_DIR + id + '.' + musicExt;
  }
  const wantMusic = () => started && mEnabled && !document.hidden;
  const busLevel = () => (wantMusic() ? mVolume * MUSIC_LEVEL : 0);

  // Decoded once per theme and kept. Pages opened straight from disk (file://) cannot fetch, so they use <audio>.
  const decoded = {};
  function loadBuffer(id) {
    if (!(id in decoded)) {
      decoded[id] = (location.protocol === 'file:' ? Promise.reject(new Error('file://')) : fetch(musicUrl(id)))
        .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); })
        .then((ab) => new Promise((resolve, reject) => ctx.decodeAudioData(ab, resolve, reject)))
        .catch(() => { delete decoded[id]; return null; }); // forget failures so a later start can try again
    }
    return decoded[id];
  }

  // Gapless loop through the music bus.
  function playBuffer(id, buf, from) {
    const bus = ctx.createGain();
    const t = ctx.currentTime;
    bus.gain.setValueAtTime(0, t);
    bus.gain.linearRampToValueAtTime(TRACKS[id].gain, t + FADE_IN);
    bus.connect(musicBus);
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    src.connect(bus);
    const off = from % buf.duration;
    const t0 = t - off;
    src.start(t, off);
    return {
      stop(fade, remember) {
        const now = ctx.currentTime;
        if (remember) resumeAt[id] = (now - t0) % buf.duration;
        bus.gain.cancelScheduledValues(now);
        bus.gain.setValueAtTime(bus.gain.value, now);
        bus.gain.linearRampToValueAtTime(0, now + fade);
        try { src.stop(now + fade + 0.05); } catch (e) { /* already stopped */ }
        setTimeout(() => { try { bus.disconnect(); } catch (e) { /* */ } }, fade * 1000 + 500);
      },
    };
  }

  // Fallback: a looping <audio> element with its own volume ramps (it cannot go through Web Audio on file://).
  function playElement(id, from) {
    const el = new Audio(musicUrl(id));
    el.loop = true;
    let f = 0, goal = 1, rate = 1 / FADE_IN, bus = busLevel();
    const tick = () => {
      f = goal > f ? Math.min(goal, f + rate * 0.05) : Math.max(goal, f - rate * 0.05);
      bus += (busLevel() - bus) * 0.2;
      el.volume = Math.max(0, Math.min(1, f * TRACKS[id].gain * bus));
      if (goal === 0 && f === 0) { clearInterval(timer); el.pause(); el.removeAttribute('src'); el.load(); }
    };
    const timer = setInterval(tick, 50);
    if (from) el.addEventListener('loadedmetadata', () => { el.currentTime = from % (el.duration || Infinity); }, { once: true });
    tick();
    el.play().catch(() => { clearInterval(timer); el.removeAttribute('src'); el.load(); }); // blocked or missing: stay silent
    return {
      stop(fade, remember) {
        if (remember) resumeAt[id] = el.currentTime;
        goal = 0; rate = 1 / Math.max(0.05, fade);
      },
    };
  }

  function startTrack(id, from) {
    const v = { id, inner: null, stopped: false };
    v.stop = (fade, remember) => {
      v.stopped = true;
      if (v.inner) v.inner.stop(fade, remember);
      else if (remember) resumeAt[id] = from;
    };
    loadBuffer(id).then((buf) => {
      if (v.stopped) return;
      v.inner = buf ? playBuffer(id, buf, from) : playElement(id, from);
    });
    return v;
  }

  function applyMusic() {
    if (!ctx) return;
    const want = wantMusic();
    musicBus.gain.setTargetAtTime(busLevel(), ctx.currentTime, 0.25);
    if (want && (!cur || cur.id !== mSkin)) {
      const switching = !!cur;
      if (cur) cur.stop(0.9, false);
      // a theme change starts the new theme from its top; coming back from a pause continues where it was
      const from = switching ? 0 : resumeAt[mSkin] || 0;
      delete resumeAt[mSkin];
      cur = startTrack(mSkin, from);
    } else if (!want && cur) {
      cur.stop(0.6, true);
      cur = null;
    }
  }

  window.Music = {
    start() { if (!init()) return; if (ctx.state === 'suspended') ctx.resume(); started = true; applyMusic(); },
    setSkin(s) { mSkin = s === 'neon' ? 'neon' : 'west'; applyMusic(); },
    setEnabled(e) { mEnabled = !!e; applyMusic(); },
    setVolume(v) { mVolume = v; applyMusic(); },
  };
  document.addEventListener('visibilitychange', applyMusic);
})();
