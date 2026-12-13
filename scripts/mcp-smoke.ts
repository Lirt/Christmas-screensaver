// Smoke test for the MCP server. Start a server on a scratch DB first, e.g.
//   PORT=3056 DATA_DIR=$(mktemp -d) npx tsx server/index.ts
// then: BASE_URL=http://localhost:3056 npx tsx scripts/mcp-smoke.ts
// Uses the real content/ (village base scene, stickers). Voting state is not touched.
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const BASE = process.env.BASE_URL ?? 'http://localhost:3000';
const SK = 'sk' + Date.now().toString(36);
const nick = `mcp${Date.now().toString(36).slice(-6)}`;

async function http(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json: any;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, json, text };
}

// ---- join, pick the village base, create a sketch via the editor API ----
const join = await http('POST', '/api/join', { nickname: nick });
assert.equal(join.status, 200);
const sceneId: string = join.json.scene.id;
const key: string = join.json.key;
const auth = { 'X-Scene-Key': key };
assert.equal((await http('POST', `/api/scenes/${sceneId}/base`, { baseId: 'village' }, auth)).status, 200);
const sketchOps = await http('POST', `/api/scenes/${sceneId}/ops`, {
  ops: [{
    opId: 'sk1', type: 'put',
    item: {
      id: SK, kind: 'sketch', layer: 'middle', z: 1, x: 900, y: 700, w: 200, h: 160, rot: 0, flip: false, effects: [],
      data: { points: [[10, 150], [100, 10], [190, 150], [10, 150]], hint: 'a christmas tree' },
    },
  }],
}, auth);
assert.equal(sketchOps.json.results[0].ok, true);

// ---- plain HTTP behaviour of the endpoint ----
assert.equal((await http('POST', '/mcp/not-a-real-key', { jsonrpc: '2.0', id: 1, method: 'ping' })).status, 404);
const get = await http('GET', `/mcp/${key}`);
assert.equal(get.status, 405);
const pre = await fetch(`${BASE}/mcp/${key}`, { method: 'OPTIONS' });
assert.equal(pre.status, 204);
assert.equal(pre.headers.get('access-control-allow-origin'), '*');

// ---- the prompt endpoint ----
assert.equal((await http('GET', `/api/scenes/${sceneId}/prompt?type=svg`)).status, 403);
for (const type of ['svg', 'code', 'tixy']) {
  const p = await http('GET', `/api/scenes/${sceneId}/prompt?type=${type}`, undefined, auth);
  assert.equal(p.status, 200);
  assert.ok(p.json.prompt.includes('roof_left'), 'prompt lists anchors');
  assert.ok(p.json.prompt.trimEnd().split('\n').pop()!.startsWith('Answer with one'), `ending of ${type} prompt`);
}
assert.equal((await http('GET', `/api/scenes/${sceneId}/prompt?type=nope`, undefined, auth)).status, 400);

// ---- MCP client ----
const client = new Client({ name: 'mcp-smoke', version: '1.0.0' });
await client.connect(new StreamableHTTPClientTransport(new URL(`${BASE}/mcp/${key}`)));
console.log('instructions:', (client.getInstructions() ?? '').slice(0, 80).replace(/\n/g, ' '), '...');
assert.ok(client.getInstructions()?.includes('get_my_scene'));

const tools = (await client.listTools()).tools.map((t) => t.name);
console.log('tools:', tools.join(', '));
for (const t of ['get_my_scene', 'get_guide', 'list_stickers', 'add_sticker', 'add_svg', 'add_code', 'add_tixy', 'update_item', 'delete_item', 'get_sketches', 'replace_sketch']) {
  assert.ok(tools.includes(t), `tool ${t}`);
}

async function call(name: string, args: Record<string, unknown> = {}) {
  const res: any = await client.callTool({ name, arguments: args });
  const text: string = res.content[0].text;
  const nl = text.indexOf('\n');
  let data: any;
  try { data = nl >= 0 ? JSON.parse(text.slice(nl + 1)) : undefined; } catch { /* plain text answer */ }
  return { isError: !!res.isError, text, summary: nl >= 0 ? text.slice(0, nl) : text, data };
}

