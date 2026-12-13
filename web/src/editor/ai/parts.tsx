// Small shared pieces of the AI & code tab.

/** Shows the runtime problem of a selected code/tixy item (status `error: ...` or `paused: ...`). */
export function ItemProblem({ status, what }: { status?: string | null; what: string }) {
  if (!status || status === 'ok') return null;
  const paused = status.startsWith('paused');
  if (!paused && !status.startsWith('error')) return null;
  return (
    <div className="ai-problem" role="alert">
      <b>{paused ? 'Paused' : 'Error'} on {what}</b>
      <code>{status.replace(/^(error|paused):\s*/, '')}</code>
      <span>{paused ? 'Change it and press Update selected to wake it up.' : 'Fix it and press Update selected.'}</span>
    </div>
  );
}
