// Brushes tab (docs/spec/product.md): Snow, Grass, the light brushes, Neon, Garland, Poop, Ice, Sand, Gravel, Rock; and the Magic pen tab (own tab,
// same drawing tool forced to the pen). While one of these tabs is mounted the drawing tool owns one-finger input on
// the scene (two fingers still pan/zoom); leaving the tab hands it back. The drawing itself lives in ../brushes.
import { useEffect, useMemo } from 'react';
import { useSceneStore } from '../../sync';
import { useEditor } from '../editorStore';
import { PAINT_BRUSHES, brushDef, paintBrush, resolvePrefs, useBrushPrefs, type BrushId } from '../brushes/brushStore';
import { createBrushTool } from '../brushes/tool';
import { SketchAi } from '../ai/SketchAi';
import { SketchHint } from './SketchHint';
import '../brushes/brushes.css';

/** While the tab is mounted the drawing tool owns one-finger input on the scene. `forced` = a fixed brush (pen). */
function useDrawingTool(forced?: BrushId) {
  const tool = useMemo(() => createBrushTool(forced), [forced]);
  useEffect(() => {
    const ed = useEditor.getState();
    // Leaving a selected sketch for the pen: its description stays on offer in the Magic pen tab.
    const sel = ed.selectedId ? useSceneStore.getState().items[ed.selectedId] : undefined;
    if (forced === 'pen' && sel?.kind === 'sketch') useBrushPrefs.getState().setHintFor(sel.id);
    ed.select(null);
    ed.setSceneTool(tool);
    return () => useEditor.getState().setSceneTool(null);
  }, [tool]);
}

export function BrushesTab() {
  useDrawingTool();
  const brush = useBrushPrefs((s) => paintBrush(s.brush));
  const readOnly = useEditor((s) => s.readOnly);
  const swatchIdx = useBrushPrefs((s) => s.swatch[brush] ?? 0);
  const sizeNow = useBrushPrefs((s) => s.size[brush]);
  const def = brushDef(brush);
  const size = resolvePrefs(brush).size || sizeNow || 0;

  return (
    <div className="br-tab" aria-disabled={readOnly || undefined}>
      <div className="br-top">
        <select
          className="ed-select"
          aria-label="Brush"
          value={brush}
          disabled={readOnly}
          onChange={(e) => useBrushPrefs.getState().setBrush(e.target.value as BrushId)}
          data-testid="brush-select"
        >
          {PAINT_BRUSHES.map((b) => (
            <option key={b.id} value={b.id}>
              {b.label}
            </option>
          ))}
        </select>
        {def.size ? (
          <label className="ed-slider">
            Size
            <input
              type="range"
              min={def.size.min}
              max={def.size.max}
              step={1}
              value={size}
              onChange={(e) => useBrushPrefs.getState().setSize(brush, Number(e.target.value))}
            />
          </label>
        ) : null}
      </div>

      {def.swatches.length ? (
        <div className="br-swatches" role="group" aria-label="Colour">
          {def.swatches.map((s, i) => (
            <button
              key={s.name}
              className={`br-swatch${i === swatchIdx ? ' is-on' : ''}`}
              aria-label={s.name}
              aria-pressed={i === swatchIdx}
              style={{ background: s.css ?? s.color }}
              onClick={() => useBrushPrefs.getState().setSwatch(brush, i)}
            />
          ))}
        </div>
      ) : null}

      <div className="br-help">Draw with one finger. Two fingers move the scene.</div>
      <Paused />
    </div>
  );
}

/** Magic pen tab: the drawing tool forced to the pen, with the pen help and the sketch hint. */
export function PenTab() {
  useDrawingTool('pen');
  // The sketch drawn last, else (after a reload, or when that one is finished or gone) the newest sketch in the scene.
  const hintId = useSceneStore((s) => {
    const last = useBrushPrefs.getState().hintFor;
    if (last && s.items[last]?.kind === 'sketch') return last;
    let found: string | null = null;
    for (const it of Object.values(s.items)) if (it.kind === 'sketch') found = it.id;
    return found;
  });
  useBrushPrefs((s) => s.hintFor); // re-render when a new sketch is drawn (the selector below reads it)
  const readOnly = useEditor((s) => s.readOnly);
  return (
    <div className="br-tab" aria-disabled={readOnly || undefined}>
      <div className="br-help">Scribble a rough picture with one finger. Strokes close together join one sketch.</div>
      <SketchHint id={hintId} />
      {hintId ? <SketchAi id={hintId} /> : null}
      <div className="br-help br-help--ai">
        Or ask your own AI agent: <b>make my sketch nice</b>
      </div>
      <Paused />
    </div>
  );
}

function Paused() {
  const readOnly = useEditor((s) => s.readOnly);
  return readOnly ? <div className="br-help br-help--warn">Editing is paused for voting.</div> : null;
}
