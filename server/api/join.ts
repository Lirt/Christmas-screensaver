// GET /api/join: is a user PIN needed? POST /api/join: find or create a scene by nickname (docs/spec/architecture.md).
import type { Express } from 'express';
import { customAlphabet, nanoid } from 'nanoid';
import { JOIN_NEW_BURST, JOIN_NEW_PER_MINUTE, JoinRequestSchema, MAX_SCENES, SCENE_KEY_LENGTH, nameKey } from '@shared';
import { USER_PIN } from '../config';
import type { JoinInfoResponse, JoinResponse } from '@shared';
import { db, nextSeq, transaction } from '../db';
import { rowToScene } from '../ops';
import { countEditors, touchEditor } from '../state';
import { checkUserPin } from '../user-pin';

// No look-alike characters (0/O, 1/l/I): keys get typed and read aloud sometimes.
const newKey = customAlphabet('23456789abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ', SCENE_KEY_LENGTH);

const findByNameKey = db.prepare(`SELECT * FROM scenes WHERE name_key = ?`);
const insertScene = db.prepare(
  `INSERT INTO scenes (id, nickname, name_key, key, base_id, hidden, rev, agent_at, created_at) VALUES (?, ?, ?, ?, NULL, 0, ?, NULL, ?)`,
);

const sceneCount = db.prepare(`SELECT COUNT(*) AS n FROM scenes`);

// Creation of NEW scenes only: global token bucket (never per IP: the venue is one NAT). Joining an existing nickname
// is never limited.
let joinTokens = JOIN_NEW_BURST;
let joinAt = Date.now();
function takeJoinToken(): number {
  const now = Date.now();
  joinTokens = Math.min(JOIN_NEW_BURST, joinTokens + ((now - joinAt) / 60_000) * JOIN_NEW_PER_MINUTE);
  joinAt = now;
  if (joinTokens >= 1) {
    joinTokens -= 1;
    return 0;
  }
  return Math.ceil(((1 - joinTokens) / JOIN_NEW_PER_MINUTE) * 60_000);
}

type Row = Parameters<typeof rowToScene>[0];

export function register(app: Express): void {
  app.get('/api/join', (_req, res) => {
    const body: JoinInfoResponse = { pinRequired: USER_PIN !== null };
    res.set('Cache-Control', 'no-store').json(body);
  });

  app.post('/api/join', (req, res) => {
    const parsed = JoinRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'invalid_nickname', message: parsed.error.issues[0]?.message });
      return;
    }
    const pin = checkUserPin(parsed.data.pin, req.ip ?? 'unknown');
    if (!pin.ok) {
      if (pin.retryAfterMs) res.set('Retry-After', String(Math.ceil(pin.retryAfterMs / 1000)));
      res.status(pin.status).json({ error: pin.error, message: pin.message, retryAfterMs: pin.retryAfterMs });
      return;
    }
    const nickname = parsed.data.nickname;
    const key = nameKey(nickname);
    type Refusal = { status: number; body: { error: string; message: string }; retryAfterMs?: number };
    const out = transaction((): { row: Row; isNew: boolean } | Refusal => {
      const existing = findByNameKey.get(key) as unknown as Row | undefined;
      if (existing) return { row: existing, isNew: false };
      if ((sceneCount.get() as { n: number }).n >= MAX_SCENES) {
        return { status: 503, body: { error: 'wall_full', message: 'The wall is full' } };
      }
      const wait = takeJoinToken();
      if (wait > 0) {
        return {
          status: 429,
          body: { error: 'rate_limited', message: 'Lots of new elves at once. Try again in a few seconds.' },
          retryAfterMs: wait,
        };
      }
      const id = nanoid(10);
      insertScene.run(id, nickname, key, newKey(), nextSeq(), Date.now());
      return { row: findByNameKey.get(key) as unknown as Row, isNew: true };
    });
    if ('status' in out) {
      if (out.retryAfterMs) res.set('Retry-After', String(Math.max(1, Math.ceil(out.retryAfterMs / 1000))));
      res.status(out.status).json(out.body);
      return;
    }
    const { row, isNew } = out;
    touchEditor(row.id, req);
    const body: JoinResponse = { scene: rowToScene(row), key: row.key, isNew, editors: countEditors(row.id) };
    res.json(body);
  });
}
