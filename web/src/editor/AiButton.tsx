// The top-row AI button (all layouts): opens the dialog with the MCP instructions (ai/AiDialog). A green dot shows
// that an agent is connected. The dialog is portalled into <body> (the top row is its own stacking context).
import { lazy, Suspense, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useEditor } from './editorStore';
import { prefetchWhenIdle } from '../lazy';
import { loadGizmos } from './Panel';
import { useAgentConnected } from './ai/agentConnected';

// The AI dialog, the Gizmos tab and the tixy / code item editors with their examples are lazy chunks: a phone that never
// opens them does not need them to draw the scene. They are fetched once the editor is idle.
const loadAiDialog = () => import('./ai/AiDialog');
const AiDialog = lazy(() => loadAiDialog().then((m) => ({ default: m.AiDialog })));

const AI_ICON = 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z';

export function AiButton() {
  const layout = useEditor((s) => s.layout);
  const open = useEditor((s) => s.aiOpen);
  const connected = useAgentConnected();
  useEffect(
    () =>
      prefetchWhenIdle(async () => {
        await loadAiDialog();
        await loadGizmos();
        await import('./ai/TixyEditor');
        await import('./ai/CodeEditor');
      }, 2500),
    [],
  );
  return (
    <>
      <button
        className="ed-ai-btn"
        onClick={() => useEditor.getState().setAiOpen(true)}
        aria-haspopup="dialog"
        aria-label={connected ? 'AI agent (connected)' : 'AI agent'}
        title="AI agent: connect your own AI app through MCP"
        data-tip="ai-btn"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d={AI_ICON} />
        </svg>
        <span>{layout === 'laptop' ? 'AI agent' : 'AI'}</span>
        {connected ? <i className="ai-dot" /> : null}
      </button>
      {open
        ? createPortal(
            <Suspense fallback={null}>
              <AiDialog />
            </Suspense>,
            document.body,
          )
        : null}
    </>
  );
}
