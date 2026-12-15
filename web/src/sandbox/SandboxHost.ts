import type { CodeItem, TixyItem } from '@shared';
import { SANDBOX } from '@shared';
import { getQuality, subscribeQuality, type Quality } from '../stage/quality';
import { STATUS_ENDLESS_LOOP } from './protocol';
import { getSandboxPool, type Attachment, type PoolClient } from './SandboxPool';

export type SandboxItem = CodeItem | TixyItem;

export interface AttachOptions {
  /** Frame cap: e.g. SANDBOX.gridFps (10) in the wall grid, 60 in focus/editor. The quality tier can lower it. */
  fps: number;
  /**
   * Max canvas pixels per stage px (default 1). The canvas is also limited to 960x540 px (640x360 on the low quality
   * tier). Can be changed later with `setPixelRatioCap`. A good value is the stage scale times devicePixelRatio.
   */
  pixelRatioCap?: number;
  /** False = start paused (offscreen / covered). See `setActive`. Default true. */
  active?: boolean;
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
  /** What the owner asked for ... */
  reqFps: number;
  reqCap: number;
  /** ... and what is in effect after the quality tier (these are what the worker was told). */
  fps: number;
  pixelW: number;
  pixelH: number;
  active: boolean;
  status: string | null;
  /** Frames mode: receives every finished frame (and owns the bitmap). Undefined in canvas mode. */
  onFrame?: (bitmap: ImageBitmap) => void;
  /** Pixels mode: receives every finished frame as RGBA bytes (valid during the call only). */
  onPixels?: (pixels: Uint8Array, width: number, height: number) => void;
  /** null: no worker has this canvas (hung code, or the worker died and a fresh canvas is on its way). */
  att: Attachment | null;
}

// ---- quality tier (web/src/stage/quality.ts): lower frame rates and smaller canvases on weak devices ----

/** Frame cap of the tier. `req` >= 30 is a live view (editor, focus, tour), below that the wall grid. */
export function tierFps(req: number, q: Quality): number {
  if (q === 'high') return req;
  const live = req >= 30;
  return Math.min(req, q === 'medium' ? (live ? 30 : 8) : live ? 20 : 6);
}
/** Canvas px per stage px cap of the tier. */
function tierRatio(q: Quality): number {
  return q === 'high' ? Infinity : q === 'medium' ? 1.25 : 1;
}
function tierMax(q: Quality): { w: number; h: number } {
  return q === 'low' ? { w: 640, h: 360 } : { w: SANDBOX.maxCanvasW, h: SANDBOX.maxCanvasH };
}
/** Pixels mode: biggest canvas (see PIXELS_MAX in architecture.md: readback + upload cost grows with the area). */
const PIXELS_MAX = { w: 640, h: 360 };

/** Canvas size in px for an item box of w x h stage px. */
export function canvasPixels(
  w: number,
  h: number,
  cap = 1,
  maxW: number = SANDBOX.maxCanvasW,
  maxH: number = SANDBOX.maxCanvasH,
): { pixelW: number; pixelH: number } {
  const ratio = Math.min(Math.max(cap, 0.05), maxW / Math.max(w, 1), maxH / Math.max(h, 1));
  return {
    pixelW: Math.max(1, Math.min(maxW, Math.round(w * ratio))),
    pixelH: Math.max(1, Math.min(maxH, Math.round(h * ratio))),
  };
}

function pixelsFor(item: SandboxItem, cap: number, q: Quality, pixels = false): { pixelW: number; pixelH: number } {
  const m = pixels ? PIXELS_MAX : tierMax(q);
  return canvasPixels(item.w, item.h, Math.min(cap, tierRatio(q)), m.w, m.h);
}

