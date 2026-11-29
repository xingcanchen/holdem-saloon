/* All sound is synthesized with WebAudio – no audio files.
 * SFX: two complete sets (frontier saloon vs. neon casino).
 * Music: two procedural tracks – a fingerpicked desert ballad with a whistled tune, and a synthwave groove. */
(function () {
  'use strict';
  let ctx = null, sfxBus = null, musicBus = null, noiseBuf = null, reverb = null;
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
    // generated hall impulse response shared by the music tracks
    reverb = ctx.createConvolver();
    const len = Math.floor(ctx.sampleRate * 2.4);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const ch = ir.getChannelData(c);
      for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    reverb.buffer = ir;
    const revOut = ctx.createGain(); revOut.gain.value = 0.55;
    reverb.connect(revOut); revOut.connect(musicBus);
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
  // MUSIC
  // =====================================================================
  const STEPS_PER_BAR = 16;

  // ---------- frontier: fingerpicked guitar (Karplus–Strong), whistle, soft percussion ----------
  const ksCache = new Map();
  function ksBuffer(midi) {
    if (ksCache.has(midi)) return ksCache.get(midi);
    const sr = ctx.sampleRate, freq = mtof(midi);
    const n = Math.floor(sr * 2.2);
    const buf = ctx.createBuffer(1, n, sr);
    const d = buf.getChannelData(0);
    const period = Math.max(2, Math.round(sr / freq - 0.5));
    const ring = new Float32Array(period);
    let last = 0;
    for (let i = 0; i < period; i++) { const r = Math.random() * 2 - 1; last = last * 0.55 + r * 0.45; ring[i] = last; }
    const decay = midi > 64 ? 0.9955 : 0.998;
    let idx = 0;
    for (let i = 0; i < n; i++) {
      const cur = ring[idx], nxt = ring[(idx + 1) % period];
      ring[idx] = decay * 0.5 * (cur + nxt);
      d[i] = cur;
      idx = (idx + 1) % period;
    }
    ksCache.set(midi, buf);
    return buf;
  }
  function pluck(t, midi, gain, bus, rev) {
    const src = ctx.createBufferSource();
    src.buffer = ksBuffer(midi);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2600;
    const g = ctx.createGain(); g.gain.value = gain;
    src.connect(f); f.connect(g); g.connect(bus);
    if (rev) { const s = ctx.createGain(); s.gain.value = rev; g.connect(s); s.connect(reverb); }
    src.start(t); src.stop(t + 2.2);
  }
  function whistle(t, midi, dur, bus) {
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(mtof(midi) * 0.985, t);
    o.frequency.setTargetAtTime(mtof(midi), t, 0.03);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 5.4;
    const lfoG = ctx.createGain(); lfoG.gain.setValueAtTime(0, t); lfoG.gain.linearRampToValueAtTime(mtof(midi) * 0.009, t + Math.min(dur, 0.5));
    lfo.connect(lfoG); lfoG.connect(o.frequency);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.075, t + 0.06);
    g.gain.setValueAtTime(0.07, t + Math.max(0.07, dur - 0.08));
    g.gain.linearRampToValueAtTime(0, t + dur + 0.05);
    o.connect(g); g.connect(bus);
    const s = ctx.createGain(); s.gain.value = 0.8; g.connect(s); s.connect(reverb);
    // breath
    const nb = noise(t, dur + 0.05, { type: 'bandpass', freq: mtof(midi), q: 8, gain: 0.012, attack: 0.05, out: bus });
    void nb;
    o.start(t); lfo.start(t); o.stop(t + dur + 0.1); lfo.stop(t + dur + 0.1);
  }
  const WEST_CHORDS = {
    Am: { b: 45, b2: 52, u: [57, 60, 64] }, G: { b: 43, b2: 50, u: [55, 59, 62] }, F: { b: 41, b2: 48, u: [53, 57, 60] },
    E: { b: 40, b2: 47, u: [52, 56, 59] }, Dm: { b: 38, b2: 45, u: [50, 53, 57] },
  };
  const WEST_FORM = ['Am', 'G', 'F', 'E', 'Am', 'G', 'F', 'E', 'Dm', 'Am', 'F', 'E', 'Dm', 'Am', 'E', 'Am'];
  // whistled tune over the first 8 bars: [bar, step, midi, lengthInSteps]
  const WEST_TUNE = [
    [0, 0, 76, 6], [0, 6, 74, 2], [0, 8, 72, 4], [0, 12, 69, 4],
    [1, 0, 74, 8], [1, 8, 71, 4], [1, 12, 67, 4],
    [2, 0, 72, 6], [2, 6, 69, 2], [2, 8, 69, 8],
    [3, 0, 68, 4], [3, 4, 71, 4], [3, 8, 76, 8],
    [4, 0, 81, 6], [4, 6, 79, 2], [4, 8, 76, 8],
    [5, 0, 74, 4], [5, 4, 76, 4], [5, 8, 74, 4], [5, 12, 71, 4],
    [6, 0, 72, 8], [6, 8, 69, 8],
    [7, 0, 71, 4], [7, 4, 68, 4], [7, 8, 64, 8],
  ];
  const WEST_PICK = { 0: 'b', 3: 1, 6: 2, 8: 'b2', 10: 0, 12: 1, 14: 2 };
  const WEST_TRACK = {
    bpm: 84, bars: WEST_FORM.length,
    step(step, t, bus, loop) {
      const bar = Math.floor(step / STEPS_PER_BAR), s = step % STEPS_PER_BAR;
      const ch = WEST_CHORDS[WEST_FORM[bar]];
      const p = WEST_PICK[s];
      const swing = s % 4 === 2 ? 0.035 : 0;
      if (p === 'b') pluck(t, ch.b, 0.34, bus, 0.25);
      else if (p === 'b2') pluck(t, ch.b2, 0.26, bus, 0.25);
      else if (p != null) pluck(t + swing, ch.u[p] + (bar % 8 === 7 && s > 8 ? 12 : 0), 0.16, bus, 0.35);
      if (s === 0 && (bar === 0 || bar === 8)) { // strum the chord at section starts
        ch.u.forEach((m, i) => pluck(t + 0.018 * i, m, 0.12, bus, 0.4));
      }
      // soft percussion: low boom on 1, shaker on the off-beats
      if (s === 0) tone(t, 72, 0.35, { gain: 0.16, slideTo: 44, out: bus });
      if (s % 4 === 2) noise(t + swing, 0.06, { type: 'highpass', freq: 6000, gain: 0.025, out: bus });
      // whistle melody on odd loops' first half
      if (loop % 2 === 1 && bar < 8) {
        for (const [b, st, m, len] of WEST_TUNE) if (b === bar && st === s) whistle(t, m, len * this.stepDur - 0.02, bus);
      }
    },
  };

  // ---------- neon: synthwave – octave bass, pads, arpeggio, drums, lead ----------
  const NEON_CHORDS = {
    Dm: { r: 38, pad: [62, 65, 69], arp: [74, 77, 81] }, Bb: { r: 34, pad: [58, 62, 65], arp: [70, 74, 77] },
    F: { r: 41, pad: [57, 60, 65], arp: [77, 81, 84] }, C: { r: 36, pad: [55, 60, 64], arp: [72, 76, 79] },
    Gm: { r: 43, pad: [55, 58, 62], arp: [67, 70, 74] }, A: { r: 45, pad: [57, 61, 64], arp: [69, 73, 76] },
  };
  const NEON_FORM = ['Dm', 'Bb', 'F', 'C', 'Dm', 'Bb', 'F', 'C', 'Gm', 'Dm', 'Bb', 'C', 'Gm', 'Dm', 'Bb', 'A'];
  const NEON_LEAD = [
    [8, 0, 74, 6], [8, 6, 72, 2], [8, 8, 70, 8], [9, 0, 69, 8], [9, 8, 65, 4], [9, 12, 69, 4],
    [10, 0, 70, 6], [10, 6, 72, 2], [10, 8, 74, 8], [11, 0, 76, 8], [11, 8, 72, 8],
    [12, 0, 74, 6], [12, 6, 77, 2], [12, 8, 79, 8], [13, 0, 77, 8], [13, 8, 74, 8],
    [14, 0, 77, 4], [14, 4, 74, 4], [14, 8, 70, 8], [15, 0, 73, 8], [15, 8, 76, 8],
  ];
  let neonDelay = null;
  function neonFx(bus) {
    if (neonDelay && neonDelay.bus === bus) return neonDelay;
    const input = ctx.createGain();
    const d = ctx.createDelay(1.0); d.delayTime.value = 0.45;
    const fb = ctx.createGain(); fb.gain.value = 0.36;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600;
    const wet = ctx.createGain(); wet.gain.value = 0.32;
    input.connect(d); d.connect(lp); lp.connect(fb); fb.connect(d); lp.connect(wet); wet.connect(bus);
    neonDelay = { bus, input };
    return neonDelay;
  }
  function synth(t, midi, dur, { types = ['sawtooth'], detunes = [0], gain = 0.05, cutoff = 1500, attack = 0.01, release = 0.12, bus, send = 0, delay = 0 }) {
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff; f.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.setValueAtTime(gain, t + Math.max(attack, dur));
    g.gain.linearRampToValueAtTime(0, t + dur + release);
    f.connect(g); g.connect(bus);
    if (send) { const s = ctx.createGain(); s.gain.value = send; g.connect(s); s.connect(reverb); }
    if (delay) { const s = ctx.createGain(); s.gain.value = delay; g.connect(s); s.connect(neonFx(bus).input); }
    types.forEach((type, i) => {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = mtof(midi); o.detune.value = detunes[i] || 0;
      o.connect(f); o.start(t); o.stop(t + dur + release + 0.05);
    });
  }
  const NEON_TRACK = {
    bpm: 100, bars: NEON_FORM.length,
    step(step, t, bus, loop) {
      const bar = Math.floor(step / STEPS_PER_BAR), s = step % STEPS_PER_BAR;
      const ch = NEON_CHORDS[NEON_FORM[bar]];
      const sd = this.stepDur;
      // octave bass on eighths
      if (s % 2 === 0) synth(t, ch.r + (s % 4 === 2 ? 12 : 0), sd * 1.4, { types: ['sawtooth'], gain: 0.11, cutoff: 520, attack: 0.005, release: 0.06, bus });
      // pad, one chord per bar
      if (s === 0) ch.pad.forEach((m) => synth(t, m, sd * 15, { types: ['sawtooth', 'sawtooth'], detunes: [-8, 8], gain: 0.018, cutoff: 1300, attack: 0.35, release: 0.5, bus, send: 0.5 }));
      // arpeggio on sixteenths (from bar 2 of each loop)
      if (bar > 0 || loop > 0) {
        const seq = [0, 1, 2, 1];
        const m = ch.arp[seq[s % 4]] + (s >= 8 && s % 4 === 3 ? 12 : 0);
        synth(t, m, sd * 0.5, { types: ['square'], gain: 0.022, cutoff: 2400, attack: 0.003, release: 0.08, bus, delay: 0.6 });
      }
      // drums
      if (s === 0 || s === 8 || (s === 10 && bar % 2 === 1)) { tone(t, 150, 0.32, { gain: 0.42, slideTo: 42, out: bus }); }
      if (s === 4 || s === 12) { noise(t, 0.2, { type: 'bandpass', freq: 1800, q: 0.7, gain: 0.13, out: bus }); tone(t, 200, 0.1, { gain: 0.08, slideTo: 140, out: bus }); const r = noise(t, 0.3, { type: 'bandpass', freq: 2000, q: 0.6, gain: 0.05, out: reverb }); void r; }
      if (s % 2 === 0) noise(t, s === 14 ? 0.14 : 0.035, { type: 'highpass', freq: 8000, gain: s % 4 === 2 ? 0.035 : 0.02, out: bus });
      // lead in the second half of odd loops
      if (loop % 2 === 1) {
        for (const [b, st, m, len] of NEON_LEAD) if (b === bar && st === s) synth(t, m, len * sd - 0.03, { types: ['sawtooth', 'sawtooth'], detunes: [-6, 6], gain: 0.032, cutoff: 2200, attack: 0.02, release: 0.18, bus, send: 0.35, delay: 0.35 });
      }
    },
  };
  WEST_TRACK.stepDur = 60 / WEST_TRACK.bpm / 4;
  NEON_TRACK.stepDur = 60 / NEON_TRACK.bpm / 4;
  const TRACKS = { west: WEST_TRACK, neon: NEON_TRACK };

  let mVolume = 0.45, mEnabled = true, mSkin = 'west', started = false;
  let cur = null; // {track, bus, step, next, timer, loop}

  function startTrack(id) {
    const track = TRACKS[id];
    const bus = ctx.createGain();
    bus.gain.setValueAtTime(0, ctx.currentTime);
    bus.gain.linearRampToValueAtTime(1, ctx.currentTime + 1.6);
    bus.connect(musicBus);
    const st = { track, bus, step: 0, loop: 0, next: ctx.currentTime + 0.1 };
    st.timer = setInterval(() => schedule(st), 40);
    schedule(st);
    return st;
  }
  function schedule(st) {
    const total = st.track.bars * STEPS_PER_BAR;
    while (st.next < ctx.currentTime + 0.3) {
      try { st.track.step(st.step, st.next, st.bus, st.loop); } catch (e) { /* keep the clock running */ }
      st.next += st.track.stepDur;
      st.step++;
      if (st.step >= total) { st.step = 0; st.loop++; }
    }
  }
  function stopTrack(st, fade = 0.9) {
    if (!st) return;
    clearInterval(st.timer);
    const t = ctx.currentTime;
    st.bus.gain.cancelScheduledValues(t);
    st.bus.gain.setValueAtTime(st.bus.gain.value, t);
    st.bus.gain.linearRampToValueAtTime(0, t + fade);
    setTimeout(() => { try { st.bus.disconnect(); } catch (e) { /* */ } }, fade * 1000 + 2500);
  }
  function applyMusic() {
    if (!ctx) return;
    const want = started && mEnabled && !document.hidden;
    musicBus.gain.setTargetAtTime(want ? mVolume * 0.55 : 0, ctx.currentTime, 0.25);
    if (want && (!cur || cur.id !== mSkin)) {
      stopTrack(cur);
      neonDelay = null;
      cur = startTrack(mSkin);
      cur.id = mSkin;
    } else if (!want && cur) {
      const c = cur; cur = null;
      setTimeout(() => { if (cur !== c) stopTrack(c, 0.2); }, 600);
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
