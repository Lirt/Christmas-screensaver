// One GL stage (GlScene) and the page-wide render loop (one requestAnimationFrame for all GL stages).
// A GlScene knows its layers and items, the view transform (stage px -> host px), its canvas size and whether it is
// on screen. It draws only when something changed (items, view, size, a texture became ready, a code frame) or, when
// something in it animates, at a frame cap by tier and mode. Offscreen / covered / zero-size stages are skipped.
import { LAYERS, STAGE_H, STAGE_W, baseLayerUrl, stickerUrl, type Effect, type Item, type Layer, type SvgItem } from '@shared';
import { brushParts, lightsParts, neonGlowSprite, sketchParts, SKETCH_LABEL, SKETCH_STROKE } from '../Drawn';
import { SPRITE_RES, SPRITE_RES_LITE } from '../Sprite';
import { getQuality, type Quality } from '../quality';
import { loadSvgInfo, peekSvgInfo, stillSrc } from '../svgInfo';
import { defaultSvgSrc } from '../ItemView';
import { begin, beginSolo, createTexture, drawQuad, getGl, glCanvasElement, present, upload, uploadPixels, deleteTexture, type PresentTarget } from './context';
import { addFxBounce, around, effectPose, haloOpacity, itemMatrix, itemPhase, matScale, mul, scale as scaleM, translate, type Mat } from './effects';
import { loadImage, rasterGlowLight, rasterMissing, rasterPicture, rasterShadow, rasterSketch, rasterSky, rasterSprite, rasterSvgBody } from './raster';
import { animSource } from './svgAnim';
import { evalTiming, peekBasePlan, type BasePlan } from './baseAnim';
import { animStats, lookup, releaseAllAnims, setTextureReadyHandler, sweep, textureStats, tickAnims, wantAnim, type TexEntry, type TexReq } from './textures';
import { itemFxState, subscribeItemFx } from './itemFx';

export type GlMode = 'full' | 'grid' | 'edit';

/** Device pixel ratio cap of the stage canvas per tier. */
const DPR_CAP: Record<Quality, number> = { high: 2, medium: 1.5, low: 1.25 };
/** Frame caps while something animates (effects, twinkles): live views and wall tiles. */
const FPS: Record<'live' | 'grid', Record<Quality, number>> = {
  live: { high: 60, medium: 30, low: 30 },
  grid: { high: 30, medium: 20, low: 15 },
};
/** Animated SVG art re-raster caps. */
const ANIM_FPS: Record<'live' | 'grid', Record<Quality, number>> = {
  live: { high: 30, medium: 20, low: 12 },
  grid: { high: 10, medium: 8, low: 6 },
};

/** Debug switches for measuring (?gldebug=nocode,noanim,nofx). */
const DEBUG = new Set(typeof location !== 'undefined' ? (new URLSearchParams(location.search).get('gldebug') ?? '').split(',') : []);
export const debugFlag = (f: string) => DEBUG.has(f);

const reducedMotion = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function canvasRatio(q: Quality = getQuality()): number {
  const dpr = typeof devicePixelRatio === 'number' && devicePixelRatio > 0 ? devicePixelRatio : 1;
  return Math.min(dpr, DPR_CAP[q]);
}

// ---------- fixed textures ----------

let skyTex: WebGLTexture | null = null;
let lightTex: WebGLTexture | null = null;
function fixedTex(which: 'sky' | 'light'): WebGLTexture | null {
  if (which === 'sky') {
    if (!skyTex && (skyTex = createTexture())) upload(skyTex, rasterSky());
    return skyTex;
  }
  if (!lightTex && (lightTex = createTexture())) upload(lightTex, rasterGlowLight());
  return lightTex;
}

// ---------- per item draw parts ----------

type Rect = [number, number, number, number]; // x0, y0, x1, y1 in item px

interface Part {
  /** Texture request, or a live code texture ('code'), or the glow light ('light'). */
  req: TexReq | 'code' | 'light';
  rect: Rect;
  /** Which transform: the content (all effects) or the glow light. */
  level: 'inner' | 'light';
  /** Halo twinkle group delay (s, positive offset), or undefined. */
  halo?: number;
  /** Fraction of the needed resolution (sprites are blurry: half). */
  res?: number;
  /** Animated SVG texture. */
  anim?: boolean;
  /** Animated SVG picture: drawn natively (baseAnim.ts) when its SMIL is simple; `req` is then the still picture. */
  native?: { src0: string; still: string };
}

