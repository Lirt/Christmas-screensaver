// The one place scenes change (docs/spec/architecture.md). Used by the HTTP editor API and the MCP tools.
// Plain function API, nothing here knows about Express.
import { nanoid } from 'nanoid';
import {
  ItemSchema,
  MAX_ITEMS_PER_SCENE,
  MAX_ITEM_ROWS_PER_SCENE,
  MAX_OPS_PER_REQUEST,
  MAX_SCENE_DATA_BYTES,
  MAX_SVG_BYTES_PER_SCENE,
  OPS_PER_SECOND,
  OpSchema,
  STATUS_CHANGES_PER_WINDOW,
  STATUS_WINDOW_MS,
  TOMBSTONE_PURGE_MS,
} from '@shared';
import type { Item, Layer, OpResult, Scene } from '@shared';
import { db, nextSeq, transaction } from './db';
import { editingOpen } from './state';
import { sanitizeSvg } from './svg-sanitize';

// ---------- rows ----------

interface SceneRow {
  id: string;
  nickname: string;
  name_key: string;
  key: string;
  base_id: string | null;
  hidden: number;
  rev: number;
  agent_at: number | null;
  created_at: number;
}
interface ItemRow {
  id: string;
  scene_id: string;
  layer: Layer;
  z: number;
  kind: Item['kind'];
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
  flip: number;
  tilt_x: number | null;
  tilt_y: number | null;
  effects: string;
  data: string;
  status: string | null;
  rev: number;
  deleted: number;
}

export function rowToScene(r: SceneRow): Scene {
  return {
    id: r.id,
    nickname: r.nickname,
    baseId: r.base_id,
    hidden: r.hidden === 1,
    rev: r.rev,
    agentAt: r.agent_at,
    createdAt: r.created_at,
  };
}

export function rowToItem(r: ItemRow): Item {
  const item = {
    id: r.id,
    kind: r.kind,
    layer: r.layer,
    z: r.z,
    x: r.x,
    y: r.y,
    w: r.w,
    h: r.h,
    rot: r.rot,
    flip: r.flip === 1,
    // Flat items carry no tilt fields at all (same JSON as before tilt existed).
    ...(r.tilt_x ? { tiltX: r.tilt_x } : {}),
    ...(r.tilt_y ? { tiltY: r.tilt_y } : {}),
    effects: JSON.parse(r.effects),
    data: JSON.parse(r.data),
    rev: r.rev,
    ...(r.status != null ? { status: r.status } : {}),
  };
  return item as Item;
}

