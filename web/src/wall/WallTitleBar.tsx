import { Icon } from '../ui';
import { useWallData } from './context';
import { useAdminVote } from '../vote/wall';
import { useRequireAdmin } from './adminAccess';
import { voteButtonLabel } from './wallActions';
import { useWallStore } from './wallStore';

/**
 * Title bar: "Christmas Wall" + Back to all tiles (focus view) + Auto-tour, Open voting, Christmas surprise.
 * Hook points: `onOpenVoting` (see wallActions.ts) and the `surprise` flag (wallStore.ts).
 */
export function WallTitleBar({ onOpenVoting }: { onOpenVoting: () => void }) {
  const { shown } = useWallData();
  const voteState = useAdminVote().state;
  const startTour = useWallStore((s) => s.startTour);
  const focusId = useWallStore((s) => s.focusId);
  const focus = useWallStore((s) => s.focus);
  const surprise = useWallStore((s) => s.surprise);
  const toggleSurprise = useWallStore((s) => s.toggleSurprise);
  const askRemove = useWallStore((s) => s.askRemove);
  const run = useRequireAdmin(); // the surprise needs the PIN (voting is gated in useOpenVoting / useAdminVote)

  return (
    <header className="wall-title">
      <h1 className="wall-title__text">Christmas Wall</h1>
      {/* Always there; only enabled while a scene is focused (Esc does the same). */}
      <button type="button" className="wall-btn wall-btn--white" disabled={!focusId} onClick={() => focus(null)}>
        <Icon name="back" size={14} strokeWidth={2.6} />
        Back to all tiles
      </button>
      {focusId ? (
        <button type="button" className="wall-btn wall-btn--red" onClick={() => askRemove(focusId)}>
          <Icon name="trash" size={14} strokeWidth={2.4} />
          Remove
        </button>
      ) : null}
      <button type="button" className="wall-btn wall-btn--green" disabled={shown.length === 0} onClick={startTour}>
        <Icon name="play" size={14} strokeWidth={2.4} />
        Auto-tour
      </button>
      <button type="button" className="wall-btn wall-btn--yellow" onClick={onOpenVoting}>
        {voteButtonLabel(voteState)}
      </button>
      <button
        type="button"
        className={`wall-btn wall-btn--navy${surprise ? ' is-on' : ''}`}
        aria-pressed={surprise}
        onClick={() => run(toggleSurprise)}
      >
        <Icon name="sparkle" size={14} strokeWidth={2.4} />
        Christmas surprise
      </button>
    </header>
  );
}
