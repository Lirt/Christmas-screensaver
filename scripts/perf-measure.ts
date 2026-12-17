// Performance measurements with system Chrome (Playwright + CDP). Needs a running server with heavy scenes:
//   BASE_URL=http://localhost:3201 SCENES_FILE=/tmp/perf-scenes.json npx tsx scripts/perf-seed.ts   (OUT=... writes it)
//   BASE_URL=http://localhost:3201 SCENES_FILE=... npx tsx scripts/perf-measure.ts [phone-editor] [phone-landscape] [phone-picker] [wall] [wall-tour]
// No argument = all scenarios. Env: CPU (phone throttle, default 6), WALL_CPU (default 2), SECONDS (default 10),
// QUERY (appended to the page URL, e.g. '?renderer=gl&quality=low'), TRACE=1 (also record a CDP trace per scenario and print the top events per thread class), HEADED=1.
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Browser, type BrowserContext, type CDPSession, type ConsoleMessage, type Page } from 'playwright-core';

const BASE = process.env.BASE_URL ?? 'http://localhost:3201';
const SCENES_FILE = process.env.SCENES_FILE ?? process.env.OUT ?? join(tmpdir(), 'perf-scenes.json');
const PHONE_CPU = Number(process.env.CPU ?? 6);
const WALL_CPU = Number(process.env.WALL_CPU ?? 2);
const SECONDS = Number(process.env.SECONDS ?? 10);
const TRACE = !!process.env.TRACE;
/** Appended to every page URL, e.g. QUERY='?renderer=gl&quality=low'. */
const Q = process.env.QUERY ?? '';

const ANDROID_UA =
  'Mozilla/5.0 (Linux; Android 13; Pixel 6a) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';

interface SceneRef { nickname: string; sceneId: string; key: string; baseId: string }
const scenes: SceneRef[] = JSON.parse(readFileSync(SCENES_FILE, 'utf8'));

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------- page instrumentation ----------
const INIT = `
  window.__frames = [];
  window.__longtasks = [];
  (function loop(t) { window.__frames.push(t); requestAnimationFrame(loop); })(performance.now());
  try {
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__longtasks.push(e.duration); })
      .observe({ type: 'longtask', buffered: true });
  } catch (e) {}
`;

interface Metrics { [k: string]: number }
async function getMetrics(cdp: CDPSession): Promise<Metrics> {
  const { metrics } = (await cdp.send('Performance.getMetrics')) as { metrics: { name: string; value: number }[] };
  return Object.fromEntries(metrics.map((m) => [m.name, m.value]));
}

const pct = (a: number[], p: number) => {
  if (!a.length) return 0;
  const s = [...a].sort((x: number, y: number) => x - y);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]!;
};

interface Result {
  fps: number; p95: number; slowPct: number; frames: number;
  longTasks: number; longTaskMs: number;
  task: number; script: number; layout: number; style: number;
  heapMB: number; workers: number; nodes: number;
}

async function measure(page: Page, cdp: CDPSession, seconds: number): Promise<Result> {
  await page.evaluate(() => { (window as any).__frames.length = 0; (window as any).__longtasks.length = 0; });
  const m0 = await getMetrics(cdp);
  const t0 = Date.now();
  await sleep(seconds * 1000);
  const wall = (Date.now() - t0) / 1000;
  const m1 = await getMetrics(cdp);
  const { frames, lts } = await page.evaluate(() => ({ frames: (window as any).__frames.slice() as number[], lts: (window as any).__longtasks.slice() as number[] }));
  const ivs = frames.slice(1).map((t: number, i: number) => t - frames[i]!);
  const d = (k: string) => ((m1[k]! - m0[k]!) / wall) * 100; // % of wall time
  return {
    fps: frames.length / wall,
    p95: pct(ivs, 95),
    slowPct: ivs.length ? (ivs.filter((x: number) => x > 33).length / ivs.length) * 100 : 0,
    frames: frames.length,
    longTasks: lts.length,
    longTaskMs: lts.reduce((a: number, b: number) => a + b, 0),
    task: d('TaskDuration'), script: d('ScriptDuration'), layout: d('LayoutDuration'), style: d('RecalcStyleDuration'),
    heapMB: m1['JSHeapUsedSize']! / 1048576,
    workers: page.workers().length,
    nodes: m1['Nodes'] ?? 0,
  };
}

// ---------- tracing ----------
interface TraceEv { ph: string; name: string; pid: number; tid: number; ts: number; dur?: number; args?: any }
async function traceWhile(browser: Browser, fn: () => Promise<void>) {
  const bc = await browser.newBrowserCDPSession();
  const events: TraceEv[] = [];
  bc.on('Tracing.dataCollected', (p: any) => { for (const e of p.value) events.push(e); });
  const done = new Promise<void>((res) => bc.on('Tracing.tracingComplete', () => res()));
  await bc.send('Tracing.start', {
    categories: 'devtools.timeline,disabled-by-default-devtools.timeline,disabled-by-default-devtools.timeline.frame,cc,viz',
    transferMode: 'ReportEvents',
  } as any);
  await fn();
  await bc.send('Tracing.end');
  await Promise.race([done, sleep(60000)]);
  await bc.detach().catch(() => {});
  return events;
}

