// Typed fetch helpers for every endpoint in docs/spec/architecture.md.
import { nanoid } from 'nanoid';
import {
  HEADER_SCENE_KEY,
  type AdminAiResponse,
  type AdminExport,
  type AdminLoginResponse,
  type AdminMeResponse,
  type AdminVoteResponse,
  type AiJobResponse,
  type AiRequest,
  type AiStartResponse,
  type ApiError as ApiErrorBody,
  type Ballot,
  type JoinInfoResponse,
  type JoinResponse,
  type Layer,
  type Op,
  type OpsResponse,
  type ResultsResponse,
  type ScenePollResponse,
  type SetBaseResponse,
  type VoteInfo,
  type VoteState,
  type WallPollResponse,
} from '@shared';

/** Thrown by every helper. status 0 = network error (offline, DNS, CORS, aborted). */
export class ApiError extends Error {
  readonly status: number;
  readonly body: ApiErrorBody | unknown;
  constructor(status: number, body: unknown, message?: string) {
    const b = body as Partial<ApiErrorBody> | null;
    const fromBody = b && typeof b === 'object' ? b.message || b.error : undefined;
    super(message ?? fromBody ?? `HTTP ${status}`);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
  get isNetwork(): boolean {
    return this.status === 0;
  }
  /** Machine-readable `error` from the JSON body, if any. */
  get code(): string | undefined {
    const b = this.body as Partial<ApiErrorBody> | null;
    return b && typeof b === 'object' && typeof b.error === 'string' ? b.error : undefined;
  }
}

const CLIENT_ID_KEY = 'xmas.clientId';
let clientId: string | null = null;

/** Per-device id (localStorage), sent as X-Client-Id so the server can count editors. */
export function getClientId(): string {
  if (clientId) return clientId;
  try {
    clientId = localStorage.getItem(CLIENT_ID_KEY);
    if (!clientId) {
      clientId = nanoid();
      localStorage.setItem(CLIENT_ID_KEY, clientId);
    }
  } catch {
    clientId = clientId ?? nanoid();
  }
  return clientId;
}

interface ReqOpts {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  key?: string | null;
  signal?: AbortSignal;
}

/** Every request gives up after this long (a dead Wi-Fi never answers, and the sync loops must not hang on it). */
const REQUEST_TIMEOUT_MS = 15_000;

/**
 * A signal that aborts when the caller's `signal` does or after `ms`. Built by hand because AbortSignal.any /
 * AbortSignal.timeout are missing on older Safari. Call `done()` when the request is over.
 */
function withTimeout(signal: AbortSignal | undefined, ms: number): { signal: AbortSignal; timedOut: () => boolean; done: () => void } {
  const ctrl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    ctrl.abort();
  }, ms);
  const onAbort = () => ctrl.abort();
  if (signal) {
    if (signal.aborted) ctrl.abort();
    else signal.addEventListener('abort', onAbort, { once: true });
  }
  return {
    signal: ctrl.signal,
    timedOut: () => timedOut,
    done: () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    },
  };
}

async function request<T>(path: string, { method = 'GET', body, key, signal }: ReqOpts = {}): Promise<T> {
  const t = withTimeout(signal, REQUEST_TIMEOUT_MS);
  try {
    return await requestInner<T>(path, { method, body, key, signal: t.signal }, t.timedOut);
  } finally {
    t.done();
  }
}

async function requestInner<T>(
  path: string,
  { method, body, key, signal }: ReqOpts,
  timedOut: () => boolean,
): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json', 'X-Client-Id': getClientId() };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (key) headers[HEADER_SCENE_KEY] = key;
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
      cache: 'no-store',
      signal,
    });
  } catch (e) {
    throw new ApiError(0, null, timedOut() ? 'Request timed out' : e instanceof Error ? e.message : 'Network error');
  }
  let text = '';
  try {
    text = await res.text();
  } catch (e) {
    // The connection died (or we timed out) while the body was coming in: an ok response without its body is no answer.
    if (res.ok) throw new ApiError(0, null, timedOut() ? 'Request timed out' : e instanceof Error ? e.message : 'Network error');
  }
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!res.ok) throw new ApiError(res.status, data);
  return data as T;
}

