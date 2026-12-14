// Pure op application, mirroring the server rules (docs/spec/architecture.md):
//   put = create or replace; patch merges field by field; put/patch on a deleted item is ignored; delete wins.
import type { Item, Op } from '@shared';

export type ItemMap = Record<string, Item>;

/**
 * Applies ops on top of `base` and returns a new map. Items not touched by any op keep their identity.
 * `deleted` holds ids known to be tombstoned on the server (a put/patch for them is ignored).
 */
export function applyOps(base: ItemMap, ops: readonly Op[], deleted?: ReadonlySet<string>): ItemMap {
  if (ops.length === 0) return base;
  const out: ItemMap = { ...base };
  const gone = new Set<string>();
  for (const op of ops) {
    if (op.type === 'delete') {
      delete out[op.id];
      gone.add(op.id);
    } else if (op.type === 'put') {
      const id = op.item.id;
      if (gone.has(id) || deleted?.has(id)) continue;
      out[id] = op.item;
    } else {
      if (gone.has(op.id) || deleted?.has(op.id)) continue;
      const cur = out[op.id];
      if (!cur) continue;
      out[op.id] = { ...cur, ...op.fields } as Item;
    }
  }
  return out;
}

/** Keeps the previous object for items that are structurally equal, so memoised item views don't re-render. */
export function keepIdentity(next: ItemMap, prev: ItemMap): ItemMap {
  let changed = false;
  const out: ItemMap = {};
  for (const id in next) {
    const n = next[id];
    const p = prev[id];
    if (p && p !== n && sameJson(p, n)) {
      out[id] = p;
      changed = true;
    } else out[id] = n;
  }
  return changed ? out : next;
}

function sameJson(a: unknown, b: unknown): boolean {
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

/** Items sorted back to front: by layer order, then z. */
export function sortItems(map: ItemMap, layerOrder: readonly string[]): Item[] {
  return Object.values(map).sort(
    (a, b) => layerOrder.indexOf(a.layer) - layerOrder.indexOf(b.layer) || a.z - b.z || (a.id < b.id ? -1 : 1),
  );
}
