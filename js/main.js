/* ═══════════════════════════════════════════════════════════════════
   main.js — conductor.
   Boot order: paint frame 0 → loader choreography → folder scene →
   world module. Owns the rAF loop (delta-time, paused when hidden),
   pointer/orb wiring, THE LISTENING FIELD signal, scroll scrub,
   typed titles, magnetic controls, mode transitions, seed planting,
   adaptive quality and every DOM affordance.
   ═══════════════════════════════════════════════════════════════════ */
import { GlyphField } from './field.js';
import { Orb } from './orb.js';
import { AudioEngine } from './audio.js';
import { Intro } from './loader.js';
import { FolderScene } from './folder.js';
import { Garden } from './seed.js';
import { SceneDirector } from './scenes.js';
import { createDustGallery } from './dust.js';
import { playTravel } from './warp.js';
import { atlasFor, ALL_CHARS, glowSprite } from './atlas.js';
import {
  clamp, damp, lerp, expoOut, updateTweens, announce,
  prefersReducedMotion, isCoarsePointer, tween,
} from './util.js';

const reduced = prefersReducedMotion();
const coarse = isCoarsePointer();

/* ── canvas ─────────────────────────────────────────────────────────── */
const cv = document.getElementById('field');
const ctx = cv.getContext('2d', { alpha: false });
const QUALITY = [
  { dpr: 1.75, worldScale: 0.88, dust: 1.0 },
  { dpr: 1.5,  worldScale: 0.8, dust: 0.75 },
  { dpr: 1.25, worldScale: 0.74, dust: 0.5 },
  { dpr: 1.0,  worldScale: 0.64, dust: 0.34 },
];
let qLevel = 0;
let W = innerWidth, H = innerHeight, DPR = 1;

