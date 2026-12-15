// The stroke being drawn, rendered in the Stage overlay (stage coordinates). Only this component re-renders while
// the finger moves; the scene itself is untouched. Brushes use the real renderers so what you see is what you get.
import { memo } from 'react';
import type { BrushItem, LightsItem } from '@shared';
import { BrushView, LightsView, SKETCH_STROKE } from '../../stage/Drawn';
import { smoothPath } from '../../stage';
import { layoutStrokes } from './geometry';
import { lightStyle, resolvePrefs, useLiveStroke, type LiveStrokeState } from './brushStore';

const FRAME_BASE = { id: 'live', layer: 'front', z: 0, rot: 0, flip: false, effects: [] as never[], rev: 0 };

const Brush = memo(function Brush({ stroke }: { stroke: LiveStrokeState }) {
  const { def, swatch, size } = resolvePrefs(stroke.brush);
  const p = def.pad(size);
  const lay = layoutStrokes([stroke.points], { l: p, t: p, r: p, b: p });
  const frame = { ...FRAME_BASE, x: lay.x, y: lay.y, w: lay.w, h: lay.h };
  const box: [number, number] = [lay.w, lay.h];
  const pts = lay.strokes[0];
  const style = lightStyle(stroke.brush);
  const item =
    style
      ? ({ ...frame, kind: 'lights', data: { points: pts, colors: swatch.bulbs ?? [swatch.color], twinkle: false, style, box } } as unknown as LightsItem)
      : ({ ...frame, kind: 'brush', data: { brush: stroke.brush, color: swatch.color, size, points: pts, box } } as unknown as BrushItem);
  return (
    <div style={{ position: 'absolute', left: lay.x - lay.w / 2, top: lay.y - lay.h / 2, width: lay.w, height: lay.h }}>
      {item.kind === 'lights' ? <LightsView item={item} twinkle={false} /> : <BrushView item={item} />}
    </div>
  );
});

export function LiveStroke() {
  const stroke = useLiveStroke((s) => s.stroke);
  if (!stroke || stroke.points.length === 0) return null;
  if (stroke.brush === 'pen') {
    return (
      <svg style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%' }} viewBox="0 0 1920 1080" aria-hidden="true">
        <path d={smoothPath(stroke.points)} fill="none" stroke="#17325C" strokeWidth={SKETCH_STROKE} strokeLinecap="round" strokeLinejoin="round" opacity={0.85} />
      </svg>
    );
  }
  return <Brush stroke={stroke} />;
}
