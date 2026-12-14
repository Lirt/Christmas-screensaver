// Sync client for the open scene (docs/spec/architecture.md).
//
// visible items = serverItems  +  settling ops (acked, not yet seen in a poll)  +  outbox ops (not acked)
//                 + drag preview (never sent)
//
// The outbox lives in localStorage per scene, so a reload or a dead battery loses nothing.
import { create } from 'zustand';
import { nanoid } from 'nanoid';
import {
  EDITOR_POLL_MS,
  FLUSH_DEBOUNCE_MS,
  MAX_OPS_PER_REQUEST,
  type Item,
  type ItemPatch,
  type Op,
  type Scene,
  type ScenePollResponse,
  type VoteState,
} from '@shared';
import { useSession } from '../session';
import { api, ApiError } from './api';
import { applyOps, keepIdentity, type ItemMap } from './merge';

export type SyncStatus = 'saved' | 'saving' | 'offline' | 'paused';

/** An op as given to applyLocal: opId is optional (one is assigned). */
export type LocalOp = Op extends infer O ? (O extends Op ? Omit<O, 'opId'> & { opId?: string } : never) : never;

/**
 * Raw SVG markup travels in an op as a transient `data.svg` field next to `name` and `svgRev` (svgRev 0 = not stored
 * yet). The server sanitises it, stores it in `svgs` and replaces it with a real `svgRev`.
 */
export const SVG_MARKUP_FIELD = 'svg';

export interface SceneSyncState {
  sceneId: string | null;
  key: string | null;
  scene: Scene | null;
  /** First poll answered. */
  loaded: boolean;
  /** Visible items (server + pending ops + drag preview). */
  items: ItemMap;
  /** Authoritative items as last polled. */
  serverItems: ItemMap;
  /** Last server rev seen (the `since` for the next poll). */
  rev: number;
  voteState: VoteState;
  agentAt: number | null;
  status: SyncStatus;
  /** Ops kept on this device, not yet acknowledged by the server. */
  pendingCount: number;
  /** Last error worth showing or logging (e.g. a rejected op). */
  lastError: string | null;
  /** itemId -> blob: URL of SVG markup not yet stored on the server. */
  localSvgPreview: Record<string, string>;
  dragPreview: Record<string, ItemPatch>;
}

const initial: SceneSyncState = {
  sceneId: null,
  key: null,
  scene: null,
  loaded: false,
  items: {},
  serverItems: {},
  rev: 0,
  voteState: 'closed',
  agentAt: null,
  status: 'saved',
  pendingCount: 0,
  lastError: null,
  localSvgPreview: {},
  dragPreview: {},
};

export const useSceneStore = create<SceneSyncState>()(() => ({ ...initial }));

// ---------- non-reactive session state ----------

interface Settling {
  op: Op;
  /** Server rev after the op was applied: a poll answering with rev >= this includes it. */
  rev: number;
}

interface Session {
  id: number;
  sceneId: string;
  key: string;
  outbox: Op[];
  settling: Settling[];
  deleted: Set<string>;
  baseItems: ItemMap;
  netDown: boolean;
  inFlight: boolean;
  flushAgain: boolean;
  /** Send one op per request after a whole batch was rejected (find the bad op). */
  singleMode: boolean;
  backoffMs: number;
  flushTimer: ReturnType<typeof setTimeout> | null;
  pollTimer: ReturnType<typeof setTimeout> | null;
  polling: boolean;
  /** The server says this scene does not exist or the key is wrong (403/404): stop retrying until a poll works again. */
  gone: boolean;
  pollAbort: AbortController | null;
  cacheAt: number;
  cacheTimer: ReturnType<typeof setTimeout> | null;
  cleanup: () => void;
}

let session: Session | null = null;
let sessionCounter = 0;

const GONE_MESSAGE = 'This scene is not on the server (or the key is wrong). Your changes are kept on this device.';

/** 404 not_found from a scene route: the organisers removed the scene. */
const isRemoved = (err: ApiError) => err.status === 404 && err.code === 'not_found';

