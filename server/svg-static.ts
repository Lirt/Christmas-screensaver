// Static ("still") variants of SVG art: the same picture with its animations removed (docs/spec/architecture.md,
// "Performance"). An animated SVG inside <img> makes the browser repaint (and re-raster everything that shares its
// paint layer) on every animation frame; wall tiles, picker cards and phones on medium/low quality ask for
// `?static=1` instead.
//
// Served for /content/bases/<id>/<layer>.svg, /content/stickers/<id>.svg and /svg/<item>/<rev>.svg. The input is
// trusted content or SVG the sanitiser already rebuilt; this only removes animation elements and CSS animation
// declarations and sets a few presentation attributes to numbers/keywords, so it cannot add anything unsafe.
import fs from 'node:fs';
import path from 'node:path';
import type { Express } from 'express';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { CONTENT_DIR, PROD } from './config';

const ANIM_EL = /^(animate|animateTransform|animateMotion|animateColor|set)$/;
const OPACITY_ATTR = /^(opacity|fill-opacity|stroke-opacity|stop-opacity)$/;

/** True when the SVG text has SMIL animation elements or CSS animations. */
export function isAnimatedSvg(text: string): boolean {
  return /<(?:[\w-]+:)?(?:animate|animateTransform|animateMotion|animateColor|set)\b/.test(text) || /animation(?:-name)?\s*:/i.test(text);
}

type El = {
  nodeType: number;
  localName?: string | null;
  nodeName: string;
  parentNode: El | null;
  childNodes: ArrayLike<El>;
  data?: string;
  getAttribute(n: string): string | null;
  setAttribute(n: string, v: string): void;
  removeAttribute(n: string): void;
  hasAttribute(n: string): boolean;
  removeChild(c: El): void;
};

/** Values an animation element steps through (values=, else from/to/by). */
function animValues(a: El): string[] {
  const values = a.getAttribute('values');
  if (values) return values.split(';').map((v) => v.trim()).filter(Boolean);
  return ['from', 'to'].map((n) => a.getAttribute(n)?.trim() ?? '').filter(Boolean);
}

/**
 * The frozen state for one animation: for opacity-like attributes the most visible value (a twinkle that starts
 * dark, or a fade-in from 0, still shows); for display/visibility the visible value if there is one. Other attributes
 * keep the element's own (base) value.
 */
function freeze(a: El) {
  const target = a.parentNode;
  if (!target || target.nodeType !== 1 || a.getAttribute('href') || a.getAttribute('xlink:href')) return;
  const name = a.getAttribute('attributeName')?.trim() ?? '';
  const local = a.localName || a.nodeName.replace(/^.*:/, '');
  if (local !== 'animate' && local !== 'set') return;
  const vals = local === 'set' ? [a.getAttribute('to')?.trim() ?? ''] : animValues(a);
  if (OPACITY_ATTR.test(name)) {
    const nums = vals.map(Number).filter((n) => Number.isFinite(n));
    if (!nums.length) return;
    const base = Number(target.getAttribute(name) ?? '1');
    const max = Math.max(...nums, local === 'set' && Number.isFinite(base) ? base : -Infinity);
    target.setAttribute(name, String(Math.min(1, Math.max(0, max))));
  } else if (name === 'display' || name === 'visibility') {
    const shown = vals.find((v) => v !== 'none' && v !== 'hidden');
    const cur = target.getAttribute(name);
    if (shown && (cur === 'none' || cur === 'hidden')) target.setAttribute(name, shown);
  }
}

function walk(node: El) {
  const kids = Array.from(node.childNodes ?? []);
  for (const c of kids) {
    if (c.nodeType === 1) {
      const local = c.localName || c.nodeName.replace(/^.*:/, '');
      if (ANIM_EL.test(local)) {
        freeze(c);
        node.removeChild(c);
        continue;
      }
      walk(c);
    }
  }
}

/**
 * CSS animations are kept but held on their first frame: an animation may be what gives a shape its colour or place
 * (`@keyframes tint { 0% { fill: red } ... }` with no fill of its own), so cutting it would leave a black shape.
 */
