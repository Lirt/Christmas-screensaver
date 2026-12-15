// Small shared pieces of the Gizmos tab.

/** Shows the runtime problem of a code/tixy item (status `error: ...` or `paused: ...`). */
export function ItemProblem({ status, what, action }: { status?: string | null; what: string; /** Name of the button that fixes it (shows a hint when given). */ action?: string }) {
  if (!status || status === 'ok') return null;
  const paused = status.startsWith('paused');
  if (!paused && !status.startsWith('error')) return null;
  return (
    <div className="ai-problem" role="alert">
      <b>{paused ? 'Paused' : 'Error'} on {what}</b>
      <code>{status.replace(/^(error|paused):\s*/, '')}</code>
      {action ? <span>{paused ? `Change it and press ${action} to wake it up.` : `Fix it and press ${action}.`}</span> : null}
    </div>
  );
}
