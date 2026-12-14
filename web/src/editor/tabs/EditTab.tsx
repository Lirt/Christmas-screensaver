// Edit tab (docs/spec/product.md): selected item's name and layer, effect picker, layer, flip. Size, turn, order, copy and
// delete live on the item in the scene (handles + floating toolbar).
import { LAYERS, type Effect } from '@shared';
import { useSceneStore } from '../../sync';
import { useEditor } from '../editorStore';
import { useAi } from '../ai/aiStore';
import { ItemProblem } from '../ai/parts';
import { flipH, flipV, moveToLayer, updateItem } from '../actions';
import { LAYER_NAMES, itemName } from '../stickers';
import { SketchHint } from './SketchHint';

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
        <div className="ed-empty-text">Tap something in the scene to give it an effect, flip it or move it to another layer.</div>
      </div>
    );
  }

  // A magic-pen sketch the AI has not turned into a picture yet: only its description (for the agent).
  if (item.kind === 'sketch') {
    return (
      <div className="ed-edit ed-edit--sketch" aria-disabled={readOnly || undefined}>
        <div className="ed-edit-title">
          Magic box <span>· waiting for your AI agent</span>
        </div>
        <SketchHint id={item.id} multiline />
      </div>
    );
  }

  const hasFx = item.kind !== 'tixy';
  const fx = item.effects.length > 1 ? 'several' : (item.effects[0] ?? '');

  return (
    <div className="ed-edit" aria-disabled={readOnly || undefined}>
      <div className="ed-edit-title">
        {itemName(item)} <span>· {LAYER_NAMES[item.layer]} layer</span>
      </div>
      {item.kind === 'code' || item.kind === 'tixy' ? <ItemProblem status={item.status} what={`"${item.data.name}"`} /> : null}
      {item.kind === 'code' || item.kind === 'tixy' ? (
        <button
          className="ed-soft-btn ed-edit-code"
          onClick={() => {
            // The Code / Tixy section loads the selected item when it opens.
            useAi.getState().set({ sub: item.kind as 'code' | 'tixy' });
            useEditor.getState().setTab('gizmos');
          }}
          data-testid="edit-code"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16" />
          </svg>
          Edit {item.kind === 'code' ? 'code' : 'tixy'}
        </button>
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
