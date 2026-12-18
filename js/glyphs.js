/* ═══════════════════════════════════════════════════════════════════
   glyphs.js — hand-picked ramps, the strict palette, and the 5×7
   pixel font that builds display words at runtime.
   ═══════════════════════════════════════════════════════════════════ */

/* ── palette: black, bone, four accents + moss for the world ────────── */
export const PALETTE = [
  '#EDE6D6', // 0 bone
  '#FF8FA3', // 1 lotus      · petal-pink
  '#B47CFF', // 2 foxglove   · violet
  '#FFB347', // 3 sunflower  · amber
  '#8FE8DF', // 4 moonflower · deep cyan
  '#A8C69F', // 5 moss       · world grass (light out of darkness)
  '#5E5A50', // 6 ash        · deep structure
  '#99CCFF', // 7 sky        · blue-flax petals
  '#6699FF', // 8 skydeep    · blue-flax lace
];
export const C = { BONE: 0, LOTUS: 1, FOX: 2, SUN: 3, MOON: 4, MOSS: 5, ASH: 6, SKY: 7, SKY2: 8 };

export const SPECIES = {
  lotus:      { color: C.LOTUS, hex: '#FF8FA3' },
  foxglove:   { color: C.FOX,   hex: '#B47CFF' },
  sunflower:  { color: C.SUN,   hex: '#FFB347' },
  moonflower: { color: C.MOON,  hex: '#8FE8DF' },
};

/* ── glyph ramps: one per material, density = light ───────────────────
   hand-ordered soft → dense so shading reads as drawing, not noise   */
export const RAMPS = {
  // free-floating dust / petals  (sparse, soft)
  soft:  ".·:;~*'`",
  // stems, branches, structure  (directional)
  stem:  "|/\\(){}",
  // water, falls, mist          (vertical, dripping)
  water: "|:!;",
  // highlights, fairies, sparks (bright, rare)
  spark: "✦˚*·+",
  // folder surfaces: light → dark shading of one material
  folder: " .:-=+*#%@",
  // foliage / grass
  grass: ".,'`",
  // rock / hard mass
  rock: "░▒▓#",   // (kept as fallback density blocks for world silhouettes)
  // clouds
  cloud: ".,:;~",
  // the orb itself (bright core outward)
  orb: "@#%*+=·.",
};

/* pick a ramp char deterministically from a 0..1 value */
export function rampChar(ramp, t) {
  const i = clampIdx(Math.floor(t * ramp.length), ramp.length);
  return ramp[i];
}
const clampIdx = (i, n) => (i < 0 ? 0 : i >= n ? n - 1 : i);

/* ══ 5×7 PIXEL FONT ════════════════════════════════════════════════
   hand-set; every display word on the site is grown from this        */
