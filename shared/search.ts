// Sticker search shared by the Add tab and the MCP server: case- and diacritics-insensitive ("cert" finds "čert",
// "Darcek" finds "darček"), over id, name, category, English tags and Slovak words (`sk`).
import type { Sticker } from './anchors';

/** Lowercase and strip diacritics: "Čertík" -> "certik". */
export function foldText(s: string): string {
  return s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

const hayCache = new WeakMap<Sticker, string>();

function haystack(s: Sticker): string {
  let h = hayCache.get(s);
  if (h === undefined) {
    h = foldText([s.id, s.name, s.category, ...(s.tags ?? []), ...(s.sk ?? [])].join(' \u0000 '));
    hayCache.set(s, h);
  }
  return h;
}

/** True if every word of `query` occurs somewhere in the sticker's searchable text. An empty query matches all. */
export function stickerMatches(s: Sticker, query: string): boolean {
  const words = foldText(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const h = haystack(s);
  return words.every((w) => h.includes(w));
}
