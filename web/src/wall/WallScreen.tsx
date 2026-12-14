import { Wall } from './Wall';
import { useAdminBootstrap } from './adminAccess';
import './wall.css';

/**
 * /wall: opens straight away for everyone (`GET /api/wall` is public). The PIN is asked only for admin actions
 * (voting, Christmas surprise, hiding scenes) as a dialog, see adminAccess.tsx.
 * `onOpenVoting` is the hook point for the "Open voting" button (see wallActions.ts).
 */
export function WallScreen({ onOpenVoting }: { onOpenVoting?: () => void }) {
  useAdminBootstrap();
  return <Wall onOpenVoting={onOpenVoting} />;
}
