/* ═══════════════════════════════════════════════════════════════════
   warp.js — THE VOID GATE.

   The travel beat of the demon ritual: click the temptation and the
   page falls into a glyph warp — a starfield streaming past the
   camera while the boot log types itself into the corner. Returns a
   promise that resolves when the gate has fully faded, so the caller
   can cross into demon.html on the other side.

   Research echoes: shvgvn.com's site-break boots (0x666 / DEMON.EXE)
   + classic ASCII warp (radial streaks whose glyph follows the
   travel vector). Self-contained: creates and removes its own DOM.
   ═══════════════════════════════════════════════════════════════════ */
import { atlasFor, drawGlyphWith } from './atlas.js';
import { C, PALETTE } from './glyphs.js';
import { clamp, rngFrom } from './util.js';

const BOOT_LINES = [
  { text: '> nightbloom.sys — opening void gate', cls: '' },
  { text: 'ERROR 0x666: demon.exe has root access', cls: 'err' },
  { text: 'SYSTEM COMPROMISED — hold on', cls: 'warn' },
];

const TINTS = [C.BONE, C.BONE, C.BONE, C.BONE, C.BONE, C.MOON, C.LOTUS, C.SUN];
/* 8-direction streak glyphs, indexed by travel angle octant */
const STREAK = ['-', '\\', '|', '/', '-', '/', '|', '\\'];

export function playTravel({ reduced = false, ms = 2650 } = {}) {
  if (reduced) return Promise.resolve();

  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.id = 'voidGate';
    overlay.setAttribute('aria-hidden', 'true');
    const canvas = document.createElement('canvas');
    const boot = document.createElement('div');
    boot.className = 'void__boot';
    overlay.append(canvas, boot);
    document.body.appendChild(overlay);
    document.body.style.overflow = 'hidden';

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    let W = 0, H = 0, dpr = 1;
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      W = innerWidth; H = innerHeight;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    };
    resize();
    window.addEventListener('resize', resize);

    const rnd = rngFrom(0x666);
    const N = W < 760 ? 300 : 460;
    const stars = Array.from({ length: N }, () => ({
      x: (rnd() * 2 - 1) * 1600,
      y: (rnd() * 2 - 1) * 1000,
      z: rnd() * 99 + 1,
      tint: TINTS[Math.floor(rnd() * TINTS.length)],
      j: rnd(),
    }));

    /* typed boot log */
    const totalChars = BOOT_LINES.reduce((n, l) => n + l.text.length, 0);
    let typed = 0;

    const px = W < 760 ? 11 : 14;
    const { atlas } = atlasFor(px);
    const started = performance.now();
    let raf = 0, done = false;

    const speedAt = (t) => {
      if (t < 0.85) { const q = t / 0.85; return 4 + 34 * q * q; }        // punch out of the gate
      if (t < 2.05) return 38 + 8 * Math.sin((t - 0.85) * 2.2);           // cruise
      const q = clamp((t - 2.05) / 0.55, 0, 1);                           // ease into the face
      return 46 * (1 - q * q) + 3;
    };

    const frame = (now) => {
      if (done) return;
      const t = (now - started) / 1000;
      const dt = Math.min(0.05, (now - (frame._last ?? now)) / 1000 || 0.016);
      frame._last = now;
      const speed = speedAt(t);
      const tq = Math.floor(t * 24) / 24;               // frame-quantized randomness

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, W, H);
      const cx = W / 2, cy = H / 2;
      const focal = Math.min(W, H) * 0.42;

      /* tunnel rings — thin circles of dots breathing outward */
      ctx.globalAlpha = 1;
      for (let k = 0; k < 3; k++) {
        const ph = ((t * 0.55 + k / 3) % 1);
        const rad = ph * Math.max(W, H) * 0.75;
        const a = Math.sin(ph * Math.PI) * 0.30;
        if (a <= 0.02) continue;
        const step = Math.max(10, Math.round(rad * 0.16));
        for (let ang = 0; ang < Math.PI * 2; ang += step / Math.max(rad, 1)) {
          const rx = cx + Math.cos(ang) * rad;
          const ry = cy + Math.sin(ang) * rad * 0.62;
          drawGlyphWith(ctx, atlas, '.', C.MOON, rx, ry, a);
        }
      }

      /* the warp field */
      for (const s of stars) {
        s.z -= speed * dt * (1 + s.j * 0.4);
        if (s.z < 0.6) {
          s.z = 100;
          s.x = (Math.random() * 2 - 1) * 1600;
          s.y = (Math.random() * 2 - 1) * 1000;
        }
        const k = focal / s.z;
        const sx = cx + s.x * k * 0.01;
        const sy = cy + s.y * k * 0.01;
        if (sx < -30 || sx > W + 30 || sy < -30 || sy > H + 30) continue;
        const depth = clamp(1 - s.z / 100, 0, 1);
        const a = 0.15 + depth * 0.85;
        let ch;
        if (speed < 7) ch = s.j < 0.6 ? '.' : ':';
        else if (speed < 16) ch = s.j < 0.5 ? '*' : '+';
        else if (speed < 30) ch = '+';
        else {
          /* streak: pick the octant of the radial vector */
          const ang = Math.atan2(sy - cy, sx - cx);
          const oct = (Math.round((ang / (Math.PI * 2)) * 8) + 8) % 8;
          ch = STREAK[oct];
        }
        drawGlyphWith(ctx, atlas, ch, s.tint, sx, sy, a);
      }

      /* occasional glitch strip — two rows shove sideways */
      const gl = t % 4.6;
      if (gl < 0.36) {
        const g = Math.floor(t * 30);
        const rng2 = rngFrom(g);
        for (let i = 0; i < 2; i++) {
          const rowY = rng2() * H;
          const shift = (rng2() * 2 - 1) * px * 3;
          const h = px * (1 + Math.floor(rng2() * 2));
          const slice = ctx.getImageData(0, Math.round(rowY * dpr), canvas.width, Math.max(1, Math.round(h * dpr)));
          ctx.putImageData(slice, Math.round(shift * dpr), Math.round(rowY * dpr));
        }
      }

      /* type the boot log */
      const targetChars = Math.max(0, Math.floor((t - 0.25) * 46));
      if (targetChars > typed) typed = Math.min(totalChars, targetChars);
      let left = typed;
      boot.innerHTML = '';
      for (const line of BOOT_LINES) {
        const take = clamp(left, 0, line.text.length);
        const shown = line.text.slice(0, take);
        left -= take;
        if (!shown) break;
        const p = document.createElement('div');
        if (line.cls) p.className = line.cls;
        p.textContent = shown;
        boot.appendChild(p);
      }
      if (typed > 0 && typed < totalChars) {
        const cur = document.createElement('span');
        cur.className = 'cur';
        cur.textContent = '_';
        boot.lastChild?.appendChild(cur);
      }

      if (t >= ms / 1000) {
        /* hold the black — the caller navigates while this still covers
           the page, so demon.html rises out of the same darkness */
        done = true;
        resolve();
        return;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    /* safety: if navigation never happened, never trap the visitor */
    setTimeout(() => {
      if (!done) {
        done = true;
        cancelAnimationFrame(raf);
      }
      if (overlay.isConnected) {
        window.removeEventListener('resize', resize);
        overlay.remove();
        document.body.style.overflow = '';
      }
    }, ms + 3000);
  });
}
