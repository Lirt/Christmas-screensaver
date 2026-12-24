// Selection box with a resize handle (bottom-right, or another corner when that one is out of view; keeps aspect), a
// rotate handle (above) and four small side handles (stretch only the width or only the height, the opposite edge stays
// put), drawn in the Stage overlay, i.e. in stage coordinates. Sizes are divided by the view scale so they stay the same
// on screen. A tilted item (tiltX/tiltY) keeps its handles on the flat, untilted box; only the dashed outline shows the tilt.
import { useRef, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { MAX_ITEM_SIZE, STAGE_H, STAGE_W, clamp, type Item } from '@shared';
import { setDragPreview, useSceneStore } from '../sync';
import { clientToStagePoint, useEditor, type Rect } from './editorStore';
import { MIN_ITEM_SIZE, normRot, sizeFor, updateItem } from './actions';
import { hasTilt, tiltCss, type ViewTransform } from '../stage';

type Side = 'l' | 'r' | 't' | 'b';
type Drag = {
  kind: 'resize' | 'rotate' | Side;
  id: number;
  item0: Item;
  /** Start point (stage px). */
  p0: { x: number; y: number };
  d0: number;
  a0: number;
  /** The corner the resize handle is on: it stays there during the drag. */
  corner: Corner;
};

const isSide = (k: Drag['kind']): k is Side => k === 'l' || k === 'r' || k === 't' || k === 'b';

/** Resize cursor for a side handle of an item turned by `rot` degrees. */
function sideCursor(side: Side, rot: number): string {
  const a = ((((rot || 0) + (side === 't' || side === 'b' ? 90 : 0)) % 180) + 180) % 180;
  return a < 22.5 || a >= 157.5 ? 'ew-resize' : a < 67.5 ? 'nwse-resize' : a < 112.5 ? 'ns-resize' : 'nesw-resize';
}

/** Corners for the resize handle, in order of preference: sign of x and y from the item's centre. */
const CORNERS = [
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1],
] as const;
type Corner = (typeof CORNERS)[number];
/** The handle's centre must be this far inside the visible area (px) to count as reachable. */
const CORNER_ROOM = 14;

/**
 * The corner that gets the resize handle: bottom-right, unless that is off the screen or under the panel (an item low
 * in the scene on a phone) and another corner is in view. Without this only the side handles are in reach, and they
 * squash the picture. `out`: how far outside the corner the handle's centre sits (stage px). `top`: height of the top
 * row on phones, which covers the scene (px).
 */
function resizeCorner(item: Item, view: ViewTransform, vp: Rect, out: number, top: number): Corner {
  const r = ((item.rot || 0) * Math.PI) / 180;
  const inView = ([sx, sy]: Corner) => {
    const dx = sx * (item.w / 2 + out);
    const dy = sy * (item.h / 2 + out);
    const x = view.tx + (item.x + dx * Math.cos(r) - dy * Math.sin(r)) * view.scale;
    const y = view.ty + (item.y + dx * Math.sin(r) + dy * Math.cos(r)) * view.scale;
    return x >= vp.x0 + CORNER_ROOM && x <= vp.x1 - CORNER_ROOM && y >= vp.y0 + top + CORNER_ROOM && y <= vp.y1 - CORNER_ROOM;
  };
  return CORNERS.find(inView) ?? CORNERS[0];
}

/** Side to show handles on only when the item is at least this big on screen (px), so it stays easy to grab. */
const SIDE_MIN_EDGE = 64;
const SIDE_MIN_ACROSS = 40;

