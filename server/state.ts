// Small shared server state: vote state, editor presence, scene-key checks.
import { timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { HEADER_SCENE_KEY } from '@shared';
import type { Layer, VoteState } from '@shared';
import { db, getSetting, putSetting } from './db';

// ---------- vote state (the voting step owns the admin route that changes it) ----------

export function getVoteState(): VoteState {
  const v = getSetting('vote_state');
  return v === 'open' || v === 'revealed' ? v : 'closed';
}
export function setVoteState(state: VoteState): void {
  putSetting('vote_state', state);
}
/** Editing is paused unless voting is closed. */
export function editingOpen(): boolean {
  return getVoteState() === 'closed';
}

// ---------- editor presence (best effort, in memory) ----------

const PRESENCE_MS = 30_000;
const MAX_EDITORS_TRACKED = 50;
const presence = new Map<string, Map<string, number>>();

/** Remember that the device with `X-Client-Id` is looking at / editing this scene right now. */
export function touchEditor(sceneId: string, req: Request): void {
  const cid = req.get('X-Client-Id');
  if (!cid || cid.length > 64) return;
  let m = presence.get(sceneId);
  if (!m) presence.set(sceneId, (m = new Map()));
  // A script with a new X-Client-Id per request must not grow the map without bound (or fake 1000 editors).
  const now = Date.now();
  if (m.size >= MAX_EDITORS_TRACKED && !m.has(cid)) {
    for (const [k, at] of m) if (at < now - PRESENCE_MS) m.delete(k);
    if (m.size >= MAX_EDITORS_TRACKED) return;
  }
  m.set(cid, now);
}

/** Number of devices that polled the scene in the last 30 s. */
export function countEditors(sceneId: string): number {
  const m = presence.get(sceneId);
  if (!m) return 0;
  const cutoff = Date.now() - PRESENCE_MS;
  for (const [cid, at] of m) if (at < cutoff) m.delete(cid);
  if (!m.size) presence.delete(sceneId);
  return m.size;
}

// ---------- the layer the user picked in the Layers tab (in memory) ----------

const pickedLayers = new Map<string, Layer>();

/** The layer the user picked in the editor's Layers tab, or null while they have not picked one. */
export function getPickedLayer(sceneId: string): Layer | null {
  return pickedLayers.get(sceneId) ?? null;
}
export function setPickedLayer(sceneId: string, layer: Layer | null): void {
  if (layer) pickedLayers.set(sceneId, layer);
  else pickedLayers.delete(sceneId);
}

/** Forget in-memory per-scene state (a scene was removed). */
export function forgetSceneState(sceneId: string): void {
  presence.delete(sceneId);
  pickedLayers.delete(sceneId);
}

// ---------- scene key auth ----------

const keyOf = db.prepare(`SELECT key FROM scenes WHERE id = ?`);

export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

/** 'ok' if `X-Scene-Key` matches the scene's key, 'unknown' if the scene does not exist, else 'forbidden'. */
export function checkSceneKey(sceneId: string, req: Request): 'ok' | 'unknown' | 'forbidden' {
  const row = keyOf.get(sceneId) as { key: string } | undefined;
  if (!row) return 'unknown';
  const given = req.get(HEADER_SCENE_KEY);
  return given && safeEqual(given, row.key) ? 'ok' : 'forbidden';
}

/** Express middleware for routes with an `:id` scene param. 404 unknown scene, 403 wrong or missing key. */
export function requireSceneKey(req: Request, res: Response, next: NextFunction): void {
  const r = checkSceneKey(String(req.params.id), req);
  if (r === 'unknown') {
    res.status(404).json({ error: 'not_found' });
  } else if (r === 'forbidden') {
    res.status(403).json({ error: 'forbidden', message: 'Missing or wrong scene key' });
  } else {
    next();
  }
}