function sizeCanvas() {
  W = innerWidth; H = innerHeight;
  DPR = Math.min(devicePixelRatio || 1, QUALITY[qLevel].dpr);
  cv.width = Math.round(W * DPR);
  cv.height = Math.round(H * DPR);
  cv.style.width = W + 'px';
  cv.style.height = H + 'px';
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
sizeCanvas();

/* ── core actors ────────────────────────────────────────────────────── */
const field = new GlyphField(15000, 2600);
const orb = new Orb();
const audio = new AudioEngine();
const garden = new Garden(field);
const intro = new Intro({ field, orb });
const folder = new FolderScene({ field, orb, onBloom: (i) => onBloom(i) });
const scenes = new SceneDirector({ reduced });

/* ── pointer / listening-field signal ───────────────────────────────── */
const pointer = {
  x: W / 2, y: H / 2, vx: 0, vy: 0,
  active: false, lastMove: 0, down: false,
};
let motion = 0;              // THE LISTENING FIELD: motion composes the score
let scrollVel = 0;
let lastScrollY = 0;
let mode = 'loader';         // loader | folder | world | transition
let transitioning = false;
let scrollY = 0;

addEventListener('pointermove', (e) => {
  const now = performance.now();
  const dt = Math.max(8, now - (pointer._t || now - 16)) / 1000;
  const nx = e.clientX, ny = e.clientY;
  pointer.vx = lerp(pointer.vx, (nx - pointer.x) / dt, 0.35);
  pointer.vy = lerp(pointer.vy, (ny - pointer.y) / dt, 0.35);
  pointer.x = nx; pointer.y = ny;
  pointer._t = now;
  pointer.active = true;
  pointer.lastMove = now;
  if (!coarse) document.body.classList.add('has-orb-cursor');
}, { passive: true });

addEventListener('pointerdown', (e) => {
  pointer.down = true;
  orb.pressTarget = 1;
  if (e.target.closest('a,button,input')) audio.tick(660, 0.03);
}, { passive: true });
addEventListener('pointerup', () => { pointer.down = false; orb.pressTarget = 0; }, { passive: true });
addEventListener('pointercancel', () => { pointer.down = false; orb.pressTarget = 0; }, { passive: true });

/* hover states: the orb grows near anything clickable */
addEventListener('pointerover', (e) => {
  const hit = e.target.closest?.('a,button,input,[data-magnetic]');
  orb.hoverTarget = hit ? 1 : 0;
  if (hit && !coarse && !reduced) {
    /* glyph-level hover shimmer: a whisper of characters along the edge */
    const r = hit.getBoundingClientRect();
    if (r.width < 420) {
      for (let i = 0; i < 5; i++) {
        field.spawnDust(r.left + Math.random() * r.width, r.top + Math.random() * r.height, {
          vx: (Math.random() - 0.5) * 40, vy: -18 - Math.random() * 30,
          life: 620 + Math.random() * 400, color: 0,
          ch: ['·', '˚', "'", '`'][(Math.random() * 4) | 0], size: 13,
        });
      }
    }
    audio.tick(1180, 0.016);
  }
}, { passive: true });
addEventListener('pointerout', (e) => {
  if (!e.relatedTarget) orb.hoverTarget = 0;
  else if (!e.relatedTarget.closest?.('a,button,input,[data-magnetic]')) orb.hoverTarget = 0;
}, { passive: true });

/* ── magnetic buttons ───────────────────────────────────────────────── */
const magnets = [...document.querySelectorAll('[data-magnetic]')];
function updateMagnets() {
  if (coarse || reduced) return;
  for (const el of magnets) {
    const r = el.getBoundingClientRect();
    if (r.bottom < -40 || r.top > H + 40) { el.style.setProperty('--mx', '0px'); el.style.setProperty('--my', '0px'); continue; }
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const dx = pointer.x - cx, dy = pointer.y - cy;
    const d = Math.hypot(dx, dy);
    const reach = Math.max(r.width, 90);
    if (d < reach) {
      const f = (1 - d / reach) * 9;
      el.style.setProperty('--mx', (dx / (d || 1) * f).toFixed(2) + 'px');
      el.style.setProperty('--my', (dy / (d || 1) * f).toFixed(2) + 'px');
    } else {
      el.style.setProperty('--mx', '0px');
      el.style.setProperty('--my', '0px');
    }
  }
}

/* ── boot progress (real work, real numbers) ────────────────────────── */
let worldMod = null, world = null;
let stepsDone = 0;
const TOTAL_STEPS = 4;
function step(p) {
  stepsDone++;
  intro.setReal(stepsDone / TOTAL_STEPS);
  void p;
}

async function preload() {
  /* 1 · fonts */
  try {
    await Promise.all([
      document.fonts.load('500 16px "JetBrains Mono"'),
      document.fonts.load('italic 400 32px "Instrument Serif"'),
      document.fonts.ready,
    ]);
  } catch { /* fall back to system mono */ }
  step('fonts');

  /* 2 · warm the atlases this site will actually use */
  for (const s of [11, 13, 15, 17, 22]) atlasFor(s, ALL_CHARS);
  step('atlas');

  /* 3 · build the folder scene */
  folder.build(W, H);
  folder.setGlobalAlpha(0);
  plantFromHistory();
  step('folder');

  /* 4 · pull the world module (compiled while the film plays) */
  try { worldMod = await import('./world.js'); } catch (err) { console.warn('world unavailable', err); }
  step('world');
}

/* ── seed garden ────────────────────────────────────────────────────── */
function gardenAnchor(i, n) {
  const el = document.getElementById('plant');
  const r = el.getBoundingClientRect();
  const spread = Math.min(120, (W * 0.82) / Math.max(n, 1));
  return {
    x: W * 0.5 + (i - (n - 1) / 2) * spread,
    y: r.bottom - 74,
  };
}
function repositionGarden() {
  const n = garden.entries.length;
  garden.entries.forEach((e, i) => {
    const a = gardenAnchor(i, n);
    e.shape.x = a.x; e.shape.y = a.y;
    e.shape.scale = n > 6 ? 0.7 : 0.85;
  });
}
function plantFromHistory() {
  const words = garden.loadFromHash();
  words.forEach((w, i) => {
    const e = garden.plant(w, { x: W * 0.5, y: H + 200, animate: false });
    if (e) addChip(e, false);
  });
  repositionGarden();
}
function addChip(entry, animate = true) {
  const list = document.getElementById('gardenList');
  if (!list || list.querySelector(`[data-word="${CSS.escape(entry.word)}"]`)) return;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'plantchip';
  b.dataset.word = entry.word;
  b.style.setProperty('--chip-c', entry.colorHex);
  if (!animate) b.style.animation = 'none', b.style.opacity = 1, b.style.transform = 'none';
  b.innerHTML = `<span class="plantchip__dot" aria-hidden="true">✦</span>${escapeHtml(entry.word)}`;
  b.setAttribute('aria-label', `Flower grown from the word ${entry.word}. Activate to hear its chime.`);
  b.addEventListener('click', () => {
    const r = b.getBoundingClientRect();
    field.burst(r.left + r.width / 2, r.top, { color: 0, count: 18, speed: 140 });
    audio.chime(entry.grown.seed % 8, 0.14);
    announce(`chiming for ${entry.word}`);
  });
  list.appendChild(b);
}
const escapeHtml = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ── seed form ──────────────────────────────────────────────────────── */
const seedForm = document.getElementById('seedForm');
const seedInput = document.getElementById('seedInput');
const seedBtn = document.getElementById('seedBtn');
const seedStatus = document.getElementById('seedStatus');
const shareBtn = document.getElementById('shareBtn');

seedInput?.addEventListener('input', () => {
  const v = seedInput.value.trim();
  seedBtn.disabled = v.length === 0;
  seedInput.setAttribute('aria-invalid', v.length > 18 ? 'true' : 'false');
  if (v.length) audio.tick(940, 0.014);
});
seedForm?.addEventListener('submit', (e) => {
  e.preventDefault();
  const word = seedInput.value.trim();
  if (!word) return;
  if (word.length > 18) { seedStatus.textContent = 'keep it under 18 characters'; seedStatus.classList.add('is-on'); return; }
  const n = garden.entries.length;
  const entry = garden.plant(word, { x: W * 0.5, y: H + 200 });
  if (!entry) return;
  repositionGarden();
  addChip(entry);
  const a = gardenAnchor(n, garden.entries.length);
  field.burst(a.x, a.y - 60, { color: entry.grown.color, count: 34, speed: 210 });
  audio.plantChord();
  seedStatus.textContent = `${word} → ${entry.grown.family} · ${garden.entries.length} planted`;
  seedStatus.classList.add('is-on');
  seedInput.value = '';
  seedBtn.disabled = true;
  shareBtn.disabled = false;
  const href = garden.saveToHash();
  announce(`${word} planted. Its flower now grows in your garden.`);
  toast('planted — the flower is yours for this visit');
  void href;
});
shareBtn?.addEventListener('click', async () => {
  const href = garden.saveToHash();
  try {
    await navigator.clipboard.writeText(href);
    toast('link copied — the flower travels');
    announce('link to your garden copied to the clipboard');
  } catch {
    toast('copy this: ' + href.slice(0, 60) + '…');
  }
});

/* ── toast ──────────────────────────────────────────────────────────── */
let toastT = null;
function toast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.hidden = false;
  el.textContent = msg;
  requestAnimationFrame(() => el.classList.add('is-on'));
  clearTimeout(toastT);
  toastT = setTimeout(() => {
    el.classList.remove('is-on');
    setTimeout(() => { el.hidden = true; }, 700);
  }, 2600);
}