const CSS_PAUSE = '*,*::before,*::after{animation-play-state:paused!important;animation-delay:0s!important;animation-fill-mode:both!important}';
const hasCssAnim = (text: string) => /animation(?:-name)?\s*:/i.test(text);

/** The SVG without its animations (the input unchanged when it has none). */
export function staticSvg(text: string): string {
  if (!isAnimatedSvg(text)) return text;
  try {
    let failed = false;
    const doc = new DOMParser({ onError: (level: string) => void (level !== 'warning' && (failed = true)) }).parseFromString(text, 'image/svg+xml');
    const root = doc?.documentElement as unknown as El | null;
    if (failed || !root) throw new Error('parse');
    walk(root);
    if (hasCssAnim(text)) {
      const d = doc as unknown as { createElementNS(ns: string, n: string): El & { appendChild(n: unknown): void }; createTextNode(t: string): unknown };
      const st = d.createElementNS('http://www.w3.org/2000/svg', 'style');
      st.appendChild(d.createTextNode(CSS_PAUSE));
      (root as unknown as { appendChild(n: unknown): void }).appendChild(st);
    }
    return new XMLSerializer().serializeToString(doc as never);
  } catch {
    // Not parseable here (the browser may still be lenient): cut the animation elements with a regex.
    return text
      .replace(/<(animate|animateTransform|animateMotion|animateColor|set)\b[^>]*\/>/g, '')
      .replace(/<(animate|animateTransform|animateMotion|animateColor|set)\b[^>]*>[\s\S]*?<\/\1\s*>/g, '')
      .replace(/<\/svg\s*>\s*$/, (end) => (hasCssAnim(text) ? `<style>${CSS_PAUSE}</style>${end}` : end));
  }
}

/** Small LRU-ish cache: a Map in insertion order, oldest dropped past `max`. */
export class StaticCache {
  private m = new Map<string, string>();
  constructor(private max = 400) {}
  get(key: string, make: () => string): string {
    let v = this.m.get(key);
    if (v === undefined) {
      v = make();
      this.m.set(key, v);
      if (this.m.size > this.max) this.m.delete(this.m.keys().next().value as string);
    }
    return v;
  }
}

/**
 * Cache for /content (base layers, stickers): an hour in production (the art ships with the build), 5 minutes in dev so
 * edits show up. Plus stale-while-revalidate, so a revalidation never blocks a thumbnail.
 */
export const CONTENT_MAX_AGE = PROD ? 3600 : 300;
const CONTENT_CACHE_CONTROL = `public, max-age=${CONTENT_MAX_AGE}, stale-while-revalidate=86400`;
export const contentCacheControl = (res: { setHeader(name: string, value: string): unknown }) =>
  void res.setHeader('Cache-Control', CONTENT_CACHE_CONTROL);

/** `?static=1` on a request. */
export const wantsStatic = (q: unknown) => q === '1' || q === 'true' || q === '';

/** GET /content/(bases|stickers)/...svg?static=1. Registered before the plain static file handler. */
export function register(app: Express): void {
  const cache = new StaticCache(200);
  app.use('/content', (req, res, next) => {
    if ((req.method !== 'GET' && req.method !== 'HEAD') || !wantsStatic(req.query.static) || !req.path.endsWith('.svg')) return next();
    if (!/^\/(bases|stickers)\/[A-Za-z0-9_/-]+\.svg$/.test(req.path) || req.path.includes('..')) return next();
    const file = path.join(CONTENT_DIR, req.path);
    if (!file.startsWith(CONTENT_DIR + path.sep)) return next();
    let st: fs.Stats;
    try {
      st = fs.statSync(file);
    } catch {
      return next();
    }
    let body: string;
    try {
      body = cache.get(`${file}|${st.mtimeMs}|${st.size}`, () => staticSvg(fs.readFileSync(file, 'utf8')));
    } catch {
      return next();
    }
    res.set({
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': CONTENT_CACHE_CONTROL,
      'Last-Modified': st.mtime.toUTCString(),
    });
    res.send(body);
  });
}
