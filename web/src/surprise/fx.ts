// Particle effects of the Christmas surprise on one <canvas> over the wall area (overlay-local px): fire breath,
// fireballs, burning spots, the thrown coal and its impact (flash, shock rings, debris, coal bits, snow, dust).
//
// One canvas, drawn from the controller's requestAnimationFrame (`step`). Two passes per frame: normal blending for
// smoke, dust, debris and snow, then additive ('lighter') for flames, embers, sparks and glows. Soft blobs are
// pre-rendered sprites (drawImage only). A particle cap, the spawn rate and the canvas resolution follow the render
// quality tier (web/src/stage/quality.ts). Nothing here touches the DOM besides the canvas.
import { getQuality, type Quality } from '../stage/quality';

export interface Pt {
  x: number;
  y: number;
}

// particle kinds
const FLAME = 0;
const EMBER = 1;
const SMOKE = 2;
const DEBRIS = 3;
const SNOW = 4;
const RING = 5;
const FLASH = 6;
const DUST = 7;
const SPARK = 8;

interface P {
  k: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  /** size at birth and at death (px) */
  s0: number;
  s1: number;
  rot: number;
  vr: number;
  /** velocity damping per second (exp) */
  drag: number;
  /** gravity px/s² (negative: buoyant) */
  g: number;
  seed: number;
  /** colour / variant index (meaning per kind) */
  c: number;
  /** peak alpha */
  a: number;
  /** ground line for bouncing (debris, snow); Infinity = none */
  gy: number;
  bounces: number;
}

interface Fire {
  x: number;
  y: number;
  /** half width of the burning patch (px) */
  w: number;
  s: number;
  t0: number;
  dur: number;
  acc: number;
  sacc: number;
}

interface Proj {
  kind: 'fireball' | 'coal';
  from: Pt;
  ctrl: Pt;
  to: Pt;
  t0: number;
  dur: number;
  s: number;
  acc: number;
  x: number;
  y: number;
  rot: number;
  done: () => void;
}

const TIER: Record<Quality, { cap: number; rate: number; dpr: number }> = {
  high: { cap: 1400, rate: 1, dpr: 1.5 },
  medium: { cap: 800, rate: 0.65, dpr: 1 },
  low: { cap: 420, rate: 0.4, dpr: 0.75 },
};
const MAX_FIRES = 12;

const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** Quadratic bezier point. */
function qb(a: Pt, c: Pt, b: Pt, t: number): Pt {
  const u = 1 - t;
  return { x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y };
}

// ---- sprites ----

function soft(r: number, g: number, b: number, hard = 0.35): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d')!;
  const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, `rgba(${r},${g},${b},1)`);
  gr.addColorStop(hard, `rgba(${r},${g},${b},0.72)`);
  gr.addColorStop(0.7, `rgba(${r},${g},${b},0.2)`);
  gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
  x.fillStyle = gr;
  x.fillRect(0, 0, 64, 64);
  return c;
}

/** Fire colour over a flame's life: white-yellow, yellow, orange, red, dark red. */
const FIRE_STOPS: [number, number, number, number][] = [
  [0, 255, 252, 228],
  [0.14, 255, 238, 150],
  [0.32, 255, 197, 49],
  [0.52, 255, 128, 26],
  [0.72, 232, 70, 31],
  [0.88, 168, 35, 26],
  [1, 90, 24, 16],
];
const FIRE_N = 24;

function fireColor(t: number): [number, number, number] {
  for (let i = 1; i < FIRE_STOPS.length; i++) {
    const b = FIRE_STOPS[i]!;
    if (t <= b[0]) {
      const a = FIRE_STOPS[i - 1]!;
      const u = (t - a[0]) / (b[0] - a[0]);
      return [a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, a[3] + (b[3] - a[3]) * u].map(Math.round) as [number, number, number];
    }
  }
  const l = FIRE_STOPS[FIRE_STOPS.length - 1]!;
  return [l[1], l[2], l[3]];
}

