// Layer view controls: the 3D toggle (top row, all layouts), the laptop "Layers: All" filter next to it, and the
// 3D legend with an eye per layer (see-through, so you can look through it).
import { useState, type CSSProperties } from 'react';
import { LAYERS, type Layer } from '@shared';
import { selectVisibleLayers, useEditor } from './editorStore';
import { LAYER_NAMES } from './stickers';

/** Round button: pull the four layers apart in 3D. */
export function Layers3dButton() {
  const view3d = useEditor((s) => s.view3d);
  return (
    <button
      className={`ed-round-btn${view3d ? ' is-on' : ''}`}
      onClick={() => useEditor.getState().setView3d(!view3d)}
      aria-pressed={view3d}
      aria-label="Layers in 3D"
      title="Layers in 3D"
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
        <path d="M12 3l9 5-9 5-9-5z" />
        <path d="M3 13l9 5 9-5" />
      </svg>
    </button>
  );
}

/** Laptop only: show all layers or just the ones you pick. */
export function LayersCombo() {
  const layout = useEditor((s) => s.layout);
  const visible = useEditor((s) => s.visibleLayers);
  const [open, setOpen] = useState(false);
  if (layout !== 'laptop') return null;
  const all = visible.length === LAYERS.length;
  const label = all ? 'All' : visible.length === 1 ? LAYER_NAMES[visible[0]] : `${visible.length} of ${LAYERS.length}`;
  const set = useEditor.getState().setVisibleLayers;
  const toggle = (l: Layer) => set(visible.includes(l) ? visible.filter((x) => x !== l) : [...visible, l]);
  return (
    <div className="ed-combo">
      <button
        className="ed-combo-btn"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Choose which layers to show"
      >
        Layers: {label}
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      {open ? (
        <>
          <div className="ed-menu-backdrop" onPointerDown={() => setOpen(false)} />
          <div className="ed-menu ed-combo-menu" role="menu" aria-label="Layers to show">
            <ComboRow checked={all} onClick={() => set([...LAYERS])}>
              All layers
            </ComboRow>
            {LAYERS.map((l) => (
              <ComboRow key={l} checked={visible.includes(l)} onClick={() => toggle(l)}>
                {LAYER_NAMES[l]}
              </ComboRow>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}

function ComboRow({ checked, onClick, children }: { checked: boolean; onClick: () => void; children: string }) {
  return (
    <button role="menuitemcheckbox" aria-checked={checked} className="ed-menu-item ed-combo-row" onClick={onClick}>
      <span className={`ed-combo-check${checked ? ' is-on' : ''}`} aria-hidden="true">
        {checked ? (
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12l5 5L20 7" />
          </svg>
        ) : null}
      </span>
      {children}
    </button>
  );
}

/** 3D view: a chip per layer with an eye; closed eye = the layer is see-through. */
export function Layers3dLegend({ style }: { style?: CSSProperties }) {
  const view3d = useEditor((s) => s.view3d);
  const dimmed = useEditor((s) => s.dimmedLayers);
  const filtered = useEditor(selectVisibleLayers);
  if (!view3d) return null;
  return (
    <div className="ed-legend3d" style={style} role="group" aria-label="Layers: tap to make one see-through">
      {(filtered ?? LAYERS).map((l) => {
        const faded = dimmed.includes(l);
        return (
          <button
            key={l}
            className={`ed-legend-chip${faded ? ' is-faded' : ''}`}
            aria-pressed={!faded}
            aria-label={`${LAYER_NAMES[l]} layer`}
            title={faded ? `Show ${LAYER_NAMES[l]} fully` : `Make ${LAYER_NAMES[l]} see-through`}
            onClick={() => useEditor.getState().toggleDimmed(l)}
          >
            <EyeIcon off={faded} />
            {LAYER_NAMES[l]}
          </button>
        );
      })}
    </div>
  );
}

function EyeIcon({ off }: { off: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z" />
      {off ? <path d="M4 20L20 4" /> : <circle cx="12" cy="12" r="3" />}
    </svg>
  );
}