/* ── typed terminal titles ──────────────────────────────────────────── */
const typed = new WeakSet();
function typeTitle(h2) {
  if (typed.has(h2)) return;
  typed.add(h2);
  const text = h2.dataset.type || h2.textContent;
  if (reduced) { h2.textContent = text; return; }
  h2.textContent = '';
  const caret = document.createElement('span');
  caret.className = 'caret';
  caret.setAttribute('aria-hidden', 'true');
  h2.appendChild(caret);
  let i = 0;
  const tick = () => {
    if (i <= text.length) {
      h2.textContent = text.slice(0, i);
      h2.appendChild(caret);
      if (i > 0 && i % 3 === 0) audio.tick(1400 - i * 12, 0.012);
      i++;
      setTimeout(tick, 34 + (text[i - 1] === ' ' ? 40 : 0));
    } else {
      caret.remove();
      h2.textContent = text;
    }
  };
  tick();
}

/* ── section observation (titles, active species, audio chord) ──────── */
const sections = ['lotus', 'foxglove', 'sunflower', 'moonflower']
  .map((id) => document.getElementById(id));
const io = new IntersectionObserver((entries) => {
  for (const en of entries) {
    if (en.isIntersecting) {
      en.target.classList.add('is-in');
      const h2 = en.target.querySelector('.section__title');
      if (h2) typeTitle(h2);
      if (en.intersectionRatio > 0.4) {
        const idx = sections.indexOf(en.target);
        if (idx >= 0 && idx !== activeSection) {
          activeSection = idx;
          folder.setActive(idx);
          audio.setSection(idx + 1);
          announce(`${en.target.dataset.species} section`);
        }
      }
    }
  }
}, { threshold: [0.18, 0.4, 0.65] });
sections.forEach((s) => s && io.observe(s));
const plantSec = document.getElementById('plant');
if (plantSec) {
  new IntersectionObserver((es) => {
    es.forEach((en) => {
      if (en.isIntersecting) {
        en.target.classList.add('is-in');
        audio.setSection(5);
      }
    });
  }, { threshold: 0.3 }).observe(plantSec);
}
/* scene sections: reveal + typed titles (they carry no species index) */
const sceneSections = ['riverside', 'bloom']
  .map((id) => document.getElementById(id)).filter(Boolean);
if (sceneSections.length) {
  const sceneIO = new IntersectionObserver((es) => {
    for (const en of es) {
      if (!en.isIntersecting) continue;
      en.target.classList.add('is-in');
      const h2 = en.target.querySelector('.section__title');
      if (h2) typeTitle(h2);
    }
  }, { threshold: 0.18 });
  sceneSections.forEach((el) => sceneIO.observe(el));
}
let activeSection = -1;

