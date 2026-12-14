// GET /api/admin/export: everything as one downloadable JSON (TECH-PLAN §13 "after the event"). Never includes scene keys.
import type { Express } from 'express';
import type { AdminExport, Ballot, Item } from '@shared';
import { currentSeq, db } from '../db';
import { getSceneItems, rowToScene } from '../ops';
import { getVoteState } from '../state';
import { requireAdmin } from './admin';

const allScenes = db.prepare(`SELECT * FROM scenes ORDER BY created_at, id`);
const allBallots = db.prepare(`SELECT * FROM ballots`);
const latestSvg = db.prepare(`SELECT body FROM svgs WHERE item_id = ? AND rev <= ? ORDER BY rev DESC LIMIT 1`);
const anySvg = db.prepare(`SELECT body FROM svgs WHERE item_id = ? ORDER BY rev DESC LIMIT 1`);

export function register(app: Express): void {
  app.get('/api/admin/export', requireAdmin, (_req, res) => {
    const svgs: Record<string, string> = {};
    const scenes = (allScenes.all() as unknown as Parameters<typeof rowToScene>[0][]).map((r) => {
      const items: Item[] = getSceneItems(r.id).map((it) => {
        if (it.kind !== 'svg') return it;
        const row = (latestSvg.get(it.id, it.data.svgRev) ?? anySvg.get(it.id)) as { body: string } | undefined;
        if (!row) return it;
        svgs[it.id] = row.body;
        return { ...it, data: { ...it.data, svg: row.body } };
      });
      return { scene: rowToScene(r), items };
    });
    const ballots: Record<string, Ballot> = {};
    for (const b of allBallots.all() as unknown as { scene_id: string; first: string; second: string | null; third: string | null }[]) {
      ballots[b.scene_id] = { first: b.first, ...(b.second ? { second: b.second } : {}), ...(b.third ? { third: b.third } : {}) };
    }
    const body: AdminExport = { exportedAt: Date.now(), seq: currentSeq(), voteState: getVoteState(), scenes, svgs, ballots };
    const date = new Date().toISOString().slice(0, 10);
    res
      .set('Content-Disposition', `attachment; filename=christmas-wall-${date}.json`)
      .set('Cache-Control', 'no-store')
      .json(body);
  });
}
