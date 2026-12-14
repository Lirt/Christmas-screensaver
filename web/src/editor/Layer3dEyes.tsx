// 3D view: an eye button (with the layer name when it fits) at the top-right corner of each layer plane. It lives in
// the layer's 3D plane (Stage `layerExtra` slot), so it follows the tilt and orbit. Tap = show / hide the layer, the
// same store action as the Layers popover. Hidden layers are drawn faint by the Stage; the button stays solid.
import { LAYERS, type Layer } from '@shared';
import { LAYER_GAP_Z } from '../stage/Stage';
import { useEditor } from './editorStore';
import { EyeIcon } from './LayerControls';
import { LAYER_NAMES } from './stickers';

/** Stage `layerExtra` renderer. `k` = screen px per stage px, so the button is drawn at a fixed on-screen size. */
export function layerEyes(layer: Layer, k: number) {
  return <LayerEye layer={layer} k={k} />;
}

const GAP_NAMES = 104; // px between neighbouring buttons when each shows its name pill
const GAP_ROUND = 52; // ... when they are round eye buttons with a 1-letter tag
const PILL_W = 92;

function LayerEye({ layer, k }: { layer: Layer; k: number }) {
  const shown = useEditor((s) => s.visibleLayers.includes(layer));
  const last = useEditor((s) => s.visibleLayers.length === 1 && s.visibleLayers[0] === layer);
  const yaw = useEditor((s) => s.orbit.yaw);
  const name = LAYER_NAMES[layer];
  // The 4 corners fan out sideways with the yaw; on top of that each button is moved along its plane (leftwards,
  // away from the corner) so that neighbours end up GAP px apart on screen at any yaw. Name pills when the plane is
  // wide enough for four of them, else round buttons with a 1-letter tag.
  const rad = (yaw * Math.PI) / 180;
  const planeW = 1920 * k * Math.cos(rad);
  const label = 3 * GAP_NAMES + PILL_W <= planeW * 0.95;
  const gap = label ? GAP_NAMES : GAP_ROUND;
  const fan = LAYER_GAP_Z * k * Math.abs(Math.sin(rad)) * 0.85; // perspective makes the far ones a bit closer
  const along = Math.max(0, gap - fan) / Math.max(0.35, Math.cos(rad));
  const i = LAYERS.indexOf(layer);
  // yaw < 0: the front plane is leftmost on screen, so it moves furthest left; yaw > 0 the other way round.
  const steps = yaw < 0 ? i : LAYERS.length - 1 - i;
  const toggle = () => {
    const { visibleLayers, setVisibleLayers } = useEditor.getState();
    setVisibleLayers(visibleLayers.includes(layer) ? visibleLayers.filter((l) => l !== layer) : [...visibleLayers, layer]);
  };
  return (
    <div className="ed-layer-eye-wrap" style={{ transform: `scale(${1 / k})`, paddingRight: 8 + steps * along }}>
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
        {label ? null : <span className="ed-layer-eye-tag" aria-hidden="true">{name[0]}</span>}
      </button>
    </div>
  );
}

