// Loads base scenes and stickers from content/ for the MCP tools and the prompt endpoint.
// Cheap and robust: every call stats the file and re-reads it only when its mtime changed; missing or broken
// files give empty results instead of errors. Set XMAS_CONTENT_DIR to point at another content tree (tests).
import fs from 'node:fs';
import path from 'node:path';
import { LAYERS } from '@shared';
import type { Anchor, BaseScene, Layer, Sticker } from '@shared';
import { CONTENT_DIR } from './config';

const dir = () => (process.env.XMAS_CONTENT_DIR ? path.resolve(process.env.XMAS_CONTENT_DIR) : CONTENT_DIR);

interface Cached<T> { mtime: number; size: number; value: T }
const cache = new Map<string, Cached<unknown>>();

/** Reads and parses `file` with an mtime cache. Returns `fallback` if the file is missing or unreadable. */
function load<T>(file: string, parse: (text: string) => T, fallback: T): T {
  let st: fs.Stats;
  try {
    st = fs.statSync(file);
  } catch {
    cache.delete(file);
    return fallback;
  }
  const hit = cache.get(file) as Cached<T> | undefined;
  if (hit && hit.mtime === st.mtimeMs && hit.size === st.size) return hit.value;
  let value: T;
  try {
    value = parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    console.warn(`[content] cannot read ${file}: ${(e as Error).message}`);
    value = fallback;
  }
  cache.set(file, { mtime: st.mtimeMs, size: st.size, value });
  return value;
}

const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

function cleanAnchor(a: Partial<Anchor> | null | undefined): Anchor | null {
  if (!a || typeof a.name !== 'string' || !a.name) return null;
  const layer: Layer = LAYERS.includes(a.layer as Layer) ? (a.layer as Layer) : 'middle';
  return {
    name: a.name,
    kind: a.kind === 'surface' ? 'surface' : 'area',
    x: num(a.x, 960),
    y: num(a.y, 540),
    w: num(a.w, 0),
    h: num(a.h, 0),
    layer,
    ...(typeof a.note === 'string' ? { note: a.note } : {}),
  };
}

const BASE_ID_RE = /^[a-z0-9-]{1,32}$/;

/** A base scene by id, or undefined if there is no (valid) base.json for it. */
export function getBase(id: string | null | undefined): BaseScene | undefined {
  if (!id || !BASE_ID_RE.test(id)) return undefined;
  return load<BaseScene | undefined>(
    path.join(dir(), 'bases', id, 'base.json'),
    (text) => {
      const j = JSON.parse(text) as Partial<BaseScene>;
      return {
        id: typeof j.id === 'string' ? j.id : id,
        name: typeof j.name === 'string' ? j.name : id,
        description: typeof j.description === 'string' ? j.description : '',
        palette: Array.isArray(j.palette) ? j.palette.filter((c): c is string => typeof c === 'string') : [],
        anchors: Array.isArray(j.anchors) ? j.anchors.map(cleanAnchor).filter((a): a is Anchor => a !== null) : [],
      };
    },
    undefined,
  );
}

/** All base scenes (from bases/index.json, else from the sub-directories). */
export function listBases(): BaseScene[] {
  const index = load<{ id: string }[]>(
    path.join(dir(), 'bases', 'index.json'),
    (text) => {
      const j = JSON.parse(text) as unknown;
      return Array.isArray(j) ? j.map((b) => ({ id: typeof b === 'string' ? b : String((b as { id?: unknown })?.id ?? '') })) : [];
    },
    [],
  );
  let ids = index.map((b) => b.id);
  if (!ids.length) {
    try {
      ids = fs.readdirSync(path.join(dir(), 'bases'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
    } catch {
      ids = [];
    }
  }
  return ids.map((id) => getBase(id)).filter((b): b is BaseScene => b !== undefined);
}

/** The sticker library (content/stickers/stickers.json). */
export function listStickers(): Sticker[] {
  return load<Sticker[]>(
    path.join(dir(), 'stickers', 'stickers.json'),
    (text) => {
      const j = JSON.parse(text) as unknown;
      if (!Array.isArray(j)) return [];
      return j
        .filter((s): s is Sticker => !!s && typeof (s as Sticker).id === 'string')
        .map((s) => ({
          id: s.id,
          name: typeof s.name === 'string' ? s.name : s.id,
          tags: Array.isArray(s.tags) ? s.tags.filter((t): t is string => typeof t === 'string') : [],
          category: s.category,
          defaultWidth: num(s.defaultWidth, 120),
        }));
    },
    [],
  );
}

export function getSticker(id: string): Sticker | undefined {
  const n = id.trim().toLowerCase();
  return listStickers().find((s) => s.id.toLowerCase() === n);
}

/** Case-insensitive search in id, name, tags and category. Empty query returns everything. */
export function searchStickers(query?: string): Sticker[] {
  const all = listStickers();
  const words = (query ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return all;
  return all.filter((s) => {
    const hay = [s.id, s.name, s.category, ...s.tags].join(' ').toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

/** Aspect ratio (width / height) from an SVG's viewBox, else its width/height attributes, else null. */
export function svgAspect(svgText: string): number | null {
  const open = /<svg\b[^>]*>/i.exec(svgText)?.[0];
  if (!open) return null;
  const vb = /\sviewBox\s*=\s*["']\s*([-\d.eE+]+)[\s,]+([-\d.eE+]+)[\s,]+([-\d.eE+]+)[\s,]+([-\d.eE+]+)\s*["']/i.exec(open);
  if (vb) {
    const w = Number(vb[3]);
    const h = Number(vb[4]);
    if (w > 0 && h > 0) return w / h;
  }
  const wm = /\swidth\s*=\s*["']\s*([\d.]+)(?:px)?\s*["']/i.exec(open);
  const hm = /\sheight\s*=\s*["']\s*([\d.]+)(?:px)?\s*["']/i.exec(open);
  if (wm && hm && Number(wm[1]) > 0 && Number(hm[1]) > 0) return Number(wm[1]) / Number(hm[1]);
  return null;
}

/** width / height of a library sticker (1 if the file is missing or has no usable viewBox). */
export function stickerAspect(id: string): number {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return 1;
  return load<number>(path.join(dir(), 'stickers', `${id}.svg`), (t) => svgAspect(t) ?? 1, 1);
}
