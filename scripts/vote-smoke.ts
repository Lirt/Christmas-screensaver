// Smoke test for voting. Start a server on a scratch DB first, e.g.
//   PORT=3391 DATA_DIR=$(mktemp -d) npx tsx server/index.ts
// then: BASE_URL=http://localhost:3391 npx tsx scripts/vote-smoke.ts   (start the server with ADMIN_PIN=123456 and pass the same ADMIN_PIN here; there is no default PIN)
import assert from 'node:assert/strict';

const BASE = process.env.BASE_URL ?? 'http://localhost:3000';
const PIN = process.env.ADMIN_PIN ?? '123456';
const tag = Date.now().toString(36).slice(-5);
let cookie = '';

async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json: any;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, json, headers: res.headers };
}

interface Team { id: string; key: string; auth: Record<string, string>; name: string }
async function team(name: string, withBase = true, withItem = true): Promise<Team> {
  const j = await call('POST', '/api/join', { nickname: `${name}${tag}` });
  assert.equal(j.status, 200);
  const t = { id: j.json.scene.id, key: j.json.key, auth: { 'X-Scene-Key': j.json.key }, name: `${name}${tag}` };
  if (withBase) assert.equal((await call('POST', `/api/scenes/${t.id}/base`, { baseId: 'village' }, t.auth)).status, 200);
  // A scene may vote only with a base and at least one item.
  if (withBase && withItem) {
    const put = await call('POST', `/api/scenes/${t.id}/ops`, { ops: [{ opId: 'p' + t.id, type: 'put', item: sticker('s' + t.id) }] }, t.auth);
    assert.equal(put.json.results[0].ok, true);
  }
  return t;
}
const vote = (t: Team, b: object) => call('PUT', '/api/vote/ballot', b, t.auth);
const sticker = (id: string) => ({
  id, kind: 'sticker', layer: 'middle', z: 1, x: 100, y: 100, w: 80, h: 80, rot: 0, flip: false, effects: [], data: { sticker: 'tree' },
});

// 4 scenes with bases (A, B, C, D) and a fifth hidden one (H) that may still vote
const [A, B, C, D, H] = [await team('A'), await team('B'), await team('C'), await team('D'), await team('H')];
const E = await team('E', false); // no base: not a candidate
const F = await team('F', true, false); // base but no item: may not vote

