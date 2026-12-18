/* ═══════════════════════════════════════════════════════════════════
   seed.js — SEED → FLOWER (upgraded from the starting seed).
   Type any word → FNV-1a hash → mulberry32 → an L-system whose
   expansion, angle, petal family and accent colour all fall out of
   the letters. The flower is planted in the garden for the session
   and travels through the URL hash (#seed=word).
   ═══════════════════════════════════════════════════════════════════ */
import { C } from './glyphs.js';
import { hashString, rngFrom, clamp } from './util.js';

const FAMILIES = ['lotus', 'foxglove', 'sunflower', 'moonflower'];
const ACCENTS = [C.LOTUS, C.FOX, C.SUN, C.MOON];

/* ── L-system → turtle → grid ──────────────────────────────────────── */
function growLSystem(word) {
  const seed = hashString(word.toLowerCase().trim());
  const rnd = rngFrom(seed);

  const family = FAMILIES[seed % 4];
  const color = ACCENTS[(seed >>> 3) % 4];
  const angle = (16 + ((seed >>> 5) % 17)) * (Math.PI / 180); // 16°–32°
  const iterations = 3 + ((seed >>> 9) % 3);                  // 3–5
  const lean = ((seed >>> 12) % 2 ? 1 : -1) * (0.06 + rnd() * 0.2);
  const droop = ((seed >>> 14) % 5) * 0.05;

  /* rules vary per seed so different words grow different architectures */
  const variant = (seed >>> 16) % 3;
  const RULES = {
    0: { A: 'F[+A][-A][&A]A', F: 'FF' },
    1: { A: 'F[-A][+A][F[A]]', F: 'F[+F]F[-F]F' },
    2: { A: 'F[+A]F[-A]A', F: 'F&[+F]F' },
  }[variant];

  let src = 'A';
  for (let i = 0; i < iterations; i++) {
    let out = '';
    for (const ch of src) out += RULES[ch] || ch;
    src = out;
    if (src.length > 5200) break; // hard cap: keeps planting instant
  }

  /* turtle */
  const pts = [];               // segments: {x0,y0,x1,y1,depth,tip}
  const tips = [];
  let x = 0, y = 0, dir = -Math.PI / 2, depth = 0;
  const stack = [];
  const step = 6;
  for (const ch of src) {
    switch (ch) {
      case 'F': case 'A': case 'B': {
        const nx = x + Math.cos(dir + Math.sin(y * 0.01) * lean) * step;
        const ny = y + Math.sin(dir + droop * Math.sin(x * 0.02)) * step;
        pts.push({ x0: x, y0: y, x1: nx, y1: ny, depth });
        x = nx; y = ny;
        break;
      }
      case '+': dir += angle * (0.75 + rnd() * 0.5); break;
      case '-': dir -= angle * (0.75 + rnd() * 0.5); break;
      case '&': dir += angle * 0.5; break;
      case '^': dir -= angle * 0.5; break;
      case '[': stack.push({ x, y, dir, depth }); depth++; break;
      case ']': {
        const s = stack.pop();
        if (s) { tips.push({ x, y, depth }); x = s.x; y = s.y; dir = s.dir; depth = s.depth; }
        break;
      }
      default: break;
    }
  }
  tips.push({ x, y, depth });

  /* rasterise segments into cells with material-aware chars */
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  const mark = (px, py) => {
    minX = Math.min(minX, px); maxX = Math.max(maxX, px);
    minY = Math.min(minY, py); maxY = Math.max(maxY, py);
  };
  const cellOf = (px, py) => [Math.round(px / 3.1), Math.round(py / 4.6)]; // terminal aspect
  const grid = new Map();
  const setCell = (cx, cy, ch, a = 1) => {
    const key = cx + ',' + cy;
    const cur = grid.get(key);
    if (!cur || a > cur.a) grid.set(key, { cx, cy, ch, a });
    mark(cx, cy);
  };
  const dirChar = (dx, dy) => {
    const adx = Math.abs(dx), ady = Math.abs(dy);
    if (ady > adx * 1.6) return dy < 0 ? '|' : '|';
    if (adx > ady * 1.6) return '-';
    return dx * -dy > 0 ? '/' : '\\';
  };

  for (const seg of pts) {
    const dx = seg.x1 - seg.x0, dy = seg.y1 - seg.y0;
    const len = Math.hypot(dx, dy);
    const n = Math.max(1, Math.round(len / 3));
    const ch = dirChar(dx, dy);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const [cx, cy] = cellOf(seg.x0 + dx * t, seg.y0 + dy * t);
      setCell(cx, cy, ch, clamp(0.55 + seg.depth * 0.1, 0.5, 1));
    }
    mark(...cellOf(seg.x0, seg.y0));
    mark(...cellOf(seg.x1, seg.y1));
  }

  /* blossom family at the tips — this is where the word "flowers" */
  const tipChars = {
    lotus:      [['.', 0, -1], ['.', 1, 0], ['.', -1, 0], ['.', 0, 1], ['*', 0, 0]],
    foxglove:   [['o', 0, 0], ['(', -1, 0], [')', 1, 0], ['\'', 0, 1]],
    sunflower:  [['*', -1, -1], ['*', 1, -1], ['*', -1, 1], ['*', 1, 1], ['#', 0, 0], ['*', 0, -2], ['*', 0, 2]],
    moonflower: [['*', 0, -1], ['*', -1, 0], ['*', 1, 0], ['*', 0, 1], ['@', 0, 0]],
  }[family];
  const shownTips = tips.filter((_, i) => i % (1 + (tips.length > 14 ? 1 : 0)) === 0);
  for (const tip of shownTips.slice(0, 22)) {
    const [cx, cy] = cellOf(tip.x, tip.y);
    for (const [ch, ox, oy] of tipChars) setCell(cx + ox, cy + oy, ch, 1);
  }

  /* to cells, base-anchored & centred (matches plantFlower convention) */
  const w = maxX - minX + 1, h = maxY - minY + 1;
  const cells = [];
  for (const g of grid.values()) {
    cells.push({
      x: g.cx - (minX + maxX) / 2,
      y: g.cy - maxY,               // base at 0, grows upward
      ch: g.ch, color, a: g.a,
    });
  }
  const order = [...cells].sort((a, b) => (b.y - a.y) || (Math.abs(a.x) - Math.abs(b.x)));
  order.forEach((c, i) => { c._gi = i; });
  const rnd2 = rngFrom(seed ^ 0x9e3779b9);
  for (const c of cells) c._ph = rnd2() * Math.PI * 2;

  return { cells, w, h, family, color, seed, word };
}

