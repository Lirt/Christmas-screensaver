// 3D view: an eye button (with the layer name when it fits) at the top-right corner of each layer plane. It lives in
// the layer's 3D plane (Stage `layerExtra` slot), so it follows the tilt and orbit. Tap = show / hide the layer, the
// same store action as the Layers popover. Hidden layers are drawn faint by the Stage; the button stays solid.
import { type Layer } from '@shared';
import { useEditor } from './editorStore';
import { EyeIcon } from './LayerControls';
import { LAYER_NAMES } from './stickers';

/** Stage `layerExtra` renderer. `k` = screen px per stage px, so the button is drawn at a fixed on-screen size. */
export function layerEyes(layer: Layer, k: number) {
  return <LayerEye layer={layer} k={k} />;
}

/** On-screen distance (px) between neighbouring layers' corners from which the name pills sit side by side without covering each other. */
const NAME_FITS = 100;
const LAYER_GAP_Z = 330; // as in Stage.tsx

function LayerEye({ layer, k }: { layer: Layer; k: number }) {
  const shown = useEditor((s) => s.visibleLayers.includes(layer));
  const last = useEditor((s) => s.visibleLayers.length === 1 && s.visibleLayers[0] === layer);
  const name = LAYER_NAMES[layer];
  // The corners of the 4 planes sit close together (a fan on a phone): round eye buttons there, name pills when there is room.
  const yaw = useEditor((s) => s.orbit.yaw);
  const label = LAYER_GAP_Z * k * Math.abs(Math.sin((yaw * Math.PI) / 180)) >= NAME_FITS;
  const toggle = () => {
    const { visibleLayers, setVisibleLayers } = useEditor.getState();
    setVisibleLayers(visibleLayers.includes(layer) ? visibleLayers.filter((l) => l !== layer) : [...visibleLayers, layer]);
  };
  return (
    <div className="ed-layer-eye-wrap" style={{ transform: `scale(${1 / k})` }}>
      <button
        className={`ed-layer-eye${shown ? '' : ' is-off'}${last ? ' is-last' : ''}${label ? '' : ' is-round'}`}
        data-no-orbit
        aria-pressed={shown}
        aria-disabled={last || undefined}
        aria-label={`${name} layer: ${shown ? 'shown' : 'hidden'}`}
        title={last ? 'Keep at least one layer' : shown ? `Hide ${name}` : `Show ${name}`}
        // Not an orbit drag, not a scene gesture (React stops it before SceneView; useOrbit3d skips [data-no-orbit]).
        onPointerDown={(e) => e.stopPropagation()}
        onClick={last ? undefined : toggle}
      >
        {label ? <span className="ed-layer-eye-name">{name}</span> : null}
        <span className="ed-layer-eye-icon">
          <EyeIcon off={!shown} size={20} />
        </span>
      </button>
    </div>
  );
}

