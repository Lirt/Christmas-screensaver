// The description of a magic-pen sketch (the agent reads it as `hint` in get_sketches). Used twice: the "What is it?"
// line of the Magic pen tab (sketch drawn last, not an undo step) and the Edit tab of a selected, still unfinished
// sketch (multi-line, one undo step per saved text).
import { useEffect, useRef, useState } from 'react';
import { patchItem, useSceneStore } from '../../sync';
import { updateItem } from '../actions';
import { useEditor } from '../editorStore';

const MAX_HINT = 300;

export function SketchHint({ id, multiline = false }: { id: string | null; multiline?: boolean }) {
  const item = useSceneStore((s) => (id ? s.items[id] : undefined));
  const readOnly = useEditor((s) => s.readOnly);
  const [text, setText] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const idRef = useRef<string | null>(null);
  const textRef = useRef('');

  const flush = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const sid = idRef.current;
    if (!sid) return;
    const cur = useSceneStore.getState().items[sid];
    if (!cur || cur.kind !== 'sketch' || useEditor.getState().readOnly) return;
    const hint = textRef.current.trim().slice(0, MAX_HINT);
    if ((cur.data.hint ?? '') === hint) return;
    const { hint: _old, ...rest } = cur.data;
    void _old;
    const data = hint ? { ...rest, hint } : rest;
    // Pen tab: not an undo step (Undo should take back the last stroke, not the caption). Edit tab: undoable.
    if (multiline) updateItem(sid, { data }, { coalesceKey: `hint:${sid}` });
    else patchItem(sid, { data });
  };

  // A different sketch: save the old one's text, start the field fresh with the new one's.
  const sketchId = item?.kind === 'sketch' ? item.id : null;
  useEffect(() => {
    flush();
    idRef.current = sketchId;
    const cur = sketchId ? useSceneStore.getState().items[sketchId] : undefined;
    const t = cur && cur.kind === 'sketch' ? (cur.data.hint ?? '') : '';
    textRef.current = t;
    setText(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sketchId]);
  useEffect(() => flush, []);

  if (!sketchId) return null;
  const change = (v: string) => {
    setText(v);
    textRef.current = v;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 600);
  };
  return (
    <label className="br-hint">
      <span>{multiline ? 'Describe it for your AI agent' : 'What is it? (optional)'}</span>
      {multiline ? (
        <textarea
          value={text}
          maxLength={MAX_HINT}
          rows={3}
          placeholder="A reindeer pulling Santa's sleigh, with a red nose and tiny bells..."
          disabled={readOnly}
          data-testid="sketch-hint"
          onChange={(e) => change(e.target.value)}
          onBlur={flush}
        />
      ) : (
        <input
          type="text"
          value={text}
          maxLength={80}
          placeholder="a reindeer, a tree, Santa..."
          disabled={readOnly}
          enterKeyHint="done"
          onChange={(e) => change(e.target.value)}
          onBlur={flush}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              flush();
              e.currentTarget.blur();
            }
          }}
        />
      )}
    </label>
  );
}
