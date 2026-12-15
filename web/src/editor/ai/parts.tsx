// Small shared pieces of the Gizmos tab and the Edit tab's Tixy / Code sub-tab.

/** Shows the runtime problem of a code/tixy item (status `error: ...` or `paused: ...`). */
export function ItemProblem({
  status,
  what,
  hint,
  fix,
}: {
  status?: string | null;
  what: string;
  /** How to fix it (a line under the message). */
  hint?: string;
  /** A button that leads to where it can be fixed (the Edit tab's Tixy / Code sub-tab). */
  fix?: { label: string; onClick: () => void };
}) {
  if (!status || status === 'ok') return null;
  const paused = status.startsWith('paused');
  if (!paused && !status.startsWith('error')) return null;
  return (
    <div className="ai-problem" role="alert">
      <b>
        {paused ? 'Paused' : 'Error'} on {what}
      </b>
      <code>{status.replace(/^(error|paused):\s*/, '')}</code>
      {hint ? <span>{hint}</span> : null}
      {fix ? (
        <button className="ai-soft ai-problem-fix" onClick={fix.onClick} data-testid="item-problem-fix">
          {fix.label}
        </button>
      ) : null}
    </div>
  );
}
