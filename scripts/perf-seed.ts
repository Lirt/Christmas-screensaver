// Seed N HEAVY scenes (stickers with effects, animated stickers, lights, brushes, tixy, code, animated svg) through the
// public HTTP API, for performance measuring (scripts/perf-measure.ts). Idempotent: same nicknames, item ids and op ids.
//   BASE_URL=http://localhost:3201 SCENES=15 OUT=/tmp/perf-scenes.json npx tsx scripts/perf-seed.ts
// OUT is a JSON array of { nickname, sceneId, key, baseId }.
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export {};
const BASE = process.env.BASE_URL ?? 'http://localhost:3201';
const N = Number(process.env.SCENES ?? 15);
const OUT = process.env.OUT ?? join(tmpdir(), 'perf-scenes.json');

async function call<T>(method: string, path: string, body?: unknown, key?: string): Promise<T> {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(key ? { 'X-Scene-Key': key } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = (await res.json().catch(() => null)) as T;
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${JSON.stringify(json)}`);
  return json;
}

// Small deterministic PRNG so a scene is the same every run.
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const LAYERS = ['sky', 'back', 'middle', 'front'] as const;
const EFFECT_SETS: string[][] = [
  ['sway'], ['bob'], ['spin'], ['blink'], ['glow'], ['pulse'], ['glow', 'pulse'], ['sway', 'glow'], ['bob', 'glow'], ['blink', 'glow'], [], [],
];
const TIXY: { name: string; expr: string; shape: string; colors: [string, string]; cols: number; rows: number }[] = [
  { name: 'ripple', expr: 'sin(t-sqrt((x-7.5)**2+(y-6)**2))', shape: 'dot', colors: ['#ffffff', '#ff4d4d'], cols: 16, rows: 16 },
  { name: 'noise', expr: 'random()-.5', shape: 'star', colors: ['#ffd23f', '#3fa9ff'], cols: 16, rows: 16 },
  { name: 'rainbow', expr: "'hsl('+floor((x+y)*12+t*60)%360+',90%,60%)'", shape: 'bulb', colors: ['#ffffff', '#ffffff'], cols: 16, rows: 16 },
  { name: 'emoji', expr: "(x+y+floor(t*3))%5==0 ? '🎄' : (x*y)%7==1 ? '⭐' : 0", shape: 'dot', colors: ['#ffffff', '#ffffff'], cols: 12, rows: 12 },
  { name: 'flakes', expr: 'sin(y/8+t)*cos(x/3-t)', shape: 'flake', colors: ['#e8f6ff', '#9ad0ff'], cols: 24, rows: 12 },
];

const SNOW_CODE = `const flakes = [];
for (let i = 0; i < 200; i++) flakes.push({ x: Math.random(), y: Math.random(), r: 1 + Math.random() * 3, v: 0.05 + Math.random() * 0.12, ph: Math.random() * 6.28 });
function draw(ctx, t, w, h) {
  ctx.fillStyle = '#ffffff';
  for (const f of flakes) {
    const y = (f.y + t * f.v) % 1;
    const x = f.x + Math.sin(t * 0.8 + f.ph) * 0.02;
    ctx.beginPath();
    ctx.arc(x * w, y * h, f.r, 0, TAU);
    ctx.fill();
  }
}`;
const STAR_CODE = `function draw(ctx, t, w, h) {
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate(t * 1.2);
  const R = Math.min(w, h) * 0.45;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? R * 0.45 : R;
    const a = (i / 10) * TAU - Math.PI / 2;
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fillStyle = '#ffd23f';
  ctx.shadowColor = '#ffb300';
  ctx.shadowBlur = 20;
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#d98200';
  ctx.stroke();
  ctx.restore();
}`;

const SVG_SMIL = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">
  <g transform="translate(100 100)">
    <g>
      <animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="6s" repeatCount="indefinite"/>
      <polygon points="0,-80 20,-25 78,-25 31,10 49,66 0,32 -49,66 -31,10 -78,-25 -20,-25" fill="#ffd23f" stroke="#d98200" stroke-width="6" stroke-linejoin="round">
        <animate attributeName="fill" values="#ffd23f;#ff6b6b;#6bd3ff;#ffd23f" dur="3s" repeatCount="indefinite"/>
      </polygon>
    </g>
    <circle r="14" fill="#fff"><animate attributeName="r" values="10;22;10" dur="1.4s" repeatCount="indefinite"/></circle>
  </g>
</svg>`;
const SVG_CSS = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 160">
  <style>
    @keyframes hop { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-40px) } }
    @keyframes tint { 0% { fill: #e53935 } 50% { fill: #43a047 } 100% { fill: #e53935 } }
    .b { animation: hop 1.2s ease-in-out infinite, tint 3s linear infinite; transform-box: fill-box; transform-origin: center; }
    .b2 { animation-delay: .2s; } .b3 { animation-delay: .4s; } .b4 { animation-delay: .6s; }
  </style>
  <rect x="0" y="120" width="240" height="14" rx="7" fill="#7b4a2b"/>
  <circle class="b" cx="40" cy="100" r="18" stroke="#fff" stroke-width="5"/>
  <circle class="b b2" cx="90" cy="100" r="18" stroke="#fff" stroke-width="5"/>
  <circle class="b b3" cx="140" cy="100" r="18" stroke="#fff" stroke-width="5"/>
  <circle class="b b4" cx="190" cy="100" r="18" stroke="#fff" stroke-width="5"/>
</svg>`;

function wave(r: () => number, n: number, w: number, h: number): [number, number][] {
  const amp = h * (0.2 + r() * 0.25);
  const fr = 1 + r() * 3;
  const ph = r() * 6.28;
  return Array.from({ length: n }, (_, i) => {
    const u = i / (n - 1);
    return [Math.round(u * w * 10) / 10, Math.round((h / 2 + Math.sin(u * fr * 6.28 + ph) * amp) * 10) / 10] as [number, number];
  });
}

const bases = (await (await fetch(BASE + '/content/bases/index.json')).json()) as { id: string }[];
const stickers = (await (await fetch(BASE + '/content/stickers/stickers.json')).json()) as { id: string }[];
const stickerIds = stickers.map((s) => s.id).filter((s) => s !== 'candle' && s !== 'lamp-post');
const LIGHT_COLORS = ['#ff4d4d', '#ffd23f', '#3fd16f', '#3fa9ff', '#ff7bd5'];
const NEON = ['#ff3df2', '#3dfcff', '#8aff3d', '#ffe53d'];

const out: { nickname: string; sceneId: string; key: string; baseId: string }[] = [];

for (let si = 0; si < N; si++) {
  const r = rng(1000 + si * 7919);
  const nickname = `perf-${String(si + 1).padStart(2, '0')}`;
  const baseId = bases[si % bases.length]!.id;
  const join = await call<{ scene: { id: string }; key: string }>('POST', '/api/join', { nickname, pin: process.env.USER_PIN });
  const sceneId = join.scene.id;
  await call('POST', `/api/scenes/${sceneId}/base`, { baseId }, join.key);

  const ops: unknown[] = [];
  let n = 0;
  const zByLayer: Record<string, number> = {};
  const put = (kind: string, data: unknown, o: { layer?: string; x: number; y: number; w: number; h: number; rot?: number; flip?: boolean; effects?: string[] }) => {
    const layer = o.layer ?? LAYERS[Math.floor(r() * 4)]!;
    zByLayer[layer] = (zByLayer[layer] ?? 0) + 1;
    const id = `perf${si}-${n}`;
    ops.push({
      opId: id,
      type: 'put',
      item: { id, kind, layer, z: zByLayer[layer], x: Math.round(o.x), y: Math.round(o.y), w: Math.round(o.w), h: Math.round(o.h), rot: o.rot ?? 0, flip: o.flip ?? false, effects: o.effects ?? [], data },
    });
    n++;
  };
  const pos = (pad = 150) => ({ x: pad + r() * (1920 - 2 * pad), y: 200 + r() * 700 });

  // 20 stickers over all layers, most with effects, several with glow.
  for (let i = 0; i < 20; i++) {
    const s = stickerIds[Math.floor(r() * stickerIds.length)]!;
    const size = 140 + r() * 140;
    const fx = i < 8 ? EFFECT_SETS[(i + si) % 10]! : EFFECT_SETS[Math.floor(r() * EFFECT_SETS.length)]!;
    put('sticker', { sticker: s }, { ...pos(), w: size, h: size, rot: Math.round(r() * 40 - 20), flip: r() < 0.5, effects: fx, layer: LAYERS[i % 4] });
  }
  // animated stickers
  put('sticker', { sticker: 'candle' }, { ...pos(), w: 150, h: 190, layer: 'middle', effects: ['glow'] });
  put('sticker', { sticker: 'lamp-post' }, { ...pos(), w: 170, h: 360, layer: 'front', effects: ['glow'] });
  // lights strings
  for (let i = 0; i < 2 + (si % 2); i++) {
    const w = 700 + r() * 600, h = 160;
    const pts = wave(r, 60, w, h);
    put('lights', { points: pts, colors: LIGHT_COLORS.slice(0, 3 + (i % 3)), twinkle: true, box: [Math.round(w), h] }, { x: 300 + r() * 1300, y: 150 + r() * 600, w, h, layer: LAYERS[1 + (i % 3)] });
  }
  // brushes: neon always, plus snow / grass / garland rotating
  const brushes = ['neon', ['snow', 'grass', 'garland'][si % 3]!, ...(si % 2 ? ['neon'] : ['garland'])];
  for (const [i, b] of brushes.entries()) {
    const w = 500 + r() * 700, h = 220;
    put('brush', { brush: b, color: b === 'neon' ? NEON[(si + i) % NEON.length] : b === 'grass' ? '#3fa24a' : b === 'snow' ? '#ffffff' : '#2e8b57', size: 14 + r() * 14, points: wave(r, 120, w, h), box: [Math.round(w), h] }, { x: 250 + r() * 1400, y: 300 + r() * 500, w, h, layer: LAYERS[1 + ((i + si) % 3)] });
  }
  // 3 tixy
  for (let i = 0; i < 3; i++) {
    const t = TIXY[(si + i) % TIXY.length]!;
    const w = 300 + r() * 200;
    put('tixy', { name: t.name, expr: t.expr, cols: t.cols, rows: t.rows, shape: t.shape, colors: t.colors }, { ...pos(300), w, h: w * (t.rows / t.cols), layer: LAYERS[i + 1] });
  }
  // 2 code
  put('code', { name: 'snow', code: SNOW_CODE }, { x: 960, y: 540, w: 1920, h: 1080, layer: 'front' });
  put('code', { name: 'star', code: STAR_CODE }, { ...pos(300), w: 260, h: 260, layer: 'sky' });
  // 2 animated user svgs
  put('svg', { name: 'spinning star', svgRev: 0, svg: SVG_SMIL }, { ...pos(300), w: 240, h: 240, layer: 'back' });
  put('svg', { name: 'hopping baubles', svgRev: 0, svg: SVG_CSS }, { ...pos(300), w: 360, h: 240, layer: 'middle' });

  for (let i = 0; i < ops.length; i += 50) {
    const rs = await call<{ results: { ok: boolean; error?: string }[] }>('POST', `/api/scenes/${sceneId}/ops`, { ops: ops.slice(i, i + 50) }, join.key);
    const bad = rs.results.filter((x) => !x.ok);
    if (bad.length) throw new Error(`${nickname}: ${JSON.stringify(bad)}`);
  }
  out.push({ nickname, sceneId, key: join.key, baseId });
  console.log(`${nickname}  base=${baseId}  items=${ops.length}  id=${sceneId}  key=${join.key}`);
}

writeFileSync(OUT, JSON.stringify(out, null, 2));
console.log(`wrote ${OUT}`);
