import fs from 'node:fs';
import path from 'node:path';
import type { Express } from 'express';
import { MAX_STATUS_CHARS, SANDBOX } from '@shared';
import { ROOT_DIR } from './config';

const WORKER_FILE = path.join(ROOT_DIR, 'web', 'src', 'sandbox', 'sandbox-worker.js');

/** Own CSP for the worker script: user code can be compiled (unsafe-eval) but cannot reach the network (docs/spec/architecture.md). */
export const SANDBOX_CSP = "script-src 'self' 'unsafe-eval'; connect-src 'none'; default-src 'none'";

let cache: { mtimeMs: number; body: string } | null = null;

/** The worker source with the SANDBOX budgets of shared/limits.ts prepended, so the numbers live in one place. */
function workerSource(): string {
  const { mtimeMs } = fs.statSync(WORKER_FILE);
  if (!cache || cache.mtimeMs !== mtimeMs) {
    const cfg = JSON.stringify({ ...SANDBOX, maxStatusChars: MAX_STATUS_CHARS });
    cache = { mtimeMs, body: `self.__SANDBOX_CFG = ${cfg};\n${fs.readFileSync(WORKER_FILE, 'utf8')}` };
  }
  return cache.body;
}

/** GET /sandbox.js: the code and tixy sandbox worker. */
export function register(app: Express): void {
  app.get('/sandbox.js', (_req, res) => {
    res.set({
      'Content-Type': 'text/javascript; charset=utf-8',
      'Content-Security-Policy': SANDBOX_CSP,
      'Cache-Control': 'no-cache',
    });
    res.send(workerSource());
  });
}
