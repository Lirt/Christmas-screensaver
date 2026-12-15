// Content types (base scenes, stickers, anchors) and anchor placement (docs/spec/architecture.md).
import { STAGE_H, STAGE_W, clamp } from './limits';
import type { Layer } from './types';

/**
 * A named place on a base scene.
 * - surface: (x, y) is the point where an item's BOTTOM CENTRE sits (ground, roof, windowsill).
 *   `w` is the usable width along the surface, `h` is a suggested max item height.
 * - area: (x, y) is the CENTRE of a box `w` x `h` (sky, wall). Repeated items are spread inside it.
 */
export interface Anchor {
  name: string;
  kind: 'surface' | 'area';
  x: number;
  y: number;
  w: number;
  h: number;
  /** Layer an item placed here should default to. */
  layer: Layer;
  /** Hint for agents, e.g. "left roof, pitched, slopes down to the left". */
  note?: string;
}

/** content/bases/<id>/base.json */
export interface BaseScene {
  id: string;
  name: string;
  /** For agents (shown in get_my_scene and the copy-AI-prompt). */
  description: string;
  /** Hex colours, style A palette. */
  palette: string[];
  anchors: Anchor[];
}

export const STICKER_CATEGORIES = ['Characters', 'People', 'Animals', 'Decor', 'Food', 'Scenery', 'Geeky', 'Weather'] as const;
export type StickerCategory = (typeof STICKER_CATEGORIES)[number];
/** The editor adds a fifth tab, "My creations", client-side (svg/code/tixy items of the scene). */

/** One entry of content/stickers/stickers.json (the file is a plain `Sticker[]`). */
export interface Sticker {
  id: string;
  name: string;
  tags: string[];
  /** Slovak search words (with diacritics; search ignores them). Not displayed. */
  sk?: string[];
  category: StickerCategory;
  /** Width in stage px when first placed; height follows the SVG's aspect ratio. */
  defaultWidth: number;
}

// ---------- URLs of static content (served from /content) ----------

export const BASES_INDEX_URL = '/content/bases/index.json'; // [{id, name}] in display order
export const STICKERS_URL = '/content/stickers/stickers.json'; // Sticker[]
export const baseJsonUrl = (baseId: string) => `/content/bases/${baseId}/base.json`;
export const baseLayerUrl = (baseId: string, layer: Layer) => `/content/bases/${baseId}/${layer}.svg`;
export const stickerUrl = (stickerId: string) => `/content/stickers/${stickerId}.svg`;
/** Sanitised user SVG, immutable per rev. */
export const svgUrl = (itemId: string, svgRev: number) => `/svg/${itemId}/${svgRev}.svg`;

// ---------- Placement ----------

/** Where an item should go: anchor name, anchor + offset, or absolute stage coordinates (centre). */
export type At = string | { anchor: string; dx?: number; dy?: number } | { x: number; y: number };

export interface Size { w: number; h: number }
export interface Pos { x: number; y: number }

export function findAnchor(base: Pick<BaseScene, 'anchors'>, name: string): Anchor | undefined {
  const n = name.trim().toLowerCase();
  return base.anchors.find((a) => a.name.toLowerCase() === n);
}

/** Layer an item placed `at` should default to (anchor's layer, else 'middle'). */
export function defaultLayerFor(at: At, base: Pick<BaseScene, 'anchors'>): Layer {
  const name = typeof at === 'string' ? at : 'anchor' in at ? at.anchor : null;
  if (name === null) return 'middle';
  return findAnchor(base, name)?.layer ?? 'middle';
}

const GOLDEN_ANGLE = 2.399963229728653;

/**
 * Resolve `at` to the CENTRE (x, y) of an item of size `size` on the 1920x1080 stage.
 *
 * Rules (docs/spec/architecture.md):
 * - surface anchor: the item's bottom centre sits on the anchor point (centre = point - h/2).
 * - area anchor: the item is centred in the area box.
 * - `{anchor, dx, dy}`: the same, then shifted by dx, dy (stage px).
 * - `{x, y}`: absolute centre.
 * - `existingCountAtAnchor` (how many items already sit at this anchor, optional) spreads repeated items
 *   deterministically: in an area along a sunflower spiral inside the box; on a surface alternately left and
 *   right of the point along the usable width `w`. Count 0 (or omitted) gives the exact anchor point.
 * The result is clamped so the item stays fully inside the stage (if it fits).
 *
 * Throws Error with a helpful message for an unknown anchor name.
 */
export function resolveAt(
  at: At,
  base: Pick<BaseScene, 'anchors'>,
  size: Size,
  existingCountAtAnchor = 0,
): Pos {
  let x: number;
  let y: number;

  if (typeof at === 'object' && 'x' in at && 'y' in at) {
    x = at.x;
    y = at.y;
  } else {
    const name = typeof at === 'string' ? at : at.anchor;
    const dx = typeof at === 'string' ? 0 : (at.dx ?? 0);
    const dy = typeof at === 'string' ? 0 : (at.dy ?? 0);
    const a = findAnchor(base, name);
    if (!a) {
      throw new Error(
        `Unknown anchor "${name}". Known anchors: ${base.anchors.map((b) => b.name).join(', ') || '(none)'}`,
      );
    }
    const k = Math.max(0, Math.floor(existingCountAtAnchor));
    if (a.kind === 'surface') {
      // Alternate right/left of the point: 0, +1, -1, +2, -2 ... steps, within the usable width.
      let off = 0;
      if (k > 0 && a.w > 0) {
        const step = Math.min(size.w, a.w / 4);
        const n = Math.ceil(k / 2) * (k % 2 === 1 ? 1 : -1);
        off = clamp(n * step, -a.w / 2, a.w / 2);
      }
      x = a.x + off + dx;
      y = a.y - size.h / 2 + dy;
    } else {
      let ox = 0;
      let oy = 0;
      if (k > 0) {
        const r = Math.min(1, Math.sqrt(k / 8)) * 0.9; // fraction of the half extents
        const ang = k * GOLDEN_ANGLE;
        ox = Math.cos(ang) * r * (a.w / 2);
        oy = Math.sin(ang) * r * (a.h / 2);
      }
      x = a.x + ox + dx;
      y = a.y + oy + dy;
    }
  }

  return { x: clampCentre(x, size.w, STAGE_W), y: clampCentre(y, size.h, STAGE_H) };
}

function clampCentre(c: number, extent: number, stage: number): number {
  if (!Number.isFinite(c)) return stage / 2;
  if (extent >= stage) return stage / 2;
  return clamp(c, extent / 2, stage - extent / 2);
}
