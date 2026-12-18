/* ═══════════════════════════════════════════════════════════════════
   scenes.js — TWO SCROLL-SCRUBBED ASCII SCENES + THE HERO SKY.

   Research notes that shaped this file:
   · scrub, never jack — scroll position is the playhead; the reader
     keeps control and scrolling back rewinds the scene;
   · read progress once per frame, damp it (scrub weight), then
     QUANTIZE to a frame index — the scene advances frame-by-frame
     under your thumb, like a pre-rendered sequence;
   · growth reads best: stem → leaves → bud → petals, staggered;
   · silhouettes + saturated accents on pure black; let negative
     space carry the composition;
   · only draw what's on screen; prefers-reduced-motion holds the
     finished frame (everything already grown, no twinkle).

   SCENE 1 · RIVERSIDE (#riverside) — a willow, a swing, a river.
     Scroll feeds the pendulum: the swing takes its arc, the water
     rehearses rings, fireflies climb the bank.
   SCENE 2 · WILD ONES (#bloom) — a meadow coming into existence
     cell by cell: soil draws, stems climb, leaves pop, buds split,
     petals open — one quantized frame at a time.
   HERO SKY — constellations wire themselves to your cursor, a thin
     moon keeps watch, and the occasional shooting star crosses.
   ═══════════════════════════════════════════════════════════════════ */
import { atlasFor, drawGlyphWith, glowSprite } from './atlas.js';
import { C } from './glyphs.js';
import { clamp, lerp, smoothstep, expoOut, rngFrom } from './util.js';

const FRAMES = 72;                       // scrub steps per scene

/* the dust portrait that hangs where the swing used to be */
const riverArt = { img: new Image(), ready: false };
riverArt.img.onload = () => { riverArt.ready = true; };
riverArt.img.src = 'img/dust/anime.webp';
window.__riverArt = riverArt;   // quiet probe (matches the studio's smoke tests)
const ACCENT_HEX = ['#FF8FA3', '#B47CFF', '#FFB347', '#8FE8DF'];

export class SceneDirector {
  constructor({ reduced = false } = {}) {
    this.reduced = reduced;
    this.heroEl = document.getElementById('hero');
    this.riverEl = document.getElementById('riverside');
    this.bloomEl = document.getElementById('bloom');
    this.prog = { river: 0, bloom: 0 };
    this._rects = { hero: null, river: null, bloom: null };
    this._ptr = { x: -999, y: -999, on: false };
    this._sky = null;
    this._riverCache = null;
    this._bloomCache = null;
    this._shot = null;
    this._nextShot = 4;
  }

  /* ── per-frame: rects, damped scrub progress, sky timers ─────────── */
  update(dt, t, pointer) {
    const H = innerHeight;
    if (pointer) { this._ptr.x = pointer.x; this._ptr.y = pointer.y; this._ptr.on = true; }

    const measure = (el) => (el ? el.getBoundingClientRect() : null);
    this._rects.hero = measure(this.heroEl);
    this._rects.river = measure(this.riverEl);
    this._rects.bloom = measure(this.bloomEl);

    for (const key of ['river', 'bloom']) {
      const r = this._rects[key];
      if (!r) continue;
      /* target: 0 as the section arrives from below → 1 once it has
         scrolled through — growth completes while you read */
      const target = clamp((H * 0.92 - r.top) / (r.height * 0.82), 0, 1);
      if (this.reduced) this.prog[key] = 1;
      else this.prog[key] += (target - this.prog[key]) * (1 - Math.exp(-dt * 7));
    }

    /* shooting star cadence (time only — never under reduced motion) */
    if (!this.reduced) {
      this._nextShot -= dt;
      if (this._shot) {
        this._shot.t += dt;
        if (this._shot.t > 1.1) this._shot = null;
      } else if (this._nextShot <= 0) {
        const rnd = rngFrom(Math.floor(t * 10) + 7);
        this._shot = { t: 0, x: 0.35 + rnd() * 0.55, y: 0.04 + rnd() * 0.1, vx: -(0.55 + rnd() * 0.4), vy: 0.22 + rnd() * 0.15 };
        this._nextShot = 5.5 + rnd() * 7;
      }
    }
  }

