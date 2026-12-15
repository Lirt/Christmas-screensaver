import { SANDBOX } from '@shared';
import { STATUS_CRASHED, clearSuspect, isSuspect, startCrashGuard } from './crashGuard';
import { STATUS_ENDLESS_LOOP, type HostToWorker, type SandboxKind, type WorkerToHost } from './protocol';

/**
 * Page-wide pool of sandbox workers. Every `<Stage>` has a SandboxHost (a light client), all hosts share a few workers
 * instead of one worker (V8 isolate, frame loop, watchdog timer) per stage. The wall shows 15+ stages at once.
 *
 * - Workers are created lazily: a new one only when every existing worker already holds GROW_AT attachments and the
 *   cap is not reached (cap = min(3, cores - 2), 2 on touch devices). An editor with two code items stays on one.
 * - An attachment is one canvas of one item in one stage. Its id is unique, because the same item can be on screen in
 *   two stages (tile and focus view, tour, podium).
 * - Watchdog: a worker without heartbeat for SANDBOX.watchdogMs is terminated. The item that was running (the worker
 *   posts `busy` before user code) is the culprit: it is remembered as hung by (item id, code signature) for ALL stages
 *   until it is edited. Every other attachment of that worker gets `poolDead(att, false)` and must attach again with a
 *   fresh canvas (a new or another worker).
 * - Empty extra workers are terminated after IDLE_MS, the last one stays (a fresh stage then starts without spawning).
 * - Crash guard (crashGuard.ts): items whose code made the last page crash (out of memory) are blocked like hung ones.
 */

const WORKER_URL = '/sandbox.js';
const WATCHDOG_TICK_MS = 250;
const GROW_AT = 3;
const IDLE_MS = 20_000;

export interface PoolClient {
  /** Status posted by the worker (or the pool, e.g. endless loop). `att` identifies the canvas. */
  poolStatus(att: Attachment, status: string): void;
  /**
   * The worker of this attachment is gone, so is the canvas. `culprit`: it hung the worker (status is already
   * `paused: endless loop?`). Otherwise the client must create a fresh canvas and attach again.
   */
  poolDead(att: Attachment, culprit: boolean): void;
  /** Frames mode: a finished frame. The client owns the bitmap (must close it) and must `ack` the attachment. */
  poolFrame(att: Attachment, bitmap: ImageBitmap): void;
  /** Pixels mode: a finished frame. The client must `ack` the attachment and hand `buffer` back with it. */
  poolPixels(att: Attachment, buffer: ArrayBuffer, width: number, height: number): void;
}

export interface Attachment {
  readonly id: string;
  readonly itemId: string;
  readonly kind: SandboxKind;
  /** Signature of the code (kept in sync by the client on `update`). */
  sig: string;
  readonly client: PoolClient;
  slot: Slot | null;
}

interface Slot {
  worker: Worker;
  ready: boolean;
  lastBeat: number;
  lastBusy: Attachment | null;
  atts: Set<Attachment>;
  idleTimer: ReturnType<typeof setTimeout> | null;
  dead: boolean;
}

function maxWorkers(): number {
  const cores = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4;
  const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  return Math.max(1, Math.min(touch ? 2 : 3, cores - 2));
}

