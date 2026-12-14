// Code: write a draw(ctx, t, w, h) program, Run it in a small live preview, add it or update the selected code item.
import { useEffect, useState, type KeyboardEvent } from 'react';
import { MAX_CODE_BYTES } from '@shared';
import { Icon } from '../../ui';
import { useSceneStore } from '../../sync';
import { useEditor } from '../editorStore';
import { addItemAtViewCenter, updateItem } from '../actions';
import { useAi } from './aiStore';
import { CODE_DEFAULT_SIZE, CODE_STARTER } from './examples';
import { SandboxPreview } from './Preview';
import { ItemProblem } from './parts';

const bytes = (s: string) => new TextEncoder().encode(s).length;

export function CodeSection() {
  const draft = useAi((s) => s.code);
  const readOnly = useEditor((s) => s.readOnly);
  const selectedId = useEditor((s) => s.selectedId);
  const sel = useSceneStore((s) => (selectedId ? s.items[selectedId] : undefined));
  const selCode = sel?.kind === 'code' ? sel : null;
  const [status, setStatus] = useState<string | null>(null);

  // Opening this section with a code item selected loads it (only when it is a different item than the one in the
  // editor). "Edit code" in the Edit tab opens the section this way.
  useEffect(() => {
    if (selCode && useAi.getState().code.loadedId !== selCode.id) {
      useAi.getState().setCode({ name: selCode.data.name, src: selCode.data.code, running: selCode.data.code, loadedId: selCode.id });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selCode?.id]);

  const loaded = useSceneStore((s) => (draft.loadedId ? s.items[draft.loadedId] : undefined));
  // The item being edited: the one loaded or just added (adding does not select it). Update targets it.
  const target = loaded?.kind === 'code' ? loaded : null;
  const box = loaded?.kind === 'code' ? { w: loaded.w, h: loaded.h } : CODE_DEFAULT_SIZE;
  const size = bytes(draft.src);
  const tooBig = size > MAX_CODE_BYTES;
  const dirty = draft.src !== draft.running;
  const broken = !dirty && !!status && status !== 'ok' && /^error/.test(status);
  const name = (draft.name.trim() || 'My code').slice(0, 60);

  const run = () => useAi.getState().setCode({ running: draft.src });

  const add = () => {
    if (tooBig || !draft.src.trim()) return;
    run();
    const id = addItemAtViewCenter({ kind: 'code', ...CODE_DEFAULT_SIZE, data: { name, code: draft.src } });
    if (id) {
      useAi.getState().setCode({ loadedId: id });
      useEditor.getState().showToast('Added to your scene');
    }
  };

  const update = () => {
    if (!target || tooBig || !draft.src.trim()) return;
    run();
    updateItem(target.id, { data: { name, code: draft.src } });
    useEditor.getState().showToast('Updated');
  };

  const fresh = () => useAi.getState().setCode({ name: 'My code', src: CODE_STARTER, running: CODE_STARTER, loadedId: null });

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      run();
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
          <SandboxPreview spec={{ kind: 'code', code: draft.running, name, ...box }} onStatus={setStatus} />
        </div>
        <div className="ai-top-right">
          <div className="ai-row">
            <input
              className="ai-input"
              value={draft.name}
              maxLength={60}
              onChange={(e) => useAi.getState().setCode({ name: e.target.value })}
              placeholder="Name"
              aria-label="Name"
            />
            {draft.loadedId ? (
              <button className="ai-soft ai-soft--icon" onClick={fresh} title="Start a new program" aria-label="New program">
                <Icon name="plus" size={16} />
              </button>
            ) : null}
          </div>
          <button className="ai-run" onClick={run} data-testid="code-run">
            <Icon name="play" size={16} /> Run
          </button>
          <button className={target ? 'ai-soft' : 'ai-go'} onClick={add} disabled={readOnly || tooBig || broken || !draft.src.trim()} data-testid="code-add">
            <Icon name="plus" size={16} /> Add to scene
          </button>
          {target ? (
            <button className="ai-go" onClick={update} disabled={readOnly || tooBig || broken || !draft.src.trim()} data-testid="code-update">
              <Icon name="edit" size={16} /> Update in scene
            </button>
          ) : null}
        </div>
      </div>
      {target ? <ItemProblem status={target.status} what={`"${target.data.name}" in the scene`} /> : null}
      <textarea
        className="ai-text ai-text--code"
        value={draft.src}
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
        {dirty ? <span>press Run to see changes</span> : null}
      </div>
    </div>
  );
}