interface Entry {
  item: Item;
  base: Mat;
  effects: Effect[];
  phase: number;
  parts: Part[] | null;
  /** svgInfo not loaded yet: parts are built when it is. */
  waiting: boolean;
  svgSrc: string | null;
}

const dataKeys = new WeakMap<object, string>();
function dataKey(item: Item): string {
  let k = dataKeys.get(item.data);
  if (k === undefined) {
    k = JSON.stringify(item.data);
    dataKeys.set(item.data, k);
  }
  return k;
}

const SAME_RATIO = 0.015;
const GLOW_LIVE = { blur: 8, color: 'rgba(255, 226, 122, 0.7)' };
const GLOW_GRID = { blur: 24, color: 'rgba(255, 197, 49, 0.95)' };

function rectSize(r: Rect): [number, number] {
  return [r[2] - r[0], r[3] - r[1]];
}

/** Drop-shadow glow part from a content part (rasterised from the same maker, blurred). */
function shadowPart(main: Part, glow: { blur: number; color: string }): Part | null {
  if (typeof main.req !== 'object') return null;
  const src = main.req;
  const [sw, sh] = rectSize(main.rect);
  const m = glow.blur * 1.6;
  const rect: Rect = [main.rect[0] - m, main.rect[1] - m, main.rect[2] + m, main.rect[3] + m];
  const aspect = (sw + 2 * m) / (sh + 2 * m);
  const req: TexReq = {
    family: `glow:${src.family}`,
    content: `${src.content}|${glow.blur}|${glow.color}|${Math.round(sw)}x${Math.round(sh)}`,
    aspect,
    prio: 3,
    maxSide: 512,
    make: async (w, h) => {
      const k = w / (sw + 2 * m);
      const iw = Math.max(1, Math.round(sw * k));
      const ih = Math.max(1, Math.round(sh * k));
      const s = await src.make(iw, ih);
      if (!s) return null;
      return rasterShadow(s as CanvasImageSource, sw, sh, glow.blur, glow.color, m, w, h);
    },
  };
  return { req, rect, level: 'inner', res: 0.5 };
}

interface BuildCtx {
  mode: GlMode;
  quality: Quality;
  lite: boolean;
}

