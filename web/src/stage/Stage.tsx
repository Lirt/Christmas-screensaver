import {
  Fragment,
  memo,
  useCallback,
  useEffect,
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
import { useQuality } from './quality';
import { stillSrc, useSvgInfo } from './svgInfo';
import { glForGrid, useRenderer } from './gl/renderer';
import { GlView } from './gl/GlView';
import './gl/context';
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
  /** The 3D pose (turn / tilt / zoom of the stack). Default DEFAULT_ORBIT. `live` = being dragged: no easing. */
  orbit?: Orbit3d | null;
  /** Layers to draw (base art and items). null/undefined = all. Hidden layers render nothing (not hit-testable). */
  visibleLayers?: Layer[] | null;
  /** Layers drawn see-through (3D, so you can look through them). */
  dimmedLayers?: Layer[] | null;
  /** Editor only: extra UI at each layer's plane in 3D (e.g. the eye buttons). `k` = screen px per stage px. Not drawn in flat view. */
  layerExtra?: (layer: Layer, k: number) => ReactNode;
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

/**
 * 3D pose: the four layers stay upright like theatre flats standing one behind another (z in stage px), the
 * whole stack turned around the vertical axis (yaw) and tipped a little to look from above (pitch).
 */
export interface Orbit3d {
  /** Degrees around the vertical axis; negative turns the stack to the left. */
  yaw: number;
  /** Degrees around the horizontal axis; negative looks slightly from above. */
  pitch: number;
  /** Zoom of the stack (1 = fits the scene area). */
  zoom: number;
  /** Being dragged right now: follow the finger without the easing transition. */
  live?: boolean;
}
export const DEFAULT_ORBIT: Orbit3d = { yaw: -42, pitch: -8, zoom: 1 };
export const ORBIT_YAW_MAX = 75;
export const ORBIT_PITCH_MAX = 35;
export const ORBIT_ZOOM_MIN = 0.6;
export const ORBIT_ZOOM_MAX = 2;

export const LAYER_GAP_Z = 400;
const PERSPECTIVE_3D = 3400;
/** Scales the stack down so the turned, spread-out stack fits the scene area. */
const FIT_3D = 0.62;
const TILT_FLAT = 'scale(1) rotateX(0deg) rotateY(0deg)';
const tilt3d = (o: Orbit3d) => `scale(${FIT_3D * o.zoom}) rotateX(${o.pitch}deg) rotateY(${o.yaw}deg)`;
/** Matches the .stage-tilt / .stage-layer transform transition (0.7 s) plus a little slack. */
const LEAVE_3D_MS = 760;

/**
 * 'flat': no 3D at all (no perspective, no preserve-3d, no translateZ). This matters a lot: 3D styles make every layer
 * its own composited 1920x1080 backing store (x3 on an iPhone), and many stages at once crash iOS Safari.
 * 'enter': 3D styles on, still flat (one frame, so the tilt animates in). 'on': tilted. 'leave': animating back flat.
 */
type Phase3d = 'flat' | 'enter' | 'on' | 'leave';

function use3dPhase(view3d: boolean): Phase3d {
  const [phase, setPhase] = useState<Phase3d>(view3d ? 'on' : 'flat');
  useEffect(() => {
    if (view3d) {
      if (phase === 'flat') setPhase('enter');
      else if (phase === 'leave') setPhase('on');
      else if (phase === 'enter') {
        let r2 = 0;
        const r1 = requestAnimationFrame(() => (r2 = requestAnimationFrame(() => setPhase('on'))));
        return () => {
          cancelAnimationFrame(r1);
          cancelAnimationFrame(r2);
        };
      }
    } else {
      if (phase === 'on' || phase === 'enter') setPhase('leave');
      else if (phase === 'leave') {
        const t = setTimeout(() => setPhase('flat'), LEAVE_3D_MS);
        return () => clearTimeout(t);
      }
    }
    return undefined;
  }, [view3d, phase]);
  return phase;
}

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

/**
 * One shared IntersectionObserver for all stages: a stage scrolled out of view (wall grid, picker carousel, vote
 * cards) gets `stage-off`, which pauses its CSS animations (stage.css). Set imperatively: no React render.
 */
let offscreenIO: IntersectionObserver | null = null;
function observeOffscreen(el: HTMLElement): () => void {
  if (typeof IntersectionObserver === 'undefined') return () => {};
  offscreenIO ??= new IntersectionObserver(
    (entries) => {
      for (const e of entries) e.target.classList.toggle('stage-off', !e.isIntersecting);
    },
    { rootMargin: '64px' },
  );
  offscreenIO.observe(el);
  return () => {
    offscreenIO?.unobserve(el);
    el.classList.remove('stage-off');
  };
}

/** Keeps a layer's item array identical while its items are (so LayerView's memo holds during a drag elsewhere). */
function sameItems(a: Item[] | undefined, b: Item[]): boolean {
  if (!a || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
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
  orbit = null,
  visibleLayers = null,
  dimmedLayers = null,
  layerExtra,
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
  const phase3d = use3dPhase(view3d);
  const styles3d = phase3d !== 'flat';
  const tilted = phase3d === 'on';
  const onHost = useCallback(
    (el: HTMLDivElement | null) => {
      host.current = el;
      setRef(hostRef, el);
    },
    [hostRef],
  );
  useEffect(() => {
    const el = host.current;
    return el ? observeOffscreen(el) : undefined;
  }, []);
  // Quality tier (quality.ts): static art on wall tiles and below `high`; lighter drawn decorations on `low`.
  const quality = useQuality();
  const still = mode === 'grid' || quality !== 'high';
  const lite = mode === 'grid' || quality === 'low';
  const boxRef = useRef<HTMLDivElement | null>(null);
  const onStageEl = useCallback(
    (el: HTMLDivElement | null) => {
      boxRef.current = el;
      setRef(stageRef, el);
    },
    [stageRef],
  );
  const fps = mode === 'grid' ? SANDBOX.gridFps : 60;
  // WebGL renderer (gl/): the picture is a canvas under the stage box; the 3D view always uses the DOM renderer.
  const renderer = useRenderer();
  const gl = renderer === 'gl' && !view3d && phase3d === 'flat' && (mode !== 'grid' || glForGrid);
  const [codeStatus, setCodeStatus] = useState<Record<string, string>>({});
  const onGlStatus = useCallback((id: string, status: string) => {
    setCodeStatus((cur) => {
      const bad = status && status !== 'ok' ? status : undefined;
      if (cur[id] === bad) return cur;
      const next = { ...cur };
      if (bad) next[id] = bad;
      else delete next[id];
      return next;
    });
  }, []);

  const prevGroups = useRef<Record<Layer, Item[]> | null>(null);
  const byLayer = useMemo(() => {
    const groups: Record<Layer, Item[]> = { sky: [], back: [], middle: [], front: [] };
    for (const it of items) (groups[it.layer] ?? groups.middle).push(it);
    for (const l of LAYERS) {
      groups[l].sort((a, b) => a.z - b.z || (a.id < b.id ? -1 : 1));
      const prev = prevGroups.current?.[l];
      if (prev && sameItems(prev, groups[l])) groups[l] = prev;
    }
    prevGroups.current = groups;
    return groups;
  }, [items]);

  const cls = ['stage-host', `stage--${mode}`, view3d && 'stage--3d', gl && 'stage--gl', className].filter(Boolean).join(' ');
  return (
    <SandboxProvider onStatus={onCodeStatus}>
    <div
      className={cls}
      style={style}
      ref={onHost}
    >
      {gl ? (
        <GlView
          baseId={baseId}
          layers={byLayer}
          visibleLayers={visibleLayers}
          mode={mode}
          lite={lite}
          quality={quality}
          view={t}
          width={fitT.width}
          height={fitT.height}
          viewTransition={viewTransition}
          stageBox={boxRef}
          resolveSvgSrc={resolveSvgSrc}
          onStatus={onGlStatus}
          fps={fps}
        />
      ) : null}
      <div
        className="stage-box"
        ref={onStageEl}
        style={{
          width: STAGE_W,
          height: STAGE_H,
          transform: `translate(${t.tx}px, ${t.ty}px) scale(${t.scale})`,
          transition: viewTransition,
          visibility: t.scale > 0 ? undefined : 'hidden',
          perspective: styles3d ? PERSPECTIVE_3D : undefined,
        }}
      >
        <div
          className={`stage-tilt${styles3d ? ' is-3d' : ''}${tilted && orbit?.live ? ' is-live' : ''}`}
          style={{ transform: !styles3d ? undefined : tilted ? tilt3d(orbit ?? DEFAULT_ORBIT) : TILT_FLAT }}
        >
          {LAYERS.map((layer, i) => {
            const z = styles3d ? (tilted ? (i - (LAYERS.length - 1) / 2) * LAYER_GAP_Z : 0) : null;
            const off = visibleLayers != null && !visibleLayers.includes(layer);
            return (
              <Fragment key={layer}>
                <LayerView
                  layer={layer}
                  baseId={baseId}
                  items={byLayer[layer]}
                  z={z}
                  hidden={off && !view3d}
                  dimmed={view3d && (off || (dimmedLayers != null && dimmedLayers.includes(layer)))}
                  active={view3d && activeLayer === layer}
                  fps={fps}
                  lite={lite}
                  still={still}
                  scale={t.scale}
                  gl={gl}
                  onItemPointerDown={onItemPointerDown}
                  resolveSvgSrc={resolveSvgSrc}
                />
                {view3d && layerExtra ? (
                  <div className="stage-layer-ui" style={z == null ? undefined : { transform: `translateZ(${z + 2}px)` }}>
                    {layerExtra(layer, t.scale * FIT_3D * (orbit?.zoom ?? 1))}
                  </div>
                ) : null}
              </Fragment>
            );
          })}
        </div>
        {gl ? <GlBadges items={items} status={codeStatus} /> : null}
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
  /** null: flat stage, no 3D transform at all. */
  z: number | null;
  hidden: boolean;
  dimmed: boolean;
  active: boolean;
  fps: number;
  lite: boolean;
  still: boolean;
  scale: number;
  /** GL renderer: no pictures here, only invisible hit boxes (when items take pointer events). */
  gl: boolean;
  onItemPointerDown?: StageProps['onItemPointerDown'];
  resolveSvgSrc?: StageProps['resolveSvgSrc'];
}

const LayerView = memo(function LayerView({
  layer,
  baseId,
  items,
  z,
  hidden,
  dimmed,
  active,
  fps,
  lite,
  still,
  scale,
  gl,
  onItemPointerDown,
  resolveSvgSrc,
}: LayerViewProps) {
  if (hidden) return null;
  if (gl) {
    if (!onItemPointerDown) return null;
    return (
      <div className={`stage-layer stage-layer--${layer}`} data-layer={layer}>
        {items.map((it) => (
          <HitBox key={it.id} item={it} onPointerDown={onItemPointerDown} />
        ))}
      </div>
    );
  }
  return (
    <div
      className={`stage-layer stage-layer--${layer}${active ? ' is-active' : ''}${dimmed ? ' is-dimmed' : ''}`}
      data-layer={layer}
      style={z == null ? undefined : { transform: `translateZ(${z}px)` }}
    >
      {baseId ? <BaseImg key={`${baseId}/${layer}`} src={baseLayerUrl(baseId, layer)} still={still} /> : null}
      {items.map((it) => (
        <ItemView
          key={it.id}
          item={it}
          svgSrc={it.kind === 'svg' ? (resolveSvgSrc?.(it) ?? defaultSvgSrc(it)) : undefined}
          fps={fps}
          lite={lite}
          still={still}
          scale={scale}
          onPointerDown={onItemPointerDown}
        />
      ))}
    </div>
  );
});

/**
 * Base scene layer art. Hidden if it fails to load (the sky layer keeps its gradient underneath). `still`: the static
 * variant; otherwise an animated layer (twinkling sky, chimney smoke) is its own compositing layer (.stage-anim), so its
 * repaints every frame do not re-raster the other layers' art and the items.
 */
function BaseImg({ src: src0, still }: { src: string; still: boolean }) {
  const [failed, setFailed] = useState(false);
  const src = still ? stillSrc(src0) : src0;
  const { animated } = useSvgInfo(still ? null : src);
  if (failed) return null;
  return (
    <img
      className={`stage-base${animated ? ' stage-anim' : ''}`}
      src={src}
      alt=""
      draggable={false}
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}

/** GL renderer: an item's invisible hit box (same box and transform as ItemView, no content, no effects). */
const HitBox = memo(function HitBox({ item, onPointerDown }: { item: Item; onPointerDown: NonNullable<StageProps['onItemPointerDown']> }) {
  return (
    <div
      className={`stage-item stage-item--${item.kind}`}
      data-item-id={item.id}
      style={{
        width: item.w,
        height: item.h,
        pointerEvents: 'auto',
        transform: `translate(${item.x - item.w / 2}px, ${item.y - item.h / 2}px) rotate(${item.rot || 0}deg)${item.flip ? ' scaleX(-1)' : ''}`,
      }}
      onPointerDown={(e) => onPointerDown(item, e)}
    />
  );
});

/** GL renderer: error / paused badges of code and tixy items (the DOM renderer shows them in CodeCanvas). */
function GlBadges({ items, status }: { items: Item[]; status: Record<string, string> }) {
  const ids = Object.keys(status);
  if (!ids.length) return null;
  return (
    <div className="stage-gl-badges">
      {items
        .filter((it) => status[it.id])
        .map((it) => (
          <div
            key={it.id}
            className="stage-item"
            style={{
              width: it.w,
              height: it.h,
              transform: `translate(${it.x - it.w / 2}px, ${it.y - it.h / 2}px) rotate(${it.rot || 0}deg)`,
            }}
          >
            <div className="stage-code-badge">{status[it.id]}</div>
          </div>
        ))}
    </div>
  );
}
