import { useMemo, type RefObject } from 'react';
import { ChristmasSurprise } from '../surprise';
import { useWallStore } from './wallStore';

/**
 * Christmas surprise (Čert), TECH-PLAN §10 / step 16. Wall-only and client-only: nothing is sent to the server.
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
  return (
    <ChristmasSurprise
      active={surprise}
      containerRef={areaRef}
      view={view}
      canAttack={!touring && !!focusId}
      onOpenScene={focus}
      stageSelector="[data-wall-tile], [data-wall-focus]"
      focusSelector="[data-wall-focus]"
    />
  );
}
