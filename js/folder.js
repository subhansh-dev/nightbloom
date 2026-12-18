/* ═══════════════════════════════════════════════════════════════════
   folder.js — MODE 1 centrepiece.
   One huge hand-built ASCII folder, shaded with real depth, breathing
   slowly. Scroll is the narrative: the tab lifts, the front pocket
   opens, light spills, four species rise from the mouth — all scrubbed
   to scroll position, never triggered. Section flowers, morphing
   species labels and the runtime hero word live here too.
   ═══════════════════════════════════════════════════════════════════ */
import { C, RAMPS, layoutWord } from './glyphs.js';
import { plantFlower } from './flowers.js';
import { glowSprite } from './atlas.js';
import { clamp, lerp, expoOut, smoothstep } from './util.js';

const FW = 62, FH = 26;          // folder grid
const RAMP_LIGHT = ' .:-=+*#%@';

const put = (g, x, y, ch) => {
  x = Math.round(x); y = Math.round(y);
  if (y >= 0 && y < FH && x >= 0 && x < FW && ch !== ' ') g[y][x] = ch;
};
const putStr = (g, x, y, s) => { for (let i = 0; i < s.length; i++) put(g, x + i, y, s[i]); };
const newGrid = () => Array.from({ length: FH }, () => new Array(FW).fill(' '));
const gridCells = (g, extra = {}) => {
  const cells = [];
  for (let y = 0; y < FH; y++) {
    for (let x = 0; x < FW; x++) {
      const ch = g[y][x];
      if (ch === ' ') continue;
      cells.push(Object.assign({ x: x - FW / 2, y, ch, color: C.BONE, a: 1 }, extra, {
        _row: y, _col: x,
      }));
    }
  }
  return cells;
};

