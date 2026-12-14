// "Where did it go?" effect for things added from a panel (sticker tile, copy of a creation, code/tixy/paste).
// A tiny store only: AddFx.tsx draws the flight and the 3 s highlight. Purely client-side, never synced.
import { create } from 'zustand';

/** A screen box (client px), e.g. of the tapped tile. */
export interface FxRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface AddFxState {
  /** The item being shown off (one at a time: a new add replaces it). `token` restarts the effect. */
  current: { id: string; from: FxRect | null; token: number } | null;
  clear: (token: number) => void;
}

let counter = 0;

export const useAddFx = create<AddFxState>((set, get) => ({
  current: null,
  clear: (token) => {
    if (get().current?.token === token) set({ current: null });
  },
}));

/** Item `id` was just added from a panel: fly it in from `from` (if known) and highlight it. */
export function announceAdded(id: string, from?: FxRect | null) {
  useAddFx.setState({ current: { id, from: from ?? null, token: ++counter } });
}
