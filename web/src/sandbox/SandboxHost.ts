import type { CodeItem, TixyItem } from '@shared';
import { SANDBOX } from '@shared';
import { STATUS_ENDLESS_LOOP, type HostToWorker, type WorkerToHost } from './protocol';

export type SandboxItem = CodeItem | TixyItem;

export interface AttachOptions {
  /** Frame cap: e.g. SANDBOX.gridFps (10) in the wall grid, 60 in focus/editor. */
  fps: number;
  /**
   * Max canvas pixels per stage px (default 1). The canvas is also limited to 960x540 px. Can be changed later with
   * `setPixelRatioCap`. A good value is the stage scale times devicePixelRatio.
   */
  pixelRatioCap?: number;
}

export interface SandboxListener {
  /** Deduped: only called when the status of the item changes. */
  onStatus?(status: string): void;
  /**
   * The canvas of this item is dead (the worker was restarted, or the item was edited after it hung). Create a FRESH
   * <canvas> element and call `host.attach()` again. `<SandboxCanvas>` does this for you.
   */
  onReattachNeeded?(): void;
}

export interface SandboxHostOptions {
  /** Called for every item of this host. */
  onStatus?(id: string, status: string): void;
  onReattachNeeded?(id: string): void;
}

interface Rec {
  item: SandboxItem;
  sig: string;
  fps: number;
  cap: number;
  pixelW: number;
  pixelH: number;
  status: string | null;
}

const WORKER_URL = '/sandbox.js';
const WATCHDOG_TICK_MS = 250;

/** What makes the worker recompile or resize: the data and the box. Position, rotation, z... do not. */
function signature(item: SandboxItem): string {
  return `${item.kind}|${item.w}x${item.h}|${JSON.stringify(item.data)}`;
}

/** Canvas size in px for an item box of w x h stage px. */
export function canvasPixels(w: number, h: number, cap = 1): { pixelW: number; pixelH: number } {
  const ratio = Math.min(Math.max(cap, 0.05), SANDBOX.maxCanvasW / Math.max(w, 1), SANDBOX.maxCanvasH / Math.max(h, 1));
  return {
    pixelW: Math.max(1, Math.min(SANDBOX.maxCanvasW, Math.round(w * ratio))),
    pixelH: Math.max(1, Math.min(SANDBOX.maxCanvasH, Math.round(h * ratio))),
  };
}

/**
 * One SandboxHost per scene view (one `<Stage>`). It owns one classic Worker (`/sandbox.js`), created lazily.
 *
 * Canvases can be transferred to the worker only once. So every `attach()` needs a FRESH <canvas> element (React
 * StrictMode, remounts and worker restarts all end up here). `<SandboxCanvas>` creates the element inside an effect
 * and recreates it on `onReattachNeeded`.
 *
 * Watchdog: no heartbeat for SANDBOX.watchdogMs while items are attached -> the worker is terminated. The item that was
 * running at that moment (the worker posts `busy` before running user code) is marked `paused: endless loop?`, every
 * other item is re-attached on a new worker (onReattachNeeded). If the culprit is unknown, all code items are marked
 * paused and only the tixy items are re-attached. Editing the paused item (`update` with other data) clears the state.
 */
export class SandboxHost {
  static get supported(): boolean {
    return (
      typeof Worker !== 'undefined' &&
      typeof HTMLCanvasElement !== 'undefined' &&
      'transferControlToOffscreen' in HTMLCanvasElement.prototype
    );
  }

