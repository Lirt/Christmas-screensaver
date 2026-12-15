// Scene damage from Čert's attacks: smashed and knocked items, burnt items, coal piles, craters and scorch marks.
//
// Damage is remembered per scene id (not per element), so it shows on whatever stage displays that scene: the focus
// view, and again on the grid tile or a re-opened focus view after the admin switched views. `sync()` re-applies it
// to freshly mounted stages.
//
// Items are animated with the Web Animations API only (transform with `composite: 'add'`, opacity, filter), so the
// items' own inline styles (owned by React) are never written, an item that moves keeps its damage, and restoring is
// just cancelling our animations. Coal, soot, craters and scorch marks live in our own `.cert-marks` element inside
// each `.stage-box` (stage px, so they scale with the stage). Craters and scorch marks are not remembered: they fade
// by themselves. Everything is removed again by `cleanup()`.
import { STAGE_W } from '@shared';

const ITEM_SEL = '.stage-item[data-item-id]';
/** At most this many items are hit by one attack (nearest first). */
export const MAX_HIT_PER_ATTACK = 24;
/** Coal lumps kept per scene (older piles stay, new ones stop growing it). */
export const MAX_COAL_PER_SCENE = 140;
/** Hit radius in stage px (the stage is 1920 x 1080). Items within it fly off. */
export const COAL_RADIUS = 220;
/** Items out to this radius around a coal impact get knocked: they tumble and settle back. */
export const KNOCK_RADIUS = 520;
/** How long a coal crater stays (ms, fading out at the end). */
const CRATER_MS = 11000;
/** How long a fire scorch mark stays (ms, fading out at the end). */
const SCORCH_MS = 9000;
export const FIRE_RADIUS = 210;

const CHAR = 'brightness(0.32) sepia(0.6) saturate(0.7) drop-shadow(0 0 7px rgba(255, 110, 0, 0.55))';
const CLEAN = 'brightness(1) sepia(0) saturate(1) drop-shadow(0 0 0 rgba(255, 110, 0, 0))';

interface Coal {
  x: number;
  y: number;
  s: number;
  rot: number;
  v: number;
}
interface Soot {
  x: number;
  y: number;
  r: number;
}
interface SceneDamage {
  gone: Set<string>;
  burnt: Set<string>;
  coal: Coal[];
  soot: Soot[];
}

interface Held {
  /** Transform animation (composite add) while flying / returning. */
  tf?: Animation;
  /** Opacity animation holding a gone item invisible. */
  op?: Animation;
  /** Filter animation holding a burnt item charred. */
  fl?: Animation;
  /** Where a flown item ended up (item-local px, or stage px when `screen`), for the way back. */
  flight?: { x: number; y: number; rot: number; s: number; screen?: boolean };
}

export interface Hit {
  /** Item centre in client px. */
  cx: number;
  cy: number;
  /** Item size in client px. */
  w: number;
  h: number;
}

