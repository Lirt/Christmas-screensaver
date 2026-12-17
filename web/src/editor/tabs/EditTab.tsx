// Edit tab (docs/spec/product.md): selected item's name and layer, effect picker, layer, 3D tilt, flip. Size, turn, order, copy and
// delete live on the item in the scene (handles + floating toolbar). A tixy or code item gets two folder sub-tabs (the
// Gizmos look): "Tixy" / "Code" (shown first: its controls, bound to the item, every change applies at once) and "Edit"
// (the common controls below).
import { lazy, Suspense } from 'react';
import { LAYERS, type Effect, type Item } from '@shared';
import { useSceneStore } from '../../sync';
import { useEditor, type EditSub } from '../editorStore';
import { ItemProblem } from '../ai/parts';
import '../ai/ai.css';
import { flipH, flipV, moveToLayer, updateItem } from '../actions';
import { LAYER_NAMES, itemName } from '../stickers';
import { SketchAi } from '../ai/SketchAi';
import { SketchHint } from './SketchHint';
import { TiltControls } from './TiltControls';

// The tixy / code editors of the Edit tab come with the examples (~100 KB): separate chunks, prefetched by AiButton.
const TixyItemEditor = lazy(() => import('../ai/TixyEditor').then((m) => ({ default: m.TixyItemEditor })));
const CodeItemEditor = lazy(() => import('../ai/CodeEditor').then((m) => ({ default: m.CodeItemEditor })));

const FX: { id: Effect; name: string }[] = [
  { id: 'sway', name: 'Sway' },
  { id: 'glow', name: 'Glow' },
  { id: 'blink', name: 'Blink' },
  { id: 'spin', name: 'Spin' },
  { id: 'bob', name: 'Bob' },
  { id: 'pulse', name: 'Pulse' },
];

export function EditTab() {
  const id = useEditor((s) => s.selectedId);
  const readOnly = useEditor((s) => s.readOnly);
  const item = useSceneStore((s) => (id ? s.items[id] : undefined));

  if (!item) {
    return (
      <div className="ed-empty">
        <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M5 3l14 8-6 1.5L10 19z" />
        </svg>
        <div className="ed-empty-title">Nothing selected</div>
        <div className="ed-empty-text">Tap something in the scene to give it an effect, tilt or flip it, or move it to another layer.</div>
      </div>
    );
  }

  // A magic-pen sketch the AI has not turned into a picture yet: only its description (for the agent).
  if (item.kind === 'sketch') {
    return (
      <div className="ed-edit ed-edit--sketch" aria-disabled={readOnly || undefined}>
        <div className="ed-edit-title">
          Magic box <span>· waiting for the AI</span>
        </div>
        <SketchHint id={item.id} multiline />
        <SketchAi id={item.id} />
        <TiltControls item={item} />
      </div>
    );
  }

  if (item.kind === 'tixy' || item.kind === 'code') return <GizmoItemEdit item={item} />;
  return <ItemEdit item={item} />;
}

/** Edit tab for a tixy or code item: folder sub-tabs "Tixy" / "Code" (default) and "Edit". */
function GizmoItemEdit({ item }: { item: Extract<Item, { kind: 'tixy' | 'code' }> }) {
  const sub = useEditor((s) => s.editSub);
  const own = item.kind === 'tixy' ? 'Tixy' : 'Code';
  const subs: { id: EditSub; name: string }[] = [
    { id: 'item', name: own },
    { id: 'edit', name: 'Edit' },
  ];
  return (
    <div className="ai ed-edit-subs">
      <div className="ai-subs" role="tablist" aria-label={`Edit ${own.toLowerCase()}`}>
        {subs.map((s) => (
          <button
            key={s.id}
            role="tab"
            aria-selected={sub === s.id}
            className={sub === s.id ? 'is-on' : undefined}
            onClick={() => useEditor.getState().setEditSub(s.id)}
            data-testid={`edit-sub-${s.id}`}
          >
            {s.name}
          </button>
        ))}
      </div>
      <div className="ai-card" role="tabpanel">
        {sub === 'edit' ? (
          <ItemEdit item={item} />
        ) : (
          <Suspense fallback={null}>
            {item.kind === 'tixy' ? <TixyItemEditor key={item.id} item={item} /> : <CodeItemEditor key={item.id} item={item} />}
          </Suspense>
        )}
      </div>
    </div>
  );
}

/** The common controls: title, problem (tixy/code), effect, layer, 3D tilt, flips. */
function ItemEdit({ item }: { item: Exclude<Item, { kind: 'sketch' }> }) {
  const readOnly = useEditor((s) => s.readOnly);
  const hasFx = item.kind !== 'tixy';
  const fx = item.effects.length > 1 ? 'several' : (item.effects[0] ?? '');

  return (
    <div className="ed-edit" aria-disabled={readOnly || undefined}>
      <div className="ed-edit-title">
        {itemName(item)} <span>· {LAYER_NAMES[item.layer]} layer</span>
      </div>
      {item.kind === 'code' || item.kind === 'tixy' ? (
        <ItemProblem
          status={item.status}
          what={`"${item.data.name}"`}
          fix={{ label: item.kind === 'tixy' ? 'Fix it in Tixy' : 'Fix it in Code', onClick: () => useEditor.getState().setEditSub('item') }}
        />
      ) : null}
      {hasFx ? (
        <label className="ed-row ed-row--select">
          <span className="ed-row-label">Effect</span>
          <select
            className="ed-select"
            aria-label="Effect"
            value={fx}
            disabled={readOnly}
            onChange={(e) => {
              const v = e.target.value;
              if (v === 'several') return;
              updateItem(item.id, { effects: v ? [v as Effect] : [] });
            }}
            data-testid="edit-effect"
          >
            {fx === 'several' ? (
              <option value="several" disabled>
                Several effects
              </option>
            ) : null}
            <option value="">None</option>
            {FX.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <div className="ed-row">
        <span className="ed-row-label">Layer</span>
        <div className="ed-seg" role="group" aria-label="Layer">
          {LAYERS.map((l) => (
            <button key={l} className={item.layer === l ? 'is-on' : undefined} aria-pressed={item.layer === l} onClick={() => moveToLayer(item.id, l)} disabled={readOnly}>
              {LAYER_NAMES[l]}
            </button>
          ))}
        </div>
      </div>
      <TiltControls item={item} />
      <div className="ed-actions">
        <button className="ed-soft-btn" onClick={() => flipH(item.id)} disabled={readOnly} aria-label="Flip sideways" title="Flip sideways (H)">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 3v18M8 7L3 17h5zM16 7l5 10h-5z" />
          </svg>
          Flip ↔
        </button>
        <button className="ed-soft-btn" onClick={() => flipV(item.id)} disabled={readOnly} aria-label="Flip upside down" title="Flip upside down (V)">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 12h18M7 8L17 3v5zM7 16l10 5v-5z" />
          </svg>
          Flip ↕
        </button>
      </div>
      <div className="ed-edit-hint">Move, resize, turn, copy and delete right on the scene: drag the item or use its handles and toolbar.</div>
    </div>
  );
}

export function UndoIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 14L4 9l5-5" />
      <path d="M4 9h10a6 6 0 0 1 0 12h-3" />
    </svg>
  );
}
