// What the renderer needs to know about an SVG file: its aspect ratio (for stretched pictures) and whether it animates
// (animated art gets its own compositing layer on high quality). Fetched once per URL; the <img> has already put the
// file in the HTTP cache. Also the URL of the static ("still") variant the server serves (server/svg-static.ts).
import { useEffect, useState } from 'react';

export interface SvgInfo {
  /** height / width, or null when the file has no usable size. */
  ratio: number | null;
  /** Has SMIL or CSS animations. */
  animated: boolean;
}

const NONE: SvgInfo = { ratio: null, animated: false };
const infos = new Map<string, SvgInfo>();
const pending = new Map<string, Promise<SvgInfo>>();

/** height / width of an SVG document, from its root width/height (absolute) or viewBox. */
function svgRatio(text: string): number | null {
  const root = /<svg\b[^>]*>/i.exec(text)?.[0];
  if (!root) return null;
  const attr = (name: string) => new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`).exec(root)?.[1];
  const abs = (v: string | undefined) => (v && /^\s*[\d.]+\s*(px)?\s*$/.test(v) ? parseFloat(v) : NaN);
  const w = abs(attr('width'));
  const h = abs(attr('height'));
  if (w > 0 && h > 0) return h / w;
  const vb = attr('viewBox')?.trim().split(/[\s,]+/).map(Number);
  if (vb && vb.length === 4 && vb[2] > 0 && vb[3] > 0) return vb[3] / vb[2];
  return null;
}

const isAnimated = (text: string) =>
  /<(?:[\w-]+:)?(?:animate|animateTransform|animateMotion|animateColor|set)\b/.test(text) || /animation(?:-name)?\s*:/i.test(text);

function loadInfo(src: string): Promise<SvgInfo> {
  let p = pending.get(src);
  if (!p) {
    p = fetch(src, { cache: 'force-cache' })
      .then((r) => (r.ok ? r.text() : null))
      .then((t): SvgInfo => (t ? { ratio: svgRatio(t), animated: isAnimated(t) } : NONE))
      .catch(() => NONE)
      .then((v) => {
        infos.set(src, v);
        pending.delete(src);
        return v;
      });
    pending.set(src, p);
  }
  return p;
}

/** Info for an SVG URL (null src: nothing fetched). Starts as "unknown ratio, not animated" until loaded. */
export function useSvgInfo(src: string | null): SvgInfo {
  const [state, setState] = useState<{ src: string | null; info: SvgInfo }>(() => ({
    src,
    info: (src && infos.get(src)) || NONE,
  }));
  useEffect(() => {
    if (!src) return;
    const hit = infos.get(src);
    if (hit) {
      setState((s) => (s.src === src && s.info === hit ? s : { src, info: hit }));
      return;
    }
    let alive = true;
    void loadInfo(src).then((info) => {
      if (alive) setState({ src, info });
    });
    return () => {
      alive = false;
    };
  }, [src]);
  return state.src === src ? state.info : (src && infos.get(src)) || NONE;
}

/**
 * The static variant of server SVG art (base layers, stickers, stored svg items): same picture, animations removed.
 * Other URLs (blob: previews, data:, raster images) are returned unchanged.
 */
export function stillSrc(src: string): string {
  return /^\/(content\/(bases|stickers)|svg)\/[^?#]+\.svg$/.test(src) ? `${src}?static=1` : src;
}

/** The info of an SVG URL if already loaded (no fetch). */
export function peekSvgInfo(src: string): SvgInfo | undefined {
  return infos.get(src);
}

/** Loads the info of an SVG URL (cached). */
export function loadSvgInfo(src: string): Promise<SvgInfo> {
  const hit = infos.get(src);
  return hit ? Promise.resolve(hit) : loadInfo(src);
}