/** A stage root (focus frame or tile) measured once for one attack. */
interface Measured {
  root: HTMLElement;
  sceneId: string;
  box: HTMLElement;
  rect: DOMRect;
  /** client px per stage px */
  k: number;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

function parseTransform(t: string) {
  const tr = /translate\(\s*(-?[\d.]+)px,\s*(-?[\d.]+)px\s*\)/.exec(t);
  const rot = /rotate\(\s*(-?[\d.]+)deg\s*\)/.exec(t);
  return {
    x: tr ? parseFloat(tr[1]!) : 0,
    y: tr ? parseFloat(tr[2]!) : 0,
    rot: rot ? parseFloat(rot[1]!) : 0,
    flip: /scaleX\(\s*-1\s*\)/.test(t),
    /** 3D-tilted item (tilt.ts): moves go on the `translate` property, i.e. in the stage plane, not in its tilted plane. */
    tilted: /rotate[XY]\(/.test(t),
  };
}

const tf = (x: number, y: number, rot: number, s: number) =>
  `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${rot.toFixed(1)}deg) scale(${s.toFixed(3)})`;
/** A move keyframe. `screen` (tilted items): x, y are stage px on the `translate` property (applied before the item's
 *  own transform, so the flight stays in the picture plane and never runs into the item's perspective). */
const mv = (screen: boolean | undefined, x: number, y: number, rot: number, s: number, more?: Keyframe): Keyframe =>
  screen ? { ...more, transform: tf(0, 0, rot, s), translate: `${x.toFixed(1)}px ${y.toFixed(1)}px` } : { ...more, transform: tf(x, y, rot, s) };

/** Coal lump shapes (viewBox 0 0 40 34): body, a lighter facet, a shine. */
const COAL_SHAPES = [
  ['M4 22 L9 9 L20 4 L32 8 L37 19 L31 30 L14 31 Z', 'M9 9 L20 4 L32 8 L22 15 Z', 'M18 8 L24 7 L21 11 Z'],
  ['M3 18 L10 6 L24 3 L36 12 L35 26 L20 31 L8 28 Z', 'M10 6 L24 3 L20 13 L9 15 Z', 'M14 7 L19 6 L16 10 Z'],
  ['M6 26 L5 13 L16 5 L29 6 L37 16 L33 29 L18 32 Z', 'M16 5 L29 6 L26 14 L14 14 Z', 'M22 7 L27 8 L23 11 Z'],
];

function coalEl(c: Coal): HTMLElement {
  const [body, facet, shine] = COAL_SHAPES[c.v % COAL_SHAPES.length]!;
  const d = document.createElement('div');
  d.className = 'cert-coal';
  d.style.left = `${(c.x - c.s / 2).toFixed(1)}px`;
  d.style.top = `${(c.y - c.s / 2).toFixed(1)}px`;
  d.style.width = `${c.s.toFixed(1)}px`;
  d.style.height = `${(c.s * 0.85).toFixed(1)}px`;
  d.innerHTML =
    `<svg viewBox="0 0 40 34" width="100%" height="100%" style="transform:rotate(${c.rot.toFixed(0)}deg)">` +
    `<path d="${body}" fill="#1F1F27"/><path d="${facet}" fill="#3B3B49"/>` +
    `<path d="${shine}" fill="#fff" opacity=".75"/></svg>`;
  return d;
}

function sootEl(s: Soot): HTMLElement {
  const d = document.createElement('div');
  d.className = 'cert-soot';
  d.style.left = `${(s.x - s.r).toFixed(1)}px`;
  d.style.top = `${(s.y - s.r * 0.6).toFixed(1)}px`;
  d.style.width = `${(s.r * 2).toFixed(1)}px`;
  d.style.height = `${(s.r * 1.2).toFixed(1)}px`;
  return d;
}

export class Damage {
  private scenes = new Map<string, SceneDamage>();
  private held = new Map<HTMLElement, Held>();
  private marks = new Set<HTMLElement>();
  private live = new Set<Animation>();

  hasAny() {
    return this.scenes.size > 0;
  }

  /** Measure a stage root: client rect of its stage box and the client scale. */
  measure(root: HTMLElement): Measured | null {
    const sceneId = root.getAttribute('data-scene-id');
    const box = root.querySelector<HTMLElement>('.stage-box');
    if (!sceneId || !box || !box.offsetWidth) return null;
    const rect = box.getBoundingClientRect();
    const k = rect.width / (box.offsetWidth || STAGE_W);
    if (!k) return null;
    return { root, sceneId, box, rect, k };
  }

  /** Client px per stage px of a stage root (1 when it cannot be measured). */
  stageScale(root: HTMLElement): number {
    return this.measure(root)?.k ?? 1;
  }

  /**
   * Thrown coal lands at (cx, cy): items near it fly off, items further out get knocked and tumble, the ground
   * cracks into a crater (fades after a while), and a coal pile bursts out of it and stays.
   */
  smash(root: HTMLElement, cx: number, cy: number, reduced: boolean): Hit[] {
    const m = this.measure(root);
    if (!m) return [];
    const d = this.scene(m.sceneId);
    this.sync([root]); // a freshly mounted stage first gets what the scene already has
    const sx = (cx - m.rect.left) / m.k;
    const sy = (cy - m.rect.top) / m.k;
    const near = this.itemsNear(m, d, sx, sy, KNOCK_RADIUS, MAX_HIT_PER_ATTACK * 2);
    const hits = near.filter((h) => h.dist < COAL_RADIUS).slice(0, MAX_HIT_PER_ATTACK);
    for (const h of hits) {
      d.gone.add(h.id);
      this.flyOff(h.el, h.p, h.sx - sx, h.sy - sy, reduced);
    }
    if (!reduced) {
      for (const h of near) {
        if (h.dist < COAL_RADIUS) continue;
        this.knock(h.el, h.p, h.sx - sx, h.sy - sy, 1 - (h.dist - COAL_RADIUS) / (KNOCK_RADIUS - COAL_RADIUS));
      }
    }
    this.crater(m.box, sx, sy, reduced);
    this.addCoal(m, d, sx, sy, sx, sy - 10, reduced);
    return hits.map((h) => this.hitOut(m, h));
  }

  /** Fire: items near (cx, cy) burn (or crumble to ash when already burnt), with a brief scorch mark. */
  burn(root: HTMLElement, cx: number, cy: number, reduced: boolean, scorch = true): Hit[] {
    const m = this.measure(root);
    if (!m) return [];
    const d = this.scene(m.sceneId);
    this.sync([root]); // a freshly mounted stage first gets what the scene already has
    const sx = (cx - m.rect.left) / m.k;
    const sy = (cy - m.rect.top) / m.k;
    const hits = this.itemsNear(m, d, sx, sy, FIRE_RADIUS);
    for (const h of hits) {
      if (d.burnt.has(h.id)) {
        d.gone.add(h.id);
        this.crumble(h.el, h.h, reduced);
      } else {
        d.burnt.add(h.id);
        this.char(h.el, reduced, rand(0, 160));
      }
    }
    if (!reduced && scorch) this.scorch(m.box, sx, sy);
    return hits.map((h) => this.hitOut(m, h));
  }

  /**
   * Re-apply remembered damage to stage roots that were (re)mounted since. Cheap: only scenes with damage, and items
   * we already hold are skipped.
   */
  sync(roots: HTMLElement[]) {
    for (const [el, h] of this.held) {
      if (!el.isConnected) {
        cancelHeld(h);
        this.held.delete(el);
      }
    }
    for (const m of this.marks) if (!m.isConnected) this.marks.delete(m);
    if (!this.scenes.size) return;
    for (const root of roots) {
      const id = root.getAttribute('data-scene-id');
      const d = id ? this.scenes.get(id) : undefined;
      if (!d) continue;
      for (const el of root.querySelectorAll<HTMLElement>(ITEM_SEL)) {
        if (this.held.has(el)) continue;
        const iid = el.getAttribute('data-item-id')!;
        const gone = d.gone.has(iid);
        const burnt = d.burnt.has(iid);
        if (!gone && !burnt) continue;
        const h: Held = {};
        if (burnt) h.fl = this.track(el.animate([{ filter: CHAR }], { duration: 1, fill: 'forwards' }));
        if (gone) h.op = this.track(el.animate([{ opacity: 0 }], { duration: 1, fill: 'forwards' }));
        this.held.set(el, h);
      }
      if (d.coal.length || d.soot.length) {
        const box = root.querySelector<HTMLElement>('.stage-box');
        if (!box) continue;
        const marks = this.marksOf(box);
        const nSoot = Number(marks.dataset.soot || 0);
        const nCoal = Number(marks.dataset.coal || 0);
        for (let i = nSoot; i < d.soot.length; i++) marks.prepend(sootEl(d.soot[i]!));
        for (let i = nCoal; i < d.coal.length; i++) marks.appendChild(coalEl(d.coal[i]!));
        marks.dataset.soot = String(d.soot.length);
        marks.dataset.coal = String(d.coal.length);
      }
    }
  }

  /** Bring everything back: items fly / fade home, char fades, coal pops away. Resolves when done. */
  returnAll(reduced: boolean): Promise<void> {
    const waits: Promise<unknown>[] = [];
    for (const [el, h] of this.held) {
      if (!el.isConnected) continue;
      const delay = rand(0, reduced ? 200 : 450);
      if (h.op) {
        const f = h.flight;
        h.tf?.cancel();
        h.op.cancel();
        const dur = reduced ? rand(350, 600) : rand(850, 1250);
        if (!reduced) {
          const kf = f
            ? [
                mv(f.screen, f.x, f.y, f.rot, f.s, { easing: 'cubic-bezier(.3,.6,.3,1)' }),
                mv(f.screen, f.x * 0.3, Math.min(f.y, 0) * 0.4 - 90, f.rot * 0.2, 1.1, { offset: 0.62, easing: 'cubic-bezier(.4,0,.6,1)' }),
                mv(f.screen, 0, 0, 0, 1),
              ]
            : [{ transform: tf(0, -160, 0, 0.6) }, { transform: tf(0, 12, 0, 1.06), offset: 0.7 }, { transform: tf(0, 0, 0, 1) }];
          this.track(el.animate(kf, { duration: dur, delay, fill: 'backwards', composite: 'add' }));
        }
        const op = this.track(el.animate([{ opacity: 0 }, { opacity: 1, offset: 0.4 }, { opacity: 1 }], { duration: dur, delay, fill: 'backwards' }));
        waits.push(op.finished.catch(() => undefined));
      }
      if (h.fl) {
        h.fl.cancel();
        const fl = this.track(el.animate([{ filter: CHAR }, { filter: CLEAN }], { duration: 700, delay: delay + 300, fill: 'backwards' }));
        waits.push(fl.finished.catch(() => undefined));
      }
      h.tf = h.op = h.fl = undefined;
    }
    for (const marks of this.marks) {
      if (!marks.isConnected) continue;
      for (const c of marks.children) {
        const a = this.track(
          (c as HTMLElement).animate(
            reduced
              ? [{ opacity: 1 }, { opacity: 0 }]
              : [
                  { transform: 'translateY(0) scale(1)', opacity: 1 },
                  { transform: 'translateY(-30%) scale(1.15)', opacity: 1, offset: 0.3 },
                  { transform: 'translateY(-60%) scale(0)', opacity: 0 },
                ],
            { duration: reduced ? 400 : 520, delay: rand(0, 500), fill: 'forwards', easing: 'cubic-bezier(.4,0,.7,1)' },
          ),
        );
        waits.push(a.finished.catch(() => undefined));
      }
    }
    this.scenes.clear();
    return Promise.all(waits).then(() => undefined);
  }

  /** Remove everything we added, at once. Safe to call repeatedly. */
  cleanup() {
    for (const a of this.live) a.cancel();
    this.live.clear();
    for (const h of this.held.values()) cancelHeld(h);
    this.held.clear();
    for (const m of this.marks) m.remove();
    this.marks.clear();
    this.scenes.clear();
  }

  // ---- internals ----

  private scene(id: string): SceneDamage {
    let d = this.scenes.get(id);
    if (!d) {
      d = { gone: new Set(), burnt: new Set(), coal: [], soot: [] };
      this.scenes.set(id, d);
    }
    return d;
  }

  private track(a: Animation): Animation {
    this.live.add(a);
    const drop = () => this.live.delete(a);
    a.addEventListener('cancel', drop);
    if (a.effect?.getComputedTiming().fill !== 'forwards') a.addEventListener('finish', drop);
    return a;
  }

  private heldOf(el: HTMLElement): Held {
    let h = this.held.get(el);
    if (!h) {
      h = {};
      this.held.set(el, h);
    }
    return h;
  }

  private itemsNear(m: Measured, d: SceneDamage, sx: number, sy: number, R: number, max = MAX_HIT_PER_ATTACK) {
    const out: { el: HTMLElement; id: string; p: ReturnType<typeof parseTransform>; sx: number; sy: number; w: number; h: number; dist: number }[] = [];
    for (const el of m.root.querySelectorAll<HTMLElement>(ITEM_SEL)) {
      const id = el.getAttribute('data-item-id')!;
      if (d.gone.has(id)) continue;
      const p = parseTransform(el.style.transform);
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const icx = p.x + w / 2;
      const icy = p.y + h / 2;
      // distance from the point to the item's (unrotated) box, so big items are hit near their edge
      const dx = Math.max(0, Math.abs(sx - icx) - w * 0.4);
      const dy = Math.max(0, Math.abs(sy - icy) - h * 0.4);
      const dist = Math.hypot(dx, dy);
      if (dist < R) out.push({ el, id, p, sx: icx, sy: icy, w, h, dist });
    }
    out.sort((a, b) => a.dist - b.dist);
    return out.slice(0, max);
  }

  private hitOut(m: Measured, h: { sx: number; sy: number; w: number; h: number }): Hit {
    return { cx: m.rect.left + h.sx * m.k, cy: m.rect.top + h.sy * m.k, w: h.w * m.k, h: h.h * m.k };
  }

  /** Stage vector -> the item's own frame (undo its rotation and mirroring). */
  private toLocal(p: ReturnType<typeof parseTransform>, x: number, y: number): [number, number] {
    const r = (-p.rot * Math.PI) / 180;
    const lx = x * Math.cos(r) - y * Math.sin(r);
    const ly = x * Math.sin(r) + y * Math.cos(r);
    return [p.flip ? -lx : lx, ly];
  }

  private flyOff(el: HTMLElement, p: ReturnType<typeof parseTransform>, dx: number, dy: number, reduced: boolean) {
    const h = this.heldOf(el);
    h.tf?.cancel();
    h.op?.cancel();
    const delay = rand(0, 140);
    if (reduced) {
      h.op = this.track(el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: rand(300, 500), delay, fill: 'forwards' }));
      return;
    }
    const len = Math.hypot(dx, dy) || 1;
    const ux = len > 1 ? dx / len : rand(-1, 1);
    const uy = len > 1 ? dy / len : -0.5;
    const mag = rand(700, 1300);
    const vx = ux * mag + rand(-160, 160);
    const vy = uy * mag * 0.45 + rand(350, 700); // gravity: they end up falling
    const peak = -rand(220, 420);
    const [fx, fy] = p.tilted ? [vx, vy] : this.toLocal(p, vx, vy);
    const [mx, my] = p.tilted ? [vx * 0.5, peak] : this.toLocal(p, vx * 0.5, peak);
    const rot = (Math.random() < 0.5 ? -1 : 1) * rand(240, 720);
    const s = rand(0.45, 1.1);
    const dur = rand(900, 1300);
    h.flight = { x: fx, y: fy, rot, s, screen: p.tilted };
    const a = el.animate(
      [
        mv(p.tilted, 0, 0, 0, 1, { easing: 'cubic-bezier(.2,.7,.4,1)' }),
        mv(p.tilted, mx, my, rot * 0.45, 1.12, { offset: 0.38, easing: 'cubic-bezier(.55,0,.9,.55)' }),
        mv(p.tilted, fx, fy, rot, s),
      ],
      { duration: dur, delay, fill: 'forwards', composite: 'add' },
    );
    h.tf = this.track(a);
    h.op = this.track(el.animate([{ opacity: 1 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }], { duration: dur, delay, fill: 'forwards' }));
    // the item is invisible at the end: drop the transform layer, keep it hidden
    a.addEventListener('finish', () => {
      if (h.tf === a) {
        a.cancel();
        h.tf = undefined;
      }
    });
  }

