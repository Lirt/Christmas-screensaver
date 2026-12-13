import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Ballot, Item, VoteInfo } from '@shared';
import { api, ApiError, getClientId } from '../sync';
import type { PhoneSession } from '../session';

const POLL_MS = 3000;

/** Stable per-device pseudo-random order, so the first cards in the list do not get all the attention. */
function orderKey(sceneId: string): number {
  const s = getClientId() + sceneId;
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export interface PhoneVote {
  info: VoteInfo | null;
  /** Items per candidate (empty arrays until the first full fetch). */
  itemsOf: (sceneId: string) => Item[];
  /** Candidates without the voter's own scene, in this device's order. */
  choices: VoteInfo['candidates'];
  /** Saves the ballot. Resolves with undefined, or an error message for the UI. */
  send: (ballot: Ballot) => Promise<string | undefined>;
}

/**
 * Polls GET /api/vote every 3 s with the scene key. While `wantItems` is true (the rank/check/sent screens) it also
 * fetches the candidates' items once (and again if a scene changed, e.g. the host hid or re-based one).
 */
export function usePhoneVote(session: PhoneSession, wantItems: boolean): PhoneVote {
  const [info, setInfo] = useState<VoteInfo | null>(null);
  const [full, setFull] = useState<{ sig: string; items: Record<string, Item[]> } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const busy = useRef(false);
  const fetchingSig = useRef('');

  const poll = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      setInfo(await api.getVote(session.key));
    } catch {
      /* offline: keep the last info and try again */
    } finally {
      busy.current = false;
    }
  }, [session.key]);

  useEffect(() => {
    let stopped = false;
    const loop = async () => {
      if (stopped) return;
      if (!document.hidden) await poll();
      if (!stopped) timer.current = setTimeout(loop, POLL_MS);
    };
    const onVisible = () => {
      if (!document.hidden) {
        clearTimeout(timer.current);
        void loop();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    void loop();
    return () => {
      stopped = true;
      clearTimeout(timer.current);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [poll]);

  const sig = useMemo(() => (info?.candidates ?? []).map((c) => `${c.sceneId}:${c.rev}`).join(','), [info]);
  useEffect(() => {
    if (!wantItems || info?.state !== 'open' || !sig || full?.sig === sig || fetchingSig.current === sig) return;
    fetchingSig.current = sig;
    api
      .getVote(session.key, true)
      .then((r) => {
        const items: Record<string, Item[]> = {};
        for (const c of r.candidates) items[c.sceneId] = c.items ?? [];
        setFull({ sig: r.candidates.map((c) => `${c.sceneId}:${c.rev}`).join(','), items });
      })
      .catch(() => undefined)
      .finally(() => {
        fetchingSig.current = '';
      });
  }, [wantItems, info?.state, sig, full?.sig, session.key]);

  const itemsOf = useCallback((id: string) => full?.items[id] ?? NO_ITEMS, [full]);

  const choices = useMemo(
    () =>
      (info?.candidates ?? [])
        .filter((c) => c.sceneId !== session.sceneId)
        .sort((a, b) => orderKey(a.sceneId) - orderKey(b.sceneId)),
    [info?.candidates, session.sceneId],
  );

  const send = useCallback(
    async (ballot: Ballot) => {
      try {
        await api.putBallot(session.key, ballot);
        await poll();
        return undefined;
      } catch (e) {
        await poll();
        if (e instanceof ApiError) {
          if (e.status === 423) return 'Voting just closed.';
          if (e.isNetwork) return "Couldn't reach the server. Try again.";
          return e.message;
        }
        return 'Something went wrong. Try again.';
      }
    },
    [session.key, poll],
  );

  return { info, itemsOf, choices, send };
}

const NO_ITEMS: Item[] = [];
