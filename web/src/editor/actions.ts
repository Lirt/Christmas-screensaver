// Item actions for the editor: every change goes through the sync client (putItem/patchItem/deleteItem) and
// records its inverse on an undo stack (docs/spec/product.md). See editorStore.ts for
// the overview.
import { nanoid } from 'nanoid';
import {
  LAYERS,
  MAX_ITEMS_PER_SCENE,
  MAX_ITEM_SIZE,
  MAX_NAME_CHARS,
  MAX_TILT,
  STAGE_H,
  STAGE_W,
  clamp,
  svgUrl,
  type Item,
  type ItemPatch,
  type Layer,
  type SvgItem,
} from '@shared';
import { deleteItem, patchItem, putItem, useSceneStore } from '../sync';
import { defaultLayerForNew, stageToHost, useEditor, viewCenterStage } from './editorStore';
import { computeGeometry } from './geometry';
import { announceAdded, type FxRect } from './addFxStore';
import { hasTilt, itemBounds } from '../stage';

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
  /** Select the new item (default false: adding something does not select it; the user stays in the current tab). */
  select?: boolean;
  /** Nudge the position if another item already sits at the exact same spot (default true). */
  avoidStacking?: boolean;
  /** Where the add came from on screen (the tapped tile): the "fly in" starts there (addItemAtViewCenter only). */
  fromRect?: FxRect;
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
function topZ(layer: Layer, exceptId?: string): number {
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
  | { type: 'restore'; item: Item }
  /** Put a whole item back under its own id (its kind changed: sketch <-> svg). `svg` = the markup of an svg item. */
  | { type: 'replace'; item: Item; svg?: string };

interface UndoEntry {
  ops: InverseOp[];
  /** Consecutive changes with the same key within `within` ms (default COALESCE_MS) share one entry (arrow nudges,
   *  typing in the Edit tab's Tixy/Code sub-tab). */
  key?: string;
  within?: number;
  at: number;
}

const stack: UndoEntry[] = [];
/** Entries that were undone (newest last). A new user action clears it. */
const redoStack: UndoEntry[] = [];
const MAX_UNDO = 100;
const COALESCE_MS = 1000;

function syncCounts() {
  useEditor.setState({ undoCount: stack.length, redoCount: redoStack.length });
}

/** After an undo/redo: editors that keep a draft of an item (Edit tab, Tixy/Code) drop it and re-read the item. */
function bumpHistory() {
  useEditor.setState((s) => ({ historyRev: s.historyRev + 1 }));
}

function record(ops: InverseOp[], key?: string, within = COALESCE_MS) {
  const now = Date.now();
  const last = stack[stack.length - 1];
  redoStack.length = 0; // a new action ends the redo branch
  if (key && last?.key === key && now - last.at < (last.within ?? COALESCE_MS)) {
    last.at = now; // keep the oldest inverse: undo goes back to before the whole run
    // ...but a field the run had not touched yet still needs its value from before the run
    for (const op of ops) {
      if (op.type !== 'patch') continue;
      const old = last.ops.find((o): o is Extract<InverseOp, { type: 'patch' }> => o.type === 'patch' && o.id === op.id);
      if (!old) last.ops.push(op);
      else old.fields = { ...op.fields, ...old.fields };
    }
  } else {
    stack.push({ ops, key, within, at: now });
    if (stack.length > MAX_UNDO) stack.shift();
  }
  syncCounts();
}

/** Forget the undo and redo stacks (scene closed). */
export function clearHistory() {
  stack.length = 0;
  redoStack.length = 0;
  syncCounts();
}

function remapId(from: string, to: string) {
  for (const e of [...stack, ...redoStack])
    for (const op of e.ops) {
      if (op.type === 'restore' || op.type === 'replace') {
        if (op.item.id === from) op.item = { ...op.item, id: to } as Item;
      } else if (op.id === from) op.id = to;
    }
}

/**
 * Applies an entry and returns the entry that reverts it (its mirror image), or null if nothing was applied.
 * Undo applies a stack entry and files the mirror on the redo stack; redo does the opposite, so both directions
 * share this one function. The mirror is built from the live items just before each op:
 *   patch   -> patch back to the values the fields have right now
 *   delete  -> restore the item as it is right now (a new id: deleted ids stay tombstoned on the server)
 *   restore -> delete the re-created item
 *   replace -> replace it back with the item as it is right now
 */
async function applyEntry(entry: UndoEntry): Promise<UndoEntry | null> {
  const mirror: InverseOp[] = [];
  for (const op of [...entry.ops].reverse()) {
    const cur = items();
    if (op.type === 'patch') {
      const now = cur[op.id];
      if (!now) continue;
      mirror.push({ type: 'patch', id: op.id, fields: pick(now, Object.keys(op.fields) as (keyof ItemPatch)[]) });
      patchItem(op.id, op.fields);
    } else if (op.type === 'delete') {
      const now = cur[op.id];
      if (!now) continue;
      mirror.push({ type: 'restore', item: now });
      deleteItem(op.id);
      if (editor().selectedId === op.id) editor().select(null);
    } else if (op.type === 'replace') {
      const now = cur[op.item.id];
      if (!now) continue;
      const svg = now.kind === 'svg' ? ((await fetchSvgMarkup(now)) ?? undefined) : undefined;
      if (now.kind === 'svg' && svg == null) {
        editor().showToast('Could not take that back yet. Try again in a moment');
        continue;
      }
      mirror.push({ type: 'replace', item: now, svg });
      putItem(withoutRev(op.item), op.svg != null ? { svg: op.svg } : undefined);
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
      mirror.push({ type: 'delete', id });
      editor().select(id);
    }
  }
  return mirror.length ? { ops: mirror, at: Date.now() } : null;
}

/** Undo the last change. Returns false if there was nothing to undo. */
export async function undo(): Promise<boolean> {
  if (!canEdit()) return false;
  const entry = stack.pop();
  syncCounts();
  if (!entry) return false;
  const mirror = await applyEntry(entry);
  if (mirror) redoStack.push(mirror);
  syncCounts();
  bumpHistory();
  return true;
}

/** Redo the last undone change. Returns false if there was nothing to redo. */
export async function redo(): Promise<boolean> {
  if (!canEdit()) return false;
  const entry = redoStack.pop();
  syncCounts();
  if (!entry) return false;
  const mirror = await applyEntry(entry);
  if (mirror) {
    stack.push(mirror);
    if (stack.length > MAX_UNDO) stack.shift();
  }
  syncCounts();
  bumpHistory();
  return true;
}

// ---------- picking on the scene ----------

/**
 * The user tapped an item on the scene: select it and show the Edit tab (Edit highlighted, Edit mode).
 * Laptop and landscape also open a collapsed panel. Phone portrait opens the sheet too, unless that would hide the
 * item under it: the sheet covers the scene (it does not re-fit it, `fitRect` is computed for the open sheet and at
 * zoom 1 nothing moves), but a zoomed-in item low on the screen would vanish behind it, so then only the tab switches.
 */
export function pickItem(id: string): void {
  const ed = editor();
  if (ed.selectedId === id && ed.tab === 'edit') return; // already there: do not pop open a panel the user collapsed
  ed.select(id);
  if (ed.layout !== 'portrait' || ed.panelOpen) return ed.setTab('edit');
  const it = items()[id];
  const sheetTop = window.innerHeight - computeGeometry('portrait', window.innerWidth, window.innerHeight, true).sheetH;
  const bottom = it ? stageToHost(it.x, bounds(it).y1).y : Infinity;
  if (it && bottom < sheetTop - 40) ed.setTab('edit');
  else useEditor.setState({ tab: 'edit' });
}

// ---------- svg markup ----------

/** The raw markup of an svg item (local preview if not stored yet, else the sanitised server file). */
async function fetchSvgMarkup(item: SvgItem): Promise<string | null> {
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

/** Adds an item (position defaults to the view centre). Records undo (does not select it). Returns the id or null. */
export function addItem(draft: ItemDraft, opts: AddOptions = {}): string | null {
  if (!canEdit()) return null;
  const all = items();
  if (Object.keys(all).length >= MAX_ITEMS_PER_SCENE) {
    editor().showToast(`This scene is full (${MAX_ITEMS_PER_SCENE} things). Delete something first.`);
    return null;
  }
  const layer = draft.layer ?? defaultLayerForNew();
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
  if (opts.select === true) editor().select(id);
  return id;
}

/**
 * Adds an item in the middle of what the user currently sees: the explicit "add" from a panel. The item flies in
 * from where the user tapped and is highlighted for 3 s (AddFx), so it is easy to find.
 */
export function addItemAtViewCenter(draft: ItemDraft, opts?: AddOptions): string | null {
  const c = viewCenterStage();
  const id = addItem({ ...draft, x: c.x, y: c.y } as ItemDraft, opts);
  if (id && opts?.select !== true) announceAdded(id, opts?.fromRect);
  return id;
}

export interface UpdateOptions {
  /** The values to restore on undo (default: the item's current values of the patched fields). */
  prev?: ItemPatch;
  /** Merge consecutive updates with the same key into one undo step (e.g. 'nudge:<id>'). */
  coalesceKey?: string;
  /** How long after the previous update of the run the next one still merges (ms, default 1000). */
  coalesceMs?: number;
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
  record([{ type: 'patch', id, fields: prev }], opts.coalesceKey, opts.coalesceMs);
}

/** Several field-level changes (different items) as ONE undo step. No-op patches are skipped. */
function updateItems(patches: { id: string; fields: ItemPatch }[]): void {
  if (!canEdit()) return;
  const ops: InverseOp[] = [];
  for (const p of patches) {
    const cur = items()[p.id];
    if (!cur) continue;
    const keys = Object.keys(p.fields) as (keyof ItemPatch)[];
    const now = cur as unknown as Record<string, unknown>;
    const next = p.fields as Record<string, unknown>;
    if (keys.every((k) => now[k] === next[k])) continue;
    ops.push({ type: 'patch', id: p.id, fields: pick(cur, keys) });
    patchItem(p.id, p.fields);
  }
  if (ops.length) record(ops);
}

function pick(item: Item, keys: (keyof ItemPatch)[]): ItemPatch {
  const out: Record<string, unknown> = {};
  for (const k of keys) out[k] = (item as unknown as Record<string, unknown>)[k];
  // Optional numeric fields that mean 0 when absent (flat items carry no tilt): an undo patch must say 0, an
  // undefined field would be dropped from the JSON and the server would keep the tilt.
  if ('tiltX' in out && out.tiltX === undefined) out.tiltX = 0;
  if ('tiltY' in out && out.tiltY === undefined) out.tiltY = 0;
  return out as ItemPatch;
}

/** An item as it goes into a put: the server sets `rev`. */
function withoutRev(item: Item): Item {
  const { rev: _rev, ...rest } = item;
  void _rev;
  return rest as Item;
}

/** A magic-pen sketch becomes a picture: same id, box, layer, order, tilt and effects. One undo step brings the sketch back. */
export function replaceSketch(id: string, svg: string): boolean {
  if (!canEdit()) return false;
  const cur = items()[id];
  if (cur?.kind !== 'sketch') return false;
  const name = (cur.data.hint?.trim() || 'My drawing').slice(0, MAX_NAME_CHARS);
  putItem({ ...withoutRev(cur), kind: 'svg', data: { name, svgRev: 0 } } as Item, { svg });
  record([{ type: 'replace', item: cur }]);
  return true;
}

export function removeItem(id: string): void {
  if (!canEdit()) return;
  const cur = items()[id];
  if (!cur) return;
  deleteItem(id);
  record([{ type: 'restore', item: cur }]);
  if (editor().selectedId === id) editor().select(null);
}

/**
 * Copies an item (+36 px, or into the view centre), on top of its layer. Duplicate is an edit action: the copy is
 * selected so it can be moved straight away. A copy added from the Add tab (`atViewCenter`) is an "add": not selected.
 */
export async function duplicateItem(id: string, opts: { atViewCenter?: boolean; fromRect?: FxRect } = {}): Promise<string | null> {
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
  // A copy added from the Add tab goes to the Front like any new thing; a Duplicate button copy stays in its layer.
  const layer = opts.atViewCenter ? defaultLayerForNew() : cur.layer;
  const newId = addItem({ ...rest, x: pos.x, y: pos.y, layer, z: topZ(layer) } as ItemDraft, {
    svg,
    avoidStacking: !!opts.atViewCenter,
    select: !opts.atViewCenter,
  });
  if (newId && opts.atViewCenter) announceAdded(newId, opts.fromRect);
  return newId;
}

// ---------- stacking order ----------

/** Items of a layer in visual order, back to front (same sort as the Stage: z, then id). */
function layerOrder(layer: Layer): Item[] {
  return Object.values(items())
    .filter((it) => it.layer === layer)
    .sort((a, b) => a.z - b.z || (a.id < b.id ? -1 : 1));
}

/** Axis-aligned bounds of an item on the stage (rotation and tilt included: what is drawn). */
function bounds(it: Item) {
  if (hasTilt(it)) return itemBounds(it);
  const r = ((it.rot || 0) * Math.PI) / 180;
  const hw = (Math.abs(Math.cos(r)) * it.w + Math.abs(Math.sin(r)) * it.h) / 2;
  const hh = (Math.abs(Math.sin(r)) * it.w + Math.abs(Math.cos(r)) * it.h) / 2;
  return { x0: it.x - hw, y0: it.y - hh, x1: it.x + hw, y1: it.y + hh };
}

function overlaps(a: Item, b: Item): boolean {
  const p = bounds(a);
  const q = bounds(b);
  return p.x0 < q.x1 && q.x0 < p.x1 && p.y0 < q.y1 && q.y0 < p.y1;
}

/**
 * Puts `id` at position `index` of `others` (the layer's other items, back to front) in `layer`, as one undo step.
 * Usually one patch (a z strictly between the neighbours); when neighbours share a z (common: items added with the
 * same z), the layer is renumbered 1..n in the new order, patching only the items whose z changes.
 */
function placeAt(id: string, layer: Layer, others: Item[], index: number): void {
  const cur = items()[id];
  if (!cur) return;
  const lo = others[index - 1];
  const hi = others[index];
  let z: number | null = null;
  if (!lo && !hi) z = cur.layer === layer ? cur.z : 1;
  else if (!hi) z = Math.floor(lo.z) + 1;
  else if (!lo) z = Math.ceil(hi.z) - 1;
  else if (lo.z < hi.z) {
    const m = (lo.z + hi.z) / 2;
    if (m > lo.z && m < hi.z) z = m;
  }
  const layerPatch = cur.layer !== layer ? { layer } : {};
  if (z != null) {
    updateItems([{ id, fields: { ...layerPatch, z } }]);
    return;
  }
  const order = [...others.slice(0, index), cur, ...others.slice(index)];
  const patches: { id: string; fields: ItemPatch }[] = [];
  order.forEach((it, i) => {
    if (it.id === id) patches.push({ id, fields: { ...layerPatch, z: i + 1 } });
    else if (it.z !== i + 1) patches.push({ id: it.id, fields: { z: i + 1 } });
  });
  updateItems(patches);
}

const layerName = (l: Layer) => l.charAt(0).toUpperCase() + l.slice(1);

/**
 * One step forward: above the next item of its layer that overlaps it (so every press visibly changes something).
 * When nothing in its layer covers it, it moves up to the bottom of the next layer (base art of that layer included),
 * with a toast; on the front layer it goes to the top and says "Already in front".
 */
export function bringForward(id: string): void {
  if (!canEdit()) return;
  const cur = items()[id];
  if (!cur) return;
  const others = layerOrder(cur.layer).filter((it) => it.id !== id);
  const at = layerOrder(cur.layer).findIndex((it) => it.id === id);
  const above = others.slice(at);
  const cover = above.findIndex((it) => overlaps(it, cur));
  if (cover >= 0) return placeAt(id, cur.layer, others, at + cover + 1);
  const li = LAYERS.indexOf(cur.layer);
  if (li < LAYERS.length - 1) {
    const next = LAYERS[li + 1];
    placeAt(id, next, layerOrder(next), 0);
    editor().showToast(`Moved to the ${layerName(next)} layer`);
    return;
  }
  if (above.length) placeAt(id, cur.layer, others, others.length);
  editor().showToast('Already in front');
}

/** One step back: below the previous overlapping item of its layer, else to the top of the layer below. */
export function sendBackward(id: string): void {
  if (!canEdit()) return;
  const cur = items()[id];
  if (!cur) return;
  const others = layerOrder(cur.layer).filter((it) => it.id !== id);
  const at = layerOrder(cur.layer).findIndex((it) => it.id === id);
  const below = others.slice(0, at);
  let cover = -1;
  for (let i = below.length - 1; i >= 0; i--) {
    if (overlaps(below[i], cur)) {
      cover = i;
      break;
    }
  }
  if (cover >= 0) return placeAt(id, cur.layer, others, cover);
  const li = LAYERS.indexOf(cur.layer);
  if (li > 0) {
    const next = LAYERS[li - 1];
    const list = layerOrder(next);
    placeAt(id, next, list, list.length);
    editor().showToast(`Moved to the ${layerName(next)} layer`);
    return;
  }
  if (below.length) placeAt(id, cur.layer, others, 0);
  editor().showToast('Already at the back');
}

export function moveToLayer(id: string, layer: Layer): void {
  const cur = items()[id];
  if (!cur || cur.layer === layer) return;
  updateItem(id, { layer, z: topZ(layer) });
}

/** Mirror left-right (in the item's own frame). */
export function flipH(id: string): void {
  const cur = items()[id];
  if (!cur) return;
  updateItem(id, { flip: !cur.flip });
}

/**
 * Mirror upside down (in the item's own frame). No extra field: a vertical mirror is a horizontal one plus a half
 * turn (scaleY(-1) = rotate(180deg) scaleX(-1)), so it is one undoable patch of flip and rot. A tilted item also
 * negates both tilts: the half turn moved in front of the tilt turns rotateX(a) rotateY(b) into rotateX(-a)
 * rotateY(-b), so the item keeps leaning the same way and only its picture is mirrored.
 */
export function flipV(id: string): void {
  const cur = items()[id];
  if (!cur) return;
  const tilt = hasTilt(cur) ? { tiltX: -(cur.tiltX || 0), tiltY: -(cur.tiltY || 0) } : {};
  updateItem(id, { flip: !cur.flip, rot: normRot((cur.rot || 0) + 180), ...tilt });
}

/** Clamps and rounds a tilt angle (degrees) for storage: -MAX_TILT..MAX_TILT, whole degrees. */
export function normTilt(deg: number): number {
  return Math.round(clamp(deg, -MAX_TILT, MAX_TILT)) || 0;
}

export function nudge(id: string, dx: number, dy: number): void {
  const cur = items()[id];
  if (!cur) return;
  const p = clampCentre(cur.x + dx, cur.y + dy);
  updateItem(id, p, { coalesceKey: `nudge:${id}` });
}

/** Size keeping the aspect ratio, also for non-square items (w is the new width). */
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
  // Very long thin items (free stretch) cannot keep the ratio inside both limits: clamp each side then.
  nw = clamp(nw, MIN_ITEM_SIZE, MAX_ITEM_SIZE);
  nh = clamp(nh, MIN_ITEM_SIZE, MAX_ITEM_SIZE);
  return { w: Math.round(nw * 10) / 10, h: Math.round(nh * 10) / 10 };
}

/** Normalises degrees to (-180, 180]. */
export function normRot(deg: number): number {
  let d = deg % 360;
  if (d > 180) d -= 360;
  if (d <= -180) d += 360;
  return Math.round(d * 10) / 10;
}
