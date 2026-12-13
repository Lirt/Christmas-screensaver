import { useRef } from 'react';
import { Stage } from '../stage';
import { useWallData } from './context';
import { useElementSize } from './hooks';
import { useWallStore } from './wallStore';

/** One scene large inside the grid area, big nickname, "Back to all tiles" (Esc works too). */
export function FocusView() {
  const { shown } = useWallData();
  const focusId = useWallStore((s) => s.focusId);
  const focus = useWallStore((s) => s.focus);
  const areaRef = useRef<HTMLDivElement>(null);
  const area = useElementSize(areaRef);
  const ws = shown.find((w) => w.scene.id === focusId);
  if (!ws) return null;

  // Biggest 16:9 frame that fits the area (no cropping of the scene).
  const w = Math.max(0, Math.min(area.w, (area.h * 16) / 9));
  const h = (w * 9) / 16;

  return (
    <div className="wall-focus" ref={areaRef}>
      <div className="wall-focus__frame" style={{ width: w, height: h }} data-wall-focus data-scene-id={ws.scene.id}>
        <Stage baseId={ws.scene.baseId} items={ws.items} mode="full" fit="cover" />
        <div className="wall-focus__name">{ws.scene.nickname}</div>
        <button type="button" className="wall-btn wall-btn--white wall-focus__back" onClick={() => focus(null)} autoFocus>
          Back to all tiles
        </button>
      </div>
    </div>
  );
}