/* ── hand-built folder art ─────────────────────────────────────────── */
function buildFolderArt() {
  const back = newGrid(), front = newGrid(), light = newGrid();

  /* BACK sheet: tab on the left, body below, edges catching the light */
  for (let x = 3; x <= 16; x++) put(back, x, 0, '_');   // tab top edge
  put(back, 17, 1, '_');                                // slope step 1
  put(back, 18, 2, '_'); put(back, 19, 2, '_');         // slope step 2
  for (let x = 3; x <= 58; x++) put(back, x, 3, '_');   // body top edge
  for (let y = 0; y <= 24; y++) put(back, 3, y, '|');   // left edge
  for (let y = 3; y <= 24; y++) put(back, 58, y, '|');  // right edge
  for (let x = 3; x <= 58; x++) put(back, x, 24, '_');  // bottom edge
  /* tab face shading + imperfections */
  for (let y = 1; y <= 2; y++) for (let x = 4; x <= 16; x++) {
    if ((x * 5 + y * 3) % 4 !== 0) put(back, x, y, y === 1 ? ':' : '.');
  }
  put(back, 8, 2, ')'); put(back, 8, 1, '(');          // staple
  put(back, 59, 7, "'"); put(back, 58, 7, ' ');        // nick in the edge…
  put(back, 58, 8, '`');                               // …and its scar
  put(back, 30, 3, '`');                               // dent on the top edge

  /* LIGHT — restraint: black is the material, light is a suggestion.
     Sparse glow rising toward the mouth; the papers carry the detail. */
  for (let y = 4; y <= 14; y++) {
    const dens = y >= 12 ? 0.16 : 0.05 + (y - 4) * 0.022;   // 5% → 16%
    const ramp = y >= 12 ? '#%' : y > 8 ? ':-' : '.:';
    for (let x = 4; x <= 57; x++) {
      const v = ((x * 7 + y * 13) % 23) / 23;
      if (v < dens) put(light, x, y, ramp[(x + y) % ramp.length]);
    }
  }
  /* the glowing seam where the lid meets the light */
  for (let x = 5; x <= 56; x++) if ((x * 5) % 3 !== 0) put(light, x, 11, '=');
  for (let x = 6; x <= 55; x++) if ((x * 7) % 4 !== 2) put(light, x, 12, '*');
  /* sheet 2 (behind, dimmer) */
  putStr(light, 34, 4, '________________');
  for (let y = 5; y <= 9; y++) { put(light, 34, y, '|'); put(light, 50, y, '|'); }
  putStr(light, 34, 10, '----------------');
  for (let y = 6; y <= 9; y++) for (let x = 35; x <= 49; x++) {
    if ((x + y) % 3 === 0) put(light, x, y, '.');
  }
  /* sheet 1 (front, brighter, typed lines) */
  putStr(light, 24, 5, '____________________');
  for (let y = 6; y <= 10; y++) { put(light, 24, y, '|'); put(light, 44, y, '|'); }
  putStr(light, 24, 11, '====================');
  for (let x = 25; x <= 43; x++) {
    if (x % 3 !== 2) put(light, x, 7, '=');
    if (x % 4 !== 3) put(light, x, 8, '-');
    if (x % 3 === 1) put(light, x, 9, ':');
  }

  /* FRONT pocket: bright top edge, breathing gradient, stamp + crease */
  for (let x = 5; x <= 56; x++) put(front, x, 12, '_');
  /* thumb notch */
  put(front, 29, 12, ' '); put(front, 30, 12, ' '); put(front, 31, 12, ' ');
  put(front, 28, 13, '.'); put(front, 29, 13, '-'); put(front, 30, 13, '-');
  put(front, 31, 13, '-'); put(front, 32, 13, '.');
  for (let y = 13; y <= 23; y++) { put(front, 5, y, '|'); put(front, 56, y, '|'); }
  for (let x = 5; x <= 56; x++) put(front, x, 24, '_'); // bottom lip
  /* face shading: bright under the lip, fading to black, then dust */
  putStr(front, 6, 13, '==================================================');
  for (let x = 6; x <= 55; x++) {
    if ((x * 5) % 3 !== 0) put(front, x, 14, '-');
    if ((x * 7) % 5 < 2) put(front, x, 15, ':');
  }
  for (let y = 16; y <= 22; y++) {
    for (let x = 6; x <= 55; x++) {
      const v = (x * 7 + y * 13) % 17;
      if (v < (y > 19 ? 2 : 3)) put(front, x, y, '.');
      else if (v === 5) put(front, x, y, ':');
    }
  }
  for (let x = 6; x <= 55; x++) if ((x * 3) % 4 !== 1) put(front, x, 23, ':');
  /* crease + stamp + clip */
  putStr(front, 12, 18, '- - - - - - - -');
  putStr(front, 36, 15, '-----------------');
  putStr(front, 36, 16, 'GROWN IN THE DARK');
  putStr(front, 36, 17, '-----------------');
  put(front, 8, 12, ')'); put(front, 8, 13, '(');      // paperclip
  put(front, 47, 20, '`'); put(front, 48, 21, '.');    // fingerprint smudge

  return { back, front, light };
}

/* light rays fanning out of the mouth */
function buildRays() {
  const cells = [];
  const mouthX = 0, mouthY = 11;           // local cell coords (centre-x based)
  const rays = 11;
  for (let r = 0; r < rays; r++) {
    const ang = lerp(-1.25, 1.25, r / (rays - 1));   // fan
    const dirX = Math.sin(ang), dirY = -Math.cos(ang);
    for (let k = 1; k <= 6; k++) {
      const ch = Math.abs(dirX) < 0.22 ? '|' : dirX > 0 ? '/' : '\\';
      cells.push({
        x: mouthX + dirX * k * 1.55,
        y: mouthY + dirY * k * 1.35,
        ch, color: C.BONE,
        a: (1 - k / 7) * 0.6,
      });
    }
  }
  /* a few sparks riding the light */
  const sparks = [[-6.5, 6.2], [7.2, 5.4], [-3.4, 4.1], [4.6, 3.2], [0.4, 2.2]];
  for (const [sx, sy] of sparks) {
    cells.push({ x: sx, y: sy, ch: '✦', color: C.SUN, a: 0.85 });
    cells.push({ x: sx + 0.8, y: sy - 1.1, ch: '·', color: C.BONE, a: 0.5 });
  }
  return cells;
}

const SPECIES_ORDER = ['lotus', 'foxglove', 'sunflower', 'moonflower'];
const LABEL_WORDS = { lotus: 'LOTUS', foxglove: 'FOXGLOVE', sunflower: 'SUNFLOWER', moonflower: 'MOONFLOWER' };
const SPECIES_COLOR = { lotus: C.LOTUS, foxglove: C.FOX, sunflower: C.SUN, moonflower: C.MOON };

