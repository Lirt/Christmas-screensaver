// Gizmos > Code: pick an example or write a draw(ctx, t, w, h) program, watch it in a small live preview (it follows
// the typing after a short pause) and add it to the scene. Only adds: no selecting, no updating, no name field (items
// are named after the example, "Code" once edited). Code already in the scene is changed in the Edit tab's Code
// sub-tab. The editor is shared: ./CodeEditor.tsx.
import { useEffect, useState } from 'react';
import { MAX_CODE_BYTES } from '@shared';
import { Icon } from '../../ui';
import { useEditor } from '../editorStore';
import { addItemAtViewCenter } from '../actions';
import { useAi } from './aiStore';
import { CODE_EXAMPLES } from './examples';
import { CodeControls, codeBytes } from './CodeEditor';

const NAME = 'Code';
const PREVIEW_DELAY_MS = 500;

export function CodeSection() {
  const draft = useAi((s) => s.code);
  const src = draft.src;
  const example = CODE_EXAMPLES.find((e) => e.id === draft.example) ?? null;
  const name = example?.name ?? NAME;
  const readOnly = useEditor((s) => s.readOnly);
  const [status, setStatus] = useState<string | null>(null);
  // What the preview runs: follows the textarea after a pause in typing (Ctrl/Cmd+Enter refreshes at once).
  const [running, setRunning] = useState(src);
  useEffect(() => {
    const t = setTimeout(() => setRunning(src), PREVIEW_DELAY_MS);
    return () => clearTimeout(t);
  }, [src]);

  const tooBig = codeBytes(src) > MAX_CODE_BYTES;
  const empty = !src.trim();
  // The status belongs to the draft only once the preview caught up with the textarea.
  const broken = running === src && !!status && /^error/.test(status);

  const add = () => {
    if (tooBig || empty || broken) return;
    const id = addItemAtViewCenter({ kind: 'code', ...draft.box, data: { name, code: src } });
    if (id) useEditor.getState().showToast('Added to your scene');
  };

  return (
    <CodeControls
      src={src}
      running={running}
      name={name}
      box={draft.box}
      onStatus={setStatus}
      onSrc={(v) => useAi.getState().setCode({ src: v, example: null })}
      onRunNow={setRunning}
      side={
        <>
          <select
            className="ai-select"
            aria-label="Example"
            title="Example"
            value={draft.example ?? ''}
            disabled={readOnly}
            onChange={(ev) => {
              const e = CODE_EXAMPLES.find((x) => x.id === ev.target.value);
              if (!e) return;
              useAi.getState().setCode({ src: e.code, example: e.id, box: { w: e.w, h: e.h } });
              setRunning(e.code); // examples are known good: no typing pause
            }}
            data-testid="code-example"
          >
            {draft.example == null ? <option value="">Custom code</option> : null}
            {CODE_EXAMPLES.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
          <button className="ai-go" onClick={add} disabled={readOnly || tooBig || broken || empty} data-testid="code-add">
            <Icon name="plus" size={16} /> Add to scene
          </button>
          <div className="ai-tip">Updates as you type.</div>
        </>
      }
    />
  );
}
