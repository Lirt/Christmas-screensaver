// Item actions for the editor: every change goes through the sync client (putItem/patchItem/deleteItem) and
// records its inverse on an undo stack (TECH-PLAN §10 "own undo stack of inverse ops"). See editorStore.ts for
// the overview.
import { nanoid } from 'nanoid';
import {
  MAX_ITEMS_PER_SCENE,
  MAX_ITEM_SIZE,
  STAGE_H,
  STAGE_W,
  clamp,
  svgUrl,
  type Effect,
  type Item,
  type ItemPatch,
  type Layer,
  type SvgItem,
} from '@shared';
import { deleteItem, patchItem, putItem, useSceneStore } from '../sync';
import { defaultLayerForNew, useEditor, viewCenterStage } from './editorStore';

/** A new item without the fields the editor fills in (id, position, layer, z, rot, flip, effects are optional). */
export type ItemDraft = Item extends infer I
  ? I extends Item
    ? Omit<I, 'id' | 'x' | 'y' | 'z' | 'layer' | 'rot' | 'flip' | 'effects' | 'rev' | 'status'> &
        Partial<Pick<I, 'id' | 'x' | 'y' | 'z' | 'layer' | 'rot' | 'flip' | 'effects'>>
    : never
  : never;

export interface AddOptions {
  /** Raw SVG markup for svg items (sent once, previewed locally). */
  svg?: string;
  /** Natural layer used when the user has not picked one in the Layers tab. */
  layerHint?: Layer;
  /** Select the new item (default true). */
  select?: boolean;
  /** Nudge the position if another item already sits at the exact same spot (default true). */
  avoidStacking?: boolean;
}

export const MIN_ITEM_SIZE = 16;

const items = () => useSceneStore.getState().items;
const editor = () => useEditor.getState();

/** False (and a toast) while editing is paused for voting. */
export function canEdit(): boolean {
  if (editor().readOnly) {
    editor().showToast('Editing is paused for voting');
    return false;
  }
  return true;
}

/** z for a new item on top of its layer. */
export function topZ(layer: Layer, exceptId?: string): number {
  let max = 0;
  for (const it of Object.values(items())) if (it.layer === layer && it.id !== exceptId && it.z > max) max = it.z;
  return Math.floor(max) + 1;
}

function clampCentre(x: number, y: number) {
  return { x: clamp(x, 0, STAGE_W), y: clamp(y, 0, STAGE_H) };
}

// ---------- undo ----------

type InverseOp =
  | { type: 'patch'; id: string; fields: ItemPatch }
  | { type: 'delete'; id: string }
  /** Re-create a deleted item. Ids are tombstoned on the server, so it comes back under a new id. */
  | { type: 'restore'; item: Item };

interface UndoEntry {
  ops: InverseOp[];
  /** Consecutive changes with the same key within COALESCE_MS share one entry (arrow nudges). */
  key?: string;
  at: number;
}

const stack: UndoEntry[] = [];
const MAX_UNDO = 100;
const COALESCE_MS = 1000;

function record(ops: InverseOp[], key?: string) {
  const now = Date.now();
  const last = stack[stack.length - 1];
  if (key && last?.key === key && now - last.at < COALESCE_MS) {
    last.at = now; // keep the oldest inverse: undo goes back to before the whole run
  } else {
    stack.push({ ops, key, at: now });
    if (stack.length > MAX_UNDO) stack.shift();
  }
  useEditor.setState({ undoCount: stack.length });
}

/** Forget the undo stack (scene closed). */
export function clearHistory() {
  stack.length = 0;
  useEditor.setState({ undoCount: 0 });
}

function remapId(from: string, to: string) {
  for (const e of stack)
    for (const op of e.ops) {
      if (op.type === 'restore') {
        if (op.item.id === from) op.item = { ...op.item, id: to } as Item;
      } else if (op.id === from) op.id = to;
    }
}