  /* ── HERO SKY: moon, stars, cursor constellations, shooting star ─── */
  drawSky(ctx, t, W, H) {
    const r = this._rects.hero;
    if (!r || r.bottom < -80 || r.top > H + 80) return;
    const sky = this._sky || (this._sky = buildSky(W, H));

    const px = W < 760 ? 9 : 10;
    const { atlas } = atlasFor(px);
    const oldA = ctx.globalAlpha;
    const twink = (s) => (this.reduced ? 0.55 : 0.24 + 0.42 * (0.5 + 0.5 * Math.sin(t * s.rate + s.ph)));

    /* thin moon — a crescent of arcs, top right */
    const mx = Math.round(W * 0.845 / px), my = Math.round(H * 0.17 / px);
    for (let i = -3; i <= 3; i++) {
      const off = Math.round(Math.sqrt(Math.max(0, 9 - i * i)));
      drawGlyphWith(ctx, atlas, ')', C.BONE, (mx + off) * px, (my + i) * px, 0.5);
      if (i > -3 && i < 3 && off > 1) drawGlyphWith(ctx, atlas, '(', C.BONE, (mx - off * 0.45) * px, (my + i) * px, 0.28);
    }
    drawGlyphWith(ctx, atlas, '·', C.MOON, (mx - 1) * px, (my - 1) * px, 0.4);

    /* stars */
    const px2 = this._ptr;
    for (const s of sky.stars) {
      const sx = s.x * W, sy = s.y * H;
      if (sy < -20 || sy > H + 20) continue;
      drawGlyphWith(ctx, atlas, s.ch, s.tint, sx, sy, twink(s) * s.a);
    }

    /* constellations wire to the cursor */
    if (px2.on && !this.reduced) {
      for (const s of sky.stars) {
        const sx = s.x * W, sy = s.y * H;
        const d = Math.hypot(sx - px2.x, sy - px2.y);
        if (d > 170 || d < 14) continue;
        const a = (1 - d / 170) * 0.5;
        const steps = Math.max(2, Math.floor(d / 13));
        for (let k = 1; k < steps; k++) {
          const f = k / steps;
          drawGlyphWith(ctx, atlas, '·', C.BONE, lerp(sx, px2.x, f), lerp(sy, px2.y, f), a * (0.5 + 0.5 * Math.sin(f * Math.PI)));
        }
        drawGlyphWith(ctx, atlas, '+', C.BONE, sx, sy, Math.min(1, twink(s) + 0.35));
      }
    }

    /* shooting star */
    if (this._shot) {
      const s = this._shot;
      const f = s.t / 1.1;
      const hx = (s.x + s.vx * f) * W, hy = (s.y + s.vy * f) * H;
      const fade = Math.sin(f * Math.PI);
      for (let k = 0; k < 9; k++) {
        const df = k * 0.028;
        drawGlyphWith(ctx, atlas, k === 0 ? '*' : '·', k < 3 ? C.BONE : C.MOON,
          (s.x + s.vx * (f - df)) * W, (s.y + s.vy * (f - df)) * H, fade * (1 - k / 9) * 0.9);
      }
      void hx; void hy;
    }
    ctx.globalAlpha = oldA;
  }

  /* ── SECTION SCENES ──────────────────────────────────────────────── */
  drawScenes(ctx, W, H, t) {
    const px = W < 760 ? 8 : 10;
    const rr = this._rects.river, br = this._rects.bloom;
    if (rr && !(rr.bottom < -40 || rr.top > H + 40)) {
      const st = stageRect(rr, 'right', W, H, px);
      if (st) this._drawRiver(ctx, st, px, this._frame('river'), t, W);
    }
    if (br && !(br.bottom < -40 || br.top > H + 40)) {
      const st = stageRect(br, 'left', W, H, px);
      if (st) this._drawBloom(ctx, st, px, this._frame('bloom'), t, W);
    }
  }

