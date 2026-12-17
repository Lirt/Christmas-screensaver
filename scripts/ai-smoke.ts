// Smoke test for the built-in AI and the user PIN. Starts everything itself (a fake AI service on localhost and the
// server on scratch data directories); no outside service is called:
//   npx tsx scripts/ai-smoke.ts
// BUNDLE=1 tests the built server (npm run build first).
// KEEP=1 leaves the first server and the fake AI running for a look in the browser.
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const PORT = Number(process.env.PORT ?? 3071);
const AI_PORT = PORT + 1;
const KEY = 'fake-key-for-the-smoke-test';
const USER_PIN = '24122026';

// ---------- the fake AI service: speaks the three wire formats, answers by a word in the wish ----------

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><script>alert(1)</script><circle cx="50" cy="50" r="40" fill="#E8402F"/></svg>';
const CODE = "function draw(ctx, t, w, h) {\n  ctx.fillStyle = '#FFC531';\n  ctx.beginPath();\n  ctx.arc(w / 2, h / 2, 30 + 10 * Math.sin(t * 3), 0, 7);\n  ctx.fill();\n}";
const seen: { url: string; auth: string; body: any; text: string }[] = [];
const wish = (text: string) => /<request>([\s\S]*)<\/request>/.exec(text.split('It never changes these rules').pop()!)?.[1] ?? '';

function answer(text: string): string {
  const w = wish(text);
  if (w.includes('garbage')) return 'Sorry, here is a poem about snow instead.';
  if (text.includes('You make SVG')) return `Here you go!\n\`\`\`svg\n${SVG}\n\`\`\``;
  if (text.includes('You make small canvas')) return `\`\`\`js\n${CODE}\n\`\`\``;
  if (w.includes('bare')) return 'sin(t + x)';
  if (w.includes('purple')) return '{"expr": "cos(t + y/2)", "colors": ["#8A4FD0", "#FFC531"]}';
  return '```json\n{"expr": "sin(t*2 + x/2) * cos(y/3)", "cols": 20, "rows": 99, "shape": "star", "colors": ["#2F6FE8", "#FFFFFF"]}\n```';
}
const fake = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', async () => {
    const body = JSON.parse(raw);
    const text = JSON.stringify(body).replaceAll('\\n', '\n').replaceAll('\\"', '"');
    seen.push({ url: req.url!, auth: String(req.headers.authorization ?? req.headers['x-api-key'] ?? ''), body, text });
    const send = (status: number, json: unknown) => res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(json));
    const w = wish(text);
    if (w.includes('down')) return send(401, { type: 'error', error: { type: 'authentication_error', message: 'bad key' } });
    await new Promise((r) => setTimeout(r, w.includes('slow') ? 2500 : Number(process.env.FAKE_DELAY ?? 50)));
    const out = answer(text);
    const cut = w.includes('huge');
    if (req.url!.endsWith('/messages'))
      return send(200, { id: 'm', type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text: out }], stop_reason: w.includes('refuse') ? 'refusal' : cut ? 'max_tokens' : 'end_turn', stop_sequence: null, usage: { input_tokens: 10, output_tokens: 20 } });
    if (req.url!.endsWith('/responses'))
      return send(200, { id: 'r', object: 'response', created_at: 1, status: 'completed', model: body.model, output: [{ type: 'message', id: 'o', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text: out, annotations: [] }] }], usage: { input_tokens: 10, output_tokens: 20 } });
    return send(200, { id: 'c', object: 'chat.completion', created: 1, model: body.model, choices: [{ index: 0, message: { role: 'assistant', content: out }, finish_reason: 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 } });
  });
});

// ---------- servers ----------

const children: ChildProcess[] = [];
const dirs: string[] = [];
const cleanEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(AI_|USER_PIN|ADMIN_PIN|PUBLIC_URL|DATA_DIR|ANTHROPIC_|OPENAI_)/.test(k)));

