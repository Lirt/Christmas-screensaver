// Sticker, svg and image items: the picture fills the item's w x h, stretched when w:h differs from the picture's
// own ratio (the editor's side handles). A raster image just stretches (object-fit: fill). An SVG inside <img> keeps
// its own aspect whatever the box (its preserveAspectRatio), so a stretched SVG is laid out at its natural ratio,
// covering the box, and scaled down on one axis with a CSS transform. Its ratio comes from the file's width/height or
// viewBox (fetched once per URL; the <img> has already put the file in the HTTP cache).
import { useEffect, useState } from 'react';

const ratios = new Map<string, number | null>();
const pending = new Map<string, Promise<number | null>>();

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

function loadRatio(src: string): Promise<number | null> {
  let p = pending.get(src);
  if (!p) {
    p = fetch(src, { cache: 'force-cache' })
      .then((r) => (r.ok ? r.text() : null))
      .then((t) => (t ? svgRatio(t) : null))
      .catch(() => null)
      .then((v) => {
        ratios.set(src, v);
        pending.delete(src);
        return v;
      });
    pending.set(src, p);
  }
  return p;
}

function useSvgRatio(src: string | null): number | null {
  const [state, setState] = useState<{ src: string | null; ratio: number | null }>(() => ({
    src,
    ratio: src ? (ratios.get(src) ?? null) : null,
  }));
  useEffect(() => {
    if (!src) return;
    if (ratios.has(src)) {
      setState({ src, ratio: ratios.get(src) ?? null });
      return;
    }
    let alive = true;
    void loadRatio(src).then((ratio) => {
      if (alive) setState({ src, ratio });
    });
    return () => {
      alive = false;
    };
  }, [src]);
  return state.src === src ? state.ratio : src ? (ratios.get(src) ?? null) : null;
}

/** Less than this relative difference between the box and picture ratios counts as "not stretched". */
const SAME_RATIO = 0.015;

export function Picture({ src, w, h, svg }: { src: string; w: number; h: number; svg: boolean }) {
  const ratio = useSvgRatio(svg ? src : null);
  if (!svg) return <img className="stage-img stage-img--fill" src={src} alt="" draggable={false} decoding="async" />;
  const boxRatio = w > 0 ? h / w : 1;
  if (!ratio || Math.abs(boxRatio - ratio) / ratio < SAME_RATIO) {
    return <img className="stage-img" src={src} alt="" draggable={false} decoding="async" />;
  }
  // Natural-ratio box covering w x h, squeezed on the longer axis (only ever scaled down: stays sharp).
  const tall = boxRatio > ratio;
  const iw = tall ? h / ratio : w;
  const ih = tall ? h : w * ratio;
  return (
    <img
      className="stage-img stage-img--stretch"
      style={{ width: iw, height: ih, transform: tall ? `scaleX(${w / iw})` : `scaleY(${h / ih})` }}
      src={src}
      alt=""
      draggable={false}
      decoding="async"
    />
  );
}
