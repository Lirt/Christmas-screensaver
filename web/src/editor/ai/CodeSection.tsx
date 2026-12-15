// Gizmos > Code: write a draw(ctx, t, w, h) program, watch it in a small live preview (it follows the typing after a
// short pause) and add it to the scene. Only adds: no selecting, no updating, no name (items are called "Code"). Code
// already in the scene is changed in the Edit tab's Code sub-tab. The editor is shared: ./CodeEditor.tsx.
import { useEffect, useState } from 'react';
import { MAX_CODE_BYTES } from '@shared';
import { Icon } from '../../ui';
import { useEditor } from '../editorStore';
import { addItemAtViewCenter } from '../actions';
import { useAi } from './aiStore';
import { CODE_DEFAULT_SIZE } from './examples';
import { CodeControls, codeBytes } from './CodeEditor';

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

  const tooBig = codeBytes(src) > MAX_CODE_BYTES;
  const empty = !src.trim();
  // The status belongs to the draft only once the preview caught up with the textarea.
  const broken = running === src && !!status && /^error/.test(status);

  const add = () => {
    if (tooBig || empty || broken) return;
    const id = addItemAtViewCenter({ kind: 'code', ...CODE_DEFAULT_SIZE, data: { name: NAME, code: src } });
    if (id) useEditor.getState().showToast('Added to your scene');
  };

  return (
    <CodeControls
      src={src}
      running={running}
      name={NAME}
      onStatus={setStatus}
      onSrc={(v) => useAi.getState().setCode({ src: v })}
      onRunNow={setRunning}
      side={
        <>
          <button className="ai-go" onClick={add} disabled={readOnly || tooBig || broken || empty} data-testid="code-add">
            <Icon name="plus" size={16} /> Add to scene
          </button>
          <div className="ai-tip">Updates as you type.</div>
        </>
      }
    />
  );
}
