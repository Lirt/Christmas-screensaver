import { create } from 'zustand';

/**
 * The phone's identity: which scene this device edits. Persisted in localStorage so a returning
 * device skips the nickname (TECH-PLAN §10 Join). Written by the join flow, read by the editor.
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
}

export const useSession = create<SessionState>((set, get) => ({
  session: load(),
  setSession: (s) => {
    if (s) localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    else localStorage.removeItem(STORAGE_KEY);
    set({ session: s });
  },
  updateSession: (fields) => {
    const cur = get().session;
    if (!cur) return;
    get().setSession({ ...cur, ...fields });
  },
  signOut: () => get().setSession(null),
}));
