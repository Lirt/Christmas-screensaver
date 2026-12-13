import { useSession } from './session';
import { JoinScreen } from './join/JoinScreen';
import { EditorScreen } from './editor/EditorScreen';
import { PhoneVoteLayer } from './vote/PhoneVoteLayer';
import { WallScreen } from './wall/WallScreen';
import { DevStage } from './stage/DevStage';
import { DevSandbox } from './sandbox/DevSandbox';
import { DevSurprise } from './surprise/DevSurprise';

/**
 * No router library: switch on location.pathname.
 *   /      phone app (join -> editor; voting is a state inside, see vote/)
 *   /wall  admin wall
 */
export function App() {
  const path = location.pathname.replace(/\/+$/, '') || '/';
  if (path === '/wall') return <WallScreen />;
  if (path === '/dev/stage') return <DevStage />;
  if (path === '/dev/sandbox') return <DevSandbox />;
  if (path === '/dev/surprise') return <DevSurprise />;
  return <PhoneApp />;
}

function PhoneApp() {
  // See web/src/session.ts for the flow. Voting screens overlay the editor (vote/).
  const session = useSession((s) => s.session);
  if (!session || !session.baseId) return <JoinScreen />;
  return (
    <>
      <EditorScreen session={session} />
      <PhoneVoteLayer session={session} />
    </>
  );
}
