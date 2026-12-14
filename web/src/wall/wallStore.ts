// Wall UI state (zustand). The wall never reads or writes this from outside web/src/wall/ except through the
// documented hook points (see index.ts): `surprise` for the Christmas surprise agent.
import { create } from 'zustand';
import { ApiError, api } from '../sync';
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

  /** Scene the admin is asked to confirm removing (dialog open), and the state of the delete call. */
  removing: string | null;
  removeBusy: boolean;
  removeError: string | null;
  /** Scenes removed by this admin: hidden at once, before the poll stops listing them. */
  removed: Record<string, true>;

  focus: (id: string | null) => void;
  /** Remove button: PIN first (if needed), then the confirm dialog. */
  askRemove: (id: string) => void;
  cancelRemove: () => void;
  confirmRemove: () => Promise<void>;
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
  removing: null,
  removeBusy: false,
  removeError: null,
  removed: {},

  askRemove: (id) => requireAdmin(() => set({ removing: id, removeBusy: false, removeError: null })),
  cancelRemove: () => set({ removing: null, removeBusy: false, removeError: null }),
  async confirmRemove() {
    const id = get().removing;
    if (!id || get().removeBusy) return;
    set({ removeBusy: true, removeError: null });
    try {
      await api.admin.removeScene(id).catch((e: unknown) => {
        if (!(e instanceof ApiError && e.status === 404)) throw e; // 404: someone else removed it already
      });
      set((s) => ({
        removing: null,
        removeBusy: false,
        removed: { ...s.removed, [id]: true },
        focusId: s.focusId === id ? null : s.focusId,
        touring: s.focusId === id ? false : s.touring,
      }));
    } catch (e) {
      if (adminLost(e)) {
        set({ removing: null, removeBusy: false });
        requireAdmin(() => set({ removing: id, removeBusy: false, removeError: null }));
      } else {
        set({ removeBusy: false, removeError: "That did not work. Check the connection and try again." });
      }
    }
  },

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
