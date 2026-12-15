import { create } from 'zustand';

/**
 * The phone's identity: which scene this device edits. Persisted in localStorage so a returning
 * device skips the nickname (docs/spec/product.md Join). Written by the join flow, read by the editor.
 *
 * Phone app screens (App.tsx PhoneApp):
 *   no session            -> JoinScreen (nickname, team sheet)
 *   session, no baseId    -> JoinScreen (base picker step)
 *   session + baseId      -> EditorScreen (first-visit tips if `tipsSeen` is false)
 */
export interface PhoneSession {
  nickname: string;
  sceneId: string;
  key: string;
  baseId: string | null;
  tipsSeen: boolean;
  /** Set while the user is changing the background from the editor: the base to go back to on Cancel. */
  switchFrom?: string;
}

const STORAGE_KEY = 'xmas.session';

function load(): PhoneSession | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as PhoneSession) : null;
  } catch {
    return null;
  }
}

interface SessionState {
  session: PhoneSession | null;
  /** Replace the whole session (after join). */
  setSession: (s: PhoneSession | null) => void;
  /** Merge fields into the current session (e.g. baseId after picking, tipsSeen). */
  updateSession: (fields: Partial<PhoneSession>) => void;
  /** "Not you?": forget this device's scene and go back to the nickname screen. */
  signOut: () => void;
  /** True after the organisers removed this device's scene: the join screen says so (kept in memory only). */
  removed: boolean;
  /** The server says this scene no longer exists: forget it and go back to the join screen with a friendly note. */
  sceneRemoved: () => void;
  dismissRemoved: () => void;
}

export const useSession = create<SessionState>((set, get) => ({
  session: load(),
  setSession: (s) => {
    if (s) localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    else localStorage.removeItem(STORAGE_KEY);
    set(s ? { session: s, removed: false } : { session: s });
  },
  updateSession: (fields) => {
    const cur = get().session;
    if (!cur) return;
    get().setSession({ ...cur, ...fields });
  },
  signOut: () => get().setSession(null),
  removed: false,
  sceneRemoved: () => {
    get().setSession(null);
    set({ removed: true });
  },
  dismissRemoved: () => set({ removed: false }),
}));

const TIPS_KEY = 'xmas.tipsSeen';

/** First-visit tips show once per browser (not per nickname/scene): this flag survives sign-out. */
export function tipsSeenInBrowser(): boolean {
  try {
    return localStorage.getItem(TIPS_KEY) === '1';
  } catch {
    return false;
  }
}

export function markTipsSeen(): void {
  try {
    localStorage.setItem(TIPS_KEY, '1');
  } catch {
    /* private mode: fall back to the per-session flag */
  }
}
