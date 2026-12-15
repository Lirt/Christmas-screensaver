// Starter code and tixy examples for the Gizmos tab.
import type { TixyShape } from '@shared';

export const CODE_STARTER = `// A bouncing bauble. Edit it and watch the preview.
// Helpers: lerp, ease, spring, loop, noise, rand, TAU, PALETTE
function draw(ctx, t, w, h) {
  const k = ease(Math.abs(loop(t, 2) * 2 - 1));
  const r = h * 0.2;
  const y = lerp(h * 0.3, h * 0.7, k);
  ctx.fillStyle = PALETTE.gold;
  ctx.fillRect(w / 2 - 6, y - r - 12, 12, 14);
  ctx.fillStyle = PALETTE.bulbRed;
  ctx.beginPath();
  ctx.arc(w / 2, y, r, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.7)';
  ctx.beginPath();
  ctx.arc(w / 2 - r * 0.35, y - r * 0.35, r * 0.2, 0, TAU);
  ctx.fill();
}
`;

export const CODE_DEFAULT_SIZE = { w: 480, h: 270 };

export interface TixyExample {
  id: string;
  name: string;
  expr: string;
  cols: number;
  rows: number;
  shape: TixyShape;
  colors: [string, string];
}

export const TIXY_EXAMPLES: TixyExample[] = [
  {
    id: 'snow',
    name: 'Falling snow',
    expr: '(t*(2+x%3) - y + 16 + x*x*7) % 16 < 1 ? .7 : 0',
    cols: 16,
    rows: 16,
    shape: 'flake',
    colors: ['#FFFFFF', '#FF5A5A'],
  },
  {
    id: 'tree',
    name: 'Blinking tree',
    expr: 'y<2 ? (abs(x-7.5)<1 ? sin(t*5) : 0) : y<13 ? (abs(x-7.5) < y/2 ? (sin(i*7+t*3)>.8 ? -1 : .5) : 0) : abs(x-7.5)<1 ? .5 : 0',
    cols: 16,
    rows: 16,
    shape: 'bulb',
    colors: ['#5AE08F', '#FF5A5A'],
  },
  {
    id: 'lights',
    name: 'Chasing lights',
    expr: 'abs(y - 5 - 2*sin(x/2.5)) < .6 ? ((x + floor(t*4)) % 3 ? .4 : -1) : 0',
    cols: 16,
    rows: 16,
    shape: 'dot',
    colors: ['#FFE27A', '#FF5A5A'],
  },
  {
    id: 'stars',
    name: 'Twinkling stars',
    expr: 'pow(abs(sin(i*i*.7 + t*2)), 40)',
    cols: 16,
    rows: 16,
    shape: 'star',
    colors: ['#FFE27A', '#FFFFFF'],
  },
  {
    id: 'candy',
    name: 'Candy stripes',
    expr: '(x + y + floor(t*3)) % 4 < 2 ? .95 : -.95',
    cols: 16,
    rows: 16,
    shape: 'square',
    colors: ['#FFFFFF', '#D7322A'],
  },
  {
    id: 'heart',
    name: 'Pulsing heart',
    expr: 'pow(pow((x-7.5)/6,2) + pow((8-y)/6,2) - 1, 3) - pow((x-7.5)/6,2) * pow((8-y)/6,3) < 0 ? .55 + .45*sin(t*5) : 0',
    cols: 16,
    rows: 16,
    shape: 'dot',
    colors: ['#FF5A5A', '#FFFFFF'],
  },
  {
    id: 'ring',
    name: 'Snowflake ring',
    expr: 'abs(hypot(x-7.5, y-7.5) - 5.5) < .8 ? (sin(t*3 - atan2(y-7.5, x-7.5)*3) > 0 ? 1 : .35) : 0',
    cols: 16,
    rows: 16,
    shape: 'flake',
    colors: ['#FFFFFF', '#6CB8F5'],
  },
  {
    id: 'bulbs',
    name: 'Colour bulbs',
    expr: "{size: .6 + .4*sin(t*3 + x + y), color: ['#FF5A5A','#FFE27A','#5AE08F'][(x + y) % 3], shape: 'bulb'}",
    cols: 12,
    rows: 8,
    shape: 'bulb',
    colors: ['#FFFFFF', '#FF5A5A'],
  },
];

/** Swatches for the two tixy colours (style A palette). */
export const SWATCHES = [
  '#FFFFFF',
  '#FFE27A',
  '#FF5A5A',
  '#D7322A',
  '#5AE08F',
  '#22A45D',
  '#6CB8F5',
  '#3A86E8',
  '#17325C',
] as const;

/** Item box (stage px) for a tixy grid: square cells, long side 240..400 (16 x 16 gives 320 x 320). */
export function tixyBox(cols: number, rows: number): { w: number; h: number } {
  const long = Math.max(cols, rows);
  const side = Math.min(400, Math.max(240, long * 20));
  const cell = side / long;
  return { w: Math.round(cols * cell), h: Math.round(rows * cell) };
}

/** Item box for a pasted svg of aspect w:h: 360 wide, at most 600 tall. */
export function svgBox(w: number, h: number): { w: number; h: number } {
  const ratio = h / w;
  let bw = 360;
  let bh = bw * ratio;
  if (bh > 600) {
    bh = 600;
    bw = bh / ratio;
  }
  if (bw < 40) bw = 40;
  if (bh < 40) bh = 40;
  return { w: Math.round(bw), h: Math.round(bh) };
}