/* bloom chimes */
function onBloom(i) {
  audio.chime([0, 2, 4, 5, 1, 3, 6, 7][i % 8], 0.12);
  const sh = [...folder.flowers, ...folder.mouth][i];
  if (sh) field.burst(sh.x, sh.y - 140, { color: sh.color, count: 14, speed: 130, life: 800 });
}

/* ── loader wiring ──────────────────────────────────────────────────── */
document.getElementById('skipIntro')?.addEventListener('click', () => {
  intro.skip();
  announce('intro skipped');
});

intro.onExitStart = () => {
  document.getElementById('loader')?.classList.add('is-done');
  document.body.classList.remove('is-loading');
  /* the folder flies in through the dissolve */
  folder.setGlobalAlpha(1);
  for (const k of ['back', 'light', 'rays', 'front']) {
    const sh = folder.shapes[k];
    if (sh) field.introShape(sh, { radius: 210, stagger: 2 });
  }
  if (folder.hero) field.introShape(folder.hero, { radius: 160, stagger: 4 });
  mode = 'folder';
  document.body.dataset.mode = 'folder';
  document.body.classList.add('is-folder');
  const top = document.getElementById('top');
  if (top) top.hidden = false;
  audio.setSection(0);
  announce('NIGHTBLOOM — scroll to open the folder');
};
intro.onExit = () => {
  document.getElementById('loader')?.remove();
  /* honour deep links (#lotus etc.) once the scene exists */
  const id = location.hash.slice(1);
  if (id && document.getElementById(id) && id !== 'top') {
    document.getElementById(id).scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
  }
};

/* ── sound toggle ───────────────────────────────────────────────────── */
function setSound(on) {
  audio.setMuted(!on);
  const label = on ? 'sound on' : 'sound off';
  for (const id of ['soundBtn', 'hudSound']) {
    const b = document.getElementById(id);
    if (!b) continue;
    b.setAttribute('aria-pressed', String(on));
    b.setAttribute('aria-label', on ? 'Sound is on. Mute ambient sound.' : 'Sound is off. Turn ambient sound on.');
    const st = b.querySelector('#soundState, .hud__soundState');
    if (st) st.textContent = id === 'soundBtn' ? label : (on ? 'on' : 'off');
    const g = b.querySelector('.btn__glyph');
    if (g) g.textContent = on ? '♫' : '♪';
  }
  if (on) { audio.setSection(Math.max(0, activeSection + 1)); toast('ambient on — the garden is listening'); }
}
document.getElementById('soundBtn')?.addEventListener('click', () => setSound(audio.muted));
document.getElementById('hudSound')?.addEventListener('click', () => setSound(audio.muted));

/* ── transition overlay (designed loading state) ────────────────────── */
const trans = document.getElementById('trans');
const transBar = document.getElementById('transBar');
const transLabel = document.getElementById('transLabel');
const transGlyphs = document.getElementById('transGlyphs');
let transSpin = null;
function showTrans(label) {
  trans.hidden = false;
  transLabel.textContent = label;
  transBar.style.width = '8%';
  requestAnimationFrame(() => trans.classList.add('is-on'));
  let g = 0;
  transSpin = setInterval(() => {
    g = (g + 1) % 4;
    transGlyphs.textContent = ['·  ✦  ·', '· · ✦', '✦  ·  ·', '· ✦  ·'][g];
  }, 160);
}
function setTransProgress(p) { transBar.style.width = Math.round(clamp(p, 0, 1) * 100) + '%'; }
function hideTrans() {
  trans.classList.remove('is-on');
  clearInterval(transSpin);
  setTimeout(() => { trans.hidden = true; }, 650);
}

/* ── MODE 2: the world ──────────────────────────────────────────────── */
const input = {
  keys: new Set(),
  lookDX: 0, lookDY: 0,
  stick: { x: 0, y: 0 },
  lift: 0,
};
const hud = document.getElementById('hud');

