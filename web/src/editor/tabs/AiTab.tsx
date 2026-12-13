// AI & code tab (TECH-PLAN §10, steps 12 and 14): Connect (MCP URL, agent commands), Paste (AI prompt + paste box),
// Code (write a draw() program) and Tixy. The panel is small, so these are four sub-tabs. Drafts live in
// ../ai/aiStore.ts and survive switching editor tabs.
import { useEffect } from 'react';
import { useSceneStore } from '../../sync';
import { useEditor } from '../editorStore';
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
  const selectedId = useEditor((s) => s.selectedId);
  const selKind = useSceneStore((s) => (selectedId ? s.items[selectedId]?.kind : undefined));

  const selStatus = useSceneStore((s) => (selectedId ? s.items[selectedId]?.status : undefined));

  // Selecting a code or tixy item opens the matching sub-tab when it is not in the editor yet, or when it has a problem.
  useEffect(() => {
    const ai = useAi.getState();
    if (ai.lastAddedId && ai.lastAddedId !== selectedId) ai.set({ lastAddedId: null });
    if (!selectedId || (selKind !== 'code' && selKind !== 'tixy')) return;
    if (ai.lastAddedId === selectedId) return; // just added by this tab: stay where you are
    const loadedId = selKind === 'code' ? ai.code.loadedId : ai.tixy.loadedId;
    const problem = !!selStatus && selStatus !== 'ok';
    if (loadedId !== selectedId || problem) ai.set({ sub: selKind });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, selKind]);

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
