// Shared texture cache of the GL renderer: rasterised pictures (base layers, stickers, svg items), drawn items, glow
// sprites. Keyed by family (what it is) + content + size bucket, shared by every stage of the page. Rasterising is
// async (decode, draw into a 2D canvas, upload) and never blocks a frame: until the wanted size is ready the stage
// draws the best one there is (any size, even an older content of the same family, e.g. while a drawing is resized).
// LRU with a byte budget per device tier; entries in use in the last second are never dropped.
import { createTexture, deleteTexture, getGl, upload, uploadSub } from './context';
import { getQuality } from '../quality';
import { clockCount } from './svgAnim';

/** Live SVG clocks at most (each one ticks its SVG document every display frame); more animated pictures stay still. */
function clockCap(): number {
  const q = getQuality();
  return q === 'high' ? (coarse ? 6 : 12) : q === 'medium' ? 4 : 3;
}

export interface AnimSource {
  /** The live <img> whose current frame is re-rasterised (svgAnim.ts). */
  img: HTMLImageElement;
  /** Regions (in the SVG's own user units / its width x height) that animate; null = everything. */
  rects: [number, number, number, number][] | null;
  /** The SVG's own size (user units of `rects`). */
  vw: number;
  vh: number;
  /** Done with the live source (its <img> may stop ticking). */
  release?: () => void;
}

export interface TexReq {
  /** Stable identity across sizes and content versions (e.g. the url, or the item id + part). */
  family: string;
  /** What the picture is (data hash, url). Entries of other content in the family are only a stop-gap. */
  content: string;
  /** width / height of the raster, or null = same as the needed box. */
  aspect: number | null;
  /** Lower first. */
  prio: number;
  /** Makes the raster at exactly w x h px (or any source; it is uploaded as is). */
  make: (w: number, h: number) => Promise<TexImageSource | null>;
  /** Animated SVG: re-rastered every frame while in use (svgAnim.ts). */
  anim?: () => Promise<AnimSource | null>;
  /** Max side cap override (px). */
  maxSide?: number;
}

export interface TexEntry {
  key: string;
  family: string;
  content: string;
  tex: WebGLTexture | null;
  w: number;
  h: number;
  bytes: number;
  lastUsed: number;
  state: 'queued' | 'loading' | 'ready' | 'failed';
  prio: number;
  seq: number;
  req: TexReq;
  /** Animated: the live source and its region canvas. */
  anim?: AnimState;
}

interface AnimState {
  src: AnimSource | null;
  loading: boolean;
  /** Region of the texture that is re-rastered (px), and its canvas. */
  region: [number, number, number, number] | null;
  canvas: HTMLCanvasElement | null;
  /** Frames per second the stages that used it in the last ~0.5 s ask for, and when. */
  wantFps: number;
  wantAt: number;
  last: number;
  failed: boolean;
}

const families = new Map<string, Map<string, TexEntry>>();
let totalBytes = 0;
let seqN = 0;
const queue: TexEntry[] = [];
let loading = 0;
const MAX_LOADING = 3;
let onReady: (() => void) | null = null;

/** Called whenever a texture became ready (the loop redraws the stages). */
export function setTextureReadyHandler(fn: () => void) {
  onReady = fn;
}

const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

/** Max texture side: phones 2048, desktop 4096, never over MAX_TEXTURE_SIZE. */
export function maxSide(): number {
  const c = getGl();
  return Math.min(c?.maxTex ?? 2048, coarse ? 2048 : 4096);
}

function budget(): number {
  const MB = 1024 * 1024;
  if (!coarse) return 256 * MB;
  const q = getQuality();
  return (q === 'high' ? 128 : q === 'medium' ? 96 : 64) * MB;
}

const STEP = 1.5;
/** Size bucket: the needed px rounded up in x1.5 steps from 32 px. */
export function bucket(px: number): number {
  if (px <= 32) return 32;
  const n = Math.ceil(Math.log(px / 32) / Math.log(STEP) - 1e-6);
  return Math.round(32 * Math.pow(STEP, n));
}

/** Raster size for a needed box of needW x needH px. */
function sizeFor(req: TexReq, needW: number, needH: number): [number, number] {
  const cap = Math.min(req.maxSide ?? Infinity, maxSide());
  const a = req.aspect ?? (needH > 0 ? needW / needH : 1);
  // the raster at aspect `a` must cover the needed box on both axes
  const w0 = Math.max(needW, needH * a, 1);
  const long = a >= 1 ? w0 : w0 / a;
  const L = Math.min(cap, bucket(long));
  return a >= 1 ? [L, Math.max(1, Math.round(L / a))] : [Math.max(1, Math.round(L * a)), L];
}

/**
 * The best texture for `req` at the needed size right now (null: nothing to draw yet). Asks for the wanted size when
 * it is missing: at once when nothing of the content is ready, else only when `settled` (zoom stopped moving).
 */