/** Undo the last change. Returns false if there was nothing to undo. */
export async function undo(): Promise<boolean> {
  if (!canEdit()) return false;
  const entry = stack.pop();
  useEditor.setState({ undoCount: stack.length });
  if (!entry) return false;
  for (const op of [...entry.ops].reverse()) {
    const cur = items();
    if (op.type === 'patch') {
      if (cur[op.id]) patchItem(op.id, op.fields);
    } else if (op.type === 'delete') {
      if (cur[op.id]) {
        deleteItem(op.id);
        if (editor().selectedId === op.id) editor().select(null);
      }
    } else {
      const old = op.item;
      const id = nanoid();
      let svg: string | undefined;
      if (old.kind === 'svg') {
        svg = (await fetchSvgMarkup(old)) ?? undefined;
        if (svg == null) {
          editor().showToast('Could not bring that picture back');
          continue;
        }
      }
      const { rev: _rev, ...rest } = old;
      void _rev;
      putItem({ ...rest, id } as Item, svg != null ? { svg } : undefined);
      remapId(old.id, id);
      editor().select(id);
    }
  }
  return true;
}

// ---------- svg markup ----------

/** The raw markup of an svg item (local preview if not stored yet, else the sanitised server file). */
export async function fetchSvgMarkup(item: SvgItem): Promise<string | null> {
  const local = useSceneStore.getState().localSvgPreview[item.id];
  const url = local ?? (item.data.svgRev > 0 ? svgUrl(item.id, item.data.svgRev) : null);
  if (!url) return null;
  try {
    const r = await fetch(url);
    return r.ok ? await r.text() : null;
  } catch {
    return null;
  }
}

// ---------- actions ----------

/** Adds an item (position defaults to the view centre). Records undo, selects it. Returns the id or null. */
export function addItem(draft: ItemDraft, opts: AddOptions = {}): string | null {
  if (!canEdit()) return null;
  const all = items();
  if (Object.keys(all).length >= MAX_ITEMS_PER_SCENE) {
    editor().showToast(`This scene is full (${MAX_ITEMS_PER_SCENE} things). Delete something first.`);
    return null;
  }
  const layer = draft.layer ?? defaultLayerForNew(opts.layerHint);
  const id = draft.id ?? nanoid();
  let pos = draft.x != null && draft.y != null ? { x: draft.x, y: draft.y } : viewCenterStage();
  if (opts.avoidStacking !== false) {
    const list = Object.values(all);
    for (let i = 0; i < 8 && list.some((it) => Math.abs(it.x - pos.x) < 12 && Math.abs(it.y - pos.y) < 12); i++) {
      pos = { x: pos.x + 36, y: pos.y + 36 };
    }
  }
  pos = clampCentre(pos.x, pos.y);
  const item = {
    rot: 0,
    flip: false,
    effects: [],
    ...draft,
    id,
    layer,
    x: pos.x,
    y: pos.y,
    z: draft.z ?? topZ(layer),
    w: clamp(draft.w, MIN_ITEM_SIZE, MAX_ITEM_SIZE),
    h: clamp(draft.h, MIN_ITEM_SIZE, MAX_ITEM_SIZE),
  } as Item;
  putItem(item, opts.svg != null ? { svg: opts.svg } : undefined);
  record([{ type: 'delete', id }]);
  if (opts.select !== false) editor().select(id);
  return id;
}

/** Adds an item in the middle of what the user currently sees. */
export function addItemAtViewCenter(draft: ItemDraft, opts?: AddOptions): string | null {
  const c = viewCenterStage();
  return addItem({ ...draft, x: c.x, y: c.y } as ItemDraft, opts);
}

export interface UpdateOptions {
  /** The values to restore on undo (default: the item's current values of the patched fields). */
  prev?: ItemPatch;
  /** Merge consecutive updates with the same key into one undo step (e.g. 'nudge:<id>'). */
  coalesceKey?: string;
  /** New svg markup (svg items). */
  svg?: string;
}

/** Field-level change with undo. */
export function updateItem(id: string, fields: ItemPatch, opts: UpdateOptions = {}): void {
  if (!canEdit()) return;
  const cur = items()[id];
  if (!cur) return;
  const prev: ItemPatch = opts.prev ?? pick(cur, Object.keys(fields) as (keyof ItemPatch)[]);
  patchItem(id, fields, opts.svg != null ? { svg: opts.svg } : undefined);
  record([{ type: 'patch', id, fields: prev }], opts.coalesceKey);
}