export class SandboxPool {
  private slots: Slot[] = [];
  private atts = new Map<string, Attachment>();
  /** item id -> signature of code that killed a worker. Cleared by editing the item. */
  private hung = new Map<string, string>();
  private restarts: number[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastCheck = 0;
  private hidden = false;
  private seq = 0;
  private readonly max = maxWorkers();
  private readonly touchGuard = startCrashGuard(() => this.atts.values());

  constructor() {
    if (typeof document !== 'undefined') {
      this.hidden = document.hidden;
      document.addEventListener('visibilitychange', this.onVisibility);
    }
  }

  /** Number of live workers (debug / measurements). */
  get workerCount(): number {
    return this.slots.length;
  }

  isHung(itemId: string, sig: string): boolean {
    return this.hung.get(itemId) === sig;
  }

  /** Why this code must not run (it hung a worker, or crashed the last page), or null. */
  blockedStatus(itemId: string, sig: string): string | null {
    return this.isHung(itemId, sig) ? STATUS_ENDLESS_LOOP : isSuspect(itemId, sig) ? STATUS_CRASHED : null;
  }

  clearHung(itemId: string): void {
    this.hung.delete(itemId);
    clearSuspect(itemId);
  }

  /** Puts the item on the least loaded worker. `msg.canvas` (canvas mode) is transferred. */
  attach(client: PoolClient, itemId: string, sig: string, msg: Omit<Extract<HostToWorker, { type: 'add' }>, 'id'>): Attachment {
    const att: Attachment = { id: `a${++this.seq}`, itemId, kind: msg.kind, sig, client, slot: null };
    const slot = this.pickSlot();
    if (slot.idleTimer) {
      clearTimeout(slot.idleTimer);
      slot.idleTimer = null;
    }
    att.slot = slot;
    slot.atts.add(att);
    this.atts.set(att.id, att);
    this.touchGuard();
    slot.worker.postMessage({ ...msg, id: att.id }, msg.canvas ? [msg.canvas] : []);
    return att;
  }

  send(att: Attachment, msg: HostToWorker, transfer: Transferable[] = []): void {
    if (msg.type === 'update') this.touchGuard();
    att.slot?.worker.postMessage(msg, transfer);
  }

  detach(att: Attachment): void {
    const slot = att.slot;
    this.atts.delete(att.id);
    this.touchGuard();
    if (!slot || slot.dead) return;
    att.slot = null;
    slot.atts.delete(att);
    if (slot.lastBusy === att) slot.lastBusy = null;
    slot.worker.postMessage({ type: 'remove', id: att.id } satisfies HostToWorker);
    if (slot.atts.size === 0 && this.slots.length > 1 && !slot.idleTimer) {
      slot.idleTimer = setTimeout(() => {
        slot.idleTimer = null;
        if (slot.atts.size === 0 && this.slots.length > 1) this.stopSlot(slot);
      }, IDLE_MS);
    }
  }

  // ---- internals ----

  private pickSlot(): Slot {
    let best: Slot | null = null;
    for (const s of this.slots) if (!best || s.atts.size < best.atts.size) best = s;
    if (!best || (best.atts.size >= GROW_AT && this.slots.length < this.max)) best = this.startSlot();
    return best;
  }

  private startSlot(): Slot {
    const worker = new Worker(WORKER_URL);
    const slot: Slot = {
      worker,
      ready: false,
      lastBeat: performance.now(),
      lastBusy: null,
      atts: new Set(),
      idleTimer: null,
      dead: false,
    };
    this.slots.push(slot);
    worker.onmessage = (ev: MessageEvent<WorkerToHost>) => {
      if (slot.dead) return;
      const msg = ev.data;
      switch (msg.type) {
        case 'ready':
          slot.ready = true;
          slot.lastBeat = performance.now();
          break;
        case 'heartbeat':
          slot.lastBeat = performance.now();
          break;
        case 'busy':
          slot.lastBusy = this.atts.get(msg.id) ?? null;
          break;
        case 'frame': {
          const att = this.atts.get(msg.id);
          if (att && att.slot === slot) att.client.poolFrame(att, msg.bitmap);
          else msg.bitmap.close();
          break;
        }
        case 'pixels': {
          const att = this.atts.get(msg.id);
          if (att && att.slot === slot) att.client.poolPixels(att, msg.buffer, msg.width, msg.height);
          break;
        }
        case 'status': {
          const att = this.atts.get(msg.id);
          if (att && att.slot === slot) att.client.poolStatus(att, msg.status);
          break;
        }
      }
    };
    worker.onerror = (ev) => {
      if (slot.dead) return;
      ev.preventDefault();
      if (!slot.ready) {
        // The script itself failed to load or start: nothing will run.
        for (const att of slot.atts) att.client.poolStatus(att, 'error: sandbox could not start');
      }
    };
    if (this.hidden) worker.postMessage({ type: 'pause' } satisfies HostToWorker);
    if (!this.timer) {
      this.lastCheck = performance.now();
      this.timer = setInterval(() => this.watchdog(), WATCHDOG_TICK_MS);
    }
    return slot;
  }

  private stopSlot(slot: Slot): void {
    slot.dead = true;
    slot.worker.terminate();
    if (slot.idleTimer) clearTimeout(slot.idleTimer);
    slot.idleTimer = null;
    this.slots = this.slots.filter((s) => s !== slot);
    if (this.slots.length === 0 && this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private onVisibility = (): void => {
    this.hidden = document.hidden;
    const now = performance.now();
    this.lastCheck = now;
    for (const s of this.slots) {
      s.lastBeat = now;
      s.worker.postMessage({ type: this.hidden ? 'pause' : 'resume' } satisfies HostToWorker);
    }
  };

  private watchdog(): void {
    const now = performance.now();
    const late = now - this.lastCheck > WATCHDOG_TICK_MS * 3; // the main thread itself was blocked: not the worker's fault
    this.lastCheck = now;
    if (late) for (const s of this.slots) s.lastBeat = now;
    if (this.hidden) return;
    for (const slot of this.slots.slice()) {
      if (!slot.ready || slot.atts.size === 0 || slot.dead) continue;
      if (now - slot.lastBeat > SANDBOX.watchdogMs) this.restartAfterHang(slot);
    }
  }

  private restartAfterHang(slot: Slot): void {
    const now = performance.now();
    this.restarts = this.restarts.filter((t) => now - t < 10_000);
    this.restarts.push(now);
    const culprit = slot.lastBusy && slot.atts.has(slot.lastBusy) ? slot.lastBusy : null;
    const repeated = this.restarts.length >= 3; // hangs again and again and we cannot tell who: give up on everything
    const victims = [...slot.atts];
    this.stopSlot(slot);
    // Mark first, notify after: the clients react synchronously (new canvas, attach again).
    const guilty = new Set<Attachment>();
    for (const att of victims) {
      this.atts.delete(att.id);
      att.slot = null;
      const isGuilty = culprit ? att === culprit : att.kind === 'code' || repeated;
      if (isGuilty) {
        guilty.add(att);
        this.hung.set(att.itemId, att.sig);
      }
    }
    for (const att of victims) {
      if (guilty.has(att)) {
        att.client.poolStatus(att, STATUS_ENDLESS_LOOP);
        att.client.poolDead(att, true);
      }
    }
    for (const att of victims) if (!guilty.has(att)) att.client.poolDead(att, false);
  }
}

let pool: SandboxPool | null = null;

/** The page-wide pool (created on first use). */
export function getSandboxPool(): SandboxPool {
  if (!pool) {
    pool = new SandboxPool();
    // Handy in the console / measurements: `__sandboxPool.workerCount`.
    if (typeof window !== 'undefined') (window as unknown as { __sandboxPool?: SandboxPool }).__sandboxPool = pool;
  }
  return pool;
}
