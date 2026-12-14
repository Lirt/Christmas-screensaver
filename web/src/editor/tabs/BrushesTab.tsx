// Brushes tab (TECH-PLAN §10, step 17): Snow, Grass, Light string, Neon, Garland; and the Magic pen tab (own tab,
// same drawing tool forced to the pen). While one of these tabs is mounted the drawing tool owns one-finger input on
// the scene (two fingers still pan/zoom); leaving the tab hands it back. The drawing itself lives in ../brushes.
import { useEffect, useMemo, useRef, useState } from 'react';
import { patchItem, useSceneStore } from '../../sync';
import { undo } from '../actions';
import { useEditor } from '../editorStore';
import { PAINT_BRUSHES, brushDef, paintBrush, resolvePrefs, useBrushPrefs, type BrushId } from '../brushes/brushStore';
import { createBrushTool } from '../brushes/tool';
import '../brushes/brushes.css';

/** While the tab is mounted the drawing tool owns one-finger input on the scene. `forced` = a fixed brush (pen). */
function useDrawingTool(forced?: BrushId) {
  const tool = useMemo(() => createBrushTool(forced), [forced]);
  useEffect(() => {
    const ed = useEditor.getState();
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
      <div className="ed-chips" role="group" aria-label="Brush">
        {PAINT_BRUSHES.map((b) => (
          <button
            key={b.id}
            className={`br-chip${b.id === brush ? ' is-on' : ''}`}
            aria-pressed={b.id === brush}
            onClick={() => useBrushPrefs.getState().setBrush(b.id)}
          >
            {b.label}
          </button>
        ))}
      </div>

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
      <PausedAndUndo />
    </div>
  );
}

/** Magic pen tab: the drawing tool forced to the pen, with the pen help, the sketch hint and Undo last. */
export function PenTab() {
  useDrawingTool('pen');
  const readOnly = useEditor((s) => s.readOnly);
  return (
    <div className="br-tab" aria-disabled={readOnly || undefined}>
      <div className="br-help">Scribble a rough picture with one finger. Strokes close together join one sketch.</div>
      <SketchHint />
      <div className="br-help br-help--ai">
        Then ask your AI agent: <b>make my sketch nice</b>
      </div>
      <PausedAndUndo />
    </div>
  );
}

function PausedAndUndo() {
  const readOnly = useEditor((s) => s.readOnly);
  const undoCount = useEditor((s) => s.undoCount);
  return (
    <>
      {readOnly ? <div className="br-help br-help--warn">Editing is paused for voting.</div> : null}
      {undoCount > 0 ? (
        <button className="ed-soft-btn br-undo" onClick={() => void undo()} disabled={readOnly}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" />
          </svg>
          Undo last
        </button>
      ) : null}
    </>
  );
}

/** "What is it? (optional)" for the sketch drawn last: saved into `data.hint` for the agent. */
function SketchHint() {
  const id = useBrushPrefs((s) => s.hintFor);
  const item = useSceneStore((s) => (id ? s.items[id] : undefined));
  const readOnly = useEditor((s) => s.readOnly);
  const [text, setText] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const idRef = useRef<string | null>(null);
  const textRef = useRef('');

  const flush = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const sid = idRef.current;
    if (!sid) return;
    const cur = useSceneStore.getState().items[sid];
    if (!cur || cur.kind !== 'sketch' || useEditor.getState().readOnly) return;
    const hint = textRef.current.trim().slice(0, 300);
    if ((cur.data.hint ?? '') === hint) return;
    const { hint: _old, ...rest } = cur.data;
    void _old;
    // Not an undo step on its own: "Undo last" should take back the last stroke, not the caption.
    patchItem(sid, { data: hint ? { ...rest, hint } : rest });
  };

  // A different sketch: save the old one's text, start the field fresh with the new one's.
  const sketchId = item?.kind === 'sketch' ? item.id : null;
  useEffect(() => {
    flush();
    idRef.current = sketchId;
    const cur = sketchId ? useSceneStore.getState().items[sketchId] : undefined;
    const t = cur && cur.kind === 'sketch' ? (cur.data.hint ?? '') : '';
    textRef.current = t;
    setText(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sketchId]);
  useEffect(() => flush, []);

  if (!sketchId) return null;
  return (
    <label className="br-hint">
      <span>What is it? (optional)</span>
      <input
        type="text"
        value={text}
        maxLength={80}
        placeholder="a reindeer, a tree, Santa..."
        disabled={readOnly}
        enterKeyHint="done"
        onChange={(e) => {
          setText(e.target.value);
          textRef.current = e.target.value;
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(flush, 600);
        }}
        onBlur={flush}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            flush();
            e.currentTarget.blur();
          }
        }}
      />
    </label>
  );
}
