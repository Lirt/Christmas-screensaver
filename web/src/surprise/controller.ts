// Imperative controller for Čert: walking, hit-testing tiles, enter/exit. The React component only renders the DOM.
import { Smasher, tileIdOf } from './smash';

type Phase = 'entering' | 'idle' | 'walking' | 'waving' | 'leaving';

export interface ControllerOptions {
  overlay: HTMLElement;
  actor: HTMLElement;
  sack: () => Element | null;
  getContainer: () => HTMLElement | null;
  getSelector: () => string;
  /** Called once the exit is fully done (items back, Čert gone). */
  onDone: () => void;
}

/** Aspect of the SVG (viewBox 240 x 300). */
const ASPECT = 240 / 300;
/** Average walking speed in px/s at a 1920 px wide container. */
const SPEED = 330;
const RAMP = 0.14;

/** Trapezoid velocity profile: ease in and out at the ends, constant speed between. */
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

export class CertController {
  private o: ControllerOptions;
  private smasher = new Smasher();
  private reduced = false;
  private raf = 0;
  private timers = new Set<number>();
  private phase: Phase = 'entering';
  private wantActive = false;
  private destroyed = false;
  private finished = false;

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
    this.reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.smasher.onGrab = () => this.bumpSack();
    this.raf = requestAnimationFrame(this.frame);
  }

  /** active=true: (re)enter. active=false: wave, leave, return the items, finish. */
  setActive(active: boolean) {
    if (this.destroyed || active === this.wantActive) return;
    this.wantActive = active;
    if (active) {
      if (this.phase === 'leaving' || this.phase === 'waving' || this.finished) this.hardReset();
      this.enter();
    } else {
      this.exit();
    }
  }

  /** Walk to a point given in client coordinates (called on overlay click). */
  goToClient(cx: number, cy: number) {
    if (!this.wantActive || this.phase === 'leaving' || this.phase === 'waving') return;
    this.o.overlay.classList.add('has-clicked');
    const { x, y } = this.clamp(cx - this.left, cy - this.top);
    this.startWalk(x, y, () => this.setPhase('idle'));
  }

  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    this.smasher.cleanup();
  }

  // ---- phases ----

  private enter() {
    this.finished = false;
    this.o.overlay.classList.remove('has-clicked');
    this.o.actor.classList.remove('is-fading', 'is-waving');
    this.measure(true);
    if (this.reduced) {
      this.x = this.W * 0.5;
      this.y = this.H * 0.62;
      this.o.actor.classList.add('is-fading');
      this.place();
      requestAnimationFrame(() => requestAnimationFrame(() => this.o.actor.classList.remove('is-fading')));
      this.setPhase('idle');
      this.placed = true;
      return;
    }
    const fromLeft = Math.random() < 0.5;
    this.x = fromLeft ? -this.certW : this.W + this.certW;
    this.y = this.H * rnd(0.55, 0.7);
    this.right = fromLeft;
    this.placed = true;
    this.place();
    this.setPhase('entering');
    this.startWalk(this.W * rnd(0.42, 0.58), this.H * rnd(0.55, 0.68), () => this.setPhase('idle'));
  }

  private exit() {
    if (this.finished) return;
    this.walk = null;
    if (this.reduced) {
      this.o.actor.classList.add('is-fading');
      this.setPhase('leaving');
      this.later(() => this.finishAfterReturn(), 450);
      return;
    }
    const off = this.isOutside();
    if (off) {
      this.leave();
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
    // the nearest edge, far enough that the whole body is gone
    const cands = [
      { tx: -this.certW, ty: this.y, d: this.x + this.certW },
      { tx: this.W + this.certW, ty: this.y, d: this.W + this.certW - this.x },
      { tx: this.x, ty: -8, d: this.y + 8 },
      { tx: this.x, ty: this.H + this.certH + 24, d: this.H + this.certH + 24 - this.y },
    ];
    cands.sort((a, b) => a.d - b.d);
    const c = cands[0]!;
    // items fly back as he walks away
    const ret = this.smasher.returnAll(false);
    this.startWalk(c.tx, c.ty, () => {
      void ret.then(() => this.finish());
    });
    // safety net if a returning animation never resolves
    this.later(() => this.finish(), 6000);
  }

  private finishAfterReturn() {
    void this.smasher.returnAll(true).then(() => this.finish());
    this.later(() => this.finish(), 3000);
  }

  private finish() {
    if (this.finished || this.destroyed || this.wantActive) return;
    this.finished = true;
    this.smasher.cleanup();
    this.walk = null;
    this.placed = false;
    this.o.overlay.style.visibility = 'hidden';
    this.o.onDone();
  }

  /** Drop any exit in progress: everything snaps back at once. */
  private hardReset() {
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    this.smasher.cleanup();
    this.walk = null;
    this.o.actor.classList.remove('is-waving', 'is-walking', 'is-fading');
  }

  private setPhase(p: Phase) {
    this.phase = p;
    const cl = this.o.actor.classList;
    cl.toggle('is-walking', p === 'entering' || p === 'walking' || p === 'leaving');
    if (p === 'idle') this.nextHop = performance.now() + rnd(2200, 4500);
  }

  // ---- walking ----

  private startWalk(tx: number, ty: number, done: () => void) {
    if (this.reduced) {
      // no walking: appear there, smash what is under him
      this.x = tx;
      this.y = ty;
      this.place();
      this.hitTest();
      done();
      return;
    }
    const dist = Math.hypot(tx - this.x, ty - this.y);
    const speed = SPEED * Math.max(0.5, Math.min(1.4, this.W / 1920));
    const dur = Math.max(250, (dist / speed) * 1000);
    if (Math.abs(tx - this.x) > 4) {
      this.right = tx > this.x;
      this.o.actor.classList.toggle('is-left', !this.right);
    }
    if (this.phase === 'idle') this.setPhase('walking');
    this.walk = { fx: this.x, fy: this.y, tx, ty, t0: performance.now(), dur, done };
  }

  private frame = (now: number) => {
    if (this.destroyed) return;
    this.raf = requestAnimationFrame(this.frame);
    if (this.finished) return;
    this.measure(false);
    const w = this.walk;
    if (w) {
      const u = (now - w.t0) / w.dur;
      const p = trapezoid(u);
      this.x = w.fx + (w.tx - w.fx) * p;
      this.y = w.fy + (w.ty - w.fy) * p;
      this.place();
      if (this.phase !== 'leaving') this.hitTest();
      if (u >= 1) {
        this.walk = null;
        w.done();
      }
    } else if (this.placed) {
      this.place();
      if (this.phase === 'idle' && now > this.nextHop) {
        this.nextHop = now + rnd(3500, 7000);
        this.hop();
      }
    }
    if (now - this.lastSweep > 500) {
      this.lastSweep = now;
      if (this.wantActive || this.phase === 'leaving') this.sweepTiles();
    }
  };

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
    if (!force && r.left === this.left && r.top === this.top && r.width === this.W && r.height === this.H) {
      return;
    }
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
    if (oldW > 0 && (oldW !== this.W || oldH !== this.H)) {
      // keep him at the same relative spot, and scale a walk in progress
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
    // feet centre -> actor top-left
    const tx = this.x - this.certW / 2;
    const ty = this.y - this.certH;
    this.o.actor.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0)`;
  }

  private clamp(x: number, y: number) {
    const mx = this.certW * 0.4;
    return {
      x: Math.max(mx, Math.min(this.W - mx, x)),
      y: Math.max(this.certH * 0.9, Math.min(this.H - 6, y)),
    };
  }

  private isOutside() {
    return this.x < -this.certW * 0.3 || this.x > this.W + this.certW * 0.3 || this.y < 0 || this.y > this.H + this.certH;
  }

  // ---- tiles ----

  private tiles(): HTMLElement[] {
    const c = this.o.getContainer();
    if (!c || !c.isConnected) return [];
    return Array.from(c.querySelectorAll<HTMLElement>(this.o.getSelector()));
  }

  private hitTest() {
    const tiles = this.tiles();
    if (!tiles.length) return;
    // Čert's body box in client px
    const bx0 = this.left + this.x - this.certW * 0.3;
    const bx1 = this.left + this.x + this.certW * 0.3;
    const by0 = this.top + this.y - this.certH * 0.85;
    const by1 = this.top + this.y;
    const hits: { el: HTMLElement; i: number }[] = [];
    tiles.forEach((el, i) => {
      if (this.smasher.hasSmashed(tileIdOf(el, i))) return;
      const r = el.getBoundingClientRect();
      if (r.right > bx0 && r.left < bx1 && r.bottom > by0 && r.top < by1) hits.push({ el, i });
    });
    if (!hits.length) return;
    const sack = this.sackPoint();
    for (const { el, i } of hits) {
      this.smasher.smash(el, i, {
        certX: this.left + this.x,
        certY: this.top + this.y - this.certH * 0.45,
        sackX: sack.x,
        sackY: sack.y,
        reduced: this.reduced,
      });
      if (!this.reduced) this.puff(el);
    }
  }

  private sweepTiles() {
    this.smasher.sweep(this.tiles());
  }

  private sackPoint() {
    const s = this.o.sack();
    if (s) {
      const r = s.getBoundingClientRect();
      if (r.width) return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }
    return { x: this.left + this.x, y: this.top + this.y - this.certH * 0.5 };
  }

  // ---- little effects ----

  private hop() {
    const el = this.o.actor.querySelector('.cert-hop');
    if (!el) return;
    el.classList.remove('is-hopping');
    void (el as HTMLElement).getBoundingClientRect();
    el.classList.add('is-hopping');
  }

  private bumpSack() {
    const el = this.o.actor.querySelector('.cert-sack');
    if (!el) return;
    el.classList.remove('is-bumped');
    void (el as HTMLElement).getBoundingClientRect();
    el.classList.add('is-bumped');
  }

  /** A few cartoon puffs at the middle of the tile he just hit. */
  private puff(tile: HTMLElement) {
    const r = tile.getBoundingClientRect();
    const px = r.left + r.width / 2 - this.left;
    const py = r.top + r.height / 2 - this.top;
    const colors = ['#FFFFFF', '#FFC531', '#E6F6FF', '#FF5A5A'];
    for (let i = 0; i < 7; i++) {
      const d = document.createElement('div');
      d.className = 'cert-puff';
      d.style.left = `${px}px`;
      d.style.top = `${py}px`;
      d.style.background = colors[i % colors.length]!;
      const ang = rnd(0, Math.PI * 2);
      const dist = rnd(50, 130);
      this.o.overlay.appendChild(d);
      const a = d.animate(
        [
          { transform: 'translate(0,0) scale(.4)', opacity: 1 },
          { transform: `translate(${Math.cos(ang) * dist}px, ${Math.sin(ang) * dist - 30}px) scale(${rnd(1.2, 2)})`, opacity: 0 },
        ],
        { duration: rnd(450, 750), easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' },
      );
      a.onfinish = () => d.remove();
    }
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
