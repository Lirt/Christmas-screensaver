// SQLite via the built-in node:sqlite (no native build). Schema from docs/spec/architecture.md.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { DATA_DIR } from './config';

fs.mkdirSync(DATA_DIR, { recursive: true });

export const DB_FILE = path.join(DATA_DIR, 'christmas.db');
export const db = new DatabaseSync(DB_FILE);

db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS scenes (
  id        TEXT PRIMARY KEY,
  nickname  TEXT NOT NULL,
  name_key  TEXT NOT NULL UNIQUE,
  key       TEXT NOT NULL UNIQUE,
  base_id   TEXT,
  hidden    INTEGER NOT NULL DEFAULT 0,
  rev       INTEGER NOT NULL,
  agent_at  INTEGER,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS items (
  id        TEXT PRIMARY KEY,
  scene_id  TEXT NOT NULL REFERENCES scenes(id),
  layer     TEXT NOT NULL,
  z         REAL NOT NULL,
  kind      TEXT NOT NULL,
  x REAL, y REAL, w REAL, h REAL, rot REAL DEFAULT 0, flip INTEGER DEFAULT 0,
  effects   TEXT DEFAULT '[]',
  data      TEXT NOT NULL,
  status    TEXT,
  rev       INTEGER NOT NULL,
  deleted   INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS svgs     (item_id TEXT, rev INTEGER, body TEXT, PRIMARY KEY (item_id, rev));
CREATE TABLE IF NOT EXISTS ops_seen (op_id TEXT PRIMARY KEY, at INTEGER);
CREATE TABLE IF NOT EXISTS ballots  (scene_id TEXT PRIMARY KEY, first TEXT NOT NULL, second TEXT, third TEXT, updated_at INTEGER);
CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS ai_usage (scene_id TEXT PRIMARY KEY, n INTEGER NOT NULL);

CREATE INDEX IF NOT EXISTS idx_items_scene_rev ON items(scene_id, rev);
CREATE INDEX IF NOT EXISTS idx_scenes_rev ON scenes(rev);
`);

// Migration: tombstones remember when they were deleted (so their svg rows can be purged later).
if (!(db.prepare(`PRAGMA table_info(items)`).all() as { name: string }[]).some((c) => c.name === 'deleted_at')) {
  db.exec(`ALTER TABLE items ADD COLUMN deleted_at INTEGER`);
}

// Migration: item tilt (degrees; NULL = 0 = flat).
{
  const cols = (db.prepare(`PRAGMA table_info(items)`).all() as { name: string }[]).map((c) => c.name);
  if (!cols.includes('tilt_x')) db.exec(`ALTER TABLE items ADD COLUMN tilt_x REAL`);
  if (!cols.includes('tilt_y')) db.exec(`ALTER TABLE items ADD COLUMN tilt_y REAL`);
}

db.prepare(`INSERT OR IGNORE INTO settings (k, v) VALUES ('seq', '0')`).run();
db.prepare(`INSERT OR IGNORE INTO settings (k, v) VALUES ('vote_state', 'closed')`).run();

const stGet = db.prepare(`SELECT v FROM settings WHERE k = ?`);
const stSet = db.prepare(`INSERT INTO settings (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v`);
const bumpSeq = db.prepare(`UPDATE settings SET v = CAST(v AS INTEGER) + 1 WHERE k = 'seq' RETURNING CAST(v AS INTEGER) AS seq`);

export function getSetting(k: string): string | undefined {
  return (stGet.get(k) as { v: string } | undefined)?.v;
}
export function putSetting(k: string, v: string): void {
  stSet.run(k, v);
}

/** Current global seq (does not bump). */
export function currentSeq(): number {
  return Number(getSetting('seq') ?? 0);
}

/** Bump and return the global seq. Call once per write; stamp items and their scene with the result. */
export function nextSeq(): number {
  return (bumpSeq.get() as { seq: number }).seq;
}

/** Run `fn` in a transaction (BEGIN IMMEDIATE ... COMMIT, ROLLBACK on throw). Not re-entrant. */
export function transaction<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
