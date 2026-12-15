// Tixy: one expression (t, i, x, y) drives a grid of LEDs. Examples, grid size, shape, two colours, live preview.
import { useEffect, useRef, useState } from 'react';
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

/** One colour: a button showing the colour; the palette grid opens below the pair (see ColourPair). */
function ColourButton({ label, hint, value, open, onToggle }: { label: string; hint: string; value: string; open: boolean; onToggle: () => void }) {
  return (
    <button className={`ai-colour-btn${open ? ' is-open' : ''}`} onClick={onToggle} aria-expanded={open} aria-label={`${label} colour ${value}`} title={hint}>
      <span className="ai-colour-dot" style={{ background: value }} />
      <span className="ai-colour-name">{label}</span>
      <Icon name="chevron-down" size={14} />
    </button>
  );
}

// The formula's value per cell picks the colour (above 0: first colour, below 0: second) and the size (how far from 0).
// Many formulas never go below 0: then the second colour is simply not used. The hints say so (title, and in the palette).
const COLOUR_NAMES = ['Above 0', 'Below 0'] as const;
const COLOUR_HINTS = [
  'Cells where the formula is above 0. The bigger the number (up to 1), the bigger the cell.',
  'Cells where the formula is below 0. Many formulas never go below 0: then this colour is not used. Try sin(t + x) to see it.',
] as const;

/** Compact colour pickers for values above 0 and below 0: tap one to open the palette grid (plus a custom colour). */
function ColourPair({ colors, onChange }: { colors: [string, string]; onChange: (c: [string, string]) => void }) {
  const [which, setWhich] = useState<0 | 1 | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (which == null) return;
    const down = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setWhich(null);
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setWhich(null);
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('keydown', key);
    };
  }, [which]);
  // The panel is short on phones: scroll the opened palette into view.
  useEffect(() => {
    if (which != null) rootRef.current?.querySelector('.ai-palette')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [which]);
  const pick = (c: string) => {
    if (which == null) return;
    onChange(which === 0 ? [c, colors[1]] : [colors[0], c]);
  };
  const cur = which == null ? '' : colors[which].toLowerCase();
  const custom = which != null && !SWATCHES.some((c) => c.toLowerCase() === cur);
  return (
    <div className="ai-colours" ref={rootRef}>
      <div className="ai-colour-row">
        <ColourButton label={COLOUR_NAMES[0]} hint={COLOUR_HINTS[0]} value={colors[0]} open={which === 0} onToggle={() => setWhich(which === 0 ? null : 0)} />
        <ColourButton label={COLOUR_NAMES[1]} hint={COLOUR_HINTS[1]} value={colors[1]} open={which === 1} onToggle={() => setWhich(which === 1 ? null : 1)} />
      </div>
      {which != null ? (
        <div className="ai-palette" role="group" aria-label={`${COLOUR_NAMES[which]} colour`}>
          <div className="ai-palette-note">{COLOUR_HINTS[which]}</div>
          {SWATCHES.map((c) => (
            <button
              key={c}
              className={`ai-swatch${c.toLowerCase() === cur ? ' is-on' : ''}`}
              style={{ background: c }}
              onClick={() => pick(c)}
              aria-label={c}
              aria-pressed={c.toLowerCase() === cur}
            />
          ))}
          <label className={`ai-swatch ai-swatch--custom${custom ? ' is-on' : ''}`} style={custom ? { background: colors[which] } : undefined} title="Custom colour">
            <input type="color" value={colors[which]} onChange={(e) => pick(e.target.value.toUpperCase())} aria-label="Custom colour" />
          </label>
        </div>
      ) : null}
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
  // Tixy things have no name of their own: it follows the chosen example ("Custom tixy" once the formula is edited).
  const name = (draft.name.trim() || 'Tixy').slice(0, 60);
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

  return (
    <div className="ai-sec">
      <div className="ai-top">
        <div className="ai-top-left">
          <button className="ai-go" onClick={add} disabled={readOnly || tooLong || empty || broken} data-testid="tixy-add">
            <Icon name="plus" size={16} /> Add
          </button>
          {target ? (
            <button className="ai-soft" onClick={update} disabled={readOnly || tooLong || empty || broken} data-testid="tixy-update">
              <Icon name="edit" size={16} /> Update
            </button>
          ) : null}
          <SandboxPreview
            spec={{ kind: 'tixy', expr, name, ...previewBox, cols: draft.cols, rows: draft.rows, shape: draft.shape, colors: draft.colors }}
            onStatus={setStatus}
          />
        </div>
        <div className="ai-top-right">
          <select
            className="ai-select"
            aria-label="Effect"
            title="Effect"
            value={draft.example ?? ''}
            onChange={(ev) => {
              const e = TIXY_EXAMPLES.find((x) => x.id === ev.target.value);
              if (e) set({ name: e.name, expr: e.expr, cols: e.cols, rows: e.rows, shape: e.shape, colors: e.colors, example: e.id });
              else set({ example: null });
            }}
            data-testid="tixy-effect"
          >
            {draft.example == null ? <option value="">Custom formula</option> : null}
            {TIXY_EXAMPLES.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
          <select className="ai-select" aria-label="Shape" title="Shape" value={draft.shape} onChange={(e) => set({ shape: e.target.value as TixyShape })} data-testid="tixy-shape">
            {TIXY_SHAPES.map((s) => (
              <option key={s} value={s}>
                {SHAPE_NAMES[s]}
              </option>
            ))}
          </select>
          <ColourPair colors={draft.colors} onChange={(colors) => set({ colors })} />
        </div>
      </div>
      {target ? <ItemProblem status={target.status} what={`"${target.data.name}" in the scene`} action="Update" /> : null}

      <textarea
        className="ai-text ai-text--code"
        value={draft.expr}
        onChange={(e) => set({ expr: e.target.value, example: null, name: draft.example ? 'Custom tixy' : draft.name })}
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

      <div className="ai-pair">
      <label className="ed-slider">
        <span className="ai-slider-label">Columns {draft.cols}</span>
        <input type="range" min={8} max={32} step={1} value={draft.cols} onChange={(e) => set({ cols: Number(e.target.value) })} />
      </label>
      <label className="ed-slider">
        <span className="ai-slider-label">Rows {draft.rows}</span>
        <input type="range" min={8} max={32} step={1} value={draft.rows} onChange={(e) => set({ rows: Number(e.target.value) })} />
      </label>
      </div>
    </div>
  );
}
