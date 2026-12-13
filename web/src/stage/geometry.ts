// Pure helpers for the stage: fit transform, client <-> stage coordinates, polyline sampling.
import { STAGE_H, STAGE_W, type Point } from '@shared';

/** Maps stage px to container px: containerX = stageX * scale + tx. */
export interface ViewTransform {
  scale: number;
  tx: number;
  ty: number;
}

export type StageFit = 'contain' | 'cover';

/** Transform that fits the 1920x1080 stage into a w x h container, centred. */
export function computeFit(containerW: number, containerH: number, fit: StageFit = 'contain'): ViewTransform {
  if (containerW <= 0 || containerH <= 0) return { scale: 0, tx: 0, ty: 0 };
  const sx = containerW / STAGE_W;
  const sy = containerH / STAGE_H;
  const scale = fit === 'cover' ? Math.max(sx, sy) : Math.min(sx, sy);
  return { scale, tx: (containerW - STAGE_W * scale) / 2, ty: (containerH - STAGE_H * scale) / 2 };
}

/** Client (viewport) point -> stage point, given the container's bounding rect and the view transform. */
export function clientToStage(
  clientX: number,
  clientY: number,
  containerRect: { left: number; top: number },
  t: ViewTransform,
): { x: number; y: number } {
  const s = t.scale || 1;
  return { x: (clientX - containerRect.left - t.tx) / s, y: (clientY - containerRect.top - t.ty) / s };
}

/** Stage point -> client (viewport) point. */
export function stageToClient(
  x: number,
  y: number,
  containerRect: { left: number; top: number },
  t: ViewTransform,
): { x: number; y: number } {
  return { x: containerRect.left + t.tx + x * t.scale, y: containerRect.top + t.ty + y * t.scale };
}

/**
 * Client point -> stage point using the rendered 1920x1080 stage element itself (its bounding rect already includes
 * every transform: fit, editor zoom/pan). Not valid while the 3D layer view is on.
 */
export function clientToStageEl(clientX: number, clientY: number, stageEl: Element): { x: number; y: number } {
  const r = stageEl.getBoundingClientRect();
  const s = r.width / STAGE_W || 1;
  return { x: (clientX - r.left) / s, y: (clientY - r.top) / s };
}

/** Smooth SVG path through the points (quadratic curves through midpoints). */
export function smoothPath(points: Point[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    const [x, y] = points[0];
    return `M${r(x)} ${r(y)}l0.01 0`;
  }
  if (points.length === 2) return `M${r(points[0][0])} ${r(points[0][1])}L${r(points[1][0])} ${r(points[1][1])}`;
  let d = `M${r(points[0][0])} ${r(points[0][1])}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i];
    const [nx, ny] = points[i + 1];
    d += `Q${r(x)} ${r(y)} ${r((x + nx) / 2)} ${r((y + ny) / 2)}`;
  }
  const last = points[points.length - 1];
  d += `L${r(last[0])} ${r(last[1])}`;
  return d;
}

export interface Sample {
  x: number;
  y: number;
  /** Direction of travel, radians. */
  angle: number;
  /** Index of the sample. */
  i: number;
}

/** Points every `step` px along the polyline (starting at offset step/2). */
export function samplePolyline(points: Point[], step: number, start = step / 2): Sample[] {
  const out: Sample[] = [];
  if (points.length === 0 || step <= 0) return out;
  if (points.length === 1) return [{ x: points[0][0], y: points[0][1], angle: 0, i: 0 }];
  let next = start;
  let walked = 0;
  for (let k = 1; k < points.length && out.length < 2000; k++) {
    const [ax, ay] = points[k - 1];
    const [bx, by] = points[k];
    const len = Math.hypot(bx - ax, by - ay);
    if (len === 0) continue;
    const angle = Math.atan2(by - ay, bx - ax);
    while (next <= walked + len && out.length < 2000) {
      const f = (next - walked) / len;
      out.push({ x: ax + (bx - ax) * f, y: ay + (by - ay) * f, angle, i: out.length });
      next += step;
    }
    walked += len;
  }
  return out;
}

/** Deterministic 0..1 pseudo-random from an integer seed. */
export function hash01(seed: number): number {
  let h = (seed | 0) ^ 0x9e3779b9;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Small stable hash of a string (for animation phase offsets). */
export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

const r = (n: number) => Math.round(n * 10) / 10;
