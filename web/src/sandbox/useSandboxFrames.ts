import { useEffect, useRef, useState } from 'react';
import { SandboxHost, type SandboxItem } from './SandboxHost';
import { useSandboxPaused } from './SandboxPause';
import { useSandboxHost } from './SandboxProvider';
import { useSandbox } from './useSandbox';

export interface SandboxFramesOptions {
  /** Frame cap, see AttachOptions. Can change at any time. */
  fps: number;
  /** Max canvas pixels per stage px (default 1), see AttachOptions. Can change at any time. */
  pixelRatioCap?: number;
  /** False = no frames (offscreen / covered). Default true. A surrounding `<SandboxPause paused>` also stops them. */
  active?: boolean;
  /** Receives every finished frame and owns it: close the bitmap when done. Inline functions are fine (kept in a ref). Unused in pixels mode. */
  onFrame?: (bitmap: ImageBitmap) => void;
  /**
   * Pixels mode (no GPU shared images, for weak phones): when given and `SandboxHost.pixelsSupported`, the item runs
   * with a CPU 2D context (canvas at most 640x360) and each frame arrives here as RGBA bytes (not premultiplied, row 0
   * = top, length width * height * 4). The array is valid ONLY during the call (the buffer is recycled): copy or upload
   * it right away. Width and height can change between frames. Presence is read at attach time: changing it between
   * renders has no effect until the item re-attaches.
   */
  onPixels?: (pixels: Uint8Array, width: number, height: number) => void;
  onStatus?: (status: string) => void;
}

/**
 * Frames mode of the sandbox as a hook (see SandboxHost.attachFrames): runs `item` (code or tixy) in the sandbox worker
 * and delivers each frame as an ImageBitmap, e.g. to upload it as a WebGL texture. Uses the host of the nearest
 * `<SandboxProvider>` (statuses also go to its `onStatus`), or an own host outside of one. `item` null = nothing runs.
 * Re-attaches after a watchdog restart and forwards item / fps / cap / active changes without re-attaching.
 */
export function useSandboxFrames(item: SandboxItem | null, opts: SandboxFramesOptions): void {
  const provided = useSandboxHost();
  const own = useSandbox();
  const host = provided ?? own;
  const pixelsMode = !!opts.onPixels && SandboxHost.pixelsSupported;
  const supported = pixelsMode || SandboxHost.framesSupported;
  const [generation, setGeneration] = useState(0);

  const paused = useSandboxPaused();
  const active = (opts.active ?? true) && !paused;

  const latest = useRef({ item, opts, active });
  latest.current = { item, opts, active };

  const id = item?.id ?? null;
  useEffect(() => {
    if (!supported || id === null) return;
    const stop = host.listen(id, {
      onStatus: (s) => latest.current.opts.onStatus?.(s),
      onReattachNeeded: () => setGeneration((g) => g + 1),
    });
    const cur = latest.current;
    const base = { fps: cur.opts.fps, pixelRatioCap: cur.opts.pixelRatioCap, active: cur.active };
    if (pixelsMode) {
      host.attachPixels(cur.item!, { ...base, onPixels: (px, w, h) => latest.current.opts.onPixels?.(px, w, h) });
    } else {
      host.attachFrames(cur.item!, { ...base, onFrame: (bitmap) => (latest.current.opts.onFrame ? latest.current.opts.onFrame(bitmap) : bitmap.close()) });
    }
    return () => {
      stop();
      host.detach(id);
    };
  }, [host, id, supported, pixelsMode, generation]);

  useEffect(() => {
    if (supported && item) host.update(item);
  }, [host, item, supported]);

  useEffect(() => {
    if (supported && id !== null) host.setFps(id, opts.fps);
  }, [host, id, opts.fps, supported, generation]);

  useEffect(() => {
    if (supported && id !== null && opts.pixelRatioCap) host.setPixelRatioCap(id, opts.pixelRatioCap);
  }, [host, id, opts.pixelRatioCap, supported, generation]);

  useEffect(() => {
    if (supported && id !== null) host.setActive(id, active);
  }, [host, id, active, supported, generation]);
}
