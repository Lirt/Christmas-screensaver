// The built-in AI (docs/spec/architecture.md "Built-in AI"): turns a sketch or a typed wish into an SVG, a draw()
// program or a tixy, with the AI service set in the environment (config.ts AI).
//
//   POST /api/scenes/:id/ai         start a generation -> 202 { jobId }  (an answer can take longer than a request may)
//   GET  /api/scenes/:id/ai/:jobId  running | done + result | error
//   GET / POST /api/admin/ai        the admin's switch and the count
//
// A generation never writes to the scene: the phone shows the result and adds it with a normal op. The model gets no
// tools and no secrets, and what it answers is cleaned (SVG) or compile-checked (code, tixy) like anything an agent sends.
import { createAnthropic } from '@ai-sdk/anthropic';
import { createOpenAI } from '@ai-sdk/openai';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { APICallError, generateText, type LanguageModel } from 'ai';
import type { Express, Response } from 'express';
import { nanoid } from 'nanoid';
import {
  AI_JOB_TTL_MS,
  AI_PARALLEL_PER_SCENE,
  AI_TIMEOUT_MS,
  AdminAiRequestSchema,
  AiRequestSchema,
  TixyDataSchema,
  extractCode,
  extractSvg,
  extractTixy,
} from '@shared';
import type { AdminAiResponse, AiInfo, AiJobResponse, AiRequest, AiResult, AiStartResponse, AiState } from '@shared';
import { buildAiPrompt } from './agent-text';
import { requireAdmin } from './api/admin';
import { checkCode, checkTixy } from './code-check';
import { AI, type AiConfig } from './config';
import { getBase } from './content';
import { db, getSetting, putSetting } from './db';
import { getScene } from './ops';
import { editingOpen, requireSceneKey } from './state';
import { sanitizeSvg } from './svg-sanitize';

// ---------- the AI service ----------

function createModel(c: AiConfig): LanguageModel {
  const opts = { apiKey: c.apiKey, ...(c.baseUrl ? { baseURL: c.baseUrl } : {}) };
  if (c.provider === 'anthropic') return createAnthropic(opts)(c.model);
  if (c.provider === 'openai') return createOpenAI(opts)(c.model);
  return createOpenAICompatible({ name: 'compatible', baseURL: c.baseUrl!, ...(c.apiKey ? { apiKey: c.apiKey } : {}) })(c.model);
}
const model = AI ? createModel(AI) : null;

// ---------- counting (kept in the database: a restart does not hand out new generations) ----------

const sceneUsed = db.prepare(`SELECT n FROM ai_usage WHERE scene_id = ?`);
const addSceneUsed = db.prepare(`INSERT INTO ai_usage (scene_id, n) VALUES (?, ?) ON CONFLICT(scene_id) DO UPDATE SET n = n + excluded.n`);
export const totalUsed = () => Number(getSetting('ai_total') ?? 0);

function count(sceneId: string, by: 1 | -1): void {
  addSceneUsed.run(sceneId, by);
  putSetting('ai_total', String(totalUsed() + by));
}

export function aiState(): AiState {
  if (!AI) return 'none';
  return getSetting('ai_off') === '1' ? 'off' : 'on';
}

/** What the scene poll tells the editor. */
export function aiInfo(sceneId: string): AiInfo {
  const state = aiState();
  if (!AI || state !== 'on') return { state, left: 0 };
  const used = (sceneUsed.get(sceneId) as { n: number } | undefined)?.n ?? 0;
  return { state, left: Math.max(0, Math.min(AI.maxPerScene - used, AI.maxTotal - totalUsed())) };
}

// ---------- answers ----------

/** An answer we cannot use. The message is for the user. */
class BadAnswer extends Error {}

const AGAIN = 'Try again, maybe with other words.';

