// What the "Open voting" title bar button does, by vote state: closed -> open, open -> close & reveal,
// revealed -> show the podium again. The label lives in WallTitleBar.tsx (`voteButtonLabel`).
import { useCallback } from 'react';
import type { VoteState } from '@shared';
import { useAdminVote } from '../vote/wall';

export function voteButtonLabel(state: VoteState): string {
  return state === 'open' ? 'Close voting' : state === 'revealed' ? 'Show results' : 'Open voting';
}

export function useOpenVoting(): () => void {
  const vote = useAdminVote();
  const { state, open, reveal, showPodium } = vote;
  return useCallback(() => {
    if (state === 'closed') void open();
    else if (state === 'open') void reveal();
    else showPodium();
  }, [state, open, reveal, showPodium]);
}
