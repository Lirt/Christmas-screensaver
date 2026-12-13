// Messages between SandboxHost and the worker (web/src/sandbox/sandbox-worker.js). Keep both in sync.

export type SandboxKind = 'code' | 'tixy';

export type HostToWorker =
  | {
      type: 'add';
      id: string;
      kind: SandboxKind;
      canvas: OffscreenCanvas;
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
  | { type: 'pause' }
  | { type: 'resume' };

export type WorkerToHost =
  | { type: 'ready' }
  | { type: 'status'; id: string; status: string }
  | { type: 'heartbeat'; now: number }
  | { type: 'busy'; id: string };

/** Status written by the host when the watchdog killed the worker because of this item. */
export const STATUS_ENDLESS_LOOP = 'paused: endless loop?';