async function toggleMode() {
  if (transitioning || mode === 'loader') return;
  transitioning = true;
  const goingWorld = mode === 'folder';
  const dur = reduced ? 420 : 1400;

  showTrans(goingWorld ? 'diving into the world…' : 'surfacing to the folder…');
  audio.dive(goingWorld);
  announce(goingWorld ? 'entering the world' : 'returning to the folder');

  /* phase 0 · the orb dives, the folder dissolves */
  orb.state = 'cursor';
  const target = { x: W / 2, y: H / 2 };
  const diveStart = performance.now();
  const p0 = performance.now();
  const diveDur = reduced ? 200 : 640;

  const runDive = (cb) => {
    const loop = () => {
      const p = clamp((performance.now() - p0) / diveDur, 0, 1);
      orb.orbTarget = { x: W / 2, y: H / 2 };
      setTransProgress(0.1 + p * 0.45);
      if (p >= 1) cb();
      else requestAnimationFrame(loop);
    };
    loop();
  };

  runDive(async () => {
    if (goingWorld) {
      /* assemble the world behind the designed loading state */
      try {
        if (!world) {
          setTransProgress(0.55);
          world = worldMod.createWorld({ glCanvas: document.getElementById('gl3') });
          setTransProgress(0.7);
          await world.init();
        }
        setTransProgress(0.86);
        world.resize(W, H, QUALITY[qLevel].worldScale);
        world.fade = 0;
        folder.setVisible(false);          // state is preserved, not destroyed
        garden.setVisible(false);
        mode = 'world';
        document.body.dataset.mode = 'world';
        document.body.classList.remove('is-folder');
        document.body.classList.add('is-world');
        scrollY = window.scrollY;
        hud.hidden = false;
        orb.state = 'world';
        folder.setGlobalAlpha(0);
        tween({ from: 0, to: 1, dur: reduced ? 300 : 1500, ease: expoOut,
          on: (v) => { world.fade = v; } });
        setTransProgress(1);
        const hint = document.getElementById('hudHint');
        if (hint && !sessionStorage.getItem('nightbloom.flown')) setTimeout(() => hint.classList.add('is-gone'), 6000);
      } catch (err) {
        console.error(err);
        toast('the world could not assemble — stay in the folder');
      }
      hideTrans();
      transitioning = false;
      orb.orbTarget = null;
    } else {
      /* surface back — state is never lost */
      world && (world.fade = 0);
      folder.setVisible(true);
      garden.setVisible(true);
      folder.setGlobalAlpha(1);
      for (const k of ['back', 'light', 'rays', 'front']) {
        const sh = folder.shapes[k];
        if (sh) field.introShape(sh, { radius: 170, stagger: 2 });
      }
      if (folder.hero) field.introShape(folder.hero, { radius: 130, stagger: 3 });
      mode = 'folder';
      document.body.dataset.mode = 'folder';
      document.body.classList.add('is-folder');
      document.body.classList.remove('is-world');
      hud.hidden = true;
      orb.state = 'cursor';
      orb.orbTarget = null;
      window.scrollTo(0, scrollY);
      document.exitPointerLock?.();
      setTransProgress(1);
      hideTrans();
      transitioning = false;
      announce('folder mode');
    }
  });
}

document.getElementById('modeBtn')?.addEventListener('click', () => toggleMode());
document.getElementById('hudExit')?.addEventListener('click', () => toggleMode());

let lockWired = false;
function requestLock() {
  if (lockWired) return;
  lockWired = true;
  document.addEventListener('mousemove', (e) => {
    if (document.pointerLockElement === cv) {
      input.lookDX += e.movementX || 0;
      input.lookDY += e.movementY || 0;
    }
  }, { passive: true });
  cv.addEventListener('click', () => {
    if (mode === 'world' && !coarse && document.pointerLockElement !== cv) {
      cv.requestPointerLock?.();
    }
  });
}
/* drag-look fallback when pointer lock is unavailable */
let dragging = false, dragX = 0, dragY = 0;
cv.addEventListener('pointerdown', (e) => {
  if (mode !== 'world') return;
  dragging = true; dragX = e.clientX; dragY = e.clientY;
});
addEventListener('pointermove', (e) => {
  if (dragging && mode === 'world' && document.pointerLockElement !== cv) {
    input.lookDX += (e.clientX - dragX) * 1.5;
    input.lookDY += (e.clientY - dragY) * 1.5;
    dragX = e.clientX; dragY = e.clientY;
  }
}, { passive: true });
addEventListener('pointerup', () => { dragging = false; });

/* ── keyboard ───────────────────────────────────────────────────────── */
addEventListener('keydown', (e) => {
  if (mode === 'loader') {
    if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') intro.skip();
    return;
  }
  /* TAB dives into the world when focus is on the page body;
     once focus enters UI it behaves as normal Tab (accessibility first) */
  if (e.key === 'Tab' && (document.activeElement === document.body || document.activeElement === cv)) {
    e.preventDefault();
    toggleMode();
    return;
  }
  if (e.key === 'Escape' && mode === 'world') { toggleMode(); return; }
  if ((e.key === 'm' || e.key === 'M') && !e.target.closest?.('input,textarea')) {
    setSound(audio.muted); return;
  }
  if (mode === 'world') {
    input.keys.add(e.code);
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'ShiftRight'].includes(e.code)) {
      const hint = document.getElementById('hudHint');
      if (hint && !hint.classList.contains('is-gone')) {
        hint.classList.add('is-gone');
        try { sessionStorage.setItem('nightbloom.flown', '1'); } catch { /* fine */ }
      }
    }
  }
}, { passive: false });
addEventListener('keyup', (e) => input.keys.delete(e.code));
addEventListener('blur', () => input.keys.clear());

