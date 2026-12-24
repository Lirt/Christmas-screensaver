// Sticker library (content/stickers/stickers.json), sticker aspect ratios, and display names for items.
import { useEffect, useState } from 'react';
import { STICKERS_URL, stickerUrl, type Item, type Layer, type Sticker } from '@shared';
import { stillSrc } from '../stage/svgInfo';

let cache: Sticker[] | null = null;
let loading: Promise<Sticker[]> | null = null;

export function loadStickers(): Promise<Sticker[]> {
  if (cache) return Promise.resolve(cache);
  if (!loading) {
    // no-cache: ask the server every time (a 304 when nothing changed). The file may be cached for an hour, and new
    // stickers would stay invisible on phones that already have the old list.
    loading = fetch(STICKERS_URL, { cache: 'no-cache' })
      .then((r) => {
        if (!r.ok) throw new Error(`stickers.json: HTTP ${r.status}`);
        return r.json() as Promise<Sticker[]>;
      })
      .then((list) => {
        cache = Array.isArray(list) ? list : [];
        return cache;
      })
      .catch((e) => {
        loading = null;
        throw e;
      });
  }
  return loading;
}

/** The sticker library, or null while loading. */
export function useStickers(): Sticker[] | null {
  const [list, setList] = useState<Sticker[] | null>(cache);
  useEffect(() => {
    if (list) return;
    let alive = true;
    loadStickers()
      .then((l) => alive && setList(l))
      .catch((e) => console.warn('[editor] could not load stickers', e));
    return () => {
      alive = false;
    };
  }, [list]);
  return list;
}

// ---------- warming the static thumbnails ----------

const warm: HTMLImageElement[] = [];
let warming = false;

/**
 * Fetch and decode every sticker's static thumbnail once, in idle time, and keep the <img> objects alive.
 * An SVG in an <img> is parsed into its own document on the main thread; if the picture is not held anywhere the
 * browser drops it and the Add tab pays for the parse again on the next category switch / tab visit.
 */
export function warmStickerThumbs(list: Sticker[]) {
  if (warming || !list.length) return;
  warming = true;
  const idle = (cb: () => void) => {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(cb, { timeout: 1500 });
    else setTimeout(cb, 60);
  };
  let i = 0;
  const step = () => {
    for (const end = Math.min(i + 6, list.length); i < end; i++) {
      const img = new Image();
      img.decoding = 'async';
      img.src = stillSrc(stickerUrl(list[i].id));
      img.decode().catch(() => {});
      warm.push(img);
    }
    if (i < list.length) idle(step);
  };
  idle(step);
}

function stickerById(id: string): Sticker | undefined {
  return cache?.find((s) => s.id === id);
}

// ---------- aspect ratios (h / w) ----------

const ratios = new Map<string, number>();

/** Record the ratio from a loaded <img> of the sticker (the Add tab grid does this for free). */
export function noteStickerRatio(id: string, img: HTMLImageElement) {
  if (img.naturalWidth > 0 && img.naturalHeight > 0) ratios.set(id, img.naturalHeight / img.naturalWidth);
}

/** h / w of a sticker's SVG: from the cache, a loaded image, or its viewBox. Falls back to 1. */
export async function stickerRatio(id: string): Promise<number> {
  const known = ratios.get(id);
  if (known) return known;
  const url = stickerUrl(id);
  const fromImg = await new Promise<number | null>((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img.naturalWidth > 0 && img.naturalHeight > 0 ? img.naturalHeight / img.naturalWidth : null);
    img.onerror = () => resolve(null);
    img.src = url;
  });
  if (fromImg) {
    ratios.set(id, fromImg);
    return fromImg;
  }
  try {
    const text = await (await fetch(url)).text();
    const m = /viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(text);
    if (m && Number(m[1]) > 0) {
      const r = Number(m[2]) / Number(m[1]);
      ratios.set(id, r);
      return r;
    }
  } catch {
    /* fall through */
  }
  return 1;
}

// ---------- names ----------

const BRUSH_NAMES: Record<string, string> = { snow: 'Snow', grass: 'Grass', neon: 'Neon', garland: 'Garland', poop: 'Poop', ice: 'Ice', sand: 'Sand', gravel: 'Gravel', rock: 'Rock' };
const LIGHTS_NAMES: Record<string, string> = { fairy: 'Fairy lights', led: 'LED lights' };
const KIND_NAMES: Record<Item['kind'], string> = {
  sticker: 'Sticker',
  svg: 'Picture',
  brush: 'Brush stroke',
  lights: 'Light string',
  sketch: 'Sketch',
  code: 'Code',
  tixy: 'Tixy',
  image: 'Image',
};

/** Human name for an item (Edit tab, Layers tab, My creations). */
export function itemName(item: Item): string {
  switch (item.kind) {
    case 'sticker':
      return stickerById(item.data.sticker)?.name ?? item.data.sticker;
    case 'svg':
    case 'code':
    case 'tixy':
      return item.data.name || KIND_NAMES[item.kind];
    case 'image':
      return item.data.name || KIND_NAMES.image;
    case 'brush':
      return `${BRUSH_NAMES[item.data.brush] ?? 'Brush'} brush`;
    case 'lights':
      return LIGHTS_NAMES[item.data.style ?? ''] ?? KIND_NAMES.lights;
    default:
      return KIND_NAMES[item.kind] ?? 'Item';
  }
}

export const LAYER_NAMES: Record<Layer, string> = { sky: 'Sky', back: 'Back', middle: 'Middle', front: 'Front' };
