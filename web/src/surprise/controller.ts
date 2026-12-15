// Imperative controller for Čert: views, input, walking, attacks, enter/exit. The React component renders the DOM
// (overlay, actor, control bar) and mirrors `CertUiState`.
//
// Rules (docs/spec/product.md):
// - Walking never breaks anything. Only the weapons do, and only in a focused scene (one stage), never in the grid.
// - Čert is bound to a view (the grid, or one focused scene). When the admin switches views he stays behind; the
//   bar offers "Call Čert here" (or a click in the area) and he walks in from a side.
// - While the surprise is on, pointer input inside the wall area goes to him (captured on window, so the overlay
//   itself never blocks the side menu or the title bar). The focus view's "Back" button and the tile eyes still work;
//   a double-click on a grid tile opens that scene.
import { COAL_RADIUS, Damage } from './damage';
import { Fx, type Pt } from './fx';

export type Tool = 'walk' | 'coal' | 'fire';

export interface CertUiState {
  /** The surprise is on (false while he walks out). */
  active: boolean;
  /** Picked tool (a weapon stays picked in the grid, but only walking works there). */
  tool: Tool;
  /** There is a view he could be in (false during the auto-tour). */
  hasView: boolean;
  /** He is in the current view. */
  inView: boolean;
  /** The current view is one focused scene (weapons work). */
  canAttack: boolean;
  /** Which body part throws the next fire. */
  nextFire: 'hands' | 'mouth';
}

type Phase = 'away' | 'entering' | 'idle' | 'walking' | 'striking' | 'waving' | 'leaving';

export interface ControllerOptions {
  overlay: HTMLElement;
  actor: HTMLElement;
  /** Canvas covering the overlay for the particle effects (fx.ts). */
  canvas: HTMLCanvasElement;
  getContainer: () => HTMLElement | null;
  /** Elements that each show one scene's <Stage> and carry `data-scene-id` (tiles and the focus frame). */
  stageSelector: string;
  /** The focused scene's element inside the container (weapons aim at it). */
  focusSelector: string;
  /** Inside the container these keep their normal click (e.g. the focus view's Back button). */
  passSelector: string;
  onOpenScene?: (sceneId: string) => void;
  onState: (s: CertUiState) => void;
  /** Called once the exit is fully done (items back, Čert gone). */
  onDone: () => void;
}

/** Aspect of the SVG (viewBox 240 x 300). */
const VB_W = 240;
const VB_H = 300;
const ASPECT = VB_W / VB_H;
/** Average walking speed in px/s at a 1920 px wide container (was 360 before 2026-12-15: too slow on the wall). */
const SPEED = 640;
const RAMP = 0.14;
/**
 * Stride per leg swing as a share of his height. The walk cycle's step time (CSS `--cert-step`) is
 * stride / speed, so the feet keep up with the ground whatever the speed and size.
 */
const STRIDE = 0.75;
/** Body points in viewBox px (facing right) where the attacks come from. */
const HAND_THROW = { x: 206, y: 140 };
/** Fallback only: the mouth is read from the `.cert-mouth-pt` marker in the SVG (it follows head pose and flip). */
const MOUTH = { x: 168, y: 131 };
/** Throwing range for coal and fire, as a share of the area width: he stays put inside it, else walks to IDEAL. */
const RANGE_MIN = 0.14;
const RANGE_MAX = 0.46;
const RANGE_IDEAL = 0.28;
/** Pose timings (ms), matching surprise.css. */
const THROW_MS = 620;
const THROW_RELEASE = 290;
const BREATH_MS = 980;
/** The mouth is open from 31% to 86% of the breath pose: flames come out then. */
const BREATH_START = 300;
const BREATH_END = 840;
/** Time until the first flames reach the target (fx.ts `flame`). */
const FLAME_TRAVEL = 260;
/** Burning spots (ms): where a shot lands, on hit items, and under a held stream. */
const FIRE_SPOT_MS = 3600;
const FIRE_ITEM_MS = 2600;
const FIRE_HOLD_MS = 2200;
/** Holding the pointer down with the fire tool: one rapid shot per tick (ms). */
const HOLD_FIRE_MS = 120;
/** A fire press held longer than this (ms) becomes the rapid stream; a shorter one is a single throw. */
const HOLD_DELAY = 180;