/* ── touch controls ─────────────────────────────────────────────────── */
const stickEl = document.getElementById('touchStick');
const nub = stickEl?.querySelector('.touch__nub');
let stickId = null;
stickEl?.addEventListener('pointerdown', (e) => {
  stickId = e.pointerId;
  stickEl.setPointerCapture(e.pointerId);
  stickEl.classList.add('is-live');
  e.preventDefault();
});
stickEl?.addEventListener('pointermove', (e) => {
  if (e.pointerId !== stickId) return;
  const r = stickEl.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  let dx = (e.clientX - cx) / (r.width / 2);
  let dy = (e.clientY - cy) / (r.height / 2);
  const d = Math.hypot(dx, dy);
  if (d > 1) { dx /= d; dy /= d; }
  input.stick.x = dx; input.stick.y = dy;
  if (nub) nub.style.transform = `translate(${dx * 46}%, ${dy * 46}%)`;
});
const endStick = (e) => {
  if (e.pointerId !== stickId) return;
  stickId = null;
  input.stick.x = 0; input.stick.y = 0;
  stickEl.classList.remove('is-live');
  if (nub) nub.style.transform = '';
};
stickEl?.addEventListener('pointerup', endStick);
stickEl?.addEventListener('pointercancel', endStick);

const lookEl = document.getElementById('touchLook');
let lookId = null, lx = 0, ly = 0;
lookEl?.addEventListener('pointerdown', (e) => {
  lookId = e.pointerId; lx = e.clientX; ly = e.clientY;
  lookEl.setPointerCapture(e.pointerId);
});
lookEl?.addEventListener('pointermove', (e) => {
  if (e.pointerId !== lookId) return;
  input.lookDX += (e.clientX - lx) * 2.1;
  input.lookDY += (e.clientY - ly) * 2.1;
  lx = e.clientX; ly = e.clientY;
});
lookEl?.addEventListener('pointerup', () => { lookId = null; });
lookEl?.addEventListener('pointercancel', () => { lookId = null; });

const bindLift = (id, v) => {
  const b = document.getElementById(id);
  if (!b) return;
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); input.lift = v; });
  b.addEventListener('pointerup', () => { input.lift = 0; });
  b.addEventListener('pointercancel', () => { input.lift = 0; });
};
bindLift('touchUp', 1);
bindLift('touchDown', -1);

/* ── scroll ─────────────────────────────────────────────────────────── */
addEventListener('scroll', () => {
  if (mode !== 'folder') return;
  const y = window.scrollY;
  scrollVel = lerp(scrollVel, (y - lastScrollY) * 60, 0.3);
  lastScrollY = y;
  if (y > 140) document.getElementById('heroHint')?.classList.add('is-gone');
}, { passive: true });

/* ── scroll progress hairline ──────────────────────────────────────── */
const progBar = document.querySelector('.progress i');
let progRaf = 0;
addEventListener('scroll', () => {
  if (progRaf) return;
  progRaf = requestAnimationFrame(() => {
    progRaf = 0;
    if (!progBar) return;
    const max = document.documentElement.scrollHeight - innerHeight;
    const p = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
    progBar.style.transform = `scaleX(${p.toFixed(4)})`;
  });
}, { passive: true });

/* ── resize ─────────────────────────────────────────────────────────── */
let resizeT = null;
addEventListener('resize', () => {
  clearTimeout(resizeT);
  resizeT = setTimeout(() => {
    sizeCanvas();
    if (mode !== 'loader') folder.build(W, H);
    repositionGarden();
    world && world.resize(W, H, QUALITY[qLevel].worldScale);
  }, 160);
});

/* ── visibility: pause rendering when hidden ────────────────────────── */
let raf = 0, hidden = false;
document.addEventListener('visibilitychange', () => {
  hidden = document.hidden;
  if (!hidden) { last = performance.now(); raf = requestAnimationFrame(frame); }
  else cancelAnimationFrame(raf);
});

/* ── adaptive quality ───────────────────────────────────────────────── */
let emaMs = 16.7, badFrames = 0, goodFrames = 0;
function adapt(ms) {
  emaMs = emaMs * 0.94 + ms * 0.06;
  if (emaMs > 24 && qLevel < QUALITY.length - 1) {
    badFrames++; goodFrames = 0;
    if (badFrames > 90) {
      qLevel++; badFrames = 0;
      sizeCanvas();
      world && world.resize(W, H, QUALITY[qLevel].worldScale);
      console.info(`[nightbloom] quality → level ${qLevel}`);
    }
  } else if (emaMs < 15.2 && qLevel > 0) {
    goodFrames++; badFrames = 0;
    if (goodFrames > 260) { qLevel--; goodFrames = 0; sizeCanvas(); world && world.resize(W, H, QUALITY[qLevel].worldScale); }
  } else { badFrames = Math.max(0, badFrames - 1); }
}

