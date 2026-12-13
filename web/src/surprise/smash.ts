// Smashing: shake a wall tile and fly its `.stage-item` elements off, then fly them back.
//
// Items are animated with the Web Animations API (transform + opacity only, composited). That means the items'
// own inline styles (which React owns) are never touched: the original `transform` is only read to compose the
// keyframes, and "restoring" is just cancelling our animations. If React replaces a node, it is already back.
// Tile elements get CSS classes (cert-smashed / cert-shake / cert-settle) which are all removed again on cleanup.

const ITEM_SELECTOR = '.stage-item';
/** At most this many flying items per tile, and per wall (the rest of the items just stay put). */
export const MAX_FLYING_PER_TILE = 60;
export const MAX_FLYING_TOTAL = 720;
const SHAKE_MS = 600;

export interface SmashContext {
  /** Centre of Čert in client px. */
  certX: number;
  certY: number;
  /** Where his sack is, client px (a few items get grabbed into it). */
  sackX: number;
  sackY: number;
  reduced: boolean;
}

interface Flight {
  /** Local-frame vector (px in the item's own coordinate system) of the far point. */
  x: number;
  y: number;
  peak: number;
  rot: number;
  scale: number;
  grabbed: boolean;
}

interface TileRec {
  el: HTMLElement;
  id: string;
  /** Animation currently holding each flown item away from home. */
  anims: Map<HTMLElement, { anim: Animation; flight: Flight }>;
  /** Client scale of the stage inside this tile (client px per stage px). */
  k: number;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const sign = (n: number) => (n < 0 ? -1 : 1);

function shuffleInPlace<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return arr;
}

/** Stable id of a tile element, whatever data attribute the wall uses. */
export function tileIdOf(el: Element, index: number): string {
  return (
    el.getAttribute('data-tile-id') ||
    el.getAttribute('data-scene-id') ||
    el.getAttribute('data-wall-tile') ||
    el.id ||
    `#${index}`
  );
}

function parseTransform(t: string) {
  const tr = /translate\(\s*(-?[\d.]+)px,\s*(-?[\d.]+)px\s*\)/.exec(t);
  const rot = /rotate\(\s*(-?[\d.]+)deg\s*\)/.exec(t);
  return {
    x: tr ? parseFloat(tr[1]!) : 0,
    y: tr ? parseFloat(tr[2]!) : 0,
    rot: rot ? parseFloat(rot[1]!) : 0,
    flip: /scaleX\(\s*-1\s*\)/.test(t),
  };
}

/** Appends our own function list (always the same shape, so keyframes interpolate per function). */
function compose(orig: string, x: number, y: number, rot: number, scale: number): string {
  return `${orig || ''} translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${rot.toFixed(1)}deg) scale(${scale.toFixed(3)})`;
}

/**
 * While a tile is un-clipped (so items can fly out), the scene's own backdrop (base art) must still be cut to the
 * tile: clip each `.stage-base` image to the visible part of the stage. The sky gradient moves to the host (CSS).
 */
function clipBackdrop(el: HTMLElement) {
  const host = el.querySelector<HTMLElement>('.stage-host');
  const box = el.querySelector<HTMLElement>('.stage-box');
  if (!host || !box || !box.offsetWidth) return;
  const h = host.getBoundingClientRect();
  const b = box.getBoundingClientRect();
  const k = b.width / box.offsetWidth;
  if (!k) return;
  // the tile usually does the rounding (overflow hidden + border): inner radius = radius - border
  const tcs = getComputedStyle(el);
  const radius = parseFloat(getComputedStyle(host).borderRadius) || Math.max(0, (parseFloat(tcs.borderTopLeftRadius) || 0) - (parseFloat(tcs.borderTopWidth) || 0));
  host.style.borderRadius = `${radius}px`;
  const t = Math.max(0, (h.top - b.top) / k);
  const l = Math.max(0, (h.left - b.left) / k);
  const r = Math.max(0, (b.right - h.right) / k);
  const bo = Math.max(0, (b.bottom - h.bottom) / k);
  const inset = `inset(${t.toFixed(1)}px ${r.toFixed(1)}px ${bo.toFixed(1)}px ${l.toFixed(1)}px round ${(radius / k).toFixed(1)}px)`;
  for (const img of el.querySelectorAll<HTMLElement>('.stage-base')) img.style.clipPath = inset;
}

function unclipBackdrop(el: HTMLElement) {
  el.querySelector<HTMLElement>('.stage-host')?.style.removeProperty('border-radius');
  for (const img of el.querySelectorAll<HTMLElement>('.stage-base')) img.style.removeProperty('clip-path');
}

