// Rendered by <Wall/> above the grid, focus view and auto-tour (z-index 30, set by the vote components).
// The voting UI lives in web/src/vote/wall/: the "Vote on your phone" overlay and the results podium.
import { ResultsPodium, WallVoteOverlay } from '../vote/wall';
import { useWallData } from './context';

export function WallVoteLayer() {
  const { feed, joinUrl } = useWallData();
  return (
    <>
      <WallVoteOverlay publicUrl={joinUrl} />
      <ResultsPodium scenes={feed.scenes} />
    </>
  );
}