  /** damped progress → quantized frame index → scrubbed playhead */
  _frame(key) {
    return Math.round(this.prog[key] * FRAMES) / FRAMES;
  }

  /* ══ SCENE 1 · RIVERSIDE ═════════════════════════════════════════ */
  _drawRiver(ctx, st, px, p, t, W) {
    const { x, y, w, h } = st;
    const cols = Math.max(24, Math.floor(w / px));
    const rows = Math.max(20, Math.floor(h / px));
    const key = cols + 'x' + rows;
    const cache = (this._riverCache && this._riverCache.key === key) ? this._riverCache
      : (this._riverCache = buildRiver(cols, rows, key));

    const { atlas } = atlasFor(px);
    const X = (c) => x + c * px;
    const Y = (r) => y + r * px;
    const appear = smoothstep(clamp(p / 0.07, 0, 1));       // scene condenses in
    if (appear <= 0.01) return;
    const oldA = ctx.globalAlpha;

    /* sky: stars + moon */
    for (const s of cache.stars) {
      const a = (this.reduced ? 0.5 : 0.3 + 0.4 * (0.5 + 0.5 * Math.sin(t * s.rate + s.ph))) * appear;
      drawGlyphWith(ctx, atlas, '·', C.BONE, X(s.c) + s.j, Y(s.r), a * 0.8);
    }

    /* willow canopy — foliage condenses into place, staggered */
    const canopy = smoothstep(clamp((p - 0.03) / 0.3, 0, 1));
    for (const f of cache.foliage) {
      const g = smoothstep(clamp((canopy - f.st * 0.55) / 0.45, 0, 1));
      if (g <= 0.02) continue;
      const spread = (1 - expoOut(g)) * 3.4;
      const dx = Math.sin(f.st * 91) * spread * px;
      const dy = Math.cos(f.st * 57) * spread * px;
      drawGlyphWith(ctx, atlas, f.ch, f.col, X(f.c) + dx + f.j, Y(f.r) + dy, (0.4 + f.st * 0.5) * g * appear);
    }

    /* trunk + branch */
    for (const s of cache.wood) {
      const g = smoothstep(clamp((p - s.st * 0.12) / 0.14, 0, 1));
      if (g <= 0.02) continue;
      drawGlyphWith(ctx, atlas, s.ch, C.ASH, X(s.c) + s.j, Y(s.r), (0.75 + s.st * 0.25) * g * appear);
    }

    /* ── the swing is gone — a dust portrait hangs in its place (Gather 聚) ── */
    const amp = 0.62 * smoothstep(clamp(p / 0.2, 0, 1)) * (1 - 0.72 * smoothstep(clamp((p - 0.84) / 0.16, 0, 1)));
    const theta = amp * Math.sin(p * Math.PI * 4);
    const piv = cache.pivot;
    if (riverArt.ready) {
      const iw = 24 * px;
      const ih = iw * (riverArt.img.naturalHeight / riverArt.img.naturalWidth || 1.7);
      const flick = this.reduced ? 1
        : (((Math.sin(t * 13.7) + Math.sin(t * 5.3)) > 1.85) ? 0.45 : 1) * (0.92 + 0.08 * Math.sin(t * 7.3));
      ctx.save();
      ctx.globalAlpha = appear * flick;
      ctx.translate(X(piv.c), Y(piv.r));
      ctx.rotate(theta * 0.14);
      ctx.drawImage(riverArt.img, -iw / 2, 0, iw, ih);
      ctx.restore();
      /* the orb's little cousin glows behind the portrait */
      if (appear > 0.5) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.15 * appear * flick;
        const gr = px * 4;
        ctx.drawImage(glowSprite(gr, '#99CCFF'), X(piv.c) - gr, Y(piv.r + Math.round((ih / px) * 0.45)) - gr);
        ctx.restore();
      }
    } else {
      /* placeholder frame while the portrait decodes */
      const bw = 20, bh = 26;
      for (let c = 0; c <= bw; c++) {
        drawGlyphWith(ctx, atlas, c % 4 ? '-' : '+', C.MOON, X(piv.c - bw / 2 + c), Y(piv.r), appear * 0.5);
        drawGlyphWith(ctx, atlas, c % 4 ? '-' : '+', C.MOON, X(piv.c - bw / 2 + c), Y(piv.r + bh), appear * 0.5);
      }
      for (let r = 0; r <= bh; r++) {
        drawGlyphWith(ctx, atlas, '|', C.MOON, X(piv.c - bw / 2), Y(piv.r + r), appear * 0.5);
        drawGlyphWith(ctx, atlas, '|', C.MOON, X(piv.c + bw / 2), Y(piv.r + r), appear * 0.5);
      }
    }

