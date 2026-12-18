/* ═══════════════════════════════════════════════════════════════════
   demon.js — THE demon.exe PAGE · exact port of shvgvn's glyph scene.

   Reverse-engineered from their glyphHeroScene bundle — not an
   approximation. Their demon is a full-screen grid of half-width
   terminal cells:
     · wall of coverage-sorted glyphs (letters/digits/symbols) that
       churns and flashes, dimming 60% when the face arrives
     · boot PRINT: rows scan in top→bottom with a bright head glow
       and a block cursor on the print front (3.4s)
     · the face is their SDF relief field (oval skull, jaw taper,
       chipped horn polylines, gaussian brow/nose/cheek blobs, grin)
       shaded EXACTLY as their vertex shader: finite-difference slope
       → lambert with light [-.15,.4,.9], gamma 1.8, cavity laplacian,
       ink darken .95 / highlight brighten .9 → rampLevel =
       shade*.6 ± shimmer jitter + iris → glyph = floor(level × ramp)
     · glyphs shimmer at 2.2Hz per cell, silhouette edges dissolve
       (hash vs mask), the whole head breathes ±3.5% at .9Hz
     · eyes: black ink sockets, gaussian iris glow ×3.6, red tint,
       block-cursor core, cursor follows pointer (smooth λ7)
     · amber #FF6A1F ink / pure-red iris (their linear palette
       COLOR_INK [1,.125,.004], COLOR_RED [1,.004,.006])
     · UPGRADE (post-port): 4-tone palette — violet silhouette rim,
       crimson shadow, amber mid, gold cursor-heat / ridge highlight;
       animated charset (glyph index rides spatial sine waves, faster
       inside the cursor heat halo); key light relights toward the
       pointer; finer cell grid for more relief detail
     · post: bloom, barrel bands, scanlines, vignette, grain, roll
   Plus: SUBHANSH name decode during boot, 0x666 ticker, bug sprites
   with burst debris, glitch strips/scramble patches.
   prefers-reduced-motion: scene rendered whole and held.
   ═══════════════════════════════════════════════════════════════════ */
import { glowSprite } from './atlas.js';

/* ── their configs, verbatim ───────────────────────────────────────── */
const TT = {
  letters: 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ',
  digits: '0123456789',
  symbols: '.,:;\'"`!?-_+=*/\\|<>()[]{}#%&@$^~',
  cellAspect: 0.5, fontScale: 0.8,
  fontFamily: 'ui-monospace, "Cascadia Mono", Consolas, "SF Mono", Menlo, "Roboto Mono", "Courier New", monospace',
};
const LOW_END = (navigator.deviceMemory || 8) <= 4; // 4GB machines get a lighter grid
const EE = { cellsPerShortSide: 62, minCellPx: 10, maxCellPx: 18, maxCells: LOW_END ? 17000 : 27000, overscan: 1.48 };
const MM = {
  delay: 0.25, riseDuration: 1.5, fitHeight: 0.81, fitWidth: 1.12, fitWidthNarrow: 1.25,
  fitHeightNarrow: 0.7, fitHeightMiddle: [0.55, 0.64], offsetY: 0.015, sink: 0.67,
  shadeDepth: 0.6, light: [-0.15, 0.4, 0.9], ambient: 0.1, inkDarken: 0.95, inkBrighten: 0.9,
  shadeGamma: 1.8, cavityScale: 0.012, cavityStrength: 0.6, shadeGain: 0.82, heightGlow: 0.25,
  edgeSoftness: 0.3, dissolve: 0.3, shadeToRamp: 0.6, rampJitter: 0.3, shimmerRate: 2.2,
  shimmerAmount: 0.42, breatheAmount: 0.048, breatheSpeed: 1.05,
};
const NN = {
  glow: 3.6, coreThreshold: 0.55, redThreshold: 0.12, followSmoothing: 7,
  fullDeflectionDistance: 0.9, pulseAmount: 0.12, pulseSpeed: 2.3,
  irisRadius: 0.07, gazeRange: [0.11, 0.075], center: [0.27, 0.08], slant: 0.3,
};
const AA = { duration: 2.6, rowDuration: 0.3, rowSpeedSpread: 0.4, rowJitter: 0.1, headDecay: 28, headGain: 1.6, cursorHold: 0.004 };
const JJ = {
  brightness: 0.85, brightnessSpread: 0.4, churnBaseRate: 0.02, churnRate: 5, churnSparsity: 60,
  churnFlash: 1.1, churnFlashDecay: 6, dimWhenFaceOut: 0.2, wallRampStart: 0.1, digitShare: 0.14,
};
const ZZ = {
  seed: 20261012, intervalMin: 2.2, intervalMax: 5.5, durationMin: 0.3, durationMax: 0.75,
  firstStart: 1.3, maxPatches: 8, stripChance: 0.45, stripWidth: [0.25, 0.8], stripHeight: [0.014, 0.04],
  blockWidth: [0.08, 0.26], blockHeight: [0.07, 0.2], patchShift: 0.035, scrambleChance: 0.6, scrambleGain: 1.3, stepRate: 18,
};
const II = {
  max: 5, firstDelay: [3.5, 4.5], interval: [1.2, 3], speed: 18, turnChance: 0.05,
  pauseChance: 0.03, rowBand: [0.15, 0.85], edgeMargin: 4, level: 2.4, hitRadius: 0.17,
  burstSeconds: 1.1, debrisRampStart: 0.45, burstSpeed: 1, burstDrag: 3, burstGravity: 0.4,
  burstSpin: 9, flashGain: 4, flashDecay: 4, flashRadius: 0.14,
};
const PT = 0.76, MT = -0.25;                       // their texture scale / offset
const LEVEL = 0.64;                                // level → alpha (their /INTENSITY_RANGE × exposure × hot/glow)
const AMBER = '#FF6A1F', RED = '#FF2A18', RED_GLOW = '#FF3A22';
const GOLD = '#FFE9A8', VIOLET = '#A44BFF';           // hot-highlight gold + violet shadow/rim
const CURSOR_CH = '█';

/* ── their hash (the ${G} include) ─────────────────────────────────── */
const hash11 = (p) => { p = (p * 0.1031) % 1; p = (p + 0.1031) % 1; p *= p + 33.33; p *= p + p; return ((p % 1) + 1) % 1; };
const hash21 = (x, y) => {
  let px = (x * 0.1031) % 1, py = (y * 0.1031) % 1, pz = (x * 0.1031) % 1;
  px = ((px % 1) + 1) % 1; py = ((py % 1) + 1) % 1; pz = ((pz % 1) + 1) % 1;
  const d = px * (py + 33.33) + py * (pz + 33.33) + pz * (px + 33.33);
  px = (px + d) % 1; py = (py + d) % 1; pz = (pz + d) % 1;
  return (((px + py) * pz) % 1 + 1) % 1;
};

/* ── their face field (Ht + sub-functions, ported) ─────────────────── */
const X  = { centerY:.22, radiusX:.6, radiusTop:.66, radiusBottom:1.06, jawTaper:.4, jawTaperPower:1.5, profilePower:2.5, heightPower:.52, skirtStart:.86, skirtEnd:1.14 };
const Zb = { top:.17, bottom:-.27, widthTop:.055, widthBottom:.08, heightTop:.075, heightBottom:.2, heightPower:1.2, edge:.05 };
const Qm = { y:-.5, halfWidth:.24, curve:.55, tilt:.1, endSoftness:.06, creaseWidth:.036, creaseDepth:.12, lipOffset:.062, lipWidth:.045, lipGain:.06, lipReach:.7, cornerRadius:.05, cornerDepth:.05, inkWidth:.04, inkStrength:1, lipInkOffset:.085, lipInkWidth:.045, lipInkStrength:.4 };
const Se = { center:[.27,.08], halfWidth:.2, halfHeight:.135, slant:.3, lidSoftness:[.7,1.1], irisRadius:.07, gazeRange:[.11,.075] };
const bt = { edgeRatio:.6, jointOverlap:.5, rootFade:.16, light:[-.35,.94], litInk:.6, shadeInk:-.35, ridgeInk:1, ridgeWidth:.045, seamInk:.85, seamWidth:.07, blend:.2 };
const XT = [
  { points:[[.34,.6],[.66,.86],[.56,1.16],[.74,1.58]], widths:[.21,.16,.11,.012], crests:[.66,.8,.68,.5], skews:[.35,-.4,.3], breakAt:-1, breakGap:0, chip:0 },
  { points:[[-.36,.6],[-.66,.96],[-.5,1.17],[-.63,1.4]], widths:[.21,.17,.12,.085], crests:[.66,.78,.7,.58], skews:[-.3,.45,-.25], breakAt:2, breakGap:.085, chip:.9 },
];
const VT = [[0,.5,.34,.2,.04,0],[0,.2,.1,.07,.06,0],[0,-.215,.075,.065,.1,0],[0,-.34,.07,.035,-.04,0],[0,-.5,.3,.17,.06,0],[0,-.665,.13,.036,-.04,0],[0,-.77,.13,.1,.1,0]];
const YT = [[.26,.225,.2,.05,.11,.3],[.27,.085,.15,.07,-.16,.26],[.52,.26,.1,.2,-.04,0],[.38,-.06,.17,.095,.09,.35],[.095,-.25,.05,.04,.06,0],[.33,-.36,.1,.18,-.03,-.2]];
const FTA = 0.6, FT_CUT = 9;

