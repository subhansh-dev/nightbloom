/* ═══════════════════════════════════════════════════════════════════
   loader.js — the film before the site.
   0.0–1.5s  orb ignites, wanders (Lissajous + noise), sheds dust
   1.5–3.0s  dust accumulates into fog; wind answers the real mouse
   2.6–5.9s  four ASCII flowers rise through the dust, parting it;
             real init progress drives how many have bloomed, and the
             ASCII word SUBHANSH grows in with them
   5.9–6.5s  hard cap — the orb dives to centre, everything dissolves
             into the Folder scene. Skip is always available.
   ═══════════════════════════════════════════════════════════════════ */
import { plantFlower, loaderFlowerNames } from './flowers.js';
import { layoutWord, C } from './glyphs.js';
import { clamp, lerp, expoOut, prefersReducedMotion } from './util.js';

const MIN_MS = 5600;   // never feel rushed on a fast connection
const MAX_MS = 6500;   // never drag on a slow one

const PHRASES = [
  [0.00, 'igniting the orb…'],
  [0.22, 'gathering dust…'],
  [0.48, 'raising stems…'],
  [0.74, 'blooming the archive…'],
  [0.92, 'opening the folder…'],
];

export class Intro {
  constructor({ field, orb }) {
    this.field = field;
    this.orb = orb;
    this.t0 = 0;
    this.elapsed = 0;
    this.real = 0;          // 0..1 genuine init progress
    this.progress = 0;
    this.state = 'idle';    // idle | run | exiting | done
    this.flowers = [];
    this.reduced = prefersReducedMotion();
    this._exitingAt = 0;
    this.onExit = null;
    this._fogAcc = 0;
    this.wordShape = null;
  }

  begin(now) {
    this.t0 = now;
    this.state = 'run';
    this.orb.state = 'wander';
    const { W, H } = this._dims();
    const names = loaderFlowerNames();
    const xs = [0.10, 0.26, 0.42, 0.58, 0.74, 0.90];
    this.flowers = names.map((name, i) => {
      const sh = plantFlower(this.field, name, {
        x: W * xs[i],
        y: H + 40,
        seed: 11 + i * 37,
        scale: 0.46 + (i % 2) * 0.08,
      });
      sh.growth = 0;
      sh.alpha = 0;
      sh._riseFrom = H + 40;
      sh._riseTo = H + 4;
      return sh;
    });

    /* the name: SUBHANSH in ASCII — grows in like the flowers */
    const lw = layoutWord('subhansh', { tracking: 1 });
    const wcells = lw.cells.map((c) => ({ x: c.x - lw.w / 2, y: c.y, ch: c.ch, color: C.SUN, a: 0 }));
    [...wcells].sort((a, b) => (b.y - a.y) || (Math.abs(a.x) - Math.abs(b.x)))
      .forEach((c, i) => { c._gi = i; });                 // bottom-up, centre-out
    for (const c of wcells) c._ph = Math.random() * 6.28;
    this.wordShape = this.field.addShape(wcells, {
      x: W * 0.5, y: H * 0.4, size: W < 760 ? 15 : 20,
      alpha: 0, cwFactor: 0.62, chhFactor: 0.86,
      stiff: 2.4, maxDisp: 30, stagger: 0,
    });
    this.wordShape.growth = 0;
    this.wordShape.tick = (t, dt, sh) => {
      const n = sh.cells.length, gN = sh.growth * (n + 4);
      for (let k = 0; k < n; k++) {
        const c = sh.cells[k];
        const vis = clamp((gN - c._gi) / 2.2, 0, 1);
        c.a = vis * (0.85 + 0.15 * Math.sin(t * 2.1 + c._ph));
        c.lx = c.ox + Math.sin(t * 1.7 + c._ph) * 2.4 * (1.25 - vis); // tremble while revealing
        c.ly = c.oy;
      }
    };
    if (this.reduced) {
      /* reduced motion: the garden is simply already there */
      for (const sh of this.flowers) { sh.growth = 1; sh.alpha = 1; sh.y = sh._riseTo; }
      this.wordShape.growth = 1; this.wordShape.alpha = 1;
      this.orb.x = W * 0.5; this.orb.y = H * 0.5;
    }
  }

  setReal(p) { this.real = Math.max(this.real, clamp(p, 0, 1)); }

  skip() {
    if (this.state !== 'run') return;
    this.elapsed = Math.max(this.elapsed, MIN_MS);
    this.real = 1;
  }

  _dims() { return { W: innerWidth, H: innerHeight }; }

