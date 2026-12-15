// The scene in the editor: <Stage> with the editor's zoom/pan, and every pointer gesture on it
// (select, move, pinch-resize/rotate an item, pan, pinch-zoom, double-tap zoom, wheel, sticker drop, scene tools).
import { useCallback, useEffect, useRef, type DragEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { STAGE_H, STAGE_W, clamp, type Item } from '@shared';
import { Stage } from '../stage';
import { api, setDragPreview, useItems, useSceneStore, useSvgResolver } from '../sync';
import { layerEyes } from './Layer3dEyes';
import { clientToStagePoint, selectVisibleLayers, setSceneHost, useEditor, type EditorTab } from './editorStore';
import { useOrbit3d } from './useOrbit3d';
import { normRot, pickItem, sizeFor, updateItem } from './actions';
import { SelectionOverlay } from './SelectionOverlay';
import { STICKER_DRAG_MIME, addStickerAt } from './placeSticker';

type Pt = { x: number; y: number };

type Gesture =
  | { kind: 'idle' }
  /**
   * One pointer down, not moved past the threshold yet. `deferred` (touch on an item): the item is not selected yet.
   * A drag selects it and moves it, a quick lift selects it, a long hold or a second finger does nothing to it.
   */
  | { kind: 'pending'; id: number; start: Pt; item: Item | null; t: number; deferred: boolean }
  /** `restore`: this drag selected the item (it was not selected before): a second finger puts the old selection back. */
  | { kind: 'move'; id: number; start: Pt; item0: Item; restore?: { sel: string | null; tab: EditorTab; panelOpen: boolean } }
  | { kind: 'pan'; id: number; last: Pt }
  | { kind: 'pinchView'; ids: [number, number]; startDist: number; l: Pt; startZoom: number }
  | { kind: 'pinchItem'; ids: [number, number]; startDist: number; startAngle: number; startMid: Pt; item0: Item }
  /** A drawing tool owns the finger. Still a tap (short, hardly moved) on release = select what is under it instead. */
  | { kind: 'tool'; id: number; start: Pt; t: number; item: Item | null; moved: boolean }
  /** Ignore everything until all pointers are up. */
  | { kind: 'dead' };

const TAP_SLOP_MOUSE = 4;
const TAP_SLOP_TOUCH = 9;
const DOUBLE_TAP_MS = 320;
/** A drawing tool: a press shorter than this that hardly moved is a tap (selects), not a stroke. */
const TOOL_TAP_MS = 300;
const TOOL_TAP_SLOP = 8;
/** Touch on an item: lifting sooner than this without moving is a tap (selects); a longer hold selects nothing. */
const TOUCH_TAP_MS = 350;

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a: Pt, b: Pt) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const angle = (a: Pt, b: Pt) => (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;

export function SceneView({ baseId }: { baseId: string | null }) {
  const items = useItems();
  const view = useEditor((s) => s.view);
  const view3d = useEditor((s) => s.view3d);
  const activeLayer = useEditor((s) => s.activeLayer);
  const orbit = useEditor((s) => s.orbit);
  const visibleLayers = useEditor(selectVisibleLayers);
  const animate = useEditor((s) => s.gesture == null && s.base.scale > 0);
  const tool = useEditor((s) => s.sceneTool);
  const zoomed = useEditor((s) => s.zoom > 1.01);
  const panning = useEditor((s) => s.gesture === 'pan' || s.gesture === 'pinch');
  const resolveSvg = useSvgResolver();

  const hostRef = useRef<HTMLDivElement | null>(null);
  const pointers = useRef(new Map<number, Pt>());
  const g = useRef<Gesture>({ kind: 'idle' });
  const itemHit = useRef<Item | null>(null);
  const lastTap = useRef<{ t: number; p: Pt } | null>(null);
  /** Every finger on the page (not only on the scene), so a finger on the sheet or a button still counts as "two fingers". */
  const touchIds = useRef(new Set<number>());
  /**
   * iOS Safari can cancel pointers and then send a lone pointerup for the remaining finger, so the pointer map alone
   * cannot tell a tap from the tail of a pinch. This sequence (first finger down .. `touches.length === 0`) saw two
   * fingers, a pointercancel or a WebKit gesturestart: nothing in it may select or drag. Only the touch events reset it.
   */
  const multi = useRef(false);
  /** Most touches seen at once in this sequence (window touchstart `e.touches.length`). A tap needs this to be 1. */
  const maxTouches = useRef(0);
  /** A right-button press on the scene: a click without moving turns the tool off / deselects; a drag pans the view. */
  const rightClick = useRef<{ id: number; start: Pt; moved: boolean } | null>(null);

  // Sandbox runtime status of code/tixy items -> server (so agents see their errors). Deduped per item.
  const sentStatus = useRef(new Map<string, string>());
  const onCodeStatus = useCallback((itemId: string, status: string) => {
    if (sentStatus.current.get(itemId) === status) return;
    const cur = useSceneStore.getState().items[itemId];
    if (!cur) return;
    if (!sentStatus.current.has(itemId) && (cur.status ?? 'ok') === status) return; // server already knows
    sentStatus.current.set(itemId, status);
    const key = useSceneStore.getState().key;
    if (key) void api.setItemStatus(itemId, key, status).catch(() => sentStatus.current.delete(itemId));
  }, []);

  useOrbit3d(hostRef); // 3D is view only: this hook takes over the pointers on the scene while it is on

  const onHost = useCallback((el: HTMLDivElement | null) => {
    hostRef.current = el;
    setSceneHost(el);
  }, []);

  /** Host-relative point of a client point. */
  const hostPt = (clientX: number, clientY: number): Pt => {
    const r = hostRef.current?.getBoundingClientRect() ?? { left: 0, top: 0 };
    return { x: clientX - r.left, y: clientY - r.top };
  };

  // Stage calls this before the event bubbles to the host's onPointerDown.
  const onItemPointerDown = useCallback((item: Item) => {
    itemHit.current = item;
  }, []);

  const cancelCurrent = () => {
    const cur = g.current;
    if (cur.kind === 'move' || cur.kind === 'pinchItem') setDragPreview(cur.item0.id, null);
    if (cur.kind === 'tool') useEditor.getState().sceneTool?.onCancel();
  };

  /** A drag that selected its item on the way: a second finger undoes that, the gesture is not about the item. */
  const undoDragSelect = () => {
    const mv = g.current;
    if (mv.kind === 'move' && mv.restore && mv.restore.sel !== mv.item0.id) {
      const r = mv.restore;
      useEditor.getState().select(r.sel);
      useEditor.setState({ tab: r.tab, panelOpen: r.panelOpen });
    }
  };

  // A second finger that lands outside the scene (on the sheet, a button, the minimap) never reaches the scene's own
  // pointerdown, so the first finger would still look like a lone tap or drag. Track all touches on the page: any
  // second finger in the sequence ends the select/move gesture, and nothing in that sequence may select or drag.
  useEffect(() => {
    const ids = touchIds.current;
    const down = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return;
      if (e.isPrimary) ids.clear(); // a new first finger: forget fingers whose pointerup got lost
      ids.add(e.pointerId);
      const host = hostRef.current;
      if (ids.size < 2 || (host && e.target instanceof Node && host.contains(e.target))) return; // the scene handles its own
      const cur = g.current;
      if (cur.kind !== 'pending' && cur.kind !== 'move') return;
      killSelectMove();
    };
    const up = (e: PointerEvent) => {
      if (e.pointerType === 'touch') ids.delete(e.pointerId);
    };
    /** A select/drag in progress ends for good (a pinch or a stroke is left alone). */
    const killSelectMove = () => {
      const cur = g.current;
      if (cur.kind !== 'pending' && cur.kind !== 'move') return;
      undoDragSelect();
      if (cur.kind === 'move') setDragPreview(cur.item0.id, null);
      g.current = { kind: 'dead' };
      useEditor.getState().setGesture(null);
    };
    const cancel = (e: PointerEvent) => {
      up(e);
      if (e.pointerType !== 'touch') return;
      // The system took a finger (iOS does this for its own gestures): nothing more in this sequence selects or drags.
      multi.current = true;
      undoDragSelect();
      cancelCurrent();
      g.current = { kind: 'dead' };
      useEditor.getState().setGesture(null);
    };
    const touchStart = (e: TouchEvent) => {
      if (e.touches.length <= 1) {
        multi.current = false; // a new sequence (this also heals a lost touchend)
        maxTouches.current = 1;
        return;
      }
      maxTouches.current = Math.max(maxTouches.current, e.touches.length);
      multi.current = true;
      killSelectMove();
    };
    const touchEnd = (e: TouchEvent) => {
      if (e.touches.length === 0) {
        multi.current = false;
        maxTouches.current = 0;
        ids.clear();
      }
    };
    const gestureStart = () => {
      multi.current = true; // WebKit saw a pinch/rotate: whatever the pointers say, this is not a tap
      killSelectMove();
    };
    const clear = () => {
      ids.clear();
      multi.current = false;
      maxTouches.current = 0;
    };
    const opts = { capture: true, passive: true } as const;
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', cancel, true);
    window.addEventListener('touchstart', touchStart, opts);
    window.addEventListener('touchend', touchEnd, opts);
    window.addEventListener('touchcancel', touchEnd, opts);
    window.addEventListener('gesturestart', gestureStart, opts);
    window.addEventListener('blur', clear);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', cancel, true);
      window.removeEventListener('touchstart', touchStart, opts);
      window.removeEventListener('touchend', touchEnd, opts);
      window.removeEventListener('touchcancel', touchEnd, opts);
      window.removeEventListener('gesturestart', gestureStart, opts);
      window.removeEventListener('blur', clear);
    };
  }, []);

  const startTwoFinger = () => {
    undoDragSelect();
    const ed = useEditor.getState();
    const ids = [...pointers.current.keys()].slice(0, 2) as [number, number];
    const a = pointers.current.get(ids[0])!;
    const b = pointers.current.get(ids[1])!;
    const cur = g.current;
    const sel = ed.selectedId ? useSceneStore.getState().items[ed.selectedId] : undefined;
    const onSelected =
      !!sel &&
      !ed.readOnly &&
      !ed.view3d &&
      !ed.sceneTool &&
      (((cur.kind === 'pending' || cur.kind === 'move') && (cur.kind === 'pending' ? cur.item?.id : cur.item0.id) === sel.id) ||
        itemHit.current?.id === sel.id);
    cancelCurrent();
    if (onSelected && sel) {
      g.current = { kind: 'pinchItem', ids, startDist: Math.max(1, dist(a, b)), startAngle: angle(a, b), startMid: mid(a, b), item0: sel };
      ed.setGesture('resize');
    } else {
      const m = mid(a, b);
      const l = { x: (m.x - ed.base.tx - ed.pan.x) / ed.zoom, y: (m.y - ed.base.ty - ed.pan.y) / ed.zoom };
      g.current = { kind: 'pinchView', ids, startDist: Math.max(1, dist(a, b)), l, startZoom: ed.zoom };
      ed.setGesture('pinch');
    }
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const hit = itemHit.current;
    itemHit.current = null;
    // Mouse: left = select/move (or the tool), right or middle = drag the view (also over items).
    const mousePan = e.pointerType === 'mouse' && (e.button === 1 || e.button === 2);
    if (e.pointerType === 'mouse' && e.button !== 0 && !mousePan) return;
    const p = hostPt(e.clientX, e.clientY);
    if (e.isPrimary && pointers.current.size) {
      // A new first finger: any pointer we still track lost its pointerup somewhere. Start clean.
      cancelCurrent();
      pointers.current.clear();
      g.current = { kind: 'idle' };
    }
    pointers.current.set(e.pointerId, p);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic events */
    }
    const ed = useEditor.getState();
    if (mousePan) {
      rightClick.current = e.button === 2 ? { id: e.pointerId, start: p, moved: false } : null;
      if (ed.view3d) {
        g.current = { kind: 'dead' };
        return;
      }
      g.current = { kind: 'pan', id: e.pointerId, last: p };
      if (ed.zoom > 1.001) ed.setGesture('pan'); // at zoom 1 there is nowhere to go (panBy is a no-op)
      return;
    }
    if (pointers.current.size === 2) {
      itemHit.current = hit;
      startTwoFinger();
      itemHit.current = null;
      return;
    }
    if (pointers.current.size > 2) return;
    if (ed.view3d) {
      g.current = { kind: 'dead' };
      return;
    }
    if (ed.sceneTool && !ed.readOnly) {
      g.current = { kind: 'tool', id: e.pointerId, start: p, t: performance.now(), item: hit, moved: false };
      ed.setGesture('tool');
      ed.sceneTool.onStart(clientToStagePoint(e.clientX, e.clientY), e.nativeEvent);
      return;
    }
    const item = hit && !ed.readOnly ? hit : null;
    // A finger lands while another finger is already down elsewhere on the page: this is a multi-finger sequence.
    if (e.pointerType === 'touch' && (multi.current || [...touchIds.current].some((id) => !pointers.current.has(id)))) {
      g.current = { kind: 'dead' };
      return;
    }
    // Mouse and pen select on press; a finger only arms the gesture (two fingers or a long hold must not select).
    const deferred = !!item && e.pointerType === 'touch';
    if (item && !deferred) pickItem(item.id);
    g.current = { kind: 'pending', id: e.pointerId, start: p, item, t: performance.now(), deferred };
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(e.pointerId)) return;
    const p = hostPt(e.clientX, e.clientY);
    pointers.current.set(e.pointerId, p);
    const rc = rightClick.current;
    if (rc && rc.id === e.pointerId && !rc.moved && dist(p, rc.start) >= TAP_SLOP_MOUSE) rc.moved = true;
    const cur = g.current;
    const ed = useEditor.getState();
    switch (cur.kind) {
      case 'tool':
        if (cur.id === e.pointerId) {
          if (!cur.moved && dist(p, cur.start) >= TOOL_TAP_SLOP) cur.moved = true;
          ed.sceneTool?.onMove(clientToStagePoint(e.clientX, e.clientY), e.nativeEvent);
        }
        return;
      case 'pending': {
        if (cur.id !== e.pointerId) return;
        const slop = e.pointerType === 'mouse' ? TAP_SLOP_MOUSE : TAP_SLOP_TOUCH;
        if (dist(p, cur.start) < slop) return;
        if (cur.item) {
          const item0 = useSceneStore.getState().items[cur.item.id] ?? cur.item;
          let restore: { sel: string | null; tab: EditorTab; panelOpen: boolean } | undefined;
          if (cur.deferred) {
            restore = { sel: ed.selectedId, tab: ed.tab, panelOpen: ed.panelOpen };
            pickItem(cur.item.id);
          }
          g.current = { kind: 'move', id: cur.id, start: cur.start, item0, restore };
          ed.setGesture('move');
          onPointerMove(e);
        } else if (ed.zoom > 1.001) {
          g.current = { kind: 'pan', id: cur.id, last: p };
          ed.setGesture('pan');
          ed.panBy(p.x - cur.start.x, p.y - cur.start.y);
        } else {
          g.current = { kind: 'dead' };
        }
        return;
      }
      case 'move': {
        if (cur.id !== e.pointerId) return;
        const s = ed.view.scale || 1;
        const x = clamp(cur.item0.x + (p.x - cur.start.x) / s, 0, STAGE_W);
        const y = clamp(cur.item0.y + (p.y - cur.start.y) / s, 0, STAGE_H);
        setDragPreview(cur.item0.id, { x, y });
        return;
      }
      case 'pan':
        if (cur.id !== e.pointerId) return;
        ed.panBy(p.x - cur.last.x, p.y - cur.last.y);
        cur.last = p;
        return;
      case 'pinchView': {
        const a = pointers.current.get(cur.ids[0]);
        const b = pointers.current.get(cur.ids[1]);
        if (!a || !b) return;
        const z = clamp((cur.startZoom * dist(a, b)) / cur.startDist, 1, 5);
        const m = mid(a, b);
        ed.setZoomPan(z, { x: m.x - ed.base.tx - cur.l.x * z, y: m.y - ed.base.ty - cur.l.y * z });
        return;
      }
      case 'pinchItem': {
        const a = pointers.current.get(cur.ids[0]);
        const b = pointers.current.get(cur.ids[1]);
        if (!a || !b) return;
        const s = ed.view.scale || 1;
        const k = dist(a, b) / cur.startDist;
        const m = mid(a, b);
        const size = sizeFor(cur.item0, cur.item0.w * k);
        setDragPreview(cur.item0.id, {
          ...size,
          rot: normRot(cur.item0.rot + angle(a, b) - cur.startAngle),
          x: clamp(cur.item0.x + (m.x - cur.startMid.x) / s, 0, STAGE_W),
          y: clamp(cur.item0.y + (m.y - cur.startMid.y) / s, 0, STAGE_H),
        });
        return;
      }
      default:
        return;
    }
  };

  const commitPreview = (item0: Item, keys: (keyof Item)[]) => {
    const now = useSceneStore.getState().items[item0.id];
    const preview = useSceneStore.getState().dragPreview[item0.id];
    if (now && preview) {
      const fields: Record<string, unknown> = {};
      const prev: Record<string, unknown> = {};
      let changed = false;
      for (const k of keys) {
        fields[k] = now[k];
        prev[k] = item0[k];
        if (now[k] !== item0[k]) changed = true;
      }
      if (changed) updateItem(item0.id, fields, { prev });
    }
    setDragPreview(item0.id, null);
  };

  const onPointerEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(e.pointerId)) return;
    const p = hostPt(e.clientX, e.clientY);
    pointers.current.delete(e.pointerId);
    const cancelled = e.type === 'pointercancel';
    const cur = g.current;
    const ed = useEditor.getState();
    const rc = rightClick.current;
    if (rc && rc.id === e.pointerId) {
      rightClick.current = null;
      if (!cancelled && !rc.moved) {
        // Right-click: tool on -> back to select mode (Edit tab, same as the badge's Done); else deselect.
        if (ed.sceneTool) ed.setTab('edit');
        else ed.select(null);
      }
    }
    switch (cur.kind) {
      case 'tool':
        if (cur.id === e.pointerId) {
          // Tap selects, drag paints: a tap never becomes a stroke; on an item it selects it (and leaves the brush tab).
          const tap = !cancelled && !cur.moved && performance.now() - cur.t < TOOL_TAP_MS && dist(p, cur.start) < TOOL_TAP_SLOP;
          if (cancelled || tap) ed.sceneTool?.onCancel();
          else ed.sceneTool?.onEnd(clientToStagePoint(e.clientX, e.clientY), e.nativeEvent);
          g.current = { kind: 'idle' };
          if (tap && cur.item && !(e.pointerType === 'touch' && (multi.current || maxTouches.current > 1))) pickItem(cur.item.id);
        }
        break;
      case 'pending':
        if (cur.id === e.pointerId && !cancelled) {
          if (!cur.item) {
            ed.select(null);
            const now = performance.now();
            const lt = lastTap.current;
            if (lt && now - lt.t < DOUBLE_TAP_MS && dist(lt.p, p) < 40) {
              lastTap.current = null;
              if (ed.zoom > ed.homeZoom * 1.05 + 0.01) ed.goHome();
              else ed.zoomTo(Math.max(2.5, ed.homeZoom * 1.8), p);
            } else lastTap.current = { t: now, p };
          } else {
            lastTap.current = null;
            if (cur.deferred && performance.now() - cur.t < TOUCH_TAP_MS && !multi.current && maxTouches.current <= 1) pickItem(cur.item.id);
          }
        }
        g.current = { kind: 'idle' };
        break;
      case 'move':
        if (cur.id === e.pointerId) {
          if (cancelled) setDragPreview(cur.item0.id, null);
          else commitPreview(cur.item0, ['x', 'y']);
          g.current = { kind: 'idle' };
        }
        break;
      case 'pan':
        if (cur.id === e.pointerId) g.current = { kind: 'idle' };
        break;
      case 'pinchItem':
        if (cancelled) setDragPreview(cur.item0.id, null);
        else commitPreview(cur.item0, ['x', 'y', 'w', 'h', 'rot']);
        g.current = { kind: 'dead' };
        break;
      case 'pinchView':
        g.current = { kind: 'dead' };
        break;
      default:
        break;
    }
    if (pointers.current.size === 0) {
      g.current = { kind: 'idle' };
      ed.setGesture(null);
    } else if (g.current.kind === 'idle') ed.setGesture(null);
  };

  // Wheel: plain scroll (mouse wheel or trackpad, any browser) zooms around the cursor, proportionally to the delta;
  // trackpad pinch (ctrlKey wheel) zooms too. Shift+scroll or a mostly sideways trackpad swipe pans when zoomed in.
  // No mouse-vs-trackpad guessing: it misread real wheels (smooth-scroll pixel deltas) and left them doing nothing.
  // Zooming out stops at the whole scene (zoomTo clamps).
  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const ed = useEditor.getState();
      if (ed.view3d) return;
      const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 800 : 1;
      const dx = e.deltaX * unit;
      const dy = e.deltaY * unit;
      if (e.ctrlKey || e.metaKey) {
        ed.zoomTo(ed.zoom * Math.exp(-clamp(dy, -60, 60) * 0.01), hostPt(e.clientX, e.clientY));
      } else if (e.shiftKey || Math.abs(dx) > Math.abs(dy)) {
        if (ed.zoom > 1.001) ed.panBy(-(dx || dy), 0);
      } else if (dy !== 0) {
        ed.zoomTo(ed.zoom * Math.exp(-clamp(dy, -400, 400) * 0.0015), hostPt(e.clientX, e.clientY));
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // A tool removed mid-stroke: forget the gesture.
  useEffect(() => {
    if (!tool && g.current.kind === 'tool') g.current = { kind: 'dead' };
  }, [tool]);

  const onDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes(STICKER_DRAG_MIME)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };
  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    const id = e.dataTransfer.getData(STICKER_DRAG_MIME);
    if (!id) return;
    e.preventDefault();
    if (useEditor.getState().view3d) return;
    void addStickerAt(id, clientToStagePoint(e.clientX, e.clientY));
  };

  const ToolOverlay = tool?.Overlay;
  const cursor = tool ? (tool.cursor ?? 'crosshair') : panning ? 'grabbing' : zoomed ? 'grab' : 'default';

  return (
    <div
      ref={onHost}
      className="ed-scene"
      style={{ cursor }}
      aria-label="Scene. Tap something to select it, drag to move. Drag empty space to move around when zoomed in, double-tap to zoom. Mouse: wheel zooms, right-drag moves around."
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onContextMenu={(e) => e.preventDefault()}
      onMouseDown={(e) => {
        if (e.button === 1) e.preventDefault(); // no autoscroll: the middle button drags the view
      }}
    >
      <Stage
        baseId={baseId}
        items={items}
        mode="edit"
        view3d={view3d}
        activeLayer={activeLayer}
        orbit={orbit}
        layerExtra={layerEyes}
        visibleLayers={visibleLayers}
        viewTransform={view}
        viewTransition={animate ? 'transform .3s cubic-bezier(.2,.8,.2,1)' : 'none'}
        onItemPointerDown={onItemPointerDown}
        resolveSvgSrc={resolveSvg}
        onCodeStatus={onCodeStatus}
        className="ed-stage"
      >
        <SelectionOverlay />
        {ToolOverlay ? <ToolOverlay /> : null}
      </Stage>
    </div>
  );
}
