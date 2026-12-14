// Messages between SandboxPool (SandboxHost.ts is the per-stage client) and the worker (web/src/sandbox/sandbox-worker.js). Keep both in sync.

export type SandboxKind = 'code' | 'tixy';

export type HostToWorker =
  | {
      type: 'add';
      /** Unique per attachment (not the item id: the same item can be shown by two stages at once). */
      id: string;
      kind: SandboxKind;
      /** Canvas mode: the transferred canvas. Frames mode: absent, the worker makes its own and posts `frame` messages. */
      canvas?: OffscreenCanvas;
      /** Pixels mode (no canvas): the worker draws with a CPU 2D context and posts RGBA bytes (`pixels`) instead of bitmaps. */
      pixels?: boolean;
      w: number;
      h: number;
      pixelW: number;
      pixelH: number;
      data: unknown;
      fps: number;
    }
  | { type: 'update'; id: string; data: unknown; w: number; h: number; pixelW: number; pixelH: number; fps: number }
  | { type: 'remove'; id: string }
  | { type: 'fps'; id: string; fps: number }
  | { type: 'resize'; id: string; pixelW: number; pixelH: number }
  /** false = offscreen / covered / paused by the app: the worker skips the item (its canvas keeps the last picture). */
  | { type: 'active'; id: string; active: boolean }
  /**
   * Frames / pixels mode: the host is done with one frame (flow control: the worker allows 2 unacked frames per item).
   * Pixels mode: `buffer` hands the (transferred) ArrayBuffer of that frame back for reuse.
   */
  | { type: 'ack'; id: string; buffer?: ArrayBuffer }
  | { type: 'pause' }
  | { type: 'resume' };

export type WorkerToHost =
  | { type: 'ready' }
  | { type: 'status'; id: string; status: string }
  | { type: 'heartbeat'; now: number }
  | { type: 'busy'; id: string }
  /** Frames mode: a finished frame, transferred. The receiver owns the bitmap and must close it. */
  | { type: 'frame'; id: string; bitmap: ImageBitmap }
  /** Pixels mode: a finished frame as RGBA bytes (not premultiplied, row 0 = top), `buffer` transferred (width * height * 4 bytes, maybe more). */
  | { type: 'pixels'; id: string; buffer: ArrayBuffer; width: number; height: number };

/** Status written by the host when the watchdog killed the worker because of this item. */
export const STATUS_ENDLESS_LOOP = 'paused: endless loop?';