/** Content parts of an item (back to front), or null while its picture info is loading. */
function contentParts(item: Item, svgSrc: string | null, c: BuildCtx, onInfo: () => void): Part[] | null {
  const box: Rect = [0, 0, item.w, item.h];
  switch (item.kind) {
    case 'sticker':
    case 'svg':
    case 'image': {
      const src0 = item.kind === 'sticker' ? stickerUrl(item.data.sticker) : item.kind === 'svg' ? svgSrc : item.data.src;
      if (!src0) {
        const req: TexReq = {
          family: `missing`,
          content: `${Math.round(item.w)}x${Math.round(item.h)}`,
          aspect: item.w / Math.max(1, item.h),
          prio: 2,
          make: async (w, h) => rasterMissing(item.w, item.h, w, h),
        };
        return [{ req, rect: box, level: 'inner' }];
      }
      const svg = item.kind !== 'image';
      let ratio: number | null = null;
      let animated = false;
      if (svg) {
        const info = peekSvgInfo(src0);
        if (!info) {
          void loadSvgInfo(src0).then(onInfo);
          return null;
        }
        ratio = info.ratio;
        animated = info.animated;
      }
      const still = svg ? stillSrc(src0) : src0;
      let rect = box;
      if (svg && ratio) {
        const boxRatio = item.w > 0 ? item.h / item.w : 1;
        if (Math.abs(boxRatio - ratio) / ratio < SAME_RATIO) {
          // object-fit: contain
          const w = Math.min(item.w, item.h / ratio);
          const h = w * ratio;
          rect = [(item.w - w) / 2, (item.h - h) / 2, (item.w + w) / 2, (item.h + h) / 2];
        }
      }
      const req: TexReq = {
        family: `pic:${src0}`,
        content: animated ? `${still}|live` : still,
        aspect: svg && ratio ? 1 / ratio : svg ? item.w / Math.max(1, item.h) : null,
        prio: 1,
        make: (w, h) => rasterPicture(still, w, h),
        anim: animated ? () => animSource(src0, false) : undefined,
      };
      return [{ req, rect, level: 'inner', anim: animated, native: animated ? { src0, still } : undefined }];
    }
    case 'brush': {
      const p = brushParts(item);
      const u = item.w / (p.vw || 1);
      const rect: Rect = [-p.pad * u, -p.pad * u, item.w + p.pad * u, item.h + p.pad * u];
      const parts: Part[] = [];
      if (p.neon) {
        const g = neonGlowSprite(p.neon.d, p.neon.color, p.neon.sz, item.data.box, item.w, item.h);
        const f = g.frame;
        parts.push({
          req: {
            family: `neon:${item.id}`,
            content: g.key,
            aspect: f.width / Math.max(1, f.height),
            prio: 2,
            maxSide: 1400,
            make: async (w, h) => rasterSprite(f.width, f.height, g.draw, w, h),
          },
          rect: [f.left, f.top, f.left + f.width, f.top + f.height],
          level: 'inner',
          res: c.lite ? SPRITE_RES_LITE : SPRITE_RES,
        });
      }
      parts.push({
        req: {
          family: `drawn:${item.id}`,
          content: `${item.w}x${item.h}|${dataKey(item)}`,
          aspect: (rect[2] - rect[0]) / Math.max(1, rect[3] - rect[1]),
          prio: 1,
          make: (w, h) => rasterSvgBody(p.body, p.vw, p.vh, p.pad, w, h),
        },
        rect,
        level: 'inner',
      });
      return parts;
    }
    case 'lights': {
      const twinkle = c.quality !== 'low';
      const p = lightsParts(item, true, c.lite, 'g');
      const u = item.w / (p.vw || 1);
      const rect: Rect = [-p.pad * u, -p.pad * u, item.w + p.pad * u, item.h + p.pad * u];
      const parts: Part[] = [];
      const f = p.frame;
      for (let g = 0; g < p.groups; g++) {
        const draw = p.drawGroup(g);
        parts.push({
          req: {
            family: `halo:${item.id}:${g}/${p.groups}`,
            content: p.haloKey,
            aspect: f.width / Math.max(1, f.height),
            prio: 2,
            maxSide: 1400,
            make: async (w, h) => rasterSprite(f.width, f.height, draw, w, h),
          },
          rect: [f.left, f.top, f.left + f.width, f.top + f.height],
          level: 'inner',
          res: c.lite ? SPRITE_RES_LITE : SPRITE_RES,
          halo: p.on && twinkle ? -p.delay(g) : undefined,
        });
      }
      parts.push({
        req: {
          family: `drawn:${item.id}`,
          content: `${item.w}x${item.h}|${dataKey(item)}`,
          aspect: (rect[2] - rect[0]) / Math.max(1, rect[3] - rect[1]),
          prio: 1,
          make: (w, h) => rasterSvgBody(p.body, p.vw, p.vh, p.pad, w, h),
        },
        rect,
        level: 'inner',
      });
      return parts;
    }
    case 'sketch': {
      const p = sketchParts(item);
      return [
        {
          req: {
            family: `drawn:${item.id}`,
            content: `${item.w}x${item.h}|${dataKey(item)}`,
            aspect: item.w / Math.max(1, item.h),
            prio: 1,
            make: (w, h) => rasterSketch(item.w, item.h, p.d, p.vw, p.vh, SKETCH_STROKE, p.fs, SKETCH_LABEL, w, h),
          },
          rect: box,
          level: 'inner',
        },
      ];
    }
    case 'code':
    case 'tixy':
      return [{ req: 'code', rect: box, level: 'inner' }];
    default:
      return [];
  }
}

function buildParts(e: Entry, c: BuildCtx, onInfo: () => void): Part[] | null {
  const content = contentParts(e.item, e.svgSrc, c, onInfo);
  if (!content) return null;
  if (!e.effects.includes('glow')) return content;
  const parts: Part[] = [];
  const low = c.quality === 'low';
  const grid = c.mode === 'grid';
  // the light behind (::before): animated on high/medium live views, static 0.8 on low, none in grid mode
  if (low || !grid) parts.push({ req: 'light', rect: [-0.22 * e.item.w, -0.22 * e.item.h, 1.22 * e.item.w, 1.22 * e.item.h], level: 'light' });
  if (!low) {
    const main = content[content.length - 1];
    const sh = shadowPart(main, grid ? GLOW_GRID : GLOW_LIVE);
    if (sh) parts.push(sh);
  }
  return parts.concat(content);
}

// ---------- the scene ----------

