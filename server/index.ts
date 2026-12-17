import './quiet';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { HealthResponse } from '@shared';
import { MAX_BODY } from '@shared';
import { ADMIN_PIN_SET, APP_CSP, CONTENT_DIR, PORT, PROD, WEB_DIST } from './config';
import { currentSeq } from './db';
import { register as registerJoin } from './api/join';
import { register as registerScenes } from './api/scenes';
import { register as registerWall } from './api/wall';
import { register as registerVote } from './api/vote';
import { register as registerAdmin } from './api/admin';
import { register as registerExport } from './api/export';
import { register as registerMcp } from './mcp';
import { register as registerAi } from './ai';
import { register as registerSvg } from './svg-sanitize';
import { register as registerSandbox } from './sandbox-route';
import { printStartupInfo } from './startup-info';
import { compressedFiles, precompressedStatic, registerCompression } from './compress';
import { register as registerStaticArt, CONTENT_MAX_AGE, contentCacheControl } from './svg-static';

if (ADMIN_PIN_SET && !/^\d{6}$/.test(process.env.ADMIN_PIN ?? '')) {
  console.error('[ERROR] ADMIN_PIN must be exactly 6 digits (0-9); refusing to start. The PIN pad only accepts 6 digits.');
  process.exit(1);
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1); // Fly / cloudflared terminate TLS in front of us
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  // Old-browser twin of CSP frame-ancestors 'none' (no page of ours is ever framed: no clickjacking of the PIN pad).
  res.set('X-Frame-Options', 'DENY');
  res.set('Referrer-Policy', 'same-origin');
  // Fly forces https; tell browsers to stay there (req.secure honours X-Forwarded-Proto via trust proxy).
  if (PROD && req.secure) res.set('Strict-Transport-Security', 'max-age=15552000');
  next();
});
registerCompression(app); // br/gzip for text responses, see compress.ts
app.use(express.json({ limit: MAX_BODY }));

app.get('/api/health', (_req, res) => {
  const body: HealthResponse = { ok: true, seq: currentSeq() };
  res.json(body);
});

// Static game content: base scenes and stickers (not user data, so cache moderately).
registerStaticArt(app); // ?static=1 variants of the SVGs (animations removed), see svg-static.ts
app.use('/content', compressedFiles(CONTENT_DIR, contentCacheControl, PROD)); // br/gzip copies kept in memory
app.use('/content', express.static(CONTENT_DIR, { maxAge: CONTENT_MAX_AGE * 1000, fallthrough: true, setHeaders: contentCacheControl }));

// Feature modules. Each one registers its own routes; keep them in separate files.
registerJoin(app);
registerScenes(app);
registerWall(app);
registerVote(app);
registerAdmin(app);
registerExport(app); // GET /api/admin/export
registerSvg(app); // GET /svg/:itemId/:rev.svg
registerMcp(app); // POST /mcp/:key
registerAi(app); // POST /api/scenes/:id/ai, GET /api/scenes/:id/ai/:jobId, /api/admin/ai
registerSandbox(app); // GET /sandbox.js

// Unknown API / asset paths are real 404s, never the SPA shell.
app.use(['/api', '/svg', '/mcp', '/content'], (_req, res) => {
  res.status(404).json({ error: 'not_found' });
});

if (PROD) {
  const indexHtml = path.join(WEB_DIST, 'index.html');
  if (!fs.existsSync(indexHtml)) console.warn(`[warn] ${indexHtml} is missing. Run "npm run build" first.`);
  // .br/.gz written by the build; /assets/* immutable, other files 1 h; /index.html straight from disk gets the same
  // CSP (and no-cache) as the SPA fallback below.
  app.use(precompressedStatic(WEB_DIST, { htmlCsp: APP_CSP }));
  // SPA fallback: /wall, /vote, / ... all get index.html, with the app CSP.
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    res.set('Content-Security-Policy', APP_CSP);
    res.set('Cache-Control', 'no-cache');
    // root-relative, so a dot-folder in the repo path (e.g. .claude/worktrees/...) does not trip the dotfiles check
    res.sendFile('index.html', { root: WEB_DIST });
  });
}

// JSON errors (bad JSON, 413 body too large, ...).
app.use((err: Error & { status?: number; type?: string }, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (res.headersSent) return next(err);
  const status = err.status && err.status >= 400 && err.status < 600 ? err.status : 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: err.type ?? (status === 500 ? 'server_error' : 'bad_request') });
});

app.listen(PORT, (err?: Error & { code?: string }) => {
  if (err) {
    console.error(`[ERROR] ${err.code === 'EADDRINUSE' ? `Port ${PORT} is already in use. Stop the other program or set another PORT.` : err.message}`);
    process.exit(1);
  }
  printStartupInfo();
});
