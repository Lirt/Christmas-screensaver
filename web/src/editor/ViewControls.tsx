// Zoom pill (− / % / + / Whole) and the minimap shown while zoomed in (PhonePortrait.dc.html).
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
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

const MM_W = 100;
const MM_H = (MM_W * STAGE_H) / STAGE_W;

export function Minimap({ baseId, style }: { baseId: string | null; style?: CSSProperties }) {
  const zoom = useEditor((s) => s.zoom);
  const view = useEditor((s) => s.view);
  const vp = useEditor((s) => s.viewport);
  const view3d = useEditor((s) => s.view3d);
  if (zoom <= 1.01 || view3d || !view.scale) return null;

  const k = MM_W / STAGE_W;
  const sx0 = clamp((vp.x0 - view.tx) / view.scale, 0, STAGE_W);
  const sx1 = clamp((vp.x1 - view.tx) / view.scale, 0, STAGE_W);
  const sy0 = clamp((vp.y0 - view.ty) / view.scale, 0, STAGE_H);
  const sy1 = clamp((vp.y1 - view.ty) / view.scale, 0, STAGE_H);

  const jump = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.type === 'pointermove' && e.buttons === 0) return;
    const r = e.currentTarget.getBoundingClientRect();
    useEditor.getState().centerOn(((e.clientX - r.left) / r.width) * STAGE_W, ((e.clientY - r.top) / r.height) * STAGE_H);
  };

  return (
    <div
      className="ed-minimap"
      style={{ width: MM_W, height: MM_H, ...style }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        jump(e);
      }}
      onPointerMove={jump}
      aria-label="Minimap: tap to move the view"
      role="img"
    >
      {baseId ? LAYERS.map((l) => <img key={l} src={baseLayerUrl(baseId, l)} alt="" draggable={false} />) : null}
      <div
        className="ed-minimap-view"
        style={{
          left: Math.round(sx0 * k),
          top: Math.round(sy0 * k),
          width: Math.max(8, Math.round((sx1 - sx0) * k)),
          height: Math.max(6, Math.round((sy1 - sy0) * k)),
        }}
      />
    </div>
  );
}