const Ct = (e, t, n) => { const r = Math.min(Math.max((n - e) / (t - e), 0), 1); return r * r * (3 - 2 * r); };
const wt = (e, t, n) => { const r = Math.max(n - Math.abs(e - t), 0) / n; return Math.max(e, t) + r * r * n * .25; };
const Tt = (e, t) => { const n = t - X.centerY, r = n >= 0 ? X.radiusTop : X.radiusBottom,
  i = n >= 0 ? 0 : Math.min(-n / X.radiusBottom, 1),
  a = X.radiusX * (1 - X.jawTaper * i ** X.jawTaperPower);
  return Math.hypot(e / a, n / r); };
const Et = (e) => (1 - e ** X.profilePower) ** X.heightPower;
const Dt = (e) => {
  if (e < X.skirtStart) return Et(e);
  if (e >= X.skirtEnd) return 0;
  const t = X.skirtStart, n = X.skirtEnd - t, r = Et(t),
    i = X.heightPower * (1 - t ** X.profilePower) ** (X.heightPower - 1) * -X.profilePower * t ** (X.profilePower - 1),
    a = (e - t) / n;
  return Math.max((2 * a ** 3 - 3 * a ** 2 + 1) * r + (a ** 3 - 2 * a ** 2 + a) * i * n, 0);
};
const Ot = ([e, t, n, r, i, a], o) => ({ cx: e * o, cy: t, gain: i,
  alongX: Math.cos(a) / n, alongY: Math.sin(a) * o / n, acrossX: -Math.sin(a) * o / r, acrossY: Math.cos(a) / r });
const KT = [...VT.map((e) => Ot(e, 1)), ...YT.flatMap((e) => [Ot(e, 1), Ot(e, -1)])];
const At = (e, t) => { let n = 0;
  for (const r of KT) { const i = e - r.cx, a = t - r.cy,
    o = i * r.alongX + a * r.alongY, s = i * r.acrossX + a * r.acrossY, c = o * o + s * s;
    if (c < FT_CUT) n += r.gain * Math.exp(-c); }
  return n; };
const jt = (e, t) => { const n = (Zb.top - t) / (Zb.top - Zb.bottom);
  if (n <= -Zb.edge || n >= 1 + Zb.edge) return 0;
  const r = Math.min(Math.max(n, 0), 1), i = Zb.widthTop + (Zb.widthBottom - Zb.widthTop) * r;
  return (Zb.heightTop + (Zb.heightBottom - Zb.heightTop) * r ** Zb.heightPower) *
    (Ct(-Zb.edge, Zb.edge, n) * (1 - Ct(1 - Zb.edge, 1 + Zb.edge, n))) * Math.exp(-((e / i) ** 2)); };
const Mth = (e) => Qm.y + Qm.curve * e * e + Qm.tilt * e;
const Pt = (e) => { const t = Math.abs(e) / Qm.halfWidth, n = Qm.endSoftness / Qm.halfWidth;
  return 1 - Ct(1 - n, 1 + n, t); };
const Nt = (e, t) => { const n = Math.abs(e) / Qm.halfWidth, r = t - Mth(e),
  i = -Qm.creaseDepth * Math.exp(-((r / Qm.creaseWidth) ** 2)) * Pt(e),
  a = 1 - Ct(Qm.lipReach * .6, Qm.lipReach, n),
  o = Qm.lipGain * a * (Math.exp(-(((r - Qm.lipOffset) / Qm.lipWidth) ** 2)) + Math.exp(-(((r + Qm.lipOffset) / Qm.lipWidth) ** 2)));
  let s = 0;
  for (const n2 of [-1, 1]) { const r2 = n2 * Qm.halfWidth, i2 = (e - r2) / Qm.cornerRadius,
    a2 = (t - Mth(r2)) / Qm.cornerRadius; s -= Qm.cornerDepth * Math.exp(-(i2 * i2 + a2 * a2)); }
  return i + o + s; };
const Ft = (e, t) => { const n = Math.abs(e) - Se.center[0],
  r = t - Se.center[1] - Se.slant * n, i = n / Se.halfWidth;
  if (Math.abs(i) >= 1) return 0;
  const a = Math.abs(r) / (Se.halfHeight * (1 - i * i));
  return 1 - Ct(Se.lidSoftness[0], Se.lidSoftness[1], a); };
const It = (e, t) => { const n = t - Mth(e), r = Pt(e),
  i = Qm.inkStrength * Math.exp(-((n / Qm.inkWidth) ** 2)) * r;
  return Qm.lipInkStrength * r * (Math.exp(-(((n - Qm.lipInkOffset) / Qm.lipInkWidth) ** 2)) +
    Math.exp(-(((n + Qm.lipInkOffset) / Qm.lipInkWidth) ** 2))) - Math.max(Ft(e, t), i); };
function Lt({ points, widths, crests, skews, breakAt, breakGap, chip }) {
  const segs = points.slice(1).map(([sx, sy], l) => {
    const [ux, uy] = points[l], f = Math.hypot(sx - ux, sy - uy), last = l === points.length - 2;
    return { sx: ux, sy: uy, len: f, dx: (sx - ux) / f, dy: (sy - uy) / f,
      w0: widths[l], w1: widths[l + 1], c0: crests[l], c1: crests[l + 1], skew: skews[l],
      lit: Math.sign(((sy - uy) * bt.light[0] - (sx - ux) * bt.light[1]) / f),
      from: l === breakAt ? breakGap : 0, seam: l > 0 && l !== breakAt, root: l === 0,
      cap: last ? chip : 0, overlap: last ? 0 : bt.jointOverlap };
  });
  const pad = Math.max(...widths) * (1 + bt.jointOverlap);
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  return { segs, minX: Math.min(...xs) - pad, maxX: Math.max(...xs) + pad,
    minY: Math.min(...ys) - pad, maxY: Math.max(...ys) + pad };
}
const RT = XT.map(Lt);
function Bt(e, t) {
  let height = 0, ink = 0;
  for (const n of RT) {
    if (e < n.minX || e > n.maxX || t < n.minY || t > n.maxY) continue;
    for (const r of n.segs) {
      const nx = e - r.sx, ny = t - r.sy;
      const a = nx * r.dx + ny * r.dy, o = nx * r.dy - ny * r.dx;
      const s = Math.min(Math.max(a / r.len, 0), 1), c = r.w0 + (r.w1 - r.w0) * s;
      const l = o - r.skew * c, u = l >= 0 ? c * (1 - r.skew) : c * (1 + r.skew);
      const d = Math.abs(l) / u, f = r.len + c * r.overlap + r.cap * o;
      if (d >= 1 || a < r.from || a > f) continue;
      const crest = r.c0 + (r.c1 - r.c0) * s;
      const rootM = r.root ? Ct(0, bt.rootFade, a) : 1;
      const h = crest * (1 - (1 - bt.edgeRatio) * d) * rootM;
      if (h <= height) continue;
      const seam = r.seam && a < bt.seamWidth, ridge = Math.abs(l) < bt.ridgeWidth / 2;
      height = h;
      const v = l * r.lit >= 0 ? bt.litInk : bt.shadeInk;
      ink = seam ? -bt.seamInk : (ridge ? bt.ridgeInk : v) * rootM;
    }
  }
  return { height, ink };
}
function Ht(e, t) {
  const n = Tt(e, t);
  const r = Bt(e, t);
  if (n >= X.skirtEnd) return { height: r.height, ink: r.ink };
  const i = jt(e, t) + Nt(e, t) + At(e, t);
  const a = Ct(1, FTA, n);
  const o = Math.max(Dt(n) + 1.4 * i * a, 0);
  const height = wt(o, r.height, bt.blend);
  const ink = r.height > o ? r.ink : It(e, t);
  return { height, ink };
}

