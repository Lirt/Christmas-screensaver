// The contract between server, web and MCP. Mirrors docs/spec/architecture.md.

// ---------- Layers and effects ----------

/** Drawing order, back to front: sky is drawn first. */
export const LAYERS = ['sky', 'back', 'middle', 'front'] as const;
export type Layer = (typeof LAYERS)[number];

export const EFFECTS = ['sway', 'bob', 'spin', 'blink', 'glow', 'pulse'] as const;
export type Effect = (typeof EFFECTS)[number];

export const BRUSHES = ['snow', 'grass', 'neon', 'garland', 'poop', 'ice', 'sand', 'gravel', 'rock'] as const;
export type BrushName = (typeof BRUSHES)[number];
/** Looks of a `lights` item: the classic string with sockets (default), cable-less fairy lights, dense LED points. */
export const LIGHT_STYLES = ['string', 'fairy', 'led'] as const;
export type LightStyle = (typeof LIGHT_STYLES)[number];

export const TIXY_SHAPES = ['dot', 'square', 'star', 'flake', 'bulb'] as const;
export type TixyShape = (typeof TIXY_SHAPES)[number];

export const ITEM_KINDS = ['sticker', 'svg', 'brush', 'lights', 'sketch', 'code', 'tixy', 'image'] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

// ---------- Items ----------

/** A point inside an item's box, in stage px, relative to the box's top-left corner. */
export type Point = [number, number];

/** Fields shared by every item. x,y is the CENTRE of the item; w,h its size; rot in degrees. */
export interface ItemBase {
  id: string;
  layer: Layer;
  /** Order inside the layer (higher is in front). */
  z: number;
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
  flip: boolean;
  /**
   * 3D lean, degrees, -MAX_TILT..MAX_TILT (absent = 0 = flat, exactly as without it). tiltX turns the item around its
   * horizontal centre line: positive tips the top edge back (away from the viewer), like a sign leaning back.
   * tiltY turns it around its vertical centre line: positive swings the right edge back, like a door opening.
   * Drawn with perspective (the far edge gets smaller), around the item's centre, before `rot` (which stays a turn in
   * the picture plane) and after `flip` (which only mirrors the picture). docs/spec/architecture.md "Item tilt".
   */
  tiltX?: number;
  tiltY?: number;
  effects: Effect[];
  /** code/tixy runtime status: 'ok' | 'error: ...' | 'paused: ...'. */
  status?: string | null;
  /** Set by the server (global seq of last change). Clients may omit it on put. */
  rev?: number;
}

export interface StickerData { sticker: string }
/**
 * The markup lives in the `svgs` table and is served (sanitised) at /svg/:itemId/:svgRev.svg.
 *
 * `svg` is a TRANSIENT, write-only field. A client or MCP tool that wants to create or change the picture sends
 * the raw markup in `data.svg` (with any `svgRev`, e.g. 0) on a `put`, or in a `patch`'s `data`. The server
 * sanitises it, stores it under a new rev, sets `svgRev` itself and strips `svg` before storing `data`.
 * Items read back from the server never contain `svg`. A put/patch without `svg` keeps the existing picture
 * (a new svg item without markup is rejected).
 */
export interface SvgData { name: string; svgRev: number; svg?: string }
/**
 * Drawn kinds (brush, lights, sketch): `points` are measured in a box of size `box` ([w, h], stage px, top-left
 * origin). When `box` is missing it is the item's own w,h. Resizing an item only changes w,h, so the drawing scales
 * (uniformly, centred) without rewriting the points.
 */
export interface BrushData { brush: BrushName; color: string; size: number; points: Point[]; box?: [number, number] }
export interface LightsData { points: Point[]; colors: string[]; twinkle: boolean; style?: LightStyle; box?: [number, number] }
/**
 * Magic-pen sketch. `strokes` holds every stroke (multi-stroke sketches); `points` is the first stroke (or empty), kept
 * for older clients and agents. Renderers use `strokes` when present, else `points`.
 */
