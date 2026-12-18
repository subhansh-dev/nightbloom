/* ═══════════════════════════════════════════════════════════════════
   flowers.js — four hand-tuned species, each with its own silhouette,
   accent colour, bloom, sway and wilt cycle. Generators emit multi-
   line ASCII (grid → strings → cells); animation ticks write the
   cells directly so stems grow char-by-char, wheels rotate, and
   moonflower petals detach into dust.
   ═══════════════════════════════════════════════════════════════════ */
import { C, RAMPS } from './glyphs.js';
import { rngFrom, clamp, lerp, expoOut } from './util.js';

/* ── tiny char grid with mirroring ─────────────────────────────────── */
class Grid {
  constructor(w, h) {
    this.w = w; this.h = h;
    this.rows = Array.from({ length: h }, () => new Array(w).fill(' '));
  }
  put(x, y, ch) {
    x = Math.round(x); y = Math.round(y);
    if (y >= 0 && y < this.h && x >= 0 && x < this.w && ch !== ' ') this.rows[y][x] = ch;
  }
  /** reflect everything left of centre onto the right (symmetry for free) */
  mirror() {
    const mid = (this.w - 1) / 2;
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < Math.ceil(mid); x++) {
        const ch = this.rows[y][x];
        if (ch !== ' ') this.rows[y][Math.round(this.w - 1 - x)] = ch;
      }
    }
    return this;
  }
  arc(cx, cy, rx, ry, ramp, { a0 = 0, a1 = Math.PI, dense = 1, thick = 1, rnd = Math.random } = {}) {
    const steps = Math.max(24, Math.round((rx + ry) * 6));
    for (let s = 0; s <= steps; s++) {
      const a = a0 + (a1 - a0) * (s / steps);
      const px = cx + Math.cos(a) * rx;
      const py = cy + Math.sin(a) * ry;
      const t = (1 - Math.abs(a - (a0 + a1) / 2) / ((a1 - a0) / 2)) * dense + (rnd() - 0.5) * 0.14;
      const ch = ramp[clamp(Math.floor(t * ramp.length), 0, ramp.length - 1)];
      if (ch !== ' ') this.put(px, py, ch);
      for (let k = 1; k < thick; k++) {
        const ch2 = ramp[clamp(Math.floor((t - k * 0.18) * ramp.length), 0, ramp.length - 1)];
        if (ch2 !== ' ') this.put(px, py - k, ch2);
      }
    }
  }
  toStrings() { return this.rows.map((r) => r.join('')); }
}

const PETAL_RAMP = '.:-=+*#%';

/* ══ 1 · LOTUS — wide, layered, symmetrical ═══════════════════════ */
function genLotus(rnd) {
  const w = 43, h = 19;
  const g = new Grid(w, h);
  const cx = 21;
  /* three nested petal bowls, banded light-at-tips → dense-at-base */
  g.arc(cx, 11.5, 20, 4.6, PETAL_RAMP, { dense: 1.05, thick: 2, rnd });
  g.arc(cx,  9.6, 14, 5.0, PETAL_RAMP, { dense: 1.1,  thick: 2, rnd });
  g.arc(cx,  7.8,  8, 5.4, PETAL_RAMP, { dense: 1.15, thick: 2, rnd });
  /* upright centre petals + stamen */
  for (let y = 3; y <= 8; y++) g.put(cx, y, y < 5 ? '*' : '|');
  g.put(cx - 1, 6, '/'); g.put(cx + 1, 6, '\\');
  g.put(cx - 2, 7, '('); g.put(cx + 2, 7, ')');
  g.put(cx - 3, 8, '.'); g.put(cx + 3, 8, '.');
  g.put(cx, 2, '✦'); g.put(cx - 2, 3, ':'); g.put(cx + 2, 3, ':');
  /* a single leaf floating on the water */
  g.put(7, 16, '_'); g.put(8, 15, '/'); g.put(9, 15, '`');
  g.put(35, 16, '_'); g.put(34, 15, '\\'); g.put(33, 15, "'");
  /* water line — vertical drip ramp */
  const wr = RAMPS.water;
  for (let x = 0; x < w; x++) {
    const v = rnd();
    g.put(x, 17, v > 0.72 ? '~' : v > 0.45 ? wr[(x * 7 + 3) % wr.length] : ' ');
    if (rnd() > 0.66) g.put(x, 18, ':');
  }
  return g.toStrings();
}

