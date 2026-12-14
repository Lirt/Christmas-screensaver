// Short-lived particle effects on the surprise overlay (overlay-local px): puffs, coal dust, fireballs, flame
// breath, impact bursts and embers. WAAPI transform + opacity only; a global cap keeps the projector laptop happy.

const MAX_PARTICLES = 140;
let live = 0;

const rand = (a: number, b: number) => a + Math.random() * (b - a);

export interface Pt {
  x: number;
  y: number;
}

/** Append a particle and animate it; it removes itself at the end. Returns null when over the cap. */
function particle(
  overlay: HTMLElement,
  cls: string,
  at: Pt,
  size: number,
  frames: Keyframe[],
  opts: KeyframeAnimationOptions,
): Animation | null {
  if (live >= MAX_PARTICLES) return null;
  const d = document.createElement('div');
  d.className = `cert-p ${cls}`;
  d.style.left = `${at.x.toFixed(1)}px`;
  d.style.top = `${at.y.toFixed(1)}px`;
  d.style.width = d.style.height = `${size.toFixed(1)}px`;
  d.style.margin = `${(-size / 2).toFixed(1)}px 0 0 ${(-size / 2).toFixed(1)}px`;
  overlay.appendChild(d);
  live++;
  const a = d.animate(frames, { fill: 'forwards', ...opts }); // CSS keeps it invisible during a delay
  const done = () => {
    if (!d.isConnected) return;
    d.remove();
    live--;
  };
  a.onfinish = done;
  a.oncancel = done;
  return a;
}

/** Cartoon puffs (snowy white/yellow, or sooty grey for coal). */
export function puffs(overlay: HTMLElement, at: Pt, scale: number, kind: 'party' | 'soot', n = 8) {
  const colors = kind === 'soot' ? ['#3B3B49', '#5A5A6A', '#22222A', '#8A8A99'] : ['#FFFFFF', '#FFC531', '#E6F6FF', '#FF5A5A'];
  for (let i = 0; i < n; i++) {
    const ang = rand(0, Math.PI * 2);
    const dist = rand(40, 120) * scale;
    const p = particle(
      overlay,
      'cert-puff',
      at,
      rand(14, 26) * scale,
      [
        { transform: 'translate(0,0) scale(.4)', opacity: 1, background: colors[i % colors.length]! },
        {
          transform: `translate(${(Math.cos(ang) * dist).toFixed(0)}px, ${(Math.sin(ang) * dist * 0.6 - 30 * scale).toFixed(0)}px) scale(${rand(1.2, 2.2).toFixed(2)})`,
          opacity: 0,
          background: colors[i % colors.length]!,
        },
      ],
      { duration: rand(450, 800), easing: 'cubic-bezier(.2,.7,.3,1)' },
    );
    if (!p) return;
  }
}

/** Quadratic bezier point. */
function qb(a: Pt, c: Pt, b: Pt, t: number): Pt {
  const u = 1 - t;
  return { x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y };
}

/** A fireball thrown along an arc from `from` to `to`. Resolves when it arrives. */
export function fireball(overlay: HTMLElement, from: Pt, to: Pt, scale: number): Promise<void> {
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  const dur = Math.max(280, Math.min(650, dist * 0.9));
  const ctrl = { x: (from.x + to.x) / 2, y: Math.min(from.y, to.y) - Math.max(40, dist * 0.22) };
  const steps = 8;
  const frames: Keyframe[] = [];
  for (let i = 0; i <= steps; i++) {
    const p = qb(from, ctrl, to, i / steps);
    const s = 0.7 + 0.5 * (i / steps);
    frames.push({ transform: `translate(${(p.x - from.x).toFixed(1)}px, ${(p.y - from.y).toFixed(1)}px) scale(${s.toFixed(2)}) rotate(${i * 45}deg)`, opacity: 1 });
  }
  particle(overlay, 'cert-fireball', from, 46 * scale, frames, { duration: dur, easing: 'linear' });
  // a trail of little flames left behind
  for (let i = 1; i < 9; i++) {
    const t = i / 9;
    const p = qb(from, ctrl, to, t);
    particle(
      overlay,
      `cert-flame cert-flame--${i % 3}`,
      p,
      rand(14, 24) * scale,
      [
        { transform: 'translate(0,0) scale(1)', opacity: 0.95 },
        { transform: `translate(${rand(-8, 8).toFixed(0)}px, ${(-rand(18, 40) * scale).toFixed(0)}px) scale(.2)`, opacity: 0 },
      ],
      { duration: rand(320, 520), delay: dur * t, easing: 'ease-out' },
    );
  }
  return new Promise((r) => window.setTimeout(r, dur));
}

