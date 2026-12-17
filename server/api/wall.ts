// GET /api/wall?since=seq: the wall's poll (docs/spec/architecture.md). Public read, never includes scene keys.
import type { Express } from 'express';
import type { WallPollResponse } from '@shared';
import { USER_PIN } from '../config';
import { currentSeq, db } from '../db';
import { getSceneItems, rowToScene } from '../ops';
import { getVoteState } from '../state';
import { publicUrl } from '../util';

const changedScenes = db.prepare(`SELECT * FROM scenes WHERE rev > ? ORDER BY rev`);
const allSceneIds = db.prepare(`SELECT id FROM scenes`);
const ballotCount = db.prepare(`SELECT COUNT(*) AS n FROM ballots`);

export function register(app: Express): void {
  app.get('/api/wall', (req, res) => {
    const since = Math.max(0, Math.floor(Number(req.query.since) || 0));
    const seq = currentSeq(); // read first: anything written later is picked up by the next poll
    const rows = changedScenes.all(since) as unknown as Parameters<typeof rowToScene>[0][];
    const voteState = getVoteState();
    const body: WallPollResponse = {
      seq,
      sceneIds: (allSceneIds.all() as unknown as { id: string }[]).map((r) => r.id),
      // Hidden scenes come without items: the wall never draws them, and hiding a spam scene stops it costing bandwidth.
      scenes: rows.map((r) => ({ scene: rowToScene(r), items: r.hidden ? [] : getSceneItems(r.id) })),
      voteState,
      publicUrl: publicUrl(req),
      pinRequired: USER_PIN !== null,
      ...(voteState !== 'closed' ? { ballotCount: (ballotCount.get() as { n: number }).n } : {}),
    };
    res.set('Cache-Control', 'no-store').json(body);
  });
}
