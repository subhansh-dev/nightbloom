/* ═══════════════════════════════════════════════════════════════════
   dust.js — the dust field gallery (Gather 聚 portraits).

   Seven photos converted into dust-particle reliefs with Gather · 聚
   by DAO (gather.be-of-dao.com) hang in the folder's dark bands.
   Each poster is a live canvas of grains sampled from its relief:
     · the cursor parts the dust with a soft wake and drags a swirl;
     · a click / tap sends a ripple through the grains;
     · every grain springs home and settles like sand.
   Grains are painted straight into an ImageData buffer (a few thousand
   pixels a frame) so the art stays cheap beside the glyph field.
   Layout: one poster per band, sides alternate — never two in a row.
   Reduced motion: a single still frame, no animation, no physics.
   ═══════════════════════════════════════════════════════════════════ */
import { clamp, prefersReducedMotion, isCoarsePointer } from './util.js';

const TOP_FROM = 6, TOP_TO = 88;     // band sweep down the page (%)
const DPR_CAP = 1.75;                // backing-store cap (dust stays crisp)
const SPRING = 27;                   // home-spring stiffness
const DAMP = 5.2;                    // velocity damping (under-damped settle)
const LE = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;

/* raw RGBA byte order → packed u32 for ImageData */
function pack(r, g, b, a) {
  return (LE ? ((a << 24) | (b << 16) | (g << 8) | r) : ((r << 24) | (g << 16) | (b << 8) | a)) >>> 0;
}