  /** Knocked by a nearby impact: the item hops away, tumbles, bounces and slides back home. `str` 0..1. */
  private knock(el: HTMLElement, p: ReturnType<typeof parseTransform>, dx: number, dy: number, str: number) {
    const h = this.heldOf(el);
    if (h.op) return; // flying off or gone
    h.tf?.cancel();
    const len = Math.hypot(dx, dy) || 1;
    const ux = len > 1 ? dx / len : rand(-1, 1);
    const uy = len > 1 ? dy / len : 0;
    const s = 0.35 + 0.65 * str;
    const push = rand(70, 170) * s;
    const up = rand(110, 240) * s;
    const rot = (Math.random() < 0.5 ? -1 : 1) * rand(25, 85) * s;
    const loc = (x: number, y: number): [number, number] => (p.tilted ? [x, y] : this.toLocal(p, x, y));
    const [ax, ay] = loc(ux * push * 0.55, uy * push * 0.2 - up);
    const [bx, by] = loc(ux * push, uy * push * 0.35);
    const [cx, cy] = loc(ux * push * 1.08, uy * push * 0.35 - up * 0.18);
    const T = p.tilted;
    const a = el.animate(
      [
        mv(T, 0, 0, 0, 1, { easing: 'cubic-bezier(.2,.7,.4,1)' }),
        mv(T, ax, ay, rot * 0.6, 1.06, { offset: 0.3, easing: 'cubic-bezier(.6,0,.9,.5)' }),
        mv(T, bx, by, rot, 0.94, { offset: 0.52, easing: 'ease-out' }),
        mv(T, cx, cy, rot * 0.9, 1.02, { offset: 0.62, easing: 'ease-in' }),
        mv(T, bx, by, rot * 0.92, 1, { offset: 0.72, easing: 'cubic-bezier(.5,0,.3,1)' }),
        mv(T, 0, 0, 0, 1),
      ],
      { duration: rand(1300, 1650), delay: 40 + (1 - str) * 160, composite: 'add' },
    );
    h.tf = this.track(a);
    a.addEventListener('finish', () => {
      if (h.tf === a) h.tf = undefined;
    });
  }

