// Connect: agent status light, the personal MCP URL, per-agent setup commands (TECH-PLAN §7 "Connect panel commands").
import { useEffect, useState } from 'react';
import { AGENT_CONNECTED_MS } from '@shared';
import { Icon } from '../../ui';
import { useSession } from '../../session';
import { useScene } from '../../sync';
import { useAi, type AgentId } from './aiStore';
import { copyWithToast } from './clipboard';

interface AgentInfo {
  id: AgentId;
  name: string;
  /** Small caption above the text ("Run in a terminal", the file name...). */
  label: string;
  text: (url: string) => string;
  /** What Copy says in the toast. */
  what: string;
  /** Show the text as steps (proportional font) instead of a command. */
  prose?: boolean;
}

export const AGENTS: AgentInfo[] = [
  { id: 'claude-code', name: 'Claude Code', label: 'Run in a terminal', what: 'Command', text: (u) => `claude mcp add --transport http xmas ${u}` },
  { id: 'codex', name: 'Codex', label: 'Run in a terminal', what: 'Command', text: (u) => `codex mcp add xmas --url ${u}` },
  { id: 'gemini', name: 'Gemini CLI', label: 'Run in a terminal', what: 'Command', text: (u) => `gemini mcp add --transport http xmas ${u}` },
  {
    id: 'cursor',
    name: 'Cursor',
    label: 'Put this in ~/.cursor/mcp.json',
    what: 'Config',
    text: (u) => `{"mcpServers":{"xmas":{"url":"${u}"}}}`,
  },
  {
    id: 'vscode',
    name: 'VS Code',
    label: 'Put this in .vscode/mcp.json',
    what: 'Config',
    text: (u) => `{"servers":{"xmas":{"type":"http","url":"${u}"}}}`,
  },
  {
    id: 'claude-app',
    name: 'Claude app',
    label: 'Settings → Connectors → Add custom connector',
    what: 'URL',
    prose: true,
    text: (u) => u,
  },
  {
    id: 'other',
    name: 'Other',
    label: 'Tell any agent that supports MCP',
    what: 'Message',
    prose: true,
    text: (u) => `Connect to the MCP server at ${u} and decorate my Christmas scene.`,
  },
];

export function mcpUrl(key: string | undefined): string {
  return `${location.origin}/mcp/${key ?? '…'}`;
}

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

export function ConnectSection() {
  const key = useSession((s) => s.session?.key);
  const agent = useAi((s) => s.agent);
  const connected = useAgentConnected();
  const url = mcpUrl(key);
  const info = AGENTS.find((a) => a.id === agent) ?? AGENTS[0];
  const text = info.text(url);

  return (
    <div className="ai-sec">
      <div className="ai-status-row" role="status">
        <span className={`ai-light${connected ? ' is-on' : ''}`} aria-hidden="true" />
        <b>{connected ? 'Agent connected' : 'No agent yet'}</b>
        <span className="ai-muted">{connected ? '· it is working on your scene' : '· connect one below'}</span>
      </div>

      <div className="ai-row">
        <div className="ai-url" title={url} data-testid="mcp-url">
          {url}
        </div>
        <button className="ai-copy" onClick={() => void copyWithToast(url, 'Link')} aria-label="Copy the MCP link">
          <Icon name="copy" size={16} /> Copy
        </button>
      </div>

      <div className="ed-chips" role="group" aria-label="Your AI app">
        {AGENTS.map((a) => (
          <button
            key={a.id}
            className={`ed-cat${a.id === agent ? ' is-on' : ''}`}
            aria-pressed={a.id === agent}
            onClick={() => useAi.getState().set({ agent: a.id })}
          >
            {a.name}
          </button>
        ))}
      </div>

      <div className="ai-cmd">
        <div className="ai-cmd-label">{info.label}</div>
        <div className="ai-cmd-box">
          <code className={info.prose ? 'is-prose' : undefined}>{text}</code>
          <button className="ai-copy ai-copy--soft" onClick={() => void copyWithToast(text, info.what)} aria-label={`Copy for ${info.name}`}>
            <Icon name="copy" size={16} /> Copy
          </button>
        </div>
      </div>

      <div className="ai-tip">
        Then ask it: <em>“Draw a reindeer on the left roof.”</em>
      </div>
    </div>
  );
}
