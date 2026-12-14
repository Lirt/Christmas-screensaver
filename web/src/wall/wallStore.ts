// Wall UI state (zustand). The wall never reads or writes this from outside web/src/wall/ except through the
// documented hook points (see index.ts): `surprise` for the Christmas surprise agent.
import { create } from 'zustand';
import { api } from '../sync';
import { adminLost, requireAdmin, useAdminAccess } from './adminAccess';

export interface WallState {
  /** Scene shown in the focus view, or null for the grid. */
  focusId: string | null;
  /** Side menu unfolded. */
  menuOpen: boolean;
  /** Auto-tour running. */
  touring: boolean;
  /**
   * HOOK POINT (Christmas surprise, step 16): the title bar button toggles this; `<WallSurpriseSlot/>` should
   * render the monster while it is true and walk him out / fly the items back when it turns false.
   */
  surprise: boolean;
  /** Optimistic hide state until the 3 s poll confirms it. */
  hideOverride: Record<string, boolean>;
  /** When this admin last toggled a scene (so the hide itself does not make the tile glow "Updated"). */
  hideToggledAt: Record<string, number>;

  focus: (id: string | null) => void;
  toggleMenu: () => void;
  startTour: () => void;
  stopTour: () => void;
  toggleSurprise: () => void;
  setSurprise: (on: boolean) => void;
  setHidden: (id: string, hidden: boolean) => Promise<void>;
  clearOverride: (id: string) => void;
}

export const useWallStore = create<WallState>((set, get) => ({
  focusId: null,
  menuOpen: true,
  touring: false,
  surprise: false,
  hideOverride: {},
  hideToggledAt: {},

  // Clicking the scene that is already focused goes back to the grid.
  focus: (id) => set((s) => ({ focusId: id !== null && s.focusId === id ? null : id, touring: false })),
  toggleMenu: () => set((s) => ({ menuOpen: !s.menuOpen })),
  startTour: () => set({ touring: true, focusId: null }),
  stopTour: () => set({ touring: false }),
  toggleSurprise: () => set((s) => ({ surprise: !s.surprise })),
  setSurprise: (on) => set({ surprise: on }),
  clearOverride: (id) =>
    set((s) => {
      if (!(id in s.hideOverride)) return s;
      const { [id]: _drop, ...rest } = s.hideOverride;
      return { hideOverride: rest };
    }),
  async setHidden(id, hidden) {
    // Hiding needs the PIN: ask first, then come back here.
    if (useAdminAccess.getState().admin !== true) return requireAdmin(() => void get().setHidden(id, hidden));
    set((s) => ({
      hideOverride: { ...s.hideOverride, [id]: hidden },
      hideToggledAt: { ...s.hideToggledAt, [id]: Date.now() },
      focusId: hidden && s.focusId === id ? null : s.focusId,
    }));
    try {
      await api.admin.hide(id, hidden);
    } catch (e) {
      get().clearOverride(id);
      if (adminLost(e)) requireAdmin(() => void get().setHidden(id, hidden));
    }
  },
}));
