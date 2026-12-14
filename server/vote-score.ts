// Pure scoring for the vote (docs/spec/product.md): 3/2/1 points, tie-breaker = total points, then more 1st places,
// then more 2nd places, otherwise a shared place. No database access here, so it is easy to test.
import type { Ballot, ResultRow } from '@shared';

export interface ScoreCandidate { sceneId: string; nickname: string }

/**
 * Score `ballots` for `candidates` (the visible scenes with a base). Ballot entries that point at anything that is not
 * a candidate (hidden scenes, unknown ids) simply do not count; a scene is never counted twice within one ballot.
 * Returns every candidate, best first. Tied rows share a place (1, 1, 3, ...): "competition ranking".
 */
export function scoreBallots(candidates: ScoreCandidate[], ballots: Ballot[]): ResultRow[] {
  const rows = new Map<string, ResultRow>();
  for (const c of candidates) {
    rows.set(c.sceneId, { sceneId: c.sceneId, nickname: c.nickname, points: 0, firsts: 0, seconds: 0, thirds: 0, place: 0 });
  }
  for (const b of ballots) {
    const seen = new Set<string>();
    ([['first', 3], ['second', 2], ['third', 1]] as const).forEach(([slot, pts]) => {
      const id = b[slot];
      const row = id ? rows.get(id) : undefined;
      if (!id || !row || seen.has(id)) return;
      seen.add(id);
      row.points += pts;
      if (pts === 3) row.firsts++;
      else if (pts === 2) row.seconds++;
      else row.thirds++;
    });
  }
  const sorted = [...rows.values()].sort(
    (a, b) => b.points - a.points || b.firsts - a.firsts || b.seconds - a.seconds || a.nickname.localeCompare(b.nickname),
  );
  const same = (a: ResultRow, b: ResultRow) => a.points === b.points && a.firsts === b.firsts && a.seconds === b.seconds;
  sorted.forEach((r, i) => {
    r.place = i > 0 && same(sorted[i - 1], r) ? sorted[i - 1].place : i + 1;
  });
  return sorted;
}
