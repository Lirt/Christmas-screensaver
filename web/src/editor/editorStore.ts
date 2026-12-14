/**
 * Editor-level state (TECH-PLAN §10 Editor, steps 8-9). One zustand store, `useEditor`, shared by the shell
 * (EditorScreen, SceneView, Panel) and the tab panels in ./tabs. Item changes go through ./actions.ts (undo aware).
 *
 * How a tab plugs in (BrushesTab, AiTab, ...): a tab is a prop-less component rendered inside the panel while it
 * is the active tab and the panel is open. It reads/writes this store and calls the actions:
 *
 *   State (read with `useEditor((s) => s.x)`):
 *     layout       'portrait' | 'landscape' | 'laptop'  (grids adapt: 6 / 3 / 4 columns)
 *     tab, panelOpen          active tab and whether the panel is open (laptop: always open)
 *     selectedId              selected item id or null (the item itself: useSceneStore(s => s.items[id]))
 *     activeLayer             layer for new items; `layerPicked` = the user chose it in the Layers tab
 *     view3d                  layers pulled apart in 3D (view only: drag orbits, no editing on the scene)
 *     orbit                   3D pose {yaw, pitch, zoom, live}; reset when 3D is left
 *     dimmedLayers            layers shown see-through in 3D (the eye buttons); reset when 3D is left
 *     visibleLayers           layer filter (laptop combo, Layers tab solo toggle): layers drawn and hit-testable (all four by default)
 *     readOnly                true while voting (voteState != 'closed'); actions refuse and toast
 *     zoom, view, viewport    zoom factor (1 = whole scene), Stage viewTransform, visible free area (host px)
 *     homeZoom, viewMode      zoom of the default view (phones: fill the height) and 'home' | 'whole' | 'free'
 *     gesture                 non-null while a pointer gesture runs on the scene (toolbar hides)
 *     sceneTool               the active one-finger tool (see below) or null
 *     undoCount, redoCount    entries on the undo stack / on the redo stack (undone changes)
 *
 *   Store actions (call `useEditor.getState().x(...)`):
 *     setTab(tab)  toggleTab(tab)  toggleAi()  setPanelOpen(open)  select(id | null)  setActiveLayer(layer)
 *     setView3d(on)  zoomTo(z, anchor?)  zoomBy(f, anchor?)  panBy(dx, dy)  resetView() (whole)  goHome()  centerOn(stageX, stageY)
 *     setSceneTool(tool | null)  showToast(text)
 *
 *   Helpers (exported functions): clientToStagePoint(clientX, clientY), viewCenterStage(), defaultLayerForNew(hint?)
 *
 *   Item actions (./actions.ts): addItem(draft, opts?), addItemAtViewCenter(draft, opts?), updateItem(id, fields,
 *     opts?), removeItem(id), duplicateItem(id, opts?), bringForward(id), sendBackward(id), moveToLayer(id, layer),
 *     toggleEffect(id, effect), nudge(id, dx, dy), undo(), redo(), topZ(layer), fetchSvgMarkup(item).
 *
 * Drawing hook point (Brushes tab): while a `SceneTool` is set, a one-finger press on the scene (also over items)
 * goes to the tool instead of selecting/moving; two fingers still pan and pinch-zoom the view (the tool gets
 * onCancel when the second finger lands). Mouse/pen work the same. Register it in an effect while the tab is
 * mounted and clear it on unmount:
 *
 *   useEffect(() => { useEditor.getState().setSceneTool(tool); return () => useEditor.getState().setSceneTool(null) }, [tool])
 *
 * Points passed to the tool are stage coordinates (1920x1080). `tool.Overlay` (optional) renders inside the Stage
 * overlay, i.e. in stage coordinates, above all layers (e.g. the stroke being drawn).
 */
import { create } from 'zustand';
import type { ComponentType } from 'react';
import { LAYERS, STAGE_H, STAGE_W, clamp, type Layer } from '@shared';
import {
  DEFAULT_ORBIT,
  ORBIT_PITCH_MAX,
  ORBIT_YAW_MAX,
  ORBIT_ZOOM_MAX,
  ORBIT_ZOOM_MIN,
  type Orbit3d,
  type ViewTransform,
} from '../stage';
import { api, useSceneStore } from '../sync';

