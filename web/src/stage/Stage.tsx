import {
  memo,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type Ref,
  type RefObject,
} from 'react';
import { LAYERS, SANDBOX, STAGE_H, STAGE_W, baseLayerUrl, type Item, type Layer, type SvgItem } from '@shared';
import { ItemView, defaultSvgSrc } from './ItemView';
import { SandboxProvider } from '../sandbox';
import { computeFit, type StageFit, type ViewTransform } from './geometry';
import './stage.css';

/**
 * full: focus view, auto-tour, editor without editing; grid: wall tile (code at 10 fps, cheaper effects);
 * edit: the editor (same look, items may take pointer events).
 */
export type StageMode = 'full' | 'grid' | 'edit';

export interface StageProps {
  baseId: string | null;
  items: Item[];
  mode?: StageMode;
  /** Pull the 4 layers apart in 3D (animated both ways). */
  view3d?: boolean;
  /** Highlighted layer in the 3D view. */
  activeLayer?: Layer | null;
  /** How the stage fits its container when no viewTransform is given. Default contain. */
  fit?: StageFit;
  /** Overrides the fit: stage px -> container px (the editor's zoom/pan). */
  viewTransform?: ViewTransform | null;
  /** CSS transition for transform changes (e.g. 'transform .3s cubic-bezier(.2,.8,.2,1)'); none by default. */
  viewTransition?: string;
  className?: string;
  style?: CSSProperties;
  /** Overlay drawn above all layers, in stage coordinates (1920x1080), e.g. selection handles. Hidden in 3D. */
  children?: ReactNode;
  /** Makes items hit-testable. Pass a stable callback (useCallback) to keep item memoisation. */
  onItemPointerDown?: (item: Item, e: ReactPointerEvent<HTMLDivElement>) => void;
  /** Src for svg items, e.g. a local blob preview before the server has the file. Return null/undefined for the default. */
  resolveSvgSrc?: (item: SvgItem) => string | null | undefined;
  /** The 1920x1080 element (for clientToStageEl). */
  stageRef?: Ref<HTMLDivElement>;
  /** The container element (what fills the parent, overflow hidden). */
  hostRef?: Ref<HTMLDivElement>;
  /** Runtime status of code/tixy items ('ok' | 'error: ...' | 'paused: ...'), deduped. The editor reports it to the server. */
  onCodeStatus?: (itemId: string, status: string) => void;
}

/** Prototype stage was ~370 px wide; 3D values from PhonePortrait.dc.html are scaled to the 1920 px stage. */
const K = STAGE_W / 370;
const LAYER_GAP_Z = 40 * K;
const TILT_3D = `translateY(${34 * K}px) scale(.74) rotateX(58deg) rotateZ(-34deg)`;
const TILT_FLAT = 'translateY(0px) scale(1) rotateX(0deg) rotateZ(0deg)';

/** Tracks an element's size and returns the stage fit transform for it. */
export function useStageFit(
  ref: RefObject<HTMLElement | null>,
  fit: StageFit = 'contain',
): ViewTransform & { width: number; height: number } {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = (w: number, h: number) =>
      setSize((s) => (s.width === w && s.height === h ? s : { width: w, height: h }));
    update(el.clientWidth, el.clientHeight);
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect;
      if (r) update(r.width, r.height);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return useMemo(() => ({ ...computeFit(size.width, size.height, fit), ...size }), [size, fit]);
}

function setRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (!ref) return;
  if (typeof ref === 'function') ref(value);
  else (ref as { current: T | null }).current = value;
}

export function Stage({
  baseId,
  items,
  mode = 'full',
  view3d = false,
  activeLayer = null,
  fit = 'contain',
  viewTransform,
  viewTransition,
  className,
  style,
  children,
  onItemPointerDown,
  resolveSvgSrc,
  stageRef,
  hostRef,
  onCodeStatus,
}: StageProps) {
  const host = useRef<HTMLDivElement | null>(null);
  const fitT = useStageFit(host, fit);
  const t = viewTransform ?? fitT;
  const onHost = useCallback(
    (el: HTMLDivElement | null) => {
      host.current = el;
      setRef(hostRef, el);
    },
    [hostRef],
  );
  const onStageEl = useCallback((el: HTMLDivElement | null) => setRef(stageRef, el), [stageRef]);
  const fps = mode === 'grid' ? SANDBOX.gridFps : 60;

  const byLayer = useMemo(() => {
    const groups: Record<Layer, Item[]> = { sky: [], back: [], middle: [], front: [] };
    for (const it of items) (groups[it.layer] ?? groups.middle).push(it);
    for (const l of LAYERS) groups[l].sort((a, b) => a.z - b.z || (a.id < b.id ? -1 : 1));
    return groups;
  }, [items]);

  const cls = ['stage-host', `stage--${mode}`, view3d && 'stage--3d', className].filter(Boolean).join(' ');
  return (
    <SandboxProvider onStatus={onCodeStatus}>
    <div
      className={cls}
      style={style}
      ref={onHost}
    >
      <div
        className="stage-box"
        ref={onStageEl}
        style={{
          width: STAGE_W,
          height: STAGE_H,
          transform: `translate(${t.tx}px, ${t.ty}px) scale(${t.scale})`,
          transition: viewTransition,
          visibility: t.scale > 0 ? undefined : 'hidden',
          perspective: 1000 * K,
        }}
      >
        <div className="stage-tilt" style={{ transform: view3d ? TILT_3D : TILT_FLAT }}>
          {LAYERS.map((layer, i) => (
            <LayerView
              key={layer}
              layer={layer}
              baseId={baseId}
              items={byLayer[layer]}
              z={view3d ? i * LAYER_GAP_Z : 0}
              active={view3d && activeLayer === layer}
              fps={fps}
              scale={t.scale}
              onItemPointerDown={onItemPointerDown}
              resolveSvgSrc={resolveSvgSrc}
            />
          ))}
        </div>
        {children != null ? <div className="stage-overlay">{children}</div> : null}
      </div>
    </div>
    </SandboxProvider>
  );
}

interface LayerViewProps {
  layer: Layer;
  baseId: string | null;
  items: Item[];
  z: number;
  active: boolean;
  fps: number;
  scale: number;
  onItemPointerDown?: StageProps['onItemPointerDown'];
  resolveSvgSrc?: StageProps['resolveSvgSrc'];
}

const LayerView = memo(function LayerView({
  layer,
  baseId,
  items,
  z,
  active,
  fps,
  scale,
  onItemPointerDown,
  resolveSvgSrc,
}: LayerViewProps) {
  return (
    <div
      className={`stage-layer stage-layer--${layer}${active ? ' is-active' : ''}`}
      data-layer={layer}
      style={{ transform: `translateZ(${z}px)` }}
    >
      {baseId ? <BaseImg key={`${baseId}/${layer}`} src={baseLayerUrl(baseId, layer)} /> : null}
      {items.map((it) => (
        <ItemView
          key={it.id}
          item={it}
          svgSrc={it.kind === 'svg' ? (resolveSvgSrc?.(it) ?? defaultSvgSrc(it)) : undefined}
          fps={fps}
          scale={scale}
          onPointerDown={onItemPointerDown}
        />
      ))}
    </div>
  );
});

/** Base scene layer art. Hidden if it fails to load (the sky layer keeps its gradient underneath). */
function BaseImg({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <img
      className="stage-base"
      src={src}
      alt=""
      draggable={false}
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}
