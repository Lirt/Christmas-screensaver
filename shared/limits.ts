// Shared limits and small pure helpers. Used by server, web and MCP (TECH-PLAN §5, §8, §9).

/** Virtual stage, origin top-left. Item x,y is the item's centre. */
export const STAGE_W = 1920;
export const STAGE_H = 1080;

export const MAX_ITEMS_PER_SCENE = 300;
export const MAX_SVG_BYTES = 150 * 1024;
export const MAX_SVG_ELEMENTS = 5000;
export const MAX_SVG_BYTES_PER_SCENE = 3 * 1024 * 1024;
export const MAX_CODE_BYTES = 20 * 1024;
export const MAX_TIXY_EXPR_CHARS = 500;
/** Request body limit (express.json limit string is '1mb'). */
export const MAX_BODY = 1024 * 1024;
export const MAX_OPS_PER_REQUEST = 100;
/** Per scene, never per IP (the whole meetup is behind one NAT). */
export const OPS_PER_SECOND = 30;

export const MAX_POINTS_PER_STROKE = 2000;
/** Strokes in one magic-pen sketch (more strokes start a new sketch). */
export const MAX_STROKES_PER_SKETCH = 40;
export const MAX_ID_CHARS = 64;
export const MAX_NAME_CHARS = 60;
export const MAX_STATUS_CHARS = 200;
export const MAX_ITEM_SIZE = 4000;
export const MAX_EFFECTS = 6;

// Nickname: 2-16 chars: unicode letters, digits, space and - _ . &
export const NICKNAME_MIN = 2;
export const NICKNAME_MAX = 16;
export const NICKNAME_RE = /^[\p{L}\p{N} \-_.&]{2,16}$/u;

/** Trim and collapse inner whitespace. This is what is stored as `nickname` the first time. */
export function cleanNickname(nickname: string): string {
  return nickname.trim().replace(/\s+/g, ' ');
}

/** Validates the cleaned nickname (2-16 chars, allowed characters). */
export function isValidNickname(nickname: string): boolean {
  const n = cleanNickname(nickname);
  return NICKNAME_RE.test(n);
}

/** The identity of a scene: lower-case, trimmed, spaces collapsed. */
export function nameKey(nickname: string): string {
  return cleanNickname(nickname).toLowerCase();
}

// Polling and saving (TECH-PLAN §5)
export const EDITOR_POLL_MS = 2000;
export const WALL_POLL_MS = 3000;
export const FLUSH_DEBOUNCE_MS = 2000;
/** "Updated" glow and badge on the wall. */
export const WALL_UPDATED_GLOW_MS = 20_000;
/** An agent counts as connected if it called a tool within this time. */
export const AGENT_CONNECTED_MS = 60_000;
/** Auto-tour: seconds per scene. */
export const TOUR_SCENE_MS = 8000;

// Sandbox budgets (TECH-PLAN §8)
export const SANDBOX = {
  maxCanvasW: 960,
  maxCanvasH: 540,
  /** Average frame time above which an item is throttled to THROTTLED_FPS. */
  throttleAvgMs: 8,
  throttledFps: 15,
  /** Frame time above which an item is paused ("paused: too slow"). */
  pauseMs: 25,
  /** No heartbeat for this long = endless loop, terminate the worker. */
  watchdogMs: 1000,
  /** Wall grid view runs code/tixy at this fps. */
  gridFps: 10,
  /** Globals deleted in the worker before user code is compiled. */
  blockedGlobals: ['fetch', 'XMLHttpRequest', 'WebSocket', 'importScripts', 'EventSource', 'indexedDB', 'caches'],
} as const;

export const ADMIN_PIN_LENGTH = 4;
export const ADMIN_PIN_MAX_TRIES = 5;
export const ADMIN_PIN_LOCK_MS = 60_000;

export const SCENE_KEY_LENGTH = 16;
export const HEADER_SCENE_KEY = 'X-Scene-Key';

/** Clamp helper used by anchors and the editor. */
export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}