export function pick(item: Item, keys: (keyof ItemPatch)[]): ItemPatch {
  const out: Record<string, unknown> = {};
  for (const k of keys) out[k] = (item as unknown as Record<string, unknown>)[k];
  return out as ItemPatch;
}

export function removeItem(id: string): void {
  if (!canEdit()) return;
  const cur = items()[id];
  if (!cur) return;
  deleteItem(id);
  record([{ type: 'restore', item: cur }]);
  if (editor().selectedId === id) editor().select(null);
}

/** Copies an item (+36 px, or into the view centre), on top of its layer, and selects the copy. */
export async function duplicateItem(id: string, opts: { atViewCenter?: boolean } = {}): Promise<string | null> {
  if (!canEdit()) return null;
  const cur = items()[id];
  if (!cur) return null;
  let svg: string | undefined;
  if (cur.kind === 'svg') {
    svg = (await fetchSvgMarkup(cur)) ?? undefined;
    if (svg == null) {
      editor().showToast('Could not copy that picture yet. Try again in a moment.');
      return null;
    }
  }
  const { id: _id, rev: _rev, status: _status, ...rest } = cur;
  void _id;
  void _rev;
  void _status;
  const pos = opts.atViewCenter ? viewCenterStage() : { x: cur.x + 36, y: cur.y + 36 };
  return addItem({ ...rest, x: pos.x, y: pos.y, z: topZ(cur.layer) } as ItemDraft, {
    svg,
    avoidStacking: !!opts.atViewCenter,
  });
}

function layerSiblings(item: Item): Item[] {
  return Object.values(items())
    .filter((it) => it.layer === item.layer && it.id !== item.id)
    .sort((a, b) => a.z - b.z);
}

/** One step forward inside the layer. */
export function bringForward(id: string): void {
  const cur = items()[id];
  if (!cur) return;
  const sib = layerSiblings(cur);
  const above = sib.filter((it) => it.z >= cur.z);
  if (!above.length) return editor().showToast('Already in front');
  const a = above[0];
  const b = above[1];
  updateItem(id, { z: b ? (a.z + b.z) / 2 : a.z + 1 });
}

/** One step back inside the layer. */
export function sendBackward(id: string): void {
  const cur = items()[id];
  if (!cur) return;
  const sib = layerSiblings(cur);
  const below = sib.filter((it) => it.z <= cur.z).reverse();
  if (!below.length) return editor().showToast('Already at the back');
  const a = below[0];
  const b = below[1];
  updateItem(id, { z: b ? (a.z + b.z) / 2 : a.z - 1 });
}

export function moveToLayer(id: string, layer: Layer): void {
  const cur = items()[id];
  if (!cur || cur.layer === layer) return;
  updateItem(id, { layer, z: topZ(layer) });
}

export function toggleEffect(id: string, effect: Effect): void {
  const cur = items()[id];
  if (!cur) return;
  const has = cur.effects.includes(effect);
  updateItem(id, { effects: has ? cur.effects.filter((e) => e !== effect) : [...cur.effects, effect] });
}

export function nudge(id: string, dx: number, dy: number): void {
  const cur = items()[id];
  if (!cur) return;
  const p = clampCentre(cur.x + dx, cur.y + dy);
  updateItem(id, p, { coalesceKey: `nudge:${id}` });
}

/** Size keeping the aspect ratio (w is the new width). */
export function sizeFor(item: Item, w: number): { w: number; h: number } {
  const ratio = item.w > 0 ? item.h / item.w : 1;
  let nw = clamp(w, MIN_ITEM_SIZE, MAX_ITEM_SIZE);
  let nh = nw * ratio;
  if (nh < MIN_ITEM_SIZE) {
    nh = MIN_ITEM_SIZE;
    nw = nh / ratio;
  }
  if (nh > MAX_ITEM_SIZE) {
    nh = MAX_ITEM_SIZE;
    nw = nh / ratio;
  }
  return { w: Math.round(nw * 10) / 10, h: Math.round(nh * 10) / 10 };
}

/** Normalises degrees to (-180, 180]. */
export function normRot(deg: number): number {
  let d = deg % 360;
  if (d > 180) d -= 360;
  if (d <= -180) d += 360;
  return Math.round(d * 10) / 10;
}
