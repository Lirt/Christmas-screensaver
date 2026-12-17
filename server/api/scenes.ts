// Scene routes: base scene, poll, ops, item status (docs/spec/architecture.md).
import fs from 'node:fs';
import path from 'node:path';
import type { Express, Request, Response } from 'express';
import { z } from 'zod';
import {
  ItemStatusRequestSchema,
  LayerSchema,
  MAX_OPS_PER_REQUEST,
  SetBaseRequestSchema,
} from '@shared';
import type { Item, OpsResponse, ScenePollResponse, SetBaseResponse } from '@shared';
import { CONTENT_DIR } from '../config';
import { aiInfo } from '../ai';
import { db, nextSeq, transaction } from '../db';
import { RateLimitedError, applyOps, getScene, rowToItem, setItemStatus } from '../ops';
import { checkSceneKey, editingOpen, getVoteState, requireSceneKey, setPickedLayer, touchEditor } from '../state';

const BASE_ID_RE = /^[a-z0-9-]{1,32}$/;
const BASES_DIR = path.join(CONTENT_DIR, 'bases');

/** Valid shape, and (once content exists) a real base scene. */
function baseExists(baseId: string): boolean {
  if (!BASE_ID_RE.test(baseId)) return false;
  if (!fs.existsSync(BASES_DIR)) return true; // content not built yet: shape check only
  if (fs.existsSync(path.join(BASES_DIR, baseId, 'base.json'))) return true;
  try {
    const index = JSON.parse(fs.readFileSync(path.join(BASES_DIR, 'index.json'), 'utf8')) as unknown;
    return Array.isArray(index) && index.some((b) => (typeof b === 'string' ? b : (b as { id?: string })?.id) === baseId);
  } catch {
    return false;
  }
}

const badRequest = (res: Response, err?: z.ZodError) =>
  void res.status(400).json({ error: 'bad_request', message: err?.issues[0] ? `${err.issues[0].path.join('.')} ${err.issues[0].message}` : undefined });

const setBase = db.prepare(`UPDATE scenes SET base_id = ?, rev = ? WHERE id = ?`);
const changedItems = db.prepare(`SELECT * FROM items WHERE scene_id = ? AND rev > ? AND deleted = 0 ORDER BY z, rev`);
const deletedItems = db.prepare(`SELECT id FROM items WHERE scene_id = ? AND rev > ? AND deleted = 1`);
const sceneBase = db.prepare(`SELECT base_id FROM scenes WHERE id = ?`);
const liveItemIds = db.prepare(`SELECT id FROM items WHERE scene_id = ? AND deleted = 0`);
const tombstoneItem = db.prepare(`UPDATE items SET deleted = 1, rev = ?, deleted_at = ? WHERE id = ?`);
const itemScene = db.prepare(`SELECT scene_id FROM items WHERE id = ? AND deleted = 0`);

export function register(app: Express): void {
  app.post('/api/scenes/:id/base', requireSceneKey, (req, res) => {
    const parsed = SetBaseRequestSchema.safeParse(req.body);
    if (!parsed.success) return badRequest(res, parsed.error);
    if (!baseExists(parsed.data.baseId)) {
      res.status(400).json({ error: 'unknown_base' });
      return;
    }
    if (!editingOpen()) {
      res.status(423).json({ error: 'voting' });
      return;
    }
    const id = String(req.params.id);
    // One background per nickname: a real switch (not the first pick, not the same base) erases the scene's items.
    // Tombstoned like an op delete (own rev per item) so polling phones and the wall see the deletions.
    const prev = (sceneBase.get(id) as { base_id: string | null } | undefined)?.base_id ?? null;
    const erase = prev !== null && prev !== parsed.data.baseId;
    transaction(() => {
      if (erase) {
        const now = Date.now();
        for (const row of liveItemIds.all(id) as { id: string }[]) tombstoneItem.run(nextSeq(), now, row.id);
      }
      setBase.run(parsed.data.baseId, nextSeq(), id);
    });
    if (erase) setPickedLayer(id, null);
    const body: SetBaseResponse = { scene: getScene(id)! };
    res.json(body);
  });

  // The layer picked in the Layers tab: the user's AI (MCP) puts new things there unless it names a layer itself.
  app.put('/api/scenes/:id/layer-pick', requireSceneKey, (req, res) => {
    const parsed = z.object({ layer: LayerSchema.nullable() }).safeParse(req.body);
    if (!parsed.success) return badRequest(res, parsed.error);
    setPickedLayer(String(req.params.id), parsed.data.layer);
    res.json({ ok: true });
  });

  app.get('/api/scenes/:id', requireSceneKey, (req, res) => {
    const id = String(req.params.id);
    const since = Math.max(0, Math.floor(Number(req.query.since) || 0));
    touchEditor(id, req);
    const scene = getScene(id)!;
    const items: Item[] = (changedItems.all(id, since) as unknown as Parameters<typeof rowToItem>[0][]).map(rowToItem);
    const deleted = since > 0 ? (deletedItems.all(id, since) as unknown as { id: string }[]).map((r) => r.id) : [];
    const body: ScenePollResponse = { scene, items, deleted, rev: scene.rev, voteState: getVoteState(), ai: aiInfo(id) };
    res.set('Cache-Control', 'no-store').json(body);
  });

  app.post('/api/scenes/:id/ops', requireSceneKey, (req: Request, res: Response) => {
    const id = String(req.params.id);
    if (!editingOpen()) {
      res.status(423).json({ error: 'voting' });
      return;
    }
    const parsed = z.object({ ops: z.array(z.unknown()).max(MAX_OPS_PER_REQUEST) }).safeParse(req.body);
    if (!parsed.success) return badRequest(res, parsed.error);
    touchEditor(id, req);
    try {
      const body: OpsResponse = applyOps(id, parsed.data.ops, { source: 'editor' });
      res.json(body);
    } catch (e) {
      if (!(e instanceof RateLimitedError)) throw e; // per scene limit (shared with MCP), never per IP
      res
        .set('Retry-After', String(Math.max(1, Math.ceil(e.retryAfterMs / 1000))))
        .status(429)
        .json({ error: 'rate_limited', retryAfterMs: e.retryAfterMs });
    }
  });

  app.post('/api/items/:id/status', (req, res) => {
    const itemId = String(req.params.id);
    const row = itemScene.get(itemId) as { scene_id: string } | undefined;
    if (!row) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    if (checkSceneKey(row.scene_id, req) !== 'ok') {
      res.status(403).json({ error: 'forbidden' });
      return;
    }
    const parsed = ItemStatusRequestSchema.safeParse(req.body);
    if (!parsed.success) return badRequest(res, parsed.error);
    setItemStatus(row.scene_id, itemId, parsed.data.status);
    res.json({ ok: true });
  });
}
