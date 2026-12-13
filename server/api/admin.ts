// Admin: PIN login with a persisted session cookie, hide/unhide (TECH-PLAN §6, §9).
// The voting step adds /api/admin/vote and /api/admin/results to this file's neighbours using `requireAdmin`.
import { createHash, randomBytes } from 'node:crypto';
import type { Express, NextFunction, Request, Response } from 'express';
import { ADMIN_PIN_LOCK_MS, ADMIN_PIN_MAX_TRIES, AdminHideRequestSchema, AdminLoginRequestSchema } from '@shared';
import type { AdminLoginResponse, AdminMeResponse } from '@shared';
import { ADMIN_PIN } from '../config';
import { db, getSetting, nextSeq, putSetting, transaction } from '../db';
import { getScene } from '../ops';
import { safeEqual } from '../state';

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
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return undefined;
}

export function isAdmin(req: Request): boolean {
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

// 5 wrong PINs in total (not per IP: everyone shares the venue NAT) lock the form for 60 s.
let failures = 0;
let lockedUntil = 0;

const setHidden = db.prepare(`UPDATE scenes SET hidden = ?, rev = ? WHERE id = ?`);

export function register(app: Express): void {
  app.post('/api/admin/login', (req, res) => {
    const now = Date.now();
    if (now < lockedUntil) {
      const body: AdminLoginResponse = { ok: false, retryAfterMs: lockedUntil - now };
      res.set('Retry-After', String(Math.ceil((lockedUntil - now) / 1000))).status(429).json(body);
      return;
    }
    const parsed = AdminLoginRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'bad_request' });
      return;
    }
    if (!safeEqual(hash(parsed.data.pin), hash(ADMIN_PIN))) {
      if (++failures >= ADMIN_PIN_MAX_TRIES) {
        failures = 0;
        lockedUntil = now + ADMIN_PIN_LOCK_MS;
      }
      const body: AdminLoginResponse = { ok: false, ...(lockedUntil > now ? { retryAfterMs: lockedUntil - now } : {}) };
      res.status(401).json(body);
      return;
    }
    failures = 0;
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
    const body: AdminMeResponse = { admin: isAdmin(req) };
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
}
