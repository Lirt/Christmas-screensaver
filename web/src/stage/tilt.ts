// Item tilt (tiltX / tiltY, docs/spec/architecture.md "Item tilt"): the one place that defines how an item's box maps
// to the stage, for the DOM renderer (CSS transform), the GL renderer (a projective 3x3 matrix, gl/effects.ts) and the
// editor (projected corners). Both renderers must agree exactly, so both are built from the same numbers here.
//
// CSS, transform-origin 50% 50% of the w x h box at the stage's top-left:
//   translate(x - w/2, y - h/2) rotate(rot) [perspective(P) rotateX(tiltX) rotateY(tiltY)] [scaleX(-1)]
// i.e. the picture is mirrored first (flip only mirrors the picture), then turned around its vertical centre line
// (tiltY), tipped around its horizontal centre line (tiltX), seen through a perspective of P px, and only then turned
// in the picture plane (rot) and moved. Flat items (tilt absent or 0) get exactly the transform they always had.
import type { ItemBase } from '@shared';

type Box = Pick<ItemBase, 'x' | 'y' | 'w' | 'h' | 'rot' | 'flip' | 'tiltX' | 'tiltY'>;

export const hasTilt = (it: Pick<ItemBase, 'tiltX' | 'tiltY'>): boolean => !!(it.tiltX || it.tiltY);

/**
 * Perspective distance (px) of a tilted item: twice its larger side, so the look does not depend on the item's size
 * (a small bauble and a big sign leaning back by the same angle look alike) and the near edge never reaches the eye
 * (at 70 deg on both axes the nearest corner is < 0.5 P away).
 */
export function tiltPerspective(w: number, h: number): number {
  return Math.max(8, 2 * Math.max(w, h));
}

const f2 = (n: number) => Math.round(n * 100) / 100;

/** The tilt part of the CSS transform (` perspective(..) rotateX(..) rotateY(..)`), '' for flat items. */
export function tiltCss(it: Pick<ItemBase, 'w' | 'h' | 'tiltX' | 'tiltY'>): string {
  if (!hasTilt(it)) return '';
  return ` perspective(${f2(tiltPerspective(it.w, it.h))}px) rotateX(${it.tiltX || 0}deg) rotateY(${it.tiltY || 0}deg)`;
}

/** Full CSS transform of an item element (ItemView, GL hit boxes). `flip: false` leaves the mirroring out (badges). */
export function itemTransform(it: Box, flip = true): string {
  return `translate(${it.x - it.w / 2}px, ${it.y - it.h / 2}px) rotate(${it.rot || 0}deg)${tiltCss(it)}${flip && it.flip ? ' scaleX(-1)' : ''}`;
}

/**
 * The tilt as a projective 2D matrix around the box centre (centred coordinates u, v; y down):
 *   X = (a u + c v + e) / W,  Y = (b u + d v + f) / W,  W = g u + h v + i
 * returned as [a, b, c, d, e, f, g, h, i] (the CSS matrix() order plus the bottom row). Identity when flat.
 * Derivation: rotateY(ty) then rotateX(tx) of (u, v, 0) gives z = v sin tx - u sin ty cos tx, and perspective(P)
 * divides by W = 1 - z / P.
 */
export function tiltMatrix(w: number, h: number, tiltX = 0, tiltY = 0): [number, number, number, number, number, number, number, number, number] {
  const ax = (tiltX * Math.PI) / 180;
  const ay = (tiltY * Math.PI) / 180;
  const cx = Math.cos(ax), sx = Math.sin(ax);
  const cy = Math.cos(ay), sy = Math.sin(ay);
  const P = tiltPerspective(w, h);
  return [cy, sx * sy, 0, cx, 0, 0, (sy * cx) / P, -sx / P, 1];
}

/**
 * The item's four corners on the stage (top-left, top-right, bottom-right, bottom-left of its own box, before flip),
 * tilt and rotation included: what is actually drawn. Flip does not move the corners (the box is symmetric).
 */
export function itemQuad(it: Box): [number, number][] {
  const hw = it.w / 2;
  const hh = it.h / 2;
  const m = tiltMatrix(it.w, it.h, it.tiltX || 0, it.tiltY || 0);
  const r = ((it.rot || 0) * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return ([[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]] as const).map(([u, v]) => {
    const W = m[6] * u + m[7] * v + m[8];
    const X = (m[0] * u + m[2] * v) / W;
    const Y = (m[1] * u + m[3] * v) / W;
    return [it.x + X * c - Y * s, it.y + X * s + Y * c] as [number, number];
  });
}

/** Axis-aligned bounds of what is drawn (projected corners). */
export function itemBounds(it: Box): { x0: number; y0: number; x1: number; y1: number } {
  const q = itemQuad(it);
  const xs = q.map((p) => p[0]);
  const ys = q.map((p) => p[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}
