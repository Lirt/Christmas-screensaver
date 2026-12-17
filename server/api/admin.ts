// Admin: PIN login with a persisted session cookie, hide/unhide (docs/spec/architecture.md).
// The voting step adds /api/admin/vote and /api/admin/results to this file's neighbours using `requireAdmin`.
import { createHash, randomBytes } from 'node:crypto';
import type { Express, NextFunction, Request, Response } from 'express';
import {
  ADMIN_PIN_GLOBAL_MAX_TRIES,
  ADMIN_PIN_GLOBAL_WINDOW_MS,
  ADMIN_PIN_LOCK_MS,
  ADMIN_PIN_MAX_TRIES,
  AdminHideRequestSchema,
  AdminLoginRequestSchema,
} from '@shared';
import type { AdminLoginResponse, AdminMeResponse } from '@shared';
import { ADMIN_PIN, USER_PIN } from '../config';
import { db, getSetting, nextSeq, putSetting, transaction } from '../db';
import { getScene } from '../ops';
import { forgetSceneState, safeEqual } from '../state';

const COOKIE = 'xmas_admin';
const SESSION_MS = 3 * 24 * 3600 * 1000;
const MAX_SESSIONS = 20;

// Sessions are kept as sha256(token) -> expiry in memory and in `settings`, so a restart does not log the wall out.
const sessions = new Map<string, number>();
try {
  for (const [h, exp] of JSON.parse(getSetting('admin_sessions') ?? '[]') as [string, number][]) {
    if (exp > Date.now()) sessions.set(h, exp);
  }
} catch {
  /* ignore a corrupt value */
}
const hash = (token: string) => createHash('sha256').update(token).digest('hex');
const saveSessions = () => putSetting('admin_sessions', JSON.stringify([...sessions]));

function readCookie(req: Request, name: string): string | undefined {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i <= 0 || part.slice(0, i).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(i + 1).trim());
    } catch {
      return undefined; // malformed %-escape: not our cookie (was a 500 with a stack trace in the log)
    }
  }
  return undefined;
}

function isAdmin(req: Request): boolean {
  const token = readCookie(req, COOKIE);
  if (!token) return false;
  const h = hash(token);
  const exp = sessions.get(h);
  if (exp === undefined) return false;
  if (exp < Date.now()) {
    sessions.delete(h);
    return false;
  }
  return true;
}

/** Express middleware: 401 unless the admin cookie is valid. */
export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (isAdmin(req)) next();
  else res.status(401).json({ error: 'unauthorized' });
}

// Lockout: 5 wrong PINs from one IP lock that IP for 60 s. Everyone at the meetup shares one NAT IP, so a second, much
// higher global limit (50 wrong tries in 10 min) is the real cap against an attacker with many IPs (an IPv6 /64 is
// plenty). The global window slides and is NOT cleared by a lock: once it holds 50 failures, every further wrong try
// locks everyone for another 60 s, so at most ~60 PINs per 10 min get checked (~0.15 % of the 6-digit space in a 4 h
// evening). A request with a valid admin cookie is never blocked by either.
const perIp = new Map<string, { fails: number; lockedUntil: number }>();
let globalFails: number[] = [];
let globalLockedUntil = 0;

function lockedFor(ip: string, now: number): number {
  return Math.max(perIp.get(ip)?.lockedUntil ?? 0, globalLockedUntil) - now;
}

function recordFailure(ip: string, now: number): void {
  if (perIp.size > 500) for (const [k, v] of perIp) if (v.lockedUntil < now) perIp.delete(k);
  const e = perIp.get(ip) ?? { fails: 0, lockedUntil: 0 };
  if (++e.fails >= ADMIN_PIN_MAX_TRIES) {
    e.fails = 0;
    e.lockedUntil = now + ADMIN_PIN_LOCK_MS;
  }
  perIp.set(ip, e);
  globalFails = globalFails.filter((t) => now - t < ADMIN_PIN_GLOBAL_WINDOW_MS);
  globalFails.push(now);
  if (globalFails.length >= ADMIN_PIN_GLOBAL_MAX_TRIES) globalLockedUntil = now + ADMIN_PIN_LOCK_MS;
}

const setHidden = db.prepare(`UPDATE scenes SET hidden = ?, rev = ? WHERE id = ?`);