const scene = await call('get_my_scene');
assert.ok(!scene.isError, scene.text);
assert.equal(scene.data.nickname, nick);
assert.equal(scene.data.base.id, 'village');
const anchorNames: string[] = scene.data.anchors.map((a: any) => a.name);
assert.ok(anchorNames.includes('roof_left'), 'village has roof_left');
assert.equal(scene.data.items.length, 1);
assert.equal(scene.data.editingOpen, true);
console.log(scene.summary);

for (const topic of ['style', 'svg', 'code', 'tixy', 'placement']) {
  const g = await call('get_guide', { topic });
  assert.ok(!g.isError && g.text.length > 200, topic);
}

const stickers = await call('list_stickers', { query: 'tree' });
assert.ok(stickers.data.length >= 1, 'a tree sticker');
const stickerId: string = stickers.data[0].id;

// sticker on a surface anchor: bottom centre on the anchor point
const roof = scene.data.anchors.find((a: any) => a.name === 'roof_left');
const s1 = await call('add_sticker', { sticker: stickerId, at: 'roof_left', width: 120 });
assert.ok(!s1.isError, s1.text);
assert.ok(Math.abs(s1.data.x - roof.x) < 1);
assert.ok(Math.abs(s1.data.y + s1.data.h / 2 - roof.y) < 1, 'bottom centre sits on the roof');
// a second one on the same anchor is spread sideways
const s2 = await call('add_sticker', { sticker: stickerId, at: 'roof_left', width: 120, effects: ['sway'] });
assert.ok(Math.abs(s2.data.x - s1.data.x) > 10, 'second sticker is spread');
const badSticker = await call('add_sticker', { sticker: 'no-such-thing', at: 'sky' });
assert.ok(badSticker.isError && badSticker.text.includes('Valid ids'), badSticker.text);
const badAnchor = await call('add_sticker', { sticker: stickerId, at: 'roof_leftt' });
assert.ok(badAnchor.isError && badAnchor.text.includes('Known anchors'), badAnchor.text);

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><rect width="200" height="100" rx="20" fill="#D7322A"/><circle cx="50" cy="50" r="30" fill="#FFC531"><animate attributeName="opacity" values="1;.3;1" dur="2s" repeatCount="indefinite"/></circle></svg>`;
const a1 = await call('add_svg', { svg, name: 'Red pill', at: 'sky', width: 200, effects: ['bob'] });
assert.ok(!a1.isError, a1.text);
assert.equal(a1.data.h, 100, 'height from viewBox aspect');
assert.equal(a1.data.layer, 'sky', 'layer from the anchor');
assert.ok(a1.data.svgRev > 0);
const evil = await call('add_svg', { svg: '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><rect width="5" height="5"/></svg>', name: 'x', at: 'sky', width: 50 });
console.log('script svg ->', evil.isError ? 'rejected' : 'accepted with sanitiser notes:', evil.summary);
const notSvg = await call('add_svg', { svg: '<div>hi</div>', name: 'x', at: 'sky', width: 50 });
assert.ok(notSvg.isError, 'non-svg is rejected');
console.log('non-svg error:', notSvg.text);

const badCode = await call('add_code', { code: 'function draw(ctx, t, w, h) {\n  ctx.fillRect(0, 0, 10, 10\n}', name: 'bad', at: 'sky', width: 300, height: 200 });
assert.ok(badCode.isError && /line 3|line 2/.test(badCode.text), badCode.text);
console.log('syntax error:', badCode.text);
const noDraw = await call('add_code', { code: 'const x = 1;', name: 'bad', at: 'sky', width: 300, height: 200 });
assert.ok(noDraw.isError && noDraw.text.includes('draw'), noDraw.text);
const goodCode = await call('add_code', {
  code: 'const f = Array.from({length: 30}, (_, i) => ({x: rand(i), y: rand(i+50)}));\nfunction draw(ctx, t, w, h) {\n  ctx.fillStyle = "#fff";\n  for (const p of f) { ctx.beginPath(); ctx.arc(p.x*w, (p.y*h + t*30) % h, 3, 0, TAU); ctx.fill(); }\n}',
  name: 'Snow', at: { x: 960, y: 300 }, width: 400, height: 250,
});
assert.ok(!goodCode.isError, goodCode.text);

const badTixy = await call('add_tixy', { expr: 'sin(t +', name: 'bad', at: 'sky', width: 200, height: 200 });
assert.ok(badTixy.isError, badTixy.text);
const arrowTixy = await call('add_tixy', { expr: '(t,i,x,y) => sin(t)', name: 'bad', at: 'sky', width: 200, height: 200 });
assert.ok(arrowTixy.isError && arrowTixy.text.includes('expression'), arrowTixy.text);
const tixy = await call('add_tixy', { expr: '(t*(2+x%3) - y + 16 + x*x*7) % 16 < 1 ? .7 : 0', name: 'Snow grid', at: { anchor: 'moon', dx: -200 }, width: 240, height: 240 });
assert.ok(!tixy.isError, tixy.text);

// update_item: move, width only keeps aspect, bring to front
const up = await call('update_item', { id: s1.data.id, at: 'ground', width: 240, rot: 10, bring_to_front: true });
assert.ok(!up.isError, up.text);
const upSvg = await call('update_item', { id: a1.data.id, svg: svg.replace('#D7322A', '#187A43'), width: 100 });
assert.ok(!upSvg.isError, upSvg.text);
assert.ok(upSvg.data.svgRev > a1.data.svgRev, 'new svg rev');
const wrongKind = await call('update_item', { id: s1.data.id, code: 'function draw(){}' });
assert.ok(wrongKind.isError, wrongKind.text);
const upCode = await call('update_item', { id: goodCode.data.id, code: 'function draw(ctx){ ctx.fillRect(0,0,5,5) }' });
assert.ok(!upCode.isError, upCode.text);
const missing = await call('update_item', { id: 'nope', x: 1 });
assert.ok(missing.isError);

// sketches
const sk = await call('get_sketches');
assert.equal(sk.data.length, 1);
assert.equal(sk.data[0].id, SK);
assert.equal(sk.data[0].hint, 'a christmas tree');
assert.ok(sk.data[0].pathD.startsWith('M10 150 L100 10'), sk.data[0].pathD);
assert.ok(typeof sk.data[0].nearestAnchor === 'string');
const rs = await call('replace_sketch', { id: SK, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 160"><path d="M100 10 L190 150 H10 Z" fill="#187A43"/></svg>` });
assert.ok(!rs.isError, rs.text);
assert.equal((await call('get_sketches')).data.length, 0);

