// Shared limits and small pure helpers. Used by server, web and MCP (docs/spec/architecture.md).

/** Virtual stage, origin top-left. Item x,y is the item's centre. */
export const STAGE_W = 1920;
export const STAGE_H = 1080;

export const MAX_ITEMS_PER_SCENE = 300;
/** Item tilt (`tiltX`, `tiltY`, degrees): at most this far either way, so a tilted item never turns edge-on. */
export const MAX_TILT = 70;
export const MAX_SVG_BYTES = 150 * 1024;
export const MAX_SVG_ELEMENTS = 5000;
export const MAX_SVG_BYTES_PER_SCENE = 3 * 1024 * 1024;
/** Total size of the stored `data` JSON of all live items of a scene (svg markup is counted separately above). */
export const MAX_SCENE_DATA_BYTES = 1.5 * 1024 * 1024;
/** Old tombstones (and their svg rows) are purged after this long; until then they count against the budgets. */
export const TOMBSTONE_PURGE_MS = 10 * 60_000;
/** Live + deleted item rows a scene may ever create (put/delete loops cannot grow the DB without bound). */
export const MAX_ITEM_ROWS_PER_SCENE = 2000;
export const MAX_IMAGE_SRC_CHARS = 300_000;
export const MAX_CODE_BYTES = 20 * 1024;
export const MAX_TIXY_EXPR_CHARS = 500;
/** Request body limit (express.json limit string is '1mb'). */
export const MAX_BODY = 1024 * 1024;
export const MAX_OPS_PER_REQUEST = 100;
/** Per scene, never per IP (the whole meetup is behind one NAT). */
export const OPS_PER_SECOND = 30;

/** Points of one brush / lights item, or of one stroke of a sketch. */
export const MAX_POINTS_PER_STROKE = 2000;
/** Sketch: `points` + all `strokes` together (the first stroke is stored twice). */
export const MAX_POINTS_PER_SKETCH = 4000;
/** Strokes in one magic-pen sketch (more strokes start a new sketch). */
export const MAX_STROKES_PER_SKETCH = 40;
export const MAX_ID_CHARS = 64;
/** Item ids, sticker ids and op ids: url-safe only (nanoid's alphabet). */
export const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
/** Whole-wall caps (docs/spec/architecture.md): total scenes, and creation of NEW scenes (token bucket, joins of existing nicknames are free). */
export const MAX_SCENES = 400;
export const JOIN_NEW_PER_MINUTE = 30;
export const JOIN_NEW_BURST = 60;
/** Status endpoint: at most this many changes per item per window. */
export const STATUS_CHANGES_PER_WINDOW = 2;
export const STATUS_WINDOW_MS = 5000;
export const MAX_NAME_CHARS = 60;
export const MAX_STATUS_CHARS = 200;
/** Description (`hint`) of a magic-pen sketch, written for the user's AI agent. */
export const MAX_SKETCH_HINT_CHARS = 1500;
/** What the user types for the built-in AI ("Text" tab of Tixy / Code, the description of a sketch). */
export const MAX_AI_PROMPT_CHARS = MAX_SKETCH_HINT_CHARS;
/** Defaults of AI_MAX_PER_SCENE, AI_MAX_TOTAL and AI_MAX_PARALLEL (server/config.ts). */
export const AI_DEFAULT_PER_SCENE = 50;
export const AI_DEFAULT_TOTAL = 1000;
export const AI_DEFAULT_PARALLEL = 8;
/** Generations of one scene running at the same time (a team shares a scene). */
export const AI_PARALLEL_PER_SCENE = 3;
/** The server gives up on the AI service after this long. */
export const AI_TIMEOUT_MS = 180_000;
/** How long a finished generation waits for the phone to fetch it. */
export const AI_JOB_TTL_MS = 15 * 60_000;
export const AI_POLL_MS = 1500;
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

/** The identity of a scene: lower-case, trimmed, spaces collapsed. */
export function nameKey(nickname: string): string {
  return cleanNickname(nickname).toLowerCase();
}

// Polling and saving (docs/spec/architecture.md)
export const EDITOR_POLL_MS = 2000;
export const WALL_POLL_MS = 3000;
export const FLUSH_DEBOUNCE_MS = 2000;
/** "Updated" glow and badge on the wall. */
export const WALL_UPDATED_GLOW_MS = 20_000;
/** An agent counts as connected if it called a tool within this time. */
export const AGENT_CONNECTED_MS = 60_000;
/** Auto-tour: seconds per scene. */
export const TOUR_SCENE_MS = 8000;

// Sandbox budgets (docs/spec/architecture.md)
export const SANDBOX = {
  maxCanvasW: 960,
  maxCanvasH: 540,
  /** Average frame time above which an item is throttled to THROTTLED_FPS. */
  throttleAvgMs: 8,
  throttledFps: 15,
  /** Frame time above which an item is paused ("paused: too slow"). */
  pauseMs: 25,
  /** One worker serves many items: after this much drawing in one frame tick the rest waits for the next tick. */
  tickBudgetMs: 12,
  /** No heartbeat for this long = endless loop, terminate the worker. */
  watchdogMs: 1000,
  /** Wall grid view runs code/tixy at this fps. */
  gridFps: 10,
  /** Globals deleted in the worker before user code is compiled. */
  blockedGlobals: ['fetch', 'XMLHttpRequest', 'WebSocket', 'importScripts', 'EventSource', 'indexedDB', 'caches'],
} as const;

/** Wrong tries per IP before that IP is locked out for ADMIN_PIN_LOCK_MS. */
export const ADMIN_PIN_MAX_TRIES = 5;
export const ADMIN_PIN_LOCK_MS = 60_000;
/** Safety net behind the shared venue NAT: this many wrong tries from anyone within the window locks everyone out
 *  (except holders of a valid admin cookie) for ADMIN_PIN_LOCK_MS. */
export const ADMIN_PIN_GLOBAL_MAX_TRIES = 50;
export const ADMIN_PIN_GLOBAL_WINDOW_MS = 10 * 60_000;

/** USER_PIN (server/config.ts): what people type to join when they did not scan the QR code. */
export const USER_PIN_RE = /^\d{8}$/;
/** Wrong user PINs per minute, from one IP (the venue is one) and from everyone, before PIN checks pause. */
export const USER_PIN_MAX_TRIES_PER_IP = 30;
export const USER_PIN_MAX_TRIES = 60;
export const USER_PIN_WINDOW_MS = 60_000;

export const SCENE_KEY_LENGTH = 16;
export const HEADER_SCENE_KEY = 'X-Scene-Key';

/** Clamp helper used by anchors and the editor. */
export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}
