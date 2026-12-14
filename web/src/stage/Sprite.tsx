// Low-resolution sprites for the soft parts of drawn items (light halos, neon glow).
//
// Why: a big soft glow drawn as SVG (hundreds of radial gradients, feGaussianBlur) is re-rasterised at full device
// resolution every time anything over it repaints, on every zoom step and for every newly exposed tile while panning.
// Blurry content looks the same at a fraction of the resolution, so it is drawn once into a small canvas (half a stage
// px per canvas px), encoded to a PNG blob and shown as an <img> scaled up by the GPU. An image whose opacity animates
// (twinkle) is faded by the compositor: no style, paint or raster work per frame on the main thread. Images rather
// than live canvases: cheap to commit, shared by every stage showing the same item (cache below), and WebKit can put a
// plain image straight into a layer without a backing store.
import { useEffect, useRef, useState, type CSSProperties } from 'react';

/** Canvas px per item px: 0.5 is plenty for a glow; wall tiles are small, so a quarter. */
export const SPRITE_RES = 0.5;
export const SPRITE_RES_LITE = 0.25;
/** Max sprite side (px). Very large items get a coarser sprite instead of a huge one. */
const MAX_SIDE = 1400;
/** How long an unused sprite stays cached (remounts, the same scene in another stage), and how many at most. */
const KEEP_MS = 15000;
const KEEP_MAX = 40;
/** A changing picture (e.g. the live preview while drawing lights) is redrawn at most this often. */
const UPDATE_MS = 120;

/**
 * Where an SVG drawn with viewBox 0 0 vw vh, preserveAspectRatio meet, inside a w x h box puts its viewBox origin and
 * how big one viewBox unit is (`u`, item px). `pad` (viewBox units) grows the sprite around the viewBox (glow overflow).
 */
export function spriteFrame(vw: number, vh: number, w: number, h: number, pad: number) {
  const u = Math.min(w / (vw || 1), h / (vh || 1)) || 1;
  const ox = (w - vw * u) / 2;
  const oy = (h - vh * u) / 2;
  return { u, left: ox - pad * u, top: oy - pad * u, width: (vw + 2 * pad) * u, height: (vh + 2 * pad) * u };
}

type Frame = { left: number; top: number; width: number; height: number };

interface Entry {
  url: string | null;
  refs: number;
  timer: ReturnType<typeof setTimeout> | null;
  waiters: Set<(url: string) => void>;
}
const cache = new Map<string, Entry>();
/** Unused entries, oldest first. */
const idle = new Set<string>();

function drop(key: string, e: Entry) {
  idle.delete(key);
  if (e.timer) clearTimeout(e.timer);
  if (cache.get(key) === e) cache.delete(key);
  if (e.url) URL.revokeObjectURL(e.url);
}

function acquire(key: string, render: () => HTMLCanvasElement | null): Entry {
  let e = cache.get(key);
  if (!e) {
    const entry: Entry = { url: null, refs: 0, timer: null, waiters: new Set() };
    e = entry;
    cache.set(key, entry);
    const canvas = render();
    if (canvas) {
      canvas.toBlob((blob) => {
        if (!blob || cache.get(key) !== entry) return;
        entry.url = URL.createObjectURL(blob);
        for (const w of entry.waiters) w(entry.url);
        entry.waiters.clear();
      }, 'image/png');
    }
  }
  e.refs++;
  idle.delete(key);
  if (e.timer) {
    clearTimeout(e.timer);
    e.timer = null;
  }
  return e;
}

function release(key: string, e: Entry) {
  e.refs--;
  if (e.refs > 0) return;
  idle.add(key);
  e.timer = setTimeout(() => {
    if (e.refs <= 0) drop(key, e);
  }, KEEP_MS);
  while (idle.size > KEEP_MAX) {
    const oldest = idle.values().next().value as string;
    const o = cache.get(oldest);
    if (o) drop(oldest, o);
    else idle.delete(oldest);
  }
}

