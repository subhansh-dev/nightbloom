/* ═══════════════════════════════════════════════════════════════════
   field.js — THE SIGNATURE MOMENT.
   Every glyph on screen is a physical particle: pushed aside by the
   orb, swirled in its wake, brightened by its light, blown by the
   pointer's wind, and sprung home like dust settling.
   Structured glyphs (words, folder, flowers) + ambient dust share one
   simulation. Typed arrays, object pooling, zero DOM.
   ═══════════════════════════════════════════════════════════════════ */
import { atlasFor, drawGlyphWith } from './atlas.js';
import { clamp, lerp, noise1, expoOut } from './util.js';

const K_SPRING = 46;          // return-to-home stiffness
const DAMP = 6.4;             // velocity damping (1/s)
const ORB_PUSH = 2400;        // radial shove
const ORB_SWIRL = 1700;       // tangential swirl
const WIND_GAIN = 0.0016;     // pointer-wind coupling

export class GlyphField {
  constructor(cap = 15000, dustCap = 2800) {
    this.cap = cap;
    /* structured glyphs */
    this.hx = new Float32Array(cap);
    this.hy = new Float32Array(cap);
    this.x  = new Float32Array(cap);
    this.y  = new Float32Array(cap);
    this.vx = new Float32Array(cap);
    this.vy = new Float32Array(cap);
    this.ch = new Array(cap).fill(' ');
    this.col = new Uint8Array(cap);
    this.abase = new Float32Array(cap);
    this.glow = new Float32Array(cap);
    this.born = new Float32Array(cap);   // intro time (ms)
    this.delay = new Float32Array(cap);  // stagger delay (ms)
    this.owner = new Int32Array(cap).fill(-1);
    /* per-glyph spring stiffness & max displacement from home —
       words stay legible while still flinching from the orb */
    this.stiff = new Float32Array(cap).fill(1);
    this.maxD = new Float32Array(cap).fill(300);
    this.free = [];
    for (let i = cap - 1; i >= 0; i--) this.free.push(i);
    this.activeCount = 0;

    this.shapes = [];
    this._shapeId = 0;

    /* ambient dust pool */
    this.dustCap = dustCap;
    this.dx = new Float32Array(dustCap);
    this.dy = new Float32Array(dustCap);
    this.dvx = new Float32Array(dustCap);
    this.dvy = new Float32Array(dustCap);
    this.dlife = new Float32Array(dustCap);
    this.dmax = new Float32Array(dustCap);
    this.dcol = new Uint8Array(dustCap);
    this.dch = new Array(dustCap).fill('·');
    this.dsize = new Float32Array(dustCap);
    this.dseed = new Float32Array(dustCap);
    this.dHead = 0;

    this.time = 0;
    this.windingDown = false; // "listening field": stillness hushes
  }

  /* ── shapes ─────────────────────────────────────────────────────── */
  /**
   * cells: [{x,y,ch,color?}] in cell units.
   * opts: { x, y, size (font px), color, scale, alpha, stagger (ms/cell) }
   */
  addShape(cells, opts = {}) {
    const shape = {
      id: this._shapeId++,
      cells: [],
      x: opts.x ?? 0,
      y: opts.y ?? 0,
      size: opts.size ?? 15,
      scale: opts.scale ?? 1,
      rot: opts.rot ?? 0,
      alpha: opts.alpha ?? 1,
      visible: opts.visible !== false,
      color: opts.color ?? 0,
      tick: opts.tick || null,      // (t, dt, shape) custom per-frame writer
      ids: [],
      chars: new Set(),
      dead: false,
    };
    /* metrics: terminal cells by default (0.6em × 1.18em);
       display words override via cwFactor/chhFactor for legibility */
    shape.cw = shape.size * (opts.cwFactor ?? 0.6);
    shape.chh = shape.size * (opts.chhFactor ?? 1.18);
    shape.stiff = opts.stiff ?? 1;
    shape.maxDisp = opts.maxDisp ?? 300;
    this.shapes.push(shape);
    this._attach(shape, cells, opts);
    return shape;
  }