function wordCells(text, color) {
  const lw = layoutWord(text, { tracking: 1 });
  return {
    cells: lw.cells.map((c) => ({ x: c.x - lw.w / 2, y: c.y, ch: c.ch, color, a: 1 })),
    w: lw.w, h: lw.h,
  };
}

export class FolderScene {
  constructor({ field, orb, onBloom }) {
    this.field = field;
    this.orb = orb;
    this.onBloom = onBloom || (() => {});
    this.shapes = { back: null, light: null, rays: null, front: null };
    this.hero = null;
    this.flowers = [];        // per-section species
    this.accents = [];        // blue-flax accents beside the mains
    this.mouth = [];          // sprouting from the mouth during the open
    this.label = null;
    this.active = -1;
    this.globalA = 1;
    this.open = 0;
    this.built = false;
    this._bloomed = new Set();
    this._dims = { W: 0, H: 0 };
  }

  /* ── build / rebuild on resize ───────────────────────────────────── */
  build(W, H) {
    const prevOpen = this.open;
    this.clear(true);
    const { back, front, light } = buildFolderArt();
    const size = W < 760 ? 13 : 15;
    const opts = { size, stiff: 1.1, maxDisp: 84 };
    this.shapes.back = this.field.addShape(gridCells(back), opts);
    this.shapes.light = this.field.addShape(gridCells(light), { size, stiff: 1.1, maxDisp: 84 });
    this.shapes.rays = this.field.addShape(buildRays(), { size, stiff: 1.4, maxDisp: 60 });
    this.shapes.front = this.field.addShape(gridCells(front), { size, stiff: 1.1, maxDisp: 84 });
    this.shapes.light.alpha = 0;
    this.shapes.rays.alpha = 0;
    this.shapes.back.alpha = 0;
    this.shapes.front.alpha = 0;

    /* tab cells & front cells get marked for the open choreography */
    for (const c of this.shapes.back.cells) c._tab = c._row <= 3 && c._col <= 22;
    for (const c of this.shapes.front.cells) c._front = c._row >= 12;

    /* runtime hero word — sized from its DOM box */
    const heroBox = document.querySelector('.hero__word');
    if (heroBox) {
      const r = heroBox.getBoundingClientRect();
      const lw = layoutWord('NIGHTBLOOM', { tracking: 1 });
      const sizeH = r.height / (lw.h * 0.86);
      const sizeW = r.width / (lw.w * 0.62);
      const hs = clamp(Math.min(sizeH, sizeW), 8, 64);
      this.hero = this.field.addShape(
        lw.cells.map((c) => ({ x: c.x - lw.w / 2, y: c.y, ch: c.ch, color: C.BONE, a: 1 })),
        { x: r.left + r.width / 2, y: r.top - 24, size: hs, stagger: 3, cwFactor: 0.62, chhFactor: 0.86, stiff: 2.6, maxDisp: 26 }
      );
      this.hero._box = r;
    }

    /* section flowers (anchored each frame to their section's rect) */
    this.flowers = SPECIES_ORDER.map((name, i) => {
      const sh = plantFlower(this.field, name, { x: -999, y: -999, seed: 101 + i * 53 });
      sh.growth = 0; sh.alpha = 0;
      sh._sec = document.getElementById(['lotus', 'foxglove', 'sunflower', 'moonflower'][i]);
      sh._idx = i;
      sh._targetA = 0;
      return sh;
    });

    /* mouth flowers sprouting during the open */
    this.mouth = SPECIES_ORDER.map((name, i) => {
      const sh = plantFlower(this.field, name, { x: -999, y: -999, seed: 7 + i * 91, scale: 0.52 });
      sh.growth = 0; sh.alpha = 0;
      return sh;
    });

    /* blue-flax accents — the flax poster's flowers, two styles */
    const ACCENTS = [
      { name: 'flax',     sec: 'lotus',     side: 0.885 },
      { name: 'flaxlace', sec: 'foxglove',  side: 0.115 },
      { name: 'flax',     sec: 'sunflower', side: 0.885 },
      { name: 'flaxlace', sec: 'moonflower', side: 0.115 },
    ];
    this.accents = ACCENTS.map((a, i) => {
      const sh = plantFlower(this.field, a.name, { x: -999, y: -999, seed: 311 + i * 71, scale: 0.55 });
      sh.growth = 0; sh.alpha = 0;
      sh._sec = document.getElementById(a.sec);
      sh._side = a.side;
      return sh;
    });

    /* morphing species label */
    const first = wordCells(LABEL_WORDS.lotus, SPECIES_COLOR.lotus);
    this.label = this.field.addShape(first.cells, {
      x: -999, y: -999, size: W < 760 ? 17 : 22, alpha: 0,
      cwFactor: 0.62, chhFactor: 0.86, stiff: 2.6, maxDisp: 26,
    });
    this.label._word = 'lotus';

    this.open = prevOpen;
    this.built = true;
    this._dims = { W, H };
  }

