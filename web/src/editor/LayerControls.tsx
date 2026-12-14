// Layer view controls: the Layers popover (top row, all layouts: show/hide, Only, 3D switch), the laptop 3D button next to it, and the 3D legend with an eye per layer (see-through, so you can look through it).
import { useEffect, useRef, useState, type CSSProperties } from 'react';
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

const StackIcon = ({ size = 18 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
    <path d="M12 3l9 5-9 5-9-5z" />
    <path d="M3 13l9 5 9-5" />
    <path d="M3 17.5l9 5 9-5" opacity="0.5" />
  </svg>
);

/**
 * The one layers control, same on phones and laptops: a popover with an eye + "Only" per layer, "All layers" and the
 * 3D switch. Phones get a round icon button (badge "2/4" while layers are hidden), laptops the "Layers: All" pill
 * next to the 3D button.
 */
export function LayersMenu() {
  const layout = useEditor((s) => s.layout);
  const visible = useEditor((s) => s.visibleLayers);
  const view3d = useEditor((s) => s.view3d);
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const laptop = layout === 'laptop';

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setOpen(false);
      btnRef.current?.focus();
    };
    // Tap anywhere else (scene, sheet, panels) closes the popover and does nothing else: the pointerdown and the
    // click that follows are swallowed (a backdrop inside the top row would sit under the sheet and panels).
    const swallowClick = (e: Event) => {
      e.stopPropagation();
      e.preventDefault();
    };
    const onDown = (e: PointerEvent) => {
      if (wrapRef.current?.contains(e.target as Node)) return;
      e.stopPropagation();
      e.preventDefault();
      setOpen(false);
      document.addEventListener('click', swallowClick, { capture: true, once: true });
      setTimeout(() => document.removeEventListener('click', swallowClick, true), 500);
    };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onDown, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onDown, true);
    };
  }, [open]);

  const all = visible.length === LAYERS.length;
  const label = all ? 'All' : visible.length === 1 ? LAYER_NAMES[visible[0]] : `${visible.length} of ${LAYERS.length}`;
  const set = useEditor.getState().setVisibleLayers;
  const toggle = (l: Layer) => set(visible.includes(l) ? visible.filter((x) => x !== l) : [...visible, l]);
  const summary = all ? 'all layers shown' : `${visible.length} of ${LAYERS.length} layers shown`;

  return (
    <>
      {laptop ? <Layers3dButton /> : null}
      <div className="ed-combo" ref={wrapRef}>
        <button
          ref={btnRef}
          className={`ed-combo-btn${laptop ? '' : ` ed-combo-btn--round${view3d ? ' is-on' : ''}`}`}
          onClick={() => setOpen((o) => !o)}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={`Layers: ${summary}${view3d ? ', 3D view on' : ''}`}
          title="Layers: show, hide, 3D view"
        >
          {laptop ? (
            <>
              Layers: {label}
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M6 9l6 6 6-6" />
              </svg>
            </>
          ) : (
            <>
              <StackIcon />
              {all ? null : <span className="ed-combo-badge" aria-hidden="true">{visible.length}/{LAYERS.length}</span>}
            </>
          )}
        </button>
        {open ? (
          <>
            <div className="ed-menu ed-combo-menu" role="dialog" aria-label="Layers">
              <ComboRow
                checked={all}
                label="All layers"
                onClick={() => set([...LAYERS])}
              />
              {LAYERS.map((l) => (
                <ComboRow
                  key={l}
                  checked={visible.includes(l)}
                  label={LAYER_NAMES[l]}
                  last={visible.length === 1 && visible[0] === l}
                  onClick={() => toggle(l)}
                  onOnly={() => set([l])}
                />
              ))}
              <div className="ed-combo-sep" aria-hidden="true" />
              <button
                role="switch"
                aria-checked={view3d}
                className="ed-menu-item ed-combo-row"
                onClick={() => {
                  setOpen(false); // show the scene, not the popover
                  useEditor.getState().setView3d(!view3d);
                }}
              >
                <StackIcon size={20} />
                3D view
                <span className={`ed-combo-switch${view3d ? ' is-on' : ''}`} aria-hidden="true" />
              </button>
            </div>
          </>
        ) : null}
      </div>
    </>
  );
}

/** "All layers" (no Only button) or one layer: an eye toggle row plus a separate "Only" button (buttons can't nest). */
function ComboRow({
  checked,
  label,
  onClick,
  onOnly,
  last,
}: {
  checked: boolean;
  label: string;
  onClick: () => void;
  onOnly?: () => void;
  last?: boolean;
}) {
  const row = onOnly ? (
    <button
      className={`ed-menu-item ed-combo-row ed-combo-eye${checked ? '' : ' is-faded'}`}
      aria-pressed={checked}
      aria-label={`${label} layer: ${checked ? 'shown' : 'hidden'}`}
      aria-disabled={last || undefined}
      onClick={last ? undefined : onClick}
    >
      <EyeIcon off={!checked} />
      <span className="ed-combo-name">{label}</span>
    </button>
  ) : (
    <button className="ed-menu-item ed-combo-row" aria-pressed={checked} onClick={onClick}>
      <span className={`ed-combo-check${checked ? ' is-on' : ''}`} aria-hidden="true">
        {checked ? (
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12l5 5L20 7" />
          </svg>
        ) : null}
      </span>
      {label}
    </button>
  );
  if (!onOnly) return row;
  return (
    <div className="ed-combo-line">
      {row}
      <button className={`ed-combo-only${last ? ' is-on' : ''}`} onClick={onOnly} aria-label={`Show only the ${label} layer`} aria-pressed={last}>
        <SoloIcon size={15} />
        Only
      </button>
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
