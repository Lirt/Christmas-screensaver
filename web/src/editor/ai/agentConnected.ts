// Kept apart from ConnectSection so the AI button (always on screen) does not pull the lazy AI chunk into the editor.
import { useEffect, useState } from 'react';
import { AGENT_CONNECTED_MS } from '@shared';
import { useScene } from '../../sync';

/** True while an agent called a tool within AGENT_CONNECTED_MS. Re-checks every few seconds. */
export function useAgentConnected(): boolean {
  const { agentAt } = useScene();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 4000);
    return () => clearInterval(t);
  }, []);
  return agentAt != null && now - agentAt < AGENT_CONNECTED_MS;
}
