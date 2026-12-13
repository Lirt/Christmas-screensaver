// Run: npx tsx --test web/src/sync/merge.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Item } from '@shared';
import { applyOps, keepIdentity } from './merge';

const item = (id: string, x = 0): Item => ({
  id, kind: 'sticker', layer: 'middle', z: 0, x, y: 0, w: 10, h: 10, rot: 0, flip: false, effects: [],
  data: { sticker: 'tree' },
});

test('pending ops re-apply on top of server items like the server does', () => {
  const a = item('a'), b = item('b');
  const server = { a, b };
  const out = applyOps(server, [
    { opId: '1', type: 'patch', id: 'a', fields: { x: 5 } },
    { opId: '2', type: 'patch', id: 'a', fields: { rot: 9 } },
    { opId: '3', type: 'delete', id: 'b' },
    { opId: '4', type: 'patch', id: 'b', fields: { x: 1 } }, // delete wins
    { opId: '5', type: 'put', item: item('c', 3) },
    { opId: '6', type: 'put', item: item('gone') }, // tombstoned on the server
  ], new Set(['gone']));
  assert.equal(out.a.x, 5);
  assert.equal(out.a.rot, 9);
  assert.equal(out.b, undefined);
  assert.equal(out.c.x, 3);
  assert.equal(out.gone, undefined);
  assert.equal(server.a.x, 0, 'input not mutated');
  const again = keepIdentity(applyOps(server, [{ opId: '7', type: 'patch', id: 'a', fields: { x: 0 } }]), server);
  assert.equal(again.a, a, 'structurally equal item keeps identity');
  assert.equal(again.b, b);
});