const q = {
  scene: db.prepare(`SELECT * FROM scenes WHERE id = ?`),
  sceneByKey: db.prepare(`SELECT * FROM scenes WHERE key = ?`),
  item: db.prepare(`SELECT * FROM items WHERE id = ?`),
  liveItems: db.prepare(`SELECT * FROM items WHERE scene_id = ? AND deleted = 0 ORDER BY z, rev`),
  liveCount: db.prepare(`SELECT COUNT(*) AS n FROM items WHERE scene_id = ? AND deleted = 0`),
  maxZ: db.prepare(`SELECT MAX(z) AS z FROM items WHERE scene_id = ? AND layer = ? AND deleted = 0`),
  touchAgent: db.prepare(`UPDATE scenes SET agent_at = ? WHERE id = ?`),
  setSceneRev: db.prepare(`UPDATE scenes SET rev = ? WHERE id = ?`),
  upsertItem: db.prepare(
    `INSERT INTO items (id, scene_id, layer, z, kind, x, y, w, h, rot, flip, tilt_x, tilt_y, effects, data, status, rev, deleted)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
     ON CONFLICT(id) DO UPDATE SET layer = excluded.layer, z = excluded.z, kind = excluded.kind, x = excluded.x,
       y = excluded.y, w = excluded.w, h = excluded.h, rot = excluded.rot, flip = excluded.flip,
       tilt_x = excluded.tilt_x, tilt_y = excluded.tilt_y,
       effects = excluded.effects, data = excluded.data, status = excluded.status, rev = excluded.rev`,
  ),
  tombstone: db.prepare(`UPDATE items SET deleted = 1, rev = ?, deleted_at = ? WHERE id = ?`),
  rowCount: db.prepare(`SELECT COUNT(*) AS n FROM items WHERE scene_id = ?`),
  sceneDataBytes: db.prepare(
    `SELECT COALESCE(SUM(length(CAST(data AS BLOB))), 0) AS n FROM items WHERE scene_id = ? AND deleted = 0 AND id <> ?`,
  ),
  purgeSvgs: db.prepare(
    `DELETE FROM svgs WHERE item_id IN (SELECT id FROM items WHERE deleted = 1 AND (deleted_at IS NULL OR deleted_at < ?))`,
  ),
  purgeData: db.prepare(
    `UPDATE items SET data = '{}' WHERE deleted = 1 AND data <> '{}' AND (deleted_at IS NULL OR deleted_at < ?)`,
  ),
  insertSvg: db.prepare(`INSERT OR REPLACE INTO svgs (item_id, rev, body) VALUES (?, ?, ?)`),
  pruneSvgs: db.prepare(`DELETE FROM svgs WHERE item_id = ? AND rev < ? AND rev <> ?`),
  svgBytes: db.prepare(`SELECT length(CAST(body AS BLOB)) AS n FROM svgs WHERE item_id = ? AND rev = ?`),
  sceneSvgBytes: db.prepare(
    // Current pictures of live items, plus every svg row of recently deleted items (until the purge removes them).
    `SELECT COALESCE(SUM(length(CAST(s.body AS BLOB))), 0) AS n FROM svgs s JOIN items i ON i.id = s.item_id
     WHERE i.scene_id = ? AND i.kind = 'svg'
       AND ((i.deleted = 0 AND s.rev = json_extract(i.data, '$.svgRev')) OR i.deleted = 1)`,
  ),
  seen: db.prepare(`SELECT 1 FROM ops_seen WHERE op_id = ?`),
  markSeen: db.prepare(`INSERT OR IGNORE INTO ops_seen (op_id, at) VALUES (?, ?)`),
  pruneSeen: db.prepare(`DELETE FROM ops_seen WHERE at < ?`),
};

// ---------- helpers for other modules (MCP, HTTP) ----------

/** A fresh item id (12 url-safe chars). */
export function newItemId(): string {
  return nanoid(12);
}

export function getScene(id: string): Scene | undefined {
  const r = q.scene.get(id) as SceneRow | undefined;
  return r && rowToScene(r);
}

export function getSceneByKey(key: string): Scene | undefined {
  const r = q.sceneByKey.get(key) as SceneRow | undefined;
  return r && rowToScene(r);
}

/** All live (non-deleted) items of a scene, in z order. */
export function getSceneItems(sceneId: string): Item[] {
  return (q.liveItems.all(sceneId) as unknown as ItemRow[]).map(rowToItem);
}

/** Mark "an agent just called us" (lights the editor's "Agent connected"). Does not bump seq. */
export function touchAgent(sceneId: string): void {
  q.touchAgent.run(Date.now(), sceneId);
}

/** A z value that puts a new item in front of everything else in the layer. */
export function nextZ(sceneId: string, layer: Layer): number {
  const r = q.maxZ.get(sceneId, layer) as { z: number | null };
  return r.z == null ? 1 : Math.floor(r.z) + 1;
}

// ---------- per-scene rate limit (editor and MCP share it) ----------

const BURST = Math.max(120, MAX_OPS_PER_REQUEST); // a full request of MAX_OPS_PER_REQUEST ops must always fit
const buckets = new Map<string, { tokens: number; at: number }>();

/** Thrown by applyOps when the scene's token bucket is empty. Per scene, never per IP (shared venue NAT). */
export class RateLimitedError extends Error {
  constructor(readonly retryAfterMs: number) {
    super('rate_limited');
  }
}