export function lookup(req: TexReq, needW: number, needH: number, settled: boolean, now: number): TexEntry | null {
  const [w, h] = sizeFor(req, needW, needH);
  const key = `${req.content}|${w}x${h}`;
  let fam = families.get(req.family);
  if (!fam) families.set(req.family, (fam = new Map()));
  const exact = fam.get(key);
  if (exact && exact.state === 'ready') {
    exact.lastUsed = now;
    return exact;
  }
  // best ready of the same content: the smallest that covers, else the biggest; else any ready of the family
  let best: TexEntry | null = null;
  let stale: TexEntry | null = null;
  for (const e of fam.values()) {
    if (e.state !== 'ready') continue;
    if (e.content !== req.content) {
      if (!stale || e.seq > stale.seq) stale = e;
      continue;
    }
    if (!best) best = e;
    else {
      const covers = e.w >= w && e.h >= h;
      const bestCovers = best.w >= w && best.h >= h;
      if (covers && (!bestCovers || e.w < best.w)) best = e;
      else if (!covers && !bestCovers && e.w > best.w) best = e;
    }
  }
  if (!exact && (settled || !best)) {
    // a much bigger texture is fine to keep while zooming out (no shimmer below ~2x); only replace it when settled
    if (!(best && best.w >= w && best.w <= w * 2.3 && !settled)) enqueue(req, fam, key, w, h);
  }
  const use = best ?? stale;
  if (use) use.lastUsed = now;
  return use;
}

function enqueue(req: TexReq, fam: Map<string, TexEntry>, key: string, w: number, h: number) {
  const e: TexEntry = {
    key,
    family: req.family,
    content: req.content,
    tex: null,
    w,
    h,
    bytes: 0,
    lastUsed: performance.now(),
    state: 'queued',
    prio: req.prio,
    seq: ++seqN,
    req,
  };
  if (req.anim) e.anim = { src: null, loading: false, region: null, canvas: null, wantFps: 0, wantAt: 0, last: 0, failed: false };
  fam.set(key, e);
  // insert by priority, FIFO within one
  let i = queue.length;
  while (i > 0 && queue[i - 1].prio > e.prio) i--;
  queue.splice(i, 0, e);
  pump();
}

function pump() {
  while (loading < MAX_LOADING && queue.length) {
    const e = queue.shift()!;
    if (families.get(e.family)?.get(e.key) !== e) continue;
    // nobody asked for it for a while (scrolled away, zoomed on): skip
    if (performance.now() - e.lastUsed > 4000) {
      families.get(e.family)?.delete(e.key);
      continue;
    }
    loading++;
    e.state = 'loading';
    void e.req
      .make(e.w, e.h)
      .then((src) => {
        if (!src) throw new Error('no source');
        if (families.get(e.family)?.get(e.key) !== e) return;
        const tex = createTexture();
        if (!tex) throw new Error('no context');
        upload(tex, src);
        e.tex = tex;
        const sw = (src as { width: number }).width || e.w;
        const sh = (src as { height: number }).height || e.h;
        e.bytes = sw * sh * 4;
        totalBytes += e.bytes;
        e.state = 'ready';
        dropStale(e);
        evict();
        onReady?.();
      })
      .catch(() => {
        e.state = 'failed';
      })
      .finally(() => {
        loading--;
        pump();
      });
  }
}

/** A newer content of a family is ready: older contents (e.g. a resized drawing) go once unused. */
function dropStale(e: TexEntry) {
  const fam = families.get(e.family);
  if (!fam) return;
  for (const o of fam.values()) {
    if (o.content !== e.content && o.state !== 'loading' && o.seq < e.seq) {
      // keep it one more second in case another stage still shows the old content
      o.lastUsed = Math.min(o.lastUsed, performance.now() - 500);
    }
  }
}

function remove(e: TexEntry) {
  const fam = families.get(e.family);
  if (fam?.get(e.key) === e) fam.delete(e.key);
  if (fam && fam.size === 0) families.delete(e.family);
  if (e.tex) {
    deleteTexture(e.tex);
    totalBytes -= e.bytes;
  }
  e.tex = null;
  if (e.anim) {
    e.anim.src?.release?.();
    e.anim.src = null;
    e.anim.canvas = null;
  }
}

function evict() {
  const b = budget();
  if (totalBytes <= b) return;
  const now = performance.now();
  const all: TexEntry[] = [];
  for (const fam of families.values()) for (const e of fam.values()) if (e.state === 'ready' && now - e.lastUsed > 1000) all.push(e);
  all.sort((a, c) => a.lastUsed - c.lastUsed);
  for (const e of all) {
    if (totalBytes <= b) break;
    remove(e);
  }
}

/** Periodic housekeeping: textures unused for 60 s go even under budget; failed ones may be retried. */
export function sweep(now: number) {
  for (const fam of families.values()) {
    for (const e of fam.values()) {
      if (e.state === 'failed' && now - e.lastUsed > 10000) remove(e);
      else if (e.state === 'ready' && now - e.lastUsed > 60000) remove(e);
    }
  }
  evict();
}

export function textureStats() {
  let n = 0;
  let anim = 0;
  for (const fam of families.values()) for (const e of fam.values()) if (e.state === 'ready') (n++, e.anim && anim++);
  return { textures: n, animated: anim, MB: Math.round(totalBytes / 1048576), queued: queue.length, loading };
}

