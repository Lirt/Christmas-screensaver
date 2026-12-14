// Admin-side voting state for the wall: one shared store, polled while at least one component uses the hook.
import { useEffect } from 'react';
import { create } from 'zustand';
import type { ResultsResponse, VoteState } from '@shared';
import { api } from '../../sync';
import { adminLost, requireAdmin } from '../../wall/adminAccess';

const POLL_MS = 3000;

interface Store {
  state: VoteState;
  ballotCount: number;
  /** Teams (scenes) that exist, for "23 of 31 ballots in". */
  sceneCount: number;
  results: ResultsResponse | null;
  /** The podium is hidden ("Back to the wall") but the state is still 'revealed'. */
  podiumHidden: boolean;
  busy: boolean;
  error: string | null;
}

const useStore = create<Store>(() => ({
  state: 'closed',
  ballotCount: 0,
  sceneCount: 0,
  results: null,
  podiumHidden: false,
  busy: false,
  error: null,
}));
const set = useStore.setState;

async function fetchResults(): Promise<void> {
  try {
    const results = await api.admin.results();
    set({ results, ballotCount: results.ballotCount });
  } catch {
    /* keeps the previous results; the next poll retries */
  }
}

async function refresh(): Promise<void> {
  try {
    const info = await api.getVote(null);
    const prev = useStore.getState().state;
    set({
      state: info.state,
      ballotCount: info.ballotCount,
      sceneCount: info.sceneCount,
      ...(info.state === 'revealed' && prev !== 'revealed' ? { podiumHidden: false } : {}),
    });
    if (info.state === 'revealed' && (prev !== 'revealed' || !useStore.getState().results)) await fetchResults();
  } catch {
    /* offline: keep what we have */
  }
}

async function change(state: VoteState): Promise<boolean> {
  set({ busy: true, error: null });
  try {
    await api.admin.vote(state);
    set({ state, podiumHidden: false, busy: false });
    if (state === 'revealed') await fetchResults();
    void refresh();
    return true;
  } catch (e) {
    set({ busy: false, error: e instanceof Error ? e.message : 'Could not change voting' });
    adminLost(e);
    return false;
  }
}

/** Vote changes are admin only: runs now with the admin cookie, else after the PIN dialog (false if it is closed). */
function gated(fn: () => Promise<boolean>): Promise<boolean> {
  return new Promise((resolve) => requireAdmin(() => void fn().then(resolve), () => resolve(false)));
}

let subs = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
async function loop() {
  if (!document.hidden) await refresh();
  if (subs > 0) timer = setTimeout(loop, POLL_MS);
}

export interface AdminVote {
  state: VoteState;
  ballotCount: number;
  sceneCount: number;
  /** Fetched when the state is 'revealed' (null until then). */
  results: ResultsResponse | null;
  /** closed -> open (editing paused). Ballots are kept. */
  open: () => Promise<boolean>;
  /** Back to 'closed': editing reopens. Ballots are kept. */
  close: () => Promise<boolean>;
  /** open -> revealed: shows the podium. */
  reveal: () => Promise<boolean>;
  /** Deletes every ballot. */
  reset: () => Promise<boolean>;
  podiumHidden: boolean;
  hidePodium: () => void;
  showPodium: () => void;
  busy: boolean;
  error: string | null;
}

/** Shared by every component that calls it: one poll of GET /api/vote every 3 s while any is mounted. */
export function useAdminVote(): AdminVote {
  const s = useStore();
  useEffect(() => {
    if (subs++ === 0) void loop();
    return () => {
      if (--subs === 0) clearTimeout(timer);
    };
  }, []);
  return {
    state: s.state,
    ballotCount: s.ballotCount,
    sceneCount: s.sceneCount,
    results: s.results,
    open: () => gated(() => change('open')),
    close: () => gated(() => change('closed')),
    reveal: () => gated(() => change('revealed')),
    reset: () => gated(async () => {
      set({ busy: true, error: null });
      try {
        await api.admin.voteReset();
        set({ busy: false, ballotCount: 0, results: null });
        void refresh();
        return true;
      } catch (e) {
        set({ busy: false, error: e instanceof Error ? e.message : 'Could not reset' });
        adminLost(e);
        return false;
      }
    }),
    podiumHidden: s.podiumHidden,
    hidePodium: () => set({ podiumHidden: true }),
    showPodium: () => set({ podiumHidden: false }),
    busy: s.busy,
    error: s.error,
  };
}
