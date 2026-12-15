// Edit tab "3D tilt" group (docs/spec/product.md): two sliders, lean back/forward (tiltX) and turn left/right (tiltY),
// and a "Flat" reset. Dragging previews the tilt live (setDragPreview, nothing sent); the value is committed when the
// finger lets go, a key is released, the slider loses focus, or 400 ms after the last change (assistive tech). The
// commits of one fiddling session share one undo step (coalesceKey).
import { useEffect, useRef, type CSSProperties } from 'react';
import { MAX_TILT, type Item } from '@shared';
import { setDragPreview, useSceneStore } from '../../sync';
import { useEditor } from '../editorStore';
import { normTilt, updateItem } from '../actions';

type Tilt = { tiltX: number; tiltY: number };
const COMMIT_IDLE_MS = 400;
/** While dragging, within this many degrees of 0 the slider snaps to flat (easy to get back to exactly 0 by hand).
 *  Keys and assistive tech step exactly (from 0 a snap would never let them leave it). */
const SNAP = 2;

const tiltOf = (it: Item | undefined): Tilt => ({ tiltX: it?.tiltX || 0, tiltY: it?.tiltY || 0 });

/** The slider's fill runs from the centre (0) to the thumb: its two ends as fractions of the track (editor.css). */
function fill(v: number): CSSProperties {
  const f = (v + MAX_TILT) / (2 * MAX_TILT);
  return { '--a': Math.min(0.5, f), '--b': Math.max(0.5, f) } as CSSProperties;
}

export function TiltControls({ item }: { item: Item }) {
  const readOnly = useEditor((s) => s.readOnly);
  const pending = useRef<{ id: string; prev: Tilt; next: Tilt } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragging = useRef(false);

  const commit = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const p = pending.current;
    pending.current = null;
    if (!p) return;
    if (p.next.tiltX !== p.prev.tiltX || p.next.tiltY !== p.prev.tiltY) {
      updateItem(p.id, p.next, { prev: p.prev, coalesceKey: `tilt:${p.id}`, coalesceMs: 2000 });
    }
    setDragPreview(p.id, null);
  };
  const commitRef = useRef(commit);
  commitRef.current = commit;
  // A different item selected, or the tab closed, while a change is still pending: keep it.
  useEffect(() => () => commitRef.current(), [item.id]);

  const set = (key: keyof Tilt, raw: number) => {
    let v = normTilt(raw);
    if (dragging.current && Math.abs(v) <= SNAP) v = 0;
    if (!pending.current || pending.current.id !== item.id) {
      commit();
      const cur = tiltOf(useSceneStore.getState().items[item.id]);
      pending.current = { id: item.id, prev: cur, next: { ...cur } };
    }
    pending.current.next = { ...pending.current.next, [key]: v };
    setDragPreview(item.id, pending.current.next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => commitRef.current(), COMMIT_IDLE_MS);
  };

  const { tiltX, tiltY } = tiltOf(item);
  const flat = !tiltX && !tiltY;
  const endDrag = () => {
    dragging.current = false;
    commit();
  };
  const commitProps = {
    onPointerDown: () => void (dragging.current = true),
    onPointerUp: endDrag,
    onPointerCancel: endDrag,
    onKeyUp: commit,
    onBlur: commit,
  };

  return (
    <div className="ed-tilt" role="group" aria-label="3D tilt">
      <div className="ed-tilt-head">
        <span className="ed-row-label">3D tilt</span>
        <button
          className="ed-soft-btn ed-tilt-reset"
          onClick={() => {
            commit();
            updateItem(item.id, { tiltX: 0, tiltY: 0 });
          }}
          disabled={readOnly || flat}
          aria-label="Make flat again"
          title="Make flat again"
          data-testid="tilt-reset"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 14L4 9l5-5" />
            <path d="M4 9h10a6 6 0 0 1 0 12h-3" />
          </svg>
          Flat
        </button>
      </div>
      <label className="ed-slider ed-tilt-row">
        <span className="ed-tilt-name" aria-hidden="true">
          Lean ↕
        </span>
        <input
          type="range"
          min={-MAX_TILT}
          max={MAX_TILT}
          step={1}
          value={tiltX}
          className="ed-tilt-range"
          style={fill(tiltX)}
          disabled={readOnly}
          aria-label="Lean back or forward"
          aria-valuetext={tiltX === 0 ? 'upright' : `${Math.abs(tiltX)} degrees ${tiltX > 0 ? 'back' : 'forward'}`}
          onChange={(e) => set('tiltX', Number(e.target.value))}
          {...commitProps}
          data-testid="tilt-x"
        />
        <span className="ed-tilt-val">{tiltX}°</span>
      </label>
      <label className="ed-slider ed-tilt-row">
        <span className="ed-tilt-name" aria-hidden="true">
          Turn ↔
        </span>
        <input
          type="range"
          min={-MAX_TILT}
          max={MAX_TILT}
          step={1}
          value={tiltY}
          className="ed-tilt-range"
          style={fill(tiltY)}
          disabled={readOnly}
          aria-label="Turn left or right"
          aria-valuetext={tiltY === 0 ? 'facing you' : `${Math.abs(tiltY)} degrees, ${tiltY > 0 ? 'right' : 'left'} side back`}
          onChange={(e) => set('tiltY', Number(e.target.value))}
          {...commitProps}
          data-testid="tilt-y"
        />
        <span className="ed-tilt-val">{tiltY}°</span>
      </label>
    </div>
  );
}
