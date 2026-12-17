// Generations of the built-in AI (docs/spec/architecture.md "Built-in AI"), outside the components: a wish keeps
// running and its result waits while the user is in another tab. One slot per place that can ask:
//   'tixy' / 'code'            the Gizmos drafts
//   'sketch:<id>' 'item:<id>'  a magic-pen sketch, a tixy or code item in the scene
import { create } from 'zustand';
import { AI_POLL_MS, AI_TIMEOUT_MS, MAX_STATUS_CHARS, type AiRequest, type AiResult } from '@shared';
import { ApiError, api, useSceneStore } from '../../sync';

export interface Gen {
  /** What is in the text box (sketches keep theirs in the item). */
  prompt: string;
  startedAt: number | null;
  result: AiResult | null;
  error: string | null;
}
const EMPTY: Gen = { prompt: '', startedAt: null, result: null, error: null };

const useGens = create<{ slots: Record<string, Gen> }>()(() => ({ slots: {} }));

export const useGen = (slot: string): Gen => useGens((s) => s.slots[slot] ?? EMPTY);

export function setGen(slot: string, p: Partial<Gen>): void {
  useGens.setState((s) => ({ slots: { ...s.slots, [slot]: { ...(s.slots[slot] ?? EMPTY), ...p } } }));
}

/** A preview or item status as the `problem` of a wish: only real problems, short enough for the server. */
export const problemOf = (status: string | null | undefined) => (status && status !== 'ok' ? status.slice(0, MAX_STATUS_CHARS) : undefined);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Asks the AI. The answer lands in the slot as `result` or `error` (a sentence for the user). */
export async function startGen(slot: string, req: AiRequest): Promise<void> {
  const { sceneId, key } = useSceneStore.getState();
  if (!sceneId || !key || useGens.getState().slots[slot]?.startedAt != null) return;
  const startedAt = Date.now();
  setGen(slot, { startedAt, result: null, error: null });
  const end = (p: Partial<Gen>) => setGen(slot, { startedAt: null, ...p });
  try {
    const { jobId, ai } = await api.aiStart(sceneId, key, req);
    if (useSceneStore.getState().sceneId === sceneId) useSceneStore.setState({ ai });
    // The server gives up after AI_TIMEOUT_MS; a little more covers a phone that was asleep or offline for a moment.
    let lastSeen = Date.now();
    for (;;) {
      await sleep(AI_POLL_MS);
      if (useSceneStore.getState().sceneId !== sceneId) return end({}); // logged out or another scene
      try {
        const job = await api.aiJob(sceneId, key, jobId);
        lastSeen = Date.now();
        if (job.status === 'done') return end({ result: job.result });
        if (job.status === 'error') return end({ error: job.error });
      } catch (e) {
        const gone = e instanceof ApiError && !e.isNetwork && e.status < 500;
        if (gone || Date.now() - lastSeen > AI_TIMEOUT_MS) throw e;
      }
    }
  } catch (e) {
    const err = e instanceof ApiError ? e : null;
    end({ error: err && !err.isNetwork && err.status < 500 ? err.message : err?.code === 'ai_off' ? err.message : "Can't reach the server. Try again." });
  }
}
