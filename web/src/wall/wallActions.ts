// HOOK POINT (voting agent, step 13): what the "Open voting" title bar button does.
//
// `useOpenVoting()` returns the click handler. Replace the body (e.g. api.admin.vote('open'), close, reveal
// depending on `useWallData().feed.voteState`). `<WallScreen onOpenVoting={...}/>` overrides it when given.
// The button itself lives in WallTitleBar.tsx (change its label per voteState there).
import { useCallback } from 'react';

export function useOpenVoting(): () => void {
  return useCallback(() => {
    /* placeholder: wired by the voting agent */
  }, []);
}