/** The scene is gone for good: close it, drop what this device kept for it, send the phone back to the join screen. */
function sceneRemoved(s: Session): void {
  const id = s.sceneId;
  closeScene();
  forgetSceneLocal(id);
  useSession.getState().sceneRemoved();
}

const outboxKey = (sceneId: string) => `xmas.outbox.${sceneId}`;

function loadOutbox(sceneId: string): Op[] {
  try {
    const raw = localStorage.getItem(outboxKey(sceneId));
    const ops = raw ? (JSON.parse(raw) as Op[]) : [];
    return Array.isArray(ops) ? ops.filter((o) => o && typeof o.opId === 'string' && typeof o.type === 'string') : [];
  } catch {
    return [];
  }
}

function saveOutbox(s: Session) {
  try {
    if (s.outbox.length) localStorage.setItem(outboxKey(s.sceneId), JSON.stringify(s.outbox));
    else localStorage.removeItem(outboxKey(s.sceneId));
  } catch (e) {
    // Quota full (big SVGs): keep going in memory.
    console.warn('[sync] could not persist outbox', e);
  }
}

// ---------- offline scene cache ----------
// The last server copy per scene, so reopening a scene offline (or on a bad network) shows it at once. The first poll
// then asks `since=<cached rev>`; deletes made while away come back as `deleted` ids (tombstones) and are applied.

const cacheKey = (sceneId: string) => `xmas.scene.${sceneId}`;
const CACHE_MAX_CHARS = 2_000_000;
const CACHE_THROTTLE_MS = 3000;

interface SceneCache { scene: Scene; serverItems: ItemMap; rev: number; voteState: VoteState }

function loadCache(sceneId: string): SceneCache | null {
  try {
    const raw = localStorage.getItem(cacheKey(sceneId));
    const c = raw ? (JSON.parse(raw) as Partial<SceneCache>) : null;
    if (!c || !c.scene || c.scene.id !== sceneId || !c.serverItems || typeof c.rev !== 'number' || c.rev <= 0) return null;
    return c as SceneCache;
  } catch {
    return null;
  }
}

function saveCache(s: Session) {
  if (s.cacheTimer) {
    clearTimeout(s.cacheTimer);
    s.cacheTimer = null;
  }
  s.cacheAt = Date.now();
  const st = useSceneStore.getState();
  if (st.sceneId !== s.sceneId || !st.loaded || !st.scene) return;
  try {
    const json = JSON.stringify({ scene: st.scene, serverItems: st.serverItems, rev: st.rev, voteState: st.voteState });
    if (json.length > CACHE_MAX_CHARS) localStorage.removeItem(cacheKey(s.sceneId));
    else localStorage.setItem(cacheKey(s.sceneId), json);
  } catch (e) {
    console.warn('[sync] could not persist scene cache', e);
  }
}

/** At most one write per CACHE_THROTTLE_MS (a trailing write is scheduled). */
function scheduleCacheSave(s: Session) {
  if (s.cacheTimer) return;
  const wait = Math.max(0, s.cacheAt + CACHE_THROTTLE_MS - Date.now());
  s.cacheTimer = setTimeout(() => {
    s.cacheTimer = null;
    if (session === s) saveCache(s);
  }, wait);
}

function deriveStatus(s: Session, voteState: VoteState): SyncStatus {
  if (voteState !== 'closed') return 'paused';
  if (s.netDown || s.gone) return 'offline';
  if (s.outbox.length || s.inFlight) return 'saving';
  return 'saved';
}

function svgMarkupOf(op: Op): string | null {
  const data = op.type === 'put' ? op.item.data : op.type === 'patch' ? op.fields.data : undefined;
  const v = data && (data as unknown as Record<string, unknown>)[SVG_MARKUP_FIELD];
  return typeof v === 'string' ? v : null;
}

