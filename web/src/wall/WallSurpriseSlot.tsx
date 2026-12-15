import { useCallback, useLayoutEffect, useMemo, useState, type RefObject } from 'react';
import { forceDom } from '../stage/gl/renderer';
import { holdQualityGovernor } from '../stage/quality';
import { ChristmasSurprise } from '../surprise';
import { useWallStore } from './wallStore';

/**
 * Christmas surprise (Čert), docs/spec/product.md. Wall-only and client-only: nothing is sent to the server.
 * The overlay covers `.wall__area` (grid or focus view). Views: 'grid', or the focused scene's id; during the
 * auto-tour there is none. Weapons only work in the focus view (`[data-wall-focus]`); while the surprise is on, a
 * double-click on a grid tile opens it (single clicks steer Čert) and the side menu works as usual.
 */
export function WallSurpriseSlot() {
  const surprise = useWallStore((s) => s.surprise);
  const focusId = useWallStore((s) => s.focusId);
  const touring = useWallStore((s) => s.touring);
  const focus = useWallStore((s) => s.focus);
  // Lazy lookup: the element is resolved on each access, so a remounted wall area is always found.
  const areaRef = useMemo<RefObject<HTMLElement | null>>(
    () => ({
      get current() {
        return document.querySelector<HTMLElement>('.wall__area');
      },
      set current(_v) {},
    }),
    [],
  );
  const view = touring ? null : (focusId ?? 'grid');
  // The surprise animates the stages' item elements (surprise/damage.ts): the DOM renderer while it is on, until
  // Čert has left and everything flew back.
  const [running, setRunning] = useState(false);
  const onExited = useCallback(() => setRunning(false), []);
  const dom = surprise || running;
  useLayoutEffect(() => {
    if (surprise) setRunning(true);
  }, [surprise]);
  useLayoutEffect(() => (dom ? forceDom() : undefined), [dom]);
  // The show is heavy on purpose and short: it must not lower the wall's quality for the rest of the evening.
  useLayoutEffect(() => (dom ? holdQualityGovernor() : undefined), [dom]);
  return (
    <ChristmasSurprise
      active={surprise}
      containerRef={areaRef}
      view={view}
      canAttack={!touring && !!focusId}
      onOpenScene={focus}
      onExited={onExited}
      stageSelector="[data-wall-tile], [data-wall-focus]"
      focusSelector="[data-wall-focus]"
    />
  );
}
