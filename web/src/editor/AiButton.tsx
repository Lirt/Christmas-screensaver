// The top-row AI button (all layouts): opens the dialog with the MCP instructions (ai/AiDialog). A green dot shows
// that an agent is connected. The dialog is portalled into <body> (the top row is its own stacking context).
import { createPortal } from 'react-dom';
import { useEditor } from './editorStore';
import { AiDialog } from './ai/AiDialog';
import { useAgentConnected } from './ai/ConnectSection';

const AI_ICON = 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z';

export function AiButton() {
  const layout = useEditor((s) => s.layout);
  const open = useEditor((s) => s.aiOpen);
  const connected = useAgentConnected();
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
      {open ? createPortal(<AiDialog />, document.body) : null}
    </>
  );
}
