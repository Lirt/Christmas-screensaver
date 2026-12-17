import { lazy, Suspense } from 'react';
import { useSession } from './session';
import { JoinScreen } from './join/JoinScreen';
import { watchPinInAddress } from './join/userPin';
import { loadEditor, loadPhoneVote } from './lazy';

// The wall and the dev pages are separate chunks, so phones only download the phone app.
const WallScreen = lazy(() => import('./wall/WallScreen').then((m) => ({ default: m.WallScreen })));
// The editor and the vote layer are chunks too: a new phone shows the join screen first and fetches the editor in the
// background (JoinScreen prefetches it); a returning phone starts fetching it right away.
const EditorScreen = lazy(() => loadEditor().then((m) => ({ default: m.EditorScreen })));
const PhoneVoteLayer = lazy(() => loadPhoneVote().then((m) => ({ default: m.PhoneVoteLayer })));
const DevStage = lazy(() => import('./stage/DevStage').then((m) => ({ default: m.DevStage })));
const DevSandbox = lazy(() => import('./sandbox/DevSandbox').then((m) => ({ default: m.DevSandbox })));
const DevSurprise = lazy(() => import('./surprise/DevSurprise').then((m) => ({ default: m.DevSurprise })));

watchPinInAddress(); // the QR code carries the user PIN in the # part

/**
 * No router library: switch on location.pathname.
 *   /      phone app (join -> editor; voting is a state inside, see vote/)
 *   /wall  admin wall
 */
export function App() {
  const path = location.pathname.replace(/\/+$/, '') || '/';
  if (path === '/wall') return <Lazy><WallScreen /></Lazy>;
  if (path === '/dev/stage') return <Lazy><DevStage /></Lazy>;
  if (path === '/dev/sandbox') return <Lazy><DevSandbox /></Lazy>;
  if (path === '/dev/surprise') return <Lazy><DevSurprise /></Lazy>;
  return <PhoneApp />;
}

function Lazy({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<div className="bg-wall" style={{ position: 'fixed', inset: 0 }} />}>{children}</Suspense>;
}

function PhoneApp() {
  // See web/src/session.ts for the flow. Voting screens overlay the editor (vote/).
  const session = useSession((s) => s.session);
  if (!session || !session.baseId) return <JoinScreen />;
  return (
    <>
      <Suspense fallback={<div className="bg-phone" style={{ position: 'fixed', inset: 0 }} />}>
        <EditorScreen session={session} />
      </Suspense>
      <Suspense fallback={null}>
        <PhoneVoteLayer session={session} />
      </Suspense>
    </>
  );
}
