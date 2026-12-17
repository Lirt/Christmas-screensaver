// The code editor, shared by Gizmos > Code (a draft with "Add to scene", ./CodeSection.tsx) and the Edit tab's Code
// sub-tab (CodeItemEditor below: bound to the selected item, good code goes to it by itself, no buttons).
// A draw(ctx, t, w, h) program, a small live preview that follows the typing after a pause, the byte count.
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { MAX_CODE_BYTES, type CodeItem } from '@shared';
import { useSceneStore } from '../../sync';
import { useEditor } from '../editorStore';
import { updateItem } from '../actions';
import { CODE_DEFAULT_SIZE } from './examples';
import { SandboxPreview } from './Preview';
import { ItemProblem } from './parts';
import { AiPrompt, ModeTabs, type TextMode } from './AiPrompt';
import { problemOf, setGen, startGen, useGen } from './genStore';
import { liveUndo, useLiveText } from './live';

export const codeBytes = (s: string) => new TextEncoder().encode(s).length;

export interface CodeControlsProps {
  /** The text box. */
  src: string;
  /** What the preview runs (the text box after a pause in typing). */
  running: string;
  name: string;
  /** Preview box (the item's size; the default size for a draft). */
  box?: { w: number; h: number };
  disabled?: boolean;
  /** Right of the preview: the top edge lines up with the preview's (Gizmos: "Add to scene" and a note; Edit: a note). */
  side?: ReactNode;
  /** Under the text box. */
  notice?: ReactNode;
  onStatus?: (s: string) => void;
  onSrc: (src: string) => void;
  /** Ctrl/Cmd+Enter: run the text box now. */
  onRunNow: (src: string) => void;
  textProps?: { onFocus: () => void; onBlur: () => void };
  /** "Text" (the wish box) or "Code" (the text box). */
  mode: TextMode;
  onMode: (m: TextMode) => void;
  /** The wish box. */
  wish: ReactNode;
}

export function CodeControls(p: CodeControlsProps) {
  const size = codeBytes(p.src);
  const tooBig = size > MAX_CODE_BYTES;
  const box = p.box ?? CODE_DEFAULT_SIZE;

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      p.onRunNow(e.currentTarget.value);
    } else if (e.key === 'Tab' && !e.shiftKey && !p.disabled) {
      e.preventDefault();
      const ta = e.currentTarget;
      const { selectionStart: a, selectionEnd: b } = ta;
      p.onSrc(`${ta.value.slice(0, a)}  ${ta.value.slice(b)}`);
      requestAnimationFrame(() => ta.setSelectionRange(a + 2, a + 2));
    }
  };

  return (
    <div className="ai-sec">
      <ModeTabs mode={p.mode} codeLabel="Code" onMode={p.onMode} />
      {p.mode === 'text' ? p.wish : null}
      <div className="ai-top ai-top--code">
        <div className="ai-top-left">
          <SandboxPreview spec={{ kind: 'code', code: p.running, name: p.name, ...box }} onStatus={p.onStatus} />
        </div>
        <div className="ai-top-right">{p.side}</div>
      </div>
      {p.mode === 'code' ? (
        <>
          <textarea
            className="ai-text ai-text--code"
            value={p.src}
            onChange={(e) => p.onSrc(e.target.value)}
            onKeyDown={onKey}
            {...p.textProps}
            readOnly={p.disabled}
            rows={9}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            aria-label="Code"
            data-testid="code-box"
          />
          <div className="ai-meta">
            <span className={tooBig ? 'ai-error' : undefined}>
              {size} / {MAX_CODE_BYTES} bytes
            </span>
          </div>
        </>
      ) : null}
      {p.notice}
    </div>
  );
}

/**
 * Edit tab > Code: the editor bound to a code item. The code goes to the item after a pause in typing, once the
 * preview ran it without an error; broken code stays in the box only (the item keeps its last good code).
 * Render with key={item.id}.
 */
export function CodeItemEditor({ item }: { item: CodeItem }) {
  const readOnly = useEditor((s) => s.readOnly);
  const live = useLiveText(item.data.code, (code) => {
    if (!code.trim() || codeBytes(code) > MAX_CODE_BYTES) return;
    const cur = useSceneStore.getState().items[item.id];
    if (cur?.kind !== 'code') return;
    updateItem(item.id, { data: { ...cur.data, code } }, liveUndo(item.id));
  });
  const slot = `item:${item.id}`;
  const result = useGen(slot).result;
  const [mode, setMode] = useState<TextMode>('text');
  // The AI answered (maybe while this tab was closed): like typing it, so broken code never reaches the scene.
  useEffect(() => {
    if (result?.kind !== 'code' || readOnly) return; // voting: the answer waits
    setGen(slot, { result: null });
    live.setDraft(result.code);
    live.runNow();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result, readOnly]);
  const tooBig = codeBytes(live.draft) > MAX_CODE_BYTES;
  const empty = !live.draft.trim();
  const keeping = 'The scene keeps the last code that worked.';
  const showError = empty || tooBig || live.broken;
  const errRef = useRef<HTMLDivElement>(null);
  // Phones: the panel is short and scrolled to the caret; bring the error line under the box into view.
  useEffect(() => {
    if (showError) errRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [showError]);
  return (
    <CodeControls
      src={live.draft}
      running={live.running}
      name={item.data.name}
      box={{ w: item.w, h: item.h }}
      disabled={readOnly}
      mode={mode}
      onMode={setMode}
      wish={
        <AiPrompt
          slot={slot}
          placeholder="Change it: make it blue, slower, more snow..."
          onGo={(prompt) =>
            void startGen(slot, {
              kind: 'code',
              prompt,
              box: { w: item.w, h: item.h },
              current: {
                code: tooBig || empty ? item.data.code : live.draft,
                problem: problemOf(live.broken ? live.status : item.status),
              },
            })
          }
        />
      }
      onStatus={live.onStatus}
      onSrc={live.setDraft}
      onRunNow={live.runNow}
      textProps={live.textProps}
      side={<div className="ai-tip">Changes go to the scene by themselves.</div>}
      notice={
        // Under the text box, so it is in view while typing on a phone (the preview's status says the same up top).
        showError ? (
          <div className="ai-error" data-testid="live-broken" ref={errRef}>
            {empty ? `Empty. ${keeping}` : tooBig ? `Too big. ${keeping}` : `${live.status?.replace(/^(error|paused):\s*/, '')}. ${keeping}`}
          </div>
        ) : (
          <ItemProblem status={item.status} what={`"${item.data.name}" in the scene`} hint="Change the code or ask the AI to fix it." />
        )
      }
    />
  );
}
