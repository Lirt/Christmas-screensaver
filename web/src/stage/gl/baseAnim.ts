// Base scene twinkles (sky stars, window glows) animated natively in GL, without a live <img> or a per-frame raster.
//
// The base art animates single elements with SMIL <animate> on opacity / fill / stroke (and their -opacity). The
// picture is affine in such a value: over a fixed background, a shape at opacity a (or fill colour c) gives
// bg * (1 - a) + shape * a, so two rasters of the region with the shape at value A and at value B give every value
// in between exactly by mixing them: mix(state(A), state(B), k). So per animated layer:
//   - the static layer with a hole at each animated element's box (holes texture),
//   - K "state" rasters (state k: every animated element at its k-th distinct value), cropped to the boxes,
//   - per frame, per element: its box drawn as mix(state[a], state[b], f) from the SMIL timing (begin, dur, values,
//     keyTimes, calcMode linear/discrete/spline, repeatCount indefinite).
// Anything else (animateTransform, motion, <set>, CSS animation, an element with two animations, event timing) is not
// handled here: the layer then uses the generic live-<img> capture (svgAnim.ts).
import { cubicBezier } from './effects';

type R4 = [number, number, number, number];

interface Timing {
  begin: number;
  dur: number;
  /** null = indefinite. */
  repeat: number | null;
  freeze: boolean;
  keyTimes: number[];
  calc: 'linear' | 'discrete' | 'spline';
  splines: ((t: number) => number)[] | null;
  /** state index per value. */
  states: number[];
}

export interface BaseRegion {
  /** Box in SVG user units (x, y, w, h). */
  rect: R4;
  timing: Timing;
}

export interface BasePlan {
  vw: number;
  vh: number;
  regions: BaseRegion[];
  /** Union of the region boxes (user units): the crop of the state rasters. */
  crop: R4;
  /** Blob URLs of the state documents. */
  stateUrls: string[];
}

const AFFINE = /^(opacity|fill-opacity|stroke-opacity|fill|stroke)$/;
const ANIM_TAGS = 'animate,animateTransform,animateMotion,animateColor,set';

function clock(v: string | null): number | null {
  if (v == null) return null;
  const s = v.trim();
  let m = /^(-?[\d.]+)\s*(ms|s|min|h)?$/.exec(s);
  if (m) {
    const n = parseFloat(m[1]);
    return m[2] === 'ms' ? n / 1000 : m[2] === 'min' ? n * 60 : m[2] === 'h' ? n * 3600 : n;
  }
  m = /^(\d+):(\d+(?:\.\d+)?)$/.exec(s);
  if (m) return parseInt(m[1], 10) * 60 + parseFloat(m[2]);
  return null;
}

function timingOf(a: Element, values: string[], uniq: string[]): Timing | null {
  const beginAttr = a.getAttribute('begin') ?? '0s';
  const begin = clock(beginAttr.split(';')[0]);
  const dur = clock(a.getAttribute('dur'));
  if (begin == null || dur == null || !(dur > 0)) return null;
  const rc = a.getAttribute('repeatCount');
  const repeat = rc == null ? 1 : rc.trim() === 'indefinite' ? null : parseFloat(rc);
  if (repeat !== null && !(repeat > 0)) return null;
  if (a.getAttribute('repeatDur') || a.getAttribute('end') || a.getAttribute('min') || a.getAttribute('max')) return null;
  const calcAttr = (a.getAttribute('calcMode') ?? 'linear').trim();
  const calc = calcAttr === 'discrete' ? 'discrete' : calcAttr === 'spline' ? 'spline' : calcAttr === 'linear' || calcAttr === 'paced' ? 'linear' : null;
  if (!calc) return null;
  const n = values.length;
  let keyTimes = (a.getAttribute('keyTimes') ?? '').split(';').map((x) => x.trim()).filter(Boolean).map(Number);
  if (keyTimes.length !== n || keyTimes.some((x) => !Number.isFinite(x))) {
    keyTimes = calc === 'discrete' ? values.map((_, i) => i / n) : values.map((_, i) => (n > 1 ? i / (n - 1) : 0));
  }
  let splines: ((t: number) => number)[] | null = null;
  if (calc === 'spline') {
    const sp = (a.getAttribute('keySplines') ?? '').split(';').map((x) => x.trim().split(/[\s,]+/).map(Number)).filter((x) => x.length === 4);
    if (sp.length !== n - 1) return null;
    splines = sp.map(([x1, y1, x2, y2]) => cubicBezier(x1, y1, x2, y2));
  }
  return { begin, dur, repeat, freeze: a.getAttribute('fill') === 'freeze', keyTimes, calc, splines, states: values.map((v) => uniq.indexOf(v)) };
}

