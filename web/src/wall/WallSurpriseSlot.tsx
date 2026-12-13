import { useMemo, type RefObject } from 'react';
import { ChristmasSurprise } from '../surprise';
import { useWallStore } from './wallStore';

/**
 * Christmas surprise (Čert), TECH-PLAN step 16. Wall-only and client-only: nothing is sent to the server.
 * The overlay covers `.wall__area` (the grid / focus area, which stays mounted), and Čert smashes the
 * `[data-wall-tile]` tiles inside it. While the grid is unmounted (focus view) he just walks around; when the
 * tiles come back they are re-smashed automatically.
 */
export function WallSurpriseSlot() {
  const surprise = useWallStore((s) => s.surprise);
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
  return <ChristmasSurprise active={surprise} containerRef={areaRef} tileSelector="[data-wall-tile]" />;
}