/** Takes `cost` tokens from the scene's bucket. Returns 0 if allowed, else the ms to wait. */
function takeTokens(sceneId: string, cost: number): number {
  const now = Date.now();
  const b = buckets.get(sceneId) ?? { tokens: BURST, at: now };
  b.tokens = Math.min(BURST, b.tokens + ((now - b.at) / 1000) * OPS_PER_SECOND);
  b.at = now;
  buckets.set(sceneId, b);
  if (b.tokens < cost) return Math.ceil(((cost - b.tokens) / OPS_PER_SECOND) * 1000);
  b.tokens -= cost;
  return 0;
}

// ---------- tombstone purge ----------

let lastPurge = 0;
/** At most once a minute (on any write): drop svg markup and data of items deleted more than TOMBSTONE_PURGE_MS ago. */
function purgeTombstones(now: number): void {
  if (now - lastPurge < 60_000) return;
  lastPurge = now;
  const cutoff = now - TOMBSTONE_PURGE_MS;
  q.purgeSvgs.run(cutoff);
  q.purgeData.run(cutoff);
}

// ---------- applyOps ----------

export interface ApplyOptions { source: 'editor' | 'mcp' }
export interface ApplyResult { rev: number; results: OpResult[] }

const SEEN_TTL_MS = 60 * 60 * 1000;
let lastPrune = 0;

/**
 * Apply ops to a scene in one transaction, in arrival order. `ops` is untrusted: every op is validated with
 * OpSchema and gets its own result, so one bad op never fails the others.
 *
 * - put: create or replace. patch: field-level merge (`data` replaced whole, re-validated for the item's kind).
 * - delete: tombstone. put/patch on a tombstone is ignored with error 'deleted'.
 * - an opId that was already applied returns ok without applying again.
 * - kind 'svg': `data.svg` carries raw markup, see SvgData in shared/types.ts.
 * Every applied write bumps the global seq and stamps item.rev (and scene.rev at the end).
 * Throws Error('scene_not_found') if the scene does not exist, RateLimitedError if the scene's token bucket (one token
 * per op, OPS_PER_SECOND refill) cannot pay for the whole call: nothing is applied then.
 */
export function applyOps(sceneId: string, ops: readonly unknown[], opts: ApplyOptions): ApplyResult {
  if (!getScene(sceneId)) throw new Error('scene_not_found');
  const waitMs = takeTokens(sceneId, ops.length);
  if (waitMs > 0) throw new RateLimitedError(waitMs);
  const out = transaction(() => {
    const now = Date.now();
    purgeTombstones(now);
    if (now - lastPrune > 5 * 60_000) {
      lastPrune = now;
      q.pruneSeen.run(now - SEEN_TTL_MS);
    }
    const results: OpResult[] = [];
    let lastRev = 0;
    for (const raw of ops) {
      const parsed = OpSchema.safeParse(raw);
      if (!parsed.success) {
        const rawId = (raw as { opId?: unknown } | null)?.opId;
        const first = parsed.error.issues[0];
        results.push({
          opId: typeof rawId === 'string' ? rawId : '',
          ok: false,
          error: `invalid: ${first?.path.join('.') || 'op'} ${first?.message ?? ''}`.trim(),
        });
        continue;
      }
      const op = parsed.data;
      const seenKey = `${sceneId}:${op.opId}`;
      if (q.seen.get(seenKey)) {
        results.push({ opId: op.opId, ok: true });
        continue;
      }
      let r: Omit<OpResult, 'opId'> & { rev?: number };
      if (op.type === 'put') r = doPut(sceneId, op.item);
      else if (op.type === 'patch') r = doPatch(sceneId, op.id, op.fields);
      else r = doDelete(sceneId, op.id);
      if (r.ok) {
        q.markSeen.run(seenKey, now);
        if (r.rev) lastRev = r.rev;
      }
      const { rev: _rev, ...rest } = r;
      results.push({ opId: op.opId, ...rest });
    }
    if (lastRev) q.setSceneRev.run(lastRev, sceneId);
    return { rev: (q.scene.get(sceneId) as unknown as SceneRow).rev, results };
  });
  if (opts.source === 'mcp') touchAgent(sceneId);
  return out;
}

type Step = { ok: boolean; error?: string; svgRev?: number; warnings?: string[]; rev?: number };
const fail = (error: string): Step => ({ ok: false, error });

