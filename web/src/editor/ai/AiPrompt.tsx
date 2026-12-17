// The built-in AI's controls, shared by Tixy / Code (Gizmos and Edit) and the magic pen: the Text | Code tabs, the
// wish box and the "Make it" button with its status line. Without an AI on this server the button is disabled.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { MAX_AI_PROMPT_CHARS } from '@shared';
import { Icon } from '../../ui';
import { useSceneStore } from '../../sync';
import { useEditor } from '../editorStore';
import { setGen, useGen } from './genStore';

export type TextMode = 'text' | 'code';

/** "Text" (describe it, shown first) | "Code" (the program or formula itself). */
export function ModeTabs({ mode, codeLabel, onMode }: { mode: TextMode; codeLabel: string; onMode: (m: TextMode) => void }) {
  return (
    <div className="ed-seg ai-mode" role="tablist" aria-label="How to make it">
      {(['text', 'code'] as const).map((m) => (
        <button key={m} role="tab" aria-selected={mode === m} className={mode === m ? 'is-on' : undefined} onClick={() => onMode(m)} data-testid={`mode-${m}`}>
          {m === 'text' ? 'Text' : codeLabel}
        </button>
      ))}
    </div>
  );
}

/** Why the AI cannot be asked right now, or null. */
function useAiBlocked(): string | null {
  const ai = useSceneStore((s) => s.ai);
  if (!ai) return 'Connecting…';
  if (ai.state === 'none') return 'LLM/AI integration is not enabled in this instance.';
  if (ai.state === 'off') return 'The organisers have switched the AI off.';
  if (ai.left <= 0) return 'No AI wishes left for this scene.';
  return null;
}

/** Seconds since `startedAt`, so a long wait does not look stuck. */
function Waiting({ startedAt }: { startedAt: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return <>The elves are working… {Math.max(0, Math.round((now - startedAt) / 1000))} s</>;
}

/** The button that asks the AI, and one line under it: why it is disabled, how long it takes, what went wrong. */
export function AiGo({ slot, label, empty, onGo, children }: { slot: string; label: string; empty?: boolean; onGo: () => void; children?: ReactNode }) {
  const gen = useGen(slot);
  const left = useSceneStore((s) => s.ai?.left ?? 0);
  const readOnly = useEditor((s) => s.readOnly);
  const blocked = useAiBlocked();
  const busy = gen.startedAt != null;
  const go = () => {
    // Closes the phone's keyboard (the result needs the room) and saves a description that is still being typed:
    // iOS does not take the focus off a text box when a button is tapped.
    (document.activeElement as HTMLElement | null)?.blur();
    onGo();
  };
  return (
    <>
      <div className="ai-actions">
        <button className="ai-go ai-go--wish" onClick={go} disabled={!!blocked || busy || readOnly || empty} data-testid="ai-go">
          <Icon name="sparkle" size={16} /> {busy ? 'Making it…' : label}
        </button>
        {children}
      </div>
      <div className={gen.error && !busy ? 'ai-error' : 'ai-tip'} role="status" aria-live="polite" data-testid="ai-status">
        {busy ? (
          <Waiting startedAt={gen.startedAt!} />
        ) : gen.error ? (
          gen.error
        ) : (
          (blocked ?? `Your text goes to an AI service. ${left} ${left === 1 ? 'wish' : 'wishes'} left.`)
        )}
      </div>
    </>
  );
}

/** The wish box with its button (Tixy / Code "Text" tab). */
export function AiPrompt({ slot, placeholder, onGo }: { slot: string; placeholder: string; onGo: (prompt: string) => void }) {
  const gen = useGen(slot);
  const readOnly = useEditor((s) => s.readOnly);
  const prompt = gen.prompt.trim();
  // Done: the panel is short on phones, so bring the preview (and the Add button beside it) into view.
  const ref = useRef<HTMLDivElement>(null);
  const busy = gen.startedAt != null;
  const wasBusy = useRef(busy);
  useEffect(() => {
    const done = wasBusy.current && !busy && !gen.error;
    wasBusy.current = busy;
    if (done) ref.current?.closest('.ai-sec')?.querySelector('.ai-top')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [busy, gen.error]);
  return (
    <div className="ai-wish ai-wish--row" ref={ref}>
      <textarea
        className="ai-text"
        value={gen.prompt}
        onChange={(e) => setGen(slot, { prompt: e.target.value, error: null })}
        maxLength={MAX_AI_PROMPT_CHARS}
        readOnly={readOnly}
        rows={2}
        placeholder={placeholder}
        aria-label="Describe what you want"
        data-testid="ai-prompt"
      />
      <AiGo slot={slot} label="Make it" empty={!prompt} onGo={() => onGo(prompt)} />
    </div>
  );
}