/* ══ 2 · FOXGLOVE — tall vertical bells ═══════════════════════════ */
function genFoxglove(rnd) {
  const w = 23, h = 27;
  const g = new Grid(w, h);
  const stalk = (y) => 11 + Math.round(Math.sin(y * 0.22 + 1.2) * 1.15);
  /* stalk, one character at a time */
  for (let y = 26; y >= 3; y--) {
    const x = stalk(y);
    const ch = y % 5 === 0 ? '(' : y % 3 === 0 ? '|' : '|';
    g.put(x, y, ch);
    if (y % 7 === 2) g.put(x + (y % 2 ? 1 : -1), y, "'");
  }
  /* bells alternating up the spike */
  const ys = [23, 20.5, 18, 15.5, 13, 10.5, 8];
  ys.forEach((by, i) => {
    const side = i % 2 ? 1 : -1;
    const bx = stalk(Math.round(by)) + side * 3;
    const scale = 1 - i * 0.07;
    /* connect */
    for (let k = 1; k <= 2; k++) {
      g.put(stalk(Math.round(by)) + side * k, Math.round(by) - (k === 2 ? 1 : 0), k === 1 ? '-' : '`');
    }
    /* bell mouth opens away from the stalk */
    const s = scale;
    g.put(bx, by - 1, '.');
    g.put(bx - s, by, '('); g.put(bx, by, side > 0 ? 'o' : 'c'); g.put(bx + s, by, ')');
    g.put(bx, by + 1, "'");
    g.put(bx - s * 0.6, by + 1, ':'); g.put(bx + s * 0.6, by + 1, ':');
    if (i < 4) { g.put(bx, by - 2, '*'); }
  });
  /* crown buds */
  g.put(stalk(3), 2, '*'); g.put(stalk(3) - 1, 3, '+'); g.put(stalk(3) + 1, 3, '+');
  g.put(stalk(4), 1, '˚');
  /* basal leaves */
  for (let k = 0; k < 5; k++) {
    g.put(10 - k, 25 - Math.round(k * 0.8), k < 3 ? '\\' : '/');
    g.put(12 + k, 25 - Math.round(k * 0.8), k < 3 ? '/' : '\\');
  }
  g.put(4, 25, '.'); g.put(18, 25, '.');
  return g.toStrings();
}

/* ══ 3 · SUNFLOWER-WHEEL — radial petals, slowly rotating ═════════ */
function genSunflower(rnd) {
  const w = 35, h = 37;
  const g = new Grid(w, h);
  const cx = 17, cy = 13, R = 6.4;
  /* seed head — spiral phyllotaxis ramp */
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = x - cx, dy = y - cy;
      const d = Math.hypot(dx, dy);
      if (d > R) continue;
      const a = (Math.atan2(dy, dx) + Math.PI) / (Math.PI * 2);
      const t = clamp(0.55 + Math.sin((a * 14 + d * 1.05) * Math.PI) * 0.34 + (1 - d / R) * 0.25 + (rnd() - 0.5) * 0.14, 0, 1);
      const ch = RAMPS.folder[clamp(Math.floor(t * RAMPS.folder.length), 1, RAMPS.folder.length - 1)];
      g.put(x, y, ch === ' ' ? '.' : ch);
    }
  }
  /* 14 petals */
  const PET = 14;
  for (let k = 0; k < PET; k++) {
    const a = (k / PET) * Math.PI * 2 - Math.PI / 2;
    const ux = Math.cos(a), uy = Math.sin(a);
    const px = -uy, py = ux;
    for (let r = R + 0.4; r <= 14.2; r += 0.5) {
      const u = (r - R) / (14.2 - R);
      const taper = Math.sin(Math.min(1, u * 1.25) * Math.PI) * 0.9 + 0.25;
      const t = clamp(1.05 - u, 0, 1);
      const ch = PETAL_RAMP[clamp(Math.floor(t * PETAL_RAMP.length), 0, PETAL_RAMP.length - 1)];
      g.put(cx + ux * r, cy + uy * r, ch);
      if (u < 0.62) {
        const off = 0.55 * taper;
        g.put(cx + ux * r + px * off, cy + uy * r + py * off, PETAL_RAMP[clamp(Math.floor((t - 0.22) * PETAL_RAMP.length), 0, PETAL_RAMP.length - 1)]);
        g.put(cx + ux * r - px * off, cy + uy * r - py * off, PETAL_RAMP[clamp(Math.floor((t - 0.22) * PETAL_RAMP.length), 0, PETAL_RAMP.length - 1)]);
      }
    }
    /* tip fleck */
    g.put(cx + ux * 14.8, cy + uy * 14.8, '.');
  }
  /* stem + two leaves, clear of the petal tips */
  for (let y = cy + 16; y < h; y++) g.put(cx, y, y % 6 === 0 ? '(' : '|');
  for (let k = 1; k <= 5; k++) {
    g.put(cx - k, cy + 18 + Math.round(Math.sin((k / 5) * Math.PI) * 1.7), k % 2 ? '\\' : '/');
    g.put(cx + k, cy + 18 + Math.round(Math.sin((k / 5) * Math.PI) * 1.7), k % 2 ? '/' : '\\');
  }
  g.put(cx - 6, cy + 19, '.'); g.put(cx + 6, cy + 19, '.');
  const lines = g.toStrings();
  lines.center = [cx, cy];   // wheel centre for the spin tick
  return lines;
}

