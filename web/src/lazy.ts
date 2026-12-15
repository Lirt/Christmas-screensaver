// Code splitting helpers. The phone app loads in three steps: the entry chunk (join screen, shared code), then the editor
// chunk (EditorScreen, tabs), then the AI / Gizmos chunk (examples, code and tixy editors, the AI dialog). Each later
// step is prefetched once the page is idle, so opening it never waits for the network on a normal connection.
// Chunk loaders live here so `lazy()` and the prefetch share one import() (the browser fetches each file once).

export const loadEditor = () => import('./editor/EditorScreen');
export const loadPhoneVote = () => import('./vote/PhoneVoteLayer');

/** True when the user asked the browser to save data: skip speculative downloads then. */
function saveData(): boolean {
  return Boolean((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData);
}

/**
 * Run `load` (an import()) when the browser is idle, at least `delayMs` after the call. Errors are ignored (the chunk is
 * then fetched on demand, as without prefetch). Returns a cancel function.
 */
export function prefetchWhenIdle(load: () => Promise<unknown>, delayMs = 0): () => void {
  if (saveData()) return () => {};
  let idle = 0;
  const run = () => {
    const ric = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    if (ric) idle = ric(() => void load().catch(() => {}), { timeout: 4000 });
    else void load().catch(() => {});
  };
  const t = setTimeout(run, delayMs);
  return () => {
    clearTimeout(t);
    if (idle) (window as Window & { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback?.(idle);
  };
}
