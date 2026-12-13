// HOOK POINT (Christmas surprise agent, step 16): rendered by <Wall/> as the top-most layer (z-index 40).
// `useWallStore(s => s.surprise)` is true while the "Christmas surprise" button is on.
// Tiles are `.wall-tile[data-wall-tile][data-scene-id]`: query them for their rectangles; each tile's stage items are
// `.stage-box` descendants. Nothing is sent to the server. Empty on purpose.
export function WallSurpriseSlot() {
  return null;
}