export interface SketchData { points: Point[]; strokes?: Point[][]; hint?: string; box?: [number, number] }
export interface CodeData { name: string; code: string }
export interface TixyData {
  name: string;
  expr: string;
  cols: number;
  rows: number;
  shape: TixyShape;
  /** [positive colour, negative colour] */
  colors: [string, string];
}
/** Could: uploaded PNG/JPG/GIF as a data URL or served path. */
export interface ImageData { src: string; name?: string }

export type StickerItem = ItemBase & { kind: 'sticker'; data: StickerData };
export type SvgItem = ItemBase & { kind: 'svg'; data: SvgData };
export type BrushItem = ItemBase & { kind: 'brush'; data: BrushData };
export type LightsItem = ItemBase & { kind: 'lights'; data: LightsData };
export type SketchItem = ItemBase & { kind: 'sketch'; data: SketchData };
export type CodeItem = ItemBase & { kind: 'code'; data: CodeData };
export type TixyItem = ItemBase & { kind: 'tixy'; data: TixyData };
export type ImageItem = ItemBase & { kind: 'image'; data: ImageData };

export type Item =
  | StickerItem
  | SvgItem
  | BrushItem
  | LightsItem
  | SketchItem
  | CodeItem
  | TixyItem
  | ImageItem;

export type ItemDataByKind = {
  sticker: StickerData;
  svg: SvgData;
  brush: BrushData;
  lights: LightsData;
  sketch: SketchData;
  code: CodeData;
  tixy: TixyData;
  image: ImageData;
};

// ---------- Ops (docs/spec/architecture.md) ----------

/** Fields a patch may change. `id` and `kind` can never change. `data` is replaced as a whole. */
export type ItemPatch = Partial<Omit<ItemBase, 'id'>> & { data?: Item['data'] };

export type Op =
  | { opId: string; type: 'put'; item: Item }
  | { opId: string; type: 'patch'; id: string; fields: ItemPatch }
  | { opId: string; type: 'delete'; id: string };

export interface OpResult {
  opId: string;
  ok: boolean;
  /** Machine-readable-ish reason when ok is false (e.g. 'deleted', 'too_many_items', 'invalid: ...'). */
  error?: string;
  /** For svg puts/patches that carried markup: the rev the sanitised markup was stored under. */
  svgRev?: number;
  /** Sanitiser notes (things that were dropped), if any. */
  warnings?: string[];
}

export interface OpsRequest { ops: Op[] }
export interface OpsResponse { rev: number; results: OpResult[] }

// ---------- Scenes ----------

export type VoteState = 'closed' | 'open' | 'revealed';

/** What clients see. Never contains the secret key. */
export interface Scene {
  id: string;
  nickname: string;
  /** null until a base scene is picked. */
  baseId: string | null;
  hidden: boolean;
  rev: number;
  /** ms epoch of the last MCP call, or null. */
  agentAt: number | null;
  createdAt: number;
}

// ---------- API payloads (docs/spec/architecture.md) ----------

export interface ApiError { error: string; message?: string }

export interface HealthResponse { ok: true; seq: number }

/** GET /api/join: what the join screen must ask for. */
export interface JoinInfoResponse { pinRequired: boolean }
/** `pin`: the 8-digit user PIN, only when the server was started with USER_PIN (401 pin_required / wrong_pin). */
export interface JoinRequest { nickname: string; pin?: string }
export interface JoinResponse {
  scene: Scene;
  /** Secret scene key: send as X-Scene-Key; MCP URL is /mcp/<key>. */
  key: string;
  isNew: boolean;
  /** Number of devices/people known to be editing this scene (best effort). */
  editors: number;
}

export interface SetBaseRequest { baseId: string }
export interface SetBaseResponse { scene: Scene }

export interface ScenePollResponse {
  scene: Scene;
  /** Items changed since `since` (non-deleted). */
  items: Item[];
  /** Ids of items deleted since `since`. */
  deleted: string[];
  rev: number;
  voteState: VoteState;
  ai: AiInfo;
}

// ---------- Built-in AI (docs/spec/architecture.md "Built-in AI") ----------

/** none = no AI service configured on this server, off = switched off by the admin. */
export type AiState = 'none' | 'off' | 'on';
/** `left`: how many generations this scene may still start. */
export interface AiInfo { state: AiState; left: number }

