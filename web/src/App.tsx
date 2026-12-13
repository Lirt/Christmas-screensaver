import { useState } from 'react';
import { JoinScreen } from './join/JoinScreen';
import { EditorScreen } from './editor/EditorScreen';
import { WallScreen } from './wall/WallScreen';

/**
 * No router library: switch on location.pathname.
 *   /      phone app (join -> editor; voting is a state inside, see vote/)
 *   /wall  admin wall
 */
export function App() {
  const path = location.pathname.replace(/\/+$/, '') || '/';
  if (path === '/wall') return <WallScreen />;
  return <PhoneApp />;
}

function PhoneApp() {
  // Placeholder flow; the join/editor agents replace this with the real session store.
  const [screen, setScreen] = useState<'join' | 'editor'>('join');
  return screen === 'join' ? <JoinScreen onDone={() => setScreen('editor')} /> : <EditorScreen />;
}