    /* river — waves march with the scrub */
    const ground = cache.ground;
    for (let r = ground + 1; r < rows; r++) {
      if ((r - ground) % 2 === 0) continue;                 // every other row
      for (let c = 0; c < cols; c++) {
        const v = Math.sin(c * 0.52 + p * 30 + r * 1.9) + Math.sin(c * 0.21 - p * 17 + r);
        let ch = null, a = 0;
        if (v > 1.15) { ch = '~'; a = 0.95; }
        else if (v > 0.35) { ch = '-'; a = 0.7; }
        else if (v > -0.1 && (c + r) % 3 === 0) { ch = '.'; a = 0.45; }
        if (!ch) continue;
        const col = ((c * 7 + r * 13) % 17 === 0 && v > 0.5) ? C.BONE : C.MOON;
        drawGlyphWith(ctx, atlas, ch, col, X(c), Y(r), a * appear * (0.7 + 0.3 * clamp((r - ground) / 6, 0, 1)));
      }
    }

    /* ripple rings — born at fixed scroll beats */
    for (const rg of cache.rings) {
      const q = (p - rg.start) / 0.26;
      if (q <= 0 || q >= 1) continue;
      const rad = 0.6 + q * 6.5;
      for (let k = 0; k < 12; k++) {
        const ang = (k / 12) * Math.PI * 2;
        drawGlyphWith(ctx, atlas, '.', C.MOON,
          X(rg.c + Math.cos(ang) * rad), Y(rg.r + Math.sin(ang) * rad * 0.45), (1 - q) * 0.75 * appear);
      }
    }

    /* reflection under the portrait */
    for (let k = 0; k < 6; k++) {
      const wob = Math.sin(p * 46 + k * 1.7) * 1.4;
      drawGlyphWith(ctx, atlas, k % 2 ? ':' : "'", C.BONE,
        X(piv.c + wob), Y(ground + 1 + k), (0.5 - k * 0.06) * appear);
    }

    /* bank: grass, tufts, small flowers */
    for (const g of cache.bank) {
      drawGlyphWith(ctx, atlas, g.ch, g.col, X(g.c) + g.j, Y(ground + g.d), (0.7 + g.st * 0.3) * appear);
    }
    for (const f of cache.bankFlowers) {
      const g = smoothstep(clamp((p - 0.1 - f.st * 0.4) / 0.2, 0, 1));
      if (g <= 0.02) continue;
      drawGlyphWith(ctx, atlas, '|', C.MOSS, X(f.c), Y(ground - 1), g * appear * 0.8);
      drawGlyphWith(ctx, atlas, '*', f.col, X(f.c), Y(ground - 2), g * appear);
      if (g > 0.6) drawGlyphWith(ctx, atlas, '+', f.col, X(f.c) - px, Y(ground - 2), (g - 0.6) * 1.6 * appear * 0.7);
      if (g > 0.6) drawGlyphWith(ctx, atlas, '+', f.col, X(f.c) + px, Y(ground - 2), (g - 0.6) * 1.6 * appear * 0.7);
    }