  private char(el: HTMLElement, reduced: boolean, delay: number) {
    const h = this.heldOf(el);
    h.fl?.cancel();
    if (reduced) {
      h.fl = this.track(el.animate([{ filter: CLEAN }, { filter: CHAR }], { duration: 400, fill: 'forwards' }));
      return;
    }
    const hot = (b: number, g: number) => `brightness(${b}) sepia(1) saturate(${g}) drop-shadow(0 0 26px rgba(255, 122, 0, 0.95))`;
    h.fl = this.track(
      el.animate(
        [
          { filter: CLEAN },
          { filter: hot(1.5, 3), offset: 0.15 },
          { filter: hot(0.8, 4), offset: 0.3 },
          { filter: hot(1.4, 3), offset: 0.45 },
          { filter: hot(0.7, 4), offset: 0.62 },
          { filter: CHAR },
        ],
        { duration: 1400, delay, fill: 'forwards' },
      ),
    );
    h.tf?.cancel();
    const a = el.animate(
      [
        { transform: tf(0, 0, 0, 1) },
        { transform: tf(0, -8, -3, 1.08), offset: 0.15 },
        { transform: tf(0, 2, 3, 0.9), offset: 0.35 },
        { transform: tf(0, -3, -2, 0.96), offset: 0.55 },
        { transform: tf(0, 0, 0, 1) },
      ],
      { duration: 1100, delay, composite: 'add' },
    );
    h.tf = this.track(a);
    a.addEventListener('finish', () => {
      if (h.tf === a) h.tf = undefined;
    });
  }