const enc = encodeURIComponent;

export const api = {
  joinInfo: () => request<JoinInfoResponse>('/api/join'),
  /** 401 pin_required / wrong_pin when the server has a user PIN. */
  join: (nickname: string, pin?: string) => request<JoinResponse>('/api/join', { method: 'POST', body: { nickname, ...(pin ? { pin } : {}) } }),

  setBase: (sceneId: string, key: string, baseId: string) =>
    request<SetBaseResponse>(`/api/scenes/${enc(sceneId)}/base`, { method: 'POST', key, body: { baseId } }),

  pollScene: (sceneId: string, key: string, since: number, signal?: AbortSignal) =>
    request<ScenePollResponse>(`/api/scenes/${enc(sceneId)}?since=${since}`, { key, signal }),

  /** 423 while voting is open/revealed. */
  postOps: (sceneId: string, key: string, ops: Op[]) =>
    request<OpsResponse>(`/api/scenes/${enc(sceneId)}/ops`, { method: 'POST', key, body: { ops } }),

  /** Tells the server which layer the user picked in the Layers tab; the user's AI (MCP) uses it as its default. */
  setPickedLayer: (sceneId: string, key: string, layer: Layer | null) =>
    request<{ ok: boolean }>(`/api/scenes/${enc(sceneId)}/layer-pick`, { method: 'PUT', key, body: { layer } }),

  setItemStatus: (itemId: string, key: string, status: string | null) =>
    request<{ ok: boolean }>(`/api/items/${enc(itemId)}/status`, { method: 'POST', key, body: { status } }),

  /** Starts a generation of the built-in AI; poll aiJob for the result. */
  aiStart: (sceneId: string, key: string, req: AiRequest) =>
    request<AiStartResponse>(`/api/scenes/${enc(sceneId)}/ai`, { method: 'POST', key, body: req }),
  aiJob: (sceneId: string, key: string, jobId: string) => request<AiJobResponse>(`/api/scenes/${enc(sceneId)}/ai/${enc(jobId)}`, { key }),

  pollWall: (since: number, signal?: AbortSignal) => request<WallPollResponse>(`/api/wall?since=${since}`, { signal }),

  /** Vote state + candidates; with a key, also this scene's own ballot. `withItems` adds every candidate's items. */
  getVote: (key?: string | null, withItems = false) =>
    request<VoteInfo>(withItems ? '/api/vote?items=1' : '/api/vote', { key }),

  putBallot: (key: string, ballot: Ballot) =>
    request<Partial<VoteInfo> & { ok?: boolean }>('/api/vote/ballot', { method: 'PUT', key, body: ballot }),

  admin: {
    login: (pin: string) => request<AdminLoginResponse>('/api/admin/login', { method: 'POST', body: { pin } }),
    me: () => request<AdminMeResponse>('/api/admin/me'),
    hide: (sceneId: string, hidden: boolean) =>
      request<{ ok?: boolean }>(`/api/admin/scenes/${enc(sceneId)}/hide`, { method: 'POST', body: { hidden } }),
    /** Removes a scene for good (items, ballots, nickname, key). 404 = already gone. */
    removeScene: (sceneId: string) => request<{ ok: boolean }>(`/api/admin/scenes/${enc(sceneId)}`, { method: 'DELETE' }),
    vote: (state: VoteState) => request<AdminVoteResponse>('/api/admin/vote', { method: 'POST', body: { state } }),
    /** Clears every ballot (voting state is untouched). */
    voteReset: () => request<{ ok: boolean; ballotCount: number }>('/api/admin/vote/reset', { method: 'POST', body: {} }),
    results: () => request<ResultsResponse>('/api/admin/results'),
    /** The built-in AI: state and how many generations were used. */
    ai: () => request<AdminAiResponse>('/api/admin/ai'),
    setAi: (on: boolean) => request<AdminAiResponse>('/api/admin/ai', { method: 'POST', body: { on } }),
    exportAll: () => request<AdminExport>('/api/admin/export'),
  },
};