/** 'ai' (AI & code) has no tab-bar button: the top-row "AI & code" button opens it. */
export type EditorTab = 'add' | 'brushes' | 'pen' | 'edit' | 'layers' | 'ai';
export type LayoutMode = 'portrait' | 'landscape' | 'laptop';
/**
 * Which view the user is in: 'home' = the default (phones: the scene fills the free height, wider than the screen,
 * drag sideways; laptop: the whole scene), 'whole' = the whole scene letterboxed (zoom 1), 'free' = zoomed/panned by hand.
 * 'home' and 'whole' follow screen changes (rotation, panel open/close); 'free' keeps what the user set.
 */
export type ViewMode = 'home' | 'whole' | 'free';
export type GestureKind = 'pan' | 'pinch' | 'move' | 'resize' | 'rotate' | 'tool';

/** A rectangle in host (editor screen) px. */
export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface StagePoint {
  x: number;
  y: number;
}

/** One-finger tool on the scene (brushes, magic pen). Points are stage px. */
export interface SceneTool {
  /** For debugging / telling tools apart. */
  id: string;
  /** CSS cursor on the scene while the tool is active (laptop). */
  cursor?: string;
  onStart(p: StagePoint, e: PointerEvent): void;
  onMove(p: StagePoint, e: PointerEvent): void;
  onEnd(p: StagePoint, e: PointerEvent): void;
  /** Discard the stroke in progress (a second finger arrived, the pointer was cancelled, the tool was removed). */
  onCancel(): void;
  /** Rendered in the Stage overlay (stage coordinates). */
  Overlay?: ComponentType;
}

export interface EditorState {
  layout: LayoutMode;
  tab: EditorTab;
  /** The tab that was open before AI & code (the laptop dock goes back to it when the AI button is tapped again). */
  prevTab: Exclude<EditorTab, 'ai'>;
  panelOpen: boolean;
  selectedId: string | null;
  activeLayer: Layer;
  layerPicked: boolean;
  view3d: boolean;
  orbit: Orbit3d;
  dimmedLayers: Layer[];
  visibleLayers: Layer[];
  readOnly: boolean;
  zoom: number;
  /** Zoom of the home view (1 = whole; > 1 on phones: the scene fills the free height). Set by the shell. */
  homeZoom: number;
  viewMode: ViewMode;
  /** Offset (host px) added to the fit position; 0,0 at zoom 1. */
  pan: { x: number; y: number };
  /** Fit transform at zoom 1 (set by the shell). */
  base: ViewTransform;
  /** Visible free area, host px (set by the shell). */
  viewport: Rect;
  /** Effective Stage viewTransform. */
  view: ViewTransform;
  gesture: GestureKind | null;
  sceneTool: SceneTool | null;
  toast: { id: number; text: string } | null;
  undoCount: number;
  redoCount: number;

  setTab: (tab: EditorTab) => void;
  /** Tab bar tap: open that tab, or collapse the panel if it is already the open tab (phones). */
  toggleTab: (tab: EditorTab) => void;
  /** The top-row "AI & code" button: open that content, or (when already shown) close it / go back to the previous tab. */
  toggleAi: () => void;
  setPanelOpen: (open: boolean) => void;
  select: (id: string | null) => void;
  setActiveLayer: (layer: Layer) => void;
  /** Back to automatic: each new thing goes on its natural layer (brushes/magic pen: front). */
  clearLayerPick: () => void;
  setView3d: (on: boolean) => void;
  /** Turns/tips/zooms the 3D stack (clamped). `live` = a drag is running (no easing). */
  setOrbit: (o: Partial<Orbit3d>) => void;
  toggleDimmed: (layer: Layer) => void;
  /** Laptop layer filter. One visible layer also becomes the active layer for new items. */
  setVisibleLayers: (layers: Layer[]) => void;
  zoomTo: (z: number, anchor?: { x: number; y: number }) => void;
  zoomBy: (f: number, anchor?: { x: number; y: number }) => void;
  panBy: (dx: number, dy: number) => void;
  /** Sets zoom and pan together (pinch), clamped. */
  setZoomPan: (z: number, pan: { x: number; y: number }) => void;
  /** The whole scene (zoom 1); also leaves 3D. */
  resetView: () => void;
  /** The home view (phones: fill the height, centred; elsewhere = whole); also leaves 3D. */
  goHome: () => void;
  /** Pans so the stage point is in the middle of the viewport (keeps zoom). */
  centerOn: (x: number, y: number) => void;
  setSceneTool: (tool: SceneTool | null) => void;
  showToast: (text: string) => void;
  setGesture: (g: GestureKind | null) => void;
  /** Shell only. */
  setLayout: (layout: LayoutMode) => void;
  setViewGeometry: (base: ViewTransform, viewport: Rect, homeZoom?: number) => void;
  setReadOnly: (ro: boolean) => void;
  reset: () => void;
}

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 5;

