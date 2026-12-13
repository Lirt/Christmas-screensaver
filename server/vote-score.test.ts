// Run: npx tsx --test server/vote-score.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreBallots } from './vote-score';

const cands = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ sceneId: id, nickname: id.toUpperCase() }));

test('tie-breaker: points, then 1sts, then 2nds, otherwise a shared place; hidden/unknown ids do not count', () => {
  const rows = scoreBallots(cands, [
    { first: 'a', second: 'b', third: 'c' }, // a3 b2 c1
    { first: 'b', second: 'a', third: 'd' }, // b3 a2 d1
    { first: 'c', second: 'd' }, // c3 d2
    { first: 'x-hidden', second: 'e', third: 'e' }, // hidden counts nothing; e once (2 pts), not twice
  ]);
  const by = Object.fromEntries(rows.map((r) => [r.sceneId, r]));
  // a = 5 (1 first), b = 5 (1 first, 1 second), c = 4, d = 3, e = 2
  assert.deepEqual(rows.map((r) => r.sceneId), ['a', 'b', 'c', 'd', 'e']);
  assert.equal(by.a.points, 5);
  assert.equal(by.b.points, 5);
  assert.equal(by.a.place, 1);
  assert.equal(by.b.place, 1, 'same points, same 1sts and 2nds: shared 1st place');
  assert.equal(by.c.place, 3, 'competition ranking skips place 2');
  assert.equal(by.e.points, 2);

  // more 1st places wins the tie: a (3+1 = 4: one 1st, one 3rd) vs b (2+2 = 4: two 2nds)
  const t = scoreBallots(cands, [
    { first: 'a', second: 'b' },
    { first: 'c', second: 'b', third: 'a' },
  ]);
  const a = t.find((r) => r.sceneId === 'a')!;
  const b = t.find((r) => r.sceneId === 'b')!;
  assert.equal(a.points, 4);
  assert.equal(b.points, 4);
  assert.ok(a.place < b.place, 'more 1sts beats more 2nds at equal points');
});