/* ══ 4 · MOONFLOWER — petals detach and drift away as dust ════════ */
function genMoonflower(rnd) {
  const w = 34, h = 22;
  const g = new Grid(w, h);
  /* a branch sweeping up to the right */
  const branchPts = [];
  for (let s = 0; s <= 1; s += 0.02) {
    const x = 2 + 30 * s;
    const y = 20 - 15 * Math.pow(s, 1.35) + Math.sin(s * 5.2) * 1.4;
    branchPts.push([x, y]);
  }
  branchPts.forEach(([x, y], i) => {
    const next = branchPts[Math.min(i + 1, branchPts.length - 1)];
    const dy = next[1] - y, dx = next[0] - x;
    const steep = Math.abs(dy) > Math.abs(dx) * 1.4;
    const ch = steep ? '|' : Math.abs(dx) < 0.35 ? '|' : dy > 0 ? '/' : '\\';
    g.put(x, y, ch);
    if (i % 9 === 4) g.put(x, y + 1, "'"); // budding spur
  });
  /* five-petal blossoms along the branch */
  const blooms = [[0.22, 0], [0.42, -1], [0.6, 1], [0.78, -1], [0.93, 0]];
  const centers = [];
  for (const [s, lift] of blooms) {
    const x = 2 + 30 * s, y = 20 - 15 * Math.pow(s, 1.35) + Math.sin(s * 5.2) * 1.4 - 2 - lift;
    centers.push([x, y]);
    g.put(x, y, '@');
    g.put(x, y - 1, '*'); g.put(x - 1, y, '*'); g.put(x + 1, y, '*'); g.put(x, y + 1, '*');
    g.put(x - 1, y - 1, '.'); g.put(x + 1, y - 1, '.');
    g.put(x - 1, y + 1, '.'); g.put(x + 1, y + 1, '.');
    if (rnd() > 0.4) { g.put(x + 2, y - 1, '˚'); }
  }
  /* hanging root-tendrils below the branch */
  for (let k = 0; k < 5; k++) {
    const x = 4 + k * 6;
    g.put(x, 20, '|'); if (rnd() > 0.4) g.put(x, 21, "'");
  }
  const lines = g.toStrings();
  lines.centers = centers; // carry bloom anchors for the detach cycle
  return lines;
}

/* ══ 5 · FLAX — five delicate petals, filled, sky-blue ═════════════ */
function genFlax(rnd) {
  const w = 39, h = 23, cx = 19, cy = 8;
  const g = new Grid(w, h);
  for (let k = 0; k < 5; k++) {
    const ang = -Math.PI / 2 + (k * 2 * Math.PI) / 5;
    const len = 7.4 + rnd() * 1.4;
    const wid = 3.1 + rnd() * 0.5;
    const nx = -Math.sin(ang), ny = Math.cos(ang);
    for (let s = 0; s <= 44; s++) {
      const t = s / 44;
      const rr = t * len;
      const half = Math.sin(Math.PI * Math.min(1, t * 1.08)) * wid;
      const bx = cx + Math.cos(ang) * rr;
      const by = cy + Math.sin(ang) * rr * 0.94;
      for (let u = -half; u <= half; u += 0.55) {
        const dens = 1 - Math.abs(u) / (half + 0.001);
        const li = clamp(Math.floor(dens * (PETAL_RAMP.length - 1) + (t > 0.86 ? -1.4 : 0)), 0, PETAL_RAMP.length - 1);
        const ch = PETAL_RAMP[li];
        if (ch !== ' ') g.put(bx + nx * u, by + ny * u, ch);
      }
    }
  }
  /* pale eye + warm stamens */
  g.put(cx, cy, '✦');
  g.put(cx - 1, cy, '˚'); g.put(cx + 1, cy, '˚');
  g.put(cx, cy - 1, '˚'); g.put(cx, cy + 1, '˚');
  /* slender stem + grass-thin leaves */
  for (let y = cy + 8; y < h - 1; y++) g.put(cx + (y > 17 ? 1 : 0), y, y % 3 ? '|' : "'");
  g.put(cx - 1, 17, '/'); g.put(cx - 2, 16, '/'); g.put(cx - 3, 16, '/');
  g.put(cx + 2, 19, '\\'); g.put(cx + 3, 18, '\\');
  return g.toStrings();
}

