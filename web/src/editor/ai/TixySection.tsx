// Gizmos > Tixy: a draft (../ai/aiStore.ts) and one Add button. Only adds new things: a tixy already in the scene is
// changed in the Edit tab's Tixy sub-tab (TixyItemEditor). The controls are shared: ./TixyEditor.tsx.
import { useEffect, useState } from 'react';
import { MAX_TIXY_EXPR_CHARS } from '@shared';
import { Icon } from '../../ui';
import { useEditor } from '../editorStore';
import { addItemAtViewCenter } from '../actions';
import { useAi } from './aiStore';
import { tixyBox } from './examples';
import { TixyControls } from './TixyEditor';
import { AiPrompt } from './AiPrompt';
import { problemOf, setGen, startGen, useGen } from './genStore';

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function TixySection() {
  const draft = useAi((s) => s.tixy);
  const readOnly = useEditor((s) => s.readOnly);
  const [status, setStatus] = useState<string | null>(null);
  const expr = useDebounced(draft.expr, 300);
  // Tixy things have no name of their own: it follows the chosen example ("Custom tixy" once the formula is edited).
  const name = (draft.name.trim() || 'Tixy').slice(0, 60);
  const tooLong = draft.expr.length > MAX_TIXY_EXPR_CHARS;
  const empty = !draft.expr.trim();
  const broken = expr === draft.expr && !!status && /^error/.test(status);
  const set = useAi.getState().setTixy;

  const mode = useAi((s) => s.tixyMode);
  const gen = useGen('tixy');
  // The AI answered (maybe while this tab was closed): its tixy becomes the draft, named after the wish.
  useEffect(() => {
    const r = gen.result;
    if (r?.kind !== 'tixy') return;
    set({ name: gen.prompt.trim() || 'Custom tixy', expr: r.expr, cols: r.cols, rows: r.rows, shape: r.shape, colors: r.colors, example: null });
    setGen('tixy', { result: null });
  }, [gen.result, gen.prompt, set]);

  const ask = (prompt: string) =>
    void startGen('tixy', {
      kind: 'tixy',
      prompt,
      // An untouched example is not "what I have": a wish starts fresh then.
      ...(draft.example || empty || tooLong
        ? {}
        : { current: { expr: draft.expr, cols: draft.cols, rows: draft.rows, shape: draft.shape, colors: draft.colors, problem: broken ? problemOf(status) : undefined } }),
    });

  const add = () => {
    if (tooLong || empty || broken) return;
    const data = { name, expr: draft.expr, cols: draft.cols, rows: draft.rows, shape: draft.shape, colors: draft.colors };
    // Adding does not select the new thing; the draft stays for adding another one.
    const id = addItemAtViewCenter({ kind: 'tixy', ...tixyBox(draft.cols, draft.rows), data });
    if (id) useEditor.getState().showToast('Added to your scene');
  };

  return (
    <TixyControls
      expr={draft.expr}
      previewExpr={expr}
      name={name}
      look={draft}
      example={draft.example}
      onStatus={setStatus}
      mode={mode}
      onMode={(m) => useAi.getState().set({ tixyMode: m })}
      wish={<AiPrompt slot="tixy" placeholder="Describe it: a beating heart, rainbow rain..." onGo={ask} />}
      action={
        <button className="ai-go" onClick={add} disabled={readOnly || tooLong || empty || broken} data-testid="tixy-add">
          <Icon name="plus" size={16} /> Add
        </button>
      }
      onExpr={(v) => set({ expr: v, example: null, name: draft.example ? 'Custom tixy' : draft.name })}
      onExample={(e) => set({ name: e.name, expr: e.expr, cols: e.cols, rows: e.rows, shape: e.shape, colors: e.colors, example: e.id })}
      onLook={set}
      onGrid={set}
    />
  );
}