/** What makes the worker recompile or resize: the data and the box. Position, rotation, z... do not. Cached per data object. */
const dataJson = new WeakMap<object, string>();
function signature(item: SandboxItem): string {
  let json = dataJson.get(item.data);
  if (json === undefined) {
    json = JSON.stringify(item.data);
    dataJson.set(item.data, json);
  }
  return `${item.kind}|${item.w}x${item.h}|${json}`;
}

/** Hosts with attachments, so a change of the quality tier reaches them. */
const liveHosts = new Set<SandboxHost>();
let qualitySubscribed = false;
function trackHost(host: SandboxHost): void {
  liveHosts.add(host);
  if (qualitySubscribed) return;
  qualitySubscribed = true;
  subscribeQuality(() => liveHosts.forEach((h) => h.applyQuality()));
}

/**
 * One SandboxHost per scene view (one `<Stage>`): a light client of the page-wide worker pool (SandboxPool.ts), which
 * runs the items on a few shared workers (`/sandbox.js`, created lazily). The host keeps per item state (status,
 * frame rate, canvas size), applies the quality tier, and tells the owner when a canvas died.
 *
 * Canvases can be transferred to the worker only once. So every `attach()` needs a FRESH <canvas> element (React
 * StrictMode, remounts and worker restarts all end up here). `<SandboxCanvas>` creates the element inside an effect
 * and recreates it on `onReattachNeeded`.
 *
 * Watchdog (in the pool): a worker without heartbeat for SANDBOX.watchdogMs is terminated. The item that was running
 * is marked `paused: endless loop?` (in every stage showing it), every other item of that worker is re-attached on
 * another worker (onReattachNeeded). Editing the paused item (`update` with other data) clears the state.
 */
export class SandboxHost implements PoolClient {
  static get supported(): boolean {
    return (
      typeof Worker !== 'undefined' &&
      typeof HTMLCanvasElement !== 'undefined' &&
      'transferControlToOffscreen' in HTMLCanvasElement.prototype
    );
  }

  /** Frames mode (attachFrames): needs a Worker and OffscreenCanvas with transferToImageBitmap, no DOM canvas. */
  static get framesSupported(): boolean {
    return typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined' && 'transferToImageBitmap' in OffscreenCanvas.prototype;
  }

  /** Pixels mode (attachPixels): needs a Worker and an OffscreenCanvas with a 2D context. */
  static get pixelsSupported(): boolean {
    if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return false;
    try {
      return !!new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
    } catch {
      return false;
    }
  }

  private recs = new Map<string, Rec>();
  private listeners = new Map<string, Set<SandboxListener>>();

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

  /** Transfers control of `canvas` (a fresh element, never transferred before) to a pooled worker. */
  attach(item: SandboxItem, canvas: HTMLCanvasElement, opts: AttachOptions): void {
    if (!SandboxHost.supported) return;
    this.attachRec(item, canvas, opts);
  }

  /**
   * Frames mode: no DOM canvas. The worker draws on its own OffscreenCanvas and posts every finished frame as a
   * transferred ImageBitmap to `onFrame`, which owns it and must close it. At most 2 frames are in flight per
   * attachment (the host acks right after `onFrame` returns), so a slow main thread never builds a queue. Inactive
   * items (setActive(false), SandboxPause, hidden tab) post nothing. Everything else (update, setFps,
   * setPixelRatioCap, quality tier, watchdog / onReattachNeeded -> call attachFrames again) works as in canvas mode.
   */
  attachFrames(item: SandboxItem, opts: AttachOptions & { onFrame: (bitmap: ImageBitmap) => void }): void {
    if (!SandboxHost.framesSupported) return;
    this.attachRec(item, null, opts, opts.onFrame);
  }

