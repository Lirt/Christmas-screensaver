// Item effects for the GL renderer: the same motion as the CSS keyframes in stage.css (.fx-*), as 2D affine matrices.
// Nested wrapper order (ItemView EFFECT_ORDER, outermost first): glow, sway, bob, spin, pulse, blink. Every wrapper
// has the item's w x h box; its transform-origin is 50% 50% except sway (50% 100%). Phase: the same negative
// animation-delay per item as ItemView (hashString). ease-in-out alternate like CSS.
import type { Effect } from '@shared';
import { hashString } from '../geometry';
import { tiltMatrix } from '../tilt';

/** Affine 2D matrix [a, b, c, d, e, f]: x' = a x + c y + e, y' = b x + d y + f (CSS matrix() order). */
export type Affine = [number, number, number, number, number, number];
/**
 * Projective 2D matrix (tilted items, tilt.ts): the affine six plus the bottom row [g, h, i]:
 * x' = (a x + c y + e) / w, y' = (b x + d y + f) / w, w = g x + h y + i.
 */
export type Proj = [number, number, number, number, number, number, number, number, number];
/** A transform of the renderer: affine (6 numbers, the usual case) or projective (9). */
export type Mat = Affine | Proj;

export const IDENTITY: Mat = [1, 0, 0, 1, 0, 0];

export function mul(m: Mat, n: Mat): Mat {
  if (m.length === 6 && n.length === 6) {
    return [
      m[0] * n[0] + m[2] * n[1],
      m[1] * n[0] + m[3] * n[1],
      m[0] * n[2] + m[2] * n[3],
      m[1] * n[2] + m[3] * n[3],
      m[0] * n[4] + m[2] * n[5] + m[4],
      m[1] * n[4] + m[3] * n[5] + m[5],
    ];
  }
  // rows of the full 3x3: [a c e], [b d f], [g h i]
  const [ma, mb, mc, md, me, mf, mg, mh, mi] = m.length === 9 ? m : [...m, 0, 0, 1];
  const [na, nb, nc, nd, ne, nf, ng, nh, ni] = n.length === 9 ? n : [...n, 0, 0, 1];
  return [
    ma * na + mc * nb + me * ng,
    mb * na + md * nb + mf * ng,
    ma * nc + mc * nd + me * nh,
    mb * nc + md * nd + mf * nh,
    ma * ne + mc * nf + me * ni,
    mb * ne + md * nf + mf * ni,
    mg * na + mh * nb + mi * ng,
    mg * nc + mh * nd + mi * nh,
    mg * ne + mh * nf + mi * ni,
  ];
}

/** A point through `m` (projective divide included). */
export function apply(m: Mat, x: number, y: number): [number, number] {
  const w = m.length === 9 ? m[6] * x + m[7] * y + m[8] : 1;
  return [(m[0] * x + m[2] * y + m[4]) / w, (m[1] * x + m[3] * y + m[5]) / w];
}

/**
 * How many target px one unit of the rect [rx, ry, rw, rh] covers along x and y under `m` (texture resolution). For a
 * projective `m` the largest edge of the projected rect counts (the near edge of a tilted item is magnified).
 */
export function matScale(m: Mat, rx: number, ry: number, rw: number, rh: number): [number, number] {
  if (m.length === 6) return [Math.hypot(m[0], m[1]), Math.hypot(m[2], m[3])];
  const a = apply(m, rx, ry), b = apply(m, rx + rw, ry), c = apply(m, rx + rw, ry + rh), d = apply(m, rx, ry + rh);
  const len = (p: [number, number], q: [number, number]) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  return [Math.max(len(a, b), len(d, c)) / (rw || 1), Math.max(len(a, d), len(b, c)) / (rh || 1)];
}

export const translate = (x: number, y: number): Mat => [1, 0, 0, 1, x, y];
export const scale = (sx: number, sy = sx): Mat => [sx, 0, 0, sy, 0, 0];
export function rotate(deg: number): Mat {
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return [c, s, -s, c, 0, 0];
}
/** `m` applied around the origin (ox, oy) (CSS transform-origin). */
export const around = (m: Mat, ox: number, oy: number): Mat => mul(mul(translate(ox, oy), m), translate(-ox, -oy));

/**
 * The item wrapper's transform (ItemView, tilt.ts itemTransform): translate(x - w/2, y - h/2) rotate(rot)
 * [perspective(P) rotateX(tiltX) rotateY(tiltY)] [scaleX(-1)], origin 50% 50%. Projective when tilted.
 */
export function itemMatrix(x: number, y: number, w: number, h: number, rot: number, flip: boolean, tiltX = 0, tiltY = 0): Mat {
  let m = rotate(rot || 0);
  if (tiltX || tiltY) m = mul(m, tiltMatrix(w, h, tiltX, tiltY));
  if (flip) m = mul(m, scale(-1, 1));
  return mul(translate(x - w / 2, y - h / 2), around(m, w / 2, h / 2));
}

// ---- timing ----