export function createDustGallery() {
  const gal = document.querySelector('.dust-gal');
  if (!gal) return null;
  const reduced = prefersReducedMotion();
  const coarse = isCoarsePointer();
  const mobile = innerWidth < 760;
  const posts = [...gal.querySelectorAll('.dust-gal__p')];
  const n = posts.length;
  const items = [];

  /* ── layout: one poster per band, alternating sides ─────────────── */
  posts.forEach((p, i) => {
    const cv = p.querySelector('canvas');
    if (!cv) return;
    const band = n > 1 ? i / (n - 1) : 0.5;
    p.style.top = (TOP_FROM + band * (TOP_TO - TOP_FROM)).toFixed(2) + '%';
    const side = i % 2;
    p.style.left = mobile ? (side ? 34 : 6) + '%' : (side ? 54 : 8) + '%';
    const depth = 0.55 + Math.random() * 0.95;
    p.dataset.depth = depth.toFixed(2);
    const wCss = Math.round((mobile ? 205 : 285) + Math.random() * (mobile ? 95 : 160));
    cv.style.setProperty('--w', wCss + 'px');
    cv.style.setProperty('--rot', (Math.random() * 6 - 3).toFixed(2) + 'deg');
    cv.style.setProperty('--dur', (11 + Math.random() * 9).toFixed(1) + 's');
    cv.style.setProperty('--o', (0.88 + Math.random() * 0.12).toFixed(2));
    cv.style.animationDelay = `-${(Math.random() * 9).toFixed(1)}s, -${(Math.random() * 6).toFixed(1)}s`;
    p._tx = 0; p._ty = 0;

    const it = {
      p, cv,
      ctx: cv.getContext('2d', { alpha: true }),
      depth, wCss,
      ready: false, failed: false,
      parts: null, buf: null, u32: null, bw: 0, bh: 0,
    };
    items.push(it);

    const img = new Image();
    img.decoding = 'async';
    img.onload = () => build(it, img);
    img.onerror = () => { it.failed = true; };
    img.src = cv.dataset.src || '';
  });

  /* ── build: sample grains from the dust relief ──────────────────── */
  function build(it, img) {
    const dpr = Math.min(window.devicePixelRatio || 1, DPR_CAP);
    const ar = (img.naturalHeight || 1) / (img.naturalWidth || 1);
    const bw = Math.max(120, Math.round(it.wCss * dpr));
    const bh = Math.max(120, Math.round(bw * ar));
    it.bw = bw; it.bh = bh;
    it.cv.width = bw;
    it.cv.height = bh;

    /* grain budget scales with poster area; lighter on coarse pointers */
    const count = clamp(
      Math.round((it.wCss * it.wCss * ar) / (coarse ? 34 : 19)),
      coarse ? 1400 : 3600,
      coarse ? 3600 : 10200,
    );

    /* read the relief at full resolution and scatter grains from it:
       each grain keeps its own true colour — downsampling first would
       average the dust to grey (and kill the detail) */
    const W = img.naturalWidth || 1, H = img.naturalHeight || 1;
    const off = document.createElement('canvas');
    off.width = W; off.height = H;
    const octx = off.getContext('2d', { willReadFrequently: true });
    octx.drawImage(img, 0, 0);
    const data = octx.getImageData(0, 0, W, H).data;
    const total = W * H;
    const taken = new Uint8Array(total);
    const parts = [];
    /* partial Fisher–Yates by rejection: a uniform scatter, no grid lines */
    const guard = count * 60;
    for (let tries = 0; parts.length < count && tries < guard; tries++) {
      const p = (Math.random() * total) | 0;
      if (taken[p]) continue;
      const idx = p * 4;
      const a = data[idx + 3];
      if (a < 34) continue;                                   // transparent ground
      const r = data[idx], g = data[idx + 1], b = data[idx + 2];
      if (r + g + b < 24) continue;                           // dark noise
      taken[p] = 1;
      const px = p % W, py = (p / W) | 0;
      const hx = ((px + Math.random()) / W) * bw;
      const hy = ((py + Math.random()) / H) * bh;
      const alpha = clamp((a / 255) * 1.24 + 0.12, 0.24, 1);
      const a255 = Math.round(alpha * 255);
      const hr = Math.min(255, r + 64), hg = Math.min(255, g + 64), hb = Math.min(255, b + 64);
      const ha = Math.round(Math.min(1, alpha + 0.12) * 255);
      /* 0 = 1px grain, 1 = 1px + soft trail, 2 = 2×2 grain (CSS-px sized) */
      const cssSize = 0.85 + Math.random() * 1.0;
      parts.push({
        hx, hy, x: hx, y: hy, vx: 0, vy: 0,
        pk: pack(r, g, b, a255),
        half: pack(r, g, b, Math.round(a255 * 0.56)),
        hot: pack(hr, hg, hb, ha),
        kind: cssSize < 1.02 ? 0 : cssSize < 1.48 ? 1 : 2,
        ph: Math.random() * Math.PI * 2,                      // drift phase
        sp: 0.45 + Math.random() * 1.05,                      // drift speed
        amp: (0.22 + Math.random() * 0.55) * dpr,             // drift reach
        tw: Math.random() * Math.PI * 2,
        glint: Math.random() < 0.08,                          // few catch light
      });
    }
    if (!parts.length) { it.failed = true; return; }
    it.parts = parts;
    it.buf = it.ctx.createImageData(bw, bh);
    it.u32 = new Uint32Array(it.buf.data.buffer);
    it.ready = true;
    it.cv.classList.add('is-ready');
    if (reduced) paint(it, -1);
  }

  /* ── paint: write grains into the ImageData buffer, one blit out ── */
  function paint(it, tt) {
    const { u32, bw, bh, parts } = it;
    u32.fill(0);
    const animate = tt >= 0;
    for (let i = 0; i < parts.length; i++) {
      const q = parts[i];
      let x = q.x, y = q.y, pk = q.pk, half = q.half;
      if (animate) {
        x += Math.sin(tt * q.sp + q.ph) * q.amp;
        y += Math.cos(tt * q.sp * 0.83 + q.ph * 1.7) * q.amp;
        if (q.glint && Math.sin(tt * q.sp * 2.3 + q.tw) > 0.86) { pk = q.hot; half = q.hot; }
      }
      const ix = (x + 0.5) | 0, iy = (y + 0.5) | 0;
      if (ix < 0 || ix >= bw || iy < 0 || iy >= bh) continue;
      const row = iy * bw;
      if (q.kind === 0) {
        u32[row + ix] = pk;
      } else if (q.kind === 1) {
        u32[row + ix] = pk;
        if (ix + 1 < bw) u32[row + ix + 1] = half;
        if (iy + 1 < bh) u32[row + bw + ix] = half;
      } else if (ix + 1 < bw && iy + 1 < bh) {
        u32[row + ix] = pk;
        u32[row + ix + 1] = half;
        u32[row + bw + ix] = half;
        u32[row + bw + ix + 1] = pk;
      } else {
        u32[row + ix] = pk;
      }
    }
    it.ctx.putImageData(it.buf, 0, 0);
  }

  /* ── reduced motion: grains at rest, nothing else ───────────────── */
  if (reduced) return { items, ptr: null };

  /* ── pointer: position, velocity, click ripples ─────────────────── */
  const ptr = { x: -1e5, y: -1e5, vx: 0, vy: 0, active: false, touch: false, _t: 0 };
  const bursts = [];

  addEventListener('pointermove', (e) => {
    const now = performance.now();
    if (ptr.active && now - ptr._t < 140) {
      const dt = Math.max(8, now - ptr._t) / 1000;
      ptr.vx = ptr.vx * 0.55 + clamp((e.clientX - ptr.x) / dt, -2800, 2800) * 0.45;
      ptr.vy = ptr.vy * 0.55 + clamp((e.clientY - ptr.y) / dt, -2800, 2800) * 0.45;
    } else {
      ptr.vx = 0; ptr.vy = 0;
    }
    ptr.x = e.clientX; ptr.y = e.clientY;
    ptr._t = now; ptr.active = true; ptr.touch = e.pointerType === 'touch';
  }, { passive: true });

  addEventListener('pointerdown', (e) => {
    ptr.x = e.clientX; ptr.y = e.clientY;
    ptr._t = performance.now(); ptr.active = true; ptr.touch = e.pointerType === 'touch';
    ptr.vx = 0; ptr.vy = 0;
    bursts.push({ x: e.clientX, y: e.clientY });
    if (bursts.length > 6) bursts.shift();
  }, { passive: true });

  addEventListener('blur', () => { ptr.active = false; });
  document.addEventListener('pointerleave', () => { ptr.active = false; });

  /* ── per-poster physics + paint ─────────────────────────────────── */
  function stepItem(it, dt, t, rect, pointerOn) {
    const parts = it.parts;
    const sc = it.bw / Math.max(1, rect.width);    // backing px per CSS px
    const px = pointerOn ? (ptr.x - rect.left) * sc : -1e5;
    const py = pointerOn ? (ptr.y - rect.top) * sc : -1e5;
    const speed = clamp(Math.hypot(ptr.vx, ptr.vy) / 1300, 0, 1.8);
    const R = 92 * sc, R2 = R * R;
    const Fpush = (520 + 680 * speed) * sc;        // push away from cursor
    const Fswirl = 430 * speed * sc;               // tangential wake
    const Rb = 180 * sc, Rb2 = Rb * Rb;

    /* ripples: one impulsive shove outward from each click / tap */
    for (let b = 0; b < bursts.length; b++) {
      const burst = bursts[b];
      const lx = (burst.x - rect.left) * sc, ly = (burst.y - rect.top) * sc;
      if (lx < -Rb || lx > it.bw + Rb || ly < -Rb || ly > it.bh + Rb) continue;
      for (let i = 0; i < parts.length; i++) {
        const q = parts[i];
        const dx = q.x - lx, dy = q.y - ly;
        const d2 = dx * dx + dy * dy;
        if (d2 >= Rb2) continue;
        const d = Math.sqrt(d2) || 1;
        const f = 1 - d / Rb;
        const imp = (110 + 170 * Math.random()) * sc * f * f;
        const nx = dx / d, ny = dy / d;
        q.vx += nx * imp - ny * imp * 0.28;
        q.vy += ny * imp + nx * imp * 0.28;
      }
    }

    /* spring home + cursor wake */
    const damp = Math.exp(-DAMP * dt);
    for (let i = 0; i < parts.length; i++) {
      const q = parts[i];
      let ax = (q.hx - q.x) * SPRING;
      let ay = (q.hy - q.y) * SPRING;
      const dx = q.x - px, dy = q.y - py;
      const d2 = dx * dx + dy * dy;
      if (d2 < R2) {
        const d = Math.sqrt(d2) || 1;
        const f = 1 - d / R;
        const fall = f * f;
        const nx = dx / d, ny = dy / d;
        ax += nx * Fpush * fall - ny * Fswirl * fall;
        ay += ny * Fpush * fall + nx * Fswirl * fall;
      }
      q.vx = (q.vx + ax * dt) * damp;
      q.vy = (q.vy + ay * dt) * damp;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
    }

    paint(it, t / 1000);
  }

  /* ── loop: only draws posters inside the viewport, only in folder ─ */
  let raf = 0, last = 0;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (document.hidden || !document.body.classList.contains('is-folder')) {
      last = now;
      return;
    }
    const dt = Math.min(0.034, Math.max(0.001, (now - last) / 1000 || 0.016));
    last = now;
    ptr.vx *= Math.exp(-6 * dt);
    ptr.vy *= Math.exp(-6 * dt);
    const pointerOn = ptr.active && (now - ptr._t < 900 || !ptr.touch);

    for (let k = 0; k < items.length; k++) {
      const it = items[k];
      if (!it.ready) continue;
      /* the wrapper's box is the un-rotated, un-floated poster box — the
         spot the pointer saw, so the wake lines up with the visible grains */
      const rect = it.p.getBoundingClientRect();
      if (rect.width < 1) continue;
      if (rect.bottom < -160 || rect.top > innerHeight + 160
          || rect.right < -80 || rect.left > innerWidth + 80) continue;

      /* the poster leans toward the cursor, the wake draws it in */
      if (!ptr.touch) {
        const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
        const dx = ptr.x - cx, dy = ptr.y - cy;
        const d = Math.hypot(dx, dy) || 1;
        const pull = pointerOn ? Math.min(34 * it.depth, d * 0.095 * it.depth) : 0;
        const tx = (dx / d) * pull, ty = (dy / d) * pull;
        it.p._tx += (tx - it.p._tx) * 0.14;
        it.p._ty += (ty - it.p._ty) * 0.14;
        it.p.style.transform = `translate3d(${it.p._tx.toFixed(1)}px, ${it.p._ty.toFixed(1)}px, 0)`;
        it.cv.style.setProperty('--near', Math.max(0, 1 - d / 360).toFixed(2));
      }

      stepItem(it, dt, now, rect, pointerOn);
    }
    bursts.length = 0;
  }
  raf = requestAnimationFrame(frame);

  return { items, ptr, get raf() { return raf; } };
}