  /**
   * Pixels mode: like frames mode, but no GPU shared images: the worker draws with a CPU 2D context (canvas at most
   * 640x360) and posts raw RGBA bytes in recycled ArrayBuffers (2 per attachment). `onPixels` gets a Uint8Array view
   * (RGBA, not premultiplied, row 0 = top, width * height * 4 bytes) that is valid ONLY during the call: the buffer
   * goes back to the worker right after it returns. Width and height can change between frames. The worker draws a
   * new frame only when it has a free buffer, so a slow main thread builds no queue.
   */
  attachPixels(item: SandboxItem, opts: AttachOptions & { onPixels: (pixels: Uint8Array, width: number, height: number) => void }): void {
    if (!SandboxHost.pixelsSupported) return;
    this.attachRec(item, null, opts, undefined, opts.onPixels);
  }

  private attachRec(
    item: SandboxItem,
    canvas: HTMLCanvasElement | null,
    opts: AttachOptions,
    onFrame?: (bitmap: ImageBitmap) => void,
    onPixels?: (pixels: Uint8Array, width: number, height: number) => void,
  ): void {
    if (this.recs.has(item.id)) this.detach(item.id);
    const q = getQuality();
    const cap = opts.pixelRatioCap ?? 1;
    const { pixelW, pixelH } = pixelsFor(item, cap, q, !!onPixels);
    const rec: Rec = {
      item,
      sig: signature(item),
      reqFps: opts.fps,
      reqCap: cap,
      fps: tierFps(opts.fps, q),
      pixelW,
      pixelH,
      active: opts.active ?? true,
      status: null,
      onFrame,
      onPixels,
      att: null,
    };
    this.recs.set(item.id, rec);
    trackHost(this);
    const pool = getSandboxPool();
    if (pool.isHung(item.id, rec.sig)) {
      // The same code already hung a worker: do not run it again until it is edited.
      this.setStatus(item.id, STATUS_ENDLESS_LOOP);
      return;
    }
    pool.clearHung(item.id);
    let offscreen: OffscreenCanvas | undefined;
    if (canvas) {
      canvas.width = pixelW;
      canvas.height = pixelH;
      offscreen = canvas.transferControlToOffscreen();
    }
    rec.att = pool.attach(this, item.id, rec.sig, {
      type: 'add',
      kind: item.kind,
      canvas: offscreen,
      pixels: onPixels ? true : undefined,
      w: item.w,
      h: item.h,
      pixelW,
      pixelH,
      data: item.data,
      fps: rec.fps,
    });
    if (!rec.active) pool.send(rec.att, { type: 'active', id: rec.att.id, active: false });
  }

  /** New item data or size. No-op when nothing relevant changed, so it is safe to call on every render. */
  update(item: SandboxItem): void {
    const rec = this.recs.get(item.id);
    if (!rec) return;
    const sig = signature(item);
    if (sig === rec.sig) {
      rec.item = item;
      return;
    }
    rec.item = item;
    rec.sig = sig;
    const pool = getSandboxPool();
    if (!rec.att) {
      // The canvas is dead (worker killed): needs a fresh one. Editing clears the paused state.
      pool.clearHung(item.id);
      rec.status = null;
      this.emitReattach(item.id);
      return;
    }
    rec.att.sig = sig;
    // The worker reports the status again after every edit (also 'ok' after 'ok'): let it through, so a live
    // editor (Edit tab, Tixy/Code) learns that the new source compiled.
    rec.status = null;
    pool.clearHung(item.id);
    const { pixelW, pixelH } = pixelsFor(item, rec.reqCap, getQuality(), !!rec.onPixels);
    rec.pixelW = pixelW;
    rec.pixelH = pixelH;
    pool.send(rec.att, { type: 'update', id: rec.att.id, data: item.data, w: item.w, h: item.h, pixelW, pixelH, fps: rec.fps });
  }

  /** Changes the canvas resolution (e.g. the stage was scaled). Keeps the running state. Cheap when nothing changes. */
  setPixelRatioCap(id: string, cap: number): void {
    const rec = this.recs.get(id);
    if (!rec || rec.reqCap === cap) return;
    rec.reqCap = cap;
    this.resize(rec, getQuality());
  }