    /* fireflies climbing with the scroll */
    for (const fl of cache.flies) {
      const rise = (p * 1.5 + fl.ph) % 1;
      const fc = fl.c + Math.sin(p * 6 + fl.ph * 9) * 2.2;
      const fr = ground - 1 - rise * (ground - 3);
      const a = Math.sin(rise * Math.PI) * 0.95 * appear;
      if (a <= 0.03) continue;
      drawGlyphWith(ctx, atlas, fl.ch, C.SUN, X(fc), Y(fr), a);
      if (a > 0.55) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = (a - 0.55) * 0.8;
        const gr = px * 2;
        ctx.drawImage(glowSprite(gr, '#FFB347'), X(fc) - gr, Y(fr) - gr);
        ctx.restore();
      }
    }

    void W;
    ctx.globalAlpha = oldA;
  }

  /* ══ SCENE 2 · WILD ONES (the meadow) ════════════════════════════ */
  _drawBloom(ctx, st, px, p, t, W) {
    const { x, y, w, h } = st;
    const cols = Math.max(24, Math.floor(w / px));
    const rows = Math.max(18, Math.floor(h / px));
    const key = cols + 'x' + rows;
    const cache = (this._bloomCache && this._bloomCache.key === key) ? this._bloomCache
      : (this._bloomCache = buildBloom(cols, rows, key));

    const { atlas } = atlasFor(px);
    const X = (c) => x + c * px;
    const Y = (r) => y + r * px;
    const appear = smoothstep(clamp(p / 0.05, 0, 1));
    if (appear <= 0.01) return;
    const oldA = ctx.globalAlpha;
    const soil = cache.soil;

    /* soil draws itself left → right */
    const draw = p * 1.35;
    for (const s of cache.soilCells) {
      if (s.c / cols > draw) continue;
      const edge = clamp((draw - s.c / cols) * cols * 0.6, 0, 1);
      drawGlyphWith(ctx, atlas, s.ch, C.ASH, X(s.c), Y(soil + s.d), (0.72 + s.st * 0.28) * edge * appear);
    }

    /* the meadow, flower by flower */
    cache.flowers.forEach((f, i) => {
      const q = clamp((p - f.start) / f.len, 0, 1);
      if (q <= 0) return;
      const cond = expoOut(clamp(q / 0.14, 0, 1));          // condense into being
      const stemQ = smoothstep(clamp(q / 0.5, 0, 1));
      const leafQ = smoothstep(clamp((q - 0.34) / 0.2, 0, 1));
      const leafQ2 = smoothstep(clamp((q - 0.46) / 0.2, 0, 1));
      const budQ = smoothstep(clamp((q - 0.52) / 0.16, 0, 1));
      const petQ = smoothstep(clamp((q - 0.66) / 0.34, 0, 1));
      const jitter = (1 - cond) * px * 5;

      /* stem — climbs with a hand-drawn lean */
      const stemH = Math.floor(stemQ * f.h);
      let prevDx = 0;
      for (let k = 0; k <= stemH; k++) {
        const lean = Math.round(Math.sin(k * 0.34 + f.seed * 7) * (k / f.h) * 2.4);
        const ch = Math.abs(lean - prevDx) > 0 ? (lean > prevDx ? '/' : lean < prevDx ? '\\' : '|') : '|';
        prevDx = lean;
        const jx = Math.sin(f.seed * 40 + k * 3.1) * jitter;
        const jy = Math.cos(f.seed * 23 + k * 1.7) * jitter;
        drawGlyphWith(ctx, atlas, ch, C.MOSS, X(f.c + lean) + jx, Y(soil - k) + jy, appear);
        /* shade column — gives the stem width without breaking the grid */
        if (k > 1 && k < stemH && (k + Math.round(f.seed * 9)) % 3 !== 0) {
          drawGlyphWith(ctx, atlas, ':', C.MOSS, X(f.c + lean) + px * 0.8 + jx, Y(soil - k) + jy, 0.4 * appear);
        }
      }
      if (stemH <= 0) return;
      const topLean = Math.round(Math.sin(stemH * 0.34 + f.seed * 7) * (stemH / f.h) * 2.4);
      const tx = f.c + topLean, ty = soil - stemH;

      /* leaves */
      const leafAt = (k, side, g) => {
        if (g <= 0.03) return;
        const ch = g < 0.4 ? ',' : g < 0.75 ? 'c' : side ? '(' : ')';
        drawGlyphWith(ctx, atlas, ch, C.MOSS, X(f.c + Math.round(Math.sin(k * 0.34 + f.seed * 7) * (k / f.h) * 2.4)) + side * px * (0.7 + g * 1.1), Y(soil - k), (0.65 + g * 0.35) * appear);
      };
      if (stemH > f.h * 0.4) leafAt(Math.floor(f.h * 0.42), -1, leafQ);
      if (stemH > f.h * 0.68) leafAt(Math.floor(f.h * 0.7), 1, leafQ2);

      /* bud */
      if (budQ > 0.03) {
        const ch = budQ < 0.55 ? 'o' : 'O';
        drawGlyphWith(ctx, atlas, ch, f.col, X(tx), Y(ty - 1), (0.7 + budQ * 0.3) * appear);
        if (budQ > 0.6) {
          drawGlyphWith(ctx, atlas, 'o', f.col, X(tx) - px, Y(ty - 1), (budQ - 0.6) * 1.6 * appear);
          drawGlyphWith(ctx, atlas, 'o', f.col, X(tx) + px, Y(ty - 1), (budQ - 0.6) * 1.6 * appear);
        }
      }

      /* petals open — radial, staggered by angle */
      if (petQ > 0.03) {
        const cx = X(tx) + px * 0.5, cy = Y(ty - 2) + px * 0.4;
        const maxR = px * (2.7 + f.seed * 1.5);
        for (let j = 0; j < 6; j++) {
          const ang = (j / 6) * Math.PI * 2 + f.seed * 6.2;
          const jr = petQ * maxR;
          const pch = petQ < 0.45 ? '·' : petQ < 0.8 ? '*' : (j % 2 ? '*' : '+');
          drawGlyphWith(ctx, atlas, pch, f.col,
            cx + Math.cos(ang) * jr - px * 0.5, cy + Math.sin(ang) * jr * 0.85 - px * 0.5,
            (0.55 + petQ * 0.45) * appear);
        }
        if (petQ > 0.8) {
          /* full bloom: a second, wider petal ring */
          for (let j = 0; j < 6; j++) {
            const ang = ((j + 0.5) / 6) * Math.PI * 2 + f.seed * 6.2;
            drawGlyphWith(ctx, atlas, '·', f.col,
              cx + Math.cos(ang) * maxR * 1.3 - px * 0.5, cy + Math.sin(ang) * maxR * 1.1 - px * 0.5,
              (petQ - 0.8) * 3.5 * appear * 0.8);
          }
        }
        if (petQ > 0.28) {
          drawGlyphWith(ctx, atlas, '@', C.SUN, cx - px * 0.5, cy - px * 0.5, petQ * appear);
          if (petQ > 0.6) {
            drawGlyphWith(ctx, atlas, '*', C.SUN, cx - px * 1.5, cy - px * 0.5, (petQ - 0.6) * 2 * appear * 0.7);
            drawGlyphWith(ctx, atlas, '*', C.SUN, cx + px * 0.5, cy - px * 0.5, (petQ - 0.6) * 2 * appear * 0.7);
          }
          /* vibrant halo — additive accent bloom */
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = 0.30 * petQ * appear * (this.reduced ? 1 : 0.75 + 0.25 * Math.sin(t * 2.2 + i));
          const gr = px * (2.4 + petQ * 2.2);
          ctx.drawImage(glowSprite(gr, ACCENT_HEX[i % 4]), cx - gr, cy - gr);
          ctx.restore();
        }
      }
    });

    /* dew — settles once the meadow is loud */
    if (p > 0.78) {
      const dw = smoothstep((p - 0.78) / 0.2);
      for (const d of cache.dew) {
        const a = (this.reduced ? 0.55 : 0.3 + 0.55 * (0.5 + 0.5 * Math.sin(t * 2.6 + d.ph))) * dw * appear;
        drawGlyphWith(ctx, atlas, '·', d.col, X(d.c), Y(d.r), a);
      }
    }

    void W;
    ctx.globalAlpha = oldA;
  }
}

