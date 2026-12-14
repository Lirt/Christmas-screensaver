// Edit tab (TECH-PLAN §10): selected item's name and layer, effect chips, Size and Turn sliders, flip, order.
import { useEffect, useRef } from 'react';
import { LAYERS, MAX_ITEM_SIZE, type Effect, type Item, type ItemPatch } from '@shared';
import { setDragPreview, useSceneStore } from '../../sync';
import { useEditor } from '../editorStore';
import { useAi } from '../ai/aiStore';
import { ItemProblem } from '../ai/parts';
import {
  MIN_ITEM_SIZE,
  bringForward,
  duplicateItem,
  flipH,
  flipV,
  moveToLayer,
  normRot,
  removeItem,
  sendBackward,
  sizeFor,
  toggleEffect,
  updateItem,
} from '../actions';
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

// Size slider: 0..100 on a log scale of the longer side.
const LOG_MIN = Math.log(MIN_ITEM_SIZE * 2);
const LOG_MAX = Math.log(2400);
const sizeToSlider = (side: number) =>
  Math.round(((Math.log(Math.max(MIN_ITEM_SIZE, side)) - LOG_MIN) / (LOG_MAX - LOG_MIN)) * 1000) / 10;
const sliderToSide = (v: number) => Math.exp(LOG_MIN + (v / 100) * (LOG_MAX - LOG_MIN));

/** Slider edits preview live (setDragPreview) and commit one undoable patch when the slider is let go. */
function useLiveEdit(item: Item | undefined) {
  const start = useRef<{ item: Item; keys: (keyof ItemPatch)[] } | null>(null);
  const commit = () => {
    const s = start.current;
    if (!s) return;
    start.current = null;
    const now = useSceneStore.getState().items[s.item.id];
    if (now) {
      const fields: Record<string, unknown> = {};
      const prev: Record<string, unknown> = {};
      for (const k of s.keys) {
        fields[k] = (now as unknown as Record<string, unknown>)[k];
        prev[k] = (s.item as unknown as Record<string, unknown>)[k];
      }
      if (s.keys.some((k) => fields[k] !== prev[k])) updateItem(s.item.id, fields, { prev });
    }
    setDragPreview(s.item.id, null);
  };
  const preview = (fields: ItemPatch) => {
    if (!item) return;
    if (!start.current || start.current.item.id !== item.id) {
      commit();
      start.current = { item, keys: Object.keys(fields) as (keyof ItemPatch)[] };
    }
    setDragPreview(item.id, fields);
  };
  // Commit if the tab closes or the selection changes mid-drag.
  useEffect(() => () => commit(), [item?.id]);
  return { preview, commit };
}

export function EditTab() {
  const id = useEditor((s) => s.selectedId);
  const readOnly = useEditor((s) => s.readOnly);
  const item = useSceneStore((s) => (id ? s.items[id] : undefined));
  const live = useLiveEdit(item);

  if (!item) {
    return (
      <div className="ed-empty">
        <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M5 3l14 8-6 1.5L10 19z" />
        </svg>
        <div className="ed-empty-title">Nothing selected</div>
        <div className="ed-empty-text">Tap something in the scene to give it effects, resize or turn it.</div>
      </div>
    );
  }

  // A magic-pen sketch the AI has not turned into a picture yet: only its description (for the agent) and Delete.
  if (item.kind === 'sketch') {
    return (
      <div className="ed-edit ed-edit--sketch" aria-disabled={readOnly || undefined}>
        <div className="ed-edit-title">
          Magic box <span>· waiting for your AI agent</span>
        </div>
        <SketchHint id={item.id} multiline />
        <div className="ed-actions">
          <button className="ed-soft-btn ed-soft-btn--danger" onClick={() => removeItem(item.id)} disabled={readOnly}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
              <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
            </svg>
            Delete
          </button>
        </div>
      </div>
    );
  }

  const side = Math.max(item.w, item.h);
  const turn = Math.round(((item.rot % 360) + 360) % 360);
  const commitEvents = {
    onPointerUp: live.commit,
    onKeyUp: live.commit,
    onBlur: live.commit,
    onTouchEnd: live.commit,
  };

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
      <div className="ed-chips ed-chips--wrap" role="group" aria-label="Effects">
        {FX.map((f) => {
          const on = item.effects.includes(f.id);
          return (
            <button key={f.id} className={`ed-fx${on ? ' is-on' : ''}`} aria-pressed={on} onClick={() => toggleEffect(item.id, f.id)} disabled={readOnly}>
              {f.name}
            </button>
          );
        })}
      </div>
      <label className="ed-slider">
        Size
        <input
          type="range"
          min={0}
          max={100}
          step={0.5}
          value={sizeToSlider(side)}
          disabled={readOnly}
          onChange={(e) => {
            const s = Math.min(MAX_ITEM_SIZE, sliderToSide(Number(e.target.value)));
            live.preview(sizeFor(item, (item.w * s) / side));
          }}
          {...commitEvents}
        />
      </label>
      <label className="ed-slider">
        Turn
        <input
          type="range"
          min={0}
          max={360}
          step={1}
          value={turn}
          disabled={readOnly}
          onChange={(e) => {
            let v = Number(e.target.value);
            for (const snap of [0, 90, 180, 270, 360]) if (Math.abs(v - snap) <= 3) v = snap;
            live.preview({ rot: normRot(v) });
          }}
          {...commitEvents}
        />
      </label>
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
        <button className="ed-soft-btn" onClick={() => bringForward(item.id)} disabled={readOnly} aria-label="Bring forward">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 19V5M6 11l6-6 6 6" />
          </svg>
          Forward
        </button>
        <button className="ed-soft-btn" onClick={() => sendBackward(item.id)} disabled={readOnly} aria-label="Send back">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 5v14M6 13l6 6 6-6" />
          </svg>
          Back
        </button>
        <button className="ed-soft-btn" onClick={() => void duplicateItem(item.id)} disabled={readOnly}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="8" y="8" width="12" height="12" rx="3" />
            <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
          </svg>
          Copy
        </button>
        <button className="ed-soft-btn ed-soft-btn--danger" onClick={() => removeItem(item.id)} disabled={readOnly}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
            <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
          </svg>
          Delete
        </button>
      </div>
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