  detach(id: string): void {
    const rec = this.recs.get(id);
    if (!rec) return;
    this.recs.delete(id);
    if (rec.att) getSandboxPool().detach(rec.att);
    if (this.recs.size === 0) liveHosts.delete(this);
  }

  setFps(id: string, fps: number): void {
    const rec = this.recs.get(id);
    if (!rec || rec.reqFps === fps) return;
    rec.reqFps = fps;
    this.refps(rec, getQuality());
  }

  /** false = skip this item (offscreen, covered by an overlay, hidden): no frames, the canvas keeps its last picture. */
  setActive(id: string, active: boolean): void {
    const rec = this.recs.get(id);
    if (!rec || rec.active === active) return;
    rec.active = active;
    if (rec.att) getSandboxPool().send(rec.att, { type: 'active', id: rec.att.id, active });
  }

  /** Detaches all items. The host can be used again afterwards (React StrictMode does that). */
  dispose(): void {
    const pool = getSandboxPool();
    for (const rec of this.recs.values()) if (rec.att) pool.detach(rec.att);
    this.recs.clear();
    liveHosts.delete(this);
  }

  /** The quality tier changed: new frame caps and canvas sizes for all items. */
  applyQuality(): void {
    const q = getQuality();
    for (const rec of this.recs.values()) {
      this.refps(rec, q);
      this.resize(rec, q);
    }
  }

  // ---- PoolClient ----

  poolStatus(att: Attachment, status: string): void {
    const rec = this.recs.get(att.itemId);
    if (rec && rec.att === att) this.setStatus(att.itemId, status);
  }

  poolDead(att: Attachment, culprit: boolean): void {
    const rec = this.recs.get(att.itemId);
    if (!rec || rec.att !== att) return;
    rec.att = null;
    if (culprit) return; // status already set
    rec.status = null;
    // The canvas of the dead worker is gone. Ask the owner for a fresh one.
    this.emitReattach(att.itemId);
  }

  poolFrame(att: Attachment, bitmap: ImageBitmap): void {
    const rec = this.recs.get(att.itemId);
    // Frames still in flight after setActive(false) / detach are dropped, so "inactive" really means silence.
    if (rec && rec.att === att && rec.active && rec.onFrame) {
      try {
        rec.onFrame(bitmap);
      } catch (e) {
        console.error('sandbox onFrame failed', e);
      }
    } else {
      bitmap.close();
    }
    getSandboxPool().send(att, { type: 'ack', id: att.id });
  }

  poolPixels(att: Attachment, buffer: ArrayBuffer, width: number, height: number): void {
    const rec = this.recs.get(att.itemId);
    // Like frames: inactive / detached means silence. The buffer always goes back to the worker.
    if (rec && rec.att === att && rec.active && rec.onPixels && buffer.byteLength >= width * height * 4) {
      try {
        rec.onPixels(new Uint8Array(buffer, 0, width * height * 4), width, height);
      } catch (e) {
        console.error('sandbox onPixels failed', e);
      }
    }
    getSandboxPool().send(att, { type: 'ack', id: att.id, buffer }, [buffer]);
  }

  // ---- internals ----

  private refps(rec: Rec, q: Quality): void {
    const fps = tierFps(rec.reqFps, q);
    if (fps === rec.fps) return;
    rec.fps = fps;
    if (rec.att) getSandboxPool().send(rec.att, { type: 'fps', id: rec.att.id, fps });
  }

  private resize(rec: Rec, q: Quality): void {
    const { pixelW, pixelH } = pixelsFor(rec.item, rec.reqCap, q, !!rec.onPixels);
    if (pixelW === rec.pixelW && pixelH === rec.pixelH) return;
    rec.pixelW = pixelW;
    rec.pixelH = pixelH;
    if (rec.att) getSandboxPool().send(rec.att, { type: 'resize', id: rec.att.id, pixelW, pixelH });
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