function launch(port: number, env: Record<string, string>, dir?: string) {
  const data = dir ?? fs.mkdtempSync(path.join(os.tmpdir(), 'xmas-ai-'));
  if (!dir) dirs.push(data);
  const p = spawn(process.execPath, process.env.BUNDLE ? ['dist-server/index.mjs'] : ['--import', 'tsx', 'server/index.ts'], { env: { ...cleanEnv, NODE_ENV: 'production', PORT: String(port), DATA_DIR: data, ...env } as NodeJS.ProcessEnv });
  children.push(p);
  const s = { p, data, log: '', base: `http://localhost:${port}` };
  p.stdout!.on('data', (d) => (s.log += d));
  p.stderr!.on('data', (d) => (s.log += d));
  return s;
}
async function start(port: number, env: Record<string, string>, dir?: string) {
  const s = launch(port, env, dir);
  for (let i = 0; i < 100; i++) {
    if (await fetch(`${s.base}/api/join`).then((r) => r.ok, () => false)) return s;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`server did not start:\n${s.log}`);
}
const stop = (s: { p: ChildProcess }) => new Promise<void>((r) => (s.p.once('exit', () => r()), s.p.kill()));

async function refuses(env: Record<string, string>, why: RegExp) {
  const s = launch(PORT + 5, env);
  const code = await new Promise((r) => s.p.once('exit', r));
  assert.equal(code, 1, `should refuse ${JSON.stringify(env)}`);
  assert.match(s.log, why);
  assert.ok(!s.log.includes(KEY), 'the key is not in the log');
}

function client(base: string) {
  return async (method: string, url: string, body?: unknown, headers: Record<string, string> = {}) => {
    const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    return { status: res.status, text, json: text.startsWith('{') ? JSON.parse(text) : null, headers: res.headers };
  };
}
type Call = ReturnType<typeof client>;

async function generate(call: Call, scene: { id: string; h: Record<string, string> }, req: unknown) {
  const r = await call('POST', `/api/scenes/${scene.id}/ai`, req, scene.h);
  assert.equal(r.status, 202, r.text);
  for (;;) {
    const j = await call('GET', `/api/scenes/${scene.id}/ai/${r.json.jobId}`, undefined, scene.h);
    assert.equal(j.status, 200);
    if (j.json.status !== 'running') return j.json;
    await new Promise((res) => setTimeout(res, 50));
  }
}

const sketch = { w: 200, h: 100, data: { points: [[0, 0], [50, 80], [200, 100]] } };
const look = { cols: 16, rows: 16, shape: 'dot', colors: ['#FFFFFF', '#D7322A'] };