/* ══ 6 · FLAX LACE — same silhouette, wireframe/lace style ════════ */
function genFlaxLace(rnd) {
  const w = 39, h = 23, cx = 19, cy = 8;
  const g = new Grid(w, h);
  for (let k = 0; k < 5; k++) {
    const ang = -Math.PI / 2 + (k * 2 * Math.PI) / 5;
    const len = 7.6 + rnd() * 1.2;
    const wid = 3.2;
    const nx = -Math.sin(ang), ny = Math.cos(ang);
    for (let s = 0; s <= 44; s++) {
      const t = s / 44;
      const rr = t * len;
      const half = Math.sin(Math.PI * Math.min(1, t * 1.08)) * wid;
      const bx = cx + Math.cos(ang) * rr;
      const by = cy + Math.sin(ang) * rr * 0.94;
      /* outline only — a drawn line, not a filled petal */
      g.put(bx - nx * half, by - ny * half, t > 0.92 ? '.' : (s % 3 ? '.' : ':'));
      g.put(bx + nx * half, by + ny * half, t > 0.92 ? '.' : (s % 3 ? '.' : ':'));
      /* lace mesh: sparse dots along the spine */
      if (s % 4 === 0 && half > 1.5) g.put(bx, by, s % 8 ? '·' : '˚');
    }
  }
  g.put(cx, cy, '✦');
  for (let a = 0; a < 8; a++) {
    const th = (a / 8) * Math.PI * 2;
    g.put(cx + Math.cos(th) * 2.2, cy + Math.sin(th) * 2, '.');
  }
  /* stem, dashed like everything in lace */
  for (let y = cy + 8; y < h - 1; y++) if (y % 2 === 0) g.put(cx + (y > 17 ? 1 : 0), y, '|');
  g.put(cx - 1, 17, '/'); g.put(cx - 2, 16, '/');
  g.put(cx + 2, 19, '\\'); g.put(cx + 3, 18, '\\');
  return g.toStrings();
}

/* ── species table ─────────────────────────────────────────────────── */
export const SPECIES_META = {
  lotus:      { gen: genLotus,      color: C.LOTUS, swayAmp: 0.5,  swaySpeed: 0.7,  size: 15, glow: '#FF8FA3' },
  foxglove:   { gen: genFoxglove,   color: C.FOX,   swayAmp: 1.4,  swaySpeed: 0.95, size: 15, glow: '#B47CFF' },
  sunflower:  { gen: genSunflower,  color: C.SUN,   swayAmp: 0.7,  swaySpeed: 0.55, size: 14, glow: '#FFB347', spin: true },
  moonflower: { gen: genMoonflower, color: C.MOON,  swayAmp: 1.1,  swaySpeed: 0.8,  size: 15, glow: '#8FE8DF', detach: true },
  flax:       { gen: genFlax,      color: C.SKY,   colorMap: { '✦': C.SUN, '˚': C.SUN }, swayAmp: 0.6, swaySpeed: 0.85, size: 13, glow: '#99CCFF' },
  flaxlace:   { gen: genFlaxLace,  color: C.SKY2,  colorMap: { '✦': C.SUN, '˚': C.SUN }, swayAmp: 0.9, swaySpeed: 1.0,  size: 13, glow: '#6699FF' },
};

/** build a species' cells, anchored base-centre at (0,0), growing upward */
export function buildFlower(name, seed = 1) {
  const meta = SPECIES_META[name];
  const rnd = rngFrom(seed);
  const lines = meta.gen(rnd);
  const h = lines.length;
  const w = Math.max(...lines.map((l) => l.length));
  const cells = [];
  for (let y = 0; y < h; y++) {
    const row = lines[y];
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === ' ') continue;
      cells.push({
        x: x - w / 2,          // centred
        y: y - (h - 1),        // base at 0, negative upward
        ch, color: (meta.colorMap && meta.colorMap[ch]) ?? meta.color, a: 1,
        _row: y,
      });
    }
  }
  /* growth order: bottom → top (stems grow one char at a time, blooms last) */
  const order = [...cells].sort((a, b) => (b.y - a.y) || (Math.abs(a.x) - Math.abs(b.x)));
  order.forEach((c, i) => { c._gi = i; });

  /* per-cell animation seeds */
  for (const c of cells) {
    c._ph = rnd() * Math.PI * 2;
    if (meta.detach && c.ch === '*') c._petal = true;
    if (meta.detach && c.ch === '@') c._petal = false;
    if (meta.detach && (c.ch === '.' || c.ch === '˚') && rnd() > 0.35) c._petal = true;
  }
  return { cells, w, h, meta, name, centers: lines.centers || null, center: lines.center || null };
}

