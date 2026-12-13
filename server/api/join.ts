// POST /api/join: find or create a scene by nickname (TECH-PLAN §6).
import type { Express } from 'express';
import { customAlphabet, nanoid } from 'nanoid';
import { JoinRequestSchema, SCENE_KEY_LENGTH, nameKey } from '@shared';
import type { JoinResponse } from '@shared';
import { db, nextSeq, transaction } from '../db';
import { rowToScene } from '../ops';
import { countEditors, touchEditor } from '../state';

// No look-alike characters (0/O, 1/l/I): keys get typed and read aloud sometimes.
const newKey = customAlphabet('23456789abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ', SCENE_KEY_LENGTH);

const findByNameKey = db.prepare(`SELECT * FROM scenes WHERE name_key = ?`);
const insertScene = db.prepare(
  `INSERT INTO scenes (id, nickname, name_key, key, base_id, hidden, rev, agent_at, created_at) VALUES (?, ?, ?, ?, NULL, 0, ?, NULL, ?)`,
);

type Row = Parameters<typeof rowToScene>[0];

export function register(app: Express): void {
  app.post('/api/join', (req, res) => {
    const parsed = JoinRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'invalid_nickname', message: parsed.error.issues[0]?.message });
      return;
    }
    const nickname = parsed.data.nickname;
    const key = nameKey(nickname);
    const { row, isNew } = transaction(() => {
      const existing = findByNameKey.get(key) as unknown as Row | undefined;
      if (existing) return { row: existing, isNew: false };
      const id = nanoid(10);
      insertScene.run(id, nickname, key, newKey(), nextSeq(), Date.now());
      return { row: findByNameKey.get(key) as unknown as Row, isNew: true };
    });
    touchEditor(row.id, req);
    const body: JoinResponse = { scene: rowToScene(row), key: row.key, isNew, editors: countEditors(row.id) };
    res.json(body);
  });
}
