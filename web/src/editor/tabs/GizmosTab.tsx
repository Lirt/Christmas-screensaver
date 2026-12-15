// Gizmos tab (docs/spec/product.md): code and animated things. Three sub-tabs, one at a time: Tixy (default), Code and Paste.
// Drafts live in ../ai/aiStore.ts and survive switching editor tabs. Add-only: nothing here binds to the selection; a
// tixy or code item in the scene is edited live in the Edit tab's Tixy / Code sub-tab (the controls are shared). The MCP
// instructions are not here: the top-row AI button opens them in a dialog (../ai/AiDialog.tsx).
import { useEffect, useRef } from 'react';
import { useAi, type AiSub } from '../ai/aiStore';
import { PasteSection } from '../ai/PasteSection';
import { CodeSection } from '../ai/CodeSection';
import { TixySection } from '../ai/TixySection';
import '../ai/ai.css';

/** The tab's name, in one place so it is easy to rename. */
export const GIZMOS_NAME = 'Gizmos';

const SUBS: { id: AiSub; name: string }[] = [
  { id: 'tixy', name: 'Tixy' },
  { id: 'code', name: 'Code' },
  { id: 'paste', name: 'Paste' },
];

export function GizmosTab() {
  const sub = useAi((s) => s.sub);
  const ref = useRef<HTMLDivElement>(null);
  // Each sub-tab starts at the top (the panel body keeps its scroll position otherwise).
  useEffect(() => {
    const body = ref.current?.closest('.ed-panel-body');
    if (body) body.scrollTop = 0;
  }, [sub]);
  return (
    <div className="ai" ref={ref}>
      <div className="ai-subs" role="tablist" aria-label={GIZMOS_NAME}>
        {SUBS.map((s) => (
          <button
            key={s.id}
            role="tab"
            aria-selected={sub === s.id}
            className={sub === s.id ? 'is-on' : undefined}
            onClick={() => useAi.getState().set({ sub: s.id })}
          >
            {s.name}
          </button>
        ))}
      </div>
      <div className="ai-card" role="tabpanel">
        {sub === 'paste' ? <PasteSection /> : sub === 'code' ? <CodeSection /> : <TixySection />}
      </div>
    </div>
  );
}