export interface SceneProps {
  baseId: string | null;
  layers: Record<Layer, Item[]>;
  visibleLayers: Layer[] | null;
  mode: GlMode;
  lite: boolean;
  quality: Quality;
  resolveSvgSrc?: (item: SvgItem) => string | null | undefined;
}

interface CodeTex {
  tex: WebGLTexture;
  w: number;
  h: number;
}

const BASE_ORDER = 0;
const clockOrigin = performance.now();

export class GlScene {
  readonly canvas: HTMLCanvasElement;
  private target: PresentTarget;
  private props: SceneProps | null = null;
  private entries = new Map<Item, Entry>();
  private list: { layer: Layer; entries: Entry[] }[] = [];
  private code = new Map<string, CodeTex>();
  // view
  private view = { scale: 0, tx: 0, ty: 0 };
  private cssW = 0;
  private cssH = 0;
  private stageBox: HTMLElement | null = null;
  private liveUntil = 0;
  private lastScaleChange = 0;
  private settleTimer: ReturnType<typeof setTimeout> | null = null;
  // state
  visible = true;
  paused = false;
  dirty = true;
  private lastDraw = 0;
  /** fps this stage needs right now (0 = static), from its last draw. */
  needFps = 0;
  private usesAnim = false;
  private disposed = false;
  private onVisible = new Set<() => void>();

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'stage-gl-canvas';
    this.canvas.setAttribute('aria-hidden', 'true');
    this.target = { canvas: this.canvas, ctx: null };
    scenes.add(this);
    arrangeSolo();
  }

  /** The element the scene's picture goes into (GlView mounts it). */
  holder: HTMLElement | null = null;
  /** This scene shows the shared GL canvas itself (the only GL stage on the page). */
  solo = false;

  setHolder(el: HTMLElement | null) {
    this.holder = el;
    if (el && !this.canvas.parentNode) el.appendChild(this.canvas);
    arrangeSolo();
  }

  /** Solo on/off: show the shared canvas instead of our own (or back). */
  setSolo(on: boolean) {
    const gc = glCanvasElement();
    if (!gc || !this.holder) on = false;
    if (on === this.solo && (!on || gc?.parentNode === this.holder)) return;
    this.solo = on;
    if (on && gc && this.holder) {
      gc.className = 'stage-gl-canvas';
      this.canvas.style.display = 'none';
      this.holder.appendChild(gc);
    } else {
      if (gc && gc.parentNode === this.holder) gc.remove();
      this.canvas.style.display = '';
    }
    this.invalidate();
  }

  dispose() {
    this.disposed = true;
    scenes.delete(this);
    this.setSolo(false);
    this.holder = null;
    arrangeSolo();
    if (scenes.size === 0) releaseAllAnims();
    for (const c of this.code.values()) deleteTexture(c.tex);
    this.code.clear();
    if (this.settleTimer) clearTimeout(this.settleTimer);
  }

  setProps(p: SceneProps) {
    const prev = this.props;
    this.props = p;
    const ctxChanged = !prev || prev.mode !== p.mode || prev.lite !== p.lite || prev.quality !== p.quality || prev.resolveSvgSrc !== p.resolveSvgSrc;
    if (ctxChanged) this.entries.clear();
    const next = new Map<Item, Entry>();
    this.list = [];
    for (const layer of LAYERS) {
      if (p.visibleLayers && !p.visibleLayers.includes(layer)) continue;
      const entries: Entry[] = [];
      for (const it of p.layers[layer]) {
        let e = this.entries.get(it);
        if (!e) {
          const svgSrc = it.kind === 'svg' ? (p.resolveSvgSrc?.(it) ?? defaultSvgSrc(it)) : null;
          const effects = it.effects?.length ? it.effects : [];
          e = {
            item: it,
            base: itemMatrix(it.x, it.y, it.w, it.h, it.rot, !!it.flip, it.tiltX || 0, it.tiltY || 0),
            effects,
            phase: itemPhase(it.id),
            parts: null,
            waiting: false,
            svgSrc,
          };
        }
        next.set(it, e);
        entries.push(e);
      }
      this.list.push({ layer, entries });
    }
    this.entries = next;
    // drop code textures of items that are gone
    for (const [id, c] of this.code) {
      if (!p.layers.sky.concat(p.layers.back, p.layers.middle, p.layers.front).some((i) => i.id === id)) {
        deleteTexture(c.tex);
        this.code.delete(id);
      }
    }
    this.invalidate();
  }

  setView(t: { scale: number; tx: number; ty: number }, cssW: number, cssH: number, transition: string | undefined, stageBox: HTMLElement | null) {
    const v = this.view;
    const now = performance.now();
    if (v.scale !== t.scale || v.tx !== t.tx || v.ty !== t.ty) {
      if (v.scale !== t.scale) {
        this.lastScaleChange = now;
        if (this.settleTimer) clearTimeout(this.settleTimer);
        this.settleTimer = setTimeout(() => this.invalidate(), 300);
      }
      const m = transition && transition !== 'none' ? /([\d.]+)(m?s)/.exec(transition) : null;
      if (m && v.scale > 0) this.liveUntil = now + parseFloat(m[1]) * (m[2] === 's' ? 1000 : 1) + 80;
      this.view = { scale: t.scale, tx: t.tx, ty: t.ty };
    }
    this.cssW = cssW;
    this.cssH = cssH;
    this.stageBox = stageBox;
    this.invalidate();
  }

  setVisible(v: boolean) {
    if (this.visible === v) return;
    this.visible = v;
    for (const l of this.onVisible) l();
    if (v) this.invalidate();
  }

  setPaused(p: boolean) {
    if (this.paused === p) return;
    this.paused = p;
    for (const l of this.onVisible) l();
    if (!p) this.invalidate();
  }

  /** Should code items run (visible and not covered)? */
  get active(): boolean {
    return this.visible && !this.paused;
  }

  subscribeActive = (l: () => void) => {
    this.onVisible.add(l);
    return () => this.onVisible.delete(l);
  };

  /** A code/tixy frame: upload, close, redraw. */
  codeFrame(id: string, bm: ImageBitmap) {
    try {
      if (this.disposed || !getGl()) return;
      let c = this.code.get(id);
      if (!c) {
        const tex = createTexture();
        if (!tex) return;
        c = { tex, w: 0, h: 0 };
        this.code.set(id, c);
      }
      upload(c.tex, bm);
      c.w = bm.width;
      c.h = bm.height;
      this.invalidate();
    } finally {
      bm.close();
    }
  }

  /** A code/tixy frame as raw RGBA (sandbox pixels mode): upload (the buffer is only valid during the call). */
  codePixels(id: string, data: Uint8Array, w: number, h: number) {
    if (this.disposed || !getGl() || w <= 0 || h <= 0) return;
    let c = this.code.get(id);
    if (!c) {
      const tex = createTexture();
      if (!tex) return;
      c = { tex, w: 0, h: 0 };
      this.code.set(id, c);
    }
    uploadPixels(c.tex, w, h, data, c.w === w && c.h === h);
    c.w = w;
    c.h = h;
    this.invalidate();
  }

  invalidate() {
    this.dirty = true;
    wake();
  }

  /** Draw now if due. */
  frame(now: number) {
    if (this.disposed || !this.props) return;
    if (!this.visible || this.paused || this.cssW <= 0 || this.cssH <= 0) return;
    const live = now < this.liveUntil;
    const due = this.dirty || live || (this.needFps > 0 && now - this.lastDraw >= 1000 / this.needFps - 3);
    if (!due) return;
    this.dirty = false;
    this.lastDraw = now;
    this.draw(now, live);
  }

  get drawable(): boolean {
    return this.visible && !this.paused && this.cssW > 0 && this.cssH > 0;
  }

  get pendingLive(): boolean {
    return performance.now() < this.liveUntil;
  }

  get animatedNow(): boolean {
    return this.visible && !this.paused && this.needFps > 0;
  }

  get usesAnimTextures(): boolean {
    return this.usesAnim;
  }

  private draw(now: number, live: boolean) {
    const p = this.props!;
    const q = p.quality;
    const pr = canvasRatio(q);
    const W = Math.max(1, Math.round(this.cssW * pr));
    const H = Math.max(1, Math.round(this.cssH * pr));
    let { scale: s, tx, ty } = this.view;
    if (live && this.stageBox) {
      const tf = getComputedStyle(this.stageBox).transform;
      if (tf && tf !== 'none') {
        try {
          const m = new DOMMatrixReadOnly(tf);
          s = m.a;
          tx = m.e;
          ty = m.f;
        } catch {
          /* keep the target */
        }
      }
    }
    if (!(s > 0)) return;
    const k = s * pr;
    const V: Mat = [k, 0, 0, k, tx * pr, ty * pr];
    const clip: [number, number, number, number] = [tx * pr, ty * pr, (tx + STAGE_W * s) * pr, (ty + STAGE_H * s) * pr];
    if (!(this.solo ? beginSolo(W, H, clip) : begin(W, H, clip))) return;
    const settled = !live && now - this.lastScaleChange > 250;
    const grid = p.mode === 'grid';
    const frozen = grid && q !== 'high';
    const t = reducedMotion ? null : frozen ? 0 : (now - clockOrigin) / 1000;
    const animFps = ANIM_FPS[grid ? 'grid' : 'live'][q];
    const fxFps = FPS[grid ? 'grid' : 'live'][q];
    let needFx = false;
    let usesAnim = false;
    let usesNative = false;
    const bctx: BuildCtx = { mode: p.mode, quality: q, lite: p.lite };
    const fx = itemFxState();

    const drawTex = (req: TexReq, m: Mat, rect: Rect, alpha: number, res = 1, anim = false) => {
      const [rw, rh] = rectSize(rect);
      // needed px: the rect's size on the canvas
      const [sx, sy] = matScale(m, rect[0], rect[1], rw, rh);
      const e: TexEntry | null = lookup(req, rw * sx * res, rh * sy * res, settled, now);
      if (!e || !e.tex) return;
      if (anim && t !== null) {
        wantAnim(e, animFps, now);
        usesAnim = true;
      }
      drawQuad(e.tex, mul(m, [rw, 0, 0, rh, rect[0], rect[1]]), alpha);
    };

    for (const { layer, entries } of this.list) {
      if (layer === 'sky') {
        const sky = fixedTex('sky');
        if (sky) drawQuad(sky, mul(V, [STAGE_W, 0, 0, STAGE_H, 0, 0]), 1);
      }
      if (p.baseId) {
        const src0 = baseLayerUrl(p.baseId, layer);
        const info = peekSvgInfo(src0);
        if (!info) void loadSvgInfo(src0).then(() => this.invalidate());
        else {
          const still = stillSrc(src0);
          // animated base art: natively in GL when its SMIL is simple (baseAnim.ts), else the live capture
          const plan = info.animated && !DEBUG.has('noanim') ? peekBasePlan(src0) : null;
          if (plan === undefined) {
            drawTex(baseReq(src0, still, false), V, [0, 0, STAGE_W, STAGE_H], 1);
            this.later(300);
          } else if (plan) {
            if (this.drawNative(baseReq(src0, still, false), src0, still, plan, V, [0, 0, STAGE_W, STAGE_H], 1, settled, now, t)) usesNative = true;
          } else {
            drawTex(baseReq(src0, still, info.animated), V, [0, 0, STAGE_W, STAGE_H], 1, 1, info.animated);
          }
        }
      }
      for (const e of entries) {
        const it = e.item;
        if (fx.hidden.has(it.id)) continue;
        if (!e.parts && !e.waiting) {
          e.parts = buildParts(e, bctx, () => {
            e.waiting = false;
            this.invalidate();
          });
          e.waiting = !e.parts;
        }
        if (!e.parts) continue;
        let base = e.base;
        const b = fx.bounce.get(it.id);
        if (b !== undefined) {
          const bt = (now - b) / 1000;
          const v = addFxBounce(bt);
          if (v) {
            const oy = e.effects.includes('sway') && !e.effects.includes('glow') ? it.h : it.h / 2;
            base = mul(base, around(mul(translate(0, v[2] * it.h), scaleM(v[0], v[1])), it.w / 2, oy));
            needFx = true;
          }
        }
        const lt = t === null ? null : t + e.phase;
        const pose = effectPose(e.effects, it.w, it.h, lt);
        if (e.effects.length && t !== null && !frozen) needFx = true;
        const M = mul(V, mul(base, pose.inner));
        for (const part of e.parts) {
          if (part.req === 'light') {
            const tex = fixedTex('light');
            if (!tex) continue;
            const low = q === 'low';
            const ls = low || lt === null ? 1 : pose.lightScale;
            const la = low ? 0.8 : lt === null ? 1 : pose.lightOpacity;
            const LM = mul(V, mul(base, around(scaleM(ls), it.w / 2, it.h / 2)));
            const [rw, rh] = rectSize(part.rect);
            drawQuad(tex, mul(LM, [rw, 0, 0, rh, part.rect[0], part.rect[1]]), la);
            continue;
          }
          if (part.req === 'code') {
            const c = this.code.get(it.id);
            if (!c) continue;
            const [rw, rh] = rectSize(part.rect);
            drawQuad(c.tex, mul(M, [rw, 0, 0, rh, part.rect[0], part.rect[1]]), pose.opacity);
            continue;
          }
          let alpha = pose.opacity;
          if (part.halo !== undefined) {
            if (t !== null) {
              alpha *= haloOpacity((frozen ? 0 : t) + part.halo);
              if (!frozen) needFx = true;
            }
          }
          if (part.native && !DEBUG.has('noanim')) {
            const plan = peekBasePlan(part.native.src0);
            if (plan === undefined) {
              drawTex(stillOf(part.req), M, part.rect, alpha);
              this.later(300);
              continue;
            }
            if (plan) {
              if (this.drawNative(stillOf(part.req), part.native.src0, part.native.still, plan, M, part.rect, alpha, settled, now, t)) usesNative = true;
              continue;
            }
          }
          drawTex(part.req, M, part.rect, alpha, part.res ?? 1, part.anim);
        }
      }
    }
    if (!this.solo) present(this.target);
    this.usesAnim = usesAnim;
    this.needFps = Math.max(needFx ? fxFps : 0, usesAnim || (usesNative && t !== null) ? animFps : 0);
  }

  private laterTimer: ReturnType<typeof setTimeout> | null = null;
  /** Redraw in a while (something is loading that has no ready callback). */
  private later(ms: number) {
    if (this.laterTimer) return;
    this.laterTimer = setTimeout(() => {
      this.laterTimer = null;
      this.invalidate();
    }, ms);
  }

  /**
   * Animated SVG drawn natively (baseAnim.ts): holes texture + per region mix of two state rasters, in the picture
   * rect `rect` (item px, M: item px -> canvas px). False = not ready yet (the still picture is drawn instead).
   */
  private drawNative(stillReq: TexReq, src0: string, still: string, plan: BasePlan, M: Mat, rect: Rect, alpha: number, settled: boolean, now: number, t: number | null): boolean {
    const [rw0, rh0] = rectSize(rect);
    const [kx, ky] = matScale(M, rect[0], rect[1], rw0, rh0);
    const ux = rw0 / plan.vw; // item px per SVG unit
    const uy = rh0 / plan.vh;
    const [cx, cy, cw, ch] = plan.crop;
    const states: WebGLTexture[] = [];
    for (let i = 0; i < plan.stateUrls.length; i++) {
      const e = lookup(stateReq(src0, plan, i), cw * ux * kx, ch * uy * ky, settled, now);
      if (!e?.tex) break;
      states.push(e.tex);
    }
    const holes = states.length === plan.stateUrls.length ? lookup(holesReq(src0, still, plan), rw0 * kx, rh0 * ky, settled, now) : null;
    if (!holes?.tex || holes.content !== 'holes') {
      const e = lookup(stillReq, rw0 * kx, rh0 * ky, settled, now);
      if (e?.tex) drawQuad(e.tex, mul(M, [rw0, 0, 0, rh0, rect[0], rect[1]]), alpha);
      return false;
    }
    drawQuad(holes.tex, mul(M, [rw0, 0, 0, rh0, rect[0], rect[1]]), alpha);
    const tt = t ?? 0;
    for (const r of plan.regions) {
      let [a, b, f] = evalTiming(r.timing, tt);
      if (a < 0) a = b = 0;
      const [rx, ry, rw, rh] = r.rect;
      const uv: [number, number, number, number] = [(rx - cx) / cw, (ry - cy) / ch, rw / cw, rh / ch];
      const m = mul(M, [rw * ux, 0, 0, rh * uy, rect[0] + rx * ux, rect[1] + ry * uy]);
      drawQuad(states[a], m, alpha, uv, states[b], a === b ? 0 : f);
    }
    return true;
  }
}