/* ── the frame ──────────────────────────────────────────────────────── */
let last = performance.now();
let shedAcc = 0;

function frame(now) {
  raf = requestAnimationFrame(frame);
  const raw = now - last;
  last = now;
  const dt = Math.min(raw / 1000, 0.05);
  const t = now;
  updateTweens(raw);
  adapt(raw);

  /* listening field: cursor speed + scroll velocity compose the score.
     pointer velocity decays here (move events alone would freeze it),
     so stillness genuinely hushes the field. */
  pointer.vx *= Math.exp(-7 * dt);
  pointer.vy *= Math.exp(-7 * dt);
  const pSpeed = Math.hypot(pointer.vx, pointer.vy);
  const targetMotion = clamp(pSpeed / 1400, 0, 1) * 0.75 + clamp(Math.abs(scrollVel) / 3200, 0, 1) * 0.45;
  motion = damp(motion, clamp(targetMotion, 0, 1), 2.6, dt);
  scrollVel *= Math.exp(-4 * dt);
  audio.setMotion(motion);
  if (mode !== 'world') {
    audio.setWind(clamp(Math.abs(scrollVel) / 2600 + pSpeed / 5200, 0, 1));
  }

  /* the intro film keeps running through its exit dissolve */
  const introActive = intro.state === 'run' || intro.state === 'exiting';
  if (introActive) {
    intro.update(dt, t, pointer);
    intro.dissolve(t);
  }

  /* ── update by mode ── */
  if (mode === 'loader') {
    const wind = reduced ? { x: 0, y: 0 }
      : { x: pointer.vx * 0.0016, y: 9 + pointer.vy * 0.0012 };
    field.update(dt, { orbX: orb.x, orbY: orb.y, orbR: orb.radius, pointer, wind });
    orb.update(dt, t, { W, H, pointer, mode, shed: shedDust });
    scenes.update(dt, t, pointer);
  } else if (mode === 'folder') {
    const wind = reduced ? { x: 0, y: 0 } : { x: pointer.vx * 0.0011, y: 0 };
    /* the orb leans on the folder tab while the lid opens */
    const assist = folder.orbAssist;
    const envOrbTarget = assist
      ? { x: lerp(pointer.x, assist.x, assist.w), y: lerp(pointer.y, assist.y, assist.w) }
      : null;
    field.update(dt, { orbX: orb.x, orbY: orb.y, orbR: orb.radius, pointer, wind, orbTarget: envOrbTarget });
    orb.update(dt, t, { W, H, pointer, mode, orbTarget: envOrbTarget, shed: shedDust });
    folder.update(dt, t, window.scrollY);
    folder.syncHero();
    repositionGarden();
    scenes.update(dt, t, pointer);
  } else if (mode === 'world' && world) {
    field.update(dt, { orbX: orb.x, orbY: orb.y, orbR: 90, pointer, wind: null });
    /* camera look deltas this frame */
    world.update(dt, {
      keys: input.keys,
      stick: input.stick,
      lift: input.lift,
      lookDX: input.lookDX, lookDY: input.lookDY,
    });
    input.lookDX = 0; input.lookDY = 0;
    audio.setWind(clamp(world.speed01, 0, 1));
    audio.setWater(world.waterLevel);
    const comp = world.companion();
    orb.worldPos = comp;
    orb.update(dt, t, { W, H, pointer, mode });
    if (world.pendingEvents?.length) {
      for (const ev of world.pendingEvents.splice(0)) handleWorldEvent(ev);
    }
    updateHudStats();
  }

  /* ── draw ── */
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);

  if (mode !== 'world') scenes.drawSky(ctx, t, W, H);
  if (mode === 'folder' || mode === 'loader') folder.drawOverlay(ctx);
  if (mode === 'world' && world) world.render(ctx);
  field.draw(ctx, W, H);
  if (mode === 'folder') scenes.drawScenes(ctx, W, H, t);
  orb.draw(ctx, t);
  if (mode === 'world' && world) drawPlayer();
  updateMagnets();
}