  /** returns true on the frame the exit choreography must hand over */
  update(dt, now, pointer) {
    if (this.state === 'done') return false;
    const { W, H } = this._dims();

    if (this.state === 'run') {
      this.elapsed = now - this.t0;
      /* choreography is paced by time; genuine init acts as the gate */
      const timeP = this.elapsed / MIN_MS;
      this.progress = Math.min(timeP, 0.15 + this.real);
      if (this.elapsed >= MAX_MS || (this.elapsed >= MIN_MS && this.real >= 1 && timeP >= 1)) {
        this.progress = 1;
      }

      /* fog: dust accumulates once the orb has been wandering a while */
      if (!this.reduced && this.elapsed > 1400 && this.elapsed < 5000) {
        this._fogAcc += dt * 46;
        while (this._fogAcc >= 1) {
          this._fogAcc -= 1;
          this.field.spawnDust(
            Math.random() * W, H * (0.35 + Math.random() * 0.7),
            { vx: (Math.random() - 0.5) * 14, vy: -6 - Math.random() * 14,
              life: 2400 + Math.random() * 2600, size: 13 }
          );
        }
      }

      /* flowers rise through the dust, parting it — progress-driven */
      const bloomAt = [0.34, 0.5, 0.66, 0.8];
      this.flowers.forEach((sh, i) => {
        const local = clamp((this.progress - bloomAt[i]) / 0.2, 0, 1);
        const g = this.reduced ? clamp((this.progress - bloomAt[i] * 0.6) / 0.12, 0, 1) : expoOut(local);
        sh.growth = g;
        sh.alpha = clamp(local * 2, 0, 1);
        sh.y = lerp(sh._riseFrom, sh._riseTo, expoOut(clamp((this.progress - bloomAt[i] * 0.9) / 0.24, 0, 1)));
        sh.swayAmp = 0.5 + (1 - g) * 2.4; // still trembling as it rises
      });

      /* the name grows in with the garden — progress-driven */
      if (this.wordShape) {
        const wp = this.reduced ? 1 : clamp((this.progress - 0.5) / 0.3, 0, 1);
        this.wordShape.growth = this.reduced ? 1 : expoOut(wp);
        this.wordShape.alpha = clamp(wp * 1.7, 0, 1);
      }

      /* progress UI */
      const pct = Math.round(this.progress * 100);
      const bar = document.getElementById('loadBar');
      const num = document.getElementById('loadPct');
      const line = document.getElementById('loadLine');
      if (bar) bar.style.width = pct + '%';
      if (num) num.textContent = String(pct).padStart(2, '0');
      if (line) {
        let phrase = PHRASES[0][1];
        for (const [th, txt] of PHRASES) if (this.progress >= th) phrase = txt;
        if (line.textContent !== phrase) line.textContent = phrase;
      }

      if (this.progress >= 1 && this.elapsed >= (this.reduced ? 500 : MIN_MS)) {
        this.state = 'exiting';
        this._exitingAt = now;
        this.orb.state = 'cursor';
        this.onExitStart && this.onExitStart();
      }
    }

    if (this.state === 'exiting') {
      const p = clamp((now - this._exitingAt) / (this.reduced ? 350 : 950), 0, 1);
      this.exitP = p;
      if (p >= 1 && this.state !== 'done') {
        this.state = 'done';
        for (const sh of this.flowers) this.field.removeShape(sh);
        this.flowers = [];
        if (this.wordShape) { this.field.removeShape(this.wordShape); this.wordShape = null; }
        this.onExit && this.onExit();
        return true;
      }
    }
    return false;
  }

  /** called each frame while exiting: dissolve everything toward the orb */
  dissolve(t) {
    if (this.state !== 'exiting') return;
    const { W, H } = this._dims();
    const p = this.exitP || 0;
    for (const sh of this.wordShape ? [...this.flowers, this.wordShape] : this.flowers) {
      if (sh._scattered) continue;
      if (p > 0.18) {
        sh._scattered = true;
        this.field.scatterShape(sh, {
          vx: (W * 0.5 - sh.x) * 1.4, vy: (H * 0.5 - sh.y) * 1.4,
          spread: 260, fade: false,
        });
        sh.alpha = 1;
      }
    }
    if (p > 0.1 && !this._burst) {
      this._burst = true;
      this.field.burst(W * 0.5, H * 0.5, { count: 60, speed: 420, life: 1100 });
    }
  }

  dispose() {
    for (const sh of this.flowers) this.field.removeShape(sh);
    this.flowers = [];
    if (this.wordShape) { this.field.removeShape(this.wordShape); this.wordShape = null; }
    this.state = 'done';
  }
}
