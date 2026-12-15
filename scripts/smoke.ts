// Smoke test for the server core. Run a server first (e.g. PORT=3055 DATA_DIR=/tmp/x npm start), then:
//   BASE_URL=http://localhost:3055 npx tsx scripts/smoke.ts
// Start the server with ADMIN_PIN=123456 and run this with the same ADMIN_PIN in the environment (there is no default PIN).
import assert from 'node:assert/strict';
import fs from 'node:fs';

const BASE = process.env.BASE_URL ?? 'http://localhost:3000';
const PIN = process.env.ADMIN_PIN ?? '123456';
const nick = `smoke${Date.now().toString(36).slice(-6)}`;

async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json: any;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, json, text, headers: res.headers };
}

const item = (id: string, extra: object = {}) => ({
  id, kind: 'sticker', layer: 'middle', z: 1, x: 100, y: 100, w: 80, h: 80, rot: 0, flip: false, effects: [],
  data: { sticker: 'tree' }, ...extra,
});

// join
const join = await call('POST', '/api/join', { nickname: nick });
assert.equal(join.status, 200);
assert.equal(join.json.isNew, true);
const { id } = join.json.scene;
const auth = { 'X-Scene-Key': join.json.key };
assert.equal(join.json.key.length, 16);
assert.equal((await call('POST', '/api/join', { nickname: nick.toUpperCase() })).json.isNew, false);
assert.equal((await call('POST', '/api/join', { nickname: 'x' })).status, 400);

// auth
assert.equal((await call('GET', `/api/scenes/${id}`)).status, 403);
assert.equal((await call('GET', `/api/scenes/${id}`, undefined, { 'X-Scene-Key': 'nope' })).status, 403);

// base (only meaningful once content/bases exists)
if (fs.existsSync('content/bases')) {
  const first = fs.readdirSync('content/bases').find((d) => fs.existsSync(`content/bases/${d}/base.json`));
  if (first) assert.equal((await call('POST', `/api/scenes/${id}/base`, { baseId: first }, auth)).json.scene.baseId, first);
  assert.equal((await call('POST', `/api/scenes/${id}/base`, { baseId: 'no-such-base' }, auth)).status, 400);
} else {
  console.log('(no content/bases: base check skipped)');
  assert.equal((await call('POST', `/api/scenes/${id}/base`, { baseId: 'Bad Id!' }, auth)).status, 400);
}

// ops: same ops twice are applied once; patches merge; delete beats patch
const ops = [{ opId: 'o1', type: 'put', item: item('a') }, { opId: 'o2', type: 'put', item: item('b') }];
const r1 = await call('POST', `/api/scenes/${id}/ops`, { ops }, auth);
assert.deepEqual(r1.json.results.map((r: any) => r.ok), [true, true]);
const r2 = await call('POST', `/api/scenes/${id}/ops`, { ops }, auth);
assert.equal(r2.json.rev, r1.json.rev, 'resend must not bump the rev');
const rev0 = r2.json.rev;
const r3 = await call('POST', `/api/scenes/${id}/ops`, { ops: [
  { opId: 'o3', type: 'patch', id: 'a', fields: { x: 500 } },
  { opId: 'o4', type: 'patch', id: 'a', fields: { effects: ['sway'] } },
  { opId: 'o5', type: 'patch', id: 'a', fields: { x: 'nope' } },
  { opId: 'o6', type: 'patch', id: 'nobody', fields: { x: 1 } },
] }, auth);
assert.deepEqual(r3.json.results.map((r: any) => r.ok), [true, true, false, false]);
let poll = await call('GET', `/api/scenes/${id}?since=0`, undefined, auth);
const a = poll.json.items.find((i: any) => i.id === 'a');
assert.equal(a.x, 500);
assert.deepEqual(a.effects, ['sway']);
assert.equal(poll.json.items.length, 2);
poll = await call('GET', `/api/scenes/${id}?since=${rev0}`, undefined, auth);
assert.deepEqual(poll.json.items.map((i: any) => i.id), ['a']);
const r4 = await call('POST', `/api/scenes/${id}/ops`, { ops: [
  { opId: 'o7', type: 'delete', id: 'b' },
  { opId: 'o8', type: 'patch', id: 'b', fields: { x: 5 } },
] }, auth);
assert.equal(r4.json.results[0].ok, true);
assert.equal(r4.json.results[1].ok, false);
assert.equal(r4.json.results[1].error, 'deleted');
poll = await call('GET', `/api/scenes/${id}?since=${r3.json.rev}`, undefined, auth);
assert.deepEqual(poll.json.deleted, ['b']);
assert.equal((await call('GET', `/api/scenes/${id}?since=0`, undefined, auth)).json.items.length, 1);

// another scene's item id is rejected
const other = await call('POST', '/api/join', { nickname: nick + 'x' });
const rx = await call('POST', `/api/scenes/${other.json.scene.id}/ops`, { ops: [{ opId: 'x1', type: 'put', item: item('a') }] }, { 'X-Scene-Key': other.json.key });
assert.equal(rx.json.results[0].error, 'id_taken');

// status: bumps rev only when changed
const st1 = await call('POST', '/api/items/a/status', { status: 'error: boom' }, auth);
assert.equal(st1.status, 200);
const afterSt = (await call('GET', `/api/scenes/${id}`, undefined, auth)).json;
assert.equal(afterSt.items.find((i: any) => i.id === 'a').status, 'error: boom');
await call('POST', '/api/items/a/status', { status: 'error: boom' }, auth);
assert.equal((await call('GET', `/api/scenes/${id}`, undefined, auth)).json.rev, afterSt.rev);
assert.equal((await call('POST', '/api/items/a/status', { status: 'x' }, { 'X-Scene-Key': other.json.key })).status, 403);

