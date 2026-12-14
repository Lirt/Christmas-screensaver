// Tixy: one expression (t, i, x, y) drives a grid of LEDs. Examples, grid size, shape, two colours, live preview.
import { useEffect, useState } from 'react';
import { MAX_TIXY_EXPR_CHARS, TIXY_SHAPES, type TixyShape } from '@shared';
import { Icon } from '../../ui';
import { useSceneStore } from '../../sync';
import { useEditor } from '../editorStore';
import { addItemAtViewCenter, updateItem } from '../actions';
import { useAi } from './aiStore';
import { SWATCHES, TIXY_EXAMPLES, tixyBox } from './examples';
import { SandboxPreview } from './Preview';
import { ItemProblem } from './parts';

const SHAPE_NAMES: Record<TixyShape, string> = { dot: 'Dot', square: 'Square', star: 'Star', flake: 'Flake', bulb: 'Bulb' };

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function Swatches({ label, value, onPick }: { label: string; value: string; onPick: (c: string) => void }) {
  return (
    <div className="ai-swatches" role="group" aria-label={label}>
      <span className="ed-row-label">{label}</span>
      {SWATCHES.map((c) => (
        <button
          key={c}
          className={`ai-swatch${c.toLowerCase() === value.toLowerCase() ? ' is-on' : ''}`}
          style={{ background: c }}
          onClick={() => onPick(c)}
          aria-label={`${label} ${c}`}
          aria-pressed={c.toLowerCase() === value.toLowerCase()}
        />
      ))}
    </div>
  );
}

