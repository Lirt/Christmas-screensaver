import { Icon } from '../ui';
import { useWallData } from './context';
import { useAdminVote } from '../vote/wall';
import { useRequireAdmin } from './adminAccess';
import { voteButtonLabel } from './wallActions';
import { useWallStore } from './wallStore';

/**
 * Title bar: "Christmas Wall" + Auto-tour, Open voting, Christmas surprise.
 * Hook points: `onOpenVoting` (see wallActions.ts) and the `surprise` flag (wallStore.ts).
 */
export function WallTitleBar({ onOpenVoting }: { onOpenVoting: () => void }) {
  const { shown } = useWallData();
  const voteState = useAdminVote().state;
  const startTour = useWallStore((s) => s.startTour);
  const surprise = useWallStore((s) => s.surprise);
  const toggleSurprise = useWallStore((s) => s.toggleSurprise);
  const run = useRequireAdmin(); // the surprise needs the PIN (voting is gated in useOpenVoting / useAdminVote)

  return (
    <header className="wall-title">
      <h1 className="wall-title__text">Christmas Wall</h1>
      <button type="button" className="wall-btn wall-btn--green" disabled={shown.length === 0} onClick={startTour}>
        <Icon name="play" size={16} strokeWidth={2.4} />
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
        <Icon name="sparkle" size={16} strokeWidth={2.4} />
        Christmas surprise
      </button>
    </header>
  );
}
