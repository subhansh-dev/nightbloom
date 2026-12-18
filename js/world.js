/* ═══════════════════════════════════════════════════════════════════
   world.js — MODE 2: a sky archipelago of floating islands, rendered
   through a CUSTOM ASCII pass (never the stock AsciiEffect):

     three.js → low-res colour target (with fog depth)
             → normal target (for glyph direction)
             → per-cell: brightness × tilt-shift × sobel edge × normal
               → char ramp + palette quantise + alpha bucket
             → batched drawImage from the cached glyph atlas

   CONTENT: 7 named islands + 1 secret · grass, gardens of all four
   species, rocks, trees · waterfalls of falling stream glyphs with
   splash mist · glowing pools · fairies that circle the player ·
   collectible orbs (bloom / gust / chime / secret) · ASCII clouds ·
   aurora bands · slow day-night shift (background stays black).
   ═══════════════════════════════════════════════════════════════════ */
import * as THREE from '../lib/three.module.min.js';
import { atlasFor, drawGlyphWith } from './atlas.js';
import { PALETTE, C, RAMPS } from './glyphs.js';
import { clamp, lerp, damp, rngFrom, smoothstep } from './util.js';

const ISLANDS = [
  { name: 'the lotus shoals',      x:   0, y: 0,  z:   0, r: 16, pool: true,  falls: true,  accent: C.LOTUS },
  { name: 'the amber shelf',       x:  46, y: 7,  z: -34, r: 12, pool: false, falls: true,  accent: C.SUN },
  { name: 'foxglove spires',       x: -44, y: 14, z: -40, r: 11, pool: true,  falls: false, accent: C.FOX },
  { name: 'cloudbreak meadow',     x:  30, y: 24, z: -78, r: 14, pool: false, falls: true,  accent: C.MOON },
  { name: 'moonfall edge',         x: -58, y: 4,  z:  16, r: 10, pool: true,  falls: false, accent: C.MOON },
  { name: 'the quiet reach',       x:  66, y: 16, z:  28, r: 12, pool: false, falls: false, accent: C.LOTUS },
  { name: 'an island that isn’t on the map', x: -14, y: 42, z: -150, r: 9, pool: true, falls: false, accent: C.SUN, secret: true },
];

const CELL_BASE = 9.1;         // css px per glyph cell at full quality

export function createWorld(opts) { return new World(opts); }

class World {
  constructor({ glCanvas }) {
    this.glCanvas = glCanvas;
    this.fade = 0;
    this.pendingEvents = [];
    this.speed01 = 0;
    this.waterLevel = 0;
    this.time = 0;
    this.orbsGot = 0;

    /* player state */
    this.pos = new THREE.Vector3(0, 14, 26);
    this.vel = new THREE.Vector3();
    this.yaw = 0;               // face the archipelago (-z)
    this.pitch = -0.13;
    this.roll = 0;
    this.flap = 0;
    this.trailPts = [];

    this._cell = { cols: 0, rows: 0, px: CELL_BASE };
    this._colBuf = null;
    this._nrmBuf = null;
    this._lum = null;
    this._edge = null;
    this._buckets = new Map();  // "color|alpha" → [col,row,…]
  }

  /* ══ construction ═══════════════════════════════════════════════ */
  async init() {
    const renderer = new THREE.WebGLRenderer({
      canvas: this.glCanvas, antialias: false, alpha: false,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(1);
    renderer.setClearColor(0x000000, 1);
    this.renderer = renderer;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x000000, 0.0078);
    this.camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 420);

    /* lights: a warm key that cools into night */
    this.hemi = new THREE.HemisphereLight(0xe8e0cf, 0x14141c, 1.0);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffe9c8, 1.0);
    this.sun.position.set(40, 70, 20);
    this.scene.add(this.sun);

    this._buildIslands();
    this._buildWaterfalls();
    this._buildSky();
    this._buildFairies();
    this._buildOrbs();

    /* render targets for the ASCII pass */
    this.colorRT = new THREE.WebGLRenderTarget(16, 16, {
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true,
    });
    this.normalRT = new THREE.WebGLRenderTarget(16, 16, {
      minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true,
    });
    this.normalMat = new THREE.MeshNormalMaterial();

    /* make sure the bold face is in before the atlas freezes */
    try { await document.fonts.load('700 15px "JetBrains Mono"'); } catch (e) { /* fallback stack */ }