/* ══ stage geometry ═══════════════════════════════════════════════ */
function stageRect(r, side, W, H, px) {
  if (W < 760) {
    /* mobile: scene lives in the lower half, text keeps the top */
    const w = W * 0.9, h = r.height * 0.32;
    return { x: W * 0.05, y: r.top + r.height * 0.64, w, h };
  }
  const w = W * 0.42, h = r.height * 0.72;
  const x = side === 'right' ? W * 0.55 : W * 0.05;
  const y = r.top + r.height * 0.06;
  void H; void px;
  return { x, y, w, h };
}

/* ══ HERO SKY model ═══════════════════════════════════════════════ */
function buildSky(W, H) {
  const rnd = rngFrom(20260);
  const stars = [];
  const tints = [C.BONE, C.BONE, C.BONE, C.MOON, C.SUN, C.LOTUS];
  const chars = ['·', '.', '*', '·', '+'];
  for (let i = 0; i < 74; i++) {
    stars.push({
      x: rnd(), y: rnd() * 0.86,
      ch: chars[Math.floor(rnd() * chars.length)],
      tint: tints[Math.floor(rnd() * tints.length)],
      a: 0.5 + rnd() * 0.5,
      rate: 0.5 + rnd() * 1.8, ph: rnd() * 6.28,
    });
  }
  void W; void H;
  return { stars };
}