/** Fire breath: a stream of flame blobs from the mouth to `to`. Resolves when the first flames arrive. */
export function flameStream(overlay: HTMLElement, from: Pt, to: Pt, scale: number): Promise<void> {
  const n = 22;
  const spread = 30 * scale;
  const travel = 360;
  for (let i = 0; i < n; i++) {
    const end = { x: to.x + rand(-spread, spread), y: to.y + rand(-spread, spread) };
    const mid = { x: from.x + (end.x - from.x) * 0.5 + rand(-6, 6), y: from.y + (end.y - from.y) * 0.5 + rand(-10, 10) };
    particle(
      overlay,
      `cert-flame cert-flame--${i % 3}`,
      from,
      rand(36, 56) * scale,
      [
        { transform: 'translate(0,0) scale(.3)', opacity: 1 },
        { transform: `translate(${(mid.x - from.x).toFixed(0)}px, ${(mid.y - from.y).toFixed(0)}px) scale(1)`, opacity: 1, offset: 0.5 },
        { transform: `translate(${(end.x - from.x).toFixed(0)}px, ${(end.y - from.y).toFixed(0)}px) scale(1.7)`, opacity: 0 },
      ],
      { duration: travel + rand(-40, 60), delay: i * 26, easing: 'cubic-bezier(.3,.5,.6,1)' },
    );
  }
  return new Promise((r) => window.setTimeout(r, travel * 0.8));
}

/** A round flash where fire lands. */
export function burst(overlay: HTMLElement, at: Pt, scale: number) {
  particle(
    overlay,
    'cert-burst',
    at,
    120 * scale,
    [
      { transform: 'scale(.2)', opacity: 1 },
      { transform: 'scale(1.3)', opacity: 0.9, offset: 0.35 },
      { transform: 'scale(1.7)', opacity: 0 },
    ],
    { duration: 520, easing: 'ease-out' },
  );
}

/** A slam ring where coal hands land. */
export function slam(overlay: HTMLElement, at: Pt, scale: number) {
  particle(
    overlay,
    'cert-slam',
    at,
    110 * scale,
    [
      { transform: 'scale(.3, .15)', opacity: 1 },
      { transform: 'scale(1.8, .9)', opacity: 0 },
    ],
    { duration: 420, easing: 'ease-out' },
  );
}

/** Embers rising from burning items. */
export function embers(overlay: HTMLElement, points: Pt[], scale: number, total = 36) {
  if (!points.length) return;
  for (let i = 0; i < total; i++) {
    const p = points[i % points.length]!;
    const at = { x: p.x + rand(-30, 30) * scale, y: p.y + rand(-20, 20) * scale };
    const a = particle(
      overlay,
      `cert-ember${i % 3 === 0 ? ' cert-ember--hot' : ''}`,
      at,
      rand(5, 10) * scale,
      [
        { transform: 'translate(0,0)', opacity: 0 },
        { transform: `translate(${rand(-10, 10).toFixed(0)}px, ${(-rand(20, 40) * scale).toFixed(0)}px)`, opacity: 1, offset: 0.2 },
        { transform: `translate(${rand(-40, 40).toFixed(0)}px, ${(-rand(90, 180) * scale).toFixed(0)}px)`, opacity: 0 },
      ],
      { duration: rand(900, 1600), delay: rand(0, 700), easing: 'ease-out' },
    );
    if (!a) return;
  }
}