/** States a and b to mix with weight f (b's share) at document time t seconds; null = not active (base value: state -1). */
export function evalTiming(tm: Timing, t: number): [number, number, number] {
  let local = t - tm.begin;
  const n = tm.states.length;
  if (local < 0) return [-1, -1, 0];
  const total = tm.repeat === null ? Infinity : tm.repeat * tm.dur;
  if (local >= total) {
    if (!tm.freeze) return [-1, -1, 0];
    local = total - 1e-6;
  }
  const p = (local % tm.dur) / tm.dur;
  const kt = tm.keyTimes;
  if (tm.calc === 'discrete') {
    let i = 0;
    while (i + 1 < n && p >= kt[i + 1]) i++;
    return [tm.states[i], tm.states[i], 0];
  }
  let i = 0;
  while (i + 2 < n && p >= kt[i + 1]) i++;
  const span = kt[i + 1] - kt[i];
  let f = span > 0 ? Math.min(1, Math.max(0, (p - kt[i]) / span)) : 1;
  if (tm.splines) f = tm.splines[i](f);
  return [tm.states[i], tm.states[Math.min(n - 1, i + 1)], f];
}

const plans = new Map<string, Promise<BasePlan | null>>();
const resolved = new Map<string, BasePlan | null>();

/** The plan if known: undefined while loading (starts loading), null = not native. */
export function peekBasePlan(url: string): BasePlan | null | undefined {
  if (resolved.has(url)) return resolved.get(url);
  void basePlan(url);
  return undefined;
}

/** The native plan of an animated base layer (null: use the live capture). */
export function basePlan(url: string): Promise<BasePlan | null> {
  let p = plans.get(url);
  if (!p) {
    p = fetch(url, { cache: 'force-cache' })
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error('fetch'))))
      .then(makePlan)
      .catch((e) => {
        console.info('[renderer] base layer uses live capture:', url, e instanceof Error ? e.message : e);
        return null;
      })
      .then((v) => {
        resolved.set(url, v);
        return v;
      });
    plans.set(url, p);
  }
  return p;
}

