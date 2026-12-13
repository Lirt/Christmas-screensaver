// Results podium: 3rd, then 2nd, then 1st rise one after the other, every scene playing live (Stage full).
import { useEffect, useMemo, useState } from 'react';
import type { ResultRow, WallScene } from '@shared';
import { Stage } from '../../stage';
import { ToyButton } from '../../ui';
import { RANKS } from '../ranks';
import { useAdminVote } from './useAdminVote';
import './wall-vote.css';

const MAX_PER_PLACE = 4;
const STEP_MS = 2400;
const LAST_PAUSE_MS = 1000;

interface Group {
  place: 1 | 2 | 3;
  rows: ResultRow[];
  more: number;
}

/** Places 1..3 that exist (a shared 1st leaves no 2nd), zero-point scenes never stand on the podium. */
export function podiumGroups(rows: ResultRow[]): Group[] {
  const out: Group[] = [];
  for (const place of [1, 2, 3] as const) {
    const all = rows.filter((r) => r.place === place && r.points > 0);
    if (all.length) out.push({ place, rows: all.slice(0, MAX_PER_PLACE), more: all.length - MAX_PER_PLACE });
  }
  return out;
}

const CONFETTI = ['#ffc531', '#d7322a', '#22a45d', '#ffffff', '#6cb8f5', '#e59a5c'];

/**
 * Renders nothing unless voting is 'revealed' and the podium is not hidden.
 * `scenes` = the wall feed's scenes by id (`useWallData().feed.scenes`), where the live items come from.
 */
export function ResultsPodium({ scenes }: { scenes: Record<string, WallScene> }) {
  const vote = useAdminVote();
  const [shown, setShown] = useState(0); // how many groups (from the lowest place) are revealed
  const [run, setRun] = useState(0); // bump to replay
  const groups = useMemo(() => (vote.results ? podiumGroups(vote.results.rows) : []), [vote.results]);
  const visible = vote.state === 'revealed' && !vote.podiumHidden && !!vote.results;
  const n = groups.length;

  useEffect(() => {
    if (!visible) return;
    setShown(0);
    const timers: ReturnType<typeof setTimeout>[] = [];
    let at = 700;
    for (let i = 1; i <= n; i++) {
      timers.push(setTimeout(() => setShown(i), at));
      at += i === n - 1 ? STEP_MS + LAST_PAUSE_MS : STEP_MS;
    }
    return () => timers.forEach(clearTimeout);
  }, [visible, n, run]);

  if (!visible) return null;

  // reveal order: highest place number first (3rd, 2nd, 1st)
  const order = [...groups].sort((a, b) => b.place - a.place);
  const revealed = new Set(order.slice(0, shown).map((g) => g.place));
  const tiles = groups.reduce((t, g) => t + g.rows.length + (g.more > 0 ? 1 : 0), 0) || 1;
  const arranged = [2, 1, 3].map((p) => groups.find((g) => g.place === p)).filter((g): g is Group => !!g);
  const done = shown >= n;

  return (
    <div className="wv wv-results bg-wall" role="dialog" aria-label="Results">
      <h1 className="wv-title wv-title--sm">{n === 0 ? 'No ballots yet' : done ? 'Congratulations!' : 'And the winners are...'}</h1>
      {n === 0 ? (
        <p className="wv-lead">Nobody voted. Reopen editing, or open voting again.</p>
      ) : (
        <div className="wv-pod" style={{ '--n': tiles } as React.CSSProperties}>
          {arranged.map((g) => {
            const rank = RANKS[g.place - 1];
            const on = revealed.has(g.place);
            return (
              <div key={g.place} className={`wv-col wv-col--${g.place}${on ? ' is-on' : ''}`}>
                <div className="wv-col__tiles">
                  {g.rows.map((r) => {
                    const ws = scenes[r.sceneId];
                    return (
                      <div key={r.sceneId} className="wv-tile">
                        <div className="wv-tile__card" style={{ borderColor: rank.color, boxShadow: `0 calc(6 * var(--u, 1px)) 0 ${rank.shadow}` }}>
                          <div className="wv-tile__stage">
                            {ws && on ? <Stage baseId={ws.scene.baseId} items={ws.items} mode="full" /> : null}
                          </div>
                        </div>
                        <div className="wv-tile__name">{r.nickname}</div>
                        <div className="wv-tile__pts">
                          {r.points} pt{r.points === 1 ? '' : 's'}
                        </div>
                      </div>
                    );
                  })}
                  {g.more > 0 && <div className="wv-more">+{g.more} more</div>}
                </div>
                <div className="wv-step" style={{ background: rank.color, boxShadow: `inset calc(-12 * var(--u, 1px)) 0 0 ${rank.shadow}` }}>
                  <span className="wv-step__n">{g.place}</span>
                  <span className="wv-step__lab">{g.place === 1 ? (g.rows.length + g.more > 1 ? 'Shared 1st' : 'Winner') : rank.label}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {done && n > 0 && revealed.has(1) && (
        <div className="wv-confetti" aria-hidden="true" key={run}>
          {Array.from({ length: 36 }, (_, i) => (
            <i
              key={i}
              style={{
                left: `${(i * 97) % 100}%`,
                background: CONFETTI[i % CONFETTI.length],
                animationDelay: `${((i * 37) % 100) / 60}s`,
                animationDuration: `${3 + ((i * 13) % 20) / 10}s`,
              }}
            />
          ))}
        </div>
      )}
      <div className="wv-actions wv-actions--bottom">
        <ToyButton variant="white" onWall onClick={vote.hidePodium}>
          Back to the wall
        </ToyButton>
        <ToyButton variant="white" onWall onClick={() => setRun((x) => x + 1)}>
          Replay
        </ToyButton>
        <ToyButton variant="yellow" disabled={vote.busy} onClick={() => void vote.close()}>
          Reopen editing
        </ToyButton>
      </div>
      {vote.error && <div className="wv-error">{vote.error}</div>}
    </div>
  );
}