const F = {
  'A': [' ### ', '#   #', '#   #', '#####', '#   #', '#   #', '#   #'],
  'B': ['#### ', '#   #', '#   #', '#### ', '#   #', '#   #', '#### '],
  'C': [' ####', '#    ', '#    ', '#    ', '#    ', '#    ', ' ####'],
  'D': ['#### ', '#   #', '#   #', '#   #', '#   #', '#   #', '#### '],
  'E': ['#####', '#    ', '#    ', '#### ', '#    ', '#    ', '#####'],
  'F': ['#####', '#    ', '#    ', '#### ', '#    ', '#    ', '#    '],
  'G': [' ####', '#    ', '#    ', '#  ##', '#   #', '#   #', ' ####'],
  'H': ['#   #', '#   #', '#   #', '#####', '#   #', '#   #', '#   #'],
  'I': ['#####', '  #  ', '  #  ', '  #  ', '  #  ', '  #  ', '#####'],
  'J': ['  ###', '   # ', '   # ', '   # ', '   # ', '#  # ', ' ##  '],
  'K': ['#   #', '#  # ', '# #  ', '##   ', '# #  ', '#  # ', '#   #'],
  'L': ['#    ', '#    ', '#    ', '#    ', '#    ', '#    ', '#####'],
  'M': ['#   #', '## ##', '# # #', '# # #', '#   #', '#   #', '#   #'],
  'N': ['#   #', '##  #', '# # #', '#  ##', '#   #', '#   #', '#   #'],
  'O': [' ### ', '#   #', '#   #', '#   #', '#   #', '#   #', ' ### '],
  'P': ['#### ', '#   #', '#   #', '#### ', '#    ', '#    ', '#    '],
  'Q': [' ### ', '#   #', '#   #', '#   #', '# # #', '#  # ', ' ## #'],
  'R': ['#### ', '#   #', '#   #', '#### ', '# #  ', '#  # ', '#   #'],
  'S': [' ####', '#    ', '#    ', ' ### ', '    #', '    #', '#### '],
  'T': ['#####', '  #  ', '  #  ', '  #  ', '  #  ', '  #  ', '  #  '],
  'U': ['#   #', '#   #', '#   #', '#   #', '#   #', '#   #', ' ### '],
  'V': ['#   #', '#   #', '#   #', '#   #', '#   #', ' # # ', '  #  '],
  'W': ['#   #', '#   #', '#   #', '# # #', '# # #', '## ##', '#   #'],
  'X': ['#   #', '#   #', ' # # ', '  #  ', ' # # ', '#   #', '#   #'],
  'Y': ['#   #', '#   #', ' # # ', '  #  ', '  #  ', '  #  ', '  #  '],
  'Z': ['#####', '    #', '   # ', '  #  ', ' #   ', '#    ', '#####'],
  '0': [' ### ', '#   #', '#  ##', '# # #', '##  #', '#   #', ' ### '],
  '1': ['  #  ', ' ##  ', '  #  ', '  #  ', '  #  ', '  #  ', '#### '],
  '2': [' ### ', '#   #', '    #', '   # ', '  #  ', ' #   ', '#####'],
  '3': ['#### ', '    #', '    #', ' ### ', '    #', '    #', '#### '],
  '4': ['#  # ', '#  # ', '#  # ', '#####', '   # ', '   # ', '   # '],
  '5': ['#####', '#    ', '#### ', '    #', '    #', '#   #', ' ### '],
  '6': [' ### ', '#    ', '#    ', '#### ', '#   #', '#   #', ' ### '],
  '7': ['#####', '    #', '   # ', '  #  ', ' #   ', ' #   ', ' #   '],
  '8': [' ### ', '#   #', '#   #', ' ### ', '#   #', '#   #', ' ### '],
  '9': [' ### ', '#   #', '#   #', ' ####', '    #', '    #', ' ### '],
  '&': [' ##  ', '#  # ', '#  # ', ' ##  ', '#  # ', '#   #', ' ## #'],
  '.': ['     ', '     ', '     ', '     ', '     ', ' ##  ', ' ## '],
  '-': ['     ', '     ', '     ', '#### ', '     ', '     ', '     '],
  "'": [' ##  ', ' ##  ', '     ', '     ', '     ', '     ', '     '],
  '!': ['  #  ', '  #  ', '  #  ', '  #  ', '  #  ', '     ', '  # '],
  '?': [' ### ', '#   #', '    #', '   # ', '  #  ', '     ', '  # '],
  '/': ['    #', '   # ', '  #  ', ' #   ', '#    ', '    #', '    '],
  '+': ['     ', '  #  ', '  #  ', '#####', '  #  ', '  #  ', '     '],
  ' ': ['     ', '     ', '     ', '     ', '     ', '     ', '     '],
};

/* display words are solid — legibility first, texture via alpha */
const CORE_CHARS = ['#', '#', '#', '#', '#', '%'];
const EDGE_CHARS = ['#', '#', '#', '#', '*', '#'];

/**
 * Lay a word out on the pixel grid.
 * returns { w, h, cells:[{x, y, ch, edge}] } in cell units.
 */
export function layoutWord(text, { tracking = 1 } = {}) {
  const cells = [];
  let cx = 0;
  const up = text.toUpperCase();
  for (let i = 0; i < up.length; i++) {
    const g = F[up[i]] || F['?'];
    for (let r = 0; r < 7; r++) {
      const row = g[r];
      for (let c = 0; c < 5; c++) {
        if (row[c] === '#') {
          const up2 = r > 0 ? g[r - 1][c] : ' ';
          const dn2 = r < 6 ? g[r + 1][c] : ' ';
          const lf2 = c > 0 ? row[c - 1] : ' ';
          const rt2 = c < 4 ? row[c + 1] : ' ';
          const edge = up2 !== '#' || dn2 !== '#' || lf2 !== '#' || rt2 !== '#';
          cells.push({ x: cx + c, y: r, edge });
        }
      }
    }
    cx += 5 + tracking;
  }
  for (const cell of cells) {
    const mix = cell.edge ? EDGE_CHARS : CORE_CHARS;
    cell.ch = mix[(cell.x * 7 + cell.y * 13) % mix.length];
  }
  return { w: Math.max(0, cx - tracking), h: 7, cells };
}

/* ── multi-line ASCII art → cells ────────────────────────────────────
   art strings may embed {c:color} tokens like \x01..\x02 pairs; we use
   a simpler scheme: optional per-line colour prefix "R:" etc.         */
const COLOR_TAGS = { k: C.BONE, p: C.LOTUS, v: C.FOX, a: C.SUN, c: C.MOON, g: C.MOSS, d: C.ASH };

export function artToCells(art, defaultColor = C.BONE) {
  const cells = [];
  const lines = Array.isArray(art) ? art : art.split('\n');
  for (let y = 0; y < lines.length; y++) {
    let line = lines[y];
    let color = defaultColor;
    const tag = line.match(/^([kpvacgd]):/);
    if (tag) { color = COLOR_TAGS[tag[1]]; line = line.slice(2); }
    for (let x = 0; x < line.length; x++) {
      const ch = line[x];
      if (ch !== ' ' && ch !== '\t') cells.push({ x, y, ch, color });
    }
  }
  return { w: Math.max(...lines.map(l => l.replace(/^[kpvacgd]:/, '').length), 0), h: lines.length, cells };
}