function printTrace(events: TraceEv[], seconds: number) {
  const names = new Map<string, string>(); // pid:tid -> thread name
  const procs = new Map<number, string>();
  for (const e of events) {
    if (e.ph === 'M' && e.name === 'thread_name') names.set(`${e.pid}:${e.tid}`, e.args?.name ?? '');
    if (e.ph === 'M' && e.name === 'process_name') procs.set(e.pid, e.args?.name ?? '');
  }
  // self time per thread via a nesting stack over complete (X) events
  const byThread = new Map<string, TraceEv[]>();
  for (const e of events) {
    if (e.ph !== 'X' || !e.dur) continue;
    const k = `${e.pid}:${e.tid}`;
    (byThread.get(k) ?? byThread.set(k, []).get(k)!).push(e);
  }
  const mainSelf = new Map<string, number>();
  const otherSelf = new Map<string, number>();
  const threadBusy = new Map<string, number>();
  for (const [k, evs] of byThread) {
    const tname = names.get(k) || 'thread';
    const proc = procs.get(Number(k.split(':')[0])) ?? '';
    if (/Browser|GPU Process/.test(proc) && !/Renderer/.test(proc)) {
      // keep GPU process as "other", ignore browser process noise
      if (!/GPU/.test(proc)) continue;
    }
    evs.sort((a, b) => a.ts - b.ts || (b.dur ?? 0) - (a.dur ?? 0));
    const stack: { end: number; ev: TraceEv; child: number }[] = [];
    const flush = (s: { ev: TraceEv; child: number }) => {
      const self = Math.max(0, (s.ev.dur ?? 0) - s.child);
      const isMain = tname === 'CrRendererMain';
      const label = isMain ? s.ev.name : `${/GPU/.test(proc) ? 'gpu/' : ''}${tname} :: ${s.ev.name}`;
      const map = isMain ? mainSelf : otherSelf;
      map.set(label, (map.get(label) ?? 0) + self);
      threadBusy.set(`${proc}/${tname}`, (threadBusy.get(`${proc}/${tname}`) ?? 0) + self);
    };
    for (const e of evs) {
      while (stack.length && stack[stack.length - 1]!.end <= e.ts) flush(stack.pop()!);
      if (stack.length) stack[stack.length - 1]!.child += e.dur!;
      stack.push({ end: e.ts + e.dur!, ev: e, child: 0 });
    }
    while (stack.length) flush(stack.pop()!);
  }
  const top = (m: Map<string, number>) =>
    [...m].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([n, us]) => `| ${n} | ${(us / 1000).toFixed(0)} | ${((us / 1e6 / seconds) * 100).toFixed(1)}% |`);
  console.log(`\nTrace: renderer main thread, top 15 self time (ms over ${seconds}s, % of one core-second):\n| event | ms | % |\n|---|---|---|\n${top(mainSelf).join('\n')}`);
  console.log(`\nTrace: other threads (raster / compositor / workers / gpu), top 15:\n| thread :: event | ms | % |\n|---|---|---|\n${top(otherSelf).join('\n')}`);
  const busy = [...threadBusy].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([n, us]) => `${n}: ${(us / 1000).toFixed(0)} ms`);
  console.log(`\nBusiest threads (traced self ms): ${busy.join('; ')}`);
}

// ---------- scenarios ----------
type Setup = (ctx: BrowserContext, page: Page, cdp: CDPSession) => Promise<void>;
interface Scenario {
  name: string;
  ctx: Parameters<Browser['newContext']>[0];
  cpu: number;
  setup: Setup;
}

const phone = (w: number, h: number) => ({
  viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: ANDROID_UA,
});

async function sessionScript(s: { nickname: string; sceneId: string; key: string; baseId: string | null }) {
  return `localStorage.setItem('xmas.session', ${JSON.stringify(JSON.stringify({ ...s, tipsSeen: true }))});`;
}

async function pickerScene(): Promise<SceneRef> {
  // A scene with no base: the phone shows the base picker (join flow step 2).
  const res = await fetch(BASE + '/api/join', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nickname: 'perf-picker', pin: process.env.USER_PIN }) });
  const j = (await res.json()) as { scene: { id: string }; key: string };
  return { nickname: 'perf-picker', sceneId: j.scene.id, key: j.key, baseId: '' };
}

const editorSetup = (path = '/'): Setup => async (ctx, page) => {
  const first = scenes[0]!;
  await ctx.addInitScript(await sessionScript(first));
  await page.goto(BASE + path + Q, { waitUntil: 'load' });
  await page.waitForSelector('.stage, [class*=stage]', { timeout: 20000 }).catch(() => {});
  await sleep(6000); // let sticker images, svgs and workers settle
};