export function SelectionOverlay() {
  const id = useEditor((s) => s.selectedId);
  const view = useEditor((s) => s.view);
  const vp = useEditor((s) => s.viewport);
  const layout = useEditor((s) => s.layout);
  const scale = view.scale;
  const readOnly = useEditor((s) => s.readOnly);
  const toolOn = useEditor((s) => s.sceneTool != null);
  const item = useSceneStore((s) => (id ? s.items[id] : undefined));
  const drag = useRef<Drag | null>(null);

  if (!item || readOnly || !scale) return null;
  const k = 1 / scale; // stage px per screen px

  const start = (kind: Drag['kind']) => (e: ReactPointerEvent<HTMLDivElement>) => {
    // Right/middle mouse button: let it reach the scene (drags the view).
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = clientToStagePoint(e.clientX, e.clientY);
    const item0 = useSceneStore.getState().items[item.id] ?? item;
    drag.current = {
      kind,
      id: e.pointerId,
      item0,
      p0: p,
      d0: Math.max(1, Math.hypot(p.x - item0.x, p.y - item0.y)),
      a0: Math.atan2(p.y - item0.y, p.x - item0.x),
      corner,
    };
    useEditor.getState().setGesture(isSide(kind) ? 'resize' : kind);
  };

  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    e.stopPropagation();
    const p = clientToStagePoint(e.clientX, e.clientY);
    const it = d.item0;
    if (isSide(d.kind)) {
      // Stretch along the item's own axis (rotation included); the opposite edge stays where it was.
      const r = ((it.rot || 0) * Math.PI) / 180;
      const horiz = d.kind === 'l' || d.kind === 'r';
      const sign = d.kind === 'r' || d.kind === 'b' ? 1 : -1;
      const ax = horiz ? Math.cos(r) : -Math.sin(r);
      const ay = horiz ? Math.sin(r) : Math.cos(r);
      const along = ((p.x - d.p0.x) * ax + (p.y - d.p0.y) * ay) * sign;
      const size0 = horiz ? it.w : it.h;
      const size = Math.round(clamp(size0 + along, MIN_ITEM_SIZE, MAX_ITEM_SIZE) * 10) / 10;
      const shift = ((size - size0) / 2) * sign;
      setDragPreview(it.id, {
        [horiz ? 'w' : 'h']: size,
        x: clamp(it.x + ax * shift, 0, STAGE_W),
        y: clamp(it.y + ay * shift, 0, STAGE_H),
      });
    } else if (d.kind === 'resize') {
      // Grow by how far the finger moved away from the centre, relative to the half diagonal (not to where the
      // finger started, which may be close to the centre on a tiny item).
      const half = Math.hypot(it.w, it.h) / 2 || 1;
      const f = Math.max(0.05, 1 + (Math.hypot(p.x - it.x, p.y - it.y) - d.d0) / half);
      setDragPreview(it.id, sizeFor(it, it.w * f));
    } else {
      let rot = it.rot + ((Math.atan2(p.y - it.y, p.x - it.x) - d.a0) * 180) / Math.PI;
      const snapTo = e.shiftKey ? 15 : 90;
      const near = Math.round(rot / snapTo) * snapTo;
      if (e.shiftKey || Math.abs(rot - near) < 4) rot = near;
      setDragPreview(it.id, { rot: normRot(rot) });
    }
  };

  const end = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    e.stopPropagation();
    drag.current = null;
    const it = d.item0;
    const keys: (keyof Item)[] =
      d.kind === 'resize' ? ['w', 'h'] : d.kind === 'rotate' ? ['rot'] : d.kind === 'l' || d.kind === 'r' ? ['w', 'x', 'y'] : ['h', 'x', 'y'];
    const now = useSceneStore.getState().items[it.id];
    if (e.type !== 'pointercancel' && now && keys.some((key) => now[key] !== it[key])) {
      const fields: Record<string, unknown> = {};
      const prev: Record<string, unknown> = {};
      for (const key of keys) {
        fields[key] = now[key];
        prev[key] = it[key];
      }
      updateItem(it.id, fields, { prev });
    }
    setDragPreview(it.id, null);
    useEditor.getState().setGesture(null);
  };

  const tilted = hasTilt(item);
  const handle = 26 * k;
  const hit = 44 * k;
  // Keep the resize hit area off the item's middle, so a small item can still be dragged by its centre.
  const minSide = Math.min(item.w, item.h) / k; // screen px
  const out = Math.max(4, 22 - minSide / 2 + 6) * k;
  const border = 2.5 * k;
  const corner = drag.current?.corner ?? resizeCorner(item, view, vp, border * 2 + out, layout === 'portrait' ? 56 : 0);
  const cornerOut = -hit / 2 - border * 2 - out;
  const stem = 30 * k;
  const handlers = (kind: Drag['kind']) => ({
    onPointerDown: start(kind),
    onPointerMove: move,
    onPointerUp: end,
    onPointerCancel: end,
  });
  // Side handles: small pills on the edge midpoints, only where the edge is long enough on screen.
  const sw = item.w / k;
  const sh = item.h / k;
  // (A handle being dragged stays, even if the item gets small: unmounting it would lose the pointer.)
  const dragging = drag.current?.kind;
  const showLR = (sh >= SIDE_MIN_EDGE && sw >= SIDE_MIN_ACROSS) || dragging === 'l' || dragging === 'r';
  const showTB = (sw >= SIDE_MIN_EDGE && sh >= SIDE_MIN_ACROSS) || dragging === 't' || dragging === 'b';
  const pillLong = 22 * k;
  const pillThin = 10 * k;
  const sideHitLong = 40 * k;
  const sideHitThin = 30 * k;
  const sideOut = border * 2 + 3 * k; // a little outside the box, so less of the item's middle is taken
  const sideHandle = (side: Side) => {
    const horiz = side === 'l' || side === 'r';
    const pos: CSSProperties = horiz
      ? { width: sideHitThin, height: sideHitLong, top: `calc(50% - ${sideHitLong / 2}px)`, [side === 'l' ? 'left' : 'right']: -sideHitThin / 2 - sideOut }
      : { width: sideHitLong, height: sideHitThin, left: `calc(50% - ${sideHitLong / 2}px)`, [side === 't' ? 'top' : 'bottom']: -sideHitThin / 2 - (side === 't' ? border * 2 : sideOut) };
    return (
      <div
        key={side}
        className="ed-sel-hit ed-sel-hit--side"
        aria-label={horiz ? 'Stretch sideways' : 'Stretch up or down'}
        style={{ ...pos, cursor: sideCursor(side, item.rot) }}
        {...handlers(side)}
      >
        <div
          className="ed-sel-handle ed-sel-handle--side"
          style={{ width: horiz ? pillThin : pillLong, height: horiz ? pillLong : pillThin, borderWidth: border * 0.8 }}
        />
      </div>
    );
  };

  return (
    <div
      className="ed-sel"
      style={{
        width: item.w,
        height: item.h,
        transform: `translate(${item.x - item.w / 2}px, ${item.y - item.h / 2}px) rotate(${item.rot || 0}deg)`,
      }}
    >
      {/* A tilted item: the dashed box follows the tilt (what is drawn); the handles stay on the flat box, which a
          faint frame keeps visible. */}
      {tilted ? <div className="ed-sel-flat" style={{ inset: -border * 2, borderWidth: border * 0.6, borderRadius: 6 * k }} /> : null}
      <div
        className="ed-sel-box"
        style={{ inset: -border * 2, borderWidth: border, outlineWidth: border * 0.8, borderRadius: 6 * k, transform: tilted ? tiltCss(item).trim() : undefined }}
      />
      {toolOn ? null : (
        <>
          {/* Before the rotate/resize handles: those win where hit areas overlap. */}
          {showLR ? [sideHandle('l'), sideHandle('r')] : null}
          {showTB ? [sideHandle('t'), sideHandle('b')] : null}
          <div className="ed-sel-stem" style={{ width: border, height: stem, left: `calc(50% - ${border / 2}px)`, top: -stem - border * 2 }} />
          <div
            className="ed-sel-hit ed-sel-hit--rotate"
            aria-label="Turn"
            style={{ width: hit, height: hit, left: `calc(50% - ${hit / 2}px)`, top: -stem - border * 2 - hit / 2 }}
            {...handlers('rotate')}
          >
            <div className="ed-sel-handle ed-sel-handle--rotate" style={{ width: handle, height: handle, borderWidth: border }}>
              <svg viewBox="0 0 24 24" width="70%" height="70%" fill="none" stroke="#17325C" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v4h-4" />
              </svg>
            </div>
          </div>
          <div
            className="ed-sel-hit ed-sel-hit--resize"
            aria-label="Resize"
            style={{
              width: hit,
              height: hit,
              [corner[0] > 0 ? 'right' : 'left']: cornerOut,
              [corner[1] > 0 ? 'bottom' : 'top']: cornerOut,
              cursor: sideCursor('r', (item.rot || 0) + (corner[0] === corner[1] ? 45 : -45)),
            }}
            {...handlers('resize')}
          >
            <div className="ed-sel-handle" style={{ width: handle, height: handle, borderWidth: border }} />
          </div>
        </>
      )}
    </div>
  );
}

