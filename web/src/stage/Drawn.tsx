// Inline SVG for the drawn kinds (brush, lights, sketch). Generated only from numbers: no user markup.
import { useId, type ReactNode } from 'react';
import type { BrushItem, LightsItem, Point, SketchItem } from '@shared';
import { hash01, samplePolyline, smoothPath } from './geometry';
import { SPRITE_RES, SPRITE_RES_LITE, Sprite, rgba, spriteFrame, toRgb } from './Sprite';
import { gravelArt, iceArt, poopArt, rockArt, sampleEven, sandArt } from './brushArt';

const BULB_COLORS = ['#FF5A5A', '#FFE27A', '#5AE08F', '#6CB8F5'];
const BAUBLE_COLORS = ['#D7322A', '#FFC531', '#FFFFFF', '#6CB8F5'];
/** The garland brush's "mixed baubles" colour (also its default). Any other colour makes baubles of that colour. */
export const GARLAND_MIXED = '#187A43';
/** Line width of magic-pen strokes, in the sketch's own box px. */
export const SKETCH_STROKE = 10;

/**
 * How a drawing stored in `box` px fills the item's w x h. It stretches when w:h differs from the box (side handles):
 * points get the non-uniform part (ax, ay) and the viewBox the uniform part m = sqrt(sx * sy), so line widths, bulbs
 * and baubles keep their look (and stay round) while the shape stretches. Same box ratio: ax = ay = 1, as before.
 */
function drawnFrame(box: [number, number] | undefined, w: number, h: number) {
  const bw = box?.[0] || w || 1;
  const bh = box?.[1] || h || 1;
  const sx = (w || bw) / bw;
  const sy = (h || bh) / bh;
  const m = Math.sqrt(sx * sy) || 1;
  const ax = sx / m;
  const ay = sy / m;
  const same = Math.abs(ax - 1) < 1e-3 && Math.abs(ay - 1) < 1e-3;
  return { vw: same ? bw : bw * ax, vh: same ? bh : bh * ay, ax: same ? 1 : ax, ay: same ? 1 : ay };
}

/** The drawing's points in DrawnSvg's viewBox (stretched to the item's w:h). */
function stretched(points: Point[], box: [number, number] | undefined, w: number, h: number): Point[] {
  const f = drawnFrame(box, w, h);
  return f.ax === 1 && f.ay === 1 ? points : points.map(([x, y]) => [x * f.ax, y * f.ay] as Point);
}

