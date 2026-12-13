import { useState } from 'react';
import type { CodeItem, TixyItem } from '@shared';
import { SandboxCanvas } from './SandboxCanvas';
import { useSandbox } from './useSandbox';
import type { SandboxItem } from './SandboxHost';

/** /dev/sandbox: the sandbox without the Stage. A scratch page for developers, not part of the product UI. */

const BASE = { layer: 'middle' as const, z: 0, x: 200, y: 200, w: 400, h: 400, rot: 0, flip: false, effects: [] as never[] };

function tixy(id: string, name: string, expr: string, extra: Partial<TixyItem['data']> = {}): TixyItem {
  return { ...BASE, id, kind: 'tixy', data: { name, expr, cols: 16, rows: 16, shape: 'dot', colors: ['#ffffff', '#ff5a5a'], ...extra } };
}
function code(id: string, name: string, src: string): CodeItem {
  return { ...BASE, id, kind: 'code', data: { name, code: src } };
}

const SNOWFALL_DRAW = `// snowfall with helpers
const flakes = [];
const r = rand(42);
for (let k = 0; k < 120; k++) flakes.push({ x: r() * 400, s: 1 + r() * 3, v: 20 + r() * 50, ph: r() * TAU });

function draw(ctx, t, w, h) {
  ctx.fillStyle = PALETTE.skyDark;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = PALETTE.moon;
  ctx.beginPath();
  ctx.arc(lerp(60, 340, ease(loop(t, 12))), 70 + 20 * Math.sin(t), 28, 0, TAU);
  ctx.fill();
  ctx.fillStyle = PALETTE.snow;
  for (const f of flakes) {
    const y = (f.v * t) % (h + 10) - 5;
    const x = f.x + 14 * Math.sin(t * 0.8 + f.ph) + 20 * (noise(f.x, t * 0.3) - 0.5);
    ctx.beginPath();
    ctx.arc(x, y, f.s, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = PALETTE.snowBlue;
  ctx.fillRect(0, h - 40, w, 40);
}`;

const SAMPLES: SandboxItem[] = [
  tixy('snowfall', 'Tixy snowfall', '(t*(2+x%3) - y + 16 + x*x*7) % 16 < 1 ? .7 : 0', { shape: 'flake', colors: ['#ffffff', '#ff5a5a'] }),
  tixy(
    'tree',
    'Tixy tree',
    'y<2 ? (abs(x-7.5)<1 ? sin(t*5) : 0) : y<13 ? (abs(x-7.5) < y/2 ? (sin(i*7+t*3)>.8 ? -1 : .5) : 0) : abs(x-7.5)<1 ? .5 : 0',
    { shape: 'bulb', colors: ['#5ae08f', '#ff5a5a'] },
  ),
  tixy('lights', 'Chasing lights', 'abs(y - 5 - 2*sin(x/2.5)) < .6 ? ((x + floor(t*4)) % 3 ? .4 : -1) : 0', {
    colors: ['#ffe27a', '#ff5a5a'],
  }),
  tixy('objects', 'Tixy objects and emoji', 'x==8 && y==8 ? "🎄" : (x+y)%5==0 ? {size: abs(sin(t+x)), color: "hotpink", shape: "star"} : (x*y)%7==0 ? "gold" : 0', {
    shape: 'square',
  }),
  code('draw', 'Code snowfall', SNOWFALL_DRAW),
  code('error', 'Runtime error', 'function draw(ctx, t, w, h) {\n  ctx.fillStyle = "red";\n  ctx.fillRect(0, 0, 10, 10);\n  foo.bar();\n}'),
  code('syntax', 'Syntax error', 'function draw(ctx, t) {\n  ctx.fillRect(0, 0, 10, 10;\n}'),
  code('net', 'No network', 'let msg = "?";\ntry { fetch("/api/health").then(() => (msg = "fetch works!")); } catch (e) { msg = "fetch: " + e.name; }\nfunction draw(ctx, t, w, h) { ctx.fillStyle = "#fff"; ctx.font = "28px sans-serif"; ctx.fillText(msg, 20, 60); }'),
  code('loop', 'Endless loop', 'while (true) {}\nfunction draw() {}'),
  code(
    'heavy',
    'Heavy (12 ms, throttles)',
    'let frames = 0;\nfunction draw(ctx, t, w, h) {\n  const s = performance.now();\n  while (performance.now() - s < 12) {}\n  frames++;\n  ctx.fillStyle = PALETTE.yellow;\n  ctx.fillRect(w/2 + Math.sin(t*3)*100 - 20, h/2 - 20, 40, 40);\n  ctx.fillStyle = "#fff";\n  ctx.font = "24px sans-serif";\n  ctx.fillText("frames " + frames + "  t " + t.toFixed(1), 20, 40);\n}',
  ),
  code(
    'slow',
    'Too slow (40 ms, pauses)',
    'function draw(ctx, t, w, h) {\n  const s = performance.now();\n  while (performance.now() - s < 40) {}\n  ctx.fillStyle = PALETTE.red;\n  ctx.fillRect(20, 20, 100, 100);\n}',
  ),
];

