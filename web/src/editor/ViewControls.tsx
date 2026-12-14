// Zoom pill (laptop: − / % / + / Whole), the phones' top-row Whole button, and the minimap shown while zoomed in.
import { useEffect, useMemo, useRef, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { LAYERS, STAGE_H, STAGE_W, baseLayerUrl, clamp } from '@shared';
import { useEditor } from './editorStore';

export function ZoomPill({ style }: { style?: CSSProperties }) {
  const zoom = useEditor((s) => s.zoom);
  const view3d = useEditor((s) => s.view3d);
  const ed = useEditor.getState;
  return (
    <div className="ed-zoom" style={style}>
      <button className="ed-zoom-btn" aria-label="Zoom out" onClick={() => ed().zoomBy(1 / 1.5)} disabled={zoom <= 1.001}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
          <path d="M5 12h14" />
        </svg>
      </button>
      <div className="ed-zoom-pct" aria-live="polite">
        {Math.round(zoom * 100)}%
      </div>
      <button className="ed-zoom-btn" aria-label="Zoom in" onClick={() => ed().zoomBy(1.5)}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
          <path d="M12 5v14M5 12h14" />
        </svg>
      </button>
      <button className="ed-zoom-whole" onClick={() => ed().resetView()} aria-pressed={zoom <= 1.001 && !view3d}>
        Whole
      </button>
    </div>
  );
}

/**
 * Phones (top row): zoom to the whole scene. Disabled while the whole scene is already shown (zoom 1; the 3D view
 * counts too, it always shows the whole scene). From the home view (scene filling the height) or zoomed in it is
 * enabled. There is no zoom pill on phones: pinch and double-tap zoom.
 */
export function WholeButton() {
  const whole = useEditor((s) => s.zoom <= 1.001);
  const label = 'Zoom to the whole scene';
  return (
    <button
      className="ed-round-btn ed-round-btn--lg"
      onClick={() => useEditor.getState().resetView()}
      disabled={whole}
      aria-label={label}
      title={label}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="10.5" cy="10.5" r="6.5" />
        <path d="M15.5 15.5 21 21M7.5 10.5h6" />
      </svg>
    </button>
  );
}

const MM_W = 100;
const MM_H = (MM_W * STAGE_H) / STAGE_W;

/**
 * Minimap: the base art (4 static images) and a rectangle for what the scene shows. Cheap on purpose: it never
 * renders items, and the rectangle moves by transform (no layout). Dragging coalesces pointer moves to one pan per
 * animation frame and counts as a 'pan' gesture, so the scene drops its view transition (a transition restarted on
 * every move made the view crawl after the finger and flicker) and pauses its decorations while it moves.
 */
export function Minimap({ baseId, style }: { baseId: string | null; style?: CSSProperties }) {
  const zoom = useEditor((s) => s.zoom);
  const view = useEditor((s) => s.view);
  const vp = useEditor((s) => s.viewport);
  const view3d = useEditor((s) => s.view3d);
  const phoneHome = useEditor((s) => s.layout !== 'laptop' && s.viewMode === 'home');
  const drag = useRef<{ id: number; raf: number; x: number; y: number; moved: boolean } | null>(null);
  useEffect(
    () => () => {
      const d = drag.current;
      if (d?.raf) cancelAnimationFrame(d.raf);
      if (d?.moved) useEditor.getState().setGesture(null);
      drag.current = null;
    },
    [],
  );
  const baseImgs = useMemo(
    () => (baseId ? LAYERS.map((l) => <img key={l} src={baseLayerUrl(baseId, l)} alt="" draggable={false} decoding="async" />) : null),
    [baseId],
  );
  if (zoom <= 1.01 || view3d || !view.scale || phoneHome) return null; // phones: the home view fills the height, keep the scene clean

  const k = MM_W / STAGE_W;
  const sx0 = clamp((vp.x0 - view.tx) / view.scale, 0, STAGE_W);
  const sx1 = clamp((vp.x1 - view.tx) / view.scale, 0, STAGE_W);
  const sy0 = clamp((vp.y0 - view.ty) / view.scale, 0, STAGE_H);
  const sy1 = clamp((vp.y1 - view.ty) / view.scale, 0, STAGE_H);

  /** Stage point under a client point of the minimap. */
  const toStage = (el: HTMLElement, clientX: number, clientY: number) => {
    const r = el.getBoundingClientRect();
    return { x: ((clientX - r.left) / r.width) * STAGE_W, y: ((clientY - r.top) / r.height) * STAGE_H };
  };
  const end = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    if (d.raf) {
      cancelAnimationFrame(d.raf);
      useEditor.getState().centerOn(d.x, d.y); // the last move still lands
    }
    if (d.moved) useEditor.getState().setGesture(null);
    drag.current = null;
  };

  return (
    <div
      className="ed-minimap"
      style={{ width: MM_W, height: MM_H, ...style }}
      onPointerDown={(e) => {
        if (drag.current) return;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          /* synthetic events */
        }
        const p = toStage(e.currentTarget, e.clientX, e.clientY);
        drag.current = { id: e.pointerId, raf: 0, x: p.x, y: p.y, moved: false };
        useEditor.getState().centerOn(p.x, p.y); // a tap glides there (view transition)
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d || d.id !== e.pointerId) return;
        const p = toStage(e.currentTarget, e.clientX, e.clientY);
        d.x = p.x;
        d.y = p.y;
        if (!d.moved) {
          d.moved = true;
          useEditor.getState().setGesture('pan'); // follow the finger: no transition, decorations paused
        }
        if (!d.raf) {
          d.raf = requestAnimationFrame(() => {
            d.raf = 0;
            if (drag.current === d) useEditor.getState().centerOn(d.x, d.y);
          });
        }
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
      aria-label="Minimap: tap to move the view"
      role="img"
    >
      {baseImgs}
      <div
        className="ed-minimap-view"
        style={{
          width: Math.max(8, (sx1 - sx0) * k),
          height: Math.max(6, (sy1 - sy0) * k),
          transform: `translate(${(sx0 * k).toFixed(1)}px, ${(sy0 * k).toFixed(1)}px)`,
        }}
      />
    </div>
  );
}