  clear(removeHero = true) {
    for (const k of ['back', 'light', 'rays', 'front']) {
      if (this.shapes[k]) this.field.removeShape(this.shapes[k]);
      this.shapes[k] = null;
    }
    for (const sh of [...this.flowers, ...this.mouth, ...this.accents]) this.field.removeShape(sh);
    this.flowers = []; this.mouth = []; this.accents = [];
    if (this.label) { this.field.removeShape(this.label); this.label = null; }
    if (removeHero && this.hero) { this.field.removeShape(this.hero); this.hero = null; }
    this.built = false;
  }

  setGlobalAlpha(a) {
    this.globalA = a;
    /* apply immediately — the folder must be dark while the film plays */
    if (this.hero) this.hero.alpha = a;
    if (this.shapes.back) this.shapes.back.alpha = a;
    if (this.shapes.front) this.shapes.front.alpha = a;
    if (this.label) this.label.alpha = 0;
  }

  /* ── per-frame choreography ──────────────────────────────────────── */
  update(dt, t, scrollY) {
    if (!this.built) return;
    const W = innerWidth, H = innerHeight;
    const mobile = W < 760;

    /* scroll progress through the opening beat */
    const openSec = document.querySelector('.panel--open');
    let p = 0;
    if (openSec) {
      const r = openSec.getBoundingClientRect();
      p = clamp((H * 0.92 - r.top) / (r.height * 0.72), 0, 1);
    }
    /* keep it fully open once we're into the sections */
    const lotus = document.getElementById('lotus');
    if (lotus && lotus.getBoundingClientRect().top < H * 0.6) p = 1;
    this.open = p;

    const lift = expoOut(clamp(p / 0.3, 0, 1));          // travel to centre
    const tabLift = smoothstep(clamp((p - 0.12) / 0.3, 0, 1));
    const frontOpen = expoOut(clamp((p - 0.32) / 0.5, 0, 1));
    const lightA = clamp((p - 0.3) / 0.35, 0, 1);
    const raysA = clamp((p - 0.48) / 0.4, 0, 1) * 0.9;

    /* anchor: resting at the right of the hero → centred while opening */
    const fit = clamp((W * (mobile ? 0.94 : 0.6)) / (FW * 9), 0.5, 1.12);
    const folderH = FH * 15 * 1.18 * fit;
    const restX = mobile ? W * 0.5 : W * 0.66;
    const restY = mobile ? H * 0.6 : Math.max(H * 0.34, H - folderH - 40);
    const openX = W * 0.5;
    const openY = clamp((H - folderH) * 0.32, 70, H * 0.3);
    const ax = lerp(restX, openX, lift);
    const ay = lerp(restY, openY, lift);
    const breathe = 1 + Math.sin(t * 0.9) * 0.007;
    const scale = fit * breathe * lerp(0.96, 1.02, lift);
    const bob = Math.sin(t * 0.7) * 3;

    /* folder recedes to a ghost once the sections take the stage */
    const lotusR = lotus ? lotus.getBoundingClientRect() : null;
    const recede = lotusR ? clamp((H * 0.5 - lotusR.top) / (H * 0.55), 0, 1) : 0;
    const folderA = this.globalA * (1 - recede);

    const { back, light, rays, front } = this.shapes;
    for (const sh of [back, light, rays, front]) {
      if (!sh) continue;
      sh.x = ax; sh.y = ay + bob; sh.scale = scale; sh.rot = Math.sin(t * 0.55) * 0.0035;
    }
    back.alpha = folderA;
    front.alpha = folderA;
    light.alpha = folderA * lightA;
    rays.alpha = folderA * raysA;

    /* tab lifts, brightens */
    back.tick = (tt, dt2, sh) => {
      const chh = sh.chh;
      for (let k = 0; k < sh.cells.length; k++) {
        const c = sh.cells[k];
        if (!c._tab) { c.lx = c.ox; c.ly = c.oy; c.a = 1; continue; }
        c.lx = c.ox;
        c.ly = c.oy - tabLift * 1.35 * chh;
        c.a = 1 + tabLift * 0.0; // brightness via glow instead
      }
    };
    /* front pocket tilts down and open, revealing the spill */
    front.tick = (tt, dt2, sh) => {
      const chh = sh.chh;
      for (let k = 0; k < sh.cells.length; k++) {
        const c = sh.cells[k];
        if (!c._front) { c.lx = c.ox; c.ly = c.oy; c.a = 1; continue; }
        const hn = clamp((c._row - 12) / 12, 0, 1);
        c.lx = c.ox + frontOpen * hn * 0.5 * chh * 0.4;
        c.ly = c.oy + frontOpen * (3.6 * (1 - hn) + 0.25) * chh;
        c.a = 1;
      }
      /* brighten the lip as it opens */
      void tt;
    };
    /* interior rows behind the pocket fade in with the opening */
    light.tick = (tt, dt2, sh) => {
      for (let k = 0; k < sh.cells.length; k++) {
        const c = sh.cells[k];
        c.a = c._row >= 12 ? frontOpen : 1;
      }
    };
    rays.tick = () => {};

    /* glow spill drawn by main */
    this.glow = { x: ax, y: ay + bob + 11 * 15 * scale, r: 170 * scale, a: folderA * lightA * 0.55 };

    /* orb leans on the tab while the folder opens */
    if (p > 0.08 && p < 0.92) {
      this.orbAssist = {
        x: ax - 18 * scale, y: ay + bob - 2.2 * 15 * scale,
        w: Math.sin(clamp((p - 0.08) / 0.2, 0, 1) * Math.PI) * 0.62,
      };
    } else this.orbAssist = null;

    /* ── mouth flowers sprout from the folder as it opens ── */
    const mX = ax, mY = ay + bob + 11.4 * 15 * 1.18 * scale * 0.98;
    this.mouth.forEach((sh, i) => {
      const local = clamp((p - (0.42 + i * 0.11)) / 0.2, 0, 1);
      const g = expoOut(local);
      sh.growth = g;
      sh.alpha = this.globalA * clamp(local * 2.4, 0, 1) * (1 - recede);
      sh.x = mX + (i - 1.5) * 88 * scale * (W < 760 ? 0.72 : 1);
      sh.y = mY + (i % 2 ? 10 : -6) * scale;
      sh.scale = scale * 0.33;
      if (g > 0.94 && !this._bloomed.has('m' + i)) {
        this._bloomed.add('m' + i);
        this.onBloom(i);
      }
      /* once the real sections arrive, the mouth flowers dissolve */
      if (recede > 0.55 && sh.alpha > 0 && !sh._gone) {
        sh._gone = true;
        this.field.scatterShape(sh, { vy: -140, spread: 220, fade: false });
        sh.alpha = 0;
      }
    });

    /* ── section flowers: scrubbed growth + wilt from their rects ── */
    this.flowers.forEach((sh, i) => {
      const el = sh._sec;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const vis = clamp((H - r.top) / (H * 0.72), 0, 1);
      const passed = clamp(-r.top / (H * 0.85), 0, 1);
      const inView = r.bottom > -H * 0.4 && r.top < H * 1.3;
      sh.visible = inView || sh.growth > 0.01;
      if (!inView && sh.growth === 0) { sh.alpha = 0; return; }

      if (mobile) {
        sh.x = W * 0.78;
        sh.y = r.top + r.height * 0.9;
        sh.scale = 0.6;
        sh._targetA = 0.8;
      } else {
        const leftText = i % 2 === 0;   // lotus & sunflower text left → flower right
        sh.x = leftText ? W * 0.745 : W * 0.255;
        sh.y = r.top + r.height * 0.8;
        sh.scale = clamp(W / 1500, 0.72, 1.0);
        sh._targetA = 1;
      }
      sh.growth = expoOut(vis);
      sh.wilt = passed;
      sh.alpha = this.globalA * sh._targetA * clamp(vis * 2.2, 0, 1);
      if (sh.growth > 0.95 && !this._bloomed.has('s' + i)) {
        this._bloomed.add('s' + i);
        this.onBloom(i + 4);
      }
    });

    /* flax accents ride the same scrub, tucked to the outer edge */
    this.accents.forEach((sh) => {
      const el = sh._sec;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const vis = clamp((H - r.top) / (H * 0.72), 0, 1);
      const passed = clamp(-r.top / (H * 0.85), 0, 1);
      const inView = r.bottom > -H * 0.4 && r.top < H * 1.3;
      sh.visible = inView || sh.growth > 0.01;
      if (!inView && sh.growth === 0) { sh.alpha = 0; return; }
      if (mobile) {
        sh.x = W * (sh._side > 0.5 ? 0.15 : 0.85);
        sh.y = r.top + r.height * 0.93;
        sh.scale = 0.4;
      } else {
        sh.x = W * sh._side;
        sh.y = r.top + r.height * 0.82;
        sh.scale = clamp(W / 1500, 0.7, 1) * 0.6;
      }
      sh.growth = expoOut(vis);
      sh.wilt = passed;
      sh.alpha = this.globalA * clamp(vis * 2.2, 0, 1) * 0.9;
    });

    /* ── species label: morphs between words as sections change ── */
    if (this.label) {
      const act = this.active >= 0 ? SPECIES_ORDER[this.active] : null;
      if (act && this.label._word !== act) {
        const wc = wordCells(LABEL_WORDS[act], SPECIES_COLOR[act]);
        this.field.morphShape(this.label, wc.cells, { dur: 760, stagger: 6 });
        this.label._word = act;
        this.label.chars = new Set(wc.cells.map((c) => c.ch));
      }
      const sec = this.active >= 0 ? this.flowers[this.active] : null;
      const r = sec && sec._sec ? sec._sec.getBoundingClientRect() : null;
      if (r && this.active >= 0) {
        const vis = clamp((H - r.top) / (H * 0.72), 0, 1) * clamp((r.bottom - H * 0.12) / (H * 0.4), 0, 1);
        const leftText = this.active % 2 === 0;
        const mobileL = W < 760;
        const fl = this.flowers[this.active];
        this.label.x = mobileL ? W * 0.5 : (leftText ? W * 0.745 : W * 0.255);
        this.label.scale = mobileL ? 0.62 : clamp(W / 1500, 0.7, 1);
        /* sit the word just above the flower's highest petal, clear of the header */
        const flowerTop = fl ? fl.y - (fl.flower ? fl.flower.h : 20) * fl.chh * fl.scale : r.top + 200;
        this.label.y = Math.max(r.top + 104, flowerTop - this.label.chh * this.label.scale * 8);
        this.label.alpha = this.globalA * vis * 0.95;
      } else {
        this.label.alpha = 0;
      }
    }
  }

  /** draw the mouth glow (additive) — called by main after the field */
  drawOverlay(ctx) {
    const g = this.glow;
    if (!g || g.a <= 0.01) return;
    const sprite = glowSprite(g.r, '#EDE6D6');
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = g.a;
    ctx.drawImage(sprite, g.x - g.r, g.y - g.r * 0.7);
    ctx.restore();
  }

  setActive(i) {
    this.active = i;
  }

  /** hero word follows its DOM box (scroll) */
  syncHero() {
    if (!this.hero || !this.hero._box) return;
    const el = document.querySelector('.hero__word');
    if (!el) return;
    const r = el.getBoundingClientRect();
    this.hero.x = r.left + r.width / 2;
    this.hero.y = r.top - 24;
    this.hero.alpha = this.globalA;
  }

  /** mode toggle: hide/show without losing state */
  setVisible(v) {
    const all = [
      ...Object.values(this.shapes),
      ...this.flowers, ...this.mouth, ...this.accents,
      this.hero, this.label,
    ].filter(Boolean);
    for (const sh of all) sh.visible = v;
  }
}