/** Keeps one axis of the scene in (or covering) the viewport. A scene smaller than the viewport stays centred on the fit. */
function clampAxis(p: number, base: number, baseSize: number, size: number, v0: number, v1: number): number {
  const vs = v1 - v0;
  if (size <= vs) return (baseSize - size) / 2;
  const s = base + p;
  return Math.min(v0, Math.max(v1 - size, s)) - base;
}

/** Clamps zoom/pan so the scene stays in (or covers) the viewport, and derives the Stage transform. */
function settle(base: ViewTransform, viewport: Rect, zoom: number, pan: { x: number; y: number }) {
  const z = clamp(zoom, MIN_ZOOM, MAX_ZOOM);
  let px = pan.x;
  let py = pan.y;
  if (z <= 1.001) {
    px = 0;
    py = 0;
  } else {
    px = clampAxis(px, base.tx, STAGE_W * base.scale, STAGE_W * base.scale * z, viewport.x0, viewport.x1);
    py = clampAxis(py, base.ty, STAGE_H * base.scale, STAGE_H * base.scale * z, viewport.y0, viewport.y1);
  }
  return {
    zoom: z,
    pan: { x: px, y: py },
    view: { scale: base.scale * z, tx: base.tx + px, ty: base.ty + py },
  };
}

/** The home view: `homeZoom`, centred on the fit (so the scene's middle stays where the whole scene's middle is). */
function homeState(base: ViewTransform, viewport: Rect, homeZoom: number) {
  const z = clamp(homeZoom, MIN_ZOOM, MAX_ZOOM);
  const pan = { x: (-(z - 1) * STAGE_W * base.scale) / 2, y: (-(z - 1) * STAGE_H * base.scale) / 2 };
  return { viewMode: 'home' as ViewMode, ...settle(base, viewport, z, pan) };
}

const initialView = { scale: 0, tx: 0, ty: 0 };

const initial = {
  layout: 'portrait' as LayoutMode,
  tab: 'add' as EditorTab,
  prevTab: 'add' as Exclude<EditorTab, 'ai'>,
  panelOpen: true,
  selectedId: null as string | null,
  activeLayer: 'middle' as Layer,
  layerPicked: false,
  view3d: false,
  orbit: DEFAULT_ORBIT,
  dimmedLayers: [] as Layer[],
  visibleLayers: [...LAYERS] as Layer[],
  readOnly: false,
  zoom: 1,
  homeZoom: 1,
  viewMode: 'home' as ViewMode,
  pan: { x: 0, y: 0 },
  base: initialView,
  viewport: { x0: 0, y0: 0, x1: 0, y1: 0 },
  view: initialView,
  gesture: null as GestureKind | null,
  sceneTool: null as SceneTool | null,
  toast: null as { id: number; text: string } | null,
  undoCount: 0,
  redoCount: 0,
};

/** What leaving the 3D view resets. */
const LEAVE_3D = { view3d: false, orbit: DEFAULT_ORBIT, dimmedLayers: [] as Layer[] };

let toastId = 0;
let toastTimer: ReturnType<typeof setTimeout> | null = null;