export interface AiTixy { expr: string; cols: number; rows: number; shape: TixyShape; colors: [string, string] }

/** POST /api/scenes/:id/ai. `current` = the thing to change ("make it blue"), `problem` = its runtime error. */
export type AiRequest =
  | { kind: 'svg'; prompt: string; sketch: { w: number; h: number; data: SketchData } }
  | { kind: 'code'; prompt: string; box: { w: number; h: number }; current?: { code: string; problem?: string } }
  | { kind: 'tixy'; prompt: string; current?: AiTixy & { problem?: string } };

export type AiResult =
  | { kind: 'svg'; svg: string }
  | { kind: 'code'; code: string }
  | ({ kind: 'tixy' } & AiTixy);

export interface AiStartResponse { jobId: string; ai: AiInfo }
/** GET /api/scenes/:id/ai/:jobId. `error` is a sentence for the user. */
export type AiJobResponse =
  | { status: 'running' }
  | { status: 'done'; result: AiResult }
  | { status: 'error'; error: string };

/** GET / POST /api/admin/ai. */
export interface AdminAiResponse { state: AiState; used: number; max: number }

export interface ItemStatusRequest { status: string | null }

export interface WallScene { scene: Scene; items: Item[] }
export interface WallPollResponse {
  seq: number;
  /** Changed scenes with ALL their current items. Hidden scenes are included with hidden=true. */
  scenes: WallScene[];
  voteState: VoteState;
  /** Ids of every scene that exists now: the wall drops cached scenes that are not listed (removed by the admin). */
  sceneIds: string[];
  publicUrl: string;
  /** Joining needs the user PIN (the PIN itself only goes to the admin: AdminMeResponse). */
  pinRequired: boolean;
  /** Number of ballots cast, so the wall can show it while voting is open. */
  ballotCount?: number;
}

// ---------- Voting ----------

export interface Ballot { first: string; second?: string; third?: string }

export interface VoteCandidate {
  sceneId: string;
  nickname: string;
  baseId: string;
  /** Scene rev: the client refetches items (`?items=1`) when it changes. */
  rev: number;
  /** Only with `GET /api/vote?items=1`, so the 3 s poll stays tiny. */
  items?: Item[];
}

export interface VoteInfo {
  state: VoteState;
  /** Visible (non-hidden) scenes. Empty unless state is 'open' or 'revealed'. */
  candidates: VoteCandidate[];
  /** This scene's ballot (by X-Scene-Key), if any. */
  ownBallot: Ballot | null;
  ballotCount: number;
  /** Number of scenes (teams) that exist, hidden ones included: "23 of 31 ballots in". */
  sceneCount: number;
}

export interface ResultRow {
  sceneId: string;
  nickname: string;
  /** 3 for 1st, 2 for 2nd, 1 for 3rd. */
  points: number;
  firsts: number;
  seconds: number;
  thirds: number;
  /** 1-based; tied rows share a place. */
  place: number;
}
export interface ResultsResponse {
  state: VoteState;
  ballotCount: number;
  rows: ResultRow[];
}

// ---------- Admin ----------

export interface AdminLoginRequest { pin: string }
export interface AdminLoginResponse { ok: boolean; retryAfterMs?: number }
export interface AdminHideRequest { hidden: boolean }
export interface AdminVoteRequest { state: VoteState }
export interface AdminVoteResponse { state: VoteState }
/** GET /api/admin/me: used by the wall to know whether to show the PIN screen. */
export interface AdminMeResponse {
  admin: boolean;
  /** The user PIN for the QR code: only for a logged-in admin, only when the server has one. */
  userPin?: string;
}
/** GET /api/admin/export (admin cookie): everything, as a downloadable JSON. Scene keys are never included. */
export interface AdminExport {
  exportedAt: number;
  seq: number;
  voteState: VoteState;
  /** All scenes incl. hidden ones, with live items. */
  scenes: WallScene[];
  /** Markup of svg items (latest rev), keyed by item id. Also inlined as `data.svg` in the exported items. */
  svgs: Record<string, string>;
  /** sceneId -> ballot. */
  ballots: Record<string, Ballot>;
}