function DrawnSvg({ box, w, h, children }: { box?: [number, number]; w: number; h: number; children: ReactNode }) {
  const { vw, vh } = drawnFrame(box, w, h);
  return (
    <svg
      className="stage-drawn"
      viewBox={`0 0 ${vw} ${vh}`}
      preserveAspectRatio="xMidYMid meet"
      width="100%"
      height="100%"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

/** Brush drawing parts: the SVG body in the viewBox 0 0 vw vh, and for neon the glow sprite's stroke (else null). */
export function brushParts(item: BrushItem): { vw: number; vh: number; body: ReactNode; neon: { d: string; color: string; sz: number } | null; pad: number } {
  const { brush, color, size, box } = item.data;
  const points = stretched(item.data.points, box, item.w, item.h);
  const d = smoothPath(points);
  const sz = Math.max(2, size || 20);
  const { vw, vh } = drawnFrame(box, item.w, item.h);
  let body: ReactNode;
  let neon: { d: string; color: string; sz: number } | null = null;

  switch (brush) {
    case 'snow': {
      const dots = samplePolyline(points, Math.max(10, sz * 0.7)).map((s) => {
        const a = hash01(s.i * 7 + 1) * Math.PI * 2;
        const dist = sz * (0.55 + hash01(s.i * 13 + 5) * 0.6);
        return (
          <circle
            key={s.i}
            cx={s.x + Math.cos(a) * dist}
            cy={s.y + Math.sin(a) * dist}
            r={Math.max(1.5, sz * (0.06 + hash01(s.i * 3 + 2) * 0.08))}
            fill="#FFFFFF"
          />
        );
      });
      // Lumpy cushion: overlapping puffs along the stroke (soft blue shadow underneath), plus a few flakes around.
      const puffs = samplePolyline(points, Math.max(8, sz * 0.4), 0);
      const puffR = (i: number) => sz * (0.55 + hash01(i * 17 + 9) * 0.14);
      body = (
        <>
          <path d={d} fill="none" stroke="#CFE8F7" strokeWidth={sz} strokeLinecap="round" strokeLinejoin="round" transform={`translate(0 ${sz * 0.14})`} />
          {puffs.map((s) => (
            <circle key={`b${s.i}`} cx={s.x} cy={s.y + sz * 0.14} r={puffR(s.i) * 0.96} fill="#CFE8F7" />
          ))}
          <path d={d} fill="none" stroke={color || '#FFFFFF'} strokeWidth={sz} strokeLinecap="round" strokeLinejoin="round" />
          {puffs.map((s) => (
            <circle key={`w${s.i}`} cx={s.x} cy={s.y - sz * 0.04} r={puffR(s.i) * 0.9} fill={color || '#FFFFFF'} />
          ))}
          {dots}
        </>
      );
      break;
    }
    case 'grass': {
      const base = color || '#22A45D';
      const blades = samplePolyline(points, Math.max(6, sz * 0.45)).map((s) => {
        const len = sz * (0.7 + hash01(s.i * 11) * 0.8);
        const lean = (hash01(s.i * 5 + 3) - 0.5) * 0.9;
        const tx = s.x + Math.sin(lean) * len;
        const ty = s.y - Math.cos(lean) * len;
        return (
          <path
            key={s.i}
            d={`M${s.x} ${s.y}Q${(s.x + tx) / 2 + lean * 4} ${(s.y + ty) / 2} ${tx} ${ty}`}
            fill="none"
            stroke={s.i % 3 === 0 ? '#187A43' : s.i % 3 === 1 ? base : '#5AE08F'}
            strokeWidth={Math.max(2, sz * 0.18)}
            strokeLinecap="round"
          />
        );
      });
      body = (
        <>
          <path d={d} fill="none" stroke="#187A43" strokeWidth={sz * 0.6} strokeLinecap="round" strokeLinejoin="round" />
          {blades}
        </>
      );
      break;
    }
    case 'neon': {
      // The soft glow is a low-res blurred sprite under the crisp tube (see NeonGlow); no SVG blur filter.
      const c = color || '#FF5AC8';
      neon = { d, color: c, sz };
      body = (
        <>
          <path d={d} fill="none" stroke={c} strokeWidth={sz} strokeLinecap="round" strokeLinejoin="round" />
          <path d={d} fill="none" stroke="#FFFFFF" strokeWidth={sz * 0.35} strokeLinecap="round" strokeLinejoin="round" opacity={0.85} />
        </>
      );
      break;
    }
    case 'poop':
      body = poopArt(points, color, sz);
      break;
    case 'ice':
      body = iceArt(points, color, sz);
      break;
    case 'sand':
      body = sandArt(points, color, sz);
      break;
    case 'gravel':
      body = gravelArt(points, color, sz);
      break;
    case 'rock':
      body = rockArt(points, color, sz);
      break;
    case 'garland':
    default: {
      const single = color && color !== GARLAND_MIXED ? color : null;
      // One chosen colour: mostly that colour with a gold (or red) bauble every third one. Default: mixed.
      const palette = single ? [single, single, single.toUpperCase() === '#FFC531' ? '#D7322A' : '#FFC531'] : BAUBLE_COLORS;
      const baubles = samplePolyline(points, Math.max(24, sz * 1.8)).map((s) => (
        <g key={s.i}>
          <circle cx={s.x} cy={s.y + sz * 0.35} r={sz * 0.42} fill={palette[s.i % palette.length]} />
          <circle cx={s.x - sz * 0.13} cy={s.y + sz * 0.22} r={sz * 0.11} fill="#FFFFFF" opacity={0.7} />
        </g>
      ));
      body = (
        <>
          <path d={d} fill="none" stroke="#0F5A30" strokeWidth={sz} strokeLinecap="round" strokeLinejoin="round" transform={`translate(0 ${sz * 0.1})`} />
          <path d={d} fill="none" stroke="#187A43" strokeWidth={sz} strokeLinecap="round" strokeLinejoin="round" />
          <path d={d} fill="none" stroke="#2FA36B" strokeWidth={sz * 0.45} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={`${sz * 0.3} ${sz * 0.5}`} />
          {baubles}
        </>
      );
    }
  }
  // how far the drawing may reach past its viewBox (strokes, puffs, flakes, grass blades), viewBox units
  return { vw, vh, body, neon, pad: sz * 1.7 + 4 };
}

/** `lite`: wall tiles (coarser glow sprites). */
export function BrushView({ item, lite = false }: { item: BrushItem; lite?: boolean }) {
  const { box } = item.data;
  const { body, neon } = brushParts(item);
  if (neon) {
    return (
      <div className="stage-drawn-wrap">
        <NeonGlow d={neon.d} color={neon.color} sz={neon.sz} box={box} w={item.w} h={item.h} lite={lite} />
        <DrawnSvg box={box} w={item.w} h={item.h}>
          {body}
        </DrawnSvg>
      </div>
    );
  }
  return (
    <DrawnSvg box={box} w={item.w} h={item.h}>
      {body}
    </DrawnSvg>
  );
}

/**
 * Neon glow: the tube's stroke (1.6 x size wide, 0.9 opacity) blurred by sigma 0.6 x size, drawn once into a low-res
 * canvas. Same look as the former SVG feGaussianBlur, without re-running a big blur on every repaint and zoom step.
 * The blur is a canvas shadow (works everywhere): the stroke itself is drawn off-canvas and only its shadow lands.
 */
export function neonGlowSprite(d: string, color: string, sz: number, box: [number, number] | undefined, w: number, h: number) {
  const { vw, vh } = drawnFrame(box, w, h);
  const pad = sz * 2.8;
  const frame = spriteFrame(vw, vh, w, h, pad);
  const draw = (ctx: CanvasRenderingContext2D, px: number) => {
    if (typeof Path2D === 'undefined') return;
    const path = new Path2D(d);
    const off = 100000; // device px: the stroke is drawn this far to the left, its shadow is shifted back
    const k = frame.u; // item px per viewBox unit
    ctx.save();
    ctx.setTransform(px * k, 0, 0, px * k, pad * k * px - off, pad * k * px);
    ctx.shadowColor = rgba(toRgb(color), 0.9);
    ctx.shadowBlur = 2 * sz * 0.6 * k * px;
    ctx.shadowOffsetX = off;
    ctx.strokeStyle = '#000';
    ctx.lineWidth = sz * 1.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke(path);
    ctx.restore();
  };
  return { frame, draw, key: `${d}|${color}|${sz}|${vw}|${vh}|${w}|${h}` };
}

function NeonGlow({ d, color, sz, box, w, h, lite }: { d: string; color: string; sz: number; box?: [number, number]; w: number; h: number; lite: boolean }) {
  const g = neonGlowSprite(d, color, sz, box, w, h);
  return <Sprite frame={g.frame} res={lite ? SPRITE_RES_LITE : SPRITE_RES} drawKey={g.key} draw={g.draw} />;
}

/** Reach of one bulb's halo of the classic string, in the item's own px (it spills well past the item's box, which is fine: it overflows). */
export const HALO_R = 110;
export const TWINKLE_S = 1.6;

/** Per light style: bulb spacing along the stroke (px), the most bulbs, halo reach. */
const LIGHT_CFG = {
  string: { step: 40, start: 20, max: 2000, haloR: HALO_R },
  fairy: { step: 30, start: 15, max: 160, haloR: 72 },
  led: { step: 13, start: 6.5, max: 320, haloR: 30 },
} as const;

/**
 * A string of lit bulbs. Per bulb: a white-hot core in a coloured glass bulb, and a soft halo that spreads far beyond
 * it, so the scene around the string looks lit. The crisp parts (wire, sockets, bulbs, the pale band) are one static
 * SVG. The halos are low-res canvas sprites (see Sprite.tsx), one per twinkle phase group: the bulbs are split into
 * 4 groups (2 on wall tiles) by their old per-bulb phase, and each group's sprite fades in and out with a CSS opacity
 * animation, which the compositor runs without any main-thread work (the old per-bulb SVG animations restyled and
 * repainted the whole string 60 times a second). The glow never takes pointer events.
 * `twinkle=false`: static halos (one sprite), e.g. the live preview while drawing.
 * Styles: `string` (default) hangs bulbs with sockets under a dark wire; `fairy` has no visible cable, just small
 * glowing orbs on the stroke; `led` has dense tiny bright points on a nearly invisible cable. Fairy and LED bulbs are
 * grouped by colour into a few paths, so a dense stroke is still few nodes.
 */
export function lightsParts(item: LightsItem, twinkle: boolean, lite: boolean, uid: string) {
  const { colors, box } = item.data;
  const style = item.data.style && item.data.style in LIGHT_CFG ? item.data.style : 'string';
  const cfg = LIGHT_CFG[style];
  const points = stretched(item.data.points, box, item.w, item.h);
  const cs = colors && colors.length ? colors : BULB_COLORS;
  const d = smoothPath(points);
  const samples = style === 'string' ? samplePolyline(points, cfg.step, cfg.start) : sampleEven(points, cfg.step, cfg.max);
  const bulbs = samples.map((b) => {
    if (style !== 'string') {
      // Fairy / LED: on the stroke, fairy bulbs a little off it and in different sizes.
      const nx = -Math.sin(b.angle);
      const ny = Math.cos(b.angle);
      const off = style === 'fairy' ? (hash01(b.i * 5 + 11) - 0.5) * 9 : 0;
      const r = style === 'fairy' ? 5.5 + hash01(b.i * 3 + 17) * 3 : 3.8;
      return { b, c: cs[b.i % cs.length], cx: b.x + nx * off, cy: b.y + ny * off, deg: 0, r };
    }
    // Bulbs hang below the wire, perpendicular to it (always on the lower side).
    let nx = -Math.sin(b.angle);
    let ny = Math.cos(b.angle);
    if (ny < 0) {
      nx = -nx;
      ny = -ny;
    }
    const cx = b.x + nx * 11;
    const cy = b.y + ny * 11;
    return { b, c: cs[b.i % cs.length], cx, cy, deg: (Math.atan2(ny, nx) * 180) / Math.PI - 90, r: 0 };
  });
  const haloR = cfg.haloR;
  const hy = style === 'string' ? 3 : 0;
  const on = twinkle && item.data.twinkle;
  const groups = on ? (lite ? 2 : 4) : 1;
  const groupOf = (i: number) => (groups === 1 ? 0 : Math.min(groups - 1, Math.floor((((i * 0.37) % TWINKLE_S) / TWINKLE_S) * groups)));
  const { vw, vh } = drawnFrame(box, item.w, item.h);
  const frame = spriteFrame(vw, vh, item.w, item.h, haloR);
  const haloKey = `${style}|${bulbs.map(({ cx, cy, c }) => `${cx.toFixed(1)},${cy.toFixed(1)},${c}`).join(';')}|${vw}|${vh}|${item.w}|${item.h}`;
  const drawGroup = (g: number) => (ctx: CanvasRenderingContext2D) => {
    const u = frame.width / (vw + 2 * haloR);
    const r = haloR * u;
    for (const { b, c, cx, cy } of bulbs) {
      if (groupOf(b.i) !== g) continue;
      const x = (cx + haloR) * u;
      const y = (cy + hy + haloR) * u;
      const rgb = toRgb(c);
      const grd = ctx.createRadialGradient(x, y, 0, x, y, r);
      if (style === 'led') {
        // small and crisp: a hot core, a tight coloured glow, then a quick fade
        grd.addColorStop(0, 'rgba(255,255,255,1)');
        grd.addColorStop(0.14, rgba(rgb, 1));
        grd.addColorStop(0.3, rgba(rgb, 0.45));
        grd.addColorStop(0.55, rgba(rgb, 0.1));
        grd.addColorStop(1, rgba(rgb, 0));
      } else if (style === 'fairy') {
        grd.addColorStop(0, 'rgba(255,255,255,0.95)');
        grd.addColorStop(0.1, rgba(rgb, 0.9));
        grd.addColorStop(0.3, rgba(rgb, 0.4));
        grd.addColorStop(0.62, rgba(rgb, 0.11));
        grd.addColorStop(1, rgba(rgb, 0));
      } else {
        grd.addColorStop(0, 'rgba(255,255,255,0.9)');
        grd.addColorStop(0.09, rgba(rgb, 0.85));
        grd.addColorStop(0.26, rgba(rgb, 0.45));
        grd.addColorStop(0.58, rgba(rgb, 0.15));
        grd.addColorStop(1, rgba(rgb, 0));
      }
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  /** animation-delay of group g's twinkle, seconds (negative). */
  const delay = (g: number) => -((g + 0.5) / groups) * TWINKLE_S;
  let body: ReactNode;
  if (style === 'led') {
    const byColour = new Map<string, string>();
    let all = '';
    for (const { c, cx, cy } of bulbs) {
      const p = `M${cx.toFixed(1)} ${cy.toFixed(1)}h0`;
      byColour.set(c, (byColour.get(c) ?? '') + p);
      all += p;
    }
    body = (
      <>
        <path d={d} fill="none" stroke="#E4EEF9" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" opacity={0.3} />
        {[...byColour].map(([c, p]) => (
          <path key={c} d={p} stroke={c} strokeWidth={8} strokeLinecap="round" />
        ))}
        <path d={all} stroke="#FFFFFF" strokeWidth={3.6} strokeLinecap="round" opacity={0.95} />
      </>
    );
  } else if (style === 'fairy') {
    let glints = '';
    for (const { b, cx, cy, r } of bulbs) if (b.i % 3 === 0) glints += `M${(cx - r * 1.5).toFixed(1)} ${cy.toFixed(1)}h${(r * 3).toFixed(1)}M${cx.toFixed(1)} ${(cy - r * 1.5).toFixed(1)}v${(r * 3).toFixed(1)}`;
    body = (
      <>
        <path d={d} fill="none" stroke="#FFF1C9" strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" opacity={0.28} />
        {bulbs.map(({ b, c, cx, cy, r }) => (
          <g key={b.i}>
            <circle cx={cx} cy={cy} r={r} fill={c} />
            <circle cx={cx} cy={cy} r={r * 0.55} fill="#FFFFFF" opacity={0.92} />
            <circle cx={cx - r * 0.3} cy={cy - r * 0.32} r={r * 0.2} fill="#FFFFFF" />
          </g>
        ))}
        <path d={glints} stroke="#FFFFFF" strokeWidth={1.2} strokeLinecap="round" opacity={0.7} />
      </>
    );
  } else {
    body = (
      <>
        <defs>
          <radialGradient id={`lw${uid}`} cx="0.42" cy="0.38" r="0.62">
            <stop offset="0" stopColor="#FFFFFF" stopOpacity={1} />
            <stop offset="0.45" stopColor="#FFFFFF" stopOpacity={0.75} />
            <stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
          </radialGradient>
        </defs>
        {/* Light on the surroundings: a pale wide band along the string (no blur); the halos are the sprites. */}
        <g pointerEvents="none">
          <path d={d} fill="none" stroke="#FFF6D6" strokeWidth={92} strokeLinecap="round" strokeLinejoin="round" opacity={0.09} />
          <path d={d} fill="none" stroke="#FFF6D6" strokeWidth={44} strokeLinecap="round" strokeLinejoin="round" opacity={0.13} />
        </g>
        <path d={d} fill="none" stroke="#17325C" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" />
        {bulbs.map(({ b, c, cx, cy, deg }) => (
          <g key={b.i} transform={`rotate(${deg} ${cx} ${cy})`}>
            <rect x={cx - 4.5} y={cy - 12} width={9} height={7} rx={2} fill="#2C4A70" />
            <ellipse cx={cx} cy={cy + 3} rx={8} ry={10} fill={c} />
            <ellipse cx={cx - 0.5} cy={cy + 2} rx={6.2} ry={7.8} fill={`url(#lw${uid})`} />
          </g>
        ))}
      </>
    );
  }
  return { vw, vh, body, on, groups, frame, haloKey, drawGroup, delay, pad: 50 };
}

export function LightsView({ item, twinkle = true, lite = false }: { item: LightsItem; twinkle?: boolean; lite?: boolean }) {
  const uid = useId().replace(/:/g, '');
  const p = lightsParts(item, twinkle, lite, uid);
  return (
    <div className="stage-lights">
      {Array.from({ length: p.groups }, (_, g) => (
        <Sprite
          key={g}
          frame={p.frame}
          res={lite ? SPRITE_RES_LITE : SPRITE_RES}
          drawKey={`${p.haloKey}|${g}/${p.groups}`}
          draw={p.drawGroup(g)}
          className={p.on ? 'stage-halo' : undefined}
          style={p.on ? { animationDelay: `${p.delay(g).toFixed(2)}s` } : undefined}
        />
      ))}
      <DrawnSvg box={item.data.box} w={item.w} h={item.h}>
        {p.body}
      </DrawnSvg>
    </div>
  );
}

/** Sketch parts: the strokes as one path in the viewBox 0 0 vw vh, and the label's font size (item px). */
export function sketchParts(item: SketchItem) {
  const { points, strokes, box } = item.data;
  const bw = box?.[0] || item.w;
  const bh = box?.[1] || item.h;
  const fs = Math.max(14, Math.min(26, Math.min(item.w, item.h) * 0.048));
  const d = (strokes?.length ? strokes : [points]).map((st) => smoothPath(stretched(st, [bw, bh], item.w, item.h))).join('');
  const { vw, vh } = drawnFrame([bw, bh], item.w, item.h);
  return { d, fs, vw, vh, bw, bh };
}

export const SKETCH_LABEL = 'Ask your AI to make it nice';

export function SketchView({ item }: { item: SketchItem }) {
  const { d, fs, bw, bh } = sketchParts(item);
  return (
    <div className="stage-sketch">
      <div className="stage-sketch-box" />
      <DrawnSvg box={[bw, bh]} w={item.w} h={item.h}>
        <path d={d} fill="none" stroke="#17325C" strokeWidth={SKETCH_STROKE} strokeLinecap="round" strokeLinejoin="round" opacity={0.85} />
      </DrawnSvg>
      <div className="stage-sketch-label" style={{ fontSize: fs }}>
        <span>{SKETCH_LABEL}</span>
      </div>
    </div>
  );
}