export const useEditor = create<EditorState>()((set, get) => ({
  ...initial,

  setTab: (tab) => {
    const cur = get().tab;
    set({ tab, panelOpen: true, ...(tab === 'ai' && cur !== 'ai' ? { prevTab: cur } : {}) });
  },
  toggleTab: (tab) => {
    const s = get();
    if (s.layout !== 'laptop' && s.tab === tab && s.panelOpen) set({ panelOpen: false });
    else s.setTab(tab);
  },
  toggleAi: () => {
    const s = get();
    if (s.tab === 'ai' && s.panelOpen) {
      if (s.layout === 'laptop') set({ tab: s.prevTab });
      else set({ panelOpen: false });
    } else s.setTab('ai');
  },
  setPanelOpen: (open) => set({ panelOpen: get().layout === 'laptop' ? true : open }),
  select: (id) => {
    if (get().selectedId !== id) set({ selectedId: id });
  },
  setActiveLayer: (layer) => set({ activeLayer: layer, layerPicked: true }),
  clearLayerPick: () => set({ layerPicked: false }),
  setView3d: (on) => {
    if (on) set({ ...settle(get().base, get().viewport, 1, { x: 0, y: 0 }), viewMode: 'whole', view3d: true, orbit: DEFAULT_ORBIT, selectedId: null });
    else set({ ...LEAVE_3D, ...homeState(get().base, get().viewport, get().homeZoom) });
  },
  setOrbit: (o) => {
    const c = get().orbit;
    set({
      orbit: {
        yaw: clamp(o.yaw ?? c.yaw, -ORBIT_YAW_MAX, ORBIT_YAW_MAX),
        pitch: clamp(o.pitch ?? c.pitch, -ORBIT_PITCH_MAX, ORBIT_PITCH_MAX),
        zoom: clamp(o.zoom ?? c.zoom, ORBIT_ZOOM_MIN, ORBIT_ZOOM_MAX),
        live: o.live ?? c.live,
      },
    });
  },
  toggleDimmed: (layer) => {
    const d = get().dimmedLayers;
    set({ dimmedLayers: d.includes(layer) ? d.filter((l) => l !== layer) : [...d, layer] });
  },
  setVisibleLayers: (layers) => {
    const next = LAYERS.filter((l) => layers.includes(l));
    if (!next.length) return; // never an empty scene
    const cur = get().visibleLayers;
    if (next.length === cur.length && next.every((l, i) => l === cur[i])) return;
    const patch: Partial<EditorState> = { visibleLayers: next };
    // One layer in view -> new things land there; also never leave the active layer out of sight.
    if (next.length === 1 || !next.includes(get().activeLayer)) {
      patch.activeLayer = next[0];
      patch.layerPicked = true;
    }
    set(patch);
  },
  zoomTo: (nz, anchor) => {
    const s = get();
    const a = anchor ?? { x: (s.viewport.x0 + s.viewport.x1) / 2, y: (s.viewport.y0 + s.viewport.y1) / 2 };
    const z = clamp(nz, MIN_ZOOM, MAX_ZOOM);
    const lx = (a.x - s.base.tx - s.pan.x) / s.zoom;
    const ly = (a.y - s.base.ty - s.pan.y) / s.zoom;
    set({ viewMode: 'free', ...settle(s.base, s.viewport, z, { x: a.x - s.base.tx - lx * z, y: a.y - s.base.ty - ly * z }) });
  },
  zoomBy: (f, anchor) => get().zoomTo(get().zoom * f, anchor),
  panBy: (dx, dy) => {
    const s = get();
    if (s.zoom <= 1.001) return;
    set({ viewMode: 'free', ...settle(s.base, s.viewport, s.zoom, { x: s.pan.x + dx, y: s.pan.y + dy }) });
  },
  setZoomPan: (z, pan) => {
    const s = get();
    set({ viewMode: 'free', ...settle(s.base, s.viewport, z, pan) });
  },
  resetView: () => {
    const s = get();
    set({ ...settle(s.base, s.viewport, 1, { x: 0, y: 0 }), viewMode: 'whole', ...LEAVE_3D });
  },
  goHome: () => {
    const s = get();
    set({ ...homeState(s.base, s.viewport, s.homeZoom), ...LEAVE_3D });
  },
  centerOn: (x, y) => {
    const s = get();
    const cx = (s.viewport.x0 + s.viewport.x1) / 2;
    const cy = (s.viewport.y0 + s.viewport.y1) / 2;
    const k = s.base.scale * s.zoom;
    set({ viewMode: 'free', ...settle(s.base, s.viewport, s.zoom, { x: cx - s.base.tx - x * k, y: cy - s.base.ty - y * k }) });
  },
  setSceneTool: (tool) => {
    const prev = get().sceneTool;
    if (prev === tool) return;
    if (prev && get().gesture === 'tool') prev.onCancel();
    set({ sceneTool: tool });
  },
  showToast: (text) => {
    if (toastTimer) clearTimeout(toastTimer);
    set({ toast: { id: ++toastId, text } });
    toastTimer = setTimeout(() => set({ toast: null }), 2600);
  },
  setGesture: (g) => {
    if (get().gesture !== g) set({ gesture: g });
  },
  setLayout: (layout) => {
    if (get().layout === layout) return;
    set({ layout, panelOpen: layout === 'laptop' ? true : get().panelOpen });
  },
  setViewGeometry: (base, viewport, homeZoom = 1) => {
    const s = get();
    const view =
      s.viewMode === 'home' ? homeState(base, viewport, homeZoom) : s.viewMode === 'whole' ? settle(base, viewport, 1, { x: 0, y: 0 }) : settle(base, viewport, s.zoom, s.pan);
    set({ base, viewport, homeZoom, ...view });
  },
  setReadOnly: (ro) => {
    if (get().readOnly === ro) return;
    set(ro ? { readOnly: true, selectedId: null } : { readOnly: false });
  },
  /** Back to defaults for a new scene; keeps the screen geometry (set by the shell's layout effects). */
  reset: () => {
    const s = get();
    set({ ...initial, layout: s.layout, panelOpen: true, base: s.base, viewport: s.viewport, homeZoom: s.homeZoom, ...homeState(s.base, s.viewport, s.homeZoom) });
  },
}));