/* ── public API ────────────────────────────────────────────────────── */
export class Garden {
  constructor(field) {
    this.field = field;
    this.entries = [];      // { word, shape, family, colorHex }
  }

  plant(word, { x, y, scale = 1, animate = true } = {}) {
    const clean = String(word).trim().slice(0, 18);
    if (!clean) return null;
    const existing = this.entries.find((e) => e.word.toLowerCase() === clean.toLowerCase());
    if (existing) return existing;

    const grown = growLSystem(clean);
    const shaped = this.field.addShape(grown.cells, {
      x, y, size: 15, color: grown.color, scale, stagger: 2,
      stiff: 1.7, maxDisp: 54,
    });
    this._lifeTick(shaped, grown);

    const entry = {
      word: clean,
      shape: shaped,
      grown,
      colorHex: ['#FF8FA3', '#B47CFF', '#FFB347', '#8FE8DF'][grown.color - 1] || '#EDE6D6',
    };
    this.entries.push(entry);
    if (animate) this.field.introShape(shaped, { radius: 140, stagger: 5 });
    return entry;
  }

  /** seed-flowers share the species sway/growth life, plus gentle growth */
  _lifeTick(sh, grown) {
    sh.growth = 0;
    sh.wilt = 0;
    sh.phase = (grown.seed % 100) / 16;
    sh.swayAmp = 0.9;
    sh.swaySpeed = 0.7 + (grown.seed % 7) * 0.05;
    sh._builtH = grown.h;
    const cells = sh.cells;
    const n = cells.length;
    const totalH = (grown.h - 1) * sh.chh || 1;
    sh.tick = (t, dt, s) => {
      const gN = s.growth * (n + 4);
      for (let k = 0; k < n; k++) {
        const c = cells[k];
        const vis = clamp((gN - (c._gi ?? k)) / 2.2, 0, 1);
        if (vis <= 0.001) { c.a = 0; continue; }
        const hn = clamp(-c.oy / totalH, 0, 1);
        const bend = Math.sin(t * s.swaySpeed + s.phase + hn * 1.9) * s.swayAmp * hn;
        c.lx = c.ox + bend * s.cw * 0.9;
        c.ly = c.oy + Math.abs(bend) * 0.2 * s.chh;
        c.a = vis * (c.color ? 1 : 1);
      }
    };
    /* grow it in */
    const start = performance.now();
    const step = () => {
      const p = clamp((performance.now() - start) / 1400, 0, 1);
      sh.growth = 1 - Math.pow(1 - p, 3);
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  clear() {
    for (const e of this.entries) this.field.removeShape(e.shape);
    this.entries = [];
  }

  setVisible(v) {
    for (const e of this.entries) e.shape.visible = v;
  }

  /* URL hash persistence — session-scoped, shareable */
  saveToHash() {
    const words = this.entries.map((e) => e.word);
    const hash = words.length ? '#seed=' + words.map(encodeURIComponent).join(',') : '';
    const url = location.pathname + location.search + hash;
    history.replaceState(null, '', url || location.pathname);
    try {
      sessionStorage.setItem('nightbloom.garden', JSON.stringify(words));
    } catch { /* private mode — the garden lives for this page only */ }
    return location.href;
  }

  loadFromHash() {
    let words = [];
    const m = location.hash.match(/seed=([^&]+)/);
    if (m) words = m[1].split(',').map(decodeURIComponent).filter(Boolean);
    if (!words.length) {
      try { words = JSON.parse(sessionStorage.getItem('nightbloom.garden') || '[]'); } catch { words = []; }
    }
    return words.slice(0, 10);
  }
}
