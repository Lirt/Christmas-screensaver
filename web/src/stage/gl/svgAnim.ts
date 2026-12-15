// Animated SVG art in the GL renderer (base layer twinkles, candle / lamp-post stickers, AI svgs with SMIL or CSS
// keyframes). `ctx.drawImage(img)` of an animated SVG <img> gives its current frame, but only while the <img> is in
// the document and rendered: display:none / visibility:hidden freeze it. So each animated URL in use gets a "clock":
// a 1x1 px, almost transparent, fixed <img>; textures.ts re-rasterises the texture from it at a capped fps.
// Base layers (trusted content) re-raster only the regions that animate: bounding boxes of the animation targets,
// measured once in a hidden inline copy of the SVG (getBBox).
// startup probe: SMIL and CSS keyframes must both advance through drawImage, else the page uses the DOM renderer.
import type { AnimSource } from './textures';

let box: HTMLDivElement | null = null;
function container(): HTMLDivElement {
  if (!box) {
    box = document.createElement('div');
    box.setAttribute('aria-hidden', 'true');
    box.className = 'stage-gl-clocks';
    box.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;overflow:hidden;opacity:0.001;pointer-events:none;z-index:-1';
    document.body.appendChild(box);
  }
  return box;
}

interface Clock {
  img: HTMLImageElement;
  ready: Promise<boolean>;
  refs: number;
}
const clocks = new Map<string, Clock>();

function clockImg(url: string): Clock {
  let c = clocks.get(url);
  if (!c) {
    const img = document.createElement('img');
    img.alt = '';
    img.decoding = 'sync';
    img.style.cssText = 'position:absolute;left:0;top:0;width:1px;height:1px';
    img.src = url;
    container().appendChild(img);
    const ready = img
      .decode()
      .then(() => true)
      .catch(() => false);
    c = { img, ready, refs: 0 };
    clocks.set(url, c);
  }
  c.refs++;
  return c;
}

/** One user of the clock of `url` is done: the last one removes the <img> (it stops ticking). */
function releaseClock(url: string) {
  const c = clocks.get(url);
  if (!c || --c.refs > 0) return;
  c.img.remove();
  clocks.delete(url);
}

/** Live clocks right now (each ticks its SVG document at the display rate: they cost main-thread time). */
export function clockCount(): number {
  return clocks.size;
}

const ANIM_TAGS = 'animate,animateTransform,animateMotion,animateColor,set';

/** Regions (SVG user units) of the animation targets of a trusted SVG; null = treat it all as animated. */
function measureRects(text: string): { rects: [number, number, number, number][] | null; vw: number; vh: number } {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  const root = doc.documentElement;
  const num = (v: string | null) => (v && /^\s*[\d.]+\s*(px)?\s*$/.test(v) ? parseFloat(v) : NaN);
  let vw = num(root.getAttribute('width'));
  let vh = num(root.getAttribute('height'));
  const vb = root.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number);
  if (!(vw > 0 && vh > 0) && vb && vb.length === 4) {
    vw = vb[2];
    vh = vb[3];
  }
  if (!(vw > 0 && vh > 0) || root.nodeName !== 'svg' || /animation(?:-name)?\s*:/i.test(text)) return { rects: null, vw: vw || 1, vh: vh || 1 };
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-20000px;top:0;width:10px;height:10px;overflow:hidden;visibility:hidden;pointer-events:none';
  const svg = document.importNode(root, true) as unknown as SVGSVGElement;
  svg.setAttribute('width', String(vw));
  svg.setAttribute('height', String(vh));
  // animations off in the copy: measure the resting geometry
  for (const a of Array.from(svg.querySelectorAll(ANIM_TAGS))) a.setAttribute('begin', 'indefinite');
  host.appendChild(svg);
  document.body.appendChild(host);
  try {
    const rootM = svg.getScreenCTM();
    if (!rootM) return { rects: null, vw, vh };
    const inv = rootM.inverse();
    const rects: [number, number, number, number][] = [];
    for (const a of Array.from(svg.querySelectorAll(ANIM_TAGS))) {
      const target = (a.getAttribute('href') || a.getAttribute('xlink:href') ? null : a.parentElement) as SVGGraphicsElement | null;
      if (!target || typeof target.getBBox !== 'function') return { rects: null, vw, vh };
      const moving = /animateTransform|animateMotion/i.test(a.nodeName) || a.getAttribute('attributeName') === 'transform';
      const bb = target.getBBox();
      const m = target.getScreenCTM();
      if (!m) return { rects: null, vw, vh };
      const k = inv.multiply(m);
      const pts = [
        [bb.x, bb.y],
        [bb.x + bb.width, bb.y],
        [bb.x, bb.y + bb.height],
        [bb.x + bb.width, bb.y + bb.height],
      ].map(([x, y]) => new DOMPoint(x, y).matrixTransform(k));
      let x0 = Math.min(...pts.map((p) => p.x));
      let y0 = Math.min(...pts.map((p) => p.y));
      let x1 = Math.max(...pts.map((p) => p.x));
      let y1 = Math.max(...pts.map((p) => p.y));
      // stroke, antialiasing; a moving element gets a generous margin
      const pad = moving ? Math.max(12, 0.3 * Math.max(x1 - x0, y1 - y0)) : 4;
      x0 -= pad;
      y0 -= pad;
      x1 += pad;
      y1 += pad;
      if (moving && (x1 - x0) * (y1 - y0) > vw * vh * 0.25) return { rects: null, vw, vh };
      rects.push([x0, y0, x1 - x0, y1 - y0]);
    }
    return { rects: rects.length ? rects : null, vw, vh };
  } catch {
    return { rects: null, vw, vh };
  } finally {
    host.remove();
  }
}

