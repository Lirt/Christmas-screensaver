// Tixy controls, shared by Gizmos > Tixy (a draft with an Add button, ./TixySection.tsx) and the Edit tab's Tixy
// sub-tab (TixyItemEditor below: bound to the selected item, every change goes to it at once, no buttons).
// One expression (t, i, x, y) drives a grid of LEDs: examples, grid size, shape, two colours, live preview.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { MAX_TIXY_EXPR_CHARS, TIXY_SHAPES, type AiTixy, type ItemPatch, type TixyItem, type TixyShape } from '@shared';
import { Icon } from '../../ui';
import { useSceneStore } from '../../sync';
import { useEditor } from '../editorStore';
import { updateItem } from '../actions';
import { SWATCHES, TIXY_EXAMPLES, tixyBox, type TixyExample } from './examples';
import { SandboxPreview } from './Preview';
import { ItemProblem } from './parts';
import { AiPrompt, ModeTabs, type TextMode } from './AiPrompt';
import { problemOf, setGen, startGen, useGen } from './genStore';
import { liveUndo, useLiveText } from './live';

const SHAPE_NAMES: Record<TixyShape, string> = { dot: 'Dot', square: 'Square', star: 'Star', flake: 'Flake', bulb: 'Bulb' };

/** One colour: a button showing the colour; the palette grid opens below the pair (see ColourPair). */
function ColourButton({ label, hint, value, open, disabled, onToggle }: { label: string; hint: string; value: string; open: boolean; disabled?: boolean; onToggle: () => void }) {
  return (
    <button
      className={`ai-colour-btn${open ? ' is-open' : ''}`}
      onClick={onToggle}
      disabled={disabled}
      aria-expanded={open}
      aria-label={`${label} colour ${value}`}
      title={hint}
    >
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
function ColourPair({ colors, disabled, onChange }: { colors: [string, string]; disabled?: boolean; onChange: (c: [string, string]) => void }) {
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
        <ColourButton label={COLOUR_NAMES[0]} hint={COLOUR_HINTS[0]} value={colors[0]} open={which === 0} disabled={disabled} onToggle={() => setWhich(which === 0 ? null : 0)} />
        <ColourButton label={COLOUR_NAMES[1]} hint={COLOUR_HINTS[1]} value={colors[1]} open={which === 1} disabled={disabled} onToggle={() => setWhich(which === 1 ? null : 1)} />
      </div>
      {which != null && !disabled ? (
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

/** The look of a tixy besides its formula. */
interface TixyLook {
  cols: number;
  rows: number;
  shape: TixyShape;
  colors: [string, string];
}

export interface TixyControlsProps {
  /** The formula in the text box. */
  expr: string;
  /** The formula the preview runs (the text box after a pause in typing). */
  previewExpr: string;
  name: string;
  look: TixyLook;
  /** Id of the example the formula comes from, or null ("Custom formula"). */
  example: string | null;
  disabled?: boolean;
  /** Left of the preview, above it (Gizmos: the Add button). */
  action?: ReactNode;
  /** Under the top block (the item's runtime problem). */
  notice?: ReactNode;
  onStatus?: (s: string) => void;
  onExpr: (expr: string) => void;
  onExample: (e: TixyExample) => void;
  /** Shape and colours: discrete picks. */
  onLook: (p: Partial<TixyLook>) => void;
  /** Columns / rows sliders (continuous while dragging). */
  onGrid: (p: Partial<Pick<TixyLook, 'cols' | 'rows'>>) => void;
  /** "Text" (the wish box) or "Formula" (the text box). */
  mode: TextMode;
  onMode: (m: TextMode) => void;
  /** The wish box. */
  wish: ReactNode;
  /** Focus / blur of the formula box. */
  textProps?: { onFocus: () => void; onBlur: () => void };
}

export function TixyControls(p: TixyControlsProps) {
  const { look, expr } = p;
  const tooLong = expr.length > MAX_TIXY_EXPR_CHARS;
  // The preview uses the box of the grid being edited so cells stay square.
  const previewBox = tixyBox(look.cols, look.rows);
  return (
    <div className="ai-sec">
      <ModeTabs mode={p.mode} codeLabel="Formula" onMode={p.onMode} />
      {p.mode === 'text' ? p.wish : null}
      <div className="ai-top">
        <div className="ai-top-left">
          {p.action}
          <SandboxPreview
            spec={{ kind: 'tixy', expr: p.previewExpr, name: p.name, ...previewBox, cols: look.cols, rows: look.rows, shape: look.shape, colors: look.colors }}
            onStatus={p.onStatus}
          />
        </div>
        <div className="ai-top-right">
          <select
            className="ai-select"
            aria-label="Effect"
            title="Effect"
            value={p.example ?? ''}
            disabled={p.disabled}
            onChange={(ev) => {
              const e = TIXY_EXAMPLES.find((x) => x.id === ev.target.value);
              if (e) p.onExample(e);
            }}
            data-testid="tixy-effect"
          >
            {p.example == null ? <option value="">Custom formula</option> : null}
            {TIXY_EXAMPLES.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
          <select
            className="ai-select"
            aria-label="Shape"
            title="Shape"
            value={look.shape}
            disabled={p.disabled}
            onChange={(e) => p.onLook({ shape: e.target.value as TixyShape })}
            data-testid="tixy-shape"
          >
            {TIXY_SHAPES.map((s) => (
              <option key={s} value={s}>
                {SHAPE_NAMES[s]}
              </option>
            ))}
          </select>
          <ColourPair colors={look.colors} disabled={p.disabled} onChange={(colors) => p.onLook({ colors })} />
        </div>
      </div>
      {p.notice}

      {p.mode === 'code' ? (
        <>
          <textarea
            className="ai-text ai-text--code"
            value={expr}
            onChange={(e) => p.onExpr(e.target.value)}
            {...p.textProps}
            readOnly={p.disabled}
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
              {expr.length} / {MAX_TIXY_EXPR_CHARS}
            </span>
            <span>t time · i index · x column · y row</span>
          </div>
        </>
      ) : null}

      <div className="ai-pair">
        <label className="ed-slider">
          <span className="ai-slider-label">Columns {look.cols}</span>
          <input type="range" min={8} max={32} step={1} value={look.cols} disabled={p.disabled} onChange={(e) => p.onGrid({ cols: Number(e.target.value) })} />
        </label>
        <label className="ed-slider">
          <span className="ai-slider-label">Rows {look.rows}</span>
          <input type="range" min={8} max={32} step={1} value={look.rows} disabled={p.disabled} onChange={(e) => p.onGrid({ rows: Number(e.target.value) })} />
        </label>
      </div>
    </div>
  );
}

const lookOf = (t: TixyLook): TixyLook => ({ cols: t.cols, rows: t.rows, shape: t.shape, colors: t.colors });

/** The example a formula comes from (the Effect select shows it), or null. */
const exampleOf = (expr: string) => TIXY_EXAMPLES.find((e) => e.expr === expr) ?? null;

/**
 * Edit tab > Tixy: the controls bound to a tixy item. Picks (effect, shape, colours, grid) go to the item at once;
 * the formula after a pause in typing, and only once the preview ran it without an error. Render with key={item.id}.
 */
export function TixyItemEditor({ item }: { item: TixyItem }) {
  const readOnly = useEditor((s) => s.readOnly);
  const d = item.data;

  /** Writes new data to the item (the latest from the store, so nothing in between is lost). */
  const write = (data: Partial<TixyItem['data']>, run: boolean) => {
    const cur = useSceneStore.getState().items[item.id];
    if (cur?.kind !== 'tixy') return;
    const next = { ...cur.data, ...data };
    const fields: ItemPatch = { data: next };
    // A new grid keeps the width and follows the grid's proportions.
    if (next.cols !== cur.data.cols || next.rows !== cur.data.rows) fields.h = Math.max(16, Math.round((cur.w * next.rows) / next.cols));
    updateItem(item.id, fields, run ? liveUndo(item.id) : undefined);
  };

  const slot = `item:${item.id}`;
  const result = useGen(slot).result;
  const [mode, setMode] = useState<TextMode>('text');
  /** An AI answer on its way through the preview: its look goes to the item together with its formula. */
  const fromAi = useRef<AiTixy | null>(null);

  const live = useLiveText(d.expr, (expr) => {
    if (!expr.trim() || expr.length > MAX_TIXY_EXPR_CHARS) return;
    const cur = useSceneStore.getState().items[item.id];
    if (cur?.kind !== 'tixy') return;
    const ai = fromAi.current?.expr === expr ? fromAi.current : null;
    fromAi.current = null;
    // Tixy things are named after their example; an edited formula is a "Custom tixy" (an agent's own name stays).
    const ex = exampleOf(cur.data.expr);
    const name = ex && ex.name === cur.data.name ? 'Custom tixy' : cur.data.name;
    write({ expr, name, ...(ai ? lookOf(ai) : {}) }, true);
  });
  // The AI answered (maybe while this tab was closed): like typing it, so broken formulas never reach the scene.
  useEffect(() => {
    if (result?.kind !== 'tixy' || readOnly) return; // voting: the answer waits
    setGen(slot, { result: null });
    if (result.expr === d.expr) return write(lookOf(result), true);
    fromAi.current = result;
    live.setDraft(result.expr);
    live.runNow();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result, readOnly]);
  const tooLong = live.draft.length > MAX_TIXY_EXPR_CHARS;
  const empty = !live.draft.trim();

  return (
    <TixyControls
      expr={live.draft}
      previewExpr={live.running}
      name={d.name}
      look={{ cols: d.cols, rows: d.rows, shape: d.shape, colors: d.colors }}
      example={exampleOf(live.draft)?.id ?? null}
      disabled={readOnly}
      mode={mode}
      onMode={setMode}
      wish={
        <AiPrompt
          slot={slot}
          placeholder="Change it: make it blue, slower, more snow..."
          onGo={(prompt) =>
            void startGen(slot, {
              kind: 'tixy',
              prompt,
              current: { expr: tooLong || empty ? d.expr : live.draft, ...lookOf(d), problem: problemOf(live.broken ? live.status : item.status) },
            })
          }
        />
      }
      onStatus={live.onStatus}
      onExpr={live.setDraft}
      onExample={(e) => write({ name: e.name, expr: e.expr, cols: e.cols, rows: e.rows, shape: e.shape, colors: e.colors }, false)}
      onLook={(l) => write(l, !!l.colors)}
      onGrid={(g) => write(g, true)}
      textProps={live.textProps}
      notice={
        <>
          {tooLong || empty ? (
            <div className="ai-error">{empty ? 'Type a formula. The scene keeps the last one that worked.' : 'Too long. The scene keeps the last one that worked.'}</div>
          ) : live.broken ? (
            <div className="ai-error" data-testid="live-broken">
              Not working yet, so the scene keeps the last formula that worked.
            </div>
          ) : (
            <ItemProblem status={item.status} what={`"${d.name}" in the scene`} hint="Change the formula or ask the AI to fix it." />
          )}
        </>
      }
    />
  );
}