function makePlan(text: string): BasePlan | null {
  if (/animation(?:-name)?\s*:/i.test(text)) throw new Error('css animation');
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  const root = doc.documentElement;
  if (root.nodeName !== 'svg' || doc.getElementsByTagName('parsererror').length) throw new Error('parse');
  const num = (v: string | null) => (v && /^\s*[\d.]+\s*(px)?\s*$/.test(v) ? parseFloat(v) : NaN);
  let vw = num(root.getAttribute('width'));
  let vh = num(root.getAttribute('height'));
  const vb = root.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number);
  if (!(vw > 0 && vh > 0) && vb && vb.length === 4) {
    vw = vb[2];
    vh = vb[3];
  }
  if (!(vw > 0 && vh > 0)) throw new Error('size');
  const anims = Array.from(root.querySelectorAll(ANIM_TAGS));
  if (!anims.length) throw new Error('no animation');
  type A = { el: Element; target: Element; name: string; values: string[]; uniq: string[]; timing: Timing };
  const list: A[] = [];
  const targets = new Set<Element>();
  for (const a of anims) {
    if (a.localName !== 'animate') throw new Error(`<${a.localName}>`);
    if (a.getAttribute('href') || a.getAttribute('xlink:href')) throw new Error('href');
    const target = a.parentElement;
    const name = (a.getAttribute('attributeName') ?? '').trim();
    if (!target || !AFFINE.test(name)) throw new Error(`attribute ${name}`);
    if (targets.has(target)) throw new Error('two animations on one element');
    targets.add(target);
    if (a.getAttribute('additive') === 'sum' || a.getAttribute('accumulate') === 'sum' || a.getAttribute('by')) throw new Error('additive');
    let values = (a.getAttribute('values') ?? '').split(';').map((v) => v.trim()).filter(Boolean);
    if (!values.length) {
      const from = a.getAttribute('from')?.trim();
      const to = a.getAttribute('to')?.trim();
      if (!to) throw new Error('no values');
      values = [from ?? target.getAttribute(name) ?? (/opacity/.test(name) ? '1' : 'black'), to];
    }
    const uniq = [...new Set(values)];
    const timing = timingOf(a, values, uniq);
    if (!timing) throw new Error('timing');
    list.push({ el: a, target, name, values, uniq, timing });
  }
  // measure the targets in a hidden inline copy (trusted base art only)
  const rects = measure(text, vw, vh, list.length);
  if (!rects) throw new Error('measure');
  const regions: BaseRegion[] = list.map((a, i) => ({ rect: rects[i], timing: a.timing }));
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rects) {
    x0 = Math.min(x0, r[0]);
    y0 = Math.min(y0, r[1]);
    x1 = Math.max(x1, r[0] + r[2]);
    y1 = Math.max(y1, r[1] + r[3]);
  }
  x0 = Math.max(0, Math.floor(x0));
  y0 = Math.max(0, Math.floor(y0));
  x1 = Math.min(vw, Math.ceil(x1));
  y1 = Math.min(vh, Math.ceil(y1));
  if (!(x1 > x0 && y1 > y0)) throw new Error('empty');
  // the state documents: all animations removed, every target at its k-th distinct value
  const K = Math.max(...list.map((a) => a.uniq.length));
  for (const a of list) a.el.remove();
  const ser = new XMLSerializer();
  const stateUrls: string[] = [];
  for (let k = 0; k < K; k++) {
    for (const a of list) {
      const v = a.uniq[Math.min(k, a.uniq.length - 1)];
      a.target.setAttribute(a.name, v);
      (a.target as SVGElement).style?.setProperty(a.name, v);
    }
    stateUrls.push(URL.createObjectURL(new Blob([ser.serializeToString(doc)], { type: 'image/svg+xml' })));
  }
  // timings index states by "k-th distinct value of this element"; state k > n-1 of an element shows its last value
  return { vw, vh, regions, crop: [x0, y0, x1 - x0, y1 - y0], stateUrls };
}

/** Boxes (user units, padded) of the animation targets, in document order of the <animate> elements. */
function measure(text: string, vw: number, vh: number, count: number): R4[] | null {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-20000px;top:0;width:10px;height:10px;overflow:hidden;visibility:hidden;pointer-events:none';
  const svg = document.importNode(doc.documentElement, true) as unknown as SVGSVGElement;
  svg.setAttribute('width', String(vw));
  svg.setAttribute('height', String(vh));
  for (const a of Array.from(svg.querySelectorAll(ANIM_TAGS))) a.setAttribute('begin', 'indefinite');
  // in a shadow root: a <style> in the art cannot touch the page
  (host.attachShadow ? host.attachShadow({ mode: 'open' }) : host).appendChild(svg);
  document.body.appendChild(host);
  try {
    const rootM = svg.getScreenCTM();
    if (!rootM) return null;
    const inv = rootM.inverse();
    const out: R4[] = [];
    for (const a of Array.from(svg.querySelectorAll(ANIM_TAGS))) {
      const target = a.parentElement as unknown as SVGGraphicsElement | null;
      if (!target || typeof target.getBBox !== 'function') return null;
      const bb = target.getBBox();
      const m = target.getScreenCTM();
      if (!m) return null;
      const k = inv.multiply(m);
      const pts = [
        [bb.x, bb.y],
        [bb.x + bb.width, bb.y],
        [bb.x, bb.y + bb.height],
        [bb.x + bb.width, bb.y + bb.height],
      ].map(([x, y]) => new DOMPoint(x, y).matrixTransform(k));
      const sw = parseFloat(getComputedStyle(target).strokeWidth) || 0;
      const pad = 3 + sw;
      const x0 = Math.floor(Math.min(...pts.map((p) => p.x)) - pad);
      const y0 = Math.floor(Math.min(...pts.map((p) => p.y)) - pad);
      const x1 = Math.ceil(Math.max(...pts.map((p) => p.x)) + pad);
      const y1 = Math.ceil(Math.max(...pts.map((p) => p.y)) + pad);
      out.push([x0, y0, x1 - x0, y1 - y0]);
    }
    return out.length === count ? out : null;
  } catch {
    return null;
  } finally {
    host.remove();
  }
}