const nativeReqs = new Map<string, TexReq>();
function stateReq(src0: string, plan: BasePlan, i: number): TexReq {
  const key = `${src0}|state|${i}`;
  let r = nativeReqs.get(key);
  if (!r) {
    const [cx, cy, cw, ch] = plan.crop;
    const url = plan.stateUrls[i];
    r = {
      family: `bstate:${src0}:${i}`,
      content: 'state',
      aspect: cw / ch,
      prio: BASE_ORDER,
      make: async (w, h) => {
        const img = await loadImage(url);
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d');
        if (!ctx) return null;
        const kx = w / cw;
        const ky = h / ch;
        ctx.drawImage(img, -cx * kx, -cy * ky, plan.vw * kx, plan.vh * ky);
        return c;
      },
    };
    nativeReqs.set(key, r);
  }
  return r;
}
function holesReq(src0: string, still: string, plan: BasePlan): TexReq {
  const key = `${src0}|holes`;
  let r = nativeReqs.get(key);
  if (!r) {
    r = {
      family: `pic:${src0}`,
      content: 'holes',
      aspect: plan.vw / plan.vh,
      prio: BASE_ORDER,
      make: async (w, h) => {
        const c = await rasterPicture(still, w, h);
        const ctx = c.getContext('2d');
        if (!ctx) return null;
        const kx = w / plan.vw;
        const ky = h / plan.vh;
        // inward by a pixel: the region quads cover the hole and a thin ring (no seam from filtering)
        for (const { rect: [x, y, rw, rh] } of plan.regions) {
          const x0 = Math.ceil(x * kx) + 1;
          const y0 = Math.ceil(y * ky) + 1;
          const x1 = Math.floor((x + rw) * kx) - 1;
          const y1 = Math.floor((y + rh) * ky) - 1;
          if (x1 > x0 && y1 > y0) ctx.clearRect(x0, y0, x1 - x0, y1 - y0);
        }
        return c;
      },
    };
    nativeReqs.set(key, r);
  }
  return r;
}