/** Recomputes visible items, status and svg previews from the session. */
function recompute(s: Session, extra: Partial<SceneSyncState> = {}) {
  if (session !== s) return;
  const st = { ...useSceneStore.getState(), ...extra };
  const pending = [...s.settling.map((x) => x.op), ...s.outbox];
  const merged = applyOps(st.serverItems, pending, s.deleted);
  s.baseItems = keepIdentity(merged, s.baseItems);
  const items = withPreview(s.baseItems, st.dragPreview);

  // Local svg previews: exactly while an unacked/settling op still carries markup for the item.
  const wanted = new Map<string, string>();
  for (const op of pending) {
    const m = svgMarkupOf(op);
    if (m != null) wanted.set(op.type === 'put' ? op.item.id : (op as { id: string }).id, m);
  }
  let previews = st.localSvgPreview;
  const next: Record<string, string> = {};
  let changed = false;
  for (const [id, url] of Object.entries(previews)) {
    if (wanted.get(id) === previewMarkup.get(url)) next[id] = url;
    else {
      URL.revokeObjectURL(url);
      previewMarkup.delete(url);
      changed = true;
    }
  }
  for (const [id, markup] of wanted) {
    if (next[id]) continue;
    const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml' }));
    previewMarkup.set(url, markup);
    next[id] = url;
    changed = true;
  }
  if (changed) previews = next;

  useSceneStore.setState({
    ...extra,
    items,
    localSvgPreview: previews,
    pendingCount: s.outbox.length,
    status: deriveStatus(s, st.voteState),
  });
}

const previewMarkup = new Map<string, string>();

function withPreview(base: ItemMap, preview: Record<string, ItemPatch>): ItemMap {
  const ids = Object.keys(preview);
  if (!ids.length) return base;
  const out = { ...base };
  for (const id of ids) if (out[id]) out[id] = { ...out[id], ...preview[id] } as Item;
  return out;
}

/** After the server stored svg markup: drop the markup from the op and use the server's svgRev (if it said). */
function withServerSvgRev(op: Op, svgRev: number | undefined): Op {
  if (svgRev == null || svgMarkupOf(op) == null) return op;
  const strip = (data: Item['data']) => {
    const { [SVG_MARKUP_FIELD]: _drop, ...rest } = data as unknown as Record<string, unknown>;
    void _drop;
    return { ...rest, svgRev } as unknown as Item['data'];
  };
  if (op.type === 'put') return { ...op, item: { ...op.item, data: strip(op.item.data) } as Item };
  if (op.type === 'patch' && op.fields.data) return { ...op, fields: { ...op.fields, data: strip(op.fields.data) } };
  return op;
}

// ---------- flushing ----------

function scheduleFlush(s: Session, ms: number) {
  if (s.flushTimer) clearTimeout(s.flushTimer);
  s.flushTimer = setTimeout(() => {
    s.flushTimer = null;
    void flush(s);
  }, ms);
}

