import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { WALL_UPDATED_GLOW_MS, WALL_POLL_MS } from '@shared';
import { SandboxPause } from '../sandbox';
import { useWallFeed } from '../sync';
import { joinUrlWithPin } from '../join/userPin';
import { AdminPinDialog, useAdminAccess } from './adminAccess';
import { AutoTour } from './AutoTour';
import { WallDataContext, type WallData } from './context';
import { FocusView } from './FocusView';
import { computeGrid, useElementSize, useWallUnit } from './hooks';
import { QrTile } from './QrCard';
import { RemoveSceneDialog } from './RemoveSceneDialog';
import { SideMenu } from './SideMenu';
import { WallSurpriseSlot } from './WallSurpriseSlot';
import { WallTile } from './WallTile';
import { WallTitleBar } from './WallTitleBar';
import { WallVoteLayer } from './WallVoteLayer';
import { useOpenVoting } from './wallActions';
import { useWallStore } from './wallStore';

/** The logged-in wall. Layers (z-index): grid/focus < tour 20 < <WallVoteLayer/> 30 < <WallSurpriseSlot/> 40 < pill 50 < PIN dialog 100. */
export function Wall({ onOpenVoting }: { onOpenVoting?: () => void }) {
  const feed = useWallFeed();
  const defaultOpenVoting = useOpenVoting();
  const hideOverride = useWallStore((s) => s.hideOverride);
  const hideToggledAt = useWallStore((s) => s.hideToggledAt);
  const clearOverride = useWallStore((s) => s.clearOverride);
  const focusId = useWallStore((s) => s.focusId);
  const focus = useWallStore((s) => s.focus);
  const touring = useWallStore((s) => s.touring);
  const stopTour = useWallStore((s) => s.stopTour);
  const setHidden = useWallStore((s) => s.setHidden);
  const surprise = useWallStore((s) => s.surprise);
  const removed = useWallStore((s) => s.removed);
  const u = useWallUnit();
  const userPin = useAdminAccess((s) => s.userPin);

  // "now" only moves while a glow is running (one timeout to the next expiry).
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      const n = Date.now();
      setNow(n);
      const exps = Object.values(feed.updatedAt)
        .map((at) => at + WALL_UPDATED_GLOW_MS)
        .filter((e) => e > n);
      if (exps.length) t = setTimeout(tick, Math.min(...exps) - n + 30);
    };
    tick();
    return () => clearTimeout(t);
  }, [feed.updatedAt]);

  // Forget optimistic hide states once the poll agrees.
  useEffect(() => {
    for (const [id, h] of Object.entries(hideOverride)) {
      const ws = feed.scenes[id];
      if (ws && ws.scene.hidden === h) clearOverride(id);
    }
  }, [feed.scenes, hideOverride, clearOverride]);

  const data = useMemo<WallData>(() => {
    const scenes = Object.values(feed.scenes)
      .filter((w) => !removed[w.scene.id])
      .sort(
      (a, b) => a.scene.createdAt - b.scene.createdAt || (a.scene.id < b.scene.id ? -1 : 1),
    );
    const isHidden = (id: string) => hideOverride[id] ?? feed.scenes[id]?.scene.hidden ?? false;
    const isUpdated = (id: string) => {
      const at = feed.updatedAt[id];
      if (!at || now - at >= WALL_UPDATED_GLOW_MS) return false;
      // The rev bump from this admin's own hide/unhide is not an edit.
      return at > (hideToggledAt[id] ?? 0) + WALL_POLL_MS * 2;
    };
    const address = feed.publicUrl || location.origin;
    return {
      feed,
      scenes,
      shown: scenes.filter((w) => !!w.scene.baseId && !isHidden(w.scene.id)),
      isHidden,
      isUpdated,
      address,
      joinUrl: joinUrlWithPin(address, userPin),
    };
  }, [feed, hideOverride, hideToggledAt, removed, now, userPin]);

  // Esc: stop the tour, or leave the focus view.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (useWallStore.getState().touring) stopTour();
      else if (useWallStore.getState().focusId) focus(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [stopTour, focus]);

  // A focused scene that disappeared (hidden elsewhere) returns to the grid.
  useEffect(() => {
    if (focusId && feed.loaded && !data.shown.some((w) => w.scene.id === focusId)) focus(null);
  }, [focusId, feed.loaded, data.shown, focus]);

  const areaRef = useRef<HTMLDivElement>(null);
  const area = useElementSize(areaRef);
  const pad = 8 * u; // room for the glow ring and the QR tile's shadow
  const gap = 10 * u;
  const grid = computeGrid(area.w - 2 * pad, area.h - 2 * pad, data.shown.length + 1, gap, 560 * u);

  const openVoting = onOpenVoting ?? defaultOpenVoting;
  // Stable, so the memoised tiles do not re-render on every poll.
  const hideTile = useCallback((id: string) => void setHidden(id, true), [setHidden]);
  // The tour and the voting screen are opaque and cover everything: nothing below needs to draw (code/tixy stop, CSS
  // animations pause, no paint). It comes back at once because the tiles stay mounted.
  const covered = touring || feed.voteState === 'open';

  return (
    <WallDataContext.Provider value={data}>
      <div className="wall" style={{ '--u': `${u}px` } as React.CSSProperties}>
        <SideMenu />
        <div className="wall__main">
          <WallTitleBar onOpenVoting={openVoting} />
          <div
            className={`wall__area${surprise ? ' wall__area--surprise' : ''}${covered ? ' is-covered' : ''}`}
            ref={areaRef}
          >
            <SandboxPause paused={covered}>
            {focusId ? (
              <FocusView />
            ) : (
              <div
                className="wall-grid"
                style={{
                  gridTemplateColumns: `repeat(${grid.cols}, ${grid.tileW}px)`,
                  gridAutoRows: `${grid.tileH}px`,
                  '--tile-h': `${grid.tileH}px`,
                } as React.CSSProperties}
              >
                {data.shown.map((ws) => (
                  <WallTile
                    key={ws.scene.id}
                    ws={ws}
                    updated={data.isUpdated(ws.scene.id)}
                    onFocus={focus}
                    onHide={hideTile}
                  />
                ))}
                <QrTile url={data.joinUrl} />
              </div>
            )}
            </SandboxPause>
          </div>
        </div>
        {touring ? <AutoTour /> : null}
        <WallVoteLayer />
        <WallSurpriseSlot />
        <AdminPinDialog />
        <RemoveSceneDialog />
        {feed.offline ? <div className="wall-offline">Reconnecting…</div> : null}
      </div>
    </WallDataContext.Provider>
  );
}
