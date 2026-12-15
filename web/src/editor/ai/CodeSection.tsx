// Code: write a draw(ctx, t, w, h) program, watch it in a small live preview (it follows the typing after a short pause)
// and add it to the scene. Never bound to a scene item: no selecting, no updating, no name (items are called "Code").
import { useEffect, useState, type KeyboardEvent } from 'react';
import { MAX_CODE_BYTES } from '@shared';
import { Icon } from '../../ui';
import { useEditor } from '../editorStore';
import { addItemAtViewCenter } from '../actions';
import { useAi } from './aiStore';
import { CODE_DEFAULT_SIZE } from './examples';
import { SandboxPreview } from './Preview';

const bytes = (s: string) => new TextEncoder().encode(s).length;
const NAME = 'Code';
const PREVIEW_DELAY_MS = 500;

export function CodeSection() {
  const src = useAi((s) => s.code.src);
  const readOnly = useEditor((s) => s.readOnly);
  const [status, setStatus] = useState<string | null>(null);
  // What the preview runs: follows the textarea after a pause in typing (Ctrl/Cmd+Enter refreshes at once).
  const [running, setRunning] = useState(src);
  useEffect(() => {
    const t = setTimeout(() => setRunning(src), PREVIEW_DELAY_MS);
    return () => clearTimeout(t);
  }, [src]);

  const size = bytes(src);
  const tooBig = size > MAX_CODE_BYTES;
  const empty = !src.trim();
  // The status belongs to the draft only once the preview caught up with the textarea.
  const broken = running === src && !!status && /^error/.test(status);

  const add = () => {
    if (tooBig || empty || broken) return;
    const id = addItemAtViewCenter({ kind: 'code', ...CODE_DEFAULT_SIZE, data: { name: NAME, code: src } });
    if (id) useEditor.getState().showToast('Added to your scene');
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      setRunning(e.currentTarget.value);
    } else if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      const ta = e.currentTarget;
      const { selectionStart: a, selectionEnd: b } = ta;
      const next = `${ta.value.slice(0, a)}  ${ta.value.slice(b)}`;
      useAi.getState().setCode({ src: next });
      requestAnimationFrame(() => ta.setSelectionRange(a + 2, a + 2));
    }
  };

  return (
    <div className="ai-sec">
      <div className="ai-top">
        <div className="ai-top-left">
          <SandboxPreview spec={{ kind: 'code', code: running, name: NAME, ...CODE_DEFAULT_SIZE }} onStatus={setStatus} />
        </div>
        <div className="ai-top-right">
          <button className="ai-go" onClick={add} disabled={readOnly || tooBig || broken || empty} data-testid="code-add">
            <Icon name="plus" size={16} /> Add to scene
          </button>
        </div>
      </div>
      <textarea
        className="ai-text ai-text--code"
        value={src}
        onChange={(e) => useAi.getState().setCode({ src: e.target.value })}
        onKeyDown={onKey}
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
    </div>
  );
}