async function flush(s: Session): Promise<void> {
  if (session !== s) return;
  if (s.inFlight) {
    s.flushAgain = true;
    return;
  }
  if (!s.outbox.length || s.gone) {
    recompute(s); // nothing to send, or the scene is gone: a successful poll restarts the flush
    return;
  }
  if (useSceneStore.getState().voteState !== 'closed') {
    recompute(s); // paused: keep ops, a poll showing 'closed' restarts the flush
    return;
  }
  if (s.flushTimer) {
    clearTimeout(s.flushTimer);
    s.flushTimer = null;
  }
  const batch = s.outbox.slice(0, s.singleMode ? 1 : MAX_OPS_PER_REQUEST);
  s.inFlight = true;
  // `inFlight` must never stay set, whatever happens: release() is idempotent and also runs in `finally`.
  let released = false;
  const release = () => {
    if (!released) {
      released = true;
      s.inFlight = false;
    }
  };
  recompute(s);
  try {
    const res = await api.postOps(s.sceneId, s.key, batch);
    if (session !== s) return;
    s.netDown = false;
    s.backoffMs = 0;
    const results = new Map(res.results.map((r) => [r.opId, r]));
    const acked = new Set<string>();
    let lastError: string | null = null;
    for (const op of batch) {
      const r = results.get(op.opId);
      if (!r) continue; // not processed (should not happen): resend next time
      acked.add(op.opId);
      if (r.ok) s.settling.push({ op: withServerSvgRev(op, r.svgRev), rev: res.rev });
      else {
        lastError = `${op.type} rejected: ${r.error ?? 'unknown'}`;
        console.warn('[sync] op rejected, dropped', op, r.error);
      }
    }
    s.outbox = s.outbox.filter((o) => !acked.has(o.opId));
    if (s.singleMode && acked.size) s.singleMode = s.outbox.length > 0 && s.singleMode;
    saveOutbox(s);
    release();
    recompute(s, lastError ? { lastError } : {});
    if (s.outbox.length) void flush(s);
  } catch (e) {
    release();
    if (session !== s) return;
    const err = e instanceof ApiError ? e : new ApiError(0, null, String(e));
    if (err.status === 423) {
      // Voting: keep everything, the poll loop restarts us when editing reopens.
      recompute(s, { voteState: useSceneStore.getState().voteState === 'closed' ? 'open' : useSceneStore.getState().voteState });
    } else if (isRemoved(err)) {
      sceneRemoved(s);
    } else if (err.status === 403 || err.status === 404) {
      // Wrong key or the scene is gone: retrying cannot help. Keep the ops on the device, say so, wait for a poll.
      s.gone = true;
      recompute(s, { lastError: GONE_MESSAGE });
    } else if (err.status === 429) {
      recompute(s);
      scheduleFlush(s, Math.max(1000, retryAfterMs(err)));
    } else if (err.status === 400 || err.status === 413 || err.status === 422) {
      if (batch.length > 1) {
        s.singleMode = true; // find the bad op
        void flush(s);
      } else {
        console.warn('[sync] op rejected by server, dropped', batch[0], err.body);
        s.outbox = s.outbox.filter((o) => o.opId !== batch[0].opId);
        saveOutbox(s);
        recompute(s, { lastError: `rejected: ${err.message}` });
        void flush(s);
      }
    } else {
      // Network, 5xx, or auth/scene trouble: keep ops, retry with backoff.
      s.netDown = true;
      s.backoffMs = Math.min(30_000, s.backoffMs ? s.backoffMs * 2 : 2000);
      recompute(s, { lastError: err.message });
      scheduleFlush(s, s.backoffMs);
    }
  } finally {
    release();
  }
  if (session === s && s.flushAgain) {
    s.flushAgain = false;
    if (s.outbox.length && !s.inFlight) scheduleFlush(s, FLUSH_DEBOUNCE_MS);
  }
}

function retryAfterMs(err: ApiError): number {
  const v = (err.body as { retryAfterMs?: unknown } | null)?.retryAfterMs;
  return typeof v === 'number' && v > 0 && v < 60_000 ? v : 0;
}

// ---------- polling ----------

function schedulePoll(s: Session, ms: number) {
  if (s.pollTimer) clearTimeout(s.pollTimer);
  s.pollTimer = setTimeout(() => {
    s.pollTimer = null;
    void poll(s);
  }, ms);
}

