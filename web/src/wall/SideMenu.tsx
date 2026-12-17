import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { AdminAiResponse } from '@shared';
import { clearSuspects, getSuspects, subscribeSuspects } from '../sandbox';
import { Icon } from '../ui';
import { api } from '../sync';
import { adminLost, useAdminAccess } from './adminAccess';
import { useWallData } from './context';
import { dotColor } from './hooks';
import { useWallStore } from './wallStore';

/** Small foldable "Elves N" list: click a name = focus (again = back to the grid), the eye hides or unhides, the bin removes for good (PIN). */
export function SideMenu() {
  const { scenes, shown, isHidden } = useWallData();
  const open = useWallStore((s) => s.menuOpen);
  const toggleMenu = useWallStore((s) => s.toggleMenu);
  const focusId = useWallStore((s) => s.focusId);
  const focus = useWallStore((s) => s.focus);
  const setHidden = useWallStore((s) => s.setHidden);
  const askRemove = useWallStore((s) => s.askRemove);

  return (
    <aside className={`wall-menu${open ? '' : ' is-folded'}`} aria-label="Elves">
      <div className="wall-menu__head">
        {open ? (
          <div className="wall-menu__title">
            Elves{' '}
            <span className="wall-menu__count">
              {shown.length === scenes.length ? scenes.length : `${shown.length} of ${scenes.length}`}
            </span>
          </div>
        ) : null}
        <button
          type="button"
          className="wall-menu__fold"
          aria-label={open ? 'Fold side menu' : 'Unfold side menu'}
          aria-expanded={open}
          onClick={toggleMenu}
        >
          <Icon name={open ? 'chevron-left' : 'chevron-right'} size={16} strokeWidth={2.4} />
        </button>
      </div>
      {open ? (
        <>
          <CrashNotice />
          <AiSwitch />
          <div className="wall-menu__list">
            {scenes.map((ws) => {
              const s = ws.scene;
              const hidden = isHidden(s.id);
              const canFocus = !hidden && !!s.baseId;
              return (
                <div
                  key={s.id}
                  className={`wall-menu__row${hidden ? ' is-hidden' : ''}${focusId === s.id ? ' is-focus' : ''}`}
                >
                  <button
                    type="button"
                    className="wall-menu__name"
                    disabled={!canFocus}
                    onClick={() => focus(s.id)}
                    title={!s.baseId ? 'Still picking a scene' : hidden ? 'Hidden from the wall' : undefined}
                  >
                    <span className="wall-menu__dot" style={{ background: dotColor(s.id) }} />
                    <span className="wall-menu__label">{s.nickname}</span>
                    {!s.baseId ? <span className="wall-menu__note">picking…</span> : null}
                  </button>
                  <button
                    type="button"
                    className="wall-menu__eye"
                    aria-label={`${hidden ? 'Show' : 'Hide'} ${s.nickname}`}
                    onClick={() => void setHidden(s.id, !hidden)}
                  >
                    <Icon name={hidden ? 'eye-off' : 'eye'} size={15} strokeWidth={2.2} />
                  </button>
                  <button
                    type="button"
                    className="wall-menu__eye wall-menu__eye--trash"
                    aria-label={`Remove ${s.nickname}'s scene`}
                    title="Remove for good (PIN)"
                    onClick={() => askRemove(s.id)}
                  >
                    <Icon name="trash" size={14} strokeWidth={2.2} />
                  </button>
                </div>
              );
            })}
          </div>
        </>
      ) : null}
    </aside>
  );
}

/** Logged-in admin, server with an AI service: how many generations were used, and a switch to stop them. */
function AiSwitch() {
  const admin = useAdminAccess((s) => s.admin) === true;
  const [ai, setAi] = useState<AdminAiResponse | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!admin) return;
    const load = () => void api.admin.ai().then(setAi).catch(adminLost);
    load();
    const t = setInterval(load, 15_000);
    return () => clearInterval(t);
  }, [admin]);
  if (!admin || !ai || ai.state === 'none') return null;
  const on = ai.state === 'on';
  return (
    <div className="wall-menu__ai">
      <span>
        AI {ai.used} / {ai.max}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label="AI for phones"
        className="wall-menu__crash-btn"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void api.admin
            .setAi(!on)
            .then(setAi)
            .catch(adminLost)
            .finally(() => setBusy(false));
        }}
      >
        {on ? 'Switch off' : 'Switch on'}
      </button>
    </div>
  );
}

/**
 * Code items that crashed this page last time are paused (sandbox/crashGuard.ts). Names their owners; the button
 * forgets the suspects and reloads, so the code runs (and maybe crashes) again.
 */
function CrashNotice() {
  const { scenes } = useWallData();
  const suspects = useSyncExternalStore(subscribeSuspects, getSuspects);
  const names = useMemo(() => {
    if (!suspects.length) return [];
    const ids = new Set(suspects.map((s) => s.itemId));
    return scenes.filter((ws) => ws.items.some((it) => ids.has(it.id))).map((ws) => ws.scene.nickname);
  }, [scenes, suspects]);
  if (!names.length) return null;
  return (
    <div className="wall-menu__crash" role="status">
      <span>
        Code paused after a crash: <b>{names.join(', ')}</b>
      </span>
      <button
        type="button"
        className="wall-menu__crash-btn"
        onClick={() => {
          clearSuspects();
          location.reload();
        }}
      >
        Run code again
      </button>
    </div>
  );
}