/**
 * Attach a flower to the field with its full life tick:
 * growth → sway → wilt (set by scroll) → sunflower spin / petal drift.
 */
export function plantFlower(field, name, { x, y, size, color, seed = 1, scale = 1 } = {}) {
  const built = buildFlower(name, seed);
  const meta = built.meta;
  const shape = field.addShape(built.cells, {
    x, y,
    size: size ?? meta.size,
    color: color ?? meta.color,
    scale,
    alpha: 1,
    stagger: 0,
    stiff: 1.7,
    maxDisp: 54,
  });
  shape.flower = built;
  shape.growth = 0;         // 0..1 chars revealed
  shape.wilt = 0;           // 0..1 droop
  shape.swayAmp = meta.swayAmp;
  shape.swaySpeed = meta.swaySpeed;
  shape.phase = Math.random() * 6.28;
  shape.detach = !!meta.detach;
  shape.spin = !!meta.spin;
  shape.baseSize = size ?? meta.size;
  shape._builtH = built.h;

  shape.tick = (t, dt, sh) => {
    const cells = sh.cells;
    const n = cells.length;
    const cw = sh.cw, chh = sh.chh;
    const gN = sh.growth * (n + 4);
    const totalH = (sh._builtH - 1) * chh || 1;
    const wilt = sh.wilt;
    const spinAng = sh.spin ? t * 0.16 : 0;
    /* wheel centre in grid units (sunflower only) */
    const fl = sh.flower;
    const fc = fl && fl.center;
    const gcx = fc ? fc[0] - fl.w / 2 : 0;
    const gcy = fc ? fc[1] - (fl.h - 1) : 0;

    for (let k = 0; k < n; k++) {
      const c = cells[k];
      /* growth reveal — stems grow one character at a time, blooms last */
      const vis = clamp((gN - c._gi) / 2.2, 0, 1);
      let a = vis;
      if (a <= 0.001) { c.a = 0; continue; }

      let lx = c.ox, ly = c.oy;

      /* sway grows toward the tip; wilt adds droop and a heavy lag */
      const hn = clamp(-c.oy / totalH, 0, 1);
      const bend = Math.sin(t * sh.swaySpeed + sh.phase + hn * 1.9) * sh.swayAmp * hn * (1 + wilt * 1.6);
      lx += bend * cw * 0.9;
      ly += (Math.abs(bend) * 0.22 - wilt * hn * 2.2) * chh;

      /* sunflower wheel — rotate the head in grid space, stems stay rooted */
      if (sh.spin && fc && c.x !== undefined) {
        const dxg = c.x - gcx, dyg = c.y - gcy;
        const d = Math.hypot(dxg, dyg);
        if (d < 15.6) {
          const th = Math.atan2(dyg, dxg) + spinAng;
          lx = (gcx + Math.cos(th) * d) * cw;
          ly = (gcy + Math.sin(th) * d) * chh;
        }
      }

      /* moonflower — petals detach, drift, dissolve, then the branch re-blooms */
      if (sh.detach && c._petal) {
        const cyc = 7.5;
        const ph = ((t * 0.75 + c._ph * 1.19) % cyc) / cyc; // 0..1
        if (ph > 0.62) {
          const u = (ph - 0.62) / 0.38;
          const drift = expoOut(u);
          const dirX = Math.cos(c._ph * 3.1) * 46 + 22;
          const dirY = -26 + Math.sin(c._ph * 2.3) * 30;
          lx += dirX * drift * (1 + Math.sin(t + c._ph) * 0.12);
          ly += dirY * drift + u * u * 34;
          a *= 1 - u * u;
        }
      }

      c.lx = lx; c.ly = ly;
      c.a = a * (1 - wilt * 0.45);
    }
    sh.rot = wilt > 0 ? wilt * 0.14 * (sh.phase > 3 ? 1 : -1) : 0;
  };
  return shape;
}

/** silhouette used by the loader: fewer cells, rises through the dust */
export function loaderFlowerNames() {
  return ['lotus', 'foxglove', 'sunflower', 'moonflower', 'flax', 'flaxlace'];
}