// admin
assert.equal((await call('POST', '/api/admin/vote', { state: 'open' })).status, 401);
assert.equal((await call('GET', '/api/admin/results')).status, 401);
const login = await fetch(BASE + '/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: PIN }) });
assert.equal(login.status, 200);
cookie = (login.headers.get('set-cookie') ?? '').split(';')[0];
assert.ok(cookie);
assert.equal((await call('POST', `/api/admin/scenes/${H.id}/hide`, { hidden: true })).status, 200);
assert.equal((await call('POST', `/api/admin/scenes/${F.id}/hide`, { hidden: true })).status, 200); // keeps F off the candidate list

// closed: no candidates, ballots refused
let info = (await call('GET', '/api/vote')).json;
assert.equal(info.state, 'closed');
assert.deepEqual(info.candidates, []);
assert.equal((await vote(A, { first: B.id })).status, 423);
assert.equal((await call('POST', `/api/scenes/${A.id}/ops`, { ops: [{ opId: 'o0' + tag, type: 'put', item: sticker('i0' + tag) }] }, A.auth)).status, 200);

// open: editing paused
assert.equal((await call('POST', '/api/admin/vote', { state: 'open' })).json.state, 'open');
assert.equal((await call('POST', `/api/scenes/${A.id}/ops`, { ops: [{ opId: 'o1' + tag, type: 'put', item: sticker('i1' + tag) }] }, A.auth)).status, 423);
assert.equal((await call('POST', `/api/scenes/${A.id}/base`, { baseId: 'forest' }, A.auth)).status, 423);
assert.equal((await call('GET', `/api/scenes/${A.id}?since=0`, undefined, A.auth)).json.voteState, 'open');
assert.equal((await call('GET', '/api/wall?since=0')).json.voteState, 'open');

info = (await call('GET', '/api/vote', undefined, A.auth)).json;
assert.equal(info.state, 'open');
const ids = info.candidates.map((c: any) => c.sceneId).sort();
assert.deepEqual(ids, [A.id, B.id, C.id, D.id].sort(), 'visible scenes with a base only (not hidden H, not base-less E)');
assert.equal(info.candidates[0].items, undefined);
assert.equal(info.ownBallot, null);
const withItems = (await call('GET', '/api/vote?items=1')).json;
assert.ok(withItems.candidates.every((c: any) => Array.isArray(c.items)));

// invalid ballots
assert.equal((await vote(E, { first: B.id })).status, 403, 'no base: no ballot');
const empty = await vote(F, { first: B.id });
assert.equal(empty.status, 403, 'no items: no ballot');
assert.equal(empty.json.error, 'empty_scene');
assert.ok(empty.json.message);
assert.equal((await vote(A, { first: A.id })).status, 400, 'own scene');
assert.equal((await vote(A, { first: B.id, second: A.id })).status, 400, 'own scene as 2nd');
assert.equal((await vote(A, { first: H.id })).status, 400, 'hidden scene');
assert.equal((await vote(A, { first: E.id })).status, 400, 'scene without a base');
assert.equal((await vote(A, { first: B.id, second: B.id })).status, 400, 'duplicate');
assert.equal((await vote(A, { first: B.id, third: C.id })).status, 400, '3rd without 2nd');
assert.equal((await vote(A, { first: 'nope' })).status, 400, 'unknown scene');
assert.equal((await call('PUT', '/api/vote/ballot', { first: B.id })).status, 403, 'no key');
assert.equal((await call('PUT', '/api/vote/ballot', { first: B.id }, { 'X-Scene-Key': 'wrong' })).status, 403);

// valid ballots
//  A: B > C > D      B: C > B? (own, rejected) -> C > D      C: B > D      H (hidden voter): B > C > D
assert.equal((await vote(A, { first: B.id, second: C.id, third: D.id })).status, 200);
assert.equal((await vote(B, { first: B.id })).status, 400);
assert.equal((await vote(B, { first: C.id, second: D.id })).status, 200);
assert.equal((await vote(C, { first: B.id, second: D.id })).status, 200);
assert.equal((await vote(H, { first: B.id, second: C.id, third: D.id })).status, 200, 'hidden scenes may vote');
assert.equal((await call('GET', '/api/vote', undefined, A.auth)).json.ownBallot.first, B.id);
assert.equal((await call('GET', '/api/vote', undefined, A.auth)).json.ballotCount, 4);
// changed ballot (upsert, count stays)
assert.equal((await vote(A, { first: C.id, second: B.id })).status, 200);
const own = (await call('GET', '/api/vote', undefined, A.auth)).json;
assert.deepEqual(own.ownBallot, { first: C.id, second: B.id });
assert.equal(own.ballotCount, 4);
assert.equal((await call('GET', '/api/wall?since=0')).json.ballotCount, 4);

// results: A:C>B  B:C>D  C:B>D  H:B>C>D
//   B = 2 + 3 + 3 + ... let the numbers speak: B: 2(A) + 3(C) + 3(H) = 8 (2 firsts, 1 second)
//   C: 3(A) + 3(B) + 2(H) = 8 (2 firsts, 1 second)  -> tie for 1st
//   D: 2(B) + 2(C) + 1(H) = 5 -> 3rd place; A: 0 -> 4th
assert.equal((await call('POST', '/api/admin/vote', { state: 'revealed' })).json.state, 'revealed');
let res = (await call('GET', '/api/admin/results')).json;
assert.equal(res.state, 'revealed');
assert.equal(res.ballotCount, 4);
const by = Object.fromEntries(res.rows.map((r: any) => [r.sceneId, r]));
assert.equal(res.rows.length, 4, 'hidden and base-less scenes are not on the list');
assert.equal(by[B.id].points, 8);
assert.equal(by[C.id].points, 8);
assert.equal(by[B.id].place, 1);
assert.equal(by[C.id].place, 1, 'a tie shares the place');
assert.equal(by[D.id].points, 5);
assert.equal(by[D.id].place, 3);
assert.equal(by[A.id].points, 0);
assert.equal(by[A.id].place, 4);
assert.equal((await vote(A, { first: B.id })).status, 423, 'no ballots after reveal');

// hiding a scene afterwards removes it from the results; the others keep their points
assert.equal((await call('POST', `/api/admin/scenes/${D.id}/hide`, { hidden: true })).status, 200);
res = (await call('GET', '/api/admin/results')).json;
assert.equal(res.rows.length, 3);
assert.ok(!res.rows.some((r: any) => r.sceneId === D.id));
assert.equal((await call('POST', `/api/admin/scenes/${D.id}/hide`, { hidden: false })).status, 200);

// close keeps ballots; editing reopens; reopening voting keeps them; reset clears them
assert.equal((await call('POST', '/api/admin/vote', { state: 'closed' })).json.state, 'closed');
assert.equal((await call('POST', `/api/scenes/${A.id}/ops`, { ops: [{ opId: 'o2' + tag, type: 'put', item: sticker('i2' + tag) }] }, A.auth)).status, 200);
await call('POST', '/api/admin/vote', { state: 'open' });
assert.equal((await call('GET', '/api/vote', undefined, A.auth)).json.ballotCount, 4);
assert.equal((await call('POST', '/api/admin/vote', { state: 'bogus' })).status, 400);
assert.equal((await call('POST', '/api/admin/vote/reset', {})).json.ballotCount, 0);
assert.equal((await call('GET', '/api/vote', undefined, A.auth)).json.ownBallot, null);
await call('POST', '/api/admin/vote', { state: 'closed' });
console.log('vote smoke: all good');