  _attach(shape, cells, opts = {}) {
    const stagger = opts.stagger ?? 0;
    const now = this.time;
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      const id = this.free.pop();
      if (id === undefined) break; // pool exhausted — accept partial shape
      const lx = c.x * shape.cw, ly = c.y * shape.chh;
      const gx = shape.x + lx * shape.scale;
      const gy = shape.y + ly * shape.scale;
      this.hx[id] = gx; this.hy[id] = gy;
      this.x[id] = gx;  this.y[id] = gy;
      this.vx[id] = 0;  this.vy[id] = 0;
      this.ch[id] = c.ch;
      this.col[id] = c.color ?? shape.color;
      this.abase[id] = c.a ?? 1;
      this.glow[id] = 0;
      this.born[id] = now;
      this.delay[id] = i * stagger + (opts.delay ?? 0);
      this.owner[id] = shape.id;
      this.stiff[id] = shape.stiff;
      this.maxD[id] = shape.maxDisp;
      shape.ids.push(id);
      shape.chars.add(c.ch);
      /* copy through per-glyph metadata (_gi, _petal, _ph …) for ticks */
      shape.cells.push(Object.assign({}, c, {
        lx, ly, ox: lx, oy: ly,
        color: c.color ?? shape.color, a: c.a ?? 1,
      }));
      this.activeCount++;
    }
  }

  removeShape(shape) {
    if (!shape || shape.dead) return;
    shape.dead = true;
    for (const id of shape.ids) {
      if (this.owner[id] === shape.id) {
        this.owner[id] = -1;
        this.free.push(id);
        this.activeCount--;
      }
    }
    shape.ids.length = 0;
    const idx = this.shapes.indexOf(shape);
    if (idx >= 0) this.shapes.splice(idx, 1);
  }

  /** one-shot velocity impulse on a shape's glyphs (scatter / dissolve) */
  scatterShape(shape, { vx = 0, vy = 0, spread = 420, spin = 0, fade = true } = {}) {
    const now = this.time;
    for (const id of shape.ids) {
      if (this.owner[id] !== shape.id) continue;
      const a = Math.random() * Math.PI * 2;
      const r = 0.35 + Math.random() * 0.65;
      this.vx[id] += vx * r + Math.cos(a) * spread * r;
      this.vy[id] += vy * r + Math.sin(a) * spread * r + spin * (this.x[id] - shape.x) * 0.01;
      if (fade) { this.born[id] = now; this.delay[id] = Math.random() * 140; this._fading = true; }
    }
    if (fade) {
      // glyphs drift home-less: zero the spring by nudging homes with them
      for (const id of shape.ids) { this.hx[id] = this.x[id]; this.hy[id] = this.y[id]; }
      shape._dying = this.time;
      shape._dieIn = 620;
    }
  }

  /** glyphs fly in from a scatter with stagger — entrances & morph-ins */
  introShape(shape, { radius = 180, stagger = 6, alphaRamp = 340 } = {}) {
    const now = this.time;
    let i = 0;
    for (const id of shape.ids) {
      if (this.owner[id] !== shape.id) continue;
      const a = Math.random() * Math.PI * 2;
      const r = radius * (0.4 + Math.random() * 0.8);
      this.x[id] = this.hx[id] + Math.cos(a) * r;
      this.y[id] = this.hy[id] + Math.sin(a) * r;
      this.vx[id] = 0; this.vy[id] = 0;
      this.born[id] = now;
      this.delay[id] = i * stagger;
      this.glow[id] = alphaRamp;
      i++;
    }
  }

  /**
   * GLYPH-MORPH: characters travel into new content instead of cutting.
   * Paired cells tween home to their new local position and swap glyph
   * mid-flight; surplus cells fade in/out from the edges.
   */
  morphShape(shape, newCells, { dur = 680, stagger = 7 } = {}) {
    const cw = shape.cw, chh = shape.chh;
    const now = this.time;
    const cur = shape.cells;
    /* grow the shape if the new content is longer */
    while (cur.length < newCells.length) {
      const c = newCells[cur.length];
      const id = this.free.pop();
      if (id === undefined) break;
      const lx = c.x * cw, ly = c.y * chh;
      const gx = shape.x + lx * shape.scale;
      const gy = shape.y + ly * shape.scale;
      this.hx[id] = gx; this.hy[id] = gy;
      this.x[id] = gx; this.y[id] = gy;
      this.vx[id] = 0; this.vy[id] = 0;
      this.ch[id] = c.ch;
      this.col[id] = c.color ?? shape.color;
      this.glow[id] = 0;
      this.born[id] = now; this.delay[id] = 0;
      this.owner[id] = shape.id;
      this.stiff[id] = shape.stiff;
      this.maxD[id] = shape.maxDisp;
      shape.ids.push(id);
      cur.push(Object.assign({}, c, { lx, ly, ox: lx, oy: ly, a: 0 }));
      this.activeCount++;
    }
    const n = Math.max(cur.length, newCells.length);
    const from = [], to = [];
    for (let k = 0; k < n; k++) {
      const o = cur[k] || { lx: 0, ly: 0, ch: ' ', color: shape.color, a: 0 };
      const nn = newCells[k] || { x: 0, y: 0, ch: ' ', color: shape.color, a: 0 };
      from.push({ lx: o.lx, ly: o.ly, a: o.a });
      to.push({
        lx: nn.x * cw, ly: nn.y * chh, a: nn.a ?? 1,
        ch: nn.ch, color: nn.color ?? shape.color,
      });
      if (!cur[k]) cur.push({ ...o });
    }
    shape._morph = { start: now, dur, stagger, from, to };
    shape.chars = new Set(newCells.map((c) => c.ch));
    return shape;
  }

  _tickMorph(shape, now) {
    const m = shape._morph;
    if (!m) return;
    const cur = shape.cells;
    let done = true;
    for (let k = 0; k < cur.length; k++) {
      const delay = Math.min(k, 36) * m.stagger;
      const raw = (now - m.start - delay) / m.dur;
      if (raw < 1) done = false;
      const p = expoOut(clamp(raw, 0, 1));
      const f = m.from[k] || m.from[m.from.length - 1];
      const t = m.to[k] || m.to[m.to.length - 1];
      const cell = cur[k];
      cell.lx = f.lx + (t.lx - f.lx) * p;
      cell.ly = f.ly + (t.ly - f.ly) * p;
      cell.a = f.a + (t.a - f.a) * p;
      if (p > 0.42 && cell.ch !== t.ch) {
        cell.ch = t.ch; cell.color = t.color;
        const id = shape.ids[k];
        if (id !== undefined && this.owner[id] === shape.id) {
          this.ch[id] = t.ch;
          this.col[id] = t.color;
        }
      }
    }
    if (done) shape._morph = null;
  }

  /* ── ambient dust ───────────────────────────────────────────────── */
  spawnDust(x, y, { vx = 0, vy = 0, life = 1400, color = 0, ch = null, size = 13 } = {}) {
    const i = this.dHead;
    this.dHead = (this.dHead + 1) % this.dustCap;
    this.dx[i] = x; this.dy[i] = y;
    this.dvx[i] = vx; this.dvy[i] = vy;
    this.dlife[i] = life; this.dmax[i] = life;
    this.dcol[i] = color;
    this.dch[i] = ch || (Math.random() < 0.5 ? '.' : Math.random() < 0.5 ? '·' : "'");
    this.dsize[i] = size;
    this.dseed[i] = Math.random() * 512;
  }

  burst(x, y, { count = 26, color = 0, chars = ['✦', '˚', '·', '*'], speed = 190, life = 900, size = 15 } = {}) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.25 + Math.random() * 0.9);
      this.spawnDust(x, y, {
        vx: Math.cos(a) * s, vy: Math.sin(a) * s,
        life: life * (0.5 + Math.random() * 0.7),
        color, ch: chars[(Math.random() * chars.length) | 0], size,
      });
    }
  }

  /* ── simulation ─────────────────────────────────────────────────── */
  update(dt, env) {
    this.time += dt * 1000;
    const t = this.time;
    const { orbX, orbY, orbR, pointer, wind, now } = env;
    const orbR2 = orbR * orbR;

    /* pointer wind vectors */
    let px = -1e5, py = -1e5, pvx = 0, pvy = 0, pStr = 0;
    if (pointer && pointer.active) {
      px = pointer.x; py = pointer.y;
      pvx = pointer.vx; pvy = pointer.vy;
      pStr = Math.min(1, Math.hypot(pvx, pvy) / 26);
    }

    const { hx, hy, x, y, vx, vy, owner, glow } = this;
    const shapes = this.shapes;
    for (let s = 0; s < shapes.length; s++) {
      const shape = shapes[s];
      if (shape._morph) this._tickMorph(shape, t);
      if (shape.tick) shape.tick(t / 1000, dt, shape);
      if (shape._dying !== undefined) {
        const age = t - shape._dying;
        shape.alpha = Math.max(0, 1 - age / shape._dieIn);
        if (age > shape._dieIn) { this.removeShape(shape); s--; continue; }
      }
      /* recompute homes from local cells → shape transform (sway, morph, move) */
      const ids = shape.ids, cells = shape.cells;
      const n = Math.min(ids.length, cells.length);
      if (n === 0) continue;
      const cos = Math.cos(shape.rot), sin = Math.sin(shape.rot);
      const sc = shape.scale, ox = shape.x, oy = shape.y;
      for (let k = 0; k < n; k++) {
        const id = ids[k];
        if (owner[id] !== shape.id) continue;
        const c = cells[k];
        const lx = c.lx * sc, ly = c.ly * sc;
        hx[id] = ox + lx * cos - ly * sin;
        hy[id] = oy + lx * sin + ly * cos;
      }
    }

    /* structured glyphs */
    const cap = this.cap;
    const spring = K_SPRING;
    const dampF = Math.exp(-DAMP * dt);
    const stiffArr = this.stiff, maxDArr = this.maxD;
    for (let id = 0; id < cap; id++) {
      if (owner[id] === -1) continue;

      /* spring home — stiffer for text, looser for free matter */
      const k = spring * stiffArr[id];
      vx[id] += (hx[id] - x[id]) * k * dt;
      vy[id] += (hy[id] - y[id]) * k * dt;

      /* ── THE ORB ── push + swirl + glow */
      const ddx = x[id] - orbX, ddy = y[id] - orbY;
      const d2 = ddx * ddx + ddy * ddy;
      if (d2 < orbR2) {
        const d = Math.sqrt(d2) + 0.001;
        const f = 1 - d / orbR;
        const ff = f * f;
        const nx = ddx / d, ny = ddy / d;
        vx[id] += (nx * ORB_PUSH - ny * ORB_SWIRL) * ff * dt;
        vy[id] += (ny * ORB_PUSH + nx * ORB_SWIRL) * ff * dt;
        if (ff > glow[id]) glow[id] = ff;
      }

      /* pointer wind — a dust-bound breeze that answers the real mouse */
      if (pStr > 0.01) {
        const wx = x[id] - px, wy = y[id] - py;
        const wd2 = wx * wx + wy * wy;
        if (wd2 < 52000) {
          const g = Math.exp(-wd2 / 14000) * pStr;
          vx[id] += pvx * g * WIND_GAIN * 60 * dt * 60;
          vy[id] += pvy * g * WIND_GAIN * 60 * dt * 60;
        }
      }

      /* ambient wind (loader fog) */
      if (wind) {
        vx[id] += wind.x * dt * (1 + (id & 3) * 0.25);
        vy[id] += wind.y * dt;
      }

      vx[id] *= dampF; vy[id] *= dampF;
      x[id] += vx[id] * dt;
      y[id] += vy[id] * dt;

      /* hard bound: glyphs may flinch from home, never fly away from it */
      const ddx2 = x[id] - hx[id], ddy2 = y[id] - hy[id];
      const d2b = ddx2 * ddx2 + ddy2 * ddy2;
      const maxD = maxDArr[id];
      if (d2b > maxD * maxD) {
        const db = Math.sqrt(d2b);
        x[id] = hx[id] + (ddx2 / db) * maxD;
        y[id] = hy[id] + (ddy2 / db) * maxD;
        vx[id] *= 0.5; vy[id] *= 0.5;
      }

      glow[id] *= Math.exp(-2.6 * dt);
    }

    /* dust */
    const dc = this.dustCap;
    for (let i = 0; i < dc; i++) {
      if (this.dlife[i] <= 0) continue;
      this.dlife[i] -= dt * 1000;
      const sd = this.dseed[i];
      /* slow curl wander — fog, not particles */
      const n = noise1(sd + t * 0.00016);
      const n2 = noise1(sd * 1.7 + 40 + t * 0.00021);
      this.dvx[i] += n * 26 * dt;
      this.dvy[i] += n2 * 16 * dt - 4 * dt;
      if (wind) { this.dvx[i] += wind.x * dt * 1.4; this.dvy[i] += wind.y * dt * 1.4; }
      if (pStr > 0.01) {
        const wx = this.dx[i] - px, wy = this.dy[i] - py;
        const wd2 = wx * wx + wy * wy;
        if (wd2 < 46000) {
          const g = Math.exp(-wd2 / 12000) * pStr;
          this.dvx[i] += pvx * g * WIND_GAIN * 60 * dt * 62;
          this.dvy[i] += pvy * g * WIND_GAIN * 60 * dt * 62;
        }
      }
      /* orb shoves dust too */
      const ddx = this.dx[i] - orbX, ddy = this.dy[i] - orbY;
      const d2 = ddx * ddx + ddy * ddy;
      if (d2 < orbR2) {
        const d = Math.sqrt(d2) + 0.001;
        const ff = (1 - d / orbR);
        const nx = ddx / d, ny = ddy / d;
        this.dvx[i] += (nx * 1500 - ny * 1200) * ff * ff * dt;
        this.dvy[i] += (ny * 1500 + nx * 1200) * ff * ff * dt;
      }
      const df = Math.exp(-3.1 * dt);
      this.dvx[i] *= df; this.dvy[i] *= df;
      this.dx[i] += this.dvx[i] * dt;
      this.dy[i] += this.dvy[i] * dt;
    }
  }

  /* ── draw ───────────────────────────────────────────────────────── */
  draw(ctx, W, H) {
    /* ambient dust first (behind structure) */
    for (let i = 0; i < this.dustCap; i++) {
      const life = this.dlife[i];
      if (life <= 0) continue;
      const p = life / this.dmax[i];
      const a = p > 0.82 ? (1 - p) / 0.18 : p < 0.3 ? p / 0.3 : 1;
      const px = this.dx[i], py = this.dy[i];
      if (px < -30 || px > W + 30 || py < -30 || py > H + 30) continue;
      const { atlas, size } = atlasFor(this.dsize[i]);
      drawGlyphWith(ctx, atlas, this.dch[i], this.dcol[i], px, py, a * 0.85);
    }

    /* structured shapes — draw at live physics positions */
    for (const shape of this.shapes) {
      if (!shape.visible || shape.alpha <= 0.004) continue;
      const { atlas } = atlasFor(shape.size, [...shape.chars]);
      const now = this.time;
      const ids = shape.ids, cells = shape.cells;
      const n = Math.min(ids.length, cells.length);
      for (let k = 0; k < n; k++) {
        const id = ids[k];
        if (this.owner[id] !== shape.id) continue;
        const cell = cells[k];
        let a = cell.a * shape.alpha;
        if (this.born[id] !== undefined) {
          const el = now - this.born[id] - this.delay[id];
          if (el < 0) continue;
          if (el < 340) a *= el / 340;
        }
        if (a <= 0.004) continue;
        const g = this.glow[id];
        if (g > 0.01) a = Math.min(1, a + g * 0.75);
        drawGlyphWith(ctx, atlas, this.ch[id], this.col[id], this.x[id], this.y[id], a);
      }
    }
    ctx.globalAlpha = 1;
  }

  /** true while any glyph carries intro/dying animation */
  get busy() {
    for (const s of this.shapes) if (s._dying !== undefined) return true;
    return false;
  }

  clearAll() {
    for (const shape of [...this.shapes]) this.removeShape(shape);
    this.dlife.fill(0);
  }
}

/** helper: cells → shape-space cells with a colour */
export function mkCells(raw, color) {
  return raw.map((c) => ({ x: c.x, y: c.y, ch: c.ch, color: c.color ?? color, a: c.a ?? 1 }));
}

export { clamp, lerp };
