// Admin access on the wall: the wall opens for everyone; only admin actions (voting, Christmas surprise, hiding
// scenes) need the PIN. `useRequireAdmin()` returns `run(action)`: runs the action now when this browser has the
// admin cookie, otherwise shows the PIN screen as a dialog and runs it after a correct PIN. `<AdminPinDialog/>`
// (rendered once by <Wall/>) is that dialog. Logged in once = the cookie (3 days), never asked again.
import { useCallback, useEffect } from 'react';
import { create } from 'zustand';
import { ApiError, api } from '../sync';
import { PinScreen } from './PinScreen';

interface AccessState {
  /** null = not known yet (first `GET /api/admin/me` pending). */
  admin: boolean | null;
  asking: boolean;
  pending: { action: () => void; cancel?: () => void } | null;
}

export const useAdminAccess = create<AccessState>(() => ({ admin: null, asking: false, pending: null }));
const set = useAdminAccess.setState;

/** Run `action` as an admin: now, or after the PIN dialog. `onCancel` runs when the dialog is closed instead. */
export function requireAdmin(action: () => void, onCancel?: () => void): void {
  if (useAdminAccess.getState().admin === true) {
    action();
    return;
  }
  useAdminAccess.getState().pending?.cancel?.();
  set({ asking: true, pending: { action, cancel: onCancel } });
}

/** An admin call came back 401/403: the cookie is gone, ask again next time. */
export function adminLost(e: unknown): boolean {
  if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
    set({ admin: false });
    return true;
  }
  return false;
}

function granted() {
  const p = useAdminAccess.getState().pending;
  set({ admin: true, asking: false, pending: null });
  p?.action();
}

function dismiss() {
  const p = useAdminAccess.getState().pending;
  set({ asking: false, pending: null });
  p?.cancel?.();
}

/** `run(action)`: the action needs the admin PIN (see the file comment). */
export function useRequireAdmin(): (action: () => void) => void {
  return useCallback((action: () => void) => requireAdmin(action), []);
}

/** Learns whether this browser is already admin (retries while the server is unreachable). */
export function useAdminBootstrap(): void {
  useEffect(() => {
    let dead = false;
    const check = () =>
      api.admin
        .me()
        .then((r) => !dead && set({ admin: !!r.admin }))
        .catch(() => {
          if (!dead) setTimeout(check, 2000);
        });
    void check();
    return () => {
      dead = true;
    };
  }, []);
}

/** The PIN screen as a modal over the wall, with a close button (Esc too). */
export function AdminPinDialog() {
  const asking = useAdminAccess((s) => s.asking);
  useEffect(() => {
    if (!asking) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation(); // the wall's own Esc (leave focus / stop tour) must not also fire
      dismiss();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [asking]);
  if (!asking) return null;
  return (
    <div className="wall-pin-modal" role="dialog" aria-modal="true" aria-label="Enter the PIN" onClick={dismiss}>
      <div className="wall-pin-modal__box" onClick={(e) => e.stopPropagation()}>
        <PinScreen onDone={granted} />
        <button type="button" className="wall-btn wall-btn--white wall-pin-modal__close" onClick={dismiss}>
          Cancel
        </button>
      </div>
    </div>
  );
}