async function poll(s: Session): Promise<void> {
  if (session !== s || s.polling) return;
  if (typeof document !== 'undefined' && document.hidden) return; // resumed on visibilitychange
  s.polling = true;
  s.pollAbort = new AbortController();
  const since = useSceneStore.getState().loaded ? useSceneStore.getState().rev : 0;
  try {
    const res = await api.pollScene(s.sceneId, s.key, since, s.pollAbort.signal);
    if (session !== s) return;
    if (since > 0 && res.rev < since) {
      // The server is behind our cache (e.g. its DB was wiped): drop the cache and refetch everything.
      try { localStorage.removeItem(cacheKey(s.sceneId)); } catch { /* ignore */ }
      useSceneStore.setState({ loaded: false, rev: 0, serverItems: {} });
      recompute(s);
      return; // the next poll (finally) asks since=0
    }
    applyPoll(s, res, since === 0);
  } catch (e) {
    if (session !== s) return;
    const err = e instanceof ApiError ? e : new ApiError(0, null, String(e));
    if (err.status === 0 || err.status >= 500) {
      if (!s.pollAbort?.signal.aborted) {
        s.netDown = true;
        recompute(s);
      }
    } else if (isRemoved(err)) {
      sceneRemoved(s);
    } else if (err.status === 403 || err.status === 404) {
      s.gone = true; // stop polling (see finally); a visibility/online event tries once more
      recompute(s, { lastError: GONE_MESSAGE });
    } else {
      recompute(s, { lastError: err.message });
    }
  } finally {
    s.polling = false;
    s.pollAbort = null;
    if (session === s && !s.gone) schedulePoll(s, EDITOR_POLL_MS);
  }
}

function applyPoll(s: Session, res: ScenePollResponse, full: boolean) {
  const st = useSceneStore.getState();
  let serverItems: ItemMap;
  if (full) {
    serverItems = {};
    for (const it of res.items) serverItems[it.id] = it;
  } else {
    serverItems = { ...st.serverItems };
    for (const it of res.items) serverItems[it.id] = it;
  }
  for (const id of res.deleted) {
    delete serverItems[id];
    s.deleted.add(id);
  }
  s.settling = s.settling.filter((x) => x.rev > res.rev);
  const wasDown = s.netDown || s.gone;
  s.netDown = false;
  s.gone = false;
  const reopened = st.voteState !== 'closed' && res.voteState === 'closed';
  recompute(s, {
    serverItems,
    scene: res.scene,
    rev: res.rev,
    voteState: res.voteState,
    agentAt: res.scene.agentAt,
    loaded: true,
  });
  scheduleCacheSave(s);
  if (s.outbox.length && (wasDown || reopened || (full && !s.inFlight && !s.flushTimer))) {
    s.backoffMs = 0;
    void flush(s);
  }
}

// ---------- public API ----------

/** Opens a scene: loads the outbox, starts polling (first poll since=0). Re-opening the same scene is a no-op. */
export function openScene({ sceneId, key }: { sceneId: string; key: string }): void {
  if (session && session.sceneId === sceneId && session.key === key) return;
  closeScene();
  const s: Session = {
    id: ++sessionCounter,
    sceneId,
    key,
    outbox: loadOutbox(sceneId),
    settling: [],
    deleted: new Set(),
    baseItems: {},
    netDown: false,
    inFlight: false,
    flushAgain: false,
    singleMode: false,
    backoffMs: 0,
    flushTimer: null,
    pollTimer: null,
    polling: false,
    gone: false,
    pollAbort: null,
    cacheAt: 0,
    cacheTimer: null,
    cleanup: () => {},
  };
  session = s;

  const onVisible = () => {
    if (document.hidden) return;
    void poll(s);
    if (s.outbox.length) void flush(s);
  };
  const onOnline = () => {
    s.backoffMs = 0;
    void poll(s);
    if (s.outbox.length) void flush(s);
  };
  const onPageHide = () => {
    saveOutbox(s);
    saveCache(s);
  };
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('online', onOnline);
  window.addEventListener('pagehide', onPageHide);
  s.cleanup = () => {
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('online', onOnline);
    window.removeEventListener('pagehide', onPageHide);
  };

  const cached = loadCache(sceneId);
  useSceneStore.setState({
    ...initial,
    sceneId,
    key,
    ...(cached
      ? { scene: cached.scene, serverItems: cached.serverItems, rev: cached.rev, voteState: cached.voteState, agentAt: cached.scene.agentAt ?? null, loaded: true }
      : {}),
  });
  recompute(s);
  void poll(s);
}

