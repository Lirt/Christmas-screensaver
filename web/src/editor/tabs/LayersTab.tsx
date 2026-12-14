// Layers tab: Sky/Back/Middle/Front with item counts, the active layer for new items, move the selection (the 3D toggle is a button in the top row).
import { useMemo } from 'react';
import { LAYERS, type Layer } from '@shared';
import { useItems, useSceneStore } from '../../sync';
import { useEditor } from '../editorStore';
import { moveToLayer } from '../actions';
import { LAYER_NAMES, itemName } from '../stickers';

export function LayersTab() {
  const active = useEditor((s) => (s.layerPicked ? s.activeLayer : null));
  const readOnly = useEditor((s) => s.readOnly);
  const id = useEditor((s) => s.selectedId);
  const sel = useSceneStore((s) => (id ? s.items[id] : undefined));
  const items = useItems();
  const counts = useMemo(() => {
    const c: Record<Layer, number> = { sky: 0, back: 0, middle: 0, front: 0 };
    for (const it of items) c[it.layer] = (c[it.layer] ?? 0) + 1;
    return c;
  }, [items]);
  const visible = useEditor((s) => s.visibleLayers);
  const solo = visible.length === 1;
  const ed = useEditor.getState;
  const pick = (l: Layer) => {
    ed().setActiveLayer(l);
    if (solo) ed().setVisibleLayers([l]); // solo follows the layer you tap
  };
  const toggleSolo = () => {
    if (solo) ed().setVisibleLayers([...LAYERS]);
    else ed().setVisibleLayers([ed().activeLayer]);
  };

  return (
    <div className="ed-layers">
      <div className="ed-layers-head">
        <span className="ed-layers-head-text">{solo ? `Showing only ${LAYER_NAMES[visible[0]]}` : 'Layers'}</span>
        <button
          className={`ed-solo-toggle${solo ? ' is-on' : ''}`}
          aria-pressed={solo}
          aria-label="Show only the chosen layer"
          title="Show only the chosen layer"
          onClick={toggleSolo}
        >
          <SoloIcon />
        </button>
      </div>
      <div className="ed-layer-grid" role="radiogroup" aria-label="Active layer for new items">
        {LAYERS.map((l) => (
          <button
            key={l}
            role="radio"
            aria-checked={active === l}
            className={`ed-layer${active === l ? ' is-on' : ''}`}
            onClick={() => pick(l)}
          >
            <span className="ed-layer-name">{LAYER_NAMES[l]}</span>
            <span className="ed-layer-count">
              {counts[l]} {counts[l] === 1 ? 'thing' : 'things'}
            </span>
          </button>
        ))}
      </div>
      <div className="ed-note">
        {active ? (
          <>
            New things go on the {LAYER_NAMES[active]} layer, also from your AI.{' '}
            <button className="ed-link" onClick={() => {
                ed().clearLayerPick();
                if (solo) ed().setVisibleLayers([...LAYERS]);
              }}>
              Auto
            </button>
          </>
        ) : (
          'Auto: each new thing picks its own layer (brushes go in front). Tap a layer to put new things there.'
        )}
      </div>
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

/** Stack of layers with one highlighted: "only this one". */
export function SoloIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
      <path d="M3 8l9 5 9-5" opacity="0.55" />
      <path d="M3 16l9 5 9-5" opacity="0.55" />
      <path d="M12 3l9 5-9 5-9-5z" fill="currentColor" fillOpacity="0.28" />
    </svg>
  );
}
