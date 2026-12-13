// Paste: "Copy AI prompt" for people with only a chatbot, and the paste box that detects svg / code / tixy,
// previews it and adds it to the scene (TECH-PLAN §7 "Without an agent").
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../ui';
import { useSession } from '../../session';
import { api } from '../../sync';
import { useEditor } from '../editorStore';
import { addItemAtViewCenter } from '../actions';
import { useAi, type PromptKind } from './aiStore';
import { copyLazy } from './clipboard';
import { detectPaste } from './detect';
import { CODE_DEFAULT_SIZE, svgBox, tixyBox } from './examples';
import { SandboxPreview, SvgPreview } from './Preview';
import { watchNextRejection } from './watch';

const KINDS: { id: PromptKind; name: string }[] = [
  { id: 'svg', name: 'SVG' },
  { id: 'code', name: 'Code' },
  { id: 'tixy', name: 'Tixy' },
];

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function PromptCopy() {
  const kind = useAi((s) => s.promptKind);
  const session = useSession((s) => s.session);
  const [busy, setBusy] = useState(false);
  const [manual, setManual] = useState<string | null>(null);

  const copy = async (k: PromptKind) => {
    if (!session) return;
    useAi.getState().set({ promptKind: k });
    setBusy(true);
    setManual(null);
    const pending = (async () => {
      const res = await fetch(`/api/scenes/${encodeURIComponent(session.sceneId)}/prompt?type=${k}`, {
        headers: { 'X-Scene-Key': session.key },
        cache: 'no-store',
      });
      if (!res.ok) throw new Error(`prompt ${res.status}`);
      const body = (await res.json()) as { prompt: string };
      return body.prompt;
    })();
    try {
      const ok = await copyLazy(pending);
      if (ok) useEditor.getState().showToast('Prompt copied. Paste it into your chatbot');
      else {
        // The browser refused (no user gesture left): show the text so it can be selected by hand.
        setManual(await pending);
        useEditor.getState().showToast('Could not copy. Select the text below and copy it');
      }
    } catch {
      useEditor.getState().showToast('Could not get the prompt. Are you online?');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ai-prompt">
      <div className="ai-sec-title">Copy AI prompt</div>
      <div className="ai-seg-row" role="group" aria-label="What should the AI make?">
        {KINDS.map((k) => (
          <button key={k.id} className={`ai-prompt-btn${k.id === kind ? ' is-last' : ''}`} onClick={() => void copy(k.id)} disabled={busy || !session}>
            <Icon name="copy" size={15} /> {k.name}
          </button>
        ))}
      </div>
      <div className="ai-tip">Paste it into ChatGPT, Claude or Gemini, describe what you want, then paste the answer below.</div>
      {manual ? (
        <textarea className="ai-text ai-text--small" readOnly value={manual} rows={4} onFocus={(e) => e.currentTarget.select()} aria-label="Prompt to copy by hand" />
      ) : null}
    </div>
  );
}

export function PasteSection() {
  const text = useAi((s) => s.pasteText);
  const nameField = useAi((s) => s.pasteName);
  const readOnly = useEditor((s) => s.readOnly);
  const settled = useDebounced(text, 350);
  const d = detectPaste(settled);
  const stale = settled !== text;
  const found = useRef<HTMLDivElement>(null);
  const foundType = d.type;
  // The panel is small: when something is recognised, bring its preview and Add button into view.
  useEffect(() => {
    if (foundType !== 'none') found.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [foundType]);

  const label = d.type === 'svg' ? 'SVG picture' : d.type === 'code' ? 'Code' : d.type === 'tixy' ? 'Tixy expression' : null;
  const name = (nameField.trim() || (d.type === 'none' ? '' : d.name)).slice(0, 60);
  const canAdd = d.type !== 'none' && !d.error && !stale && !readOnly;

  const add = () => {
    if (!canAdd) return;
    let id: string | null = null;
    if (d.type === 'svg') {
      const b = svgBox(d.w, d.h);
      watchNextRejection('SVG');
      id = addItemAtViewCenter({ kind: 'svg', w: b.w, h: b.h, data: { name, svgRev: 0 } }, { svg: d.svg });
    } else if (d.type === 'code') {
      id = addItemAtViewCenter({ kind: 'code', ...CODE_DEFAULT_SIZE, data: { name, code: d.code } });
    } else {
      const b = tixyBox(16, 16);
      id = addItemAtViewCenter({
        kind: 'tixy',
        ...b,
        data: { name, expr: d.expr, cols: 16, rows: 16, shape: 'dot', colors: ['#FFFFFF', '#D7322A'] },
      });
    }
    if (id) {
      useAi.getState().set({ pasteText: '', pasteName: '', lastAddedId: id });
      useEditor.getState().showToast('Added to your scene');
    }
  };

  const openInEditor = () => {
    if (d.type === 'code') {
      useAi.getState().setCode({ name, src: d.code, running: d.code, loadedId: null });
      useAi.getState().set({ sub: 'code' });
    } else if (d.type === 'tixy') {
      useAi.getState().setTixy({ name, expr: d.expr, loadedId: null, example: null });
      useAi.getState().set({ sub: 'tixy' });
    }
  };

  return (
    <div className="ai-sec">
      <PromptCopy />
      <div className="ai-sec-title">Paste SVG / code</div>
      <textarea
        className="ai-text"
        value={text}
        onChange={(e) => useAi.getState().set({ pasteText: e.target.value })}
        placeholder={'Paste the AI’s answer here: an <svg>…</svg> picture, a draw() program or a tixy expression.'}
        rows={3}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        aria-label="Pasted SVG, code or tixy"
        data-testid="paste-box"
      />
      {d.type === 'none' ? (
        <div className={text.trim() ? 'ai-error' : 'ai-tip'}>{d.hint}</div>
      ) : (
        <div className="ai-sec" ref={found}>
          <div className="ai-row">
            <span className="ai-detected" data-testid="detected">
              <Icon name="check" size={14} /> {label}
            </span>
            <input
              className="ai-input"
              value={nameField}
              maxLength={60}
              placeholder={d.name}
              onChange={(e) => useAi.getState().set({ pasteName: e.target.value })}
              aria-label="Name"
            />
          </div>
          {d.error ? <div className="ai-error">{d.error}</div> : null}
          {d.type === 'svg' ? (
            <SvgPreview svg={d.svg} ratio={d.w / d.h} error={d.error} />
          ) : d.type === 'code' && !d.error ? (
            <SandboxPreview spec={{ kind: 'code', code: d.code, name, ...CODE_DEFAULT_SIZE }} />
          ) : d.type === 'tixy' && !d.error ? (
            <SandboxPreview spec={{ kind: 'tixy', expr: d.expr, name, ...tixyBox(16, 16), cols: 16, rows: 16, shape: 'dot', colors: ['#FFFFFF', '#D7322A'] }} />
          ) : null}
          <div className="ai-actions">
            <button className="ai-go" onClick={add} disabled={!canAdd} data-testid="paste-add">
              <Icon name="plus" size={16} /> Add to scene
            </button>
            {d.type === 'code' || d.type === 'tixy' ? (
              <button className="ai-soft" onClick={openInEditor}>
                <Icon name="code" size={16} /> Edit first
              </button>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