function shedDust(x, y, speed) {
  const n = speed > 700 ? 2 : 1;
  for (let i = 0; i < n; i++) {
    field.spawnDust(x + (Math.random() - 0.5) * 10, y + (Math.random() - 0.5) * 10, {
      vx: -orb.vx * 0.06 + (Math.random() - 0.5) * 30,
      vy: -orb.vy * 0.06 + (Math.random() - 0.5) * 30,
      life: 900 + Math.random() * 900,
      ch: ['.', "'", '`', '*', '·'][(Math.random() * 5) | 0],
      size: 13,
    });
  }
  void shedAcc;
}

/* ── world player sprite (winged ASCII, banking, trail) ─────────────── */
const FLAP = [
  ['( o )', '/|·|\\', ' / \\ '],
  ['( o )', '-|·|-', '     '],
  ['( o )', '\\|·|/', ' / \\ '],
];
function drawPlayer() {
  const p = world.player();
  if (!p) return;
  const frameI = FLAP[Math.floor(p.flap) % FLAP.length];
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.roll);
  ctx.font = '500 13px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let r = 0; r < frameI.length; r++) {
    const line = frameI[r];
    ctx.globalAlpha = 0.95;
    ctx.fillStyle = '#EDE6D6';
    ctx.fillText(line, 0, (r - 1) * 13);
  }
  ctx.restore();

  /* glyph trail */
  const trail = world.trail();
  ctx.font = '500 12px "JetBrains Mono", monospace';
  for (const pt of trail) {
    ctx.globalAlpha = pt.a;
    ctx.fillStyle = pt.c;
    ctx.fillText(pt.ch, pt.x, pt.y);
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'start';
  ctx.textBaseline = 'alphabetic';
}

function updateHudStats() {
  const s = world.stats();
  const el = document.getElementById('hudStats');
  if (el) el.textContent = `ALT ${String(Math.round(s.alt)).padStart(3, '0')}  VEL ${s.vel.toFixed(1)}  ORB ${s.orbs}/7`;
  const zone = document.getElementById('hudZone');
  if (zone && zone.textContent !== s.zone) zone.textContent = s.zone;
}

function handleWorldEvent(ev) {
  if (ev.type === 'chime') {
    audio.chime(ev.seed ?? 0, 0.16);
    if (ev.at) field.burst(ev.at.x, ev.at.y, { count: 22, color: ev.color ?? 0, speed: 190 });
  } else if (ev.type === 'gust') {
    audio.dive(false);
    if (ev.at) field.burst(ev.at.x, ev.at.y, { count: 16, color: 0, speed: 120 });
  } else if (ev.type === 'secret') {
    audio.plantChord();
    toast('secret found — the ninth island remembers you');
    announce('You found the hidden island.');
  } else if (ev.type === 'tick') {
    audio.tick(ev.f ?? 880, 0.02);
  }
}

/* ── go ─────────────────────────────────────────────────────────────── */
document.getElementById('year').textContent = String(new Date().getFullYear());
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
if (!location.hash || !document.getElementById(location.hash.slice(1))) {
  window.scrollTo(0, 0);   // the film always starts at frame 0
}

/* the dust field gallery — Gather 聚 portraits as live grain canvases */
const dustGallery = createDustGallery();

/* frame 0 already has the orb: paint once synchronously, then run */
ctx.fillStyle = '#000';
ctx.fillRect(0, 0, W, H);
orb.draw(ctx, performance.now());

preload().then(() => {
  intro.begin(performance.now());
  raf = requestAnimationFrame(frame);
  announce('loading NIGHTBLOOM');
});

/* if fonts/module loading stalls, still start within 2.5s */
setTimeout(() => {
  if (intro.state === 'idle') {
    intro.begin(performance.now());
    if (!raf) raf = requestAnimationFrame(frame);
  }
}, 2500);

/* ── THE TEMPTATION: scratch the letters, then open the void gate ── */
(() => {
  const word = document.querySelector('.scratch__word');
  if (word) {
    const text = word.textContent;
    word.textContent = '';
    [...text].forEach((ch, i) => {
      if (ch === ' ') { word.append(' '); return; }
      const span = document.createElement('span');
      span.className = 'scratch__ltr';
      span.textContent = ch;
      span.style.setProperty('--i', i);
      span.style.setProperty('--r', (((i * 37) % 9) - 4).toFixed(1));
      span.style.setProperty('--ry', (((i * 13) % 5) - 2).toFixed(1));
      word.append(span);
    });
  }
  const btn = document.getElementById('temptBtn');
  if (!btn) return;
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    try { await playTravel({ reduced }); } catch { /* fall through anyway */ }
    location.href = 'demon.html';
  });
})();

/* quiet debug handle (used by the studio's own smoke tests) */
Object.defineProperty(window, '__NB', {
  value: { field, orb, intro, folder, garden, audio, scenes, dust: dustGallery, get mode() { return mode; }, get world() { return world; } },
  enumerable: false,
});
