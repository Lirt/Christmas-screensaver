import { useEffect } from 'react';
import { Icon } from '../ui';
import { useWallData } from './context';
import { useWallStore } from './wallStore';

/** "Remove <nickname>'s scene for good?" confirm (opened by the trash buttons after the PIN check). */
export function RemoveSceneDialog() {
  const { feed } = useWallData();
  const removing = useWallStore((s) => s.removing);
  const busy = useWallStore((s) => s.removeBusy);
  const error = useWallStore((s) => s.removeError);
  const cancel = useWallStore((s) => s.cancelRemove);
  const confirm = useWallStore((s) => s.confirmRemove);

  useEffect(() => {
    if (!removing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation(); // the wall's own Esc (leave focus / stop tour) must not also fire
      cancel();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [removing, cancel]);

  if (!removing) return null;
  const nickname = feed.scenes[removing]?.scene.nickname ?? 'this elf';
  return (
    <div className="wall-pin-modal" role="alertdialog" aria-modal="true" aria-label="Remove scene" onClick={cancel}>
      <div className="wall-pin-modal__box" onClick={(e) => e.stopPropagation()}>
        <div className="toy-card toy-card--wall wall-confirm">
          <h2 className="wall-confirm__title">Remove {nickname}&rsquo;s scene for good?</h2>
          <p className="wall-confirm__text">This can&rsquo;t be undone.</p>
          {error ? <p className="wall-confirm__error">{error}</p> : null}
          <div className="wall-confirm__actions">
            <button type="button" className="wall-btn wall-btn--white" onClick={cancel} autoFocus>
              Keep it
            </button>
            <button type="button" className="wall-btn wall-btn--red" disabled={busy} onClick={() => void confirm()}>
              <Icon name="trash" size={14} strokeWidth={2.4} />
              {busy ? 'Removing…' : 'Remove'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
