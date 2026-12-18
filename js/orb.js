/* ═══════════════════════════════════════════════════════════════════
   orb.js — THE ORB IS THE CURSOR.
   One glowing ASCII orb: loader, pointer, light source, companion.
   It wanders on a Lissajous+noise path while loading, springs after
   the real pointer in folder mode, and is projected from the world's
   3D companion position when flying.
   ═══════════════════════════════════════════════════════════════════ */
import { glowSprite } from './atlas.js';
import { clamp, damp, noise1, lerp } from './util.js';

const RING_CHARS = ['✦', '˚', '·', '*', '+', '·', '˚', '.'];

export class Orb {
  constructor() {
    this.x = innerWidth * 0.5;
    this.y = innerHeight * 0.52;
    this.tx = this.x; this.ty = this.y;
    this.vx = 0; this.vy = 0;
    this.radius = 150;          // physics influence
    this.scale = 1;             // press / hover response
    this.scaleTarget = 1;
    this.hover = 0;             // 0..1 grows near clickable things
    this.press = 0;
    this.state = 'wander';      // 'wander' | 'cursor' | 'world'
    this.visible = true;
    this._wanderSeed = Math.random() * 100;
    this._lastShed = 0;
    this.worldPos = null;       // {x,y} projected in world mode
    this.trail = [];            // recent positions for dust shedding
  }

  /** loader: smooth wandering path — Lissajous + noise */
  wander(t, W, H) {
    const s = this._wanderSeed;
    const a = t * 0.00042;
    const nx = noise1(s + t * 0.00023) * 0.16;
    const ny = noise1(s * 1.7 + 50 + t * 0.00019) * 0.14;
    this.x = W * (0.5 + 0.26 * Math.sin(a * 2.0 + 0.6) + nx);
    this.y = H * (0.5 + 0.18 * Math.sin(a * 2.7 + 1.9) + ny);
  }

  update(dt, t, env) {
    const { W, H, pointer, mode } = env;

    if (this.state === 'wander') {
      this.wander(t, W, H);
    } else if (this.state === 'cursor') {
      if (env.orbTarget) {
        /* scripted dives (loader exit, mode transitions) override the pointer */
        this.tx = env.orbTarget.x; this.ty = env.orbTarget.y;
        const l = 1 - Math.exp(-7 * dt);
        this.x += (this.tx - this.x) * l;
        this.y += (this.ty - this.y) * l;
      } else {
        const idle = pointer && pointer.active ? 0 : 1;
        if (idle && pointer && pointer.lastMove && t - pointer.lastMove > 2600) {
          /* drift gently when the visitor stops — the light keeps breathing */
          const a = t * 0.0003;
          this.tx = W * (0.5 + 0.2 * Math.sin(a * 1.3));
          this.ty = H * (0.5 + 0.14 * Math.sin(a * 1.7 + 2));
        } else if (pointer) {
          this.tx = pointer.x; this.ty = pointer.y;
        }
        const l = 1 - Math.exp(-9 * dt);
        this.x += (this.tx - this.x) * l;
        this.y += (this.ty - this.y) * l;
      }
    } else if (this.state === 'world' && this.worldPos) {
      this.x = damp(this.x, this.worldPos.x, 14, dt);
      this.y = damp(this.y, this.worldPos.y, 14, dt);
    }

    /* velocity for dust shedding */
    this.vx = (this.x - (this._px ?? this.x)) / Math.max(dt, 0.001);
    this.vy = (this.y - (this._py ?? this.y)) / Math.max(dt, 0.001);
    this._px = this.x; this._py = this.y;

    /* scale: grows near clickables, shrinks when pressing */
    this.hover = damp(this.hover, this.hoverTarget || 0, 10, dt);
    this.press = damp(this.press, this.pressTarget || 0, 16, dt);
    this.scaleTarget = 1 + this.hover * 0.55 - this.press * 0.38;
    this.scale = damp(this.scale, this.scaleTarget, 12, dt);

    /* shed ASCII dust behind a moving orb (. ' ` * ·) */
    const speed = Math.hypot(this.vx, this.vy);
    if (this.state !== 'world' && speed > 60 && t - this._lastShed > 46) {
      this._lastShed = t;
      env.shed && env.shed(this.x, this.y, speed);
    }
    this.trail.push(this.x, this.y);
    if (this.trail.length > 40) this.trail.splice(0, 2);
  }

  draw(ctx, t) {
    if (!this.visible) return;
    const r = 16 * this.scale;
    const breathe = 1 + Math.sin(t * 0.0021) * 0.06;
    const rr = r * breathe;

    /* light out of darkness — additive glow */
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = glowSprite(96 * this.scale, '#EDE6D6');
    ctx.globalAlpha = 0.9;
    ctx.drawImage(g, this.x - 96 * this.scale, this.y - 96 * this.scale);
    ctx.restore();

    /* glyph rings — the orb is built from characters, not a circle */
    const rot = t * 0.0008;
    const rings = [
      { rad: 0,   n: 1,  ch: '@',  size: 17, a: 1 },
      { rad: 7,   n: 4,  ch: '%',  size: 15, a: 0.95 },
      { rad: 13,  n: 8,  ch: null, size: 14, a: 0.8 },
      { rad: 22,  n: 12, ch: null, size: 13, a: 0.5 },
    ];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const ring of rings) {
      for (let i = 0; i < ring.n; i++) {
        const ang = rot * (ring.rad ? (ring.rad % 2 ? 1 : -1.4) : 0) + (i / ring.n) * Math.PI * 2;
        const px = this.x + Math.cos(ang) * ring.rad * this.scale * breathe;
        const py = this.y + Math.sin(ang) * ring.rad * this.scale * breathe;
        const ch = ring.ch || RING_CHARS[(i + Math.floor(t * 0.004)) % RING_CHARS.length];
        ctx.globalAlpha = ring.a;
        ctx.fillStyle = '#EDE6D6';
        ctx.font = `500 ${ring.size}px "JetBrains Mono", monospace`;
        ctx.fillText(ch, px, py);
      }
    }
    /* hot core tick */
    ctx.globalAlpha = 0.9 + Math.sin(t * 0.01) * 0.1;
    ctx.fillStyle = '#EDE6D6';
    ctx.font = '500 11px "JetBrains Mono", monospace';
    ctx.fillText('·', this.x, this.y + 1);
    ctx.globalAlpha = 1;
    ctx.textAlign = 'start';
    ctx.textBaseline = 'alphabetic';
    void lerp;
  }
}
