/* ═══════════════════════════════════════════════════════════════════
   util.js — math, easing, hashing, tweens. One easing family only:
   expo-out, the JS twin of cubic-bezier(.16, 1, .3, 1).
   ═══════════════════════════════════════════════════════════════════ */

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => (b === a ? 0 : (v - a) / (b - a));
export const smoothstep = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const expoOut = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
export const expoIn = (t) => (t <= 0 ? 0 : Math.pow(2, 10 * t - 10));
export const easeInOutQuint = (t) =>
  t < 0.5 ? 16 * t * t * t * t * t : 1 - Math.pow(-2 * t + 2, 5) / 2;

/** frame-rate independent exponential approach ("damp") */
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));

export const dist2 = (ax, ay, bx, by) => {
  const dx = ax - bx, dy = ay - by;
  return dx * dx + dy * dy;
};

/** FNV-1a — turns a typed word into an L-system seed */
export function hashString(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** deterministic PRNG (mulberry32) so every seed grows the same flower */
export function rngFrom(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** cheap value noise for the loader's wandering path */
const NOISE_TABLE = new Float32Array(512);
{
  let s = 1337;
  for (let i = 0; i < 512; i++) {
    s = (s * 16807) % 2147483647;
    NOISE_TABLE[i] = (s / 2147483647) * 2 - 1;
  }
}
export function noise1(x) {
  const i = Math.floor(x), f = x - i;
  const a = NOISE_TABLE[i & 511], b = NOISE_TABLE[(i + 1) & 511];
  const t = f * f * (3 - 2 * f);
  return a + (b - a) * t;
}

export const prefersReducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const isCoarsePointer = () =>
  window.matchMedia('(pointer: coarse)').matches;

/* ── one-shot tween manager ─────────────────────────────────────────── */
const tweens = new Set();
export function tween({ from = 0, to = 1, dur = 600, delay = 0, ease = expoOut, on, onDone }) {
  const tw = { t: -delay, from, to, dur, ease, on, onDone, dead: false };
  tweens.add(tw);
  return {
    kill() { tw.dead = true; tweens.delete(tw); },
    get done() { return tw.dead; },
  };
}
export function updateTweens(dtMs) {
  for (const tw of tweens) {
    if (tw.dead) { tweens.delete(tw); continue; }
    tw.t += dtMs;
    if (tw.t < 0) continue;
    const p = clamp(tw.t / tw.dur, 0, 1);
    tw.on && tw.on(lerp(tw.from, tw.to, tw.ease(p)), p);
    if (p >= 1) {
      tw.dead = true;
      tweens.delete(tw);
      tw.onDone && tw.onDone();
    }
  }
}

/** announce to screen readers without stealing focus */
export function announce(msg) {
  const el = document.getElementById('announcer');
  if (el) { el.textContent = ''; requestAnimationFrame(() => { el.textContent = msg; }); }
}