// svg with malicious markup
const evil = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="50" height="40" onload="alert(1)">
  <script>alert(2)</script>
  <foreignObject><div xmlns="http://www.w3.org/1999/xhtml">hi</div></foreignObject>
  <style>@import url(http://evil.example/x.css); .a { fill: url(http://evil.example/p) } .b { fill: url(#g) }</style>
  <defs><linearGradient id="g"><stop offset="0" stop-color="red"/></linearGradient></defs>
  <image xlink:href="http://evil.example/x.png" width="10" height="10"/>
  <use href="https://evil.example/a.svg#x"/>
  <a href="javascript:alert(3)"><rect width="10" height="10" fill="url(https://evil.example/f)" onclick="alert(4)" style="fill:url(//evil.example)"/></a>
  <circle cx="20" cy="20" r="10" fill="url(#g)"/>
  <animate attributeName="href" to="javascript:alert(5)"/>
</svg>`;
const rs = await call('POST', `/api/scenes/${id}/ops`, { ops: [
  { opId: 's1', type: 'put', item: item('svg1', { kind: 'svg', data: { name: 'evil', svgRev: 0, svg: evil } }) },
  { opId: 's2', type: 'put', item: item('svg2', { kind: 'svg', data: { name: 'bad', svgRev: 0, svg: '<html><body/></html>' } }) },
  { opId: 's3', type: 'put', item: item('svg3', { kind: 'svg', data: { name: 'none', svgRev: 0 } }) },
] }, auth);
assert.equal(rs.json.results[0].ok, true, JSON.stringify(rs.json));
assert.equal(rs.json.results[1].ok, false);
assert.equal(rs.json.results[2].ok, false);
const svgRev = rs.json.results[0].svgRev;
const stored = (await call('GET', `/api/scenes/${id}`, undefined, auth)).json.items.find((i: any) => i.id === 'svg1');
assert.deepEqual(stored.data, { name: 'evil', svgRev }, 'markup must not be stored in data');
const svg = await call('GET', `/svg/svg1/${svgRev}.svg`);
assert.equal(svg.status, 200);
for (const bad of ['script', 'foreignObject', 'onload', 'onclick', 'evil.example', 'javascript', '@import', 'alert']) {
  assert.ok(!svg.text.includes(bad), `sanitised svg still contains "${bad}": ${svg.text}`);
}
assert.ok(svg.text.includes('url(#g)') && svg.text.includes('viewBox="0 0 50 40"') && svg.text.includes('<circle'), svg.text);
assert.match(svg.headers.get('content-type') ?? '', /^image\/svg\+xml/);
assert.equal(svg.headers.get('cache-control'), 'public, max-age=31536000, immutable');
assert.equal(svg.headers.get('content-security-policy'), "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox");
assert.equal(svg.headers.get('x-content-type-options'), 'nosniff');
assert.equal((await call('GET', `/svg/svg1/999999.svg`)).status, 404);
// patch the svg: new markup gets a new rev; a move keeps the old one
const rp = await call('POST', `/api/scenes/${id}/ops`, { ops: [
  { opId: 's4', type: 'patch', id: 'svg1', fields: { x: 300 } },
  { opId: 's5', type: 'patch', id: 'svg1', fields: { data: { name: 'v2', svgRev: 0, svg: '<svg width="9" height="9"><rect width="9" height="9"/></svg>' } } },
] }, auth);
assert.equal(rp.json.results[0].svgRev, undefined);
assert.ok(rp.json.results[1].svgRev > svgRev);

// wall
const wall = await call('GET', '/api/wall?since=0');
assert.equal(wall.status, 200);
const ws = wall.json.scenes.find((s: any) => s.scene.id === id);
assert.ok(ws && ws.items.length >= 2);
assert.ok(!wall.text.includes(join.json.key), 'wall must never contain scene keys');
assert.equal((await call('GET', `/api/wall?since=${wall.json.seq}`)).json.scenes.length, 0);

// admin
assert.equal((await call('GET', '/api/admin/me')).json.admin, false);
assert.equal((await call('POST', `/api/admin/scenes/${id}/hide`, { hidden: true })).status, 401);
const bad = await call('POST', '/api/admin/login', { pin: PIN === '000000' ? '111111' : '000000' });
assert.equal(bad.status, 401);
const good = await fetch(BASE + '/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: PIN }) });
assert.equal(good.status, 200);
const setCookie = good.headers.get('set-cookie') ?? '';
assert.match(setCookie, /HttpOnly/i);
assert.match(setCookie, /SameSite=Strict/i);
const cookie = { Cookie: setCookie.split(';')[0] };
assert.equal((await call('GET', '/api/admin/me', undefined, cookie)).json.admin, true);
const since = (await call('GET', '/api/wall?since=0')).json.seq;
assert.equal((await call('POST', `/api/admin/scenes/${id}/hide`, { hidden: true }, cookie)).json.scene.hidden, true);
const after = (await call('GET', `/api/wall?since=${since}`)).json;
assert.equal(after.scenes.find((s: any) => s.scene.id === id).scene.hidden, true);
await call('POST', `/api/admin/scenes/${id}/hide`, { hidden: false }, cookie);
await call('POST', '/api/admin/logout', {}, cookie);
assert.equal((await call('GET', '/api/admin/me', undefined, cookie)).json.admin, false);

console.log('smoke ok');