function trapezoid(u: number): number {
  const r = RAMP;
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  if (u < r) return (u * u) / (2 * r * (1 - r));
  if (u > 1 - r) return 1 - ((1 - u) * (1 - u)) / (2 * r * (1 - r));
  return (u - r / 2) / (1 - r);
}

interface Walk {
  fx: number;
  fy: number;
  tx: number;
  ty: number;
  t0: number;
  dur: number;
  done: () => void;
}

interface Attack {
  kind: 'coal' | 'fire';
  /** Target in client px. */
  cx: number;
  cy: number;
}

export class CertController {
  private o: ControllerOptions;
  private damage = new Damage();
  private fx: Fx;
  private mouthEl: Element | null;
  /** A single fire breath in progress: flames come out of the mouth between `from` and `until`. */
  private breath: { from: number; until: number; to: Pt } | null = null;
  private blasting = false;
  private lastFrame = 0;
  private step = 0;
  private reduced = false;
  private raf = 0;
  private timers = new Set<number>();
  private phase: Phase = 'away';
  private wantActive = false;
  private destroyed = false;
  private finished = true;

  private tool: Tool = 'walk';
  private nextFire: 'hands' | 'mouth' = 'hands';
  private viewKey: string | null = null;
  private canAttack = false;
  /** The view Čert is in (null: none yet). */
  private certView: string | null = null;
  private pending: Attack | null = null;
  private lastState = '';
  private toolEl: HTMLElement | null = null;
  /** Fire held down: the pointer, its latest position (client px) and the shot timer. */
  private hold: { id: number; cx: number; cy: number; timer: number; started: boolean; shots: number; firing: boolean } | null = null;

  // geometry (overlay-local px)
  private W = 0;
  private H = 0;
  private left = -1;
  private top = -1;
  private certH = 0;
  private certW = 0;
  private x = -9999;
  private y = -9999;
  private right = true;
  private walk: Walk | null = null;
  private placed = false;
  private hidden = false;
  private lastSweep = 0;
  private nextHop = 0;

  constructor(o: ControllerOptions) {
    this.o = o;
    this.fx = new Fx(o.canvas);
    this.mouthEl = o.actor.querySelector('.cert-mouth-pt');
    this.reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.addEventListener('pointerdown', this.onPointerDown, true);
    window.addEventListener('click', this.onClick, true);
    window.addEventListener('dblclick', this.onDblClick, true);
    this.raf = requestAnimationFrame(this.frame);
  }

  // ---- public API ----

  /** active=true: he walks into the current view. active=false: wave, leave, everything returns, finish. */
  setActive(active: boolean) {
    if (this.destroyed || active === this.wantActive) return;
    this.wantActive = active;
    if (active) {
      this.hardReset();
      this.finished = false;
      this.o.overlay.style.visibility = '';
      if (this.viewKey !== null) {
        this.certView = this.viewKey;
        this.enter(null);
      } else {
        this.certView = null;
        this.setPhase('away');
        this.applyVisibility();
      }
    } else {
      this.exit();
    }
    this.emit();
  }

  /** The wall's current view: a key per view (e.g. 'grid' or a scene id), null when there is none (auto-tour). */
  setView(key: string | null, canAttack: boolean) {
    if (this.destroyed) return;
    if (key === this.viewKey && canAttack === this.canAttack) return;
    const changed = key !== this.viewKey;
    this.viewKey = key;
    this.canAttack = canAttack;
    if (changed) this.stopHold();
    if (changed && this.wantActive) {
      // he stays behind in his view: stop whatever he was doing there
      this.walk = null;
      this.pending = null;
      this.breath = null;
      this.fx.clear();
      if (this.phase === 'walking' || this.phase === 'entering' || this.phase === 'striking') this.setPhase('idle');
      this.clearPoses();
    }
    this.applyVisibility();
    this.lastSweep = 0;
    this.emit();
  }

  setTool(t: Tool) {
    if (this.tool === t) return;
    this.tool = t;
    this.pending = null;
    this.stopHold();
    this.emit();
  }

