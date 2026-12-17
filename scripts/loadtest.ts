// Load test: N fake editors + one fake wall against a running server.
//   BASE_URL=http://localhost:3000 EDITORS=40 MINUTES=10 npx tsx scripts/loadtest.ts
// Each editor joins `loadtest-<n>`, picks a base, then polls every 2 s and sends a small op batch every ~5 s.
export {};
const BASE = process.env.BASE_URL ?? 'http://localhost:3000';
const EDITORS = Number(process.env.EDITORS ?? 40);
const MINUTES = Number(process.env.MINUTES ?? 10);
const BASES = ['village', 'forest', 'workshop', 'snowfield'];
const STICKERS = ['tree', 'star', 'gift', 'snowman', 'reindeer', 'bell', 'candle', 'owl', 'fox', 'moon'];

type Lat = number[];
const lat = new Map<string, Lat>();
const errs = new Map<string, number>(); // "endpoint status"
let reqs = 0;
let stop = false;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const jitter = (ms: number) => ms * (0.8 + Math.random() * 0.4);

async function call<T = any>(name: string, method: string, path: string, opts: { body?: unknown; key?: string; cid?: string } = {}): Promise<{ status: number; json: T | null }> {
  const t0 = performance.now();
  let status = 0;
  let json: T | null = null;
  try {
    const res = await fetch(BASE + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(opts.key ? { 'X-Scene-Key': opts.key } : {}),
        ...(opts.cid ? { 'X-Client-Id': opts.cid } : {}),
      },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    });
    status = res.status;
    json = (await res.json().catch(() => null)) as T | null;
  } catch {
    status = 0; // network error
  }
  const ms = performance.now() - t0;
  reqs++;
  (lat.get(name) ?? lat.set(name, []).get(name)!).push(ms);
  if (status < 200 || status >= 300) {
    const k = `${name} ${status || 'neterr'}`;
    errs.set(k, (errs.get(k) ?? 0) + 1);
  }
  return { status, json };
}

async function editor(n: number) {
  const nick = `loadtest-${n}`;
  const cid = `lt-client-${n}`;
  await sleep(Math.random() * 3000); // spread the start
  const j = await call('join', 'POST', '/api/join', { body: { nickname: nick, pin: process.env.USER_PIN }, cid });
  if (!j.json?.scene) return;
  const id: string = j.json.scene.id;
  const key: string = j.json.key;
  await call('base', 'POST', `/api/scenes/${id}/base`, { body: { baseId: BASES[n % BASES.length] }, key, cid });
  let rev = 0;
  const mine: string[] = [];
  let seqNo = 0;
  let nextOps = Date.now() + jitter(5000);
  while (!stop) {
    const p = await call('poll', 'GET', `/api/scenes/${id}?since=${rev}`, { key, cid });
    if (p.json?.rev != null) rev = p.json.rev;
    if (Date.now() >= nextOps) {
      nextOps = Date.now() + jitter(5000);
      const ops: unknown[] = [];
      const add = 1 + Math.floor(Math.random() * 2);
      for (let i = 0; i < add && mine.length < 100; i++) {
        const iid = `lt${n}-${seqNo++}`;
        mine.push(iid);
        ops.push({
          opId: `op-${iid}`,
          type: 'put',
          item: {
            id: iid, kind: 'sticker', layer: 'middle', z: seqNo, x: 200 + Math.random() * 1500, y: 500 + Math.random() * 400,
            w: 200, h: 200, rot: 0, flip: false, effects: [], data: { sticker: STICKERS[Math.floor(Math.random() * STICKERS.length)] },
          },
        });
      }
      if (mine.length) ops.push({ opId: `op-mv-${n}-${seqNo++}`, type: 'patch', id: mine[Math.floor(Math.random() * mine.length)], fields: { x: 200 + Math.random() * 1500, y: 500 + Math.random() * 400 } });
      if (mine.length > 3 && Math.random() < 0.15) {
        const idx = Math.floor(Math.random() * mine.length);
        ops.push({ opId: `op-del-${n}-${seqNo++}`, type: 'delete', id: mine[idx] });
        mine.splice(idx, 1);
      }
      const r = await call('ops', 'POST', `/api/scenes/${id}/ops`, { body: { ops }, key, cid });
      if (r.status === 429) await sleep(1000);
    }
    await sleep(jitter(2000));
  }
}

async function wall() {
  let seq = 0;
  while (!stop) {
    const r = await call('wall', 'GET', `/api/wall?since=${seq}`);
    if (r.json?.seq != null) seq = r.json.seq;
    await sleep(3000);
  }
}

const q = (a: number[], p: number) => (a.length ? a[Math.min(a.length - 1, Math.floor(a.length * p))] : 0);
function report(label: string, windowSec: number, reset: boolean, since: Map<string, number[]>) {
  const total = [...since.values()].reduce((s, a) => s + a.length, 0);
  console.log(`\n[${label}] ${(total / windowSec).toFixed(1)} req/s (${total} requests in ${windowSec.toFixed(0)}s)`);
  for (const [name, a] of [...since].sort()) {
    const s = [...a].sort((x, y) => x - y);
    console.log(`  ${name.padEnd(6)} n=${String(s.length).padStart(5)}  p50=${q(s, 0.5).toFixed(1)}ms  p95=${q(s, 0.95).toFixed(1)}ms  max=${(s[s.length - 1] ?? 0).toFixed(1)}ms`);
  }
  console.log(`  errors: ${errs.size ? [...errs].map(([k, v]) => `${k}=${v}`).join(', ') : 'none'}`);
  if (reset) for (const a of since.values()) a.length = 0;
}

console.log(`loadtest: ${EDITORS} editors + 1 wall against ${BASE} for ${MINUTES} min`);
const t0 = Date.now();
const tasks = [wall(), ...Array.from({ length: EDITORS }, (_, i) => editor(i + 1))];
let last = Date.now();
const all = new Map<string, number[]>();
const tick = setInterval(() => {
  const now = Date.now();
  const win = new Map<string, number[]>();
  for (const [k, a] of lat) {
    win.set(k, a.splice(0)); // drain this window
    all.set(k, [...(all.get(k) ?? []), ...win.get(k)!]);
  }
  report(`${Math.round((now - t0) / 1000)}s`, (now - last) / 1000, false, win);
  last = now;
}, 10_000);

await sleep(MINUTES * 60_000);
stop = true;
await Promise.race([Promise.allSettled(tasks), sleep(8000)]);
clearInterval(tick);
for (const [k, a] of lat) all.set(k, [...(all.get(k) ?? []), ...a]);
report('SUMMARY', (Date.now() - t0) / 1000, false, all);
process.exit(0);
