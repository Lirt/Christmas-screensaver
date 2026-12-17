import { useEffect, useRef, useState } from 'react';
import { WALL_POLL_MS, type VoteState, type WallScene } from '@shared';
import { api } from './api';

export interface WallFeed {
  /** All scenes seen so far (hidden ones included, with scene.hidden = true). */
  scenes: Record<string, WallScene>;
  /** ms epoch when a scene's rev changed after the first load (for the "Updated" glow). */
  updatedAt: Record<string, number>;
  voteState: VoteState;
  publicUrl: string;
  /** Joining needs the user PIN. */
  pinRequired: boolean;
  ballotCount: number;
  loaded: boolean;
  /** Last poll failed. */
  offline: boolean;
}

/** Polls GET /api/wall?since=seq every WALL_POLL_MS (pauses while the tab is hidden). */
export function useWallFeed(enabled = true): WallFeed {
  const [feed, setFeed] = useState<WallFeed>({
    scenes: {},
    updatedAt: {},
    voteState: 'closed',
    publicUrl: '',
    pinRequired: false,
    ballotCount: 0,
    loaded: false,
    offline: false,
  });
  const seq = useRef(0);

  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let busy = false;
    const ctrl = new AbortController();

    const tick = async () => {
      if (stopped || busy) return;
      if (document.hidden) return;
      busy = true;
      try {
        const res = await api.pollWall(seq.current, ctrl.signal);
        if (stopped) return;
        const first = seq.current === 0;
        seq.current = res.seq;
        const now = Date.now();
        setFeed((f) => {
          // Nothing changed (the common poll): keep the same object, so the wall does not re-render.
          if (
            f.loaded &&
            !f.offline &&
            res.scenes.length === 0 &&
            f.voteState === res.voteState &&
            f.publicUrl === res.publicUrl &&
            f.pinRequired === !!res.pinRequired &&
            f.ballotCount === (res.ballotCount ?? f.ballotCount) &&
            (!Array.isArray(res.sceneIds) ||
              (res.sceneIds.length === Object.keys(f.scenes).length && res.sceneIds.every((id) => id in f.scenes)))
          )
            return f;
          const scenes = { ...f.scenes };
          const updatedAt = { ...f.updatedAt };
          for (const ws of res.scenes) {
            const prev = scenes[ws.scene.id];
            if (!first && f.loaded && (!prev || prev.scene.rev !== ws.scene.rev)) updatedAt[ws.scene.id] = now;
            scenes[ws.scene.id] = ws;
          }
          // Scenes the admin removed are no longer listed by the server.
          if (Array.isArray(res.sceneIds)) {
            const alive = new Set(res.sceneIds);
            for (const id of Object.keys(scenes)) {
              if (alive.has(id)) continue;
              delete scenes[id];
              delete updatedAt[id];
            }
          }
          return {
            scenes,
            updatedAt,
            voteState: res.voteState,
            publicUrl: res.publicUrl,
            pinRequired: !!res.pinRequired,
            ballotCount: res.ballotCount ?? f.ballotCount,
            loaded: true,
            offline: false,
          };
        });
      } catch {
        if (!stopped) setFeed((f) => (f.offline ? f : { ...f, offline: true }));
      } finally {
        busy = false;
        if (!stopped) timer = setTimeout(tick, WALL_POLL_MS);
      }
    };
    const onVisible = () => {
      if (!document.hidden) {
        if (timer) clearTimeout(timer);
        void tick();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    void tick();
    return () => {
      stopped = true;
      ctrl.abort();
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled]);

  return feed;
}