// delete
const del = await call('delete_item', { id: s2.data.id });
assert.ok(!del.isError, del.text);
assert.ok((await call('delete_item', { id: s2.data.id })).isError, 'second delete is an error');

// ---- verify through the editor API ----
const poll = await http('GET', `/api/scenes/${sceneId}?since=0`, undefined, auth);
assert.equal(poll.status, 200);
const items: any[] = poll.json.items;
const byId = (id: string) => items.find((i) => i.id === id);
assert.ok(byId(s1.data.id) && Math.abs(byId(s1.data.id).y + byId(s1.data.id).h / 2 - 930) < 1 && byId(s1.data.id).rot === 10, 'sticker moved to the ground');
assert.ok(!byId(s2.data.id), 'deleted sticker is gone');
assert.equal(byId(a1.data.id).kind, 'svg');
assert.equal(byId(a1.data.id).w, 100);
assert.equal(byId(a1.data.id).h, 50, 'width only keeps aspect');
assert.equal(byId(a1.data.id).data.svg, undefined);
assert.equal(byId(goodCode.data.id).data.code.includes('fillRect(0,0,5,5)'), true);
assert.equal(byId(tixy.data.id).kind, 'tixy');
assert.equal(byId(SK).kind, 'svg');
assert.equal(byId(SK).w, 200);
const svgFile = await fetch(`${BASE}/svg/${a1.data.id}/${byId(a1.data.id).data.svgRev}.svg`);
assert.equal(svgFile.status, 200);
assert.ok((await svgFile.text()).includes('#187A43'));
assert.ok(poll.json.scene.agentAt, 'agent_at is set');

// get_my_scene sees the same
const after = await call('get_my_scene');
assert.equal(after.data.itemCount, items.length);

await client.close();
console.log('mcp-smoke: all good,', items.length, 'items in the scene');
