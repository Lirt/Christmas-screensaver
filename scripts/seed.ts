// Seed ~8 demo scenes with stickers through the public API. Idempotent: same nicknames, same item ids, same op ids.
//   BASE_URL=http://localhost:3000 npx tsx scripts/seed.ts
export {};
const BASE = process.env.BASE_URL ?? 'http://localhost:3000';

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

const SCENES: { nick: string; base: string; stickers: string[] }[] = [
  { nick: 'Santas helpers', base: 'village', stickers: ['tree', 'star', 'gift', 'snowman', 'reindeer'] },
  { nick: 'SnowCoder', base: 'forest', stickers: ['tree', 'fox', 'owl', 'moon', 'snowflake'] },
  { nick: 'Rudolfina', base: 'workshop', stickers: ['reindeer', 'sleigh', 'bell', 'wreath', 'candle'] },
  { nick: 'BackendElves', base: 'snowfield', stickers: ['penguin', 'snow-pile', 'robot-elf', 'cloud'] },
  { nick: 'elf42', base: 'village', stickers: ['house', 'lamp-post', 'tree', 'gingerbread', 'stocking'] },
  { nick: 'jinglebytes', base: 'forest', stickers: ['bauble', 'candy-cane', 'tree', 'angel', 'star'] },
  { nick: 'Kristinka', base: 'workshop', stickers: ['cookie', 'mug', 'present-pile', 'elf-hat', 'laptop-santa-hat'] },
  { nick: 'NullPointerElf', base: 'snowfield', stickers: ['snowman', 'train', 'sign', 'moon', 'snowflake'] },
];

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-');

for (const [si, s] of SCENES.entries()) {
  const join = await call<{ scene: { id: string }; key: string }>('POST', '/api/join', { nickname: s.nick, pin: process.env.USER_PIN });
  const { id } = join.scene;
  await call('POST', `/api/scenes/${id}/base`, { baseId: s.base }, join.key);
  const ops = s.stickers.map((sticker, i) => ({
    opId: `seed-${slug(s.nick)}-${i}`,
    type: 'put',
    item: {
      id: `seed-${slug(s.nick)}-${i}`,
      kind: 'sticker',
      layer: i % 2 ? 'front' : 'middle',
      z: i + 1,
      x: 260 + ((i * 380 + si * 90) % 1400),
      y: 560 + ((i * 130 + si * 40) % 340),
      w: 210,
      h: 210,
      rot: (i % 3) * 6 - 6,
      flip: false,
      effects: i % 2 ? ['bob'] : [],
      data: { sticker },
    },
  }));
  const r = await call<{ results: { ok: boolean; error?: string }[] }>('POST', `/api/scenes/${id}/ops`, { ops }, join.key);
  const bad = r.results.filter((x) => !x.ok);
  console.log(`${s.nick}: ${id} ${bad.length ? 'ERRORS ' + JSON.stringify(bad) : 'ok'}`);
}
