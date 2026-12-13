import { memo } from 'react';
import type { WallScene } from '@shared';
import { Stage } from '../stage';
import { Icon } from '../ui';

export interface WallTileProps {
  ws: WallScene;
  updated: boolean;
  onFocus: (id: string) => void;
  onHide: (id: string) => void;
}

/** One scene in the grid: a real <Stage mode="grid">, nickname pill, Updated badge + glow, eye button. */
export const WallTile = memo(function WallTile({ ws, updated, onFocus, onHide }: WallTileProps) {
  const { scene, items } = ws;
  return (
    <div className={`wall-tile${updated ? ' is-updated' : ''}`} data-wall-tile data-scene-id={scene.id}>
      <div className="wall-tile__stage">
        <Stage baseId={scene.baseId} items={items} mode="grid" fit="cover" />
      </div>
      <button type="button" className="wall-tile__hit" aria-label={`Focus ${scene.nickname}`} onClick={() => onFocus(scene.id)} />
      <div className="wall-tile__name">{scene.nickname}</div>
      {updated ? <div className="wall-tile__badge">Updated</div> : null}
      <button type="button" className="wall-tile__eye" aria-label={`Hide ${scene.nickname}`} onClick={() => onHide(scene.id)}>
        <Icon name="eye" size={18} strokeWidth={2.2} />
      </button>
    </div>
  );
});