  /** Bring him into the current view (from a side), optionally walking to a point (overlay-local px). */
  callHere(to?: Pt) {
    if (!this.wantActive || this.viewKey === null || this.inView()) return;
    if (this.phase === 'waving' || this.phase === 'leaving') return;
    this.certView = this.viewKey;
    this.enter(to ?? null);
    this.emit();
  }

  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('pointerdown', this.onPointerDown, true);
    window.removeEventListener('click', this.onClick, true);
    window.removeEventListener('dblclick', this.onDblClick, true);
    this.stopHold();
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    this.damage.cleanup();
    this.fx.clear();
    this.setToolAttr(null);
    for (const el of document.querySelectorAll('.cert-shake')) el.classList.remove('cert-shake');
  }

  // ---- input ----

  /** The event is for Čert: inside the wall area, not on a pass-through control. */
  private mine(e: MouseEvent): HTMLElement | null {
    if (!this.wantActive || this.viewKey === null || e.button !== 0) return null;
    const c = this.o.getContainer();
    const t = e.target;
    if (!c || !(t instanceof Element) || !c.contains(t)) return null;
    if (t.closest(this.o.passSelector)) return null;
    return c;
  }

  private onPointerDown = (e: PointerEvent) => {
    if (!this.mine(e)) return;
    e.preventDefault();
    e.stopPropagation();
    // fire tool on the focused scene: hold to keep firing, the first shot goes off right away
    if (this.startHold(e)) return;
    this.handlePoint(e.clientX, e.clientY);
  };

  private onClick = (e: MouseEvent) => {
    if (!this.mine(e)) return;
    e.preventDefault();
    e.stopPropagation();
  };

  private onDblClick = (e: MouseEvent) => {
    if (!this.mine(e)) return;
    e.preventDefault();
    e.stopPropagation();
    if (this.canAttack) return;
    const tile = (e.target as Element).closest(this.o.stageSelector);
    const id = tile?.getAttribute('data-scene-id');
    if (id) this.o.onOpenScene?.(id);
  };

  private handlePoint(cx: number, cy: number) {
    if (this.phase === 'waving' || this.phase === 'leaving') return;
    this.measure(false);
    const local = { x: cx - this.left, y: cy - this.top };
    if (!this.inView()) {
      this.callHere(this.clamp(local.x, local.y));
      return;
    }
    const tool = this.canAttack ? this.tool : 'walk';
    if (tool !== 'walk') {
      const root = this.focusRoot();
      const r = root?.getBoundingClientRect();
      if (r && cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom) {
        this.attack({ kind: tool, cx, cy });
        return;
      }
    }
    this.pending = null;
    if (this.phase === 'striking') return; // he finishes the strike first
    const p = this.clamp(local.x, local.y);
    this.startWalk(p.x, p.y, () => this.setPhase('idle'));
  }

  // ---- holding fire ----

  /**
   * Pointer down with the fire tool on the focused scene. Released within HOLD_DELAY: a normal click (one throw from
   * hands or mouth). Held longer: keep firing at the pointer until it is released. Returns false when this press is
   * not for fire (then it is handled as a normal click right away).
   */
  private startHold(e: PointerEvent): boolean {
    this.stopHold();
    if (!this.canAttack || !this.inView() || this.tool !== 'fire') return false;
    if (this.phase === 'waving' || this.phase === 'leaving') return false;
    const r = this.focusRoot()?.getBoundingClientRect();
    if (!r || e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return false;
    this.pending = null;
    this.hold = {
      id: e.pointerId,
      cx: e.clientX,
      cy: e.clientY,
      timer: window.setTimeout(this.beginHold, HOLD_DELAY),
      started: false,
      shots: 0,
      firing: false,
    };
    window.addEventListener('pointermove', this.onHoldMove, true);
    window.addEventListener('pointerup', this.onHoldEnd, true);
    window.addEventListener('pointercancel', this.onHoldEnd, true);
    window.addEventListener('blur', this.stopHold);
    document.documentElement.addEventListener('pointerleave', this.onHoldEnd);
    return true;
  }

  private beginHold = () => {
    const h = this.hold;
    if (!h || h.started) return;
    h.started = true;
    h.timer = window.setInterval(this.holdTick, HOLD_FIRE_MS);
    this.holdTick(); // the first shot right away
  };

  private stopHold = () => {
    const h = this.hold;
    if (!h) return;
    this.hold = null;
    if (h.started) clearInterval(h.timer);
    else clearTimeout(h.timer);
    window.removeEventListener('pointermove', this.onHoldMove, true);
    window.removeEventListener('pointerup', this.onHoldEnd, true);
    window.removeEventListener('pointercancel', this.onHoldEnd, true);
    window.removeEventListener('blur', this.stopHold);
    document.documentElement.removeEventListener('pointerleave', this.onHoldEnd);
  };

  private onHoldMove = (e: PointerEvent) => {
    const h = this.hold;
    if (!h || e.pointerId !== h.id) return;
    // a mouse button released outside the window can go unseen: no left button down means stop
    if (e.pointerType === 'mouse' && !(e.buttons & 1)) {
      this.stopHold();
      return;
    }
    h.cx = e.clientX;
    h.cy = e.clientY;
  };

  private onHoldEnd = (e: PointerEvent) => {
    const h = this.hold;
    if (!h || e.pointerId !== h.id) return;
    this.stopHold();
    // a short press is a click: one throw (hands and mouth in turn)
    if (!h.started && e.type === 'pointerup') this.handlePoint(h.cx, h.cy);
  };

  /**
   * One rapid shot at the pointer. The flames themselves stream from his mouth every frame while `hold.firing` (see
   * `frame`); the tick does the damage where they land. While he is busy (the first click's walk and throw, entering)
   * the tick waits; when the pointer moved far he steps to a better spot.
   */
  private holdTick = () => {
    const h = this.hold;
    if (!h) return;
    if (!this.wantActive || !this.inView() || !this.canAttack || this.tool !== 'fire') {
      this.stopHold();
      return;
    }
    h.firing = false;
    // he keeps shooting while he steps to a better spot; only entering and a finishing strike make the tick wait
    if (this.phase !== 'idle' && this.phase !== 'walking') return;
    const root = this.focusRoot();
    const r = root?.getBoundingClientRect();
    if (!root || !r || h.cx < r.left || h.cx > r.right || h.cy < r.top || h.cy > r.bottom) return;
    this.measure(false);
    const tx = h.cx - this.left;
    const ty = h.cy - this.top;
    if (this.phase === 'idle') {
      const stand = this.fireStand(tx, ty);
      if (stand && Math.hypot(stand.x - this.x, stand.y - this.y) >= 6) {
        this.startWalk(stand.x, stand.y, () => this.setPhase('idle'));
      } else if (Math.abs(tx - this.x) > 4) {
        this.face(tx > this.x);
      }
    }
    const full = h.shots++ % 3 === 0; // scorch marks, burning spots and embers only every third shot
    if (this.reduced) {
      this.damage.burn(root, h.cx, h.cy, true, full);
      return;
    }
    h.firing = true;
    const k = this.fxScale();
    const scene = root.getAttribute('data-scene-id');
    const { cx, cy } = h; // the flames are on their way: they land even if the pointer is released meanwhile
    this.later(() => {
      const rr = this.focusRoot();
      if (!rr || rr.getAttribute('data-scene-id') !== scene || !this.wantActive) return;
      const at = { x: cx - this.left, y: cy - this.top };
      const hits = this.damage.burn(rr, cx, cy, false, full);
      this.fx.fireBurst(at, k * 0.7, false);
      if (full) {
        this.fx.groundFire(at, k * 0.75, FIRE_HOLD_MS);
        if (hits.length) this.fx.embers(hits.slice(0, 4).map((x) => this.hitPt(x)), k, 8);
      }
    }, FLAME_TRAVEL);
  };

  // ---- attacks ----

  private attack(a: Attack) {
    if (this.phase === 'striking' || this.phase === 'entering') {
      this.pending = a; // the latest click wins
      return;
    }
    const tx = a.cx - this.left;
    const ty = a.cy - this.top;
    const stand = a.kind === 'coal' ? this.coalStand(tx, ty) : this.fireStand(tx, ty);
    if (!stand || Math.hypot(stand.x - this.x, stand.y - this.y) < 6) {
      this.strike(a);
      return;
    }
    this.startWalk(stand.x, stand.y, () => this.strike(a));
  }

  /** Coal is lobbed from a distance: stay if he is already in range, else walk to a good spot. */
  private coalStand(tx: number, ty: number): Pt | null {
    return this.rangeStand(tx, ty, this.certH * 0.12, this.H * 0.5);
  }

  /** Fire works from a distance too, with the mouth at about the target's height. */
  private fireStand(tx: number, ty: number): Pt | null {
    const feetToMouth = (1 - MOUTH.y / VB_H) * this.certH;
    return this.rangeStand(tx, ty, feetToMouth * 0.9, this.H * 0.45);
  }

  /**
   * A spot RANGE_IDEAL of the width away from the target (on his side, or the other side near an edge), feet `drop`
   * below the target. null when he already stands in range (within `maxDy` of that height).
   */
  private rangeStand(tx: number, ty: number, drop: number, maxDy: number): Pt | null {
    const dx = Math.abs(tx - this.x);
    const dy = Math.abs(ty + drop - this.y);
    if (dx > this.W * RANGE_MIN && dx < this.W * RANGE_MAX && dy < maxDy) return null;
    let dir = this.x <= tx ? 1 : -1;
    const dist = this.W * RANGE_IDEAL;
    let sx = tx - dir * dist;
    const m = this.certW * 0.4;
    if (sx < m || sx > this.W - m) {
      dir = -dir;
      sx = tx - dir * dist;
    }
    return this.clamp(sx, ty + drop);
  }

  private strike(a: Attack) {
    if (!this.wantActive || !this.inView()) return;
    const tx = a.cx - this.left;
    if (Math.abs(tx - this.x) > 4) this.face(tx > this.x);
    this.setPhase('striking');
    const scene = this.focusRoot()?.getAttribute('data-scene-id') ?? null;
    const view = this.viewKey;
    // the strike only lands if the admin is still looking at the same scene
    const root = () => {
      const r = this.focusRoot();
      return r && view === this.viewKey && r.getAttribute('data-scene-id') === scene ? r : null;
    };
    const target = { x: tx, y: a.cy - this.top };
    const k = this.fxScale();

    if (a.kind === 'coal') {
      const smash = (r: HTMLElement) => {
        this.damage.smash(r, a.cx, a.cy, this.reduced);
        if (this.reduced) return;
        const R = COAL_RADIUS * this.damage.stageScale(r) * 0.85;
        this.fx.coalImpact(target, k, Math.max(60, R));
        this.pulse(r, 'cert-shake', 700);
      };
      if (this.reduced) {
        const r = root();
        if (r) smash(r);
        this.later(() => this.strikeDone(), 250);
        return;
      }
      this.pose('is-throwing', THROW_MS);
      this.later(() => {
        if (!root()) return;
        void this.fx.coal(this.bodyPoint(HAND_THROW), target, k).then(() => {
          const r = root();
          if (r && !this.destroyed) smash(r);
        });
      }, THROW_RELEASE);
      this.later(() => this.strikeDone(), THROW_MS);
      return;
    }

    const src = this.nextFire;
    this.nextFire = src === 'hands' ? 'mouth' : 'hands';
    this.emit();
    const land = () => {
      const r = root();
      if (!r) return;
      const hits = this.damage.burn(r, a.cx, a.cy, this.reduced);
      if (this.reduced) return;
      this.fx.fireBurst(target, k);
      this.fx.groundFire(target, k, FIRE_SPOT_MS);
      for (const h of hits.slice(0, 3)) this.fx.groundFire(this.hitPt(h, 0.25), k * 0.6, FIRE_ITEM_MS);
      this.fx.embers([target, ...hits.map((h) => this.hitPt(h))], k);
    };
    if (this.reduced) {
      land();
      this.later(() => this.strikeDone(), 300);
      return;
    }
    if (src === 'hands') {
      this.pose('is-throwing', THROW_MS);
      this.later(() => {
        if (!root()) return;
        void this.fx.fireball(this.bodyPoint(HAND_THROW), target, k).then(() => {
          if (!this.destroyed) land();
        });
      }, THROW_RELEASE);
      this.later(() => this.strikeDone(), THROW_MS);
    } else {
      this.pose('is-breathing', BREATH_MS);
      const now = performance.now();
      this.breath = { from: now + BREATH_START, until: now + BREATH_END, to: target };
      this.later(() => land(), BREATH_START + FLAME_TRAVEL);
      this.later(() => this.strikeDone(), BREATH_MS);
    }
  }

  private strikeDone() {
    if (this.phase !== 'striking') return;
    this.setPhase('idle');
    const p = this.pending;
    this.pending = null;
    if (p && this.wantActive && this.inView() && this.canAttack) this.attack(p);
  }

  /** A body point (viewBox px, facing right) in overlay-local px, for his current spot and direction. */
  private bodyPoint(p: Pt): Pt {
    const vx = this.right ? p.x : VB_W - p.x;
    return {
      x: this.x - this.certW / 2 + (vx / VB_W) * this.certW,
      y: this.y - this.certH + (p.y / VB_H) * this.certH,
    };
  }

  /** Where the flames come out: the mouth marker in the SVG (follows the head's pose and the flip). */
  private mouth(): Pt {
    const r = this.mouthEl?.getBoundingClientRect();
    if (!r || (!r.width && !r.height)) return this.bodyPoint(MOUTH);
    return { x: r.left + r.width / 2 - this.left, y: r.top + r.height / 2 - this.top };
  }

  /** A hit item's point in overlay px, `up` of its height above its centre. */
  private hitPt(h: { cx: number; cy: number; h: number }, up = 0.2): Pt {
    return { x: h.cx - this.left, y: h.cy - this.top - h.h * up };
  }

  private fxScale() {
    return Math.max(0.6, Math.min(1.6, this.certH / 240));
  }

  // ---- phases ----

  private inView() {
    return this.certView !== null && this.certView === this.viewKey;
  }

  private enter(to: Pt | null) {
    this.o.actor.classList.remove('is-fading', 'is-waving');
    this.clearPoses();
    this.pending = null;
    this.measure(true);
    this.applyVisibility();
    const dest = to ?? { x: this.W * rnd(0.42, 0.58), y: this.H * rnd(0.6, 0.72) };
    if (this.reduced) {
      this.x = dest.x;
      this.y = dest.y;
      this.o.actor.classList.add('is-fading');
      this.place();
      requestAnimationFrame(() => requestAnimationFrame(() => this.o.actor.classList.remove('is-fading')));
      this.placed = true;
      this.setPhase('idle');
      return;
    }
    const fromLeft = to ? to.x < this.W / 2 : Math.random() < 0.5;
    this.x = fromLeft ? -this.certW : this.W + this.certW;
    this.y = dest.y;
    this.face(fromLeft);
    this.placed = true;
    this.place();
    this.setPhase('entering');
    this.startWalk(dest.x, dest.y, () => {
      this.setPhase('idle');
      const p = this.pending;
      this.pending = null;
      if (p && this.inView() && this.canAttack) this.attack(p);
    });
  }

  private exit() {
    if (this.finished) return;
    this.walk = null;
    this.pending = null;
    this.clearPoses();
    this.setToolAttr(null);
    const visible = this.inView() && this.placed;
    if (this.reduced || !visible || this.isOutside()) {
      if (visible) this.o.actor.classList.add('is-fading');
      this.setPhase('leaving');
      void this.damage.returnAll(this.reduced).then(() => this.finish());
      this.later(() => this.finish(), 4000);
      return;
    }
    this.setPhase('waving');
    this.o.actor.classList.add('is-waving');
    this.later(() => {
      this.o.actor.classList.remove('is-waving');
      this.leave();
    }, 1500);
  }

  private leave() {
    this.setPhase('leaving');
    this.measure(false);
    const cands = [
      { tx: -this.certW, ty: this.y, d: this.x + this.certW },
      { tx: this.W + this.certW, ty: this.y, d: this.W + this.certW - this.x },
    ];
    cands.sort((a, b) => a.d - b.d);
    const c = cands[0]!;
    const ret = this.damage.returnAll(false);
    this.startWalk(c.tx, c.ty, () => {
      void ret.then(() => this.finish());
    });
    this.later(() => this.finish(), 6000); // safety net
  }

  private finish() {
    if (this.finished || this.destroyed || this.wantActive) return;
    this.finished = true;
    this.damage.cleanup();
    this.fx.clear();
    this.fx.step(performance.now());
    this.walk = null;
    this.placed = false;
    this.certView = null;
    this.phase = 'away';
    this.o.overlay.style.visibility = 'hidden';
    this.o.onDone();
  }

  /** Drop an exit in progress: everything snaps back at once. */
  private hardReset() {
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    this.damage.cleanup();
    this.fx.clear();
    this.breath = null;
    this.walk = null;
    this.pending = null;
    this.clearPoses();
    this.o.actor.classList.remove('is-waving', 'is-walking', 'is-fading');
  }

  private setPhase(p: Phase) {
    this.phase = p;
    this.o.actor.classList.toggle('is-walking', p === 'entering' || p === 'walking' || p === 'leaving');
    if (p === 'idle') this.nextHop = performance.now() + rnd(2200, 4500);
  }

  private applyVisibility() {
    this.o.actor.classList.toggle('is-away', !this.inView());
  }

  private emit() {
    const armed = this.canAttack && this.inView() ? this.tool : 'walk';
    this.o.actor.classList.toggle('is-coal', armed === 'coal');
    this.o.actor.classList.toggle('is-fire', armed === 'fire');
    const s: CertUiState = {
      active: this.wantActive,
      tool: this.tool,
      hasView: this.viewKey !== null,
      inView: this.inView(),
      canAttack: this.canAttack,
      nextFire: this.nextFire,
    };
    const key = JSON.stringify(s);
    if (key === this.lastState) return;
    this.lastState = key;
    this.o.onState(s);
  }

  // ---- poses ----

  private pose(cls: string, ms: number) {
    const a = this.o.actor;
    a.classList.remove('is-throwing', 'is-breathing');
    void a.offsetWidth;
    a.classList.add(cls);
    this.later(() => a.classList.remove(cls), ms + 30);
  }

  private clearPoses() {
    this.o.actor.classList.remove('is-throwing', 'is-breathing');
    this.breath = null;
  }

  private face(right: boolean) {
    this.right = right;
    this.o.actor.classList.toggle('is-left', !right);
  }

  // ---- walking ----

  private startWalk(tx: number, ty: number, done: () => void) {
    if (this.reduced) {
      this.x = tx;
      this.y = ty;
      this.place();
      done();
      return;
    }
    const dist = Math.hypot(tx - this.x, ty - this.y);
    const speed = SPEED * Math.max(0.5, Math.min(1.4, this.W / 1920));
    const dur = Math.max(250, (dist / speed) * 1000);
    // walk cycle in step with the ground: one leg swing per stride
    const step = Math.round(Math.max(160, Math.min(500, ((STRIDE * this.certH) / speed) * 1000)));
    if (step !== this.step) {
      this.step = step;
      this.o.actor.style.setProperty('--cert-step', `${step}ms`);
    }
    if (Math.abs(tx - this.x) > 4) this.face(tx > this.x);
    if (this.phase === 'idle' || this.phase === 'striking') this.setPhase('walking');
    this.walk = { fx: this.x, fy: this.y, tx, ty, t0: performance.now(), dur, done };
  }

  private frame = (now: number) => {
    if (this.destroyed) return;
    this.raf = requestAnimationFrame(this.frame);
    const dt = this.lastFrame ? Math.min(0.05, (now - this.lastFrame) / 1000) : 0;
    this.lastFrame = now;
    if (this.finished) return;
    this.measure(false);
    const w = this.walk;
    if (w) {
      const u = (now - w.t0) / w.dur;
      const p = trapezoid(u);
      this.x = w.fx + (w.tx - w.fx) * p;
      this.y = w.fy + (w.ty - w.fy) * p;
      this.place();
      if (u >= 1) {
        this.walk = null;
        w.done();
      }
    } else if (this.placed) {
      this.place();
      if (this.phase === 'idle' && now > this.nextHop && this.inView()) {
        this.nextHop = now + rnd(3500, 7000);
        this.hop();
      }
    }
    this.flames(now, dt);
    this.fx.step(now);
    if (now - this.lastSweep > 500) {
      this.lastSweep = now;
      this.sweep();
    }
  };

  /** Fire breath (a single shot, or held): flames stream from the mouth this frame. */
  private flames(now: number, dt: number) {
    const h = this.hold;
    const blasting = !!h?.firing && (this.phase === 'idle' || this.phase === 'walking') && this.inView();
    if (blasting !== this.blasting) {
      this.blasting = blasting;
      this.o.actor.classList.toggle('is-blasting', blasting);
    }
    if (!dt || this.reduced) return;
    if (blasting && h) {
      this.fx.flame(this.mouth(), { x: h.cx - this.left, y: h.cy - this.top }, dt, this.fxScale(), 0.8);
      return;
    }
    const b = this.breath;
    if (!b) return;
    if (now >= b.until || !this.inView()) {
      this.breath = null;
      return;
    }
    if (now >= b.from) this.fx.flame(this.mouth(), b.to, dt, this.fxScale());
  }

  /** Re-apply damage to re-mounted stages, keep the cursor hint on the container. */
  private sweep() {
    const c = this.o.getContainer();
    if (!c || !c.isConnected) return;
    if (this.wantActive) this.setToolAttr(c);
    if (this.damage.hasAny()) this.damage.sync(Array.from(c.querySelectorAll<HTMLElement>(this.o.stageSelector)));
  }

  private setToolAttr(c: HTMLElement | null) {
    if (this.toolEl && this.toolEl !== c) delete this.toolEl.dataset.certTool;
    this.toolEl = c;
    if (!c) return;
    const t = !this.inView() ? 'call' : this.canAttack ? this.tool : 'walk';
    if (c.dataset.certTool !== t) c.dataset.certTool = t;
  }

  private focusRoot(): HTMLElement | null {
    const c = this.o.getContainer();
    return c?.querySelector<HTMLElement>(this.o.focusSelector) ?? null;
  }

  /** Track the container rect and size Čert to it. Hides the overlay if the container is gone. */
  private measure(force: boolean) {
    const c = this.o.getContainer();
    const ov = this.o.overlay;
    if (!c || !c.isConnected) {
      this.hidden = true;
      ov.style.visibility = 'hidden';
      return;
    }
    const r = c.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) {
      this.hidden = true;
      ov.style.visibility = 'hidden';
      return;
    }
    if (this.hidden) {
      this.hidden = false;
      force = true;
      ov.style.visibility = 'visible';
    }
    if (!force && r.left === this.left && r.top === this.top && r.width === this.W && r.height === this.H) return;
    const oldW = this.W;
    const oldH = this.H;
    this.left = r.left;
    this.top = r.top;
    this.W = r.width;
    this.H = r.height;
    ov.style.left = `${r.left}px`;
    ov.style.top = `${r.top}px`;
    ov.style.width = `${r.width}px`;
    ov.style.height = `${r.height}px`;
    ov.style.visibility = 'visible';
    this.certH = Math.max(140, Math.min(300, r.height * 0.27));
    this.certW = this.certH * ASPECT;
    this.o.actor.style.setProperty('--cert-h', `${this.certH}px`);
    this.fx.resize(this.W, this.H);
    if (oldW > 0 && (oldW !== this.W || oldH !== this.H)) {
      const sx = this.W / oldW;
      const sy = this.H / oldH;
      this.x *= sx;
      this.y *= sy;
      if (this.walk) {
        this.walk.fx *= sx;
        this.walk.tx *= sx;
        this.walk.fy *= sy;
        this.walk.ty *= sy;
      }
    }
  }

  private place() {
    const tx = this.x - this.certW / 2;
    const ty = this.y - this.certH;
    this.o.actor.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0)`;
  }

  private clamp(x: number, y: number): Pt {
    const mx = this.certW * 0.4;
    return {
      x: Math.max(mx, Math.min(this.W - mx, x)),
      y: Math.max(this.certH * 0.9, Math.min(this.H - 6, y)),
    };
  }

  private isOutside() {
    return this.x < -this.certW * 0.3 || this.x > this.W + this.certW * 0.3 || this.y < 0 || this.y > this.H + this.certH;
  }

  // ---- little effects ----

  private hop() {
    const el = this.o.actor.querySelector('.cert-hop');
    if (!el) return;
    el.classList.remove('is-hopping');
    void (el as HTMLElement).getBoundingClientRect();
    el.classList.add('is-hopping');
  }

  /** Add a class for a while (restarting its CSS animation). Removed by the timer, or by `destroy` via cleanup. */
  private pulse(el: HTMLElement, cls: string, ms: number) {
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
    const t = window.setTimeout(() => {
      this.timers.delete(t);
      el.classList.remove(cls);
    }, ms + 50);
    this.timers.add(t);
  }

  private later(fn: () => void, ms: number) {
    const t = window.setTimeout(() => {
      this.timers.delete(t);
      if (!this.destroyed) fn();
    }, ms);
    this.timers.add(t);
  }
}

function rnd(a: number, b: number) {
  return a + Math.random() * (b - a);
}