// Removing a scene for good: everything that belongs to it goes (the scene row also frees its nickname and its key).
const delSvgs = db.prepare(`DELETE FROM svgs WHERE item_id IN (SELECT id FROM items WHERE scene_id = ?)`);
const delItems = db.prepare(`DELETE FROM items WHERE scene_id = ?`);
const delOwnBallot = db.prepare(`DELETE FROM ballots WHERE scene_id = ?`);
const ballotsPicking = db.prepare(`SELECT * FROM ballots WHERE first = ? OR second = ? OR third = ?`);
const delBallot = db.prepare(`DELETE FROM ballots WHERE scene_id = ?`);
const setBallot = db.prepare(`UPDATE ballots SET first = ?, second = ?, third = ? WHERE scene_id = ?`);
const delScene = db.prepare(`DELETE FROM scenes WHERE id = ?`);
const delAiUsage = db.prepare(`DELETE FROM ai_usage WHERE scene_id = ?`);

interface BallotRow { scene_id: string; first: string; second: string | null; third: string | null }

/** Deletes the scene, its items and svgs, its own ballot, and its picks on other ballots (the picks below move up). */
function removeScene(id: string): void {
  transaction(() => {
    delSvgs.run(id);
    delItems.run(id);
    delOwnBallot.run(id);
    for (const b of ballotsPicking.all(id, id, id) as unknown as BallotRow[]) {
      const picks = [b.first, b.second, b.third].filter((x): x is string => !!x && x !== id);
      if (picks.length === 0) delBallot.run(b.scene_id);
      else setBallot.run(picks[0], picks[1] ?? null, picks[2] ?? null, b.scene_id);
    }
    delScene.run(id);
    delAiUsage.run(id); // the count over all scenes stays
    nextSeq(); // the wall poll always lists the live scene ids, so the bump is just for pollers that watch seq
  });
  forgetSceneState(id);
}

export function register(app: Express): void {
  app.post('/api/admin/login', (req, res) => {
    const now = Date.now();
    if (isAdmin(req)) {
      // Already logged in (valid cookie): never blocked, no PIN needed.
      const body: AdminLoginResponse = { ok: true };
      res.json(body);
      return;
    }
    if (ADMIN_PIN === null) {
      res.status(503).json({ error: 'admin_not_configured', message: 'ADMIN_PIN not configured' });
      return;
    }
    const ip = req.ip ?? 'unknown';
    const wait = lockedFor(ip, now);
    if (wait > 0) {
      const body: AdminLoginResponse = { ok: false, retryAfterMs: wait };
      res.set('Retry-After', String(Math.ceil(wait / 1000))).status(429).json(body);
      return;
    }
    const parsed = AdminLoginRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'bad_request' });
      return;
    }
    if (!safeEqual(hash(parsed.data.pin), hash(ADMIN_PIN))) {
      recordFailure(ip, now);
      const left = lockedFor(ip, now);
      const body: AdminLoginResponse = { ok: false, ...(left > 0 ? { retryAfterMs: left } : {}) };
      res.status(401).json(body);
      return;
    }
    perIp.delete(ip);
    const token = randomBytes(24).toString('base64url');
    for (const [h, exp] of sessions) if (exp < now) sessions.delete(h);
    while (sessions.size >= MAX_SESSIONS) sessions.delete(sessions.keys().next().value as string);
    sessions.set(hash(token), now + SESSION_MS);
    saveSessions();
    res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'strict', secure: req.secure, path: '/', maxAge: SESSION_MS });
    const body: AdminLoginResponse = { ok: true };
    res.json(body);
  });

  app.get('/api/admin/me', (req, res) => {
    const admin = isAdmin(req);
    const body: AdminMeResponse = { admin, ...(admin && USER_PIN ? { userPin: USER_PIN } : {}) };
    res.set('Cache-Control', 'no-store').json(body);
  });

  app.post('/api/admin/logout', (req, res) => {
    const token = readCookie(req, COOKIE);
    if (token && sessions.delete(hash(token))) saveSessions();
    res.clearCookie(COOKIE, { path: '/' });
    res.json({ ok: true });
  });

  app.post('/api/admin/scenes/:id/hide', requireAdmin, (req, res) => {
    const parsed = AdminHideRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'bad_request' });
      return;
    }
    const id = String(req.params.id);
    if (!getScene(id)) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    transaction(() => setHidden.run(parsed.data.hidden ? 1 : 0, nextSeq(), id)); // new rev: the wall poll sees it
    res.json({ scene: getScene(id) });
  });

  // Permanent removal. The phone of the owner gets 404 on its next poll and goes back to the join screen.
  app.delete('/api/admin/scenes/:id', requireAdmin, (req, res) => {
    const id = String(req.params.id);
    if (!getScene(id)) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    removeScene(id);
    res.json({ ok: true });
  });
}