export function TixySection() {
  const draft = useAi((s) => s.tixy);
  const readOnly = useEditor((s) => s.readOnly);
  const selectedId = useEditor((s) => s.selectedId);
  const sel = useSceneStore((s) => (selectedId ? s.items[selectedId] : undefined));
  const selTixy = sel?.kind === 'tixy' ? sel : null;
  const [status, setStatus] = useState<string | null>(null);

  // Opening this section with a tixy item selected loads it ("Edit tixy" in the Edit tab opens it this way).
  useEffect(() => {
    if (selTixy && useAi.getState().tixy.loadedId !== selTixy.id) {
      const d = selTixy.data;
      useAi.getState().setTixy({ name: d.name, expr: d.expr, cols: d.cols, rows: d.rows, shape: d.shape, colors: d.colors, loadedId: selTixy.id, example: null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selTixy?.id]);

  const expr = useDebounced(draft.expr, 300);
  const name = (draft.name.trim() || 'My tixy').slice(0, 60);
  const loaded = useSceneStore((s) => (draft.loadedId ? s.items[draft.loadedId] : undefined));
  // The item being edited: the one loaded or just added (adding does not select it). Update targets it.
  const target = loaded?.kind === 'tixy' ? loaded : null;
  const box = loaded?.kind === 'tixy' ? { w: loaded.w, h: loaded.h } : tixyBox(draft.cols, draft.rows);
  // The preview uses the box of the grid being edited so cells stay square.
  const previewBox = tixyBox(draft.cols, draft.rows);
  const tooLong = draft.expr.length > MAX_TIXY_EXPR_CHARS;
  const empty = !draft.expr.trim();
  const settled = expr === draft.expr;
  const broken = settled && !!status && /^error/.test(status);
  const set = useAi.getState().setTixy;
  const data = { name, expr: draft.expr, cols: draft.cols, rows: draft.rows, shape: draft.shape, colors: draft.colors };

  const add = () => {
    if (tooLong || empty) return;
    const id = addItemAtViewCenter({ kind: 'tixy', ...tixyBox(draft.cols, draft.rows), data });
    if (id) {
      set({ loadedId: id });
      useEditor.getState().showToast('Added to your scene');
    }
  };

  const update = () => {
    if (!target || tooLong || empty) return;
    const gridChanged = target.data.cols !== draft.cols || target.data.rows !== draft.rows;
    // Keep the width, follow the new grid's proportions.
    const fields = gridChanged ? { data, h: Math.max(16, Math.round((box.w * draft.rows) / draft.cols)) } : { data };
    updateItem(target.id, fields);
    useEditor.getState().showToast('Updated');
  };

  const fresh = () => {
    const e = TIXY_EXAMPLES[0];
    set({ name: 'My tixy', expr: e.expr, cols: e.cols, rows: e.rows, shape: e.shape, colors: e.colors, loadedId: null, example: e.id });
  };

  return (
    <div className="ai-sec">
      <div className="ai-sticky">
        <SandboxPreview
          spec={{ kind: 'tixy', expr, name, ...previewBox, cols: draft.cols, rows: draft.rows, shape: draft.shape, colors: draft.colors }}
          onStatus={setStatus}
        />
      </div>
      {target ? <ItemProblem status={target.status} what={`"${target.data.name}" in the scene`} /> : null}

      <div className="ed-chips" role="group" aria-label="Examples">
        {TIXY_EXAMPLES.map((e) => (
          <button
            key={e.id}
            className={`ed-cat${draft.example === e.id ? ' is-on' : ''}`}
            aria-pressed={draft.example === e.id}
            onClick={() => set({ expr: e.expr, cols: e.cols, rows: e.rows, shape: e.shape, colors: e.colors, example: e.id })}
          >
            {e.name}
          </button>
        ))}
      </div>

      <textarea
        className="ai-text ai-text--code"
        value={draft.expr}
        onChange={(e) => set({ expr: e.target.value, example: null })}
        rows={3}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        aria-label="Tixy expression"
        placeholder="sin(t + x/3) * cos(y/3 + t)"
        data-testid="tixy-box"
      />
      <div className="ai-meta">
        <span className={tooLong ? 'ai-error' : undefined}>
          {draft.expr.length} / {MAX_TIXY_EXPR_CHARS}
        </span>
        <span>t time · i index · x column · y row</span>
      </div>

      <label className="ed-slider">
        <span className="ai-slider-label">Columns {draft.cols}</span>
        <input type="range" min={8} max={32} step={1} value={draft.cols} onChange={(e) => set({ cols: Number(e.target.value) })} />
      </label>
      <label className="ed-slider">
        <span className="ai-slider-label">Rows {draft.rows}</span>
        <input type="range" min={8} max={32} step={1} value={draft.rows} onChange={(e) => set({ rows: Number(e.target.value) })} />
      </label>

      <div className="ed-chips ed-chips--wrap" role="group" aria-label="Shape">
        {TIXY_SHAPES.map((s) => (
          <button key={s} className={`ed-fx${draft.shape === s ? ' is-on' : ''}`} aria-pressed={draft.shape === s} onClick={() => set({ shape: s })}>
            {SHAPE_NAMES[s]}
          </button>
        ))}
      </div>

      <Swatches label="Plus" value={draft.colors[0]} onPick={(c) => set({ colors: [c, draft.colors[1]] })} />
      <Swatches label="Minus" value={draft.colors[1]} onPick={(c) => set({ colors: [draft.colors[0], c] })} />

      <div className="ai-row">
        <input className="ai-input" value={draft.name} maxLength={60} onChange={(e) => set({ name: e.target.value })} placeholder="Name" aria-label="Name" />
        {draft.loadedId ? (
          <button className="ai-soft" onClick={fresh} title="Start a new tixy">
            <Icon name="plus" size={16} /> New
          </button>
        ) : null}
      </div>
      <div className="ai-actions">
        <button className="ai-go" onClick={add} disabled={readOnly || tooLong || empty || broken} data-testid="tixy-add">
          <Icon name="plus" size={16} /> Add to scene
        </button>
        {target ? (
          <button className="ai-soft" onClick={update} disabled={readOnly || tooLong || empty || broken} data-testid="tixy-update">
            <Icon name="edit" size={16} /> Update in scene
          </button>
        ) : null}
      </div>
    </div>
  );
}
