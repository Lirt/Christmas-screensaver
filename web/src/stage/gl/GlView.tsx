// The GL picture of one <Stage>: a canvas filling the stage host (below .stage-box, which keeps the DOM hit boxes and
// the overlay), drawn by the shared context (scene.ts), plus one invisible feed per code/tixy item that receives the
// sandbox frames (useSandboxFrames) and reports statuses to the stage.
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import type { CodeItem, Item, Layer, SvgItem, TixyItem } from '@shared';
import { SandboxHost, useSandboxFrames, useSandboxPaused, type SandboxFramesOptions } from '../../sandbox';
import type { Quality } from '../quality';
import type { ViewTransform } from '../geometry';
import { GlScene, canvasRatio, debugFlag, type GlMode } from './scene';

export interface GlViewProps {
  baseId: string | null;
  layers: Record<Layer, Item[]>;
  visibleLayers: Layer[] | null;
  mode: GlMode;
  lite: boolean;
  quality: Quality;
  view: ViewTransform;
  width: number;
  height: number;
  viewTransition?: string;
  stageBox: RefObject<HTMLDivElement | null>;
  resolveSvgSrc?: (item: SvgItem) => string | null | undefined;
  /** Code/tixy statuses of this stage's items (for the badges). */
  onStatus: (id: string, status: string) => void;
  fps: number;
}

let io: IntersectionObserver | null = null;
const ioScenes = new WeakMap<Element, GlScene>();
function observe(el: Element, s: GlScene): () => void {
  if (typeof IntersectionObserver === 'undefined') return () => {};
  io ??= new IntersectionObserver(
    (entries) => {
      for (const e of entries) ioScenes.get(e.target)?.setVisible(e.isIntersecting);
    },
    { rootMargin: '64px' },
  );
  ioScenes.set(el, s);
  io.observe(el);
  return () => {
    io?.unobserve(el);
    ioScenes.delete(el);
  };
}

export const GlView = memo(function GlView(p: GlViewProps) {
  const holder = useRef<HTMLDivElement>(null);
  const [scene, setScene] = useState<GlScene | null>(null);
  const paused = useSandboxPaused();

  useLayoutEffect(() => {
    const s = new GlScene();
    s.setHolder(holder.current);
    const stop = holder.current ? observe(holder.current, s) : () => {};
    setScene(s);
    return () => {
      stop();
      s.canvas.remove();
      s.dispose();
      setScene(null);
    };
  }, []);

  useLayoutEffect(() => {
    scene?.setProps({ baseId: p.baseId, layers: p.layers, visibleLayers: p.visibleLayers, mode: p.mode, lite: p.lite, quality: p.quality, resolveSvgSrc: p.resolveSvgSrc });
  }, [scene, p.baseId, p.layers, p.visibleLayers, p.mode, p.lite, p.quality, p.resolveSvgSrc]);

  useLayoutEffect(() => {
    scene?.setView(p.view, p.width, p.height, p.viewTransition, p.stageBox.current);
  }, [scene, p.view.scale, p.view.tx, p.view.ty, p.width, p.height, p.viewTransition, p.stageBox]); // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => {
    scene?.setPaused(paused);
  }, [scene, paused]);

  const codeItems = useMemo(() => {
    const out: (CodeItem | TixyItem)[] = [];
    for (const l of Object.keys(p.layers) as Layer[]) {
      if (p.visibleLayers && !p.visibleLayers.includes(l)) continue;
      for (const it of p.layers[l]) if (it.kind === 'code' || it.kind === 'tixy') out.push(it);
    }
    return out;
  }, [p.layers, p.visibleLayers]);

  return (
    <div className="stage-gl" ref={holder}>
      {scene && !debugFlag('nocode')
        ? codeItems.map((it) => <CodeFeed key={it.id} item={it} scene={scene} fps={p.fps} scale={p.view.scale} quality={p.quality} onStatus={p.onStatus} />)
        : null}
    </div>
  );
});

/** Code/tixy transport: 'pixels' (raw RGBA, default when supported) or 'frames' (ImageBitmap); ?glcode= overrides. */
const CODE_MODE = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('glcode') : null;
const PIXELS = CODE_MODE !== 'frames' && !!(SandboxHost as unknown as { pixelsSupported?: boolean }).pixelsSupported;

/** Quantised canvas px per stage px for a code item (like CodeCanvas), so a smooth zoom does not resize it every frame. */
function pixelRatioFor(scale: number, q: Quality): number {
  return Math.min(2, Math.max(0.25, Math.ceil(scale * canvasRatio(q) * 4) / 4));
}

function CodeFeed({ item, scene, fps, scale, quality, onStatus }: { item: CodeItem | TixyItem; scene: GlScene; fps: number; scale: number; quality: Quality; onStatus: (id: string, s: string) => void }) {
  const active = useSyncExternalStore(scene.subscribeActive, () => scene.active);
  const opts: SandboxFramesOptions & { onPixels?: (pixels: Uint8Array, width: number, height: number) => void } = {
    fps,
    pixelRatioCap: pixelRatioFor(scale, quality),
    active,
    onFrame: (bm) => scene.codeFrame(item.id, bm),
    onStatus: (s) => onStatus(item.id, s),
  };
  // Pixels mode (CPU canvas in the worker, raw RGBA): no GPU shared image per frame, much cheaper on phone GPUs.
  if (PIXELS) opts.onPixels = (px, w, h) => scene.codePixels(item.id, px, w, h);
  useSandboxFrames(item, opts);
  useEffect(() => () => onStatus(item.id, 'ok'), [item.id, onStatus]);
  return null;
}