// ---------- animated SVGs ----------

/** No GL stage left (DOM renderer, page change): stop every live SVG clock. */
export function releaseAllAnims() {
  for (const fam of families.values()) {
    for (const e of fam.values()) {
      const a = e.anim;
      if (a?.src) {
        a.src.release?.();
        a.src = null;
        a.canvas = null;
        a.region = null;
      }
    }
  }
}

/** A stage drew `e` and wants its animation at `fps`. */
export function wantAnim(e: TexEntry, fps: number, now: number) {
  const a = e.anim;
  if (!a || a.failed) return;
  if (now - a.wantAt > 600) a.wantFps = 0;
  a.wantFps = Math.max(a.wantFps, fps);
  a.wantAt = now;
}

/**
 * Re-rasterises the animated textures that are due (current frame of their live <img>). Returns true when any
 * texture changed. Budget: stops after `budgetMs`.
 */
export function tickAnims(now: number, budgetMs: number): boolean {
  let changed = false;
  const t0 = performance.now();
  for (const fam of families.values()) {
    for (const e of fam.values()) {
      const a = e.anim;
      if (!a || a.failed || e.state !== 'ready' || !e.tex) continue;
      if (now - a.wantAt > 600 || a.wantFps <= 0) {
        // nobody showed it for 3 s (scrolled away, other view): let its clock stop
        if (a.src && now - a.wantAt > 3000) {
          a.src.release?.();
          a.src = null;
          a.canvas = null;
          a.region = null;
        }
        continue;
      }
      if (now - a.last < 1000 / a.wantFps - 4) continue;
      if (!a.src) {
        if (!a.loading && clockCount() < clockCap()) {
          a.loading = true;
          void e.req.anim!().then((s) => {
            a.src = s;
            a.loading = false;
            if (!s) a.failed = true;
          });
        }
        continue;
      }
      if (performance.now() - t0 > budgetMs) return changed;
      a.last = now;
      if (rasterAnim(e, a)) changed = true;
    }
  }
  return changed;
}

/** Measuring: time and count of animated re-rasters, per texture family. */
export const animStats = { ms: 0, n: 0, px: 0, byFamily: new Map<string, { ms: number; n: number; px: number }>() };

const NORASTER = typeof location !== 'undefined' && /noraster/.test(location.search);

function rasterAnim(e: TexEntry, a: AnimState): boolean {
  if (NORASTER) return false;
  const t0 = performance.now();
  const r = rasterAnimInner(e, a);
  const dt = performance.now() - t0;
  animStats.ms += dt;
  animStats.n++;
  const px = a.region ? a.region[2] * a.region[3] : 0;
  animStats.px += px;
  const f = animStats.byFamily.get(e.family) ?? { ms: 0, n: 0, px };
  f.ms += dt;
  f.n++;
  animStats.byFamily.set(e.family, f);
  return r;
}

function rasterAnimInner(e: TexEntry, a: AnimState): boolean {
  const s = a.src!;
  if (!a.region) {
    if (!s.rects) a.region = [0, 0, e.w, e.h];
    else {
      const kx = e.w / s.vw;
      const ky = e.h / s.vh;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const r of s.rects) {
        x0 = Math.min(x0, r[0] * kx);
        y0 = Math.min(y0, r[1] * ky);
        x1 = Math.max(x1, (r[0] + r[2]) * kx);
        y1 = Math.max(y1, (r[1] + r[3]) * ky);
      }
      x0 = Math.max(0, Math.floor(x0) - 1);
      y0 = Math.max(0, Math.floor(y0) - 1);
      x1 = Math.min(e.w, Math.ceil(x1) + 1);
      y1 = Math.min(e.h, Math.ceil(y1) + 1);
      a.region = x1 > x0 && y1 > y0 ? [x0, y0, x1 - x0, y1 - y0] : [0, 0, 0, 0];
    }
  }
  const [rx, ry, rw, rh] = a.region;
  if (rw <= 0 || rh <= 0) return false;
  let first = false;
  if (!a.canvas) {
    a.canvas = document.createElement('canvas');
    a.canvas.width = rw;
    a.canvas.height = rh;
    first = true;
  }
  const ctx = a.canvas.getContext('2d');
  if (!ctx) return false;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, -rx, -ry);
  if (s.rects && !first) {
    const kx = e.w / s.vw;
    const ky = e.h / s.vh;
    ctx.beginPath();
    for (const r of s.rects) ctx.rect(Math.floor(r[0] * kx) - 1, Math.floor(r[1] * ky) - 1, Math.ceil(r[2] * kx) + 2, Math.ceil(r[3] * ky) + 2);
    ctx.clip();
  }
  ctx.clearRect(rx, ry, rw, rh);
  try {
    ctx.drawImage(s.img, 0, 0, e.w, e.h);
  } catch {
    ctx.restore();
    a.failed = true;
    return false;
  }
  ctx.restore();
  uploadSub(e.tex!, rx, ry, a.canvas);
  return true;
}