export class Smasher {
  private tiles = new Map<string, TileRec>();
  /** Tile elements we have already put into the smashed state (a re-mounted tile is a new element). */
  private applied = new WeakSet<Element>();
  private classed = new Set<HTMLElement>();
  private timers = new Set<number>();
  private flying = 0;

  hasSmashed(id: string) {
    return this.tiles.has(id);
  }

  /** Smash one tile (once per visit). `index` is the tile's position in the query result (fallback id). */
  smash(el: HTMLElement, index: number, ctx: SmashContext) {
    const id = tileIdOf(el, index);
    if (this.tiles.has(id)) return;
    const rec: TileRec = { el, id, anims: new Map(), k: 1 };
    this.tiles.set(id, rec);
    this.applied.add(el);

    // pass 1: all layout reads
    const box = el.querySelector<HTMLElement>('.stage-box');
    const tileRect = el.getBoundingClientRect();
    const boxRect = (box ?? el).getBoundingClientRect();
    const k = box && box.offsetWidth ? boxRect.width / box.offsetWidth : tileRect.width / 1920;
    rec.k = k || 0.2;
    const all = shuffleInPlace(Array.from(el.querySelectorAll<HTMLElement>(ITEM_SELECTOR)));
    const budget = Math.max(0, Math.min(MAX_FLYING_PER_TILE, MAX_FLYING_TOTAL - this.flying));
    const items = all.slice(0, budget);
    const infos = items.map((it) => {
      const orig = it.style.transform;
      const p = parseTransform(orig);
      return { it, orig, p, w: it.offsetWidth, h: it.offsetHeight };
    });
    let grabs = ctx.reduced ? 0 : 2;

    // pass 2: writes
    this.markSmashed(el);
    clipBackdrop(el);
    this.shake(el);
    for (const { it, orig, p, w, h } of infos) {
      let a: Animation;
      let flight: Flight;
      if (ctx.reduced) {
        flight = { x: 0, y: 0, peak: 0, rot: 0, scale: 1, grabbed: false };
        a = it.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: rand(350, 700),
          delay: rand(0, 200),
          fill: 'forwards',
        });
      } else {
        // item centre and flight vector in client px
        const cx = boxRect.left + (p.x + w / 2) * rec.k;
        const cy = boxRect.top + (p.y + h / 2) * rec.k;
        const grabbed = grabs > 0 && Math.random() < 0.35;
        if (grabbed) grabs--;
        let vx: number;
        let vy: number;
        let peak: number;
        if (grabbed) {
          vx = ctx.sackX - cx;
          vy = ctx.sackY - cy;
          peak = rand(30, 70);
        } else {
          const dx = cx - ctx.certX || rand(-1, 1);
          const dy = cy - ctx.certY;
          const len = Math.hypot(dx, dy) || 1;
          const mag = rand(220, 620);
          vx = (dx / len) * mag * 0.8 + sign(dx) * rand(40, 220) + rand(-120, 120);
          vy = (dy / len) * mag * 0.3 + rand(200, 520); // gravity: it ends up falling
          peak = rand(90, 230);
        }
        // client px -> the item's own frame (undo stage scale, own rotation and mirroring)
        const toLocal = (x: number, y: number): [number, number] => {
          const r = (-p.rot * Math.PI) / 180;
          const lx = (x * Math.cos(r) - y * Math.sin(r)) / rec.k;
          const ly = (x * Math.sin(r) + y * Math.cos(r)) / rec.k;
          return [p.flip ? -lx : lx, ly];
        };
        const [fx, fy] = toLocal(vx, vy);
        const [, up] = toLocal(0, -peak);
        const [mx] = toLocal(vx * 0.55, 0);
        flight = {
          x: fx,
          y: fy,
          peak: up,
          rot: (Math.random() < 0.5 ? -1 : 1) * rand(200, 760),
          scale: grabbed ? 0.15 : rand(0.4, 1.25),
          grabbed,
        };
        const dur = grabbed ? rand(420, 560) : rand(850, 1350);
        a = it.animate(
          [
            { transform: compose(orig, 0, 0, 0, 1), opacity: 1, easing: 'cubic-bezier(.2,.7,.4,1)' },
            {
              transform: compose(orig, mx, up, flight.rot * 0.45, grabbed ? 0.8 : 1.12),
              opacity: 1,
              offset: grabbed ? 0.5 : 0.38,
              easing: 'cubic-bezier(.55,0,.9,.55)',
            },
            { transform: compose(orig, fx, fy, flight.rot, flight.scale), opacity: 0 },
          ],
          { duration: dur, delay: rand(0, 260), fill: 'forwards' },
        );
        if (grabbed) {
          const t = window.setTimeout(() => {
            this.timers.delete(t);
            this.onGrab?.();
          }, dur * 0.9);
          this.timers.add(t);
        }
      }
      rec.anims.set(it, { anim: a, flight });
      this.flying++;
    }
  }

  /** Called when an item lands in the sack (for the sack bump). */
  onGrab?: () => void;

  /**
   * Re-apply the smashed state to tiles that were re-mounted (the wall polling can replace tile elements):
   * their items are hidden again, instantly. Cheap when nothing changed.
   */
  sweep(tiles: HTMLElement[]) {
    tiles.forEach((el, i) => {
      if (this.applied.has(el)) return;
      const id = tileIdOf(el, i);
      const rec = this.tiles.get(id);
      if (!rec) return;
      this.applied.add(el);
      rec.el = el;
      rec.anims.clear();
      this.markSmashed(el);
      clipBackdrop(el);
      for (const it of Array.from(el.querySelectorAll<HTMLElement>(ITEM_SELECTOR)).slice(0, MAX_FLYING_PER_TILE)) {
        const a = it.animate([{ opacity: 0 }], { duration: 1, fill: 'forwards' });
        rec.anims.set(it, { anim: a, flight: { x: 0, y: 0, peak: 0, rot: 0, scale: 1, grabbed: false } });
      }
    });
  }

  /** Fly everything back. Resolves when the last item has landed and tiles have settled. */
  returnAll(reduced: boolean): Promise<void> {
    const waits: Promise<unknown>[] = [];
    for (const rec of this.tiles.values()) {
      const done: Promise<unknown>[] = [];
      for (const [it, { anim, flight }] of rec.anims) {
        if (!it.isConnected) {
          anim.cancel();
          continue;
        }
        const orig = it.style.transform; // read now: React may have changed it since
        let back: Animation;
        if (reduced || !flight.x) {
          back = it.animate([{ opacity: 0 }, { opacity: 1 }], { duration: rand(350, 700), delay: rand(0, 250), fill: 'backwards' });
        } else {
          const f = flight;
          back = it.animate(
            [
              { transform: compose(orig, f.x, f.y, f.rot, f.scale), opacity: 0, easing: 'cubic-bezier(.3,.6,.3,1)' },
              { transform: compose(orig, f.x * 0.3, f.peak * 0.5, f.rot * 0.2, 1.1), opacity: 1, offset: 0.62, easing: 'cubic-bezier(.4,0,.6,1)' },
              { transform: compose(orig, 0, 0, 0, 1), opacity: 1 },
            ],
            { duration: rand(850, 1300), delay: rand(0, 450), fill: 'backwards' },
          );
        }
        anim.cancel(); // `back` already covers it (fill: backwards) and sits on top
        back.onfinish = () => back.cancel();
        this.flying = Math.max(0, this.flying - 1);
        done.push(back.finished.catch(() => undefined));
      }
      rec.anims.clear();
      waits.push(
        Promise.all(done).then(() => {
          rec.el.classList.remove('cert-smashed');
          unclipBackdrop(rec.el);
          this.classed.delete(rec.el);
          this.pulse(rec.el, 'cert-settle', 560);
        }),
      );
    }
    this.tiles.clear();
    return Promise.all(waits).then(() => undefined);
  }

  /** Immediately remove everything we added (unmount, or finished). Safe to call repeatedly. */
  cleanup() {
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    for (const rec of this.tiles.values()) {
      for (const { anim } of rec.anims.values()) anim.cancel();
      rec.anims.clear();
    }
    this.tiles.clear();
    for (const el of this.classed) {
      el.classList.remove('cert-smashed', 'cert-shake', 'cert-settle');
      unclipBackdrop(el);
    }
    this.classed.clear();
    this.flying = 0;
  }

  private markSmashed(el: HTMLElement) {
    el.classList.add('cert-smashed');
    this.classed.add(el);
  }

  private shake(el: HTMLElement) {
    el.classList.remove('cert-settle');
    this.pulse(el, 'cert-shake', SHAKE_MS);
  }

  /** Add a class for a while (restarting the CSS animation if it is already there). */
  private pulse(el: HTMLElement, cls: string, ms: number) {
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
    this.classed.add(el);
    const t = window.setTimeout(() => {
      this.timers.delete(t);
      el.classList.remove(cls);
    }, ms + 50);
    this.timers.add(t);
  }
}
