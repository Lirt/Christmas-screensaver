// Run: npx tsx --test shared/schemas.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ItemPatchSchema, ItemSchema } from './schemas';

const item = { id: 'a', kind: 'sticker', layer: 'front', z: 1, x: 10, y: 10, w: 50, h: 50, rot: 0, flip: false, effects: [], data: { sticker: 'tree' } };

test('tilt is optional and limited to +-70 degrees', () => {
  assert.ok(ItemSchema.safeParse(item).success, 'old items without tilt still parse');
  const tilted = ItemSchema.safeParse({ ...item, tiltX: 70, tiltY: -35.5 });
  assert.ok(tilted.success);
  assert.equal(tilted.data.tiltX, 70);
  assert.ok(!ItemSchema.safeParse({ ...item, tiltX: 71 }).success);
  assert.ok(!ItemSchema.safeParse({ ...item, tiltY: Number.NaN }).success);
  assert.ok(ItemPatchSchema.safeParse({ tiltX: 0, tiltY: 20 }).success);
  assert.ok(!ItemPatchSchema.safeParse({ tiltY: -90 }).success);
});