function sourceOf(item: SandboxItem): string {
  return item.kind === 'code' ? item.data.code : item.data.expr;
}
function withSource(item: SandboxItem, src: string): SandboxItem {
  return item.kind === 'code' ? { ...item, data: { ...item.data, code: src } } : { ...item, data: { ...item.data, expr: src } };
}

function statusColor(s: string): string {
  return s === 'ok' ? '#187A43' : s.startsWith('paused') ? '#C98F00' : '#C42B34';
}

function Demo({ initial, host, fps }: { initial: SandboxItem; host: ReturnType<typeof useSandbox>; fps: number }) {
  const [item, setItem] = useState(initial);
  const [draft, setDraft] = useState(sourceOf(initial));
  const [status, setStatus] = useState('...');
  return (
    <div style={{ width: 420, background: '#fff', borderRadius: 20, boxShadow: '0 5px 0 #8CC8EA', padding: 10, boxSizing: 'border-box' }}>
      <div style={{ fontWeight: 800, color: '#17325C', marginBottom: 6 }}>{item.data.name}</div>
      <div
        data-testid={`box-${item.id}`}
        style={{ position: 'relative', width: 400, height: 400, background: '#1F5FC4', borderRadius: 12, overflow: 'hidden' }}
      >
        <SandboxCanvas item={item} fps={fps} host={host} onStatus={setStatus} />
      </div>
      <div data-testid={`status-${item.id}`} style={{ marginTop: 6, fontWeight: 800, color: statusColor(status), minHeight: 22 }}>
        {status}
      </div>
      <textarea
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        spellCheck={false}
        style={{ width: '100%', height: 70, boxSizing: 'border-box', fontFamily: 'monospace', fontSize: 11 }}
      />
      <button data-testid={`apply-${item.id}`} onClick={() => setItem(withSource(item, draft))}>
        Apply
      </button>
    </div>
  );
}

export function DevSandbox() {
  const host = useSandbox();
  const [fps, setFps] = useState(60);
  return (
    <div className="bg-phone" style={{ minHeight: '100vh', padding: 16, boxSizing: 'border-box', fontFamily: 'Nunito, sans-serif' }}>
      <h1 style={{ margin: '0 0 8px', fontFamily: 'Lilita One, sans-serif', color: '#17325C' }}>Sandbox dev page</h1>
      <label style={{ color: '#17325C', fontWeight: 800 }}>
        fps cap:{' '}
        <select value={fps} onChange={(e) => setFps(Number(e.target.value))}>
          <option value={10}>10 (wall grid)</option>
          <option value={30}>30</option>
          <option value={60}>60 (focus)</option>
        </select>
      </label>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, marginTop: 12 }}>
        {SAMPLES.map((s) => (
          <Demo key={s.id} initial={s} host={host} fps={fps} />
        ))}
      </div>
    </div>
  );
}
