// Layers tab: Sky/Back/Middle/Front with item counts, the active layer for new items, 3D view, move the selection.
import { useMemo } from 'react';
import { LAYERS, type Layer } from '@shared';
import { useItems, useSceneStore } from '../../sync';
import { useEditor } from '../editorStore';
import { moveToLayer } from '../actions';
import { LAYER_NAMES, itemName } from '../stickers';

export function LayersTab() {
  const view3d = useEditor((s) => s.view3d);
  const active = useEditor((s) => s.activeLayer);
  const readOnly = useEditor((s) => s.readOnly);
  const id = useEditor((s) => s.selectedId);
  const sel = useSceneStore((s) => (id ? s.items[id] : undefined));
  const items = useItems();
  const counts = useMemo(() => {
    const c: Record<Layer, number> = { sky: 0, back: 0, middle: 0, front: 0 };
    for (const it of items) c[it.layer] = (c[it.layer] ?? 0) + 1;
    return c;
  }, [items]);
  const ed = useEditor.getState;

  return (
    <div className="ed-layers">
      <button className="ed-navy-btn" onClick={() => ed().setView3d(!view3d)} aria-pressed={view3d}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3l9 5-9 5-9-5z" />
          <path d="M3 13l9 5 9-5" />
        </svg>
        {view3d ? 'Back to flat view' : 'Show layers in 3D'}
      </button>
      <div className="ed-layer-grid" role="radiogroup" aria-label="Active layer for new items">
        {/* Front first, like a stack seen from the viewer. */}
        {[...LAYERS].reverse().map((l) => (
          <button
            key={l}
            role="radio"
            aria-checked={active === l}
            className={`ed-layer${active === l ? ' is-on' : ''}`}
            onClick={() => ed().setActiveLayer(l)}
          >
            <span className="ed-layer-name">{LAYER_NAMES[l]}</span>
            <span className="ed-layer-count">
              {counts[l]} {counts[l] === 1 ? 'thing' : 'things'}
            </span>
          </button>
        ))}
      </div>
      <div className="ed-note">New items go on the active layer.</div>
      {sel && !readOnly ? (
        <div className="ed-move">
          <div className="ed-move-title">
            Move {itemName(sel)} <span>(now {LAYER_NAMES[sel.layer]})</span>
          </div>
          <div className="ed-seg" role="group" aria-label="Move selected item to layer">
            {LAYERS.map((l) => (
              <button key={l} className={sel.layer === l ? 'is-on' : undefined} aria-pressed={sel.layer === l} onClick={() => moveToLayer(sel.id, l)}>
                {LAYER_NAMES[l]}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