  /** A burnt item burnt again: it collapses into ash. */
  private crumble(el: HTMLElement, hgt: number, reduced: boolean) {
    const h = this.heldOf(el);
    h.tf?.cancel();
    h.op?.cancel();
    const dur = reduced ? 400 : 900;
    if (!reduced) {
      h.flight = { x: 0, y: hgt * 0.3, rot: 0, s: 0.2 };
      const a = el.animate(
        [{ transform: tf(0, 0, 0, 1) }, { transform: tf(0, -6, 0, 1.05), offset: 0.2 }, { transform: tf(0, hgt * 0.3, 0, 0.2) }],
        { duration: dur, fill: 'forwards', composite: 'add', easing: 'cubic-bezier(.5,0,.8,.6)' },
      );
      h.tf = this.track(a);
      a.addEventListener('finish', () => {
        if (h.tf === a) {
          a.cancel();
          h.tf = undefined;
        }
      });
    }
    h.op = this.track(el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: dur, fill: 'forwards' }));
  }

  private marksOf(box: HTMLElement): HTMLElement {
    let m = box.querySelector<HTMLElement>(':scope > .cert-marks');
    if (!m) {
      m = document.createElement('div');
      m.className = 'cert-marks';
      box.appendChild(m);
    }
    this.marks.add(m);
    return m;
  }

  private addCoal(m: Measured, d: SceneDamage, sx: number, sy: number, hx: number, hy: number, reduced: boolean) {
    const marks = this.marksOf(m.box);
    const soot: Soot = { x: sx, y: sy + 30, r: rand(120, 160) };
    d.soot.push(soot);
    const se = sootEl(soot);
    marks.prepend(se);
    marks.dataset.soot = String(Number(marks.dataset.soot || 0) + 1);
    if (!reduced) this.track(se.animate([{ opacity: 0, transform: 'scale(.4)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 300, delay: 220, fill: 'backwards' }));

    const n = Math.min(Math.round(rand(5, 8)), MAX_COAL_PER_SCENE - d.coal.length);
    for (let i = 0; i < n; i++) {
      const ang = rand(0, Math.PI * 2);
      const r = i === 0 ? rand(0, 30) : rand(95, 175); // around the crater rim, so they show on the snow
      const c: Coal = { x: sx + Math.cos(ang) * r, y: sy + Math.sin(ang) * r * 0.55, s: rand(48, 86), rot: rand(-40, 40), v: Math.floor(rand(0, 3)) };
      d.coal.push(c);
      const el = coalEl(c);
      marks.appendChild(el);
      const delay = i * 45;
      if (reduced) {
        this.track(el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay, fill: 'backwards' }));
        continue;
      }
      const fx = hx - c.x;
      const fy = hy - c.y;
      const up = Math.min(fy, 0) - rand(120, 220);
      this.track(
        el.animate(
          [
            { transform: `translate(${fx.toFixed(0)}px, ${fy.toFixed(0)}px) scale(.5) rotate(-90deg)`, opacity: 0, easing: 'cubic-bezier(.2,.6,.4,1)' },
            { transform: `translate(${(fx * 0.45).toFixed(0)}px, ${up.toFixed(0)}px) scale(.95) rotate(-30deg)`, opacity: 1, offset: 0.45, easing: 'cubic-bezier(.6,0,.9,.5)' },
            { transform: 'translate(0px, 0px) scale(1.1, .85) rotate(0deg)', offset: 0.8 },
            { transform: 'translate(0px, -10px) scale(.96, 1.05) rotate(0deg)', offset: 0.9 },
            { transform: 'translate(0px, 0px) scale(1) rotate(0deg)' },
          ],
          { duration: rand(520, 700), delay, fill: 'backwards' },
        ),
      );
    }
    marks.dataset.coal = String(Number(marks.dataset.coal || 0) + n);
  }

  /** Brief scorch mark at the fire impact (not remembered: it fades by itself). */
  private scorch(box: HTMLElement, sx: number, sy: number) {
    const marks = this.marksOf(box);
    const r = FIRE_RADIUS * rand(0.9, 1.15);
    const el = document.createElement('div');
    el.className = 'cert-scorch';
    el.style.left = `${(sx - r).toFixed(1)}px`;
    el.style.top = `${(sy - r * 0.7).toFixed(1)}px`;
    el.style.width = `${(r * 2).toFixed(1)}px`;
    el.style.height = `${(r * 1.4).toFixed(1)}px`;
    marks.prepend(el);
    const a = this.track(
      el.animate(
        [
          { opacity: 0, transform: 'scale(.3)' },
          { opacity: 1, transform: 'scale(1)', offset: 0.04 },
          { opacity: 0.9, transform: 'scale(1)', offset: 0.55 },
          { opacity: 0, transform: 'scale(1.05)' },
        ],
        { duration: SCORCH_MS, fill: 'forwards' },
      ),
    );
    a.addEventListener('finish', () => el.remove());
  }

  /** Broken ground where the coal landed: a crater with a rim, rocks and cracks that run out. Fades by itself. */
  private crater(box: HTMLElement, sx: number, sy: number, reduced: boolean) {
    const marks = this.marksOf(box);
    const el = craterEl(sx, sy, COAL_RADIUS * rand(0.62, 0.74));
    marks.insertBefore(el, marks.querySelector('.cert-coal'));
    const fade = { opacity: 0, offset: 1 };
    const a = this.track(
      el.animate(
        reduced
          ? [{ opacity: 0 }, { opacity: 1, offset: 0.04 }, { opacity: 1, offset: 0.8 }, fade]
          : [
              { opacity: 0, transform: 'scale(.4)' },
              { opacity: 1, transform: 'scale(1.1)', offset: 0.012 },
              { opacity: 1, transform: 'scale(1)', offset: 0.03 },
              { opacity: 1, transform: 'scale(1)', offset: 0.78 },
              { ...fade, transform: 'scale(1)' },
            ],
        { duration: CRATER_MS, fill: 'forwards' },
      ),
    );
    a.addEventListener('finish', () => el.remove());
  }
}

let craterId = 0;

/** A crater (stage px) centred on (sx, sy), `r` = crater half width; cracks reach out to about 2r. */
function craterEl(sx: number, sy: number, r: number): HTMLElement {
  const id = `cert-crater-${++craterId}`;
  const ext = r * 2.3;
  const W = ext * 2;
  const H = ext * 1.2;
  const cx = ext;
  const cy = H / 2;
  const ry = r * 0.46;
  const f = (n: number) => n.toFixed(1);
  // cracks: jagged lines from the rim outwards, some with a branch
  let cracks = '';
  const n = 9 + Math.floor(Math.random() * 4);
  for (let i = 0; i < n; i++) {
    let ang = (i / n) * Math.PI * 2 + rand(-0.25, 0.25);
    let x = cx + Math.cos(ang) * r * 0.85;
    let y = cy + Math.sin(ang) * ry * 0.85;
    let d = `M${f(x)} ${f(y)}`;
    const segs = 3 + Math.floor(Math.random() * 3);
    const len = rand(0.7, 1.35) * r;
    let branch = '';
    for (let j = 0; j < segs; j++) {
      ang += rand(-0.45, 0.45);
      const step = len / segs;
      x += Math.cos(ang) * step;
      y += Math.sin(ang) * step * 0.5;
      d += ` L${f(x)} ${f(y)}`;
      if (j === 1 && Math.random() < 0.55) {
        const ba = ang + (Math.random() < 0.5 ? -1 : 1) * rand(0.5, 0.9);
        const bx = x + Math.cos(ba) * step * 0.9;
        const by = y + Math.sin(ba) * step * 0.45;
        branch += `M${f(x)} ${f(y)} L${f(bx)} ${f(by)} L${f(bx + Math.cos(ba + 0.3) * step * 0.5)} ${f(by + Math.sin(ba + 0.3) * step * 0.25)}`;
      }
    }
    const delay = (rand(0, 0.12)).toFixed(2);
    cracks +=
      `<path class="cert-crack" pathLength="1" d="${d}" stroke="#fff" stroke-opacity=".55" stroke-width="5" transform="translate(0 3)" style="animation-delay:${delay}s"/>` +
      `<path class="cert-crack" pathLength="1" d="${d}" stroke="#2B2230" stroke-width="7" style="animation-delay:${delay}s"/>` +
      (branch ? `<path class="cert-crack" pathLength="1" d="${branch}" stroke="#2B2230" stroke-width="4" style="animation-delay:${(Number(delay) + 0.12).toFixed(2)}s"/>` : '');
  }
  // jagged rim of thrown-up earth
  let rim = '';
  const rn = 22;
  for (let i = 0; i < rn; i++) {
    const a = (i / rn) * Math.PI * 2;
    const k = rand(1.12, 1.32);
    rim += `${i ? 'L' : 'M'}${f(cx + Math.cos(a) * r * k)} ${f(cy + Math.sin(a) * ry * k)} `;
  }
  // rocks on the rim
  let rocks = '';
  for (let i = 0; i < 7; i++) {
    const a = rand(0, Math.PI * 2);
    const k = rand(1.1, 1.5);
    const x = cx + Math.cos(a) * r * k;
    const y = cy + Math.sin(a) * ry * k;
    const s = rand(8, 16);
    rocks += `<path d="M${f(x - s)} ${f(y)} L${f(x - s * 0.3)} ${f(y - s * 0.7)} L${f(x + s * 0.8)} ${f(y - s * 0.4)} L${f(x + s)} ${f(y + s * 0.4)} L${f(x)} ${f(y + s * 0.6)} Z" fill="${i % 2 ? '#5A4A48' : '#7A6458'}"/>`;
  }
  const el = document.createElement('div');
  el.className = 'cert-crater';
  el.style.left = `${f(sx - cx)}px`;
  el.style.top = `${f(sy - cy)}px`;
  el.style.width = `${f(W)}px`;
  el.style.height = `${f(H)}px`;
  el.style.transformOrigin = `${f(cx)}px ${f(cy)}px`;
  el.innerHTML =
    `<svg viewBox="0 0 ${f(W)} ${f(H)}" width="100%" height="100%">` +
    `<defs><radialGradient id="${id}" cx="50%" cy="38%" r="62%">` +
    `<stop offset="0" stop-color="#0F0B14"/><stop offset=".55" stop-color="#2B2230"/><stop offset="1" stop-color="#55444A"/></radialGradient></defs>` +
    `<ellipse cx="${f(cx)}" cy="${f(cy + ry * 0.15)}" rx="${f(r * 1.7)}" ry="${f(ry * 1.7)}" fill="rgba(43,34,48,.22)"/>` +
    `<g fill="none" stroke-linecap="round" stroke-linejoin="round">${cracks}</g>` +
    `<path d="${rim}Z" fill="#8C7466" opacity=".85"/>` +
    `<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(r)}" ry="${f(ry)}" fill="url(#${id})"/>` +
    `<path d="M${f(cx - r * 0.86)} ${f(cy + ry * 0.35)} Q${f(cx)} ${f(cy + ry * 1.22)} ${f(cx + r * 0.86)} ${f(cy + ry * 0.35)}" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="5" stroke-linecap="round"/>` +
    `<ellipse cx="${f(cx - r * 0.2)}" cy="${f(cy - ry * 0.15)}" rx="${f(r * 0.45)}" ry="${f(ry * 0.35)}" fill="#000" opacity=".25"/>` +
    rocks +
    `</svg>`;
  return el;
}

function cancelHeld(h: Held) {
  h.tf?.cancel();
  h.op?.cancel();
  h.fl?.cancel();
}