let SPR: {
  fire: HTMLCanvasElement[];
  smoke: HTMLCanvasElement;
  soot: HTMLCanvasElement;
  snowDust: HTMLCanvasElement;
  earthDust: HTMLCanvasElement;
  warm: HTMLCanvasElement;
  orange: HTMLCanvasElement;
} | null = null;

function sprites() {
  if (!SPR) {
    SPR = {
      fire: Array.from({ length: FIRE_N }, (_, i) => {
        const [r, g, b] = fireColor(i / (FIRE_N - 1));
        return soft(r, g, b, 0.3);
      }),
      smoke: soft(70, 62, 72, 0.4),
      soot: soft(34, 30, 38, 0.4),
      snowDust: soft(238, 245, 252, 0.4),
      earthDust: soft(150, 122, 96, 0.4),
      warm: soft(255, 240, 200, 0.25),
      orange: soft(255, 140, 40, 0.25),
    };
  }
  return SPR;
}

/** Rock / coal chunk outlines (unit size). */
const SHAPES: number[][] = [
  [-1, -0.4, -0.3, -1, 0.7, -0.7, 1, 0.2, 0.4, 0.9, -0.6, 0.8],
  [-0.9, -0.8, 0.5, -1, 1, -0.1, 0.6, 0.8, -0.4, 1, -1, 0.2],
  [-1, 0, -0.5, -0.9, 0.3, -0.8, 0.9, -0.3, 0.8, 0.6, 0, 1, -0.7, 0.7],
  [-0.8, -0.6, 0.2, -1, 1, -0.5, 0.7, 0.7, -0.2, 0.9],
];
const DEBRIS_COLORS = ['#6B4A2F', '#8A6A48', '#4E3A2A', '#A89482', '#1F1F27', '#3B3B49', '#2B2230'];
/** colour indexes of coal pieces (they get a white shine) */
const COAL_C0 = 4;

