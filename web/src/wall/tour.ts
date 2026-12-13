import type { WallScene } from '@shared';

/**
 * Which scene is next in the auto-tour: scenes that changed since they were last shown go first (newest change
 * first), then the one that was shown longest ago (round-robin; oldest scene first on ties). Never the same scene
 * twice in a row unless it is the only one. Returns null when there is nothing to show.
 */
export function pickNext(
  eligible: WallScene[],
  lastShown: Record<string, number>,
  updatedAt: Record<string, number>,
  currentId: string | null,
): string | null {
  const pool = eligible.length > 1 ? eligible.filter((w) => w.scene.id !== currentId) : eligible;
  if (pool.length === 0) return null;
  const fresh = pool
    .filter((w) => (updatedAt[w.scene.id] ?? 0) > (lastShown[w.scene.id] ?? 0))
    .sort((a, b) => (updatedAt[b.scene.id] ?? 0) - (updatedAt[a.scene.id] ?? 0));
  if (fresh[0]) return fresh[0].scene.id;
  const rest = [...pool].sort(
    (a, b) => (lastShown[a.scene.id] ?? 0) - (lastShown[b.scene.id] ?? 0) || a.scene.createdAt - b.scene.createdAt,
  );
  return rest[0]!.scene.id;
}