/** cubic-bezier(x1, y1, x2, y2) easing (Newton + bisection, like the browsers). */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sx = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sy = (t: number) => ((ay * t + by) * t + cy) * t;
  const dx = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 6; i++) {
      const e = sx(t) - x;
      if (Math.abs(e) < 1e-5) return sy(t);
      const d = dx(t);
      if (Math.abs(d) < 1e-6) break;
      t -= e / d;
    }
    let lo = 0, hi = 1;
    t = x;
    for (let i = 0; i < 20; i++) {
      const v = sx(t);
      if (Math.abs(v - x) < 1e-5) break;
      if (v < x) lo = t;
      else hi = t;
      t = (lo + hi) / 2;
    }
    return sy(t);
  };
}

export const easeInOut = cubicBezier(0.42, 0, 0.58, 1);

/** Eased progress 0..1 of an `infinite alternate` ease-in-out animation of `dur` s at local time t s. */
export function alternate(t: number, dur: number): number {
  const n = Math.floor(t / dur);
  let p = t / dur - n;
  if (n % 2 !== 0) p = 1 - p;
  return easeInOut(p);
}

/** One `ease-in-out infinite` animation with 0% = 100% = a and 50% = b (keyframes eased per segment). */
export function pingPong(t: number, dur: number, a: number, b: number): number {
  const p = t / dur - Math.floor(t / dur);
  return p < 0.5 ? a + (b - a) * easeInOut(p * 2) : b + (a - b) * easeInOut(p * 2 - 1);
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/** Stage.css durations, seconds. */
export const DUR = { sway: 3, bob: 2.4, spin: 6, blink: 1.6, pulse: 1.4, glow: 2 } as const;

/** Phase offset of an item in seconds (ItemView: animation-delay = -((hash % 1000) / 1000) * 3 s). */
export function itemPhase(id: string): number {
  return ((hashString(id) % 1000) / 1000) * 3;
}

const ORDER: Effect[] = ['glow', 'sway', 'bob', 'spin', 'pulse', 'blink'];

export interface FxPose {
  /** Item-local transform of the content (all transform effects, nested in order). */
  inner: Mat;
  /** Opacity of the content (blink). */
  opacity: number;
  /** The pulsing glow light (::before of .fx-glow): opacity and scale around the item centre. */
  lightOpacity: number;
  lightScale: number;
}

/**
 * Pose of the effect wrappers at local time `t` (seconds since the animations started, phase included).
 * `t = null`: no animation at all (prefers-reduced-motion): identity, opacity 1, light opacity 1.
 */
export function effectPose(effects: readonly Effect[], w: number, h: number, t: number | null): FxPose {
  let inner = IDENTITY;
  let opacity = 1;
  let lightOpacity = 1;
  let lightScale = 1;
  if (t == null) return { inner, opacity, lightOpacity, lightScale };
  for (const e of ORDER) {
    if (!effects.includes(e)) continue;
    switch (e) {
      case 'glow': {
        const k = alternate(t, DUR.glow);
        lightOpacity = lerp(0.1, 0.9, k);
        lightScale = lerp(0.85, 1, k);
        break;
      }
      case 'sway':
        inner = mul(inner, around(rotate(lerp(-5, 5, alternate(t, DUR.sway))), w / 2, h));
        break;
      case 'bob':
        inner = mul(inner, translate(0, lerp(-14, 14, alternate(t, DUR.bob))));
        break;
      case 'spin': {
        const p = t / DUR.spin - Math.floor(t / DUR.spin);
        inner = mul(inner, around(rotate(360 * p), w / 2, h / 2));
        break;
      }
      case 'pulse': {
        const s = lerp(0.94, 1.08, alternate(t, DUR.pulse));
        inner = mul(inner, around(scale(s), w / 2, h / 2));
        break;
      }
      case 'blink': {
        const p = t / DUR.blink - Math.floor(t / DUR.blink);
        opacity = p < 0.71 ? 1 : 0.25; // 0%,70% 1; 71%,100% .25 with steps(1, end)
        break;
      }
    }
  }
  return { inner, opacity, lightOpacity, lightScale };
}

/** Halo twinkle of the light strings (stage.css stage-twinkle-halo): 1 -> 0.12 -> 1 over 1.6 s, ease-in-out. */
export const TWINKLE_S = 1.6;
export function haloOpacity(t: number): number {
  return pingPong(t, TWINKLE_S, 1, 0.12);
}

/** AddFx bounce (editor.css addfx-bounce, 0.8 s ease-in-out, 3 times): [sx, sy, translateY as a share of h]. */
export function addFxBounce(t: number): [number, number, number] | null {
  const dur = 0.8;
  if (t < 0 || t >= dur * 3) return null;
  const p = t / dur - Math.floor(t / dur);
  // keyframes 0 / 30 / 60 / 100 %
  const kf: [number, number, number, number][] = [
    [0, 1, 1, 0],
    [0.3, 1.1, 0.92, 0.04],
    [0.6, 0.96, 1.08, -0.08],
    [1, 1, 1, 0],
  ];
  for (let i = 0; i < 3; i++) {
    const a = kf[i], b = kf[i + 1];
    if (p <= b[0]) {
      const k = easeInOut((p - a[0]) / (b[0] - a[0]));
      return [lerp(a[1], b[1], k), lerp(a[2], b[2], k), lerp(a[3], b[3], k)];
    }
  }
  return [1, 1, 0];
}