export class Fx {
  private cv: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private ps: P[] = [];
  private fires: Fire[] = [];
  private projs: Proj[] = [];
  private W = 0;
  private H = 0;
  private dpr = 1;
  private q: Quality = getQuality();
  private last = 0;
  private time = 0;
  private dirty = false;
  private flameAcc = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
  }

  resize(w: number, h: number) {
    const q = getQuality();
    const dpr = Math.min(window.devicePixelRatio || 1, TIER[q].dpr);
    if (w === this.W && h === this.H && dpr === this.dpr) return;
    this.W = w;
    this.H = h;
    this.dpr = dpr;
    this.cv.width = Math.max(1, Math.round(w * dpr));
    this.cv.height = Math.max(1, Math.round(h * dpr));
    this.dirty = true;
  }

  /** Drop everything at once (view switched, surprise over). Pending projectiles never arrive. */
  clear() {
    this.ps.length = 0;
    this.fires.length = 0;
    this.projs.length = 0;
    this.flameAcc = 0;
  }

  busy() {
    return this.ps.length > 0 || this.fires.length > 0 || this.projs.length > 0;
  }

  // ---- emitters ----

  /**
   * Fire breath for `dt` seconds: a turbulent cone of flame particles from `from` (the mouth) that reaches `to` in
   * about 0.3 s, then slows, billows, rises and turns to smoke. Call every frame while he breathes.
   */
  flame(from: Pt, to: Pt, dt: number, s: number, power = 1) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const d = Math.max(30, Math.hypot(dx, dy));
    const ux = dx / d;
    const uy = dy / d;
    const K = 5;
    const T = 0.3;
    const v0 = (d * K) / (1 - Math.exp(-K * T));
    this.flameAcc += 340 * dt * power * TIER[this.q].rate;
    let n = Math.floor(this.flameAcc);
    this.flameAcc -= n;
    while (n-- > 0) {
      const ang = rand(-0.12, 0.12) + rand(-0.05, 0.05);
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const vx = ux * ca - uy * sa;
      const vy = ux * sa + uy * ca;
      const sp = v0 * rand(0.82, 1.1);
      const lead = rand(0, sp * dt); // spread the births along the frame, no gaps between frames
      const p = this.add(FLAME, from.x + vx * lead * 0.3, from.y + vy * lead * 0.3, vx * sp, vy * sp, rand(0.45, 0.72), rand(5, 9) * s, rand(48, 84) * s);
      if (!p) return;
      p.drag = K;
      p.g = -300 * s;
      p.c = Math.random() < 0.4 ? 1 : 0;
      if (Math.random() < 0.06) {
        const e = this.add(EMBER, from.x, from.y, vx * sp * rand(0.3, 0.6) + rand(-80, 80), vy * sp * rand(0.3, 0.6) + rand(-80, 80), rand(0.7, 1.3), rand(3, 5) * s, rand(1, 2) * s);
        if (e) {
          e.drag = 2.5;
          e.g = -160 * s;
        }
      }
    }
  }

  /** A patch of small flames burning on a spot for `ms`, with smoke that lingers as it dies down. */
  groundFire(at: Pt, s: number, ms: number) {
    if (this.fires.length >= MAX_FIRES) this.fires.shift();
    this.fires.push({ x: at.x, y: at.y, w: 42 * s, s, t0: this.last || performance.now(), dur: ms, acc: 0, sacc: 0 });
  }

  /** A fireball thrown along an arc. Resolves when it arrives. */
  fireball(from: Pt, to: Pt, s: number): Promise<void> {
    const dist = Math.hypot(to.x - from.x, to.y - from.y);
    const dur = Math.max(260, Math.min(600, dist * 0.8));
    const ctrl = { x: (from.x + to.x) / 2, y: Math.min(from.y, to.y) - Math.max(40, dist * 0.22) };
    return this.proj('fireball', from, ctrl, to, dur, s);
  }

  /** A big coal lump lobbed in a high arc. Resolves when it lands. */
  coal(from: Pt, to: Pt, s: number): Promise<void> {
    const dist = Math.hypot(to.x - from.x, to.y - from.y);
    const dur = Math.max(420, Math.min(820, dist * 1.05));
    const ctrl = { x: (from.x + to.x) / 2, y: Math.min(from.y, to.y) - Math.max(110, dist * 0.42) };
    return this.proj('coal', from, ctrl, to, dur, s);
  }

  /** Where fire lands: a hot flash, sparks and a puff of flame. */
  fireBurst(at: Pt, s: number, big = true) {
    const f = this.add(FLASH, at.x, at.y, 0, 0, big ? 0.32 : 0.18, 40 * s, (big ? 190 : 90) * s);
    if (f) {
      f.c = 1;
      f.a = big ? 0.9 : 0.55;
    }
    const n = this.n(big ? 18 : 5);
    for (let i = 0; i < n; i++) {
      const ang = rand(-Math.PI, 0.2);
      const sp = rand(260, 720) * s;
      const p = this.add(SPARK, at.x, at.y, Math.cos(ang) * sp, Math.sin(ang) * sp, rand(0.3, 0.6), 2.6 * s, 1 * s);
      if (!p) break;
      p.drag = 2.5;
      p.g = 700 * s;
    }
    if (!big) return;
    const m = this.n(22);
    for (let i = 0; i < m; i++) {
      const ang = rand(0, Math.PI * 2);
      const sp = rand(60, 260) * s;
      const p = this.add(FLAME, at.x, at.y, Math.cos(ang) * sp, Math.sin(ang) * sp * 0.6 - 60 * s, rand(0.4, 0.7), rand(20, 30) * s, rand(50, 80) * s);
      if (!p) break;
      p.drag = 3;
      p.g = -420 * s;
      p.c = Math.random() < 0.5 ? 1 : 0;
    }
  }

  /**
   * The coal hits the ground: a flash, two shock rings, rock and coal chunks that fly, bounce and settle, a spray of
   * snow, dust clouds and a bit of soot. `R` is the hit radius in overlay px.
   */
  coalImpact(at: Pt, s: number, R: number) {
    const f = this.add(FLASH, at.x, at.y, 0, 0, 0.22, R * 0.3, R * 1.7);
    if (f) {
      f.c = 0;
      f.a = 0.85;
    }
    for (let i = 0; i < 2; i++) {
      const r = this.add(RING, at.x, at.y + 4, 0, 0, i ? 0.62 : 0.45, R * 0.2, R * (i ? 1.25 : 1.6));
      if (r) {
        r.c = i;
        r.a = i ? 0.55 : 0.9;
      }
    }
    // rocks and frozen earth
    const nd = this.n(26);
    for (let i = 0; i < nd; i++) this.chunk(at, s, R, Math.floor(rand(0, 4)), rand(380, 980), rand(7, 17));
    // coal bits
    const nc = this.n(16);
    for (let i = 0; i < nc; i++) this.chunk(at, s, R, COAL_C0 + Math.floor(rand(0, 3)), rand(450, 1150), rand(5, 12));
    // snow spray
    const ns = this.n(50);
    for (let i = 0; i < ns; i++) {
      const ang = -Math.PI / 2 + rand(-1.25, 1.25);
      const sp = rand(240, 880) * s;
      const p = this.add(SNOW, at.x + rand(-0.3, 0.3) * R, at.y, Math.cos(ang) * sp * 1.25, Math.sin(ang) * sp, rand(1, 1.8), rand(3, 7.5) * s, 0);
      if (!p) break;
      p.s1 = p.s0;
      p.drag = 1.3;
      p.g = 1150 * s;
      p.gy = at.y + rand(-0.1, 0.35) * R;
    }
    // dust clouds (snowy and earthy)
    const nu = this.n(13);
    for (let i = 0; i < nu; i++) {
      const ang = rand(0, Math.PI * 2);
      const r0 = R * rand(0.1, 0.4);
      const sp = rand(110, 320) * s;
      const p = this.add(DUST, at.x + Math.cos(ang) * r0, at.y + Math.sin(ang) * r0 * 0.4, Math.cos(ang) * sp, Math.sin(ang) * sp * 0.35 - 55 * s, rand(0.9, 1.6), R * 0.22, R * rand(0.55, 0.85));
      if (!p) break;
      p.drag = 2.2;
      p.g = -25 * s;
      p.c = i % 3 === 0 ? 1 : 0;
      p.a = 0.55;
    }
    // soot rising
    const nt = this.n(7);
    for (let i = 0; i < nt; i++) {
      const p = this.add(SMOKE, at.x + rand(-0.3, 0.3) * R, at.y - rand(0, 0.2) * R, rand(-40, 40) * s, -rand(60, 140) * s, rand(1.1, 1.8), R * 0.2, R * 0.6);
      if (!p) break;
      p.drag = 1.2;
      p.g = -30 * s;
      p.c = 1;
      p.a = 0.4;
    }
    // a few hot sparks: the coal was glowing
    const nk = this.n(10);
    for (let i = 0; i < nk; i++) {
      const ang = rand(-Math.PI, 0);
      const sp = rand(300, 800) * s;
      const p = this.add(SPARK, at.x, at.y, Math.cos(ang) * sp, Math.sin(ang) * sp, rand(0.25, 0.5), 2.4 * s, 1 * s);
      if (!p) break;
      p.drag = 2;
      p.g = 900 * s;
    }
  }

  /** Embers rising from burning spots. */
  embers(points: Pt[], s: number, total = 30) {
    if (!points.length) return;
    const n = this.n(total);
    for (let i = 0; i < n; i++) {
      const pt = points[i % points.length]!;
      const p = this.add(EMBER, pt.x + rand(-30, 30) * s, pt.y + rand(-20, 20) * s, rand(-50, 50) * s, -rand(60, 200) * s, rand(0.9, 1.8), rand(3, 5.5) * s, rand(1, 2) * s);
      if (!p) break;
      p.drag = 1;
      p.g = -60 * s;
      p.age = -rand(0, 0.6); // staggered start
    }
  }

  // ---- frame ----

  /** Update and draw. Call once per animation frame. */
  step(now: number) {
    const dt = this.last ? Math.min(0.05, Math.max(0, (now - this.last) / 1000)) : 0;
    this.last = now;
    this.time += dt;
    this.q = getQuality();
    const ctx = this.ctx;
    if (!ctx) return;
    if (!this.busy()) {
      if (this.dirty) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, this.cv.width, this.cv.height);
        this.dirty = false;
      }
      return;
    }
    this.dirty = true;
    this.updateFires(now, dt);
    this.updateProjs(now, dt);
    this.update(dt);
    this.draw(ctx, now);
  }

  // ---- internals ----

  private n(count: number) {
    return Math.max(1, Math.round(count * TIER[this.q].rate));
  }

  private add(k: number, x: number, y: number, vx: number, vy: number, life: number, s0: number, s1: number): P | null {
    if (this.ps.length >= TIER[this.q].cap) return null;
    const p: P = { k, x, y, vx, vy, age: 0, life, s0, s1, rot: 0, vr: 0, drag: 0, g: 0, seed: Math.random() * 100, c: 0, a: 1, gy: Infinity, bounces: 0 };
    this.ps.push(p);
    return p;
  }

  private chunk(at: Pt, s: number, R: number, c: number, speed: number, size: number) {
    const ang = -Math.PI / 2 + rand(-1.35, 1.35);
    const sp = speed * s;
    const p = this.add(DEBRIS, at.x + rand(-0.15, 0.15) * R, at.y + rand(-0.05, 0.05) * R, Math.cos(ang) * sp * 1.2, Math.sin(ang) * sp, rand(1.5, 2.3), size * s, 0);
    if (!p) return;
    p.s1 = p.s0;
    p.c = c;
    p.g = 1900 * s;
    p.drag = 0.4;
    p.rot = rand(0, 6.3);
    p.vr = rand(-14, 14);
    p.gy = at.y + rand(-0.12, 0.32) * R;
  }

  private proj(kind: Proj['kind'], from: Pt, ctrl: Pt, to: Pt, dur: number, s: number): Promise<void> {
    return new Promise((done) => {
      this.projs.push({ kind, from, ctrl, to, t0: this.last || performance.now(), dur, s, acc: 0, x: from.x, y: from.y, rot: 0, done });
    });
  }

  private updateProjs(now: number, dt: number) {
    for (let i = this.projs.length - 1; i >= 0; i--) {
      const j = this.projs[i]!;
      const t = Math.min(1, (now - j.t0) / j.dur);
      const p = qb(j.from, j.ctrl, j.to, t);
      const vx = dt ? (p.x - j.x) / dt : 0;
      const vy = dt ? (p.y - j.y) / dt : 0;
      j.x = p.x;
      j.y = p.y;
      j.rot += dt * (j.kind === 'coal' ? 9 : 4);
      const s = j.s;
      if (j.kind === 'fireball') {
        j.acc += 240 * dt * TIER[this.q].rate;
        while (j.acc >= 1) {
          j.acc--;
          const q = this.add(FLAME, p.x + rand(-6, 6) * s, p.y + rand(-6, 6) * s, -vx * 0.08 + rand(-40, 40) * s, -vy * 0.08 + rand(-40, 40) * s, rand(0.3, 0.5), rand(16, 24) * s, rand(34, 52) * s);
          if (!q) break;
          q.drag = 3;
          q.g = -320 * s;
          q.c = Math.random() < 0.35 ? 1 : 0;
        }
      } else {
        j.acc += 34 * dt * TIER[this.q].rate;
        while (j.acc >= 1) {
          j.acc--;
          const q = this.add(DUST, p.x, p.y, rand(-20, 20) * s, rand(-20, 10) * s, rand(0.35, 0.55), 10 * s, 26 * s);
          if (!q) break;
          q.c = 0;
          q.a = 0.5;
          q.drag = 2;
        }
      }
      if (t >= 1) {
        this.projs.splice(i, 1);
        j.done();
      }
    }
  }

  private updateFires(now: number, dt: number) {
    const rate = TIER[this.q].rate;
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i]!;
      const t = (now - f.t0) / f.dur;
      if (t >= 1) {
        this.fires.splice(i, 1);
        continue;
      }
      const env = t < 0.08 ? t / 0.08 : t < 0.55 ? 1 : (1 - t) / 0.45;
      const s = f.s;
      f.acc += 110 * env * rate * dt * Math.max(0.6, s);
      while (f.acc >= 1) {
        f.acc--;
        const ox = rand(-1, 1) * f.w * (0.4 + 0.6 * env);
        const p = this.add(FLAME, f.x + ox, f.y + rand(-0.2, 0.2) * f.w, rand(-25, 25) * s - ox * 0.6, -rand(80, 200) * s, rand(0.5, 0.9), rand(28, 44) * s * (0.6 + 0.4 * env), rand(6, 12) * s);
        if (!p) break;
        p.drag = 1.6;
        p.g = -420 * s;
        p.c = 2; // tongue: shrinks, no smoke of its own
      }
      // smoke grows as the fire dies down
      f.sacc += (t < 0.4 ? 5 : 12) * rate * dt;
      while (f.sacc >= 1) {
        f.sacc--;
        const p = this.add(SMOKE, f.x + rand(-0.6, 0.6) * f.w, f.y - rand(10, 40) * s, rand(-25, 25) * s, -rand(50, 100) * s, rand(1.6, 2.6), 18 * s, rand(70, 110) * s);
        if (!p) break;
        p.drag = 0.8;
        p.g = -25 * s;
        p.a = 0.3;
      }
      if (Math.random() < 7 * dt * rate) {
        const p = this.add(EMBER, f.x + rand(-1, 1) * f.w, f.y, rand(-30, 30) * s, -rand(90, 200) * s, rand(0.8, 1.5), rand(3, 5) * s, 1.2 * s);
        if (p) {
          p.drag = 1;
          p.g = -60 * s;
        }
      }
    }
  }

  private update(dt: number) {
    const ps = this.ps;
    const tt = this.time;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i]!;
      p.age += dt;
      if (p.age >= p.life) {
        ps[i] = ps[ps.length - 1]!;
        ps.pop();
        continue;
      }
      if (p.age < 0) continue;
      if (p.k === RING || p.k === FLASH) continue;
      if (p.k === FLAME || p.k === SMOKE) {
        // turbulence: stronger as the flame ages, a slow swirl for smoke
        const a = p.age / p.life;
        const T = (p.k === FLAME ? 1500 * a : 120) * dt;
        p.vx += Math.sin(p.y * 0.021 + tt * 7.3 + p.seed) * T;
        p.vy += Math.cos(p.x * 0.017 + tt * 6.1 + p.seed * 1.7) * T * 0.7;
      }
      if (p.drag) {
        const d = Math.exp(-p.drag * dt);
        p.vx *= d;
        p.vy *= d;
      }
      p.vy += p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      if (p.y > p.gy && p.vy > 0) {
        p.y = p.gy;
        if (p.bounces < 2) {
          p.vy = -p.vy * 0.32;
          p.vx *= 0.55;
          p.vr *= 0.5;
          p.bounces++;
        } else {
          p.vy = 0;
          p.vx *= 0.82;
          p.vr *= 0.8;
        }
      }
    }
  }

  private draw(ctx: CanvasRenderingContext2D, now: number) {
    const S = sprites();
    const dpr = this.dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.cv.width, this.cv.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const ps = this.ps;

    // ---- pass 1: normal blending (smoke, dust, rings, debris, snow, flames turning to smoke) ----
    ctx.globalCompositeOperation = 'source-over';
    for (const p of ps) {
      if (p.age < 0) continue;
      const a = p.age / p.life;
      switch (p.k) {
        case FLAME: {
          if (p.c !== 1 || a < 0.5) break;
          const al = 0.32 * Math.min(1, (a - 0.5) / 0.15) * ((1 - a) / 0.5);
          const sz = (p.s0 + (p.s1 - p.s0) * a) * 1.25;
          ctx.globalAlpha = al;
          ctx.drawImage(S.smoke, p.x - sz / 2, p.y - sz / 2, sz, sz);
          break;
        }
        case SMOKE:
        case DUST: {
          const al = p.a * Math.min(1, a / 0.12) * (1 - a);
          const sz = p.s0 + (p.s1 - p.s0) * Math.sqrt(a);
          ctx.globalAlpha = al;
          const spr = p.k === SMOKE ? (p.c === 1 ? S.soot : S.smoke) : p.c === 1 ? S.earthDust : S.snowDust;
          ctx.drawImage(spr, p.x - sz / 2, p.y - sz / 2, sz, sz);
          break;
        }
        case RING: {
          const e = 1 - (1 - a) * (1 - a);
          const rx = p.s0 + (p.s1 - p.s0) * e;
          ctx.globalAlpha = p.a * (1 - a);
          ctx.strokeStyle = p.c === 0 ? '#FFFFFF' : '#5A4636';
          ctx.lineWidth = Math.max(1, (1 - a) * rx * 0.09);
          ctx.beginPath();
          ctx.ellipse(p.x, p.y, rx, rx * 0.36, 0, 0, Math.PI * 2);
          ctx.stroke();
          break;
        }
        case DEBRIS: {
          ctx.globalAlpha = a > 0.75 ? (1 - a) / 0.25 : 1;
          const sh = SHAPES[Math.floor(p.seed) % SHAPES.length]!;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.scale(p.s0, p.s0 * 0.8);
          ctx.fillStyle = DEBRIS_COLORS[p.c]!;
          ctx.beginPath();
          ctx.moveTo(sh[0]!, sh[1]!);
          for (let i = 2; i < sh.length; i += 2) ctx.lineTo(sh[i]!, sh[i + 1]!);
          ctx.closePath();
          ctx.fill();
          if (p.c >= COAL_C0) {
            ctx.fillStyle = 'rgba(255,255,255,0.7)';
            ctx.fillRect(-0.35, -0.55, 0.32, 0.22);
          }
          ctx.restore();
          break;
        }
        case SNOW: {
          ctx.globalAlpha = a > 0.7 ? (1 - a) / 0.3 : 1;
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.s0 / 2, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
      }
    }
    // the coal lump in flight
    for (const j of this.projs) {
      if (j.kind !== 'coal') continue;
      const t = Math.min(1, (now - j.t0) / j.dur);
      const sz = 22 * j.s * (0.85 + 0.35 * t);
      ctx.globalAlpha = 1;
      ctx.save();
      ctx.translate(j.x, j.y);
      ctx.rotate(j.rot);
      ctx.scale(sz, sz * 0.85);
      const sh = SHAPES[2]!;
      ctx.fillStyle = '#1F1F27';
      ctx.beginPath();
      ctx.moveTo(sh[0]!, sh[1]!);
      for (let i = 2; i < sh.length; i += 2) ctx.lineTo(sh[i]!, sh[i + 1]!);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#3B3B49';
      ctx.beginPath();
      ctx.moveTo(-0.5, -0.9);
      ctx.lineTo(0.3, -0.8);
      ctx.lineTo(0.1, -0.1);
      ctx.lineTo(-0.6, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.fillRect(-0.35, -0.7, 0.3, 0.18);
      ctx.restore();
    }

    // ---- pass 2: additive (flames, glows, embers, sparks) ----
    ctx.globalCompositeOperation = 'lighter';
    // a warm glow under each burning spot
    for (const f of this.fires) {
      const t = (now - f.t0) / f.dur;
      const env = t < 0.08 ? t / 0.08 : t < 0.55 ? 1 : Math.max(0, (1 - t) / 0.45);
      const fl = 0.8 + 0.2 * Math.sin(now * 0.031 + f.x);
      const sz = f.w * 3;
      ctx.globalAlpha = 0.26 * env * fl;
      ctx.drawImage(S.orange, f.x - sz / 2, f.y - sz * 0.55, sz, sz);
    }
    for (const p of ps) {
      if (p.age < 0) continue;
      const a = p.age / p.life;
      switch (p.k) {
        case FLAME: {
          const end = p.c === 2 ? 1 : 0.72;
          if (a >= end) break;
          const u = a / end;
          const flick = 0.72 + 0.28 * Math.sin(p.age * 38 + p.seed * 3);
          const al = Math.min(1, a / 0.06 + 0.35) * Math.pow(1 - u, 0.6) * flick;
          const e = 1 - (1 - u) * (1 - u);
          const sz = p.s0 + (p.s1 - p.s0) * e;
          // heat wobble: older flames sway sideways
          const wob = Math.sin(p.age * 13 + p.seed * 6) * sz * 0.16 * u;
          const ci = Math.min(FIRE_N - 1, Math.floor(u * (FIRE_N - 1) * (p.c === 2 ? 0.85 : 1)));
          ctx.globalAlpha = al * 0.85;
          ctx.drawImage(S.fire[ci]!, p.x + wob - sz / 2, p.y - sz / 2, sz, sz);
          break;
        }
        case EMBER: {
          const flick = 0.55 + 0.45 * Math.sin(p.age * 25 + p.seed * 5);
          const al = Math.min(1, a / 0.15) * (1 - a) * flick;
          const sz = (p.s0 + (p.s1 - p.s0) * a) * 2.4;
          ctx.globalAlpha = al;
          ctx.drawImage(S.fire[p.seed > 50 ? 1 : 4]!, p.x - sz / 2, p.y - sz / 2, sz, sz);
          break;
        }
        case FLASH: {
          const sz = p.s0 + (p.s1 - p.s0) * (1 - (1 - a) * (1 - a));
          ctx.globalAlpha = p.a * (1 - a) * (1 - a);
          ctx.drawImage(p.c === 1 ? S.orange : S.warm, p.x - sz / 2, p.y - sz / 2, sz, sz);
          if (p.c === 1) ctx.drawImage(S.warm, p.x - sz / 4, p.y - sz / 4, sz / 2, sz / 2);
          break;
        }
        case SPARK: {
          ctx.globalAlpha = 1 - a;
          ctx.strokeStyle = a < 0.4 ? '#FFF2A8' : '#FF9A2A';
          ctx.lineWidth = p.s0;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035);
          ctx.stroke();
          break;
        }
      }
    }
    // the fireball core
    for (const j of this.projs) {
      if (j.kind !== 'fireball') continue;
      const fl = 0.85 + 0.15 * Math.sin(now * 0.05);
      const sz = 70 * j.s * fl;
      ctx.globalAlpha = 0.7;
      ctx.drawImage(S.orange, j.x - sz, j.y - sz, sz * 2, sz * 2);
      ctx.globalAlpha = 1;
      ctx.drawImage(S.fire[2]!, j.x - sz / 2, j.y - sz / 2, sz, sz);
      ctx.drawImage(S.fire[0]!, j.x - sz / 4, j.y - sz / 4, sz / 2, sz / 2);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
}
