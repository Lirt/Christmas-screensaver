// "What am I drawing with?" badge on the scene while a one-finger drawing tool (Brushes / Magic pen tab) is active,
// with a Done button that hands the finger back to selecting (switches to the Edit tab, which turns the brush off).
import { useRef } from 'react';
import { useEditor } from './editorStore';
import { brushDef, paintBrush, resolvePrefs, useBrushPrefs } from './brushes/brushStore';
import './brushes/brushes.css';

interface Look {
  name: string;
  /** CSS background of the swatch dot, or null for the pen (shows a pen icon instead). */
  dot: string | null;
}

function useLook(): { on: boolean; look: Look } {
  const toolId = useEditor((s) => s.sceneTool?.id ?? null);
  const brushPref = useBrushPrefs((s) => s.brush);
  useBrushPrefs((s) => s.swatch);
  const last = useRef<Look>({ name: 'Snow', dot: '#fff' });
  if (toolId) {
    if (toolId === 'pen') last.current = { name: brushDef('pen').label, dot: null };
    else {
      const b = paintBrush(brushPref);
      const sw = resolvePrefs(b).swatch;
      last.current = { name: brushDef(b).label, dot: sw ? (sw.css ?? sw.color) : '#fff' };
    }
  }
  return { on: !!toolId, look: last.current };
}

/** `top`: px under the top bar (more when the rotate tip banner is showing). */
export function ToolBadge({ top }: { top: number }) {
  const { on, look } = useLook();
  return (
    <div className="br-badge-wrap" style={{ top: `calc(${top}px + env(safe-area-inset-top))` }} role="status" aria-live="polite">
      <div className={`br-badge${on ? ' is-on' : ''}`} aria-hidden={on ? undefined : true}>
        {look.dot ? (
          <span className="br-badge-dot" style={{ background: look.dot }} aria-hidden="true" />
        ) : (
          <svg className="br-badge-pen" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 20l4-1 11-11-3-3L5 16zM14 6l3 3" />
          </svg>
        )}
        <span className="br-badge-name">{on ? `Drawing: ${look.name}` : ''}</span>
        <button
          className="br-badge-done"
          tabIndex={on ? 0 : -1}
          onClick={() => useEditor.getState().setTab('edit')}
          aria-label={`Done drawing with ${look.name}`}
        >
          Done
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M5 12l5 5L20 7" />
          </svg>
        </button>
      </div>
    </div>
  );
}