  private worker: Worker | null = null;
  private ready = false;
  private recs = new Map<string, Rec>();
  private listeners = new Map<string, Set<SandboxListener>>();
  /** id -> signature of code that killed a worker. Survives detach/attach, cleared by editing the item. */
  private hung = new Map<string, string>();
  private lastBeat = 0;
  private lastCheck = 0;
  private lastBusy: string | null = null;
  private restarts: number[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  private hidden = false;

  constructor(private readonly options: SandboxHostOptions = {}) {}

  /** Per item listener (used by `<SandboxCanvas>`). Replays the current status. Returns the unsubscribe function. */
  listen(id: string, listener: SandboxListener): () => void {
    let set = this.listeners.get(id);
    if (!set) this.listeners.set(id, (set = new Set()));
    set.add(listener);
    const status = this.recs.get(id)?.status;
    if (status) listener.onStatus?.(status);
    return () => {
      set.delete(listener);
      if (set.size === 0) this.listeners.delete(id);
    };
  }

  /** Transfers control of `canvas` (a fresh element, never transferred before) to the worker. */
  attach(item: SandboxItem, canvas: HTMLCanvasElement, opts: AttachOptions): void {
    if (!SandboxHost.supported) return;
    if (this.recs.has(item.id)) this.detach(item.id);
    const cap = opts.pixelRatioCap ?? 1;
    const { pixelW, pixelH } = canvasPixels(item.w, item.h, cap);
    const rec: Rec = { item, sig: signature(item), fps: opts.fps, cap, pixelW, pixelH, status: null };
    this.recs.set(item.id, rec);
    if (this.hung.get(item.id) === rec.sig) {
      // The same code already hung a worker: do not run it again until it is edited.
      this.setStatus(item.id, STATUS_ENDLESS_LOOP);
      return;
    }
    this.hung.delete(item.id);
    const worker = this.ensureWorker();
    canvas.width = pixelW;
    canvas.height = pixelH;
    const offscreen = canvas.transferControlToOffscreen();
    this.send(
      worker,
      { type: 'add', id: item.id, kind: item.kind, canvas: offscreen, w: item.w, h: item.h, pixelW, pixelH, data: item.data, fps: opts.fps },
      [offscreen],
    );
  }

  /** New item data or size. No-op when nothing relevant changed, so it is safe to call on every render. */
  update(item: SandboxItem): void {
    const rec = this.recs.get(item.id);
    if (!rec) return;
    const sig = signature(item);
    if (sig === rec.sig) return;
    rec.item = item;
    rec.sig = sig;
    if (this.hung.has(item.id) || !this.worker) {
      // The canvas is dead (worker killed): needs a fresh one. Editing clears the paused state.
      this.hung.delete(item.id);
      rec.status = null;
      this.emitReattach(item.id);
      return;
    }
    const { pixelW, pixelH } = canvasPixels(item.w, item.h, rec.cap);
    rec.pixelW = pixelW;
    rec.pixelH = pixelH;
    this.send(this.worker, { type: 'update', id: item.id, data: item.data, w: item.w, h: item.h, pixelW, pixelH, fps: rec.fps });
  }

  /** Changes the canvas resolution (e.g. the stage was scaled). Keeps the running state. Cheap when nothing changes. */
  setPixelRatioCap(id: string, cap: number): void {
    const rec = this.recs.get(id);
    if (!rec || rec.cap === cap) return;
    rec.cap = cap;
    const { pixelW, pixelH } = canvasPixels(rec.item.w, rec.item.h, cap);
    if (pixelW === rec.pixelW && pixelH === rec.pixelH) return;
    rec.pixelW = pixelW;
    rec.pixelH = pixelH;
    if (this.worker && !this.hung.has(id)) this.send(this.worker, { type: 'resize', id, pixelW, pixelH });
  }

  detach(id: string): void {
    const rec = this.recs.get(id);
    if (!rec) return;
    this.recs.delete(id);
    if (this.worker) this.send(this.worker, { type: 'remove', id });
  }

  setFps(id: string, fps: number): void {
    const rec = this.recs.get(id);
    if (!rec || rec.fps === fps) return;
    rec.fps = fps;
    if (this.worker) this.send(this.worker, { type: 'fps', id, fps });
  }

  /** Terminates the worker and forgets the items. The host can be used again afterwards (React StrictMode does that). */
  dispose(): void {
    this.stopWorker();
    this.recs.clear();
    this.lastBusy = null;
  }

  // ---- internals ----

  private send(worker: Worker, msg: HostToWorker, transfer: Transferable[] = []): void {
    worker.postMessage(msg, transfer);
  }

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    const worker = new Worker(WORKER_URL);
    this.worker = worker;
    this.ready = false;
    this.lastBeat = this.lastCheck = performance.now();
    worker.onmessage = (ev: MessageEvent<WorkerToHost>) => {
      if (worker !== this.worker) return;
      const msg = ev.data;
      switch (msg.type) {
        case 'ready':
          this.ready = true;
          this.lastBeat = performance.now();
          break;
        case 'heartbeat':
          this.lastBeat = performance.now();
          break;
        case 'busy':
          this.lastBusy = msg.id;
          break;
        case 'status':
          if (this.recs.has(msg.id)) this.setStatus(msg.id, msg.status);
          break;
      }
    };
    worker.onerror = (ev) => {
      if (worker !== this.worker) return;
      ev.preventDefault();
      if (!this.ready) {
        // The script itself failed to load or start: nothing will run.
        for (const id of this.recs.keys()) this.setStatus(id, 'error: sandbox could not start');
      }
    };
    this.timer = setInterval(() => this.watchdog(), WATCHDOG_TICK_MS);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibility);
      this.hidden = document.hidden;
      if (this.hidden) this.send(worker, { type: 'pause' });
    }
    return worker;
  }

  private stopWorker(): void {
    if (this.worker) this.worker.terminate();
    this.worker = null;
    this.ready = false;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.onVisibility);
  }

  private onVisibility = (): void => {
    this.hidden = document.hidden;
    this.lastBeat = this.lastCheck = performance.now();
    if (this.worker) this.send(this.worker, { type: this.hidden ? 'pause' : 'resume' });
  };

  private watchdog(): void {
    const now = performance.now();
    const late = now - this.lastCheck > WATCHDOG_TICK_MS * 3; // the main thread itself was blocked: not the worker's fault
    this.lastCheck = now;
    if (late) this.lastBeat = now;
    if (!this.worker || !this.ready || this.hidden || this.recs.size === 0) return;
    if (now - this.lastBeat <= SANDBOX.watchdogMs) return;
    this.restartAfterHang();
  }

  private restartAfterHang(): void {
    const now = performance.now();
    this.restarts = this.restarts.filter((t) => now - t < 10_000);
    this.restarts.push(now);
    const culprit = this.lastBusy && this.recs.has(this.lastBusy) ? this.lastBusy : null;
    const repeated = this.restarts.length >= 3; // hangs again and again and we cannot tell who: give up on everything
    this.stopWorker();
    this.lastBusy = null;
    const reattach: string[] = [];
    for (const [id, rec] of this.recs) {
      const guilty = culprit ? id === culprit : rec.item.kind === 'code' || repeated;
      if (guilty) {
        this.hung.set(id, rec.sig);
        this.setStatus(id, STATUS_ENDLESS_LOOP);
      } else {
        rec.status = null;
        reattach.push(id);
      }
    }
    // The canvases of the dead worker are gone. Ask the owners for fresh ones.
    for (const id of reattach) this.emitReattach(id);
  }

  private setStatus(id: string, status: string): void {
    const rec = this.recs.get(id);
    if (!rec || rec.status === status) return;
    rec.status = status;
    this.options.onStatus?.(id, status);
    this.listeners.get(id)?.forEach((l) => l.onStatus?.(status));
  }

  private emitReattach(id: string): void {
    this.options.onReattachNeeded?.(id);
    this.listeners.get(id)?.forEach((l) => l.onReattachNeeded?.());
  }
}
