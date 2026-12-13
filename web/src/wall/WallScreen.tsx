import { useEffect, useState } from 'react';
import { api } from '../sync';
import { useWallUnit } from './hooks';
import { PinScreen } from './PinScreen';
import { Wall } from './Wall';
import { useWallStore } from './wallStore';
import './wall.css';

type Auth = 'checking' | 'pin' | 'wall';

/**
 * /wall: PIN screen until `GET /api/admin/me` says admin, then the wall (TECH-PLAN §10).
 * `onOpenVoting` is the hook point for the "Open voting" button (see wallActions.ts).
 */
export function WallScreen({ onOpenVoting }: { onOpenVoting?: () => void }) {
  const [auth, setAuth] = useState<Auth>('checking');
  const authLost = useWallStore((s) => s.authLost);
  const u = useWallUnit();

  useEffect(() => {
    let dead = false;
    const check = () =>
      api.admin
        .me()
        .then((r) => !dead && setAuth(r.admin ? 'wall' : 'pin'))
        .catch(() => {
          if (!dead) setTimeout(check, 2000); // server not reachable yet: keep trying
        });
    void check();
    return () => {
      dead = true;
    };
  }, []);

  useEffect(() => {
    if (authLost) {
      useWallStore.setState({ authLost: false });
      setAuth('pin');
    }
  }, [authLost]);

  if (auth === 'wall') return <Wall onOpenVoting={onOpenVoting} />;
  return (
    <main className="wall-frame" style={{ '--u': `${u}px` } as React.CSSProperties}>
      {auth === 'pin' ? <PinScreen onDone={() => setAuth('wall')} /> : null}
    </main>
  );
}