/* ── glyph ramp: their coverage sort ───────────────────────────────── */
function buildRamp() {
  const chars = [...new Set(TT.letters + TT.digits + TT.symbols)];
  const tw = 40, th = 80, fs = Math.round(th * TT.fontScale);
  const cv = document.createElement('canvas');
  cv.width = tw; cv.height = th;
  const c2 = cv.getContext('2d', { willReadFrequently: true });
  const scored = chars.map((ch) => {
    c2.fillStyle = '#000'; c2.fillRect(0, 0, tw, th);
    c2.fillStyle = '#fff';
    c2.font = `500 ${fs}px ${TT.fontFamily}`;
    c2.textAlign = 'center'; c2.textBaseline = 'alphabetic';
    const m = c2.measureText('M');
    c2.fillText(ch, tw / 2, (th + m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
    const d = c2.getImageData(0, 0, tw, th).data;
    let sum = 0;
    for (let i = 3; i < d.length; i += 4) sum += d[i];
    return { ch, sum };
  });
  scored.sort((a, b) => a.sum - b.sum);
  return scored.map((s) => s.ch);
}

/* ── page ──────────────────────────────────────────────────────────── */
/* the demon never sleeps: always animated & interactive, even when the OS
   asks for reduced motion — this page IS the motion. */
const reduced = false;
const TICKER = [
  { text: '> boot nightbloom.demon', cls: '' },
  { text: 'ERROR 0x666: void gate unlatched', cls: 'err' },
  { text: 'DEMON.EXE HAS ROOT ACCESS', cls: 'err' },
  { text: 'SYSTEM COMPROMISED — do not look away', cls: '' },
];
const NAME = 'SUBHANSH';
/* their bug sprites as cell rows */
const BUGS = [
  [[' \\ // ', '~(###@>', ' // \\ '], [' // \\ ', '~(###@>', ' \\ // ']],
  [['  \\@/  ', '  >#<  ', '  /~\\  '], ['  /@\\  ', '  <#>  ', '  \\~/  ']],
];

const canvas = document.getElementById('demonStage');
if (canvas) {
  const ctx = canvas.getContext('2d');
  const ramp = buildRamp();
  const RAMP_N = ramp.length;

  let W = 0, H = 0, dpr = 1;
  let cols = 0, rows = 0, cw = 8, ch = 16, gox = 0, goy = 0;   // grid
  let S = 1, cx = 0, cy = 0, kNdc = 0;                          // face fit
  let atlasA = null, atlasR = null, atlasOf = null;              // amber / red / gold / violet tiles
  let scene = null, sctx = null, bloom = null, bctx = null;
  let fh = null, fi = null, fhl = null, fseed = null, fvar = null;  // field
  let wallG = null, wallTick = null, fmaskH = null;              // wall state
  let printed = null;                                            // print mask
  let faceCells = [], texCells = [];                             // indices
  let digitIdx = [];                                             // ramp index of each digit
  let rowStartA = null, rowSpeedA = null;                        // print precompute
  let facePickA = null, faceTickA = null;                        // shimmer cache
  let rateA = null, churnSpeedA = null;                          // per-cell constants
  let lastA = null, lastG = null, lastR = null;                  // dirty state
  let pointX = null, pointY = null;                              // per-cell point coords
  let Lx = 0, Ly = 0, Lz = 0;                                    // normalized light

  const namePx = () => Math.max(44, Math.min(132, Math.floor(W / 7.4)));

  /* ── atlases: ramp tiles in amber + red at current cell size ── */
  const buildAtlas = (color) => {
    const map = new Map();
    const all = [...ramp, CURSOR_CH];
    const cv = document.createElement('canvas');
    cv.width = all.length * cw; cv.height = ch;
    const c2 = cv.getContext('2d');
    c2.fillStyle = color;
    c2.font = `500 ${Math.round(ch * TT.fontScale)}px ${TT.fontFamily}`;
    c2.textAlign = 'center'; c2.textBaseline = 'alphabetic';
    const m = c2.measureText('M');
    all.forEach((g, i) => {
      map.set(g, i);
      c2.save();
      c2.beginPath(); c2.rect(i * cw, 0, cw, ch); c2.clip();
      if (g === CURSOR_CH) {
        c2.fillRect(i * cw + cw * 0.12, ch * 0.14, cw * 0.76, ch * 0.72);
      } else {
        c2.fillText(g, i * cw + cw / 2, (ch + m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
      }
      c2.restore();
    });
    return { canvas: cv, map, cw, ch };
  };
  const drawG = (c2, atlas, ch2, red, x, y, a) => {
    if (a <= 0.004) return;
    const ci = atlas.map.get(ch2);
    if (ci === undefined) return;
    c2.globalAlpha = a > 1 ? 1 : a;
    c2.drawImage(atlas.canvas, ci * atlas.cw, 0, atlas.cw, atlas.ch, Math.round(x), Math.round(y), atlas.cw, atlas.ch);
    c2.globalAlpha = 1;
  };

  /* ── resize: grid + fit + field ── */
  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    W = innerWidth; H = innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);

    /* their grid math */
    let o = Math.min(Math.max(Math.min(W, H) / EE.cellsPerShortSide, EE.minCellPx), EE.maxCellPx);
    const gridOf = (cell) => [
      Math.ceil((W * EE.overscan) / (cell * TT.cellAspect)),
      Math.ceil((H * EE.overscan) / cell),
    ];
    ch = o; cw = o * TT.cellAspect;
    [cols, rows] = gridOf(ch);
    if (cols * rows > EE.maxCells) {
      ch *= Math.sqrt((cols * rows) / EE.maxCells);
      cw = ch * TT.cellAspect;
      [cols, rows] = gridOf(ch);
    }
    gox = (W - cols * cw) / 2;
    goy = (H - rows * ch) / 2;

    /* their face fit (Hn = 1) */
    const aspect = W / H;
    const rN = Math.min(Math.max((1.25 - aspect) / (1.25 - 0.6), 0), 1);
    let te = MM.fitHeight;
    if (aspect < 0.6) te = MM.fitHeightNarrow;
    else if (aspect < 1.25) te = MM.fitHeightMiddle[0] + (MM.fitHeightMiddle[1] - MM.fitHeightMiddle[0]) * (1 - rN);
    const ne = Math.min(te, (MM.fitWidth + (MM.fitWidthNarrow - MM.fitWidth) * rN) * aspect);
    kNdc = MM.offsetY - MM.sink * Math.max(te - ne, 0);
    S = (ne * H) / 2;
    cx = W / 2;
    cy = H / 2 - kNdc * (H / 2);

    atlasA = buildAtlas(AMBER);
    atlasR = buildAtlas(RED);
    atlasOf = [atlasA, atlasR, buildAtlas(GOLD), buildAtlas(VIOLET)];
    digitIdx = [];
    for (let d = 0; d < 10; d++) digitIdx.push(ramp.indexOf(TT.digits[d]));

    /* scene + bloom caches (grid space) */
    scene = document.createElement('canvas');
    scene.width = Math.round(cols * cw * dpr);
    scene.height = Math.round(rows * ch * dpr);
    sctx = scene.getContext('2d');
    sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    bloom = document.createElement('canvas');
    bloom.width = Math.max(1, Math.round(cols * cw * dpr / 8));
    bloom.height = Math.max(1, Math.round(rows * ch * dpr / 8));
    bctx = bloom.getContext('2d');

    /* field: sample relief per cell (their reliefAt) */
    const n = cols * rows;
    fh = new Float32Array(n); fi = new Float32Array(n); fhl = new Float32Array(n);
    fseed = new Float32Array(n); fvar = new Float32Array(n);
    wallG = new Uint16Array(n); wallTick = new Float32Array(n).fill(-999);
    fmaskH = new Float32Array(n); printed = new Uint8Array(n);
    pointX = new Float32Array(n); pointY = new Float32Array(n);
    rateA = new Float32Array(n); churnSpeedA = new Float32Array(n);
    faceCells = []; texCells = [];
    Lx = MM.light[0]; Ly = MM.light[1]; Lz = MM.light[2];
    const ln = Math.hypot(Lx, Ly, Lz); Lx /= ln; Ly /= ln; Lz /= ln;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        const scx = gox + (c + 0.5) * cw, scy = goy + (r + 0.5) * ch;
        const px = (scx - cx) / S, py = -(scy - cy) / S;
        pointX[i] = px; pointY[i] = py;
        fseed[i] = hash21(c * 12.9898 + 78.233, r * 39.425 + 11.135);
        fvar[i] = 1 - JJ.brightnessSpread * hash11(fseed[i] * 13.3 + 0.7);
        fmaskH[i] = hash11(fseed[i] * 5.1 + 2.0);
        rateA[i] = 0.4 + hash11(fseed[i] * 7.7 + 4.1);
        churnSpeedA[i] = JJ.churnBaseRate + JJ.churnRate * Math.pow(hash11(fseed[i] * 91.7 + 0.3), JJ.churnSparsity);
        if (Math.abs(px) <= 1 && Math.abs(py) <= 1) {
          texCells.push(i);
          const v = Ht(px / PT, (py - MT) / PT);
          fh[i] = v.height;
          fi[i] = v.ink > 0 ? 0 : Math.min(-v.ink, 1);        // ink (dark)
          fhl[i] = v.ink > 0 ? Math.min(v.ink, 1) : 0;        // highlight
          if (v.height > 0) faceCells.push(i);
        }
        /* initial wall glyph */
        const pick = hash21(fseed[i] * 251.3, 0);
        let g = Math.floor((JJ.wallRampStart + (1 - JJ.wallRampStart) * pick) * RAMP_N);
        if (hash21(0, fseed[i] * 77.7) < JJ.digitShare) g = digitIdx[Math.floor(pick * 10)];
        wallG[i] = Math.min(g, RAMP_N - 1);
      }
    }
    printed = new Uint8Array(n);
    /* precomputes for the per-frame pass */
    rowStartA = new Float32Array(rows);
    rowSpeedA = new Float32Array(rows);
    for (let r = 0; r < rows; r++) {
      const typedY = (r + 0.5) / rows;
      rowStartA[r] = typedY * (AA.duration - AA.rowDuration)
        + (hash11(r + 3.7) - 0.5) * AA.rowJitter * (typedY > 0.001 ? 1 : 0);
      rowSpeedA[r] = 1 - AA.rowSpeedSpread * hash11(r * 1.37 + 11.1);
    }
    facePickA = new Float32Array(n);
    faceTickA = new Int32Array(n).fill(-1);
    lastA = new Float64Array(n).fill(-1);
    lastG = new Uint16Array(n).fill(65535);
    lastR = new Uint8Array(n).fill(255);
    scenePass(0, 0.016);
    bloomTick();
  };

  /* ── per-frame budgeted scene pass: print + face + churn, dirty-checked ── */
  const CURSOR_G = 65535;
  const AQT = 1 / 48;
  let frameNo = 0;

  const paint = (i, g, a, pal) => {
    const r = (i / cols) | 0, c = i % cols;
    sctx.clearRect(c * cw, r * ch, cw + 0.5, ch + 0.5);
    drawG(sctx, atlasOf[pal] || atlasA, g === CURSOR_G ? CURSOR_CH : ramp[g], pal, c * cw, r * ch, a);
    lastA[i] = a; lastG[i] = g; lastR[i] = pal;
  };

  /* their vertex math for one face cell → {g, a, red} */
  function faceState(i, uFaceS, breathe, eyeGlow, fsX, fsY, cellWw, cellWh, dimWall, t, gazeX, gazeY, swayX = 0, swayY = 0) {
    const sd = fseed[i];
    const r = (i / cols) | 0, c = i % cols;
    const px = pointX[i], py = pointY[i];

    /* churn flash (early-out: slow cells are dark) */
    const speed = churnSpeedA[i];
    const clock = t * speed + sd * 37;
    const fr = clock - Math.floor(clock);
    const eFlash = (fr / speed) * JJ.churnFlashDecay;
    const flash = eFlash < 5 ? JJ.churnFlash * Math.exp(-eFlash) : 0;
    const wallLevel = JJ.brightness * fvar[i] * dimWall * (1 + Math.min(flash, 2));

    /* warped face lookup: the head sways, leans toward the cursor, and
       ripples outward from every click / touch (index-space displacement) */
    let jc = c + swayX, jr = r + swayY;
    if (ripples.length) {
      const rs = rippleShift(px, py, t);
      jc += Math.round(rs[0]); jr += Math.round(rs[1]);
    }
    if (jc < 0 || jc >= cols || jr < 0 || jr >= rows) {
      return { g: wallG[i], a: Math.round(wallLevel * LEVEL / AQT) * AQT, pal: flash > 0.5 ? 2 : 0 };
    }
    const j = jr * cols + jc;
    const h0 = fh[j];
    if (h0 <= 0 || uFaceS <= 0) {
      return { g: wallG[i], a: Math.round(wallLevel * LEVEL / AQT) * AQT, pal: flash > 0.5 ? 2 : 0 };
    }
    const ink = fi[j], hl = fhl[j];
    const h = h0 * breathe;

    /* slope / lambert / cavity (their shade) */
    const hL = (jc > 0 ? fh[j - 1] : h0) * breathe;
    const hR = (jc < cols - 1 ? fh[j + 1] : h0) * breathe;
    const hU = (jr > 0 ? fh[j - cols] : h0) * breathe;
    const hD = (jr < rows - 1 ? fh[j + cols] : h0) * breathe;
    const slopeX = (hR - hL) * MM.shadeDepth * uFaceS / (2 * cellWw);
    /* their +y is UP; our rows go down → (up − down) matches their ahead/behind */
    const slopeY = (hU - hD) * MM.shadeDepth * uFaceS / (2 * cellWh);
    const nx = -slopeX, ny = -slopeY;
    const nl = Math.sqrt(nx * nx + ny * ny + 1);
    const lambert = Math.max((nx / nl) * Lx + (ny / nl) * Ly + (1 / nl) * Lz, 0) / Lz;
    const bend = (hR + hL - 2 * h) / (fsX * fsX) + (hD + hU - 2 * h) / (fsY * fsY);
    const cavity = Math.min(Math.max(bend * MM.cavityScale, -1), 1) * uFaceS;
    let shade = (MM.ambient + (1 - MM.ambient) * Math.pow(lambert, MM.shadeGamma) * Lz) / Lz
      * (1 - MM.cavityStrength * cavity);
    shade *= (1 - MM.inkDarken * ink) * (1 + MM.inkBrighten * hl);
    /* deeper relief contrast so brow, cheeks and grin read on the wall */
    shade = Math.pow(Math.max(shade, 0), 1.35);

    /* iris: gaussian glow × socket-ink mask (early-out away from eyes) */
    const irisR = NN.irisRadius * PT;
    let iris = 0;
    if (ink > 0.15 && Math.abs(py - eyePYg - gazeY) < irisR * 2.6) {
      const g1 = Math.abs(px - eyePXg - gazeX) < irisR * 2.6
        ? Math.exp(-(((px - eyePXg - gazeX) ** 2 + (py - eyePYg - gazeY) ** 2)) / (irisR * irisR)) : 0;
      const g2 = Math.abs(px + eyePXg - gazeX) < irisR * 2.6
        ? Math.exp(-(((px + eyePXg - gazeX) ** 2 + (py - eyePYg - gazeY) ** 2)) / (irisR * irisR)) : 0;
      const raw = Math.min(Math.max((ink - 0.15) / 0.45, 0), 1) * Math.max(g1, g2);
      iris = raw * Math.min(eyeGlow / NN.glow, 1.4);
    }

    /* cursor heat: brightness halo + denser glyphs + faster charset drift */
    const hdx = px - pnX, hdy = py - pnY;
    const heat = Math.exp(-(hdx * hdx + hdy * hdy) / 0.075) * (1 + 0.45 * surge);

    /* shimmer pick (cached per cell tick) */
    const fclock = t * MM.shimmerRate * rateA[i] + sd * 53;
    const ftick = Math.floor(fclock);
    if (ftick !== faceTickA[i]) { faceTickA[i] = ftick; facePickA[i] = hash21(sd * 173.1, ftick); }
    const facePick = facePickA[i];

    const dissolveH = h * (1 + (facePick - 0.5) * MM.dissolve);
    const mq = Math.min(Math.max(dissolveH / MM.edgeSoftness, 0), 1);
    const mask = (mq * mq * (3 - 2 * mq)) * uFaceS;
    const rampLevel = Math.min(Math.max(shade * MM.shadeToRamp + (facePick - 0.5) * MM.rampJitter + iris + heat * 0.16, 0), 0.999);
    let g = Math.floor(rampLevel * RAMP_N);
    /* animated charset: spatial sine waves cycle the glyph index, faster inside cursor heat */
    {
      const wave = Math.sin(t * 2.3 + sd * 47 + (px + py) * 9);
      g += Math.round(wave * (5.5 + heat * 4.5));
      if (g < 0) g = 0; else if (g > RAMP_N - 1) g = RAMP_N - 1;
    }
    const shimmer = 1 + MM.shimmerAmount * (facePick - 0.5);
    let level = wallLevel * (1 - mask)
      + (JJ.brightness * 0.95 * shade * (1 + MM.heightGlow * h)
        * (1 + (fvar[i] - 1) * 0.5) * shimmer) * mask * 1.5 * (1 + 0.6 * surge)
      + surge * 0.14 * mask;
    level += eyeGlow * iris;
    level += heat * 0.34 * mask;
    /* vibrant 4-tone palette: violet rim → crimson shadow → amber mid → gold heat */
    let pal = 0;
    const edge = 4 * mask * (1 - mask);
    if (iris * mask > NN.redThreshold) pal = 1;
    else if (edge > 0.5 && shade < 0.55) pal = 3;
    else if (heat > 0.4 && shade > 0.32) pal = 2;
    else if (hl > 0.3 && shade > 0.62) pal = 2;
    else if (shade < 0.4) pal = 1;
    if (pal === 2) level += 0.1;
    if (pal === 3) level += 0.07;
    if (fmaskH[i] >= mask && iris * mask <= NN.coreThreshold) g = wallG[i];
    if (iris * mask > NN.coreThreshold) g = CURSOR_G;
    const a = Math.min(Math.round(level * LEVEL / AQT) * AQT, 1.15);
    return { g, a, pal };
  }

  function scenePass(t, dt) {
    const uPrint = Math.min(t, AA.duration + 1);
    const uFace01 = Math.min(Math.max((t - (AA.duration + MM.delay)) / MM.riseDuration, 0), 1);
    const uFaceS = uFace01 * uFace01 * (3 - 2 * uFace01);
    const blink = blinkAt(t);
    const eyeGlow = NN.glow * Math.min(Math.max((t - (AA.duration + MM.delay + 1.3)) / 1.2, 0), 1)
      * (1 + 1.1 * surge) * blink;
    const breathe = 1 + (MM.breatheAmount + 0.05 * surge) * Math.sin(t * MM.breatheSpeed * Math.PI * 2);
    /* the head sways on its own and leans toward where you are pointing */
    const leanX = Math.max(-1, Math.min(1, ((pointer.x - cx) / S) * 2.2));
    const leanY = Math.max(-1, Math.min(1, (-(pointer.y - cy) / S) * 2.2));
    const swayX = Math.round(Math.sin(t * 0.6) * (1.2 + 0.9 * surge) + leanX * 1.1);
    const swayY = Math.round(Math.sin(t * 0.83 + 1.7) * (0.7 + 0.6 * surge) + leanY * 0.6);
    const cellWw = cw / (H / 2), cellWh = ch / (H / 2);
    const ne = (2 * S) / H;
    const fsX = cellWw / ne, fsY = cellWh / ne;
    const dimWall = 1 + (JJ.dimWhenFaceOut - 1) * uFaceS;

    /* gaze (their follow smoothing λ7) */
    const gk = 1 - Math.exp(-NN.followSmoothing * Math.min(Math.max(dt, 0.001), 0.2));
    const gxT = Math.min(Math.max(((pointer.x - cx) / S - eyePXg) / NN.fullDeflectionDistance, -1), 1) * NN.gazeRange[0] * PT;
    const gyT = Math.min(Math.max((-(pointer.y - cy) / S - eyePYg) / NN.fullDeflectionDistance, -1), 1) * NN.gazeRange[1] * PT;
    gazeX += (gxT - gazeX) * gk;
    gazeY += (gyT - gazeY) * gk;

    /* interactive relight: key light leans toward the cursor (face-space pointer) */
    pnX = (pointer.x - cx) / S;
    pnY = -(pointer.y - cy) / S;
    {
      const lx2 = MM.light[0] + Math.max(-1, Math.min(1, pnX)) * 0.55;
      const ly2 = MM.light[1] + Math.max(-1, Math.min(1, pnY)) * 0.4;
      const ln2 = Math.hypot(lx2, ly2, MM.light[2]) || 1;
      Lx = lx2 / ln2; Ly = ly2 / ln2; Lz = MM.light[2] / ln2;
    }

    sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = cols * rows;
    const __t0 = performance.now();
    let __paints = 0;
    for (let i = 0; i < n; i++) {
      const r = (i / cols) | 0, c = i % cols;
      const age = uPrint - rowStartA[r] - ((c + 0.5) / cols) * AA.rowDuration * rowSpeedA[r];
      if (age <= 0) continue;                                     // not printed yet
      const justPrinted = !printed[i];
      if (justPrinted) printed[i] = 1;
      const head = age < 0.17 ? Math.exp(-age * AA.headDecay) * AA.headGain : 0;
      const settling = age < 0.05;                                // cursor → final
      let st;
      if (fh[i] > 0 && uFaceS > 0) {
        st = faceState(i, uFaceS, breathe, eyeGlow, fsX, fsY, cellWw, cellWh, dimWall, t, gazeX, gazeY, swayX, swayY);
      } else {
        /* wall cell: churn flip check */
        const sd = fseed[i];
        const speed = churnSpeedA[i];
        const clock = t * speed + sd * 37;
        const tick = Math.floor(clock);
        let g = wallG[i];
        if (tick !== wallTick[i]) {
          wallTick[i] = tick;
          const pick = hash21(sd * 251.3, tick);
          g = Math.floor((JJ.wallRampStart + (1 - JJ.wallRampStart) * pick) * RAMP_N);
          if (hash21(tick, sd * 77.7) < JJ.digitShare) g = digitIdx[Math.floor(pick * 10)];
          wallG[i] = Math.min(g, RAMP_N - 1);
          g = wallG[i];
        }
        const fr = clock - tick;
        const eFlash = (fr / speed) * JJ.churnFlashDecay;
        const flash = eFlash < 5 ? JJ.churnFlash * Math.exp(-eFlash) : 0;
        const wallLevel = JJ.brightness * fvar[i] * dimWall * (1 + Math.min(flash, 2));
        st = { g, a: Math.min(Math.round(wallLevel * LEVEL / AQT) * AQT, 1.15), pal: flash > 0.5 ? 2 : 0 };
      }
      let g = age <= AA.cursorHold + 1e-4 ? CURSOR_G : st.g;
      let a = st.a + head;
      a = a > 1.2 ? 1.2 : a;
      a = Math.round(a / AQT) * AQT;
      if (justPrinted || settling || head > 0.02
        || g !== lastG[i] || a !== lastA[i] || st.pal !== lastR[i]) {
        paint(i, g, a, st.pal);
        __paints++;
      }
    }
    const __ms = performance.now() - __t0;
    const P = window.__prof || (window.__prof = { loop: 0, paints: 0, n: 0 });
    P.loop = P.loop * 0.9 + __ms * 0.1;
    P.paints = P.paints * 0.9 + __paints * 0.1;
    P.n = n;
  }

  function bloomTick() {
    if (window.__NB_NOBLOOM) return;
    bctx.setTransform(1, 0, 0, 1, 0, 0);
    bctx.clearRect(0, 0, bloom.width, bloom.height);
    bctx.imageSmoothingEnabled = true;
    bctx.drawImage(scene, 0, 0, bloom.width, bloom.height);   // /8 downscale ≈ blur
  }

  /* ── live state ─────────────────────────────────────────────────── */
  const pointer = { x: innerWidth / 2, y: innerHeight / 2 };
  let gazeX = 0, gazeY = 0, lastT = 0, pnX = 0, pnY = 0;
  let holdDown = false, surge = 0, lastRippleT = -1;
  const ripples = [];
  const eyePXg = Se.center[0] * PT, eyePYg = MT + Se.center[1] * PT;
  window.__gazeProbe = () => ({ l: (cx + (eyePXg + gazeX) * S), r: (cx + (-eyePXg + gazeX) * S) });

  /* occasional blink — irregular, so it feels alive rather than looped */
  const blinkAt = (t) => {
    const cyc = 5.6, ci = Math.floor(t / cyc), cp = t - ci * cyc;
    const bt = 3.2 + hash11(ci * 7.13 + 2.7) * 1.9;
    return cp > bt && cp < bt + 0.13 ? 0.05 : 1;
  };

  /* click ripples: face-space radial displacement rings (warp the relief) */
  const rippleShift = (px, py, t) => {
    let dx = 0, dy = 0;
    for (const rp of ripples) {
      const q = (t - rp.born) / rp.dur;
      if (q < 0 || q > 1) continue;
      const rad = rp.r0 + q * rp.spread;
      const ddx = px - rp.px, ddy = py - rp.py;
      const d = Math.sqrt(ddx * ddx + ddy * ddy) + 1e-4;
      const band = Math.exp(-((d - rad) * (d - rad)) / 0.012) * (1 - q) * (1 - q);
      dx += (ddx / d) * band * rp.amp;
      dy += (ddy / d) * band * rp.amp;
    }
    return [dx, dy];
  };
  const addRipple = (clientX, clientY, amp = 2.4, spread = 1.15, dur = 1.1) => {
    ripples.push({ px: (clientX - cx) / S, py: -(clientY - cy) / S, r0: 0.12, spread, amp, dur, born: tNow });
    if (ripples.length > 4) ripples.shift();
    lastRippleT = tNow;
  };
  const hintEl = document.getElementById('demonHint');
  const dismissHint = () => hintEl && hintEl.classList.add('is-gone');
  setTimeout(dismissHint, 9000);

  /* interactivity: move = gaze + relight · press/hold = surge + ripples ·
     drag = disturb the grid · space/enter = roar (keyboard) · esc = surface */
  addEventListener('pointermove', (e) => {
    pointer.x = e.clientX; pointer.y = e.clientY;
    if (holdDown && tNow - lastRippleT > 0.2) addRipple(e.clientX, e.clientY, 1.7, 0.9, 0.8);
  }, { passive: true });
  addEventListener('pointerdown', (e) => {
    pointer.x = e.clientX; pointer.y = e.clientY;
    holdDown = true; surge = 1;
    addRipple(e.clientX, e.clientY);
    dismissHint();
  }, { passive: true });
  const release = () => { holdDown = false; };
  addEventListener('pointerup', release, { passive: true });
  addEventListener('pointercancel', release, { passive: true });
  addEventListener('blur', release);
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { location.href = 'index.html'; return; }
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      if (e.repeat) return;
      holdDown = true; surge = 1;
      addRipple(cx, cy, 2.8, 1.35, 1.25);
      dismissHint();
    }
  });
  addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') holdDown = false; });

  /* bugs */
  const bugSeed = 7919;
  const bugs = [];
  const spawnBug = (t) => {
    const band = II.rowBand[0] + Math.random() * (II.rowBand[1] - II.rowBand[0]);
    bugs.push({
      col: II.edgeMargin + Math.floor(Math.random() * (cols - 2 * II.edgeMargin - 8)),
      row: Math.floor(band * rows),
      dir: Math.floor(Math.random() * 4),
      kind: Math.floor(Math.random() * 2),
      frame: 0, step: 0, turn: 0.4 + Math.random() * 1.2,
      born: t, next: t + II.interval[0] + Math.random() * (II.interval[1] - II.interval[0]),
      alive: true, respawn: 0,
    });
  };
  let bursts = [];
  let glitchUntil = -1, nextGlitch = ZZ.firstStart + 1.2, patches = [];
  const rnd = (() => { let s = ZZ.seed; return () => { s = (s * 48271) % 2147483647; return s / 2147483647; }; })();

  addEventListener('pointerdown', (e) => {
    if (reduced) return;
    const px = (e.clientX - cx) / S, py = -(e.clientY - cy) / S;
    /* pop a bug inside hit radius */
    for (const b of bugs) {
      if (!b.alive) continue;
      const bx = (gox + (b.col + 3) * cw - cx) / S, by = -(goy + (b.row + 1) * ch - cy) / S;
      if (Math.hypot(bx - px, by - py) < II.hitRadius) {
        b.alive = false; b.respawn = tNow + 4 + Math.random() * 4;
        const fx = gox + (b.col + 3) * cw, fy = goy + (b.row + 1) * ch;
        for (let k = 0; k < 10; k++) {
          const ang = Math.random() * Math.PI * 2, sp = (0.4 + Math.random()) * II.burstSpeed;
          bursts.push({ x: fx, y: fy, vx: Math.cos(ang) * sp * 90, vy: Math.sin(ang) * sp * 90 - 60,
            life: II.burstSeconds, seed: Math.random() * 6.28, ch: ramp[Math.floor((II.debrisRampStart + Math.random() * (1 - II.debrisRampStart)) * RAMP_N)] });
        }
        return;
      }
    }
    /* scramble crack on click */
    patches.push({ kind: 'scramble', x0: e.clientX - 60, y0: e.clientY - 40, w: 120, h: 80, born: tNow, dur: 0.4, split: 0 });
  }, { passive: true });

  /* ticker + name state */
  const tickerEl = document.getElementById('demonTicker');
  let tickTyped = 0;
  const totalTick = TICKER.reduce((n, l) => n + l.text.length, 0);

  let tNow = 0, lastFrame = performance.now(), raf = 0, running = true;

  /* overlays (cached) */
  let postStatic = null, grainFull = null, rollStrip = null;
  const buildOverlays = () => {
    /* scanlines + vignette composited ONCE → one blit per frame */
    postStatic = document.createElement('canvas');
    postStatic.width = Math.round(W * dpr);
    postStatic.height = Math.round(H * dpr);
    const p2 = postStatic.getContext('2d');
    p2.setTransform(dpr, 0, 0, dpr, 0, 0);
    const sc = document.createElement('canvas');
    sc.width = 3; sc.height = 3;
    const s2 = sc.getContext('2d');
    for (let y = 0; y < 3; y++) {
      s2.fillStyle = `rgba(0,0,0,${(0.07 * (0.5 + 0.5 * Math.cos((y * 2 * Math.PI) / 3))).toFixed(3)})`;
      s2.fillRect(0, y, 3, 1);
    }
    p2.fillStyle = p2.createPattern(sc, 'repeat');
    p2.fillRect(0, 0, W, H);
    const vg = p2.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.32, W / 2, H / 2, Math.max(W, H) * 0.72);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.62)');
    p2.fillStyle = vg; p2.fillRect(0, 0, W, H);
    /* grain: pre-noised oversized canvas, random source offset per frame */
    rollStrip = document.createElement('canvas');
    rollStrip.width = Math.max(1, Math.round(W * dpr));
    rollStrip.height = Math.max(1, Math.round(H * 0.09 * dpr));
    const rs = rollStrip.getContext('2d');
    rs.setTransform(dpr, 0, 0, dpr, 0, 0);
    const rr2 = rs.createLinearGradient(0, 0, 0, H * 0.09);
    rr2.addColorStop(0, 'rgba(255,255,255,0)');
    rr2.addColorStop(0.5, 'rgba(255,214,170,0.07)');
    rr2.addColorStop(1, 'rgba(255,255,255,0)');
    rs.fillStyle = rr2; rs.fillRect(0, 0, W, H * 0.09);
    grainFull = document.createElement('canvas');
    grainFull.width = Math.round(W * dpr) + 160;
    grainFull.height = Math.round(H * dpr) + 160;
    const g2 = grainFull.getContext('2d');
    const id = g2.createImageData(grainFull.width, grainFull.height);
    const d = id.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = (Math.random() * 255) | 0;
      d[i] = d[i + 1] = d[i + 2] = v;
      d[i + 3] = 26;
    }
    g2.putImageData(id, 0, 0);
  };

  const drawFrame = (t, dt) => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);

    /* barrel bands from scene cache (their uBarrel .4) */
    const uBar = 0.4;
    const bands = LOW_END ? 10 : 14;
    const shape2 = (W / H) * (W / H) + 1;
    ctx.imageSmoothingEnabled = !!window.__NB_BARREL_SMOOTH;
    if (window.__NB_NOBARREL) {
      ctx.drawImage(scene, Math.round(-gox * dpr), Math.round(-goy * dpr), Math.round(W * dpr), Math.round(H * dpr), 0, 0, W, H);
    } else {
    for (let b = 0; b < bands; b++) {
      const y0 = (b * H) / bands, y1 = y0 + H / bands;
      const dyC = ((y0 + y1) / 2 - H / 2) / (H / 2);
      const rr = (dyC * dyC) / (0.25 * shape2);
      const srcScale = (1 + uBar * rr) / (1 + uBar);
      const sw = W * srcScale, sh = (y1 - y0) * srcScale;
      const scx0 = ((W - sw) / 2 - gox);
      const scy0 = ((H / 2 + ((y0 + y1) / 2 - H / 2) * srcScale) - goy) - sh / 2;
      ctx.drawImage(scene,
        Math.round(scx0 * dpr), Math.round(scy0 * dpr), Math.round(sw * dpr), Math.round(sh * dpr),
        0, Math.round(y0), Math.ceil(W), Math.ceil(y1 - y0));
    }
    ctx.imageSmoothingEnabled = true;
    }

    /* bloom (source-over on black ≈ additive, far cheaper) — odd frames only:
       the bloom texture itself refreshes every 7th frame, so 30Hz display is identical */
    if (!window.__NB_NOBLOOM && !(frameNo & 1)) {
      ctx.save();
      ctx.globalAlpha = 0.33;
      ctx.drawImage(bloom, 0, 0, W, H);
      ctx.restore();
    }

    /* glitch patches: shifted strips + scramble blocks */
    if (patches.length) {
      patches = patches.filter((p) => t - p.born < p.dur);
      for (const p of patches) {
        const age = t - p.born;
        const jitter = Math.floor(t * ZZ.stepRate);
        if (p.kind === 'strip') {
          const sy = p.y0 * dpr, shh = p.h * dpr;
          const off = p.off * (age < p.dur * 0.6 ? 1 : 0.4);
          ctx.fillStyle = '#000';
          ctx.fillRect(0, p.y0, W, p.h + 1);
          ctx.drawImage(scene,
            Math.round((-gox + 0) * dpr), Math.round((p.y0 - goy) * dpr), Math.round(W * dpr), Math.round(shh),
            Math.round(off), p.y0, W, p.h + 1);
        } else {
          const cols2 = Math.max(2, Math.floor(p.w / cw));
          const rows2 = Math.max(2, Math.floor(p.h / ch));
          for (let ry = 0; ry < rows2; ry++) {
            for (let rx = 0; rx < cols2; rx++) {
              const gx = Math.round((p.x0 + rx * cw) / cw) * cw, gy = Math.round((p.y0 + ry * ch) / ch) * ch;
              if (gx < 0 || gy < 0 || gx + cw > W || gy + ch > H) continue;
              const chx = ramp[Math.floor(hash21(rx + jitter * 0.13, ry + jitter * 0.7) * RAMP_N)];
              drawG(ctx, atlasA, chx, false, gx, gy, 0.5 + 0.5 * hash21(ry, jitter + rx));
            }
          }
        }
      }
    }

    /* irises (live, red, gaze) */
    const uFaceNow = Math.min(Math.max((t - (AA.duration + MM.delay)) / MM.riseDuration, 0), 1);
    const eyeGlowNow = NN.glow * Math.min(Math.max((t - (AA.duration + MM.delay + 1.3)) / 1.2, 0), 1)
      * (1 + 0.9 * surge) * blinkAt(t);
    if (eyeGlowNow > 0.05 && uFaceNow > 0.55) {
      const irisR = NN.irisRadius * S;   // point→px
      for (const side of [-1, 1]) {
        const ex = cx + (side * eyePXg + gazeX) * S, ey = cy - (eyePYg + gazeY) * S;
        const c0 = Math.max(0, Math.floor((ex - irisR) / cw)), c1 = Math.min(cols - 1, Math.ceil((ex + irisR) / cw));
        const r0 = Math.max(0, Math.floor((ey - irisR) / ch)), r1 = Math.min(rows - 1, Math.ceil((ey + irisR) / ch));
        for (let r = r0; r <= r1; r++) {
          for (let c = c0; c <= c1; c++) {
            const cxp = gox + (c + 0.5) * cw, cyp = goy + (r + 0.5) * ch;
            const d = Math.hypot(cxp - ex, cyp - ey);
            if (d > irisR) continue;
            const q = d / irisR;
            const glow = Math.exp(-q * q * 2.2) * (eyeGlowNow / NN.glow);
            if (glow < 0.06) continue;
            const chx = q < 0.42 ? CURSOR_CH : q < 0.8 ? '*' : '·';
            drawG(ctx, atlasR, chx, true, gox + c * cw, goy + r * ch, Math.min(glow * (q < 0.42 ? 1.4 : 1), 1.1));
          }
        }
        if (eyeGlowNow > NN.glow * 0.4) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = 0.34 * Math.min(eyeGlowNow / NN.glow, 1);
          const gr = Math.max(irisR * 2.4, ch * 3);
          ctx.drawImage(glowSprite(gr, RED_GLOW), ex - gr, ey - gr);
          ctx.restore();
        }
      }
    }

    /* SUBHANSH decode (boot) */
    if (!reduced && t < 4.15) {
      const np = namePx();
      const total = NAME.length;
      let alpha = 1;
      if (t > 3.4) alpha = Math.max(0, 1 - (t - 3.4) / 0.7);
      const lockStep = 0.14, startT = 1.05;
      ctx.save();
      ctx.font = `500 ${np}px ${TT.fontFamily}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const widths = [...NAME].map((chx) => ctx.measureText(chx).width);
      const gap = np * 0.06;
      const totalW = widths.reduce((a, b) => a + b, 0) + gap * (total - 1);
      let x = cx - totalW / 2;
      const ny = cy - S * 0.05;
      for (let i = 0; i < total; i++) {
        const lockT = startT + i * lockStep;
        let chx = NAME[i], locked = t >= lockT;
        let jitterX = 0, a = alpha;
        if (!locked) {
          const scrambleT = Math.floor(t * 22);
          chx = ramp[(Math.floor(hash21(scrambleT + i * 7.7, i * 3.1) * RAMP_N))];
          a *= 0.55 + 0.45 * hash21(scrambleT, i);
        } else if (t > 3.4) {
          const g = hash21(Math.floor(t * 18), i * 5.3);
          if (g < 0.35) { chx = ramp[Math.floor(hash21(Math.floor(t * 24) + i, 9.1) * RAMP_N)]; jitterX = (g - 0.175) * np * 0.5; }
        }
        ctx.globalAlpha = Math.max(0, Math.min(1, a));
        ctx.fillStyle = locked && t <= 3.4 ? AMBER : (t > 3.4 ? RED : AMBER);
        if (locked && t <= 3.4) { ctx.shadowColor = AMBER; ctx.shadowBlur = np * 0.18; }
        else { ctx.shadowBlur = 0; }
        ctx.fillText(chx, x + widths[i] / 2 + jitterX, ny);
        x += widths[i] + gap;
      }
      ctx.restore();
    }

    /* bugs (their sprites, 18 cells/s) */
    if (!reduced) {
      if (t > AA.duration + 1.6 && bugs.length < II.max && Math.random() < dt * 0.7) spawnBug(t);
      for (let bi = bugs.length - 1; bi >= 0; bi--) {
        const b = bugs[bi];
        if (!b.alive) {
          if (t > b.respawn) { bugs.splice(bi, 1); spawnBug(t); }
          continue;
        }
        b.turn -= dt;
        if (b.turn <= 0 && Math.random() < II.turnChance * 6) { b.dir = Math.floor(Math.random() * 4); b.turn = 0.4 + Math.random(); }
        if (b.turn <= 0) b.turn = 0.4;
        b.step -= dt;
        if (b.step <= 0) {
          b.step = 1 / II.speed;
          b.frame ^= 1;
          const d = [[1, 0], [-1, 0], [0, 1], [0, -1]][b.dir];
          const nc = b.col + d[0], nr = b.row + d[1];
          if (nc < II.edgeMargin || nc > cols - II.edgeMargin - 7 || nr < Math.floor(II.rowBand[0] * rows) || nr > Math.floor(II.rowBand[1] * rows)) {
            b.dir = (b.dir + 2) % 4;
          } else { b.col = nc; b.row = nr; }
        }
        const sprite = BUGS[b.kind][b.frame];
        for (let sr = 0; sr < 3; sr++) {
          for (let sc = 0; sc < sprite[sr].length; sc++) {
            const chx = sprite[sr][sc];
            if (chx === ' ') continue;
            drawG(ctx, atlasA, chx, false, gox + (b.col + sc) * cw, goy + (b.row + sr) * ch, 1);
          }
        }
      }
      /* burst debris */
      bursts = bursts.filter((p) => (p.life -= dt) > 0);
      for (const p of bursts) {
        const age = II.burstSeconds - p.life;
        p.x += p.vx * dt; p.y += p.vy * dt;
        p.vy += 260 * II.burstGravity * dt;
        p.vx *= 1 - 1.6 * dt;
        const ember = Math.exp(-age * 2.2);
        const chx = age < 0.32 ? p.ch : ramp[Math.floor(hash21(p.seed, Math.floor(t * 20)) * RAMP_N)];
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, ember));
        ctx.translate(p.x, p.y);
        ctx.rotate(age * II.burstSpin * p.seed);
        drawG(ctx, age < 0.4 ? atlasR : atlasA, chx, age < 0.4, -cw / 2, -ch / 2, Math.max(0, ember));
        ctx.restore();
      }
      /* patch scheduling (their glitch z-config) */
      if (t > nextGlitch) {
        nextGlitch = t + ZZ.intervalMin + Math.random() * (ZZ.intervalMax - ZZ.intervalMin);
        const nP = 3 + Math.floor(Math.random() * 3);
        for (let i = 0; i < nP; i++) {
          if (Math.random() < ZZ.stripChance) {
            const hFrac = ZZ.stripHeight[0] + Math.random() * (ZZ.stripHeight[1] - ZZ.stripHeight[0]);
            patches.push({ kind: 'strip', y0: Math.random() * (H - hFrac * H), h: hFrac * H,
              off: (Math.random() < 0.5 ? -1 : 1) * (0.02 + Math.random() * ZZ.patchShift) * W,
              born: t, dur: ZZ.durationMin + Math.random() * (ZZ.durationMax - ZZ.durationMin) });
          } else {
            const wFrac = ZZ.blockWidth[0] + Math.random() * (ZZ.blockWidth[1] - ZZ.blockWidth[0]);
            const hFrac = ZZ.blockHeight[0] + Math.random() * (ZZ.blockHeight[1] - ZZ.blockHeight[0]);
            patches.push({ kind: 'scramble', x0: Math.random() * (W - wFrac * W), y0: Math.random() * (H - hFrac * H),
              w: wFrac * W, h: hFrac * H, born: t, dur: ZZ.durationMin + Math.random() * (ZZ.durationMax - ZZ.durationMin) });
          }
        }
      }
    }

    /* CRT post: scanlines+vignette (precomposited), roll, grain (their B-config) */
    if (postStatic && !window.__NB_NOPOST) ctx.drawImage(postStatic, 0, 0, W, H);
    const rollY = ((t * 0.045) % 1) * (H * 1.3) - H * 0.15;
    if (rollStrip) {
      ctx.save();
      ctx.globalAlpha = 0.7 + 0.3 * Math.sin(t * 2);
      ctx.drawImage(rollStrip, 0, rollY, W, H * 0.09);
      ctx.restore();
    }
    if (grainFull && !reduced && !LOW_END && !window.__NB_NOPOST && (frameNo & 1)) {
      const rx = (Math.random() * 160) | 0, ry = (Math.random() * 160) | 0;
      ctx.drawImage(grainFull, rx, ry, Math.round(W * dpr), Math.round(H * dpr), 0, 0, W, H);
    }

    /* ticker */
    if (tickerEl) {
      const target = reduced ? totalTick : Math.max(0, Math.floor((t - 0.4) * 44));
      if (target !== tickTyped) {
        tickTyped = Math.min(totalTick, target);
        let left = tickTyped;
        tickerEl.innerHTML = '';
        for (const line of TICKER) {
          const take = Math.max(0, Math.min(left, line.text.length));
          left -= take;
          if (take <= 0) break;
          const p = document.createElement('div');
          if (line.cls) p.className = line.cls;
          p.textContent = line.text.slice(0, take);
          tickerEl.appendChild(p);
        }
        if (tickTyped >= totalTick) tickerEl.classList.add('is-blink');
      }
    }
  };

  window.__t = () => tNow;
  window.__cell = (col, row) => {
    const i = row * cols + col;
    const uFace01 = Math.min(Math.max((tNow - (AA.duration + MM.delay)) / MM.riseDuration, 0), 1);
    const uFaceS = uFace01 * uFace01 * (3 - 2 * uFace01);
    const eyeGlow = NN.glow * Math.min(Math.max((tNow - (AA.duration + MM.delay + 1.3)) / 1.2, 0), 1);
    const breathe = 1 + MM.breatheAmount * Math.sin(tNow * MM.breatheSpeed * Math.PI * 2);
    const cellWw = cw / (H / 2), cellWh = ch / (H / 2);
    const ne = (2 * S) / H;
    const st = faceState(i, uFaceS, breathe, eyeGlow, cellWw / ne, cellWh / ne, cellWw, cellWh,
      1 + (JJ.dimWhenFaceOut - 1) * uFaceS, tNow, gazeX, gazeY);
    return { uFaceS: +uFaceS.toFixed(3), h: +fh[i].toFixed(3), ink: +fi[i].toFixed(2),
      a: +st.a.toFixed(3), g: st.g, red: st.pal === 1, pal: st.pal, printed: !!printed[i],
      col, row, cols, rows, cw: +cw.toFixed(1), ch: +ch.toFixed(1) };
  };
  const frame = (now) => {
    if (!running) return;
    const realDt = (now - lastFrame) / 1000;
    const dt = Math.min(0.05, realDt) || 0.016;   // capped for physics/gaze
    lastFrame = now;
    tNow += Math.min(realDt, 0.5);                // wall-clock for phases (never stalls)

    /* pulse: surge rises while pressed/held, relaxes back to idle */
    if (holdDown) surge += (1 - surge) * (1 - Math.exp(-10 * dt));
    else { surge *= Math.exp(-3.4 * dt); if (surge < 0.004) surge = 0; }
    for (let i = ripples.length - 1; i >= 0; i--) {
      if (tNow - ripples[i].born > ripples[i].dur) ripples.splice(i, 1);
    }

    scenePass(tNow, dt);
    if (frameNo++ % 7 === 0) bloomTick();
    drawFrame(tNow, dt);
    lastT = tNow;
    raf = requestAnimationFrame(frame);
  };

  const boot = () => {
    resize();
    buildOverlays();
    raf = requestAnimationFrame(frame);
  };
  let rsT = 0;
  addEventListener('resize', () => {
    clearTimeout(rsT);
    rsT = setTimeout(() => { resize(); buildOverlays(); }, 160);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { running = false; cancelAnimationFrame(raf); }
    else if (!running) { running = true; lastFrame = performance.now(); raf = requestAnimationFrame(frame); }
  });
  boot();
}