const SCENARIOS: Scenario[] = [
  { name: 'phone-editor', ctx: phone(393, 851), cpu: PHONE_CPU, setup: editorSetup() },
  { name: 'phone-landscape', ctx: phone(851, 393), cpu: PHONE_CPU, setup: editorSetup() },
  {
    name: 'phone-picker', ctx: phone(393, 851), cpu: PHONE_CPU,
    setup: async (ctx, page) => {
      const p = await pickerScene();
      await ctx.addInitScript(await sessionScript({ ...p, baseId: null }));
      await page.goto(BASE + '/' + Q, { waitUntil: 'load' });
      await page.waitForSelector('.join-screen--base', { timeout: 20000 }).catch(() => console.log('  (picker screen not found)'));
      await sleep(4000);
    },
  },
  {
    name: 'wall', ctx: { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 }, cpu: WALL_CPU,
    setup: async (_ctx, page) => {
      await page.goto(BASE + '/wall' + Q, { waitUntil: 'load' });
      await page.waitForFunction((n: number) => document.querySelectorAll('[data-wall-tile]').length >= n, Math.min(15, scenes.length), { timeout: 30000 }).catch(() => console.log('  (not all tiles found)'));
      await sleep(8000);
    },
  },
  {
    name: 'wall-tour', ctx: { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 }, cpu: WALL_CPU,
    setup: async (_ctx, page) => {
      await page.goto(BASE + '/wall' + Q, { waitUntil: 'load' });
      await page.waitForFunction((n: number) => document.querySelectorAll('[data-wall-tile]').length >= n, Math.min(15, scenes.length), { timeout: 30000 }).catch(() => {});
      await sleep(4000);
      await page.getByRole('button', { name: /Auto-tour/ }).click();
      await sleep(4000);
    },
  },
];

async function runScenario(browser: Browser, sc: Scenario): Promise<{ r: Result; events?: TraceEv[] } | null> {
  const ctx = await browser.newContext({ ...(sc.ctx ?? {}), ignoreHTTPSErrors: true });
  try {
    const page = await ctx.newPage();
    page.setDefaultTimeout(30000);
    await page.addInitScript(INIT);
    page.on('console', (m: ConsoleMessage) => { if (/\[renderer\]/.test(m.text())) console.log('  ' + m.text()); });
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Performance.enable');
    await sc.setup(ctx, page, cdp);
    // throttle after loading, so the page is loaded in reasonable time; the measured window is throttled
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: sc.cpu });
    await sleep(1500);
    if (process.env.SHOT) await page.screenshot({ path: join(process.env.SHOT, `${sc.name}.png`) }).catch(() => {});
    let r!: Result;
    let events: TraceEv[] | undefined;
    if (TRACE) events = await traceWhile(browser, async () => { r = await measure(page, cdp, SECONDS); });
    else r = await measure(page, cdp, SECONDS);
    return { r, events };
  } catch (e) {
    console.log(`  ${sc.name} FAILED: ${(e as Error).message}`);
    return null;
  } finally {
    await ctx.close().catch(() => {});
  }
}

const want = process.argv.slice(2);
const todo = SCENARIOS.filter((s) => !want.length || want.includes(s.name));
if (!todo.length) { console.log('unknown scenario; choose from: ' + SCENARIOS.map((s) => s.name).join(', ')); process.exit(1); }

const browser = await chromium.launch({
  channel: 'chrome',
  headless: !process.env.HEADED,
  args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
});
const rows: string[] = [];
try {
  for (const sc of todo) {
    console.log(`Running ${sc.name} (CPU x${sc.cpu}, ${SECONDS}s${TRACE ? ', trace' : ''}) ...`);
    const out = await runScenario(browser, sc);
    if (!out) continue;
    const r = out.r;
    rows.push(`| ${sc.name} | ${sc.cpu}x | ${r.fps.toFixed(1)} | ${r.p95.toFixed(0)} | ${r.slowPct.toFixed(0)}% | ${r.longTasks} / ${r.longTaskMs.toFixed(0)} | ${r.task.toFixed(0)}% | ${r.script.toFixed(0)}% | ${r.layout.toFixed(1)}% | ${r.style.toFixed(1)}% | ${r.heapMB.toFixed(0)} | ${r.workers} | ${r.nodes} |`);
    if (out.events) { printTrace(out.events, SECONDS); console.log(''); }
  }
} finally {
  await browser.close().catch(() => {});
}
console.log(`\n| scenario | cpu | fps | p95 frame ms | frames >33ms | longtasks n / ms | Task | Script | Layout | Style | heap MB | workers | DOM nodes |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|\n${rows.join('\n')}`);
console.log('(Task/Script/Layout/Style are % of wall time on the main thread, from CDP Performance.getMetrics)');
