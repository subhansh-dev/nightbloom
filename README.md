# NIGHTBLOOM ✦

**Interfaces grown from light, dust & patience** — an interactive ASCII-art site that behaves like weather.

[![Made with JavaScript](https://img.shields.io/badge/JavaScript-ES%20Modules-f7df1e?style=flat-square&logo=javascript&logoColor=black&labelColor=000000)](#)
[![No build step](https://img.shields.io/badge/build-none-4ade80?style=flat-square&labelColor=000000)](#)
[![Canvas 2D + WebGL](https://img.shields.io/badge/rendering-Canvas%202D%20%2B%20WebGL-8fe8df?style=flat-square&labelColor=000000)](#)
[![Web Audio](https://img.shields.io/badge/audio-WebAudio-b47cff?style=flat-square&labelColor=000000)](#)
[![ASCII art](https://img.shields.io/badge/art-ASCII-ffb347?style=flat-square&labelColor=000000)](#)
[![By subhansh-dev](https://img.shields.io/badge/by-subhansh--dev-ede6d6?style=flat-square&logo=github&labelColor=000000)](https://github.com/subhansh-dev)

![NIGHTBLOOM hero — a living ASCII field behind the title "Interfaces grown from light, dust & patience"](docs/hero.webp)

NIGHTBLOOM is a small two-person studio's home page, built as one long black page that starts as a **living field of glyphs** and folds into a folder, a garden, a forest and a world. Every pixel is drawn as characters on a single canvas: an orb of light acts as loader, cursor, lamp and companion, the glyph field parts around it like dust, and the page quietly composes its own drone as you move through it.

**Palette:** pure `#000` black, bone `#EDE6D6`, and one accent per species (lotus pink, foxglove violet, sunflower amber, moonflower teal). Never a rainbow.

## What's inside

- **The orb is the cursor** — one glowing ASCII orb is the loader, the pointer, the light in the folder, and the companion in the world.
- **Living glyph field** — every character is physical: pushed aside by the orb, swirled in its wake, lit up near it, and springing home like settling dust.
- **The listening field** — cursor speed and scroll velocity drive a generative WebAudio drone and the field's breathing; hold still and it hushes to a near-silent pad.
- **Folder scenes** — species sections (`lotus`, `foxglove`, `sunflower`, `moonflower`), a scrub-built willow scene (Riverside) and the Wild Ones bloom scene, all drawn procedurally in glyphs.
- **Plant a word** — type any word (1–18 letters): it hashes into an L-system seed, grows a procedural ASCII flower, stays planted for the session, and travels in the URL (`#seed=word`).
- **The World** — click **→ the world** and fly through an explorable ASCII sky (`WASD` + mouse, `Space/W` rise, `S` sink, `Tab` surface) rendered in WebGL offscreen and resampled into glyphs.
- **Dust portraits** — seven photos converted into dust-particle reliefs with [Gather · 聚 by DAO](https://gather.be-of-dao.com/) hang through the page as live grain canvases: move the cursor to part the dust and stir a swirl, click or tap to send a ripple through the grains. They spring home and settle like sand, edges dissolving into the dark.
- **demon.exe** — a hidden easter egg behind the button you were told not to press: a 0x666 boot log, glitch strips and a symmetric glyph demon whose pupils track your cursor (`Esc` goes home).
- **404** — "path grew over", a quiet ASCII dead end.

![Wild Ones bloom scene with ASCII flowers and a blue dust portrait](docs/bloom.webp)
![The World — an explorable ASCII landscape with a small glyph figure, HUD and controls](docs/world.webp)

## How it was made

No framework, no bundler, no build step — just hand-written files served statically.

- **Glyph engine** (`js/field.js`, `js/glyphs.js`, `js/atlas.js`, `js/folder.js`) — one full-screen Canvas 2D field scaled by `devicePixelRatio`; a character atlas is generated at runtime from vendored fonts, and each glyph cell carries position, velocity, colour and species. Pointer forces use springs and damping so text parts and settles naturally.
- **Scenes** (`js/scenes.js`, `js/flowers.js`, `js/seed.js`) — procedural drawings in glyph space: an L-system bloom grown from the page's four flower species, a willow drawn by scroll, and deterministic word-seeded flowers (`hash(word)` → L-system → flower).
- **The World** (`js/world.js`, `js/warp.js`, `lib/three.module.min.js`) — a tiny Three.js terrain renders to a hidden WebGL canvas; `world.js` reads its pixels each frame and hops them into ASCII characters for the visible canvas, with a glyph HUD and aircraft-style controls.
- **Sound** (`js/audio.js`) — everything is synthesised live with the Web Audio API (oscillators, filters, noise, gain envelopes); there are no audio files. The score only exists after a user gesture, and is shaped by pointer and scroll energy.
- **Dust portraits** (`js/dust.js`, `img/dust/*.webp`) — each source photo was rendered to dust on Gather · 聚, captured from headless Chromium, then tone-mapped and colour-matched to its source photo with a stochastic edge dissolve so the borders break into sparse grains. In the browser each canvas reads its relief at full resolution, scatters 3.6k–10.2k grains with true colours, and runs a lightweight physics loop (`ImageData` writes, one blit per poster) only while the poster is on-screen and the page is in folder mode.
- **Look & feel** (`css/tokens.css` + `css/*.css`) — custom properties for the palette, type scale and one easing curve (`cubic-bezier(.16, 1, .3, 1)`); JetBrains Mono for UI/body and Instrument Serif italic for captions, both vendored as `woff2` so the site works offline.
- **Care for motion & access** — `prefers-reduced-motion` gets static frames instead of animation loops; live regions announce planting and mode changes; every control is a real keyboard-reachable button; the loader has a `<noscript>` fallback.

## Run it locally

ES modules need HTTP, not `file://`:

```bash
cd site
python -m http.server 8000
# → http://localhost:8000
```

Any static server works (`npx serve`, nginx, GitHub Pages, …). There is nothing to install or compile.

## Project map

```text
site/
├── index.html          # the long folder page
├── demon.html          # hidden easter egg
├── 404.html            # path grew over
├── css/                # tokens, base, shell, folder, world, demon
├── js/
│   ├── main.js         # boot, loader → folder → world state machine
│   ├── field.js        # the glyph field
│   ├── glyphs.js       # glyph set & species
│   ├── atlas.js        # runtime glyph atlas
│   ├── folder.js       # folder scenes
│   ├── scenes.js       # riverside willow + scrub scenes
│   ├── flowers.js      # L-system ASCII flowers
│   ├── seed.js         # plant-a-word (URL hash sharing)
│   ├── world.js        # WebGL → ASCII world
│   ├── warp.js         # transition into the world
│   ├── dust.js         # interactive dust-portrait gallery
│   ├── orb.js          # the orb cursor
│   ├── loader.js       # boot animation
│   ├── audio.js        # generative WebAudio score
│   └── util.js         # helpers (easing, clamp, reduced motion, …)
├── img/dust/           # Gather 聚 dust portraits (webp)
├── docs/               # README previews
├── fonts/              # JetBrains Mono & Instrument Serif (woff2)
├── lib/                # three.module.min.js (vendored)
└── tools/ascii_gen.py  # early ASCII-art generator used while prototyping
```

## Credits

- Dust portraits made with **[Gather · 聚 by DAO](https://gather.be-of-dao.com/)** — thanks for the dust.
- Fonts: [JetBrains Mono](https://www.jetbrains.com/lp/mono/) and [Instrument Serif](https://github.com/Instrument/instrument-serif) (SIL Open Font License).
- [Three.js](https://threejs.org/) (MIT).
- Built & carved by [subhansh-dev](https://github.com/subhansh-dev).

<p align="center"><sub>✦ NIGHTBLOOM — two people, one lamp. The archive exhales.</sub></p>
