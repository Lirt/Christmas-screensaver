/**
 * Crash-loop guard for the sandbox (docs/spec/architecture.md, "Sandbox"). The worker limits time, not memory: user
 * code that keeps allocating makes its V8 isolate run out of memory, and Chrome then kills the WHOLE tab ("Aw, Snap").
 * After a reload the same item would run again and crash again. This module makes one crash cost one reload:
 *
 * - While the page is visible and user code is attached, localStorage `xmas.sandbox.running.<page>` lists the running
 *   (item id, code hash, first seen) pairs plus a heartbeat (written on change, coalesced, and every HEARTBEAT_MS).
 *   Hidden page / pagehide / nothing running: the record is marked `clean` (phones kill background tabs without
 *   pagehide; the pool pauses all code while hidden, so a hidden page cannot crash from it).
 * - On start (pool creation) a record that is not clean and younger than CRASH_WINDOW_MS means the last page died while
 *   running code. Its young pairs (first seen in this browser less than YOUNG_MS before the crash; all pairs if none is
 *   young) become suspects in `xmas.sandbox.suspects`: not run, status STATUS_CRASHED, like a hung item. Editing the
 *   item (new code hash) clears it. Suspects expire after SUSPECT_TTL_MS. The wall offers "Run code again".
 *
 * "Young" keeps the blame narrow on a long-running wall: everything that ran fine for minutes is not suspected when a
 * new item kills the tab. Cost: one small localStorage write every 2 s while code runs, nothing per frame.
 */

export const STATUS_CRASHED = 'paused: crashed the page';

const RUNNING_PREFIX = 'xmas.sandbox.running.';
const SUSPECTS_KEY = 'xmas.sandbox.suspects';
const HEARTBEAT_MS = 2_000;
const CRASH_WINDOW_MS = 30 * 60_000;
const YOUNG_MS = 3 * 60_000;
const SUSPECT_TTL_MS = 4 * 3600_000;
const MAX_SUSPECTS = 50;

interface RunningRecord {
  v: 1;
  hb: number;
  clean: boolean;
  /** [item id, code hash, first seen (ms)] */
  pairs: [string, string, number][];
}

export interface Suspect {
  itemId: string;
  hash: string;
  at: number;
}

interface LiveAtt {
  itemId: string;
  sig: string;
}

/** FNV-1a 32 bit, base 36. The signature contains the whole code (KBs): only its hash is stored. */
export function hashSig(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

function storage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function readJson<T>(key: string): T | null {
  try {
    const raw = storage()?.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    storage()?.setItem(key, JSON.stringify(value));
  } catch {
    // Full or blocked storage: the guard just does nothing.
  }
}

let suspects: Suspect[] = [];
const listeners = new Set<() => void>();

function loadSuspects(): void {
  const now = Date.now();
  const list = readJson<Suspect[]>(SUSPECTS_KEY);
  suspects = Array.isArray(list) ? list.filter((s) => s && typeof s.itemId === 'string' && now - s.at < SUSPECT_TTL_MS) : [];
}

function saveSuspects(): void {
  if (suspects.length) writeJson(SUSPECTS_KEY, suspects);
  else storage()?.removeItem(SUSPECTS_KEY);
  listeners.forEach((l) => l());
}

/** Current suspects (stable array between changes, for useSyncExternalStore). */
export function getSuspects(): readonly Suspect[] {
  return suspects;
}

export function subscribeSuspects(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** Forgets every suspect (the wall's "Run code again"; reload afterwards so the stages attach again). */
export function clearSuspects(): void {
  suspects = [];
  saveSuspects();
}

/** True when this exact code of the item crashed the page before. */
export function isSuspect(itemId: string, sig: string): boolean {
  if (!suspects.length) return false;
  const s = suspects.find((x) => x.itemId === itemId);
  return !!s && s.hash === hashSig(sig);
}

/** The item was edited (other code): it may run again. */
export function clearSuspect(itemId: string): void {
  if (!suspects.some((s) => s.itemId === itemId)) return;
  suspects = suspects.filter((s) => s.itemId !== itemId);
  saveSuspects();
}

/**
 * Starts the guard for this page. `atts` lists the live attachments (read on every write, never copied). Returns
 * `touch`, to call when attachments come, go or change code; it coalesces into one write after the current task.
 */
export function startCrashGuard(atts: () => Iterable<LiveAtt>): () => void {
  if (typeof window === 'undefined' || !storage()) return () => {};
  const key = RUNNING_PREFIX + (location.pathname.split('/')[1] || 'home');
  const since = new Map<string, number>(); // "itemId hash" -> first seen
  const hashes = new WeakMap<LiveAtt, { sig: string; hash: string }>();

  // ---- what the last page left behind ----
  loadSuspects();
  const prev = readJson<RunningRecord>(key);
  if (prev && prev.v === 1 && Array.isArray(prev.pairs)) {
    for (const [id, h, t] of prev.pairs) since.set(`${id} ${h}`, t);
    const now = Date.now();
    if (!prev.clean && now - prev.hb < CRASH_WINDOW_MS && prev.pairs.length) {
      const young = prev.pairs.filter(([, , t]) => prev.hb - t < YOUNG_MS);
      const blamed = young.length ? young : prev.pairs;
      for (const [itemId, hash] of blamed) {
        suspects = suspects.filter((s) => s.itemId !== itemId);
        suspects.push({ itemId, hash, at: now });
      }
      suspects = suspects.slice(-MAX_SUSPECTS);
      saveSuspects();
      writeJson(key, { ...prev, clean: true } satisfies RunningRecord); // blamed once, never again
    }
  }

  // ---- record of this page ----
  let timer: ReturnType<typeof setInterval> | null = null;
  let queued = false;
  let gone = false; // after pagehide: nothing runs any more

  const hashOf = (a: LiveAtt): string => {
    const c = hashes.get(a);
    if (c && c.sig === a.sig) return c.hash;
    const hash = hashSig(a.sig);
    hashes.set(a, { sig: a.sig, hash });
    return hash;
  };

  const write = (): void => {
    queued = false;
    const now = Date.now();
    const pairs: RunningRecord['pairs'] = [];
    const seen = new Set<string>();
    if (!gone && !document.hidden) {
      for (const a of atts()) {
        const hash = hashOf(a);
        const k = `${a.itemId} ${hash}`;
        if (seen.has(k)) continue; // the same item in two stages
        seen.add(k);
        let t = since.get(k);
        if (t === undefined) since.set(k, (t = now));
        pairs.push([a.itemId, hash, t]);
      }
    }
    const clean = pairs.length === 0;
    if (clean) {
      // Keep the "first seen" times of what ran last, so a reload does not make everything young again.
      const last = readJson<RunningRecord>(key);
      if (last?.clean) return;
      writeJson(key, { v: 1, hb: now, clean: true, pairs: last?.pairs ?? [] } satisfies RunningRecord);
      if (timer) clearInterval(timer);
      timer = null;
      return;
    }
    writeJson(key, { v: 1, hb: now, clean: false, pairs } satisfies RunningRecord);
    timer ??= setInterval(write, HEARTBEAT_MS);
  };

  const touch = (): void => {
    if (queued) return;
    queued = true;
    queueMicrotask(write);
  };

  document.addEventListener('visibilitychange', () => write());
  window.addEventListener('pagehide', () => {
    gone = true;
    write();
  });
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) {
      gone = false;
      write();
    }
  });
  return touch;
}
