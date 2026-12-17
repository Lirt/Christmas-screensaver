import { createContext, useContext } from 'react';
import type { WallScene } from '@shared';
import type { WallFeed } from '../sync';

export interface WallData {
  /** Raw poll state: scenes (hidden included), updatedAt, voteState, publicUrl, ballotCount, offline. */
  feed: WallFeed;
  /** Every scene, oldest first (what the side menu lists). */
  scenes: WallScene[];
  /** Scenes on the wall: not hidden and with a base picked. Same order. Tour and grid use this. */
  shown: WallScene[];
  /** Hidden, including this admin's not-yet-confirmed toggles. */
  isHidden: (id: string) => boolean;
  /** Changed within WALL_UPDATED_GLOW_MS. */
  isUpdated: (id: string) => boolean;
  /** URL for the QR code (feed.publicUrl, or this origin before the first poll), with the user PIN once logged in. */
  joinUrl: string;
}

export const WallDataContext = createContext<WallData | null>(null);

export function useWallData(): WallData {
  const v = useContext(WallDataContext);
  if (!v) throw new Error('useWallData outside <Wall/>');
  return v;
}
