import path from 'node:path';
import { AI_DEFAULT_PARALLEL, AI_DEFAULT_PER_SCENE, AI_DEFAULT_TOTAL, USER_PIN_RE } from '@shared';

export const PROD = process.env.NODE_ENV === 'production';
export const PORT = Number(process.env.PORT) || 3000;
export const DATA_DIR = path.resolve(process.env.DATA_DIR || './data');
export const ROOT_DIR = path.resolve(import.meta.dirname, '..');
export const CONTENT_DIR = path.join(ROOT_DIR, 'content');
export const WEB_DIST = path.join(ROOT_DIR, 'web', 'dist');

/** Optional, e.g. https://xmas.example.com (no trailing slash). Used for the QR code and the MCP URL. */
export const PUBLIC_URL: string | null = process.env.PUBLIC_URL ? process.env.PUBLIC_URL.replace(/\/+$/, '') : null;

export const ADMIN_PIN_SET = Boolean(process.env.ADMIN_PIN);
/** null = admin login is disabled (ADMIN_PIN not set, in dev and in production alike: there is no default PIN). */
export const ADMIN_PIN: string | null = process.env.ADMIN_PIN || null;

/** A wrong setting: say what is wrong and stop, instead of running half-configured. */
function refuse(message: string): never {
  console.error(`[ERROR] ${message} Refusing to start.`);
  process.exit(1);
}

/** Optional: people need this 8-digit PIN to join. The wall's QR code carries it (logged-in admin only). null = open. */
export const USER_PIN: string | null = process.env.USER_PIN || null;
if (USER_PIN !== null && !USER_PIN_RE.test(USER_PIN)) refuse('USER_PIN must be exactly 8 digits (0-9).');

/** The AI service behind "Make it" in the editor (docs/spec/architecture.md "Built-in AI"). null = not configured. */
export interface AiConfig {
  provider: 'anthropic' | 'openai' | 'compatible';
  model: string;
  /** May be empty for a `compatible` server that needs none (a local model). Never logged, never sent to a client. */
  apiKey: string;
  baseUrl?: string;
  effort?: string;
  maxOutputTokens: number;
  maxPerScene: number;
  maxTotal: number;
  maxParallel: number;
}
const AI_PROVIDERS = ['anthropic', 'openai', 'compatible'] as const;

function envCount(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  if (!/^\d{1,9}$/.test(raw) || Number(raw) < 1) refuse(`${name} must be a whole number above 0.`);
  return Number(raw);
}

function readAiConfig(): AiConfig | null {
  const raw = process.env.AI_PROVIDER;
  if (!raw) {
    if (process.env.AI_API_KEY) refuse(`AI_API_KEY is set but AI_PROVIDER is not (${AI_PROVIDERS.join(', ')}).`);
    return null;
  }
  const provider = AI_PROVIDERS.find((p) => p === raw);
  if (!provider) return refuse(`AI_PROVIDER must be one of ${AI_PROVIDERS.join(', ')}.`);
  const model = process.env.AI_MODEL || (provider === 'anthropic' ? 'claude-opus-5-5' : '');
  if (!model) refuse('AI_MODEL is missing (the model id of your AI service).');
  const apiKey = process.env.AI_API_KEY || '';
  if (!apiKey && provider !== 'compatible') refuse('AI_API_KEY is missing.');
  const baseUrl = process.env.AI_BASE_URL?.replace(/\/+$/, '') || undefined;
  if (!baseUrl && provider === 'compatible') refuse('AI_BASE_URL is missing (e.g. https://api.deepseek.com).');
  if (baseUrl && !/^https?:\/\//.test(baseUrl)) refuse('AI_BASE_URL must start with https:// or http://.');
  return {
    provider,
    model,
    apiKey,
    baseUrl,
    effort: process.env.AI_EFFORT || undefined,
    maxOutputTokens: envCount('AI_MAX_OUTPUT_TOKENS', 16_000),
    maxPerScene: envCount('AI_MAX_PER_SCENE', AI_DEFAULT_PER_SCENE),
    maxTotal: envCount('AI_MAX_TOTAL', AI_DEFAULT_TOTAL),
    maxParallel: envCount('AI_MAX_PARALLEL', AI_DEFAULT_PARALLEL),
  };
}
export const AI: AiConfig | null = readAiConfig();

/** Content-Security-Policy for the app's HTML responses (docs/spec/architecture.md). */
export const APP_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' data:; " +
  "connect-src 'self' blob:; worker-src 'self'; frame-ancestors 'none'";