const rectCache = new Map<string, Promise<{ rects: [number, number, number, number][] | null; vw: number; vh: number }>>();

/**
 * The live source of an animated SVG URL. `regions`: re-raster only the animated parts (trusted base art only:
 * the SVG is put into the page to measure it).
 */
export function animSource(url: string, regions: boolean): Promise<AnimSource | null> {
  const c = clockImg(url);
  let rp = rectCache.get(url + (regions ? '|r' : ''));
  if (!rp) {
    rp = regions
      ? fetch(url, { cache: 'force-cache' })
          .then((r) => (r.ok ? r.text() : Promise.reject(new Error('fetch'))))
          .then(measureRects)
          .catch(() => ({ rects: null, vw: 1, vh: 1 }))
      : Promise.resolve({ rects: null, vw: 1, vh: 1 });
    rectCache.set(url + (regions ? '|r' : ''), rp);
  }
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    releaseClock(url);
  };
  return Promise.all([c.ready, rp]).then(([ok, r]) => {
    if (!ok) {
      release();
      return null;
    }
    return { img: c.img, rects: r.rects, vw: r.rects ? r.vw : 1, vh: r.rects ? r.vh : 1, release };
  });
}

// ---------- startup probe ----------

const PROBE_SMIL =
  '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><rect width="4" height="4" fill="#f00" opacity="0"><animate attributeName="opacity" from="0" to="1" dur="2s" repeatCount="indefinite"/></rect></svg>';
const PROBE_CSS =
  '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><style>@keyframes p{from{opacity:0}to{opacity:1}}rect{animation:p 2s linear infinite}</style><rect width="4" height="4" fill="#f00"/></svg>';

/** Does drawImage of an animated SVG <img> advance with SMIL and with CSS keyframes in this browser? */
export async function probeSvgAnimCapture(): Promise<{ smil: boolean; css: boolean }> {
  const one = async (svg: string): Promise<boolean> => {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    const img = document.createElement('img');
    img.style.cssText = 'position:absolute;left:0;top:0;width:1px;height:1px';
    img.src = url;
    container().appendChild(img);
    try {
      await img.decode();
      const c = document.createElement('canvas');
      c.width = c.height = 4;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      if (!ctx) return false;
      const samples: number[] = [];
      for (let i = 0; i < 3; i++) {
        if (i) await new Promise((r) => setTimeout(r, 160));
        await new Promise((r) => requestAnimationFrame(() => r(null)));
        ctx.clearRect(0, 0, 4, 4);
        ctx.drawImage(img, 0, 0, 4, 4);
        samples.push(ctx.getImageData(2, 2, 1, 1).data[3]);
      }
      return Math.max(...samples) - Math.min(...samples) >= 6;
    } catch {
      return false;
    } finally {
      img.remove();
      URL.revokeObjectURL(url);
    }
  };
  const [smil, css] = await Promise.all([one(PROBE_SMIL), one(PROBE_CSS)]);
  return { smil, css };
}