/** Stops polling and forgets the open scene (the outbox stays in localStorage). */
export function closeScene(): void {
  const s = session;
  if (!s) return;
  saveOutbox(s);
  saveCache(s);
  s.cleanup();
  if (s.cacheTimer) clearTimeout(s.cacheTimer);
  if (s.flushTimer) clearTimeout(s.flushTimer);
  if (s.pollTimer) clearTimeout(s.pollTimer);
  s.pollAbort?.abort();
  session = null;
  for (const url of Object.values(useSceneStore.getState().localSvgPreview)) {
    URL.revokeObjectURL(url);
    previewMarkup.delete(url);
  }
  useSceneStore.setState({ ...initial });
}

/**
 * Forgets everything this device keeps for a scene (outbox and offline cache). Used after the scene was erased on the
 * server (background change) so stale ops are not replayed and the old items do not flash up. Call with the scene closed.
 */
export function forgetSceneLocal(sceneId: string): void {
  if (session && session.sceneId === sceneId) return; // open: never pull the rug from under the sync loop
  try {
    localStorage.removeItem(outboxKey(sceneId));
    localStorage.removeItem(cacheKey(sceneId));
  } catch { /* ignore */ }
}

/** Applies an op locally right away, queues it in the outbox and schedules a flush. Returns the opId. */
export function applyLocal(op: LocalOp): string {
  const s = session;
  if (!s) throw new Error('applyLocal: no scene open');
  const full = { ...op, opId: op.opId ?? nanoid() } as Op;
  s.outbox.push(full);
  saveOutbox(s);
  recompute(s);
  scheduleFlush(s, FLUSH_DEBOUNCE_MS);
  return full.opId;
}

/** Create or replace an item. For svg items pass the raw markup in `opts.svg` (sent once, previewed locally). */
export function putItem(item: Item, opts?: { svg?: string }): string {
  const it =
    opts?.svg != null && item.kind === 'svg'
      ? ({ ...item, data: { ...item.data, [SVG_MARKUP_FIELD]: opts.svg } } as Item)
      : item;
  return applyLocal({ type: 'put', item: it });
}

/** Field-level change (move, resize, effects...). For new svg markup pass `opts.svg`. */
export function patchItem(id: string, fields: ItemPatch, opts?: { svg?: string }): string {
  let f = fields;
  if (opts?.svg != null) {
    const cur = useSceneStore.getState().items[id];
    const data = (fields.data ?? cur?.data ?? {}) as object;
    f = { ...fields, data: { ...data, [SVG_MARKUP_FIELD]: opts.svg } as unknown as Item['data'] };
  }
  return applyLocal({ type: 'patch', id, fields: f });
}

export function deleteItem(id: string): string {
  setDragPreview(id, null);
  return applyLocal({ type: 'delete', id });
}

/** Flushes the outbox now (the Save button). Resolves when the current batch round-trip is done. */
export async function saveNow(): Promise<void> {
  const s = session;
  if (!s) return;
  s.backoffMs = 0;
  if (s.inFlight) {
    s.flushAgain = true;
    return;
  }
  await flush(s);
}

/** Transient visual override during a drag (never sent). Pass null to clear; then call patchItem once. */
export function setDragPreview(id: string, fields: ItemPatch | null): void {
  const s = session;
  const st = useSceneStore.getState();
  const dragPreview = { ...st.dragPreview };
  if (fields) dragPreview[id] = fields;
  else if (id in dragPreview) delete dragPreview[id];
  else return;
  if (!s) {
    useSceneStore.setState({ dragPreview });
    return;
  }
  useSceneStore.setState({ dragPreview, items: withPreview(s.baseItems, dragPreview) });
}

/** Src for svg items: the local blob preview while the server has no file yet. Use as Stage's resolveSvgSrc. */
export function resolveLocalSvgSrc(item: Item): string | null {
  return useSceneStore.getState().localSvgPreview[item.id] ?? null;
}

/** For tests/devtools: the current outbox. */
export function getOutbox(): readonly Op[] {
  return session?.outbox ?? [];
}
