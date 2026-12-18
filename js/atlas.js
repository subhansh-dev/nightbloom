/* ═══════════════════════════════════════════════════════════════════
   atlas.js — cached glyph atlases (char × colour), built once per
   size/charset and reused for every drawImage. Also the orb's glow
   sprite. Never render text with fillText in the hot loop.
   ═══════════════════════════════════════════════════════════════════ */
import { PALETTE } from './glyphs.js';

const FONT_STACK = '"JetBrains Mono", ui-monospace, Menlo, monospace';

/** every character the site may ever draw */
export const ALL_CHARS = (() => {
  const set = new Set();
  for (let i = 32; i < 127; i++) set.add(String.fromCharCode(i));
  for (const c of '✦˚·✧•→←↑↓↗⇤⇥❯▮▲▼♪§¤×÷—…·') set.add(c);
  return [...set];
})();

const SIZE_STEPS = [9, 11, 13, 15, 17, 20, 24, 28, 34, 40, 48, 56, 68, 80];
const cache = new Map(); // size -> Map(charKey -> atlas)

const pickSize = (px) => {
  let best = SIZE_STEPS[0];
  for (const s of SIZE_STEPS) if (s <= px) best = s;
  return best;
};

function buildAtlas(fontPx, chars, weight = '500', tight = false) {
  const probe = document.createElement('canvas').getContext('2d');
  probe.font = `${weight} ${fontPx}px ${FONT_STACK}`;
  const adv = probe.measureText('M').width || fontPx * 0.6;
  const cw = Math.ceil(adv) + 2;
  const chh = Math.ceil(fontPx * (tight ? 1.1 : 1.5));
  const cols = chars.length, rows = PALETTE.length;

  const cv = document.createElement('canvas');
  cv.width = Math.max(1, cw * cols);
  cv.height = Math.max(1, chh * rows);
  const ctx = cv.getContext('2d');
  ctx.font = `${weight} ${fontPx}px ${FONT_STACK}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  for (let r = 0; r < rows; r++) {
    ctx.fillStyle = PALETTE[r];
    for (let c = 0; c < cols; c++) {
      ctx.fillText(chars[c], c * cw + cw / 2, r * chh + chh / 2 + fontPx * 0.04);
    }
  }
  return { canvas: cv, cw, ch: chh, cols, chars, map: new Map(chars.map((ch, i) => [ch, i])) };
}

export function atlasFor(fontPx, chars = ALL_CHARS, weight = '500', tight = false) {
  const size = pickSize(fontPx);
  const key = (chars === ALL_CHARS ? '*' : chars.join('')) + '@' + weight + (tight ? '!' : '');
  let byChar = cache.get(size);
  if (!byChar) { byChar = new Map(); cache.set(size, byChar); }
  let atlas = byChar.get(key);
  if (!atlas) { atlas = buildAtlas(size, chars, weight, tight); byChar.set(key, atlas); }
  return { atlas, size };
}

/**
 * Draw one glyph. Coordinates are the glyph's top-left in CSS px.
 * Colour index → palette row; alpha → globalAlpha (brightness).
 */
export function drawGlyph(ctx, ch, colorIdx, x, y, alpha, fontPx) {
  if (alpha <= 0.004) return;
  const { atlas, size } = atlasFor(fontPx);
  const ci = atlas.map.get(ch);
  if (ci === undefined) return;
  ctx.globalAlpha = alpha > 1 ? 1 : alpha;
  ctx.drawImage(
    atlas.canvas,
    ci * atlas.cw, colorIdx * atlas.ch, atlas.cw, atlas.ch,
    Math.round(x), Math.round(y), atlas.cw, atlas.ch
  );
}

/** same, but with an explicit atlas (avoids the lookup in tight loops) */
export function drawGlyphWith(ctx, atlas, ch, colorIdx, x, y, alpha) {
  if (alpha <= 0.004) return;
  const ci = atlas.map.get(ch);
  if (ci === undefined) return;
  ctx.globalAlpha = alpha > 1 ? 1 : alpha;
  ctx.drawImage(
    atlas.canvas,
    ci * atlas.cw, colorIdx * atlas.ch, atlas.cw, atlas.ch,
    Math.round(x), Math.round(y), atlas.cw, atlas.ch
  );
}

/* ── soft radial glow sprite for the orb / pools ─────────────────────── */
const glowCache = new Map();
export function glowSprite(radius, color = '#EDE6D6') {
  const key = `${Math.round(radius)}|${color}`;
  let g = glowCache.get(key);
  if (g) return g;
  const d = Math.round(radius * 2);
  const cv = document.createElement('canvas');
  cv.width = cv.height = d;
  const ctx = cv.getContext('2d');
  const grad = ctx.createRadialGradient(radius, radius, 0, radius, radius, radius);
  grad.addColorStop(0, hexA(color, 0.85));
  grad.addColorStop(0.22, hexA(color, 0.32));
  grad.addColorStop(0.55, hexA(color, 0.08));
  grad.addColorStop(1, hexA(color, 0));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, d, d);
  glowCache.set(key, cv);
  return cv;
}

function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