const countLive = (sceneId: string) => (q.liveCount.get(sceneId) as { n: number }).n;

/**
 * Handles `data.svg` of an svg item that already passed ItemSchema. Returns the data to store (no `svg`) plus the
 * sanitised body to write once the rev is known, or an error.
 */
function prepareSvg(
  sceneId: string,
  item: Item,
  existing: ItemRow | undefined,
): { error: string } | { item: Item; body?: string; warnings?: string[] } {
  if (item.kind !== 'svg') return { item };
  const { svg, ...rest } = item.data;
  const prevRev = existing?.kind === 'svg' ? (JSON.parse(existing.data) as { svgRev?: number }).svgRev : undefined;
  if (svg === undefined) {
    if (prevRev === undefined) return { error: 'invalid: svg markup required (data.svg)' };
    return { item: { ...item, data: { ...rest, svgRev: prevRev } } };
  }
  const res = sanitizeSvg(svg);
  if (!res.ok) return { error: `svg: ${res.errors.join('; ')}` };
  const bytes = Buffer.byteLength(res.svg, 'utf8');
  const total = (q.sceneSvgBytes.get(sceneId) as { n: number }).n;
  const old = prevRev === undefined ? 0 : ((q.svgBytes.get(item.id, prevRev) as { n: number } | undefined)?.n ?? 0);
  if (total - old + bytes > MAX_SVG_BYTES_PER_SCENE) return { error: 'too_much_svg' };
  return { item: { ...item, data: { ...rest } }, body: res.svg, warnings: res.warnings };
}

/** Rejects an item whose stored data would push the scene over MAX_SCENE_DATA_BYTES (a write that does not grow is fine). */
function checkDataBudget(sceneId: string, item: Item, existing: ItemRow | undefined): string | null {
  const bytes = Buffer.byteLength(JSON.stringify(item.data), 'utf8');
  const old = existing && !existing.deleted ? Buffer.byteLength(existing.data, 'utf8') : 0;
  if (bytes <= old) return null;
  const others = (q.sceneDataBytes.get(sceneId, item.id) as { n: number }).n;
  return others + bytes > MAX_SCENE_DATA_BYTES ? 'too_much_data' : null;
}

function writeItem(sceneId: string, item: Item, body: string | undefined, existing: ItemRow | undefined): Step {
  const rev = nextSeq();
  let svgRev: number | undefined;
  if (item.kind === 'svg' && body !== undefined) {
    svgRev = rev;
    item = { ...item, data: { name: item.data.name, svgRev } };
    q.insertSvg.run(item.id, rev, body);
    // Keep the previous picture for clients that have not polled yet, drop older ones.
    const prev = existing?.kind === 'svg' ? (JSON.parse(existing.data) as { svgRev?: number }).svgRev : undefined;
    q.pruneSvgs.run(item.id, rev, prev ?? -1);
  }
  q.upsertItem.run(
    item.id,
    sceneId,
    item.layer,
    item.z,
    item.kind,
    item.x,
    item.y,
    item.w,
    item.h,
    item.rot,
    item.flip ? 1 : 0,
    item.tiltX || null,
    item.tiltY || null,
    JSON.stringify(item.effects),
    JSON.stringify(item.data),
    item.status ?? null,
    rev,
  );
  return { ok: true, rev, ...(svgRev !== undefined ? { svgRev } : {}) };
}

function doPut(sceneId: string, input: Item): Step {
  const existing = q.item.get(input.id) as ItemRow | undefined;
  if (existing && existing.scene_id !== sceneId) return fail('id_taken');
  if (existing?.deleted) return fail('deleted');
  if (!existing && countLive(sceneId) >= MAX_ITEMS_PER_SCENE) return fail('too_many_items');
  if (!existing && (q.rowCount.get(sceneId) as { n: number }).n >= MAX_ITEM_ROWS_PER_SCENE) return fail('too_many_items');
  const prep = prepareSvg(sceneId, input, existing);
  if ('error' in prep) return fail(prep.error);
  const over = checkDataBudget(sceneId, prep.item, existing);
  if (over) return fail(over);
  const r = writeItem(sceneId, prep.item, prep.body, existing);
  return prep.warnings?.length ? { ...r, warnings: prep.warnings } : r;
}