export interface SpriteProps {
  /** Sprite box in item px (see spriteFrame). */
  frame: Frame;
  /** Canvas px per item px (SPRITE_RES / SPRITE_RES_LITE). */
  res: number;
  /** Draws in canvas px; `px` = canvas px per item px (origin = the sprite box's top-left). */
  draw: (ctx: CanvasRenderingContext2D, px: number) => void;
  /** Identifies the picture (a string summarising everything draw() uses): same key, same cached sprite. */
  drawKey: string;
  className?: string;
  style?: CSSProperties;
}

/**
 * Until a changed picture is ready (a few ms: PNG encoding is async) the previous one stays up, so redrawing
 * (e.g. the live stroke) does not flicker. A brand-new item shows its glow a moment after the item itself.
 */
export function Sprite({ frame, res, draw, drawKey, className, style }: SpriteProps) {
  const k = Math.min(res, MAX_SIDE / Math.max(1, frame.width), MAX_SIDE / Math.max(1, frame.height));
  const cw = Math.max(1, Math.round(frame.width * k));
  const ch = Math.max(1, Math.round(frame.height * k));
  const key = `${drawKey}|${cw}x${ch}`;
  const [shown, setShown] = useState<{ key: string; url: string; frame: Frame } | null>(() => {
    const url = cache.get(key)?.url;
    return url ? { key, url, frame } : null;
  });
  const updating = shown != null && shown.key !== key;
  const lastStart = useRef(0);
  useEffect(() => {
    let e: Entry | null = null;
    const f = { left: frame.left, top: frame.top, width: frame.width, height: frame.height };
    const show = (url: string) => setShown((cur) => (cur?.key === key ? cur : { key, url, frame: f }));
    const start = () => {
      lastStart.current = performance.now();
      e = acquire(key, () => {
        if (typeof document === 'undefined') return null;
        const c = document.createElement('canvas');
        c.width = cw;
        c.height = ch;
        const ctx = c.getContext('2d');
        if (!ctx) return null;
        ctx.setTransform(cw / frame.width, 0, 0, ch / frame.height, 0, 0);
        draw(ctx, cw / frame.width);
        return c;
      });
      if (e.url) show(e.url);
      else e.waiters.add(show);
    };
    // First picture now; a changing one (the old one stays up meanwhile) at most every UPDATE_MS, unless cached.
    const wait = updating && !cache.get(key)?.url ? UPDATE_MS - (performance.now() - lastStart.current) : 0;
    const t = wait > 0 ? setTimeout(start, wait) : null;
    if (!t) start();
    return () => {
      if (t) clearTimeout(t);
      if (e) {
        e.waiters.delete(show);
        release(key, e);
      }
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!shown) return null;
  const fr = shown.frame;
  return (
    <img
      className={`stage-sprite${className ? ` ${className}` : ''}`}
      src={shown.url}
      alt=""
      draggable={false}
      style={{ left: fr.left, top: fr.top, width: fr.width, height: fr.height, ...style }}
    />
  );
}

const colorCtx = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
const rgbCache = new Map<string, [number, number, number]>();

/** Any CSS colour -> [r, g, b] (via the canvas parser). Unknown colours fall back to white. */
export function toRgb(color: string): [number, number, number] {
  let v = rgbCache.get(color);
  if (v) return v;
  v = [255, 255, 255];
  if (colorCtx) {
    colorCtx.fillStyle = '#ffffff';
    colorCtx.fillStyle = color;
    const s = String(colorCtx.fillStyle);
    const hex = /^#([0-9a-f]{6})$/i.exec(s);
    if (hex) {
      const n = parseInt(hex[1], 16);
      v = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    } else {
      const m = /rgba?\(([^)]+)\)/.exec(s);
      if (m) {
        const p = m[1].split(',').map((x) => parseFloat(x));
        v = [p[0] || 0, p[1] || 0, p[2] || 0];
      }
    }
  }
  rgbCache.set(color, v);
  return v;
}

export const rgba = (c: [number, number, number], a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
