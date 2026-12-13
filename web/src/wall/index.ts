// Admin wall (TECH-PLAN §10, steps 10 + 15). Hook points for the other agents:
//   - Open voting button      -> wallActions.ts `useOpenVoting()` (or `<WallScreen onOpenVoting>`)
//   - Voting overlay + podium -> WallVoteLayer.tsx (empty component, rendered above grid and tour)
//   - Christmas surprise      -> `useWallStore().surprise` (wallStore.ts) + WallSurpriseSlot.tsx (empty, top layer)
//   - wall data for layers    -> `useWallData()` (context.tsx)
export { WallScreen } from './WallScreen';
export { useWallStore } from './wallStore';
export { useWallData } from './context';
export { useOpenVoting } from './wallActions';
export { WallVoteLayer } from './WallVoteLayer';
export { WallSurpriseSlot } from './WallSurpriseSlot';
