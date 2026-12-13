// Selection box with a resize handle (bottom-right, keeps aspect) and a rotate handle (above), drawn in the Stage
// overlay, i.e. in stage coordinates. Sizes are divided by the view scale so they stay the same on screen.
import { useRef, type PointerEvent as ReactPointerEvent } from 'react';
import type { Item } from '@shared';
import { setDragPreview, useSceneStore } from '../sync';
import { clientToStagePoint, useEditor } from './editorStore';
import { normRot, sizeFor, updateItem } from './actions';

type Drag = { kind: 'resize' | 'rotate'; id: number; item0: Item; d0: number; a0: number };

export function SelectionOverlay() {
  const id = useEditor((s) => s.selectedId);
  const scale = useEditor((s) => s.view.scale);
  const readOnly = useEditor((s) => s.readOnly);
  const toolOn = useEditor((s) => s.sceneTool != null);
  const item = useSceneStore((s) => (id ? s.items[id] : undefined));
  const drag = useRef<Drag | null>(null);

  if (!item || readOnly || !scale) return null;
  const k = 1 / scale; // stage px per screen px

  const start = (kind: Drag['kind']) => (e: ReactPointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = clientToStagePoint(e.clientX, e.clientY);
    const item0 = useSceneStore.getState().items[item.id] ?? item;
    drag.current = {
      kind,
      id: e.pointerId,
      item0,
      d0: Math.max(1, Math.hypot(p.x - item0.x, p.y - item0.y)),
      a0: Math.atan2(p.y - item0.y, p.x - item0.x),
    };
    useEditor.getState().setGesture(kind);
  };

  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    e.stopPropagation();
    const p = clientToStagePoint(e.clientX, e.clientY);
    const it = d.item0;
    if (d.kind === 'resize') {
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
    const keys: (keyof Item)[] = d.kind === 'resize' ? ['w', 'h'] : ['rot'];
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

  const handle = 26 * k;
  const hit = 44 * k;
  // Keep the resize hit area off the item's middle, so a small item can still be dragged by its centre.
  const minSide = Math.min(item.w, item.h) / k; // screen px
  const out = Math.max(4, 22 - minSide / 2 + 6) * k;
  const border = 2.5 * k;
  const stem = 30 * k;
  const handlers = (kind: Drag['kind']) => ({
    onPointerDown: start(kind),
    onPointerMove: move,
    onPointerUp: end,
    onPointerCancel: end,
  });

  return (
    <div
      className="ed-sel"
      style={{
        width: item.w,
        height: item.h,
        transform: `translate(${item.x - item.w / 2}px, ${item.y - item.h / 2}px) rotate(${item.rot || 0}deg)`,
      }}
    >
      <div
        className="ed-sel-box"
        style={{ inset: -border * 2, borderWidth: border, outlineWidth: border * 0.8, borderRadius: 6 * k }}
      />
      {toolOn ? null : (
        <>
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
            style={{ width: hit, height: hit, right: -hit / 2 - border * 2 - out, bottom: -hit / 2 - border * 2 - out }}
            {...handlers('resize')}
          >
            <div className="ed-sel-handle" style={{ width: handle, height: handle, borderWidth: border }} />
          </div>
        </>
      )}
    </div>
  );
}

