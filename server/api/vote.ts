// Voting (TECH-PLAN §1, §6, §10): public vote info, one ballot per scene, and the admin state/results routes.
//
// Decisions:
// - A scene may cast a ballot only with a base and at least one live item (403 empty_scene).
// - Candidates = visible (not hidden) scenes that have a base. Hidden scenes may still vote.
// - Ballots are kept when voting closes or reopens (so an accidental close can be undone); only
//   POST /api/admin/vote/reset clears them. Every state change and reset bumps `seq`.
// - Any state change is allowed (closed -> open -> revealed, back to open, any -> closed): a live event needs forgiveness.
import type { Express } from 'express';
import type { Request } from 'express';
import { AdminVoteRequestSchema, BallotSchema, HEADER_SCENE_KEY } from '@shared';
import type { AdminVoteResponse, Ballot, ResultsResponse, VoteCandidate, VoteInfo } from '@shared';
import { db, nextSeq, transaction } from '../db';
import { getSceneByKey, getSceneItems } from '../ops';
import { getVoteState, setVoteState } from '../state';
import { scoreBallots } from '../vote-score';
import { requireAdmin } from './admin';

interface CandRow { id: string; nickname: string; base_id: string; rev: number }
interface BallotRow { scene_id: string; first: string; second: string | null; third: string | null }

const candidateRows = db.prepare(
  `SELECT id, nickname, base_id, rev FROM scenes WHERE hidden = 0 AND base_id IS NOT NULL ORDER BY nickname COLLATE NOCASE, id`,
);
const sceneTotal = db.prepare(`SELECT COUNT(*) AS n FROM scenes`);
const ballotTotal = db.prepare(`SELECT COUNT(*) AS n FROM ballots`);
const ballotOf = db.prepare(`SELECT * FROM ballots WHERE scene_id = ?`);
const allBallots = db.prepare(`SELECT * FROM ballots`);
const upsertBallot = db.prepare(
  `INSERT INTO ballots (scene_id, first, second, third, updated_at) VALUES (?, ?, ?, ?, ?)
   ON CONFLICT(scene_id) DO UPDATE SET first = excluded.first, second = excluded.second, third = excluded.third,
     updated_at = excluded.updated_at`,
);
const clearBallots = db.prepare(`DELETE FROM ballots`);

const count = (st: { get(): unknown }) => (st.get() as { n: number }).n;
const rowToBallot = (r: BallotRow): Ballot => ({
  first: r.first,
  ...(r.second ? { second: r.second } : {}),
  ...(r.third ? { third: r.third } : {}),
});

function candidates(): CandRow[] {
  return candidateRows.all() as unknown as CandRow[];
}

function ownBallotOf(req: Request): Ballot | null {
  const key = req.get(HEADER_SCENE_KEY);
  const scene = key ? getSceneByKey(key) : undefined;
  const row = scene ? (ballotOf.get(scene.id) as BallotRow | undefined) : undefined;
  return row ? rowToBallot(row) : null;
}

export function register(app: Express): void {
  // Public. `?items=1` adds every candidate's items (the phone asks for them once, then polls without).
  app.get('/api/vote', (req, res) => {
    const state = getVoteState();
    const withItems = req.query.items === '1';
    const list: VoteCandidate[] =
      state === 'closed'
        ? []
        : candidates().map((c) => ({
            sceneId: c.id,
            nickname: c.nickname,
            baseId: c.base_id,
            rev: c.rev,
            ...(withItems ? { items: getSceneItems(c.id) } : {}),
          }));
    const body: VoteInfo = {
      state,
      candidates: list,
      ownBallot: ownBallotOf(req),
      ballotCount: count(ballotTotal),
      sceneCount: count(sceneTotal),
    };
    res.set('Cache-Control', 'no-store').json(body);
  });

  app.put('/api/vote/ballot', (req, res) => {
    const key = req.get(HEADER_SCENE_KEY);
    const scene = key ? getSceneByKey(key) : undefined;
    if (!scene) {
      res.status(403).json({ error: 'forbidden', message: 'Missing or wrong scene key' });
      return;
    }
    if (getVoteState() !== 'open') {
      res.status(423).json({ error: 'not_open', message: 'Voting is not open' });
      return;
    }
    // Only scenes that took part (a base and at least one item) may vote, so a throwaway nickname cannot skew the result.
    if (!scene.baseId || getSceneItems(scene.id).length === 0) {
      res.status(403).json({ error: 'empty_scene', message: 'Add something to your scene to join the vote!' });
      return;
    }
    const parsed = BallotSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'bad_request', message: parsed.error.issues[0]?.message });
      return;
    }
    const { first, second, third } = parsed.data;
    if (third && !second) {
      res.status(400).json({ error: 'third_needs_second', message: 'Give a 2nd place before a 3rd' });
      return;
    }
    const picks = [first, second, third].filter((x): x is string => !!x);
    if (new Set(picks).size !== picks.length) {
      res.status(400).json({ error: 'duplicate', message: 'Pick each scene only once' });
      return;
    }
    if (picks.includes(scene.id)) {
      res.status(400).json({ error: 'own_scene', message: 'No voting for your own scene' });
      return;
    }
    const ok = new Set(candidates().map((c) => c.id));
    if (picks.some((id) => !ok.has(id))) {
      res.status(400).json({ error: 'not_a_candidate', message: 'That scene is not on the ballot' });
      return;
    }
    upsertBallot.run(scene.id, first, second ?? null, third ?? null, Date.now());
    const body: Partial<VoteInfo> & { ok: true } = {
      ok: true,
      state: 'open',
      ownBallot: { first, ...(second ? { second } : {}), ...(third ? { third } : {}) },
      ballotCount: count(ballotTotal),
    };
    res.json(body);
  });

  // ---------- admin ----------

  app.post('/api/admin/vote', requireAdmin, (req, res) => {
    const parsed = AdminVoteRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'bad_request' });
      return;
    }
    const { state } = parsed.data;
    if (state !== getVoteState()) {
      transaction(() => {
        setVoteState(state);
        nextSeq(); // pollers see the change; both polls also carry voteState
      });
    }
    const body: AdminVoteResponse = { state };
    res.json(body);
  });

  app.post('/api/admin/vote/reset', requireAdmin, (_req, res) => {
    transaction(() => {
      clearBallots.run();
      nextSeq();
    });
    res.json({ ok: true, ballotCount: 0 });
  });

  app.get('/api/admin/results', requireAdmin, (_req, res) => {
    const ballots = (allBallots.all() as unknown as BallotRow[]).map(rowToBallot);
    const body: ResultsResponse = {
      state: getVoteState(),
      ballotCount: ballots.length,
      rows: scoreBallots(
        candidates().map((c) => ({ sceneId: c.id, nickname: c.nickname })),
        ballots,
      ),
    };
    res.set('Cache-Control', 'no-store').json(body);
  });
}
