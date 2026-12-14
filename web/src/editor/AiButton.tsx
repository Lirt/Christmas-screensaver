// The top-row "AI & code" button (all layouts). It opens the AI & code content in the panel; it looks pressed while
// that content is shown. Tapping it again closes the panel on phones and goes back to the previous tab on the laptop.
import { useEditor } from './editorStore';
import { AI_TAB } from './Panel';

export function AiButton() {
  const layout = useEditor((s) => s.layout);
  const on = useEditor((s) => s.tab === 'ai' && s.panelOpen);
  return (
    <button
      className={`ed-ai-btn${on ? ' is-on' : ''}`}
      onClick={() => useEditor.getState().toggleAi()}
      aria-pressed={on}
      aria-label="AI & code"
      title="AI & code: connect your AI agent, paste or write code"
      data-tip="ai-tab"
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={AI_TAB.d} />
      </svg>
      <span>{layout === 'laptop' ? AI_TAB.name : AI_TAB.short}</span>
    </button>
  );
}