/** The same picture request without the live animation (for drawing the still while a native plan loads). */
const stills = new WeakMap<TexReq, TexReq>();
function stillOf(req: TexReq): TexReq {
  if (!req.anim) return req;
  let r = stills.get(req);
  if (!r) {
    r = { ...req, anim: undefined, content: req.content.replace(/\|live$/, '') };
    stills.set(req, r);
  }
  return r;
}

const baseReqs = new Map<string, TexReq>();
function baseReq(src0: string, still: string, animated: boolean): TexReq {
  const key = `${src0}|${animated}`;
  let r = baseReqs.get(key);
  if (!r) {
    r = {
      family: `pic:${src0}`,
      content: animated ? `${still}|live` : still,
      aspect: STAGE_W / STAGE_H,
      prio: BASE_ORDER,
      make: (w, h) => rasterPicture(still, w, h),
      anim: animated ? () => animSource(src0, true) : undefined,
    };
    baseReqs.set(key, r);
  }
  return r;
}

// ---------- the loop ----------

const scenes = new Set<GlScene>();
let raf = 0;
let lastSweep = 0;

/** Exactly one GL stage with a holder: it shows the shared canvas itself (no copy). Otherwise nobody does. */
function arrangeSolo() {
  const live = [...scenes].filter((s) => s.holder);
  const solo = live.length === 1 ? live[0] : null;
  for (const s of scenes) if (s !== solo) s.setSolo(false);
  solo?.setSolo(true);
}

