// Art of the stamped and textured brushes (poop, ice, sand, gravel, rock). Pure functions from the stored numbers
// (points, colour, size) to SVG markup; every "random" choice comes from hash01 of the sample's index along the stroke,
// so every viewer, the wall and the GL raster draw the same pebbles and poops. Many small things share one <path>
// (dots as zero-length round-capped subpaths, pebbles as arc subpaths), so a stroke is tens of nodes, not thousands.
import type { ReactNode } from 'react';
import type { Point } from '@shared';
import { hash01, samplePolyline, smoothPath, type Sample } from './geometry';
import { toRgb } from './Sprite';

/** Colour swatches with a special meaning (any other colour is used as the one base colour). */
export const GRAVEL_MIXED = '#8E959C';
export const POOP_UNICORN = '#FF9EC4';
const GRAVEL_PALETTE = ['#8E959C', '#A9AFB5', '#6F767D', '#8A6A4F', '#A58563', '#6B5240'];
const UNICORN_PALETTE = ['#FF9EC4', '#B79CFF', '#7FE0C8', '#FFD27A', '#8CC8FF'];

/** CSS colour mixed with another (t = share of `to`). */
function mix(c: string, to: string, t: number): string {
  const a = toRgb(c);
  const b = toRgb(to);
  return `rgb(${Math.round(a[0] + (b[0] - a[0]) * t)},${Math.round(a[1] + (b[1] - a[1]) * t)},${Math.round(a[2] + (b[2] - a[2]) * t)})`;
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Deterministic 0..1 for sample `i`, channel `k`, brush `seed`. */
const rnd = (seed: number, i: number, k: number) => hash01(seed * 100003 + i * 31 + k * 7919);

/** Samples every `step` px along the stroke, the step growing so there are never more than `max` samples. */
export function sampleEven(points: Point[], step: number, max: number): Sample[] {
  let len = 0;
  for (let i = 1; i < points.length; i++) len += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  const st = Math.max(step, len / max);
  return samplePolyline(points, st, st / 2);
}

/** Normal of a sample (perpendicular to the direction of travel). */
const nrm = (s: Sample): [number, number] => [-Math.sin(s.angle), Math.cos(s.angle)];

/** A dot as a zero-length subpath: with a round line cap and a stroke width it paints a circle. */
const dot = (x: number, y: number) => `M${r1(x)} ${r1(y)}h0`;

/** An ellipse subpath (centre, radii, rotation in radians). */
function ellipse(cx: number, cy: number, rx: number, ry: number, rot: number): string {
  const ex = Math.cos(rot) * rx;
  const ey = Math.sin(rot) * rx;
  const deg = r1((rot * 180) / Math.PI);
  return `M${r1(cx - ex)} ${r1(cy - ey)}a${r1(rx)} ${r1(ry)} ${deg} 1 0 ${r1(2 * ex)} ${r1(2 * ey)}a${r1(rx)} ${r1(ry)} ${deg} 1 0 ${r1(-2 * ex)} ${r1(-2 * ey)}`;
}

// ---------- poop ----------

// A cute swirl of three tiers and a curled tip, in unit space (about 1 x 1, centred).
const POOP_BODY =
  'M-0.5 0.33C-0.5 0.46-0.42 0.5-0.3 0.5L0.3 0.5C0.42 0.5 0.5 0.46 0.5 0.33C0.5 0.22 0.44 0.16 0.34 0.13' +
  'C0.44 0.1 0.43-0.06 0.24-0.13C0.36-0.17 0.34-0.3 0.15-0.35C0.24-0.4 0.2-0.48 0.06-0.52C0.0-0.54-0.06-0.5-0.06-0.44' +
  'C-0.1-0.42-0.14-0.4-0.15-0.35C-0.34-0.3-0.36-0.17-0.24-0.13C-0.43-0.06-0.44 0.1-0.34 0.13C-0.44 0.16-0.5 0.22-0.5 0.33Z';
const POOP_GROOVES = 'M-0.34 0.13Q0 0.22 0.34 0.13M-0.24-0.13Q0-0.05 0.24-0.13M-0.15-0.35Q0-0.29 0.15-0.35';
const POOP_SHINE = 'M-0.36 0.3Q-0.34 0.4-0.22 0.43M-0.27-0.02Q-0.26 0.06-0.17 0.08M-0.17-0.27Q-0.16-0.22-0.1-0.2';
const POOP_SMILE = 'M-0.08 0.09Q0 0.15 0.08 0.09';

export function poopArt(points: Point[], color: string, sz: number): ReactNode {
  const base = color || '#8B5A2B';
  const unicorn = base.toUpperCase() === POOP_UNICORN;
  const stamps = sampleEven(points, sz * 0.9, 90).map((s) => {
    const col = unicorn ? UNICORN_PALETTE[s.i % UNICORN_PALETTE.length] : base;
    const dark = unicorn ? '#6A3F86' : mix(col, '#2A1408', 0.5);
    const light = mix(col, '#FFFFFF', 0.4);
    const sc = sz * (0.86 + rnd(1, s.i, 1) * 0.26);
    const rot = r1((rnd(1, s.i, 2) - 0.5) * 26);
    const lift = (rnd(1, s.i, 3) - 0.5) * sz * 0.16;
    const eyes = unicorn || rnd(1, s.i, 4) < 0.6;
    return (
      <g key={s.i} transform={`translate(${r1(s.x)} ${r1(s.y + lift)}) rotate(${rot}) scale(${r2(sc)})`}>
        <path d={POOP_BODY} fill={col} stroke={dark} strokeWidth={0.05} strokeLinejoin="round" />
        <path d={POOP_GROOVES} fill="none" stroke={dark} strokeWidth={0.035} strokeLinecap="round" opacity={0.5} />
        <path d={POOP_SHINE} fill="none" stroke={light} strokeWidth={0.05} strokeLinecap="round" opacity={0.85} />
        {eyes ? (
          <>
            <path d="M-0.15-0.02h0M0.15-0.02h0" stroke="#FFFFFF" strokeWidth={0.23} strokeLinecap="round" />
            <path d="M-0.13 0h0M0.15 0h0" stroke="#2A1408" strokeWidth={0.125} strokeLinecap="round" />
            <path d="M-0.15-0.03h0M0.13-0.03h0" stroke="#FFFFFF" strokeWidth={0.045} strokeLinecap="round" />
            <path d={POOP_SMILE} fill="none" stroke={dark} strokeWidth={0.035} strokeLinecap="round" />
            <path d="M-0.27 0.06h0M0.27 0.06h0" stroke="#FF8FA3" strokeWidth={0.08} strokeLinecap="round" opacity={0.55} />
          </>
        ) : null}
      </g>
    );
  });
  return <>{stamps}</>;
}

// ---------- ice ----------

export function iceArt(points: Point[], color: string, sz: number): ReactNode {
  const base = color || '#BDE6FF';
  const d = smoothPath(points);
  const edge = mix(base, '#2F7FBF', 0.4);
  const pale = mix(base, '#FFFFFF', 0.7);
  const s1 = sz * 0.5;
  // icicles hanging under the band
  let spikes = '';
  for (const s of sampleEven(points, sz * 0.5, 150)) {
    const len = sz * (0.2 + rnd(2, s.i, 1) * 0.8);
    const w = sz * (0.09 + rnd(2, s.i, 2) * 0.07);
    const yb = s.y + s1 * 0.75;
    spikes += `M${r1(s.x - w)} ${r1(yb)}L${r1(s.x + (rnd(2, s.i, 3) - 0.5) * w)} ${r1(yb + len)}L${r1(s.x + w)} ${r1(yb)}Z`;
  }
  // cracks: a short zigzag with a branch, inside the band
  let cracks = '';
  let sparks = '';
  for (const s of sampleEven(points, sz * 1.5, 40)) {
    const [nx, ny] = nrm(s);
    const off = (rnd(2, s.i, 4) - 0.5) * sz * 0.5;
    let x = s.x + nx * off;
    let y = s.y + ny * off;
    let a = rnd(2, s.i, 5) * Math.PI * 2;
    cracks += `M${r1(x)} ${r1(y)}`;
    for (let k = 0; k < 4; k++) {
      const l = sz * (0.1 + rnd(2, s.i, 10 + k) * 0.14);
      x += Math.cos(a) * l;
      y += Math.sin(a) * l;
      cracks += `L${r1(x)} ${r1(y)}`;
      if (k === 1) cracks += `l${r1(Math.cos(a + 0.9) * l * 0.8)} ${r1(Math.sin(a + 0.9) * l * 0.8)}M${r1(x)} ${r1(y)}`;
      a += (rnd(2, s.i, 20 + k) - 0.5) * 1.5;
    }
  }
  for (const s of sampleEven(points, sz * 1.1, 60)) {
    if (rnd(2, s.i, 6) < 0.45) continue;
    const [nx, ny] = nrm(s);
    const off = (rnd(2, s.i, 7) - 0.5) * sz * 0.6;
    const x = s.x + nx * off;
    const y = s.y + ny * off;
    const q = sz * (0.06 + rnd(2, s.i, 8) * 0.07);
    sparks += `M${r1(x)} ${r1(y - q * 2.2)}Q${r1(x)} ${r1(y)} ${r1(x + q * 2.2)} ${r1(y)}Q${r1(x)} ${r1(y)} ${r1(x)} ${r1(y + q * 2.2)}Q${r1(x)} ${r1(y)} ${r1(x - q * 2.2)} ${r1(y)}Q${r1(x)} ${r1(y)} ${r1(x)} ${r1(y - q * 2.2)}Z`;
  }
  const cw = Math.max(1.3, sz * 0.045);
  return (
    <>
      <path d={spikes} fill={mix(base, '#FFFFFF', 0.25)} stroke={edge} strokeWidth={Math.max(1, sz * 0.03)} strokeLinejoin="round" opacity={0.78} />
      <path d={d} fill="none" stroke={edge} strokeWidth={sz + 3} strokeLinecap="round" strokeLinejoin="round" opacity={0.5} />
      <path d={d} fill="none" stroke={base} strokeWidth={sz} strokeLinecap="round" strokeLinejoin="round" opacity={0.66} />
      <path d={d} fill="none" stroke={pale} strokeWidth={sz * 0.55} strokeLinecap="round" strokeLinejoin="round" opacity={0.42} />
      <path d={d} fill="none" stroke="#FFFFFF" strokeWidth={sz * 0.1} strokeLinecap="round" strokeDasharray={`${r1(sz * 0.9)} ${r1(sz * 0.8)}`} transform={`translate(${r1(-sz * 0.1)} ${r1(-sz * 0.2)})`} opacity={0.75} />
      <path d={cracks} fill="none" stroke={edge} strokeWidth={cw} strokeLinecap="round" strokeLinejoin="round" opacity={0.5} transform="translate(1 1)" />
      <path d={cracks} fill="none" stroke="#FFFFFF" strokeWidth={cw} strokeLinecap="round" strokeLinejoin="round" opacity={0.92} />
      <path d={sparks} fill="#FFFFFF" opacity={0.95} />
    </>
  );
}

// ---------- sand ----------

export function sandArt(points: Point[], color: string, sz: number): ReactNode {
  const base = color || '#E8CF98';
  const d = smoothPath(points);
  const shade = mix(base, '#8A5A1E', 0.38);
  const lite = mix(base, '#FFFFFF', 0.45);
  const grainW = Math.max(1.8, sz * 0.06);
  // lumpy edge: overlapping discs along the stroke
  let lumps = '';
  for (const s of sampleEven(points, sz * 0.3, 260)) lumps += ellipse(s.x, s.y, sz * (0.5 + rnd(3, s.i, 1) * 0.1), sz * (0.5 + rnd(3, s.i, 2) * 0.1), 0);
  const grains: string[] = ['', '', ''];
  let n = 0;
  for (const s of sampleEven(points, Math.max(3, sz * 0.13), 500)) {
    const [nx, ny] = nrm(s);
    for (let k = 0; k < 3 && n < 1500; k++, n++) {
      const off = (rnd(3, s.i, 10 + k) - 0.5) * sz * 0.92;
      const al = (rnd(3, s.i, 20 + k) - 0.5) * sz * 0.2;
      grains[Math.floor(rnd(3, s.i, 30 + k) * 3)] += dot(s.x + nx * off + Math.cos(s.angle) * al, s.y + ny * off + Math.sin(s.angle) * al);
    }
  }
  return (
    <>
      <path d={d} fill="none" stroke={shade} strokeWidth={sz} strokeLinecap="round" strokeLinejoin="round" transform={`translate(0 ${r1(sz * 0.1)})`} />
      <path d={lumps} fill={shade} transform={`translate(0 ${r1(sz * 0.1)})`} />
      <path d={d} fill="none" stroke={base} strokeWidth={sz} strokeLinecap="round" strokeLinejoin="round" />
      <path d={lumps} fill={base} />
      <path d={d} fill="none" stroke={lite} strokeWidth={sz * 0.4} strokeLinecap="round" strokeLinejoin="round" opacity={0.55} transform={`translate(0 ${r1(-sz * 0.17)})`} />
      <path d={d} fill="none" stroke={shade} strokeWidth={Math.max(1.2, sz * 0.05)} strokeLinecap="round" strokeDasharray={`${r1(sz * 0.7)} ${r1(sz * 0.5)}`} opacity={0.35} transform={`translate(0 ${r1(sz * 0.14)})`} />
      <path d={grains[0]} stroke={shade} strokeWidth={grainW} strokeLinecap="round" opacity={0.75} />
      <path d={grains[1]} stroke={lite} strokeWidth={grainW} strokeLinecap="round" opacity={0.95} />
      <path d={grains[2]} stroke={mix(base, '#B8863C', 0.5)} strokeWidth={grainW * 0.85} strokeLinecap="round" opacity={0.8} />
    </>
  );
}

// ---------- gravel ----------

export function gravelArt(points: Point[], color: string, sz: number): ReactNode {
  const base = color || GRAVEL_MIXED;
  const palette =
    base.toUpperCase() === GRAVEL_MIXED
      ? GRAVEL_PALETTE
      : [mix(base, '#000000', 0.3), base, mix(base, '#FFFFFF', 0.22), mix(base, '#000000', 0.12), mix(base, '#FFFFFF', 0.4), mix(base, '#3A2A1A', 0.3)];
  const d = smoothPath(points);
  const fills: string[] = palette.map(() => '');
  let shadow = '';
  let shine = '';
  let n = 0;
  for (const s of sampleEven(points, Math.max(4, sz * 0.12), 600)) {
    const [nx, ny] = nrm(s);
    for (let k = 0; k < 3 && n < 1500; k++, n++) {
      const off = (rnd(4, s.i, 10 + k) - 0.5) * sz * 0.8;
      const al = (rnd(4, s.i, 20 + k) - 0.5) * sz * 0.2;
      const x = s.x + nx * off + Math.cos(s.angle) * al;
      const y = s.y + ny * off + Math.sin(s.angle) * al;
      const rx = sz * (0.085 + rnd(4, s.i, 30 + k) * 0.095);
      const ry = rx * (0.62 + rnd(4, s.i, 40 + k) * 0.3);
      const rot = rnd(4, s.i, 50 + k) * Math.PI;
      shadow += ellipse(x + rx * 0.2, y + rx * 0.4, rx, ry, rot);
      fills[Math.floor(rnd(4, s.i, 60 + k) * palette.length)] += ellipse(x, y, rx, ry, rot);
      shine += dot(x - rx * 0.32, y - ry * 0.35);
    }
  }
  return (
    <>
      <path d={d} fill="none" stroke={mix(palette[0], '#2A2118', 0.35)} strokeWidth={sz * 0.8} strokeLinecap="round" strokeLinejoin="round" />
      <path d={shadow} fill="#1A120A" opacity={0.38} />
      {fills.map((f, i) => (f ? <path key={i} d={f} fill={palette[i]} /> : null))}
      <path d={shine} stroke="#FFFFFF" strokeWidth={Math.max(1.2, sz * 0.045)} strokeLinecap="round" opacity={0.4} />
    </>
  );
}

// ---------- rock ----------

export function rockArt(points: Point[], color: string, sz: number): ReactNode {
  const base = color || '#8A9099';
  const lite = mix(base, '#FFFFFF', 0.34);
  const dark = mix(base, '#1C2A3A', 0.4);
  const line = mix(base, '#10202F', 0.62);
  let shadows = '';
  const rocks = sampleEven(points, sz * 0.8, 100).map((s) => {
    const R = sz * (0.4 + rnd(5, s.i, 1) * 0.16);
    const cx = s.x + (rnd(5, s.i, 2) - 0.5) * sz * 0.2;
    const cy = s.y + (rnd(5, s.i, 3) - 0.5) * sz * 0.2;
    const n = 6 + Math.floor(rnd(5, s.i, 4) * 3);
    const a0 = rnd(5, s.i, 5) * Math.PI * 2;
    const V: [number, number][] = [];
    for (let k = 0; k < n; k++) {
      const a = a0 + ((k + (rnd(5, s.i, 10 + k) - 0.5) * 0.5) / n) * Math.PI * 2;
      const rr = R * (0.8 + rnd(5, s.i, 30 + k) * 0.32);
      V.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.82]);
    }
    const p0: [number, number] = [cx - R * 0.14, cy - R * 0.18];
    const bins = ['', '', ''];
    for (let k = 0; k < n; k++) {
      const a = V[k];
      const b = V[(k + 1) % n];
      const mx = (a[0] + b[0]) / 2 - cx;
      const my = ((a[1] + b[1]) / 2 - cy) / 0.82;
      const l = Math.hypot(mx, my) || 1;
      const lit = (mx / l) * -0.5 + (my / l) * -0.85;
      bins[lit > 0.3 ? 0 : lit < -0.25 ? 2 : 1] += `M${r1(p0[0])} ${r1(p0[1])}L${r1(a[0])} ${r1(a[1])}L${r1(b[0])} ${r1(b[1])}Z`;
    }
    shadows += ellipse(cx + R * 0.12, cy + R * 0.62, R * 1.02, R * 0.3, 0);
    const outline = `M${V.map((v) => `${r1(v[0])} ${r1(v[1])}`).join('L')}Z`;
    return (
      <g key={s.i}>
        <path d={bins[0]} fill={lite} />
        <path d={bins[1]} fill={base} />
        <path d={bins[2]} fill={dark} />
        <path d={outline} fill="none" stroke={line} strokeWidth={Math.max(1.6, sz * 0.05)} strokeLinejoin="round" />
      </g>
    );
  });
  return (
    <>
      <path d={shadows} fill="#10202F" opacity={0.22} />
      {rocks}
    </>
  );
}
