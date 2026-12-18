/* ═══════════════════════════════════════════════════════════════════
   audio.js — original procedural WebAudio. Muted by default.
   Layers: ambient pad (retunes per flower section) · THE LISTENING
   FIELD (motion composes the score; stillness hushes it) · wind that
   scales with speed · water near falls · FM chimes on bloom · UI ticks.
   Everything is generated — no samples, no files.
   ═══════════════════════════════════════════════════════════════════ */

const SEMI = (n) => 440 * Math.pow(2, (n - 9) / 12); // n = semitones from A4

/* one chord per section — the score follows the garden */
const CHORDS = [
  [45, 52, 57, 64],   // intro     · A minor add9-ish
  [41, 48, 53, 60],   // lotus     · F maj (open)
  [43, 50, 55, 62],   // foxglove  · G sus (rising)
  [36, 48, 52, 59],   // sunflower · C maj (bright)
  [40, 47, 52, 59],   // moonflower· E min (nocturne)
  [38, 45, 50, 57],   // plant     · D (sus, waiting)
];
const PENTA = [0, 3, 5, 7, 10, 12, 15, 17];

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = true;
    this.ready = false;
    this.section = 0;
    this.motion = 0;       // listening-field signal 0..1
    this.windSpeed = 0;
    this.water = 0;
    this._lastTick = 0;
  }

  /** create the graph on the first unmute gesture */
  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;

    this.master = ctx.createGain();
    this.master.gain.value = 0;              // muted by default
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 4; comp.knee.value = 18;
    this.master.connect(comp); comp.connect(ctx.destination);

    /* noise buffer (shared) */
    const len = ctx.sampleRate * 2;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    /* ── ambient pad ── 4 voices through a warm lowpass ── */
    this.padFilter = ctx.createBiquadFilter();
    this.padFilter.type = 'lowpass';
    this.padFilter.frequency.value = 520;
    this.padFilter.Q.value = 0.4;
    this.padGain = ctx.createGain();
    this.padGain.gain.value = 0;
    this.padFilter.connect(this.padGain); this.padGain.connect(this.master);

    this.voices = [];
    for (let i = 0; i < 4; i++) {
      const o = ctx.createOscillator();
      o.type = i % 2 ? 'triangle' : 'sine';
      const g = ctx.createGain();
      g.gain.value = 0.16 + (i % 2) * 0.03;
      /* gentle detune shimmer */
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.07 + i * 0.031;
      const lfoG = ctx.createGain();
      lfoG.gain.value = 2.4 + i;
      lfo.connect(lfoG); lfoG.connect(o.detune);
      o.connect(g); g.connect(this.padFilter);
      o.start(); lfo.start();
      this.voices.push({ o, g });
    }

    /* ── listening field: high shimmer that follows motion ── */
    this.shimmerGain = ctx.createGain();
    this.shimmerGain.gain.value = 0;
    this.shimmerFilter = ctx.createBiquadFilter();
    this.shimmerFilter.type = 'bandpass';
    this.shimmerFilter.frequency.value = 2400;
    this.shimmerFilter.Q.value = 1.6;
    this.shimmerFilter.connect(this.shimmerGain);
    this.shimmerGain.connect(this.master);
    this.shimmer = [];
    for (let i = 0; i < 3; i++) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = [1568, 2093, 2637][i];   // G6 C7 E7
      const g = ctx.createGain(); g.gain.value = 0.05;
      o.connect(g); g.connect(this.shimmerFilter);
      o.start();
      this.shimmer.push(o);
    }

    /* ── wind (speed) ── */
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 480; this.windFilter.Q.value = 0.6;
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = this.noiseBuf; windSrc.loop = true;
    windSrc.connect(this.windFilter); this.windFilter.connect(this.windGain);
    this.windGain.connect(this.master);
    windSrc.start();

    /* ── water (near falls) ── */
    this.waterGain = ctx.createGain(); this.waterGain.gain.value = 0;
    this.waterFilter = ctx.createBiquadFilter();
    this.waterFilter.type = 'bandpass';
    this.waterFilter.frequency.value = 1100; this.waterFilter.Q.value = 0.8;
    const wSrc = ctx.createBufferSource();
    wSrc.buffer = this.noiseBuf; wSrc.loop = true; wSrc.playbackRate.value = 0.7;
    wSrc.connect(this.waterFilter); this.waterFilter.connect(this.waterGain);
    this.waterGain.connect(this.master);
    wSrc.start();

    this.ready = true;
    this.setSection(this.section, 0.01);
    if (!this.muted) this.master.gain.setTargetAtTime(0.8, ctx.currentTime, 0.4);
  }

  setMuted(m) {
    this.muted = m;
    if (m) {
      if (this.ctx) this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
    } else {
      this.ensure();
      if (this.ctx) this.master.gain.setTargetAtTime(0.8, this.ctx.currentTime, 0.5);
    }
  }

  setSection(idx, glide = 2.4) {
    this.section = idx;
    if (!this.ready) return;
    const now = this.ctx.currentTime;
    const chord = CHORDS[clampi(idx, 0, CHORDS.length - 1)];
    this.voices.forEach((v, i) => {
      const f = SEMI(chord[i] - 12);           // down an octave: pads sit low
      v.o.frequency.cancelScheduledValues(now);
      v.o.frequency.setTargetAtTime(f, now, glide * 0.35);
    });
    this.padFilter.frequency.setTargetAtTime(460 + idx * 70, now, glide * 0.5);
  }

  /** THE LISTENING FIELD — motion level 0..1 drives the shimmer + pad */
  setMotion(level) {
    this.motion = level;
    if (!this.ready) return;
    const now = this.ctx.currentTime;
    this.shimmerGain.gain.setTargetAtTime(level * level * 0.05, now, 0.28);
    this.shimmerFilter.frequency.setTargetAtTime(1600 + level * 2600, now, 0.3);
    this.padFilter.frequency.setTargetAtTime(420 + this.section * 60 + level * 900, now, 0.4);
  }

  setWind(speed01) {
    this.windSpeed = speed01;
    if (!this.ready) return;
    const now = this.ctx.currentTime;
    this.windGain.gain.setTargetAtTime(speed01 * 0.11, now, 0.2);
    this.windFilter.frequency.setTargetAtTime(360 + speed01 * 900, now, 0.25);
  }

  setWater(level) {
    this.water = level;
    if (!this.ready) return;
    this.waterGain.gain.setTargetAtTime(level * 0.14, this.ctx.currentTime, 0.35);
  }

  /* ── one-shots ─────────────────────────────────────────────────── */
  tick(freq = 880, vol = 0.035) {
    if (!this.ready || this.muted) return;
    const ctx = this.ctx, now = ctx.currentTime;
    if (now - this._lastTick < 0.035) return;
    this._lastTick = now;
    const o = ctx.createOscillator();
    o.type = 'square'; o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
    o.connect(g); g.connect(this.master);
    o.start(now); o.stop(now + 0.06);
  }

  /** FM bell — chimes when a flower blooms or an orb is collected */
  chime(seed = 0, vol = 0.16) {
    if (!this.ready || this.muted) return;
    const ctx = this.ctx, now = ctx.currentTime;
    const base = SEMI(69 + PENTA[seed % PENTA.length] - 12);
    const car = ctx.createOscillator(); car.type = 'sine'; car.frequency.value = base;
    const mod = ctx.createOscillator(); mod.type = 'sine'; mod.frequency.value = base * 2.01;
    const mg = ctx.createGain(); mg.gain.setValueAtTime(base * 1.4, now);
    mg.gain.exponentialRampToValueAtTime(0.01, now + 1.4);
    mod.connect(mg); mg.connect(car.frequency);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 2.2);
    car.connect(g); g.connect(this.master);
    car.start(now); mod.start(now);
    car.stop(now + 2.3); mod.stop(now + 2.3);
  }

  /** a short ascending arpeggio for planting a seed */
  plantChord() {
    [0, 4, 7, 12].forEach((s, i) => {
      setTimeout(() => this.chime(3 + s, 0.1), i * 95);
    });
  }

  /** low whoosh for mode dives */
  dive(up = true) {
    if (!this.ready || this.muted) return;
    const ctx = this.ctx, now = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.1;
    f.frequency.setValueAtTime(up ? 220 : 2400, now);
    f.frequency.exponentialRampToValueAtTime(up ? 2400 : 220, now + 1.1);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(0.2, now + 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 1.25);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(now); src.stop(now + 1.3);
  }
}

const clampi = (v, a, b) => (v < a ? a : v > b ? b : v);