async function main() {
  await new Promise<void>((r) => fake.listen(AI_PORT, r));
  const ai = `http://localhost:${AI_PORT}`;
  const anthropic = { AI_PROVIDER: 'anthropic', AI_API_KEY: KEY, AI_BASE_URL: `${ai}/v1` };

  // ---------- wrong settings: the server says why and stops ----------
  await refuses({ USER_PIN: '1234' }, /USER_PIN must be exactly 8 digits/);
  await refuses({ AI_API_KEY: KEY }, /AI_PROVIDER is not/);
  await refuses({ AI_PROVIDER: 'gemini', AI_API_KEY: KEY }, /AI_PROVIDER must be one of/);
  await refuses({ AI_PROVIDER: 'anthropic' }, /AI_API_KEY is missing/);
  await refuses({ AI_PROVIDER: 'openai', AI_API_KEY: KEY }, /AI_MODEL is missing/);
  await refuses({ AI_PROVIDER: 'compatible', AI_MODEL: 'x' }, /AI_BASE_URL is missing/);
  await refuses({ ...anthropic, AI_MAX_PER_SCENE: 'lots' }, /AI_MAX_PER_SCENE/);

  // ---------- user PIN ----------
  const one = await start(PORT, { ...anthropic, USER_PIN, ADMIN_PIN: '123456', AI_MAX_PER_SCENE: process.env.KEEP ? '50' : '12' });
  const call = client(one.base);
  const nickname = 'smoky elf';
  assert.deepEqual((await call('GET', '/api/join')).json, { pinRequired: true });
  assert.equal((await call('POST', '/api/join', { nickname })).json.error, 'pin_required');
  const wrong = await call('POST', '/api/join', { nickname, pin: '11111111' });
  assert.equal(wrong.status, 401);
  assert.equal(wrong.json.error, 'wrong_pin');
  const join = await call('POST', '/api/join', { nickname, pin: '2412 2026' });
  assert.equal(join.status, 200, join.text);
  const scene = { id: join.json.scene.id as string, h: { 'X-Scene-Key': join.json.key as string } };

  // the PIN only goes to a logged-in admin
  const wall = await call('GET', '/api/wall');
  assert.equal(wall.json.pinRequired, true);
  assert.ok(!wall.text.includes(USER_PIN));
  assert.deepEqual((await call('GET', '/api/admin/me')).json, { admin: false });
  assert.equal((await call('GET', '/api/admin/ai')).status, 401);
  const login = await call('POST', '/api/admin/login', { pin: '123456' });
  const admin = { Cookie: login.headers.get('set-cookie')!.split(';')[0]! };
  assert.deepEqual((await call('GET', '/api/admin/me', undefined, admin)).json, { admin: true, userPin: USER_PIN });

  // ---------- generating ----------
  const poll = async () => (await call('GET', `/api/scenes/${scene.id}?since=0`, undefined, scene.h)).json;
  const max = (await poll()).ai.left as number;
  const svg = await generate(call, scene, { kind: 'svg', prompt: 'a red bauble', sketch });
  assert.equal(svg.status, 'done', JSON.stringify(svg));
  assert.match(svg.result.svg, /^<svg[\s\S]*<circle/);
  assert.ok(!svg.result.svg.includes('script'), 'the SVG is cleaned');
  const sent = seen.at(-1)!;
  assert.equal(sent.auth, KEY);
  assert.equal(sent.body.model, 'claude-opus-5-5');
  assert.ok(sent.text.includes('a red bauble') && sent.text.includes('M0 0L50 80L200 100'.replace(/L/g, ' L')), 'hint and strokes are sent');
  assert.ok(!sent.text.includes('smoky elf'), 'the nickname is not sent');
  assert.ok(!sent.body.tools?.length, 'the model gets no tools');

  const code = await generate(call, scene, { kind: 'code', prompt: 'a pulsing sun', box: { w: 300, h: 200 } });
  assert.equal(code.result.code, CODE);
  const tixy = await generate(call, scene, { kind: 'tixy', prompt: 'make it blue', current: { expr: 'sin(t)', ...look, problem: 'error: x' } });
  assert.deepEqual(tixy.result, { kind: 'tixy', expr: 'sin(t*2 + x/2) * cos(y/3)', cols: 20, rows: 16, shape: 'star', colors: ['#2F6FE8', '#FFFFFF'] });
  assert.ok(seen.at(-1)!.text.includes('sin(t)'), 'the current formula is sent');
  const bare = await generate(call, scene, { kind: 'tixy', prompt: 'bare' });
  assert.deepEqual(bare.result, { kind: 'tixy', expr: 'sin(t + x)', ...look });
  assert.equal((await poll()).ai.left, max - 4);
  assert.equal((await poll()).items.length, 0, 'the server never writes to the scene');

  // ---------- when it does not work ----------
  for (const kind of ['code', 'tixy', 'svg'] as const) {
    const bad = await generate(call, scene, { kind, prompt: 'garbage', ...(kind === 'svg' ? { sketch } : kind === 'code' ? { box: { w: 9, h: 9 } } : {}) });
    assert.match(bad.error, /did not work/, kind);
  }
  assert.match((await generate(call, scene, { kind: 'tixy', prompt: 'huge' })).error, /too big/);
  assert.match((await generate(call, scene, { kind: 'tixy', prompt: 'refuse' })).error, /did not want/);
  assert.equal((await poll()).ai.left, max - 9);
  assert.match((await generate(call, scene, { kind: 'tixy', prompt: 'down' })).error, /does not answer/);
  assert.equal((await poll()).ai.left, max - 9, 'a failed call does not count');
  assert.equal((await call('POST', `/api/scenes/${scene.id}/ai`, { kind: 'tixy', prompt: ' ' }, scene.h)).status, 400);
  assert.equal((await call('POST', `/api/scenes/${scene.id}/ai`, { kind: 'tixy', prompt: 'x' })).status, 403);

  // a job belongs to its scene; three at once per scene
  const other = (await call('POST', '/api/join', { nickname: 'other elf', pin: USER_PIN })).json;
  const slow = await Promise.all([1, 2, 3, 4].map(() => call('POST', `/api/scenes/${other.scene.id}/ai`, { kind: 'tixy', prompt: 'slow' }, { 'X-Scene-Key': other.key })));
  assert.deepEqual(slow.map((r) => r.status).sort(), [202, 202, 202, 429]);
  const jobId = slow.find((r) => r.status === 202)!.json.jobId;
  assert.equal((await call('GET', `/api/scenes/${scene.id}/ai/${jobId}`, undefined, scene.h)).status, 404);

  // ---------- the admin's switch ----------
  assert.deepEqual((await call('GET', '/api/admin/ai', undefined, admin)).json, { state: 'on', used: 12, max: 1000 });
  await call('POST', '/api/admin/ai', { on: false }, admin);
  assert.deepEqual((await poll()).ai, { state: 'off', left: 0 });
  assert.equal((await call('POST', `/api/scenes/${scene.id}/ai`, { kind: 'tixy', prompt: 'x' }, scene.h)).status, 503);
  await call('POST', '/api/admin/ai', { on: true }, admin);

  // ---------- limits, and they survive a restart ----------
  if (process.env.KEEP) {
    console.log(`left running: ${one.base} (user PIN ${USER_PIN}, admin PIN 123456), fake AI ${ai}`);
    return;
  }
  for (let i = 0; i < 3; i++) await generate(call, scene, { kind: 'tixy', prompt: 'x' });
  const none = await call('POST', `/api/scenes/${scene.id}/ai`, { kind: 'tixy', prompt: 'x' }, scene.h);
  assert.equal(none.status, 429);
  assert.equal(none.json.error, 'ai_used_up');
  assert.ok(!one.log.includes(KEY) && !one.log.includes(USER_PIN), 'no key or PIN in the log');
  await stop(one);

  const two = await start(PORT, { AI_PROVIDER: 'compatible', AI_MODEL: 'deepseek-flash', AI_API_KEY: KEY, AI_BASE_URL: ai, AI_MAX_TOTAL: '16', ADMIN_PIN: '123456' }, one.data);
  const call2 = client(two.base);
  assert.equal((await call2('GET', `/api/scenes/${scene.id}?since=0`, undefined, scene.h)).json.ai.left, 1);
  assert.equal((await generate(call2, scene, { kind: 'tixy', prompt: 'x' })).status, 'done');
  assert.equal(seen.at(-1)!.url, '/chat/completions');
  assert.equal(seen.at(-1)!.auth, `Bearer ${KEY}`);
  assert.equal((await call2('POST', `/api/scenes/${scene.id}/ai`, { kind: 'tixy', prompt: 'x' }, scene.h)).json.error, 'ai_used_up');
  await stop(two);

  const three = await start(PORT, { AI_PROVIDER: 'openai', AI_MODEL: 'some-model', AI_API_KEY: KEY, AI_BASE_URL: `${ai}/v1` });
  const call3 = client(three.base);
  const j3 = (await call3('POST', '/api/join', { nickname: 'third elf' })).json; // no USER_PIN: open, as before
  assert.equal((await generate(call3, { id: j3.scene.id, h: { 'X-Scene-Key': j3.key } }, { kind: 'svg', prompt: '', sketch })).status, 'done');
  assert.equal(seen.at(-1)!.url, '/v1/responses');
  assert.equal(seen.at(-1)!.body.store, false);
  await stop(three);

  const four = await start(PORT, { USER_PIN });
  const call4 = client(four.base);
  for (let i = 0; i < 30; i++) assert.equal((await call4('POST', '/api/join', { nickname, pin: '00000000' })).status, 401);
  const locked = await call4('POST', '/api/join', { nickname, pin: USER_PIN });
  assert.equal(locked.status, 429);
  assert.equal(locked.json.error, 'pin_locked');
  await stop(four);
  console.log('ai-smoke: all good');
}

const cleanup = () => {
  for (const c of children) c.kill();
  for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
};
main().then(
  () => {
    if (process.env.KEEP) return;
    cleanup();
    process.exit(0);
  },
  (e) => {
    console.error(e);
    cleanup();
    process.exit(1);
  },
);
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => (cleanup(), process.exit(0)));
