// AI & code tab (TECH-PLAN §10, steps 12 and 14): Connect (MCP URL, agent commands), Paste (AI prompt + paste box),
// Code (write a draw() program) and Tixy. The panel is small, so these are four sub-tabs. Drafts live in
// ../ai/aiStore.ts and survive switching editor tabs. Opened by the top-row "AI & code" button (AiButton) or by
// "Edit code" in the Edit tab, which sets the sub-tab; Code/Tixy load the selected item when they mount.
import { useAi, type AiSub } from '../ai/aiStore';
import { ConnectSection, useAgentConnected } from '../ai/ConnectSection';
import { PasteSection } from '../ai/PasteSection';
import { CodeSection } from '../ai/CodeSection';
import { TixySection } from '../ai/TixySection';
import '../ai/ai.css';

const SUBS: { id: AiSub; name: string }[] = [
  { id: 'connect', name: 'Connect' },
  { id: 'paste', name: 'Paste' },
  { id: 'code', name: 'Code' },
  { id: 'tixy', name: 'Tixy' },
];

export function AiTab() {
  const sub = useAi((s) => s.sub);
  const connected = useAgentConnected();

  return (
    <div className="ai">
      <div className="ed-seg ai-subs" role="tablist" aria-label="AI and code">
        {SUBS.map((s) => (
          <button
            key={s.id}
            role="tab"
            aria-selected={sub === s.id}
            className={sub === s.id ? 'is-on' : undefined}
            onClick={() => useAi.getState().set({ sub: s.id })}
          >
            {s.name}
            {s.id === 'connect' && connected ? <i className="ai-dot" aria-label="agent connected" /> : null}
          </button>
        ))}
      </div>
      {sub === 'connect' ? <ConnectSection /> : sub === 'paste' ? <PasteSection /> : sub === 'code' ? <CodeSection /> : <TixySection />}
    </div>
  );
}
