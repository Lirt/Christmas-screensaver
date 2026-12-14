// What the "Open voting" title bar button does, by vote state: closed -> open, open -> close & reveal,
// revealed -> show the podium again. The label lives in WallTitleBar.tsx (`voteButtonLabel`).
import { useCallback } from 'react';
import type { VoteState } from '@shared';
import { useAdminVote } from '../vote/wall';
import { useRequireAdmin } from './adminAccess';

export function voteButtonLabel(state: VoteState): string {
  return state === 'open' ? 'Close voting' : state === 'revealed' ? 'Show results' : 'Open voting';
}

export function useOpenVoting(): () => void {
  const vote = useAdminVote();
  const { state, open, reveal, showPodium } = vote;
  const run = useRequireAdmin();
  // open / reveal are gated inside useAdminVote; the podium needs the admin-only results, so gate that here.
  return useCallback(() => {
    if (state === 'closed') void open();
    else if (state === 'open') void reveal();
    else run(showPodium);
  }, [state, open, reveal, showPodium, run]);
}
