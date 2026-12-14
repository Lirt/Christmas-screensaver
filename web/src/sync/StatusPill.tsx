import type { CSSProperties } from 'react';
import { useSyncStatus } from './hooks';
import type { SyncStatus } from './store';

export interface StatusPillProps {
  nickname: string;
  /** Override (for previews); defaults to the sync store. */
  status?: SyncStatus;
  pendingCount?: number;
  className?: string;
  style?: CSSProperties;
}

const AVATAR_COLORS = ['#D7322A', '#187A43', '#C98F00', '#2C4A70', '#22A45D'];

export function statusText(status: SyncStatus, pendingCount: number): string {
  switch (status) {
    case 'saving':
      return 'Saving…';
    case 'offline':
      return pendingCount > 0
        ? `Offline, ${pendingCount} change${pendingCount === 1 ? '' : 's'} kept on this device`
        : 'Offline';
    case 'paused':
      return 'Editing paused for voting';
    default:
      return 'Saved';
  }
}

const STATUS_COLOR: Record<SyncStatus, string> = {
  saved: '#2E6B3F',
  saving: '#4A5F80',
  offline: '#C42B34',
  paused: '#9A6B00',
};

function avatarColor(nickname: string): string {
  let h = 0;
  for (const c of nickname) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

const DOT_COLOR: Record<SyncStatus, string> = {
  saved: '#22A45D',
  saving: '#FFC531',
  offline: '#D7322A',
  paused: '#C98F00',
};

/** Phones: just the coloured initial circle with a tiny save-status dot (the name and text live in the menu). */
export function StatusAvatar({ nickname, className }: { nickname: string; className?: string }) {
  const { status } = useSyncStatus();
  const initial = (nickname.trim()[0] ?? '?').toUpperCase();
  return (
    <span className={['sync-avatar', className].filter(Boolean).join(' ')} style={{ background: avatarColor(nickname) }} aria-hidden="true">
      {initial}
      <span className={`sync-avatar-dot is-${status}`} style={{ background: DOT_COLOR[status] }} />
    </span>
  );
}

/** Nickname + save status text, shown at the top of the phone menu. */
export function StatusSummary({ nickname }: { nickname: string }) {
  const { status, pendingCount } = useSyncStatus();
  return (
    <div className="ed-menu-head" role="status" aria-live="polite">
      <div className="ed-menu-head-name">{nickname}</div>
      <div className="ed-menu-head-status" style={{ color: STATUS_COLOR[status] }}>
        {statusText(status, pendingCount)}
      </div>
    </div>
  );
}

/** The editor's top-left corner pill: avatar initial, nickname, save status (PhonePortrait.dc.html). */
export function StatusPill({ nickname, status, pendingCount, className, style }: StatusPillProps) {
  const live = useSyncStatus();
  const st = status ?? live.status;
  const n = pendingCount ?? live.pendingCount;
  const initial = (nickname.trim()[0] ?? '?').toUpperCase();
  let h = 0;
  for (const c of nickname) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return (
    <div className={['sync-pill', className].filter(Boolean).join(' ')} style={style} role="status" aria-live="polite">
      <div className="sync-pill-avatar" style={{ background: AVATAR_COLORS[h % AVATAR_COLORS.length] }} aria-hidden="true">
        {initial}
      </div>
      <div className="sync-pill-text">
        <div className="sync-pill-name">{nickname}</div>
        <div className="sync-pill-status" style={{ color: STATUS_COLOR[st] }}>
          {st === 'offline' || st === 'paused' ? <span className="sync-pill-dot" style={{ background: STATUS_COLOR[st] }} /> : null}
          {statusText(st, n)}
        </div>
      </div>
      <style>{PILL_CSS}</style>
    </div>
  );
}

const PILL_CSS = `
.sync-pill{display:inline-flex;align-items:center;gap:6px;background:#fff;border-radius:999px;padding:6px 12px 6px 6px;box-shadow:0 3px 0 #8CC8EA;color:#17325C;max-width:100%;min-width:0}
.sync-pill-avatar{flex:none;width:30px;height:30px;border-radius:999px;color:#fff;font-family:var(--font-head);font-size:15px;display:flex;align-items:center;justify-content:center}
.sync-pill-text{display:flex;flex-direction:column;line-height:1.1;min-width:0}
.sync-pill-name{font-size:14px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sync-pill-status{font-size:11px;font-weight:700;display:flex;align-items:center;gap:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sync-pill-dot{flex:none;width:7px;height:7px;border-radius:999px}
`;