/* ══ RIVERSIDE model (built once per grid size) ════════════════════ */
function buildRiver(cols, rows, key) {
  const rnd = rngFrom(7331);
  const ground = Math.floor(rows * 0.56);

  /* willow: trunk leans right, branch reaches left over the water */
  const trunkC = Math.floor(cols * 0.86);
  const wood = [];
  for (let r = ground; r > rows * 0.14; r--) {
    const drift = Math.round(Math.sin((ground - r) * 0.16) * 1.6);
    wood.push({ c: trunkC + drift, r, ch: r % 3 === 0 ? '|' : '|', st: (ground - r) / (ground - rows * 0.14), j: (rnd() - 0.5) * 2 });
    if (r % 4 === 0) {
      wood.push({ c: trunkC + drift + (rnd() > 0.5 ? 1 : -1), r, ch: rnd() > 0.5 ? '/' : '\\', st: (ground - r) / (ground - rows * 0.14), j: (rnd() - 0.5) * 2 });
    }
  }
  const branchEnd = { c: Math.floor(cols * 0.42), r: Math.floor(rows * 0.30) };
  const branchStart = { c: trunkC, r: Math.floor(rows * 0.17) };
  for (let k = 0; k <= 16; k++) {
    const f = k / 16;
    wood.push({
      c: Math.round(lerp(branchStart.c, branchEnd.c, f)),
      r: Math.round(lerp(branchStart.r, branchEnd.r, f) + Math.sin(f * Math.PI) * -1.4),
      ch: f < 0.6 ? (k % 2 ? '-' : '_') : (k % 2 ? '\\' : '-'),
      st: 0.1 + f * 0.5, j: (rnd() - 0.5) * 1.6,
    });
  }

  /* canopy — violet mass with pink blossoms */
  const foliage = [];
  const canC = cols * 0.68, canR = rows * 0.17, canRX = cols * 0.31, canRY = rows * 0.235;
  for (let i = 0; i < 165; i++) {
    const ang = rnd() * Math.PI * 2, rad = Math.sqrt(rnd());
    const c = canC + Math.cos(ang) * rad * canRX;
    const r = canR + Math.sin(ang) * rad * canRY;
    if (c < 1 || c > cols - 2 || r < 1) continue;
    const edge = rad > 0.82;
    const blossom = rnd() < 0.16;
    foliage.push({
      c: Math.round(c), r: Math.round(r),
      ch: blossom ? '*' : edge ? (rnd() < 0.5 ? '+' : '·') : (rnd() < 0.62 ? '#' : '%'),
      col: blossom ? C.LOTUS : C.FOX,
      st: rnd(), j: (rnd() - 0.5) * 2,
    });
  }

  /* pivot on the branch, rope length down to the seat */
  const pivot = { c: lerp(branchStart.c, branchEnd.c, 0.62), r: lerp(branchStart.r, branchEnd.r, 0.62) + Math.sin(0.62 * Math.PI) * -1.4 + 1 };
  const ropeLen = Math.max(6, Math.floor((ground - pivot.r) * 0.58));

  /* bank texture */
  const bank = [];
  for (let c = 0; c < cols; c++) {
    bank.push({
      c, d: 0,
      ch: ["'", '`', ',', '"', '_'][Math.floor(rnd() * 5)],
      col: rnd() < 0.72 ? C.MOSS : C.BONE,
      st: 0.5 + rnd() * 0.5, j: (rnd() - 0.5) * 2,
    });
    if (rnd() < 0.3) bank.push({
      c, d: -1, ch: ["'", ',', '.'][Math.floor(rnd() * 3)],
      col: C.MOSS, st: rnd(), j: (rnd() - 0.5) * 2,
    });
  }
  const bankFlowers = [];
  for (let i = 0; i < 6; i++) {
    bankFlowers.push({
      c: Math.floor(2 + rnd() * (cols - 6)),
      col: [C.LOTUS, C.SUN, C.MOON, C.FOX, C.LOTUS, C.SUN][i],
      st: rnd(),
    });
  }

  const stars = [];
  for (let i = 0; i < 16; i++) {
    stars.push({ c: Math.floor(rnd() * cols), r: Math.floor(rnd() * ground * 0.55), j: rnd() * px0(), rate: 0.6 + rnd() * 1.6, ph: rnd() * 6.28 });
  }

  const rings = [];
  for (let i = 0; i < 3; i++) {
    rings.push({ c: Math.floor(cols * (0.15 + rnd() * 0.5)), r: ground + 2 + Math.floor(rnd() * Math.max(2, rows - ground - 4)), start: 0.16 + i * 0.24 });
  }

  const flies = [];
  for (let i = 0; i < 10; i++) {
    flies.push({ c: 2 + rnd() * (cols - 5), ph: rnd(), ch: rnd() < 0.5 ? '*' : '+' });
  }

  return { key, ground, wood, foliage, pivot, ropeLen, bank, bankFlowers, stars, rings, flies };
}
const px0 = () => 3;

