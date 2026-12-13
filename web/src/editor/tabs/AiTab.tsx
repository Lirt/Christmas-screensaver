// AI & code tab: PLACEHOLDER. Built next (TECH-PLAN steps 12 and 14): MCP connect panel (URL, Copy, per-agent
// commands, status light from useScene().agentAt), Copy AI prompt, Paste SVG / code, Write code, Tixy panel.
// Add items with addItemAtViewCenter(draft, { svg }) from ../actions (see ../editorStore.ts).
export function AiTab() {
  return (
    <div className="ed-empty">
      <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" />
      </svg>
      <div className="ed-empty-title">Connect your AI</div>
      <div className="ed-empty-text">Agent connection, paste SVG / code and tixy are coming here.</div>
    </div>
  );
}