/** The first {...} of the text as an object, or null. */
function jsonObject(text: string): Record<string, unknown> | null {
  const a = text.indexOf('{');
  const b = text.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try {
    const v = JSON.parse(text.slice(a, b + 1)) as unknown;
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** The model's text -> a checked result. Exported for the tests. */
export function readAnswer(req: AiRequest, text: string): AiResult {
  if (req.kind === 'svg') {
    const svg = extractSvg(text);
    const clean = svg ? sanitizeSvg(svg) : null;
    if (!clean?.ok) throw new BadAnswer(`The AI's picture did not work. ${AGAIN}`);
    return { kind: 'svg', svg: clean.svg };
  }
  if (req.kind === 'code') {
    const code = extractCode(text);
    if (checkCode(code)) throw new BadAnswer(`The AI's code did not work. ${AGAIN}`);
    return { kind: 'code', code };
  }
  const look = { cols: 16, rows: 16, shape: 'dot' as const, colors: ['#FFFFFF', '#D7322A'] as [string, string], ...req.current };
  const obj = jsonObject(text);
  const expr = typeof obj?.expr === 'string' ? extractTixy(obj.expr) : extractTixy(text); // some models answer with the bare expression
  if (!expr || checkTixy(expr)) throw new BadAnswer(`The AI's formula did not work. ${AGAIN}`);
  // Each part of the look on its own: one odd value does not spoil the rest.
  const shape = TixyDataSchema.shape;
  const grid = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isInteger(v) && v >= 8 && v <= 32 ? v : fallback);
  const s = shape.shape.safeParse(obj?.shape);
  const colors = Array.isArray(obj?.colors) && obj.colors.length === 2 && obj.colors.every((c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c));
  return {
    kind: 'tixy',
    expr,
    cols: grid(obj?.cols, look.cols),
    rows: grid(obj?.rows, look.rows),
    shape: s.success ? s.data : look.shape,
    colors: colors ? (obj!.colors as [string, string]) : look.colors,
  };
}

// ---------- jobs (in memory: a restart loses them, the phone then says "try again") ----------

interface Job {
  sceneId: string;
  state: AiJobResponse;
  at: number;
}
const jobs = new Map<string, Job>();
const running = (sceneId?: string) => [...jobs.values()].filter((j) => j.state.status === 'running' && (!sceneId || j.sceneId === sceneId)).length;

async function run(c: AiConfig, m: LanguageModel, job: Job, req: AiRequest): Promise<void> {
  const started = Date.now();
  const log = (what: string) => console.log(`[ai] ${req.kind} ${what} (${((Date.now() - started) / 1000).toFixed(1)} s)`);
  const abort = AbortSignal.timeout(AI_TIMEOUT_MS);
  try {
    const { system, prompt } = buildAiPrompt(req, getBase(getScene(job.sceneId)?.baseId ?? null));
    const res = await generateText({
      model: m,
      system,
      prompt,
      maxOutputTokens: c.maxOutputTokens,
      abortSignal: abort,
      providerOptions: {
        anthropic: { ...(c.effort ? { effort: c.effort } : {}) },
        openai: { store: false, ...(c.effort ? { reasoningEffort: c.effort } : {}) },
        compatible: { ...(c.effort ? { reasoningEffort: c.effort } : {}) },
      },
    });
    log(`${res.finishReason}, ${res.usage.inputTokens ?? '?'} tokens in, ${res.usage.outputTokens ?? '?'} out`);
    if (res.finishReason === 'content-filter') throw new BadAnswer('The AI did not want to make that. Try something else.');
    if (res.finishReason === 'length') throw new BadAnswer('That got too big for the AI. Try something simpler.');
    job.state = { status: 'done', result: readAnswer(req, res.text) };
  } catch (e) {
    if (e instanceof BadAnswer) {
      job.state = { status: 'error', error: e.message };
    } else if (abort.aborted) {
      log('timed out'); // still counted: the service may well have done (and billed) the work
      job.state = { status: 'error', error: 'The AI took too long. Try again, maybe with something simpler.' };
    } else {
      // The service refused or was unreachable: nothing was made, so it does not count. Details are for the admin's log.
      const last = (e as { lastError?: unknown }).lastError ?? e;
      log(`failed: ${APICallError.isInstance(last) ? `HTTP ${last.statusCode ?? '-'} ` : ''}${(last as Error).message}`);
      count(job.sceneId, -1);
      job.state = { status: 'error', error: 'The AI service does not answer right now. Try again in a moment.' };
    }
  }
  job.at = Date.now();
}

// ---------- HTTP ----------

export function register(app: Express): void {
  const no = (res: Response, status: number, error: string, message: string) => void res.status(status).json({ error, message });

  app.post('/api/scenes/:id/ai', requireSceneKey, (req, res) => {
    const id = String(req.params.id);
    const info = aiInfo(id);
    if (!AI || !model || info.state !== 'on') return no(res, 503, 'ai_off', 'LLM/AI integration is not enabled in this instance.');
    if (!editingOpen()) return no(res, 423, 'voting', 'Editing is paused for voting.');
    const parsed = AiRequestSchema.safeParse(req.body);
    if (!parsed.success) return no(res, 400, 'bad_request', parsed.error.issues[0]?.message ?? 'bad request');
    if (info.left <= 0) return no(res, 429, 'ai_used_up', 'No AI wishes left for this scene.');
    const now = Date.now();
    for (const [k, j] of jobs) if (j.state.status !== 'running' && now - j.at > AI_JOB_TTL_MS) jobs.delete(k);
    if (running(id) >= AI_PARALLEL_PER_SCENE) return no(res, 429, 'ai_busy', 'The AI is already making things for this scene. Wait for one to finish.');
    if (running() >= AI.maxParallel) return no(res, 429, 'ai_busy', 'Lots of elves are asking the AI right now. Try again in a moment.');
    count(id, 1);
    const jobId = nanoid();
    const job: Job = { sceneId: id, state: { status: 'running' }, at: now };
    jobs.set(jobId, job);
    void run(AI, model, job, parsed.data);
    const body: AiStartResponse = { jobId, ai: aiInfo(id) };
    res.status(202).json(body);
  });

  app.get('/api/scenes/:id/ai/:jobId', requireSceneKey, (req, res) => {
    const job = jobs.get(String(req.params.jobId));
    if (!job || job.sceneId !== String(req.params.id)) return no(res, 404, 'no_job', 'That AI wish got lost. Try again.');
    const body: AiJobResponse = job.state;
    res.set('Cache-Control', 'no-store').json(body);
  });

  const adminBody = (): AdminAiResponse => ({ state: aiState(), used: totalUsed(), max: AI?.maxTotal ?? 0 });
  app.get('/api/admin/ai', requireAdmin, (_req, res) => {
    res.set('Cache-Control', 'no-store').json(adminBody());
  });
  app.post('/api/admin/ai', requireAdmin, (req, res) => {
    const parsed = AdminAiRequestSchema.safeParse(req.body);
    if (!parsed.success) return no(res, 400, 'bad_request', 'on must be true or false');
    putSetting('ai_off', parsed.data.on ? '0' : '1');
    res.json(adminBody());
  });
}