/** The layers the Stage should draw: the filter (laptop combo, Layers tab "only this layer" toggle), or null (= all) when all four are on. */
export const selectVisibleLayers = (s: EditorState): Layer[] | null =>
  s.visibleLayers.length < LAYERS.length ? s.visibleLayers : null;

// ---------- non-reactive helpers ----------

let hostEl: HTMLElement | null = null;

/** Shell only: the element the Stage fills (its top-left is the origin of `view`). */
export function setSceneHost(el: HTMLElement | null) {
  if (hostEl && hostEl !== el) hostEl.classList.remove('stage-busy', 'stage-moving');
  hostEl = el;
  markGesture();
}

/**
 * Performance: while a gesture runs, the scene host gets `stage-busy` (stage.css pauses the decorations' animations)
 * and, while the view itself moves (pan, pinch, minimap drag), `stage-moving` (the stage is one composited layer, so a
 * pan frame moves pixels instead of repainting every item). Set imperatively: no React render per gesture change.
 */
function markGesture() {
  if (!hostEl) return;
  const g = useEditor.getState().gesture;
  hostEl.classList.toggle('stage-busy', g != null);
  hostEl.classList.toggle('stage-moving', g === 'pan' || g === 'pinch');
}
useEditor.subscribe((s, prev) => {
  if (s.gesture !== prev.gesture) markGesture();
});

/** Client (viewport) point -> stage point, using the current view. */
export function clientToStagePoint(clientX: number, clientY: number): StagePoint {
  const r = hostEl?.getBoundingClientRect() ?? { left: 0, top: 0 };
  const v = useEditor.getState().view;
  const s = v.scale || 1;
  return { x: (clientX - r.left - v.tx) / s, y: (clientY - r.top - v.ty) / s };
}

/** Client (viewport) position of the scene host's top-left: add it to host px to get client px. */
export function sceneHostOrigin(): { left: number; top: number } {
  const r = hostEl?.getBoundingClientRect();
  return { left: r?.left ?? 0, top: r?.top ?? 0 };
}

/** Stage point -> host px. */
export function stageToHost(x: number, y: number): { x: number; y: number } {
  const v = useEditor.getState().view;
  return { x: v.tx + x * v.scale, y: v.ty + y * v.scale };
}

/** The stage point in the middle of what the user currently sees (clamped to the stage). */
export function viewCenterStage(): StagePoint {
  const s = useEditor.getState();
  const v = s.view;
  if (!v.scale) return { x: STAGE_W / 2, y: STAGE_H / 2 };
  const cx = (s.viewport.x0 + s.viewport.x1) / 2;
  const cy = (s.viewport.y0 + s.viewport.y1) / 2;
  return {
    x: clamp((cx - v.tx) / v.scale, 0, STAGE_W),
    y: clamp((cy - v.ty) / v.scale, 0, STAGE_H),
  };
}

/**
 * Layer for a new item: always Front (on top of the base art, so it is never hidden behind a mountain), unless the
 * user picked a layer in the Layers tab (an explicit choice) or Front is filtered out of view (then the active layer).
 */
export function defaultLayerForNew(): Layer {
  const s = useEditor.getState();
  if (s.layerPicked) return s.activeLayer;
  return s.visibleLayers.includes('front') ? 'front' : s.activeLayer;
}

/**
 * Tells the server which layer the user picked, so the user's AI (MCP) puts new things there too (an explicit
 * `layer` from the agent still wins). Best effort: a failed call is ignored, the next pick sends it again.
 */
useEditor.subscribe((s, prev) => {
  if (s.layerPicked === prev.layerPicked && (!s.layerPicked || s.activeLayer === prev.activeLayer)) return;
  const { sceneId, key } = useSceneStore.getState();
  if (sceneId && key) void api.setPickedLayer(sceneId, key, s.layerPicked ? s.activeLayer : null).catch(() => {});
});