function doPatch(sceneId: string, id: string, fields: Record<string, unknown>): Step {
  const existing = q.item.get(id) as ItemRow | undefined;
  if (!existing || existing.scene_id !== sceneId) return fail('not_found');
  if (existing.deleted) return fail('deleted');
  const cur = rowToItem(existing);
  const merged = ItemSchema.safeParse({ ...cur, ...fields, id: cur.id, kind: cur.kind });
  if (!merged.success) {
    const first = merged.error.issues[0];
    return fail(`invalid: ${first?.path.join('.') ?? ''} ${first?.message ?? ''}`.trim());
  }
  const prep = prepareSvg(sceneId, merged.data, existing);
  if ('error' in prep) return fail(prep.error);
  const over = checkDataBudget(sceneId, prep.item, existing);
  if (over) return fail(over);
  const r = writeItem(sceneId, prep.item, prep.body, existing);
  return prep.warnings?.length ? { ...r, warnings: prep.warnings } : r;
}

function doDelete(sceneId: string, id: string): Step {
  const existing = q.item.get(id) as ItemRow | undefined;
  if (!existing || existing.scene_id !== sceneId) return fail('not_found');
  if (existing.deleted) return { ok: true }; // already gone: idempotent
  const rev = nextSeq();
  q.tombstone.run(rev, Date.now(), id);
  return { ok: true, rev };
}

// Status changes of one item: at most STATUS_CHANGES_PER_WINDOW per STATUS_WINDOW_MS. A change over the limit is not
// lost: the newest one is applied when the window has room again.
const statusLog = new Map<string, number[]>();
const statusDeferred = new Map<string, ReturnType<typeof setTimeout>>();

function statusSlot(itemId: string, now: number): number {
  const log = (statusLog.get(itemId) ?? []).filter((t) => now - t < STATUS_WINDOW_MS);
  if (log.length >= STATUS_CHANGES_PER_WINDOW) {
    statusLog.set(itemId, log);
    return STATUS_WINDOW_MS - (now - log[0]) + 50; // ms until a slot frees up
  }
  log.push(now);
  statusLog.set(itemId, log);
  return 0;
}

/**
 * Changes a code/tixy item's runtime status. Bumps seq (so editors see it) only if it really changed, at most twice per
 * 5 s per item (later changes are deferred, newest wins), and never while voting is open/revealed (nobody edits then and
 * the wall does not show statuses; a status write would wake every poller for nothing).
 * Returns false if the item does not exist in that scene.
 */
export function setItemStatus(sceneId: string, itemId: string, status: string | null): boolean {
  const row = q.item.get(itemId) as ItemRow | undefined;
  if (!row || row.scene_id !== sceneId || row.deleted) return false;
  if ((row.status ?? null) === (status || null)) {
    clearTimeout(statusDeferred.get(itemId));
    statusDeferred.delete(itemId);
    return true;
  }
  if (!editingOpen()) return true; // dropped on purpose
  const wait = statusSlot(itemId, Date.now());
  if (wait > 0) {
    clearTimeout(statusDeferred.get(itemId));
    statusDeferred.set(
      itemId,
      setTimeout(() => {
        statusDeferred.delete(itemId);
        setItemStatus(sceneId, itemId, status);
      }, wait),
    );
    return true;
  }
  clearTimeout(statusDeferred.get(itemId));
  statusDeferred.delete(itemId);
  transaction(() => {
    const rev = nextSeq();
    db.prepare(`UPDATE items SET status = ?, rev = ? WHERE id = ?`).run(status || null, rev, itemId);
    q.setSceneRev.run(rev, sceneId);
  });
  if (statusLog.size > 2000) for (const [k, v] of statusLog) if (Date.now() - (v[v.length - 1] ?? 0) > STATUS_WINDOW_MS) statusLog.delete(k);
  return true;
}
