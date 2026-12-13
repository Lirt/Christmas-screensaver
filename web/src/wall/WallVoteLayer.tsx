// HOOK POINT (voting agent, step 13): rendered by <Wall/> above the grid, focus view and auto-tour (z-index 30).
// Build the "Vote on your phone" overlay (QR + ballot count) and the results podium here. Read wall data with
// `useWallData()` from './context' (feed.voteState, feed.ballotCount, feed.publicUrl, `scenes`, `shown`).
// It is empty on purpose. Keep it `pointer-events: none` unless it shows something.
export function WallVoteLayer() {
  return null;
}