function wake() {
  if (raf || typeof requestAnimationFrame === 'undefined') return;
  raf = requestAnimationFrame(loop);
}

subscribeItemFx(() => {
  for (const s of scenes) s.dirty = true;
  wake();
});

setTextureReadyHandler(() => {
  for (const s of scenes) s.dirty = true;
  wake();
});

if (typeof window !== 'undefined') {
  (window as unknown as { __xmasGlStats: unknown }).__xmasGlStats = () => ({
    ...textureStats(),
    scenes: scenes.size,
    anim: { ms: Math.round(animStats.ms), n: animStats.n, fam: [...animStats.byFamily].map(([k, v]) => `${k.slice(-40)} ${v.n}x ${(v.ms / Math.max(1, v.n)).toFixed(1)}ms ${v.px}px`) },
  });
}

function loop(now: number) {
  raf = 0;
  if (typeof document !== 'undefined' && document.hidden) return; // visibilitychange wakes us
  // animated SVG textures first (they are drawn by the stages below)
  if (!DEBUG.has('noanim') && tickAnims(now, 10)) for (const s of scenes) if (s.usesAnimTextures) s.dirty = true;
  let again = false;
  for (const s of scenes) {
    s.frame(now);
    if ((s.dirty && s.drawable) || s.animatedNow || s.pendingLive) again = true;
  }
  if (now - lastSweep > 5000) {
    lastSweep = now;
    sweep(now);
  }
  if (again) wake();
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      for (const s of scenes) s.dirty = true;
      wake();
    }
  });
}

