// Inline SVG for the drawn kinds (brush, lights, sketch). Generated only from numbers: no user markup.
import { useId, type ReactNode } from 'react';
import type { BrushItem, LightsItem, Point, SketchItem } from '@shared';
import { hash01, samplePolyline, smoothPath } from './geometry';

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

export function BrushView({ item }: { item: BrushItem }) {
  const { brush, color, size, box } = item.data;
  const points = stretched(item.data.points, box, item.w, item.h);
  const uid = useId().replace(/:/g, '');
  const d = smoothPath(points);
  const sz = Math.max(2, size || 20);
  let body: ReactNode;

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
      const c = color || '#FF5AC8';
      body = (
        <>
          <defs>
            <filter id={`neon${uid}`} x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation={sz * 0.6} />
            </filter>
          </defs>
          <path d={d} fill="none" stroke={c} strokeWidth={sz * 1.6} strokeLinecap="round" strokeLinejoin="round" filter={`url(#neon${uid})`} opacity={0.9} />
          <path d={d} fill="none" stroke={c} strokeWidth={sz} strokeLinecap="round" strokeLinejoin="round" />
          <path d={d} fill="none" stroke="#FFFFFF" strokeWidth={sz * 0.35} strokeLinecap="round" strokeLinejoin="round" opacity={0.85} />
        </>
      );
      break;
    }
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
  return (
    <DrawnSvg box={box} w={item.w} h={item.h}>
      {body}
    </DrawnSvg>
  );
}

export function LightsView({ item, twinkle = true }: { item: LightsItem; twinkle?: boolean }) {
  const { colors, box } = item.data;
  const points = stretched(item.data.points, box, item.w, item.h);
  const cs = colors && colors.length ? colors : BULB_COLORS;
  const d = smoothPath(points);
  const bulbs = samplePolyline(points, 40, 20);
  const on = twinkle && item.data.twinkle;
  return (
    <DrawnSvg box={box} w={item.w} h={item.h}>
      <path d={d} fill="none" stroke="#17325C" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" />
      {bulbs.map((b) => {
        const c = cs[b.i % cs.length];
        // Bulbs hang below the wire, perpendicular to it (always on the lower side).
        let nx = -Math.sin(b.angle);
        let ny = Math.cos(b.angle);
        if (ny < 0) {
          nx = -nx;
          ny = -ny;
        }
        const cx = b.x + nx * 11;
        const cy = b.y + ny * 11;
        const deg = (Math.atan2(ny, nx) * 180) / Math.PI - 90;
        return (
          <g key={b.i} transform={`rotate(${deg} ${cx} ${cy})`}>
            <rect x={cx - 4.5} y={cy - 12} width={9} height={7} rx={2} fill="#2C4A70" />
            <ellipse
              className={on ? 'stage-bulb' : undefined}
              style={on ? { animationDelay: `${-((b.i * 0.37) % 1.6).toFixed(2)}s`, color: c } : undefined}
              cx={cx}
              cy={cy + 3}
              rx={8}
              ry={10}
              fill={c}
            />
            <ellipse cx={cx - 2.5} cy={cy} rx={2.2} ry={3.2} fill="#FFFFFF" opacity={0.65} />
          </g>
        );
      })}
    </DrawnSvg>
  );
}

export function SketchView({ item }: { item: SketchItem }) {
  const { points, strokes, box, hint } = item.data;
  const bw = box?.[0] || item.w;
  const bh = box?.[1] || item.h;
  const fs = Math.max(22, Math.min(40, Math.min(item.w, item.h) * 0.075));
  return (
    <div className="stage-sketch">
      <div className="stage-sketch-box" />
      <DrawnSvg box={[bw, bh]} w={item.w} h={item.h}>
        <path d={(strokes?.length ? strokes : [points]).map((st) => smoothPath(stretched(st, [bw, bh], item.w, item.h))).join('')} fill="none" stroke="#17325C" strokeWidth={SKETCH_STROKE} strokeLinecap="round" strokeLinejoin="round" opacity={0.85} />
      </DrawnSvg>
      <div className="stage-sketch-label" style={{ fontSize: fs }}>
        <span>Ask your AI to make it nice</span>
        {hint ? <span className="stage-sketch-hint">“{hint}”</span> : null}
      </div>
    </div>
  );
}
