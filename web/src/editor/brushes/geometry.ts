// Pure helpers for the brushes: path simplification (Ramer-Douglas-Peucker), bounding box, box-relative points.
import { STAGE_H, STAGE_W, clamp, type Point } from '@shared';

export function clampToStage(x: number, y: number): Point {
  return [clamp(x, 0, STAGE_W), clamp(y, 0, STAGE_H)];
}

/** Length of the polyline. */
export function pathLength(pts: readonly Point[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return len;
}

function distToSegment(p: Point, a: Point, b: Point): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  if (l2 === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2, 0, 1);
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** Ramer-Douglas-Peucker. Iterative (no recursion limit on long strokes). Keeps the first and last point. */
export function rdp(pts: readonly Point[], epsilon: number): Point[] {
  const n = pts.length;
  if (n <= 2) return pts.map((p) => [p[0], p[1]]);
  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let maxD = 0;
    let idx = -1;
    for (let i = a + 1; i < b; i++) {
      const d = distToSegment(pts[i], pts[a], pts[b]);
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (idx >= 0 && maxD > epsilon) {
      keep[idx] = 1;
      stack.push([a, idx], [idx, b]);
    }
  }
  const out: Point[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push([pts[i][0], pts[i][1]]);
  return out;
}

/** RDP, then a coarser epsilon until the stroke has at most `max` points. */
export function simplifyStroke(pts: readonly Point[], epsilon: number, max: number): Point[] {
  let eps = epsilon;
  let out = rdp(pts, eps);
  while (out.length > max) {
    eps *= 1.6;
    out = rdp(pts, eps);
  }
  return out;
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function boundsOf(strokes: readonly (readonly Point[])[]): Bounds {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of strokes)
    for (const [x, y] of s) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  if (minX === Infinity) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  return { minX, minY, maxX, maxY };
}

export interface Pad {
  l: number;
  t: number;
  r: number;
  b: number;
}

export interface DrawnLayout {
  /** Item centre and size, stage px. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** The strokes relative to the box's top-left corner. */
  strokes: Point[][];
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Box around stage-coordinate strokes: their bounds plus padding (room for the stroke width, bulbs, ...), grown
 * symmetrically to at least minW x minH. Points come back relative to the box's top-left, so the item has
 * `box: [w, h] = [item.w, item.h]`.
 */
export function layoutStrokes(
  strokes: readonly (readonly Point[])[],
  pad: Pad,
  minW = 0,
  minH = 0,
): DrawnLayout {
  const b = boundsOf(strokes);
  let left = b.minX - pad.l;
  let top = b.minY - pad.t;
  let w = b.maxX - b.minX + pad.l + pad.r;
  let h = b.maxY - b.minY + pad.t + pad.b;
  if (w < minW) {
    left -= (minW - w) / 2;
    w = minW;
  }
  if (h < minH) {
    top -= (minH - h) / 2;
    h = minH;
  }
  left = r1(left);
  top = r1(top);
  w = r1(w);
  h = r1(h);
  return {
    x: r1(left + w / 2),
    y: r1(top + h / 2),
    w,
    h,
    strokes: strokes.map((s) => s.map(([x, y]) => [r1(x - left), r1(y - top)] as Point)),
  };
}