/* ══ BLOOM model ══════════════════════════════════════════════════ */
function buildBloom(cols, rows, key) {
  const rnd = rngFrom(9091);
  const soil = Math.floor(rows * 0.80);

  const soilCells = [];
  for (let c = 0; c < cols; c++) {
    soilCells.push({ c, d: rnd() < 0.3 ? 1 : 0, ch: rnd() < 0.42 ? '~' : rnd() < 0.6 ? '"' : '_', st: rnd() });
    if (rnd() < 0.18) soilCells.push({ c, d: 1 + (rnd() < 0.4 ? 1 : 0), ch: '.', st: rnd() });
  }

  const flowers = [];
  const cols_ = [C.LOTUS, C.FOX, C.SUN, C.MOON, C.LOTUS, C.SUN, C.FOX];
  const n = 7;
  for (let i = 0; i < n; i++) {
    flowers.push({
      c: Math.round(((i + 0.5) / n) * cols + (rnd() - 0.5) * (cols / n) * 0.7),
      h: Math.floor(rows * (0.34 + rnd() * 0.26)),
      start: 0.04 + i * 0.105,
      len: 0.34,
      seed: rnd(),
      col: cols_[i],
    });
  }

  const dew = [];
  for (let i = 0; i < 22; i++) {
    dew.push({
      c: Math.floor(rnd() * cols),
      r: Math.floor(soil - rows * 0.55 + rnd() * rows * 0.5),
      ph: rnd() * 6.28,
      col: rnd() < 0.7 ? C.BONE : C.MOON,
    });
  }

  return { key, soil, soilCells, flowers, dew };
}