    this.ready = true;
  }

  _islandMesh(is, rnd) {
    const g = new THREE.Group();
    /* rock — an inverted, noise-displaced cone with vertex shading */
    const rockGeo = new THREE.ConeGeometry(is.r * 0.98, is.r * 1.9, 9, 4);
    rockGeo.rotateX(Math.PI);            // point down
    const pos = rockGeo.attributes.position;
    const colors = [];
    for (let i = 0; i < pos.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(pos, i);
      const n = Math.sin(v.x * 0.7 + rnd() * 0.4) * Math.cos(v.y * 0.5) * 0.9;
      v.x += n * 0.5; v.z += Math.sin(v.z * 0.8 + i) * 0.45;
      pos.setXYZ(i, v.x, v.y, v.z);
      const t = clamp((v.y + is.r) / (is.r * 1.9), 0, 1);
      const shade = 0.22 + t * 0.5 + rnd() * 0.05;
      colors.push(shade, shade * 0.97, shade * 0.9);
    }
    rockGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    rockGeo.computeVertexNormals();
    const rock = new THREE.Mesh(rockGeo, new THREE.MeshLambertMaterial({ vertexColors: true }));
    rock.position.y = -is.r * 0.92;
    g.add(rock);

    /* grass cap */
    const capGeo = new THREE.CylinderGeometry(is.r, is.r * 0.9, 1.6, 26, 1);
    const capPos = capGeo.attributes.position;
    const capCol = [];
    for (let i = 0; i < capPos.count; i++) {
      const x = capPos.getX(i), y = capPos.getY(i), z = capPos.getZ(i);
      if (y > 0) capPos.setY(i, y + Math.sin(x * 0.6) * Math.cos(z * 0.55) * 0.5);
      const moss = 0.5 + Math.sin(x * 1.7 + z) * 0.12;
      capCol.push(moss * 0.66, moss * 0.78, moss * 0.6);
    }
    capGeo.setAttribute('color', new THREE.Float32BufferAttribute(capCol, 3));
    capGeo.computeVertexNormals();
    const cap = new THREE.Mesh(capGeo, new THREE.MeshLambertMaterial({ vertexColors: true }));
    cap.position.y = 0.4;
    g.add(cap);

    /* trees */
    const nTrees = 2 + Math.floor(rnd() * 4);
    for (let t = 0; t < nTrees; t++) {
      const a = rnd() * Math.PI * 2, d = rnd() * is.r * 0.62;
      const tree = new THREE.Group();
      const h = 3 + rnd() * 3.4;
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.34, h * 0.5, 5),
        new THREE.MeshLambertMaterial({ color: 0x6b6357 })
      );
      trunk.position.y = h * 0.25;
      tree.add(trunk);
      for (let c = 0; c < 3; c++) {
        const cone = new THREE.Mesh(
          new THREE.ConeGeometry(1.7 - c * 0.42, h * 0.44, 6),
          new THREE.MeshLambertMaterial({ color: c % 2 ? 0x7d9b74 : 0x8fae83 })
        );
        cone.position.y = h * 0.45 + c * h * 0.2;
        tree.add(cone);
      }
      tree.position.set(Math.cos(a) * d, 1.2, Math.sin(a) * d);
      tree.scale.setScalar(0.8 + rnd() * 0.7);
      g.add(tree);
    }

    /* rocks */
    for (let t = 0; t < 3 + Math.floor(rnd() * 3); t++) {
      const a = rnd() * Math.PI * 2, d = rnd() * is.r * 0.8;
      const rock2 = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.6 + rnd() * 1.1, 0),
        new THREE.MeshLambertMaterial({ color: 0x9a948a, flatShading: true })
      );
      rock2.position.set(Math.cos(a) * d, 1.3, Math.sin(a) * d);
      rock2.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
      g.add(rock2);
    }

    /* flower gardens — all four species as tiny accent sprites */
    const accents = [C.LOTUS, C.FOX, C.SUN, C.MOON];
    const hexOf = ['#FF8FA3', '#B47CFF', '#FFB347', '#8FE8DF'];
    const nPatches = 4 + Math.floor(rnd() * 5);
    for (let f = 0; f < nPatches; f++) {
      const a = rnd() * Math.PI * 2, d = 2 + rnd() * (is.r - 3);
      const kind = Math.floor(rnd() * 4);
      const flower = new THREE.Group();
      const stem = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.07, 1.1, 4),
        new THREE.MeshLambertMaterial({ color: 0x74906c })
      );
      stem.position.y = 0.55;
      flower.add(stem);
      const head = new THREE.Mesh(
        kind === 2 ? new THREE.SphereGeometry(0.42, 6, 5)
                   : new THREE.ConeGeometry(0.3, 0.62, kind === 1 ? 5 : 6),
        new THREE.MeshBasicMaterial({ color: hexOf[kind] })
      );
      head.position.y = kind === 2 ? 1.16 : 1.2;
      if (kind === 1) head.rotation.z = Math.PI;   // foxglove bells hang
      flower.add(head);
      flower.position.set(Math.cos(a) * d, 1.2, Math.sin(a) * d);
      flower.scale.setScalar(0.75 + rnd() * 0.8);
      flower.userData = { kind, accents: accents[kind], phase: rnd() * 6.28 };
      g.add(flower);
      (this.flowerPatches || (this.flowerPatches = [])).push(flower);
    }

    /* glowing pool */
    if (is.pool) {
      const pool = new THREE.Mesh(
        new THREE.CircleGeometry(is.r * 0.3, 22),
        new THREE.MeshBasicMaterial({ color: 0x8FE8DF, transparent: true, opacity: 0.85 })
      );
      pool.rotation.x = -Math.PI / 2;
      pool.position.y = 1.28;
      g.add(pool);
      const halo = new THREE.Mesh(
        new THREE.CircleGeometry(is.r * 0.44, 22),
        new THREE.MeshBasicMaterial({ color: 0x8FE8DF, transparent: true, opacity: 0.16 })
      );
      halo.rotation.x = -Math.PI / 2;
      halo.position.y = 1.24;
      g.add(halo);
      this.pool = this.pool || [];
      this.pool.push({ mesh: pool, halo });
    }

    g.position.set(is.x, is.y, is.z);
    return g;
  }

  _buildIslands() {
    this.islandGroups = [];
    this.flowerPatches = [];
    ISLANDS.forEach((is, i) => {
      const rnd = rngFrom(1000 + i * 77);
      const g = this._islandMesh(is, rnd);
      this.scene.add(g);
      this.islandGroups.push(g);
      is.topY = is.y + 1.2;
    });
  }

  _buildWaterfalls() {
    this.falls = [];
    ISLANDS.forEach((is, i) => {
      if (!is.falls) return;
      const rnd = rngFrom(500 + i * 31);
      const a = rnd() * Math.PI * 2;
      const edge = new THREE.Vector3(
        is.x + Math.cos(a) * is.r * 0.92,
        is.y + 1.1,
        is.z + Math.sin(a) * is.r * 0.92
      );
      const N = 170;
      const positions = new Float32Array(N * 3);
      const seeds = new Float32Array(N);
      for (let p = 0; p < N; p++) {
        seeds[p] = rnd();
        positions[p * 3] = edge.x + (rnd() - 0.5) * 1.6;
        positions[p * 3 + 1] = edge.y - rnd() * 46;
        positions[p * 3 + 2] = edge.z + (rnd() - 0.5) * 1.6;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const mat = new THREE.PointsMaterial({
        color: 0x8FE8DF, size: 0.55, transparent: true, opacity: 0.9, fog: true,
      });
      const pts = new THREE.Points(geo, mat);
      this.scene.add(pts);

      /* splash mist where the fall dissolves into the void */
      const M = 60;
      const mistPos = new Float32Array(M * 3);
      for (let p = 0; p < M; p++) {
        const ang = rnd() * Math.PI * 2, rr = rnd() * 4;
        mistPos[p * 3] = edge.x + Math.cos(ang) * rr;
        mistPos[p * 3 + 1] = edge.y - 46 - rnd() * 7;
        mistPos[p * 3 + 2] = edge.z + Math.sin(ang) * rr;
      }
      const mistGeo = new THREE.BufferGeometry();
      mistGeo.setAttribute('position', new THREE.BufferAttribute(mistPos, 3));
      const mist = new THREE.Points(mistGeo, new THREE.PointsMaterial({
        color: 0xEDE6D6, size: 1.5, transparent: true, opacity: 0.24, fog: true,
      }));
      this.scene.add(mist);

      this.falls.push({ edge, pts, seeds, mist, speed: 16 + rnd() * 8, depth: 46 });
    });
  }

  _buildSky() {
    /* sparse dim star glyphs */
    const S = 420;
    const sp = new Float32Array(S * 3);
    const rnd = rngFrom(4242);
    for (let i = 0; i < S; i++) {
      const th = rnd() * Math.PI * 2, ph = Math.acos(rnd() * 1.6 - 0.6);
      const r = 190 + rnd() * 90;
      sp[i * 3] = Math.sin(ph) * Math.cos(th) * r;
      sp[i * 3 + 1] = Math.abs(Math.cos(ph)) * r * 0.7 + 6;
      sp[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * r;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.starMat = new THREE.PointsMaterial({
      color: 0xEDE6D6, size: 1.1, transparent: true, opacity: 0.55, fog: false, sizeAttenuation: true,
    });
    this.scene.add(new THREE.Points(starGeo, this.starMat));

    /* ASCII clouds — flattened soft masses */
    this.clouds = [];
    for (let c = 0; c < 9; c++) {
      const g = new THREE.Group();
      const n = 4 + Math.floor(rnd() * 5);
      for (let i = 0; i < n; i++) {
        const m = new THREE.Mesh(
          new THREE.SphereGeometry(4 + rnd() * 6, 7, 5),
          new THREE.MeshBasicMaterial({ color: 0xEDE6D6, transparent: true, opacity: 0.1, fog: false })
        );
        m.position.set((rnd() - 0.5) * 16, (rnd() - 0.5) * 3, (rnd() - 0.5) * 8);
        m.scale.y = 0.42;
        g.add(m);
      }
      g.position.set((rnd() - 0.5) * 340, 26 + rnd() * 60, (rnd() - 0.5) * 340);
      g.userData = { drift: 0.6 + rnd() * 1.4 };
      this.scene.add(g);
      this.clouds.push(g);
    }

    /* aurora bands — additive ribbons between two accents */
    this.auroras = [];
    for (let a = 0; a < 3; a++) {
      const pts = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8;
        pts.push(new THREE.Vector3(
          -160 + t * 320,
          70 + Math.sin(t * 6 + a * 2) * 16 + a * 14,
          -150 - a * 30 + Math.cos(t * 4 + a) * 24
        ));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const geo = new THREE.TubeGeometry(curve, 60, 3.4 + a * 1.4, 5, false);
      const mat = new THREE.MeshBasicMaterial({
        color: a === 1 ? 0xB47CFF : a === 2 ? 0x8FE8DF : 0x8FE8DF,
        transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending,
        depthWrite: false, fog: false, side: THREE.DoubleSide,
      });
      const tube = new THREE.Mesh(geo, mat);
      this.scene.add(tube);
      this.auroras.push({ mesh: tube, mat, phase: a * 2.1 });
    }
  }

  _buildFairies() {
    this.fairies = [];
    const rnd = rngFrom(777);
    for (let i = 0; i < 7; i++) {
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(0.3, 6, 5),
        new THREE.MeshBasicMaterial({ color: i % 2 ? 0xFFB347 : 0xEDE6D6, fog: false })
      );
      this.scene.add(m);
      /* sparkle trail */
      const T = 14;
      const tp = new Float32Array(T * 3);
      const tg = new THREE.BufferGeometry();
      tg.setAttribute('position', new THREE.BufferAttribute(tp, 3));
      const trail = new THREE.Points(tg, new THREE.PointsMaterial({
        color: i % 2 ? 0xFFB347 : 0xEDE6D6, size: 0.42, transparent: true,
        opacity: 0.7, fog: false, depthWrite: false,
      }));
      this.scene.add(trail);
      this.fairies.push({
        mesh: m, trail, history: [],
        phase: rnd() * 6.28, radius: 5 + rnd() * 7, speed: 0.5 + rnd() * 0.7,
        yOff: -1 + rnd() * 4,
      });
    }
  }

  _buildOrbs() {
    this.orbs = [];
    const rnd = rngFrom(9090);
    ISLANDS.forEach((is, i) => {
      const y = is.y + 4.5 + (i === 6 ? 2 : 0);
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(i === 6 ? 0.85 : 0.6, 8, 7),
        new THREE.MeshBasicMaterial({ color: i === 6 ? 0xFFB347 : 0xEDE6D6, fog: false })
      );
      m.position.set(is.x + (rnd() - 0.5) * 4, y, is.z + (rnd() - 0.5) * 4);
      this.scene.add(m);
      this.orbs.push({ mesh: m, base: m.position.clone(), got: false, is, phase: rnd() * 6.28 });
    });
  }

  /* ══ sizing ═════════════════════════════════════════════════════ */
  resize(w, h, quality = 1) {
    this.w = w; this.h = h;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const px = CELL_BASE / Math.max(0.4, quality);
    const cols = Math.max(60, Math.round(w / px));
    const rows = Math.max(40, Math.round(h / px));
    this._cell = { cols, rows, px: w / cols };
    const rtC = this._rtC = Math.max(48, cols >> 1);
    const rtR = this._rtR = Math.max(30, rows >> 1);
    this.colorRT.setSize(rtC, rtR);
    this._colBuf = new Uint8Array(rtC * rtR * 4);
    this._lumRT = new Float32Array(rtC * rtR);
    this._lum = new Float32Array(cols * rows);
    this._edge = new Float32Array(cols * rows);
    this._slopeX = new Float32Array(cols * rows);
    const rowLUT = this._rowLUT = new Int32Array(rows);
    for (let r = 0; r < rows; r++) rowLUT[r] = Math.min(rtR - 1, (r * rtR / rows) | 0);
    const colLUT = this._colLUT = new Int32Array(cols);
    for (let c = 0; c < cols; c++) colLUT[c] = Math.min(rtC - 1, (c * rtC / cols) | 0);
  }

  /* ══ per-frame simulation ═══════════════════════════════════════ */
  update(dt, input) {
    if (!this.ready) return;
    this.time += dt;
    const t = this.time;

    /* ── look ── */
    this.yaw -= (input.lookDX || 0) * 0.0023;
    this.pitch = clamp(this.pitch - (input.lookDY || 0) * 0.0021, -1.25, 1.15);

    /* ── thrust: WASD + stick ── */
    const k = input.keys || new Set();
    let fwd = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0) - (input.stick?.y || 0);
    let str = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0) + (input.stick?.x || 0);
    let lift = (k.has('Space') ? 1 : 0) - (k.has('ShiftLeft') || k.has('ShiftRight') ? 1 : 0) + (input.lift || 0);
    fwd = clamp(fwd, -1, 1); str = clamp(str, -1, 1); lift = clamp(lift, -1, 1);

    const sinY = Math.sin(this.yaw), cosY = Math.cos(this.yaw);
    const dir = new THREE.Vector3(
      -sinY * fwd + cosY * str, 0, -cosY * fwd - sinY * str
    );
    const SPEED = 17;
    const target = dir.multiplyScalar(SPEED);
    target.y = lift * 9.5;
    /* momentum: accelerate toward target velocity, keep a little drift */
    this.vel.x = damp(this.vel.x, target.x, 2.6, dt);
    this.vel.z = damp(this.vel.z, target.z, 2.6, dt);
    this.vel.y = damp(this.vel.y, target.y, 3.1, dt);
    this.pos.addScaledVector(this.vel, dt);

    /* banking from lateral input + turn rate */
    const turn = str * 0.42 + (input.lookDX || 0) * 0.004;
    this.roll = damp(this.roll, clamp(-turn, -0.5, 0.5), 4.5, dt);

    /* island collision — you can land on the grass */
    for (const is of ISLANDS) {
      const dx = this.pos.x - is.x, dz = this.pos.z - is.z;
      if (dx * dx + dz * dz < is.r * is.r * 0.85) {
        const floor = is.topY + 1.6;
        if (this.pos.y < floor) {
          this.pos.y = floor;
          if (this.vel.y < 0) this.vel.y *= -0.18;
        }
      }
    }
    if (this.pos.y < -34) { this.pos.y = -34; this.vel.y = Math.max(this.vel.y, 2); }
    /* soft world bounds */
    this.pos.x = clamp(this.pos.x, -170, 170);
    this.pos.z = clamp(this.pos.z, -210, 130);

    this.speed01 = clamp(this.vel.length() / 26, 0, 1);
    this.flap += dt * (5 + this.speed01 * 9);

    /* ── camera: third-person chase with damping ── */
    const back = new THREE.Vector3(sinY, 0, cosY);
    const want = this.pos.clone()
      .addScaledVector(back, 9.5)
      .add(new THREE.Vector3(0, 3.4, 0));
    if (!this._camInit) { this.camera.position.copy(want); this._camInit = true; }
    this.camera.position.x = damp(this.camera.position.x, want.x, 4.2, dt);
    this.camera.position.y = damp(this.camera.position.y, want.y, 4.2, dt);
    this.camera.position.z = damp(this.camera.position.z, want.z, 4.2, dt);
    const look = this.pos.clone().addScaledVector(back, -6);
    look.y += Math.sin(this.pitch) * 9;
    this.camera.lookAt(look);
    this.camera.rotation.z = damp(this.camera.rotation.z, this.roll, 5, dt);

    /* ── waterfalls: falling stream glyphs ── */
    for (const f of this.falls) {
      const p = f.pts.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        let y = p.getY(i) - (f.speed + f.seeds[i] * 9) * dt;
        if (y < f.edge.y - f.depth) y = f.edge.y + (Math.random() - 0.5) * 0.6;
        p.setY(i, y);
        p.setX(i, p.getX(i) + Math.sin(t * 3 + i) * 0.004);
      }
      p.needsUpdate = true;
      f.mist.material.opacity = 0.16 + Math.sin(t * 2 + f.edge.x) * 0.07;
    }

    /* ── fairies: curious orbits around the player ── */
    for (const fy of this.fairies) {
      const a = t * fy.speed + fy.phase;
      const want2 = new THREE.Vector3(
        this.pos.x + Math.cos(a) * fy.radius,
        this.pos.y + fy.yOff + Math.sin(t * 1.7 + fy.phase) * 1.4,
        this.pos.z + Math.sin(a) * fy.radius
      );
      fy.mesh.position.x = damp(fy.mesh.position.x, want2.x, 3, dt);
      fy.mesh.position.y = damp(fy.mesh.position.y, want2.y, 3, dt);
      fy.mesh.position.z = damp(fy.mesh.position.z, want2.z, 3, dt);
      const scl = 0.8 + Math.sin(t * 9 + fy.phase) * 0.3;
      fy.mesh.scale.setScalar(scl);
      fy.history.unshift(fy.mesh.position.clone());
      if (fy.history.length > 14) fy.history.pop();
      const tp = fy.trail.geometry.attributes.position;
      for (let i = 0; i < 14; i++) {
        const p = fy.history[Math.min(i, fy.history.length - 1)] || fy.mesh.position;
        tp.setXYZ(i, p.x, p.y, p.z);
      }
      tp.needsUpdate = true;
    }

    /* ── collectible orbs ── */
    for (const o of this.orbs) {
      if (o.got) continue;
      o.mesh.position.y = o.base.y + Math.sin(t * 1.6 + o.phase) * 0.7;
      o.mesh.rotation.y += dt * 1.4;
      const d2 = o.mesh.position.distanceToSquared(this.pos);
      if (d2 < 16) {
        o.got = true;
        o.mesh.visible = false;
        this.orbsGot++;
        const at = this._project(o.mesh.position);
        if (o.is.secret) {
          this.pendingEvents.push({ type: 'secret', at });
          this.pendingEvents.push({ type: 'chime', seed: 7, at });
        } else if (this.orbsGot % 3 === 2) {
          /* a gust — shove the player skyward */
          this.vel.y += 7;
          this.pendingEvents.push({ type: 'gust', at });
        } else {
          this.pendingEvents.push({ type: 'chime', seed: this.orbsGot, at });
        }
      }
    }

    /* ── drift: clouds, pools, flowers, aurora, day/night ── */
    for (const c of this.clouds) {
      c.position.x += c.userData.drift * dt;
      if (c.position.x > 190) c.position.x = -190;
    }
    for (const p of this.pool || []) {
      const pulse = 0.78 + Math.sin(t * 1.3) * 0.14;
      p.mesh.material.opacity = pulse;
      p.halo.scale.setScalar(1 + Math.sin(t * 1.3) * 0.08);
    }
    for (const fl of this.flowerPatches) {
      const s = Math.sin(t * 1.4 + fl.userData.phase) * 0.1;
      fl.rotation.z = s;
    }
    const day = 0.5 + 0.5 * Math.sin(t * (Math.PI * 2) / 120 + 0.7);
    this.sun.intensity = 0.55 + day * 0.9;
    this.sun.color.setHSL(0.09 - (1 - day) * 0.42, 0.5, 0.62 + day * 0.2);
    this.hemi.intensity = 0.6 + day * 0.55;
    this.starMat.opacity = 0.35 + (1 - day) * 0.5;
    for (const au of this.auroras) {
      au.mat.opacity = 0.1 + (1 - day) * 0.24 + Math.sin(t * 0.7 + au.phase) * 0.05;
      au.mesh.position.x = Math.sin(t * 0.05 + au.phase) * 8;
    }

    /* water proximity for the audio layer */
    let nearest = 1e9;
    for (const f of this.falls) nearest = Math.min(nearest, f.edge.distanceTo(this.camera.position));
    this.waterLevel = clamp(1 - nearest / 42, 0, 1);

    /* player glyph trail (world → screen) */
    this.trailPts.unshift(this.pos.clone().add(new THREE.Vector3(0, 0.4, 0)));
    if (this.trailPts.length > 26) this.trailPts.pop();
  }

  /* ══ the custom ASCII pass ══════════════════════════════════════ */
  render(ctx) {
    if (!this.ready || this.fade <= 0.01) return;
    const { cols, rows, px } = this._cell;
    const W = this.w, H = this.h;

    /* 1 · colour (fog carries depth) — a single pass + single readback;
       slope direction is recovered from the luminance gradient instead
       of a second normal render (the readback sync is the expensive bit) */
    this.renderer.setRenderTarget(this.colorRT);
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(null);

    const rtC = this._rtC, rtR = this._rtR;
    const col = this._colBuf;
    this.renderer.readRenderTargetPixels(this.colorRT, 0, 0, rtC, rtR, col);

    /* luminance at target res (flip y: GL reads bottom-up) … */
    const lumRT = this._lumRT;
    for (let r = 0; r < rtR; r++) {
      const src = (rtR - 1 - r) * rtC * 4;
      const dst = r * rtC;
      for (let c = 0; c < rtC; c++) {
        const s = src + c * 4;
        const lin = (0.2126 * col[s] + 0.7152 * col[s + 1] + 0.0722 * col[s + 2]) / 255;
        lumRT[dst + c] = Math.pow(lin, 0.4545);   // linear → display
      }
    }
    /* … then nearest-upsampled onto the glyph grid */
    const lum = this._lum, rowLUT = this._rowLUT, colLUT = this._colLUT;
    for (let r = 0; r < rows; r++) {
      const rowSrc = rowLUT[r] * rtC;
      const dst = r * cols;
      for (let c = 0; c < cols; c++) lum[dst + c] = lumRT[rowSrc + colLUT[c]];
    }

    /* sobel-ish edge magnitude + slope direction (replaces the normal map) */
    const edge = this._edge, slopeX = this._slopeX || (this._slopeX = new Float32Array(cols * rows));
    this._slopeX = slopeX;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        const l = lum[i - (c > 0 ? 1 : 0)], rr = lum[i + (c < cols - 1 ? 1 : 0)];
        const u = lum[i - (r > 0 ? cols : 0)], d = lum[i + (r < rows - 1 ? cols : 0)];
        const gx = rr - l, gy = d - u;
        edge[i] = Math.abs(gx) + Math.abs(gy);
        slopeX[i] = gy > 0.06 ? 1 : gy < -0.06 ? -1 : 0;   // lit-from-above slopes
      }
    }

    /* 3 · map every cell to a glyph — batched by colour|alpha */
    const buckets = this._buckets;
    buckets.clear();
    const fontPx = Math.max(9, Math.round(px * 1.46));
    const { atlas } = atlasFor(fontPx, undefined, '700', true);
    const pal = PALETTE;
    const fade = this.fade;
    const t = this.time;

    for (let r = 0; r < rows; r++) {
      /* tilt-shift: the horizon band reads brightest */
      const rowN = r / rows;
      const tilt = 1 - 0.5 * Math.abs(rowN - 0.46) * 2 * (rowN > 0.46 ? 1 : 0.6);
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        const b = lum[i];
        if (b < 0.03) continue;

        /* assembling transition: cells condense out of noise */
        if (fade < 0.995) {
          const n = ((Math.imul(c, 92837111) ^ Math.imul(r + 1, 689287499)) >>> 0) % 1000;
          if (n / 1000 > fade * fade * 1.15 + 0.02) continue;
        }

        const s = (rowLUT[r] * rtC + colLUT[c]) * 4;
        const R = col[s], G = col[s + 1], B = col[s + 2];

        /* quantise to the strict palette by HUE (brightness lives in alpha):
           greys & vegetation → bone · warm → sun · cyan → moon · pink → lotus
           · violet → foxglove. Dark UI inks are never picked here. */
        const mx = Math.max(R, G, B), mn = Math.min(R, G, B);
        const chroma = mx - mn;
        let ci = C.BONE;
        /* accents need real saturation AND real brightness — warm dim
           noise must never paint the whole sky amber */
        if (chroma > 34 && b > 0.16) {
          let hue;
          if (mx === R) hue = 60 * (((G - B) / chroma) % 6);
          else if (mx === G) hue = 60 * ((B - R) / chroma + 2);
          else hue = 60 * ((R - G) / chroma + 4);
          if (hue < 0) hue += 360;
          if (hue >= 55 && hue <= 155) ci = C.BONE;          // greens read as bone
          else {
            const d = [33, 174, 262, 350].map(h => Math.min(Math.abs(hue - h), 360 - Math.abs(hue - h)));
            ci = d.indexOf(Math.min(...d)) === 0 ? C.SUN
               : d.indexOf(Math.min(...d)) === 1 ? C.MOON
               : d.indexOf(Math.min(...d)) === 2 ? C.FOX : C.LOTUS;
          }
        }

        /* char selection: edges → slope → ground → water → soft matter */
        const e = edge[i];
        const sx = slopeX[i];
        let ch;
        if (e > 0.26 && b > 0.3) ch = b > 0.55 ? '#' : '+';
        else if (e > 0.2) ch = ':';
        else if (sx === 0 && b > 0.42) ch = RAMPS.grass[(c * 7 + r * 13) % RAMPS.grass.length];
        else if (sx > 0) ch = '\\';
        else if (sx < 0) ch = '/';
        else if (ci === C.MOON && b > 0.16) ch = RAMPS.water[(r + c) % RAMPS.water.length];
        else if (ci === C.SUN || ci === C.LOTUS || ci === C.FOX) ch = (c + r) % 5 === 0 ? '*' : '·';
        else ch = b > 0.58 ? '=' : b > 0.24 ? '-' : '.';

        let a = Math.pow(b, 0.44) * (0.66 + 0.34 * tilt) * fade;
        a = Math.min(1, Math.round(a * 8) / 8);
        if (a < 0.25) continue;              // faint floor: no ghost lattice
        const key = ci * 16 + Math.round(a * 8);
        let arr = buckets.get(key);
        if (!arr) { arr = []; buckets.set(key, arr); }
        arr.push(c, r, ch.charCodeAt(0));
      }
    }

    /* 4 · draw the batches */
    const oldAlpha = ctx.globalAlpha;
    for (const [key, arr] of buckets) {
      const ci = (key / 16) | 0;
      const a = ((key % 16) / 8);
      const half = (atlas.cw - px) / 2, halfH = (atlas.ch - px) / 2;
      for (let j = 0; j < arr.length; j += 3) {
        const c = arr[j], r = arr[j + 1], ch = String.fromCharCode(arr[j + 2]);
        drawGlyphWith(ctx, atlas, ch, ci,
          c * px - half, r * px - halfH, a);
      }
      void oldAlpha;
    }
    ctx.globalAlpha = 1;
    void smoothstep; void lerp;
  }

  /* ══ data for main.js ═══════════════════════════════════════════ */
  _project(v) {
    const p = v.clone().project(this.camera);
    return {
      x: (p.x * 0.5 + 0.5) * this.w,
      y: (-p.y * 0.5 + 0.5) * this.h,
      z: p.z,
    };
  }

  companion() {
    const t = this.time;
    const back = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const p = this.pos.clone()
      .addScaledVector(right, 1.9 + Math.sin(t * 0.9) * 0.5)
      .add(new THREE.Vector3(0, 1.1 + Math.sin(t * 1.4) * 0.35, 0))
      .addScaledVector(back, -0.6);
    const pr = this._project(p);
    return pr.z < 1 ? pr : { x: this.w * 0.5, y: this.h * 0.5 };
  }

  player() {
    const pr = this._project(this.pos.clone().add(new THREE.Vector3(0, 0.7, 0)));
    return {
      x: pr.x, y: pr.y,
      roll: this.roll,
      flap: this.flap,
      visible: pr.z < 1,
    };
  }

  trail() {
    const out = [];
    const ramp = ['·', '˚', '*', '✦'];
    for (let i = 1; i < this.trailPts.length; i++) {
      const pr = this._project(this.trailPts[i]);
      if (pr.z >= 1) continue;
      const age = i / this.trailPts.length;
      out.push({
        x: pr.x, y: pr.y,
        a: (1 - age) * 0.75 * this.fade,
        ch: ramp[Math.min(3, (age * 4) | 0)],
        c: age < 0.4 ? '#EDE6D6' : '#8FE8DF',
      });
    }
    return out;
  }

  stats() {
    let zone = 'open sky';
    let best = 1e9;
    for (const is of ISLANDS) {
      const d = Math.hypot(this.pos.x - is.x, this.pos.z - is.z) + Math.abs(this.pos.y - is.y) * 0.6;
      if (d < best) { best = d; zone = is.name; }
    }
    return {
      alt: this.pos.y,
      vel: this.vel.length(),
      orbs: this.orbsGot,
      zone: best < 55 ? zone : 'the open dark',
    };
  }
}
