// HTTP compression and caching of static files (docs/spec/architecture.md, "Load performance").
//
// Three parts, none needs an npm package (node:zlib only):
//  1. compression(): middleware that compresses dynamic text responses (JSON API, sandbox.js, SVG from /svg and
//     ?static=1) with brotli or gzip. It wraps `res.send`, so ETag/304, Content-Length and HEAD keep working.
//  2. precompressedStatic(): serves web/dist with the `.br` / `.gz` files that the Vite build wrote next to the
//     originals (web/vite.config.ts), with the right Content-Type / Content-Encoding / Vary, and the cache policy.
//  3. compressedFiles(): /content (base scenes, stickers, JSON) from an in-memory cache of compressed files: they are
//     compressed once in the background (the first request is answered uncompressed, never blocked).
// Images and fonts (png, woff2) are never touched: they are already compressed. MCP and any streaming response write to
// `res` directly (not through `res.send`), so they are not affected.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import express from 'express';
import type { Express, Request, RequestHandler, Response } from 'express';

type Encoding = 'br' | 'gzip';

/** Smaller bodies are sent as they are: the saving is below one packet, and the CPU time is not free. */
const MIN_BYTES = 1024;
/** Bigger bodies are not compressed on the fly (they would stall the event loop). Nothing in the app comes close. */
const MAX_BYTES = 8 * 1024 * 1024;
/** Up to this size on-the-fly responses use brotli (quality 4, about as fast as gzip 6 and smaller); above it gzip level 4. */
const BROTLI_MAX = 256 * 1024;

const TEXT_TYPE = /^(?:text\/|application\/(?:json|javascript|manifest\+json|xml)|image\/svg\+xml)|\+json\b|\+xml\b/i;

/** Which of br / gzip the client accepts (honours `;q=0`). */
export function accepts(req: Request): { br: boolean; gzip: boolean } {
  const header = req.headers['accept-encoding'];
  const ok = new Set<string>();
  if (typeof header === 'string') {
    for (const part of header.split(',')) {
      const [name, ...params] = part.trim().toLowerCase().split(';');
      const q = params.map((x) => x.trim()).find((x) => x.startsWith('q='));
      if (q && !(Number(q.slice(2)) > 0)) continue;
      if (name) ok.add(name);
    }
  }
  return { br: ok.has('br'), gzip: ok.has('gzip') || ok.has('*') };
}

function compressSync(buf: Buffer, enc: Encoding, quality: number): Buffer {
  if (enc === 'br') {
    return zlib.brotliCompressSync(buf, {
      params: { [zlib.constants.BROTLI_PARAM_QUALITY]: quality, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: buf.length },
    });
  }
  return zlib.gzipSync(buf, { level: Math.min(9, quality) });
}

/** Small insertion-ordered cache, oldest dropped past `max` entries. */
class Memo<V> {
  private m = new Map<string, V>();
  constructor(private max: number) {}
  get(k: string) {
    return this.m.get(k);
  }
  set(k: string, v: V) {
    this.m.set(k, v);
    if (this.m.size > this.max) this.m.delete(this.m.keys().next().value as string);
  }
}

/**
 * Dynamic compression. Register it early (before the routes). Only `res.send` (so also `res.json`) is wrapped: a
 * response is compressed when it is a 200, text-like, at least 1 KB, the client accepts br/gzip and nobody else
 * (a proxy, `Cache-Control: no-transform`) has set a Content-Encoding. Responses under /content and /svg are
 * immutable per URL, so their compressed bytes are kept in a small cache.
 */
export function compression(): RequestHandler {
  const memo = new Memo<Buffer>(600);
  return (req, res, next) => {
    const send = res.send.bind(res) as (body?: unknown) => Response;
    res.send = ((body?: unknown) => {
      try {
        const type = String(res.getHeader('Content-Type') ?? '');
        const acc = accepts(req);
        if (
          (acc.br || acc.gzip) && (typeof body === 'string' || Buffer.isBuffer(body)) && res.statusCode === 200 &&
          TEXT_TYPE.test(type) && !res.getHeader('Content-Encoding') &&
          !/no-transform/i.test(String(res.getHeader('Cache-Control') ?? ''))
        ) {
          res.vary('Accept-Encoding');
          const raw = typeof body === 'string' ? Buffer.from(body, 'utf8') : body;
          if (raw.length >= MIN_BYTES && raw.length <= MAX_BYTES) {
            const cacheable = /^\/(?:content|svg)\//.test(req.originalUrl);
            // Big dynamic bodies: gzip (brotli is slower there). Cached (immutable) bodies: best brotli, done once.
            const enc: Encoding = acc.br && (cacheable || raw.length <= BROTLI_MAX) ? 'br' : 'gzip';
            const key = `${enc}|${req.originalUrl}|${raw.length}`;
            let z = cacheable ? memo.get(key) : undefined;
            if (!z) {
              z = compressSync(raw, enc, cacheable ? 9 : enc === 'br' ? 4 : 5);
              if (cacheable) memo.set(key, z);
            }
            if (z.length < raw.length) {
              if (!/charset/i.test(type)) res.setHeader('Content-Type', `${type}; charset=utf-8`); // a Buffer body gets no charset from Express
              res.setHeader('Content-Encoding', enc);
              res.removeHeader('Content-Length');
              return send(z);
            }
          }
        }
      } catch (e) {
        console.error('[compress]', e);
      }
      return send(body);
    }) as typeof res.send;
    next();
  };
}

const MIME: Record<string, string> = {
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};
const COMPRESSIBLE = new Set(Object.keys(MIME));

/** Cache policy of web/dist: hashed build output is immutable for a year, everything else (icons, manifest) an hour. */
export const ASSET_CACHE = 'public, max-age=31536000, immutable';
export const PUBLIC_CACHE = 'public, max-age=3600';

/**
 * express.static for web/dist that serves `<file>.br` / `<file>.gz` when they exist and the client accepts them.
 * The files are written by the Vite build (web/vite.config.ts); without them (dev, an old build) it is plain static.
 * `/assets/*` that do not exist are real 404s (a stale hashed chunk must not turn into index.html).
 */
export function precompressedStatic(dir: string, opts: { htmlCsp?: string } = {}): RequestHandler {
  const root = path.resolve(dir);
  const files = new Map<string, { br: boolean; gzip: boolean }>();
  const variants = (rel: string) => {
    let v = files.get(rel);
    if (!v) {
      v = { br: fs.existsSync(path.join(root, rel + '.br')), gzip: fs.existsSync(path.join(root, rel + '.gz')) };
      files.set(rel, v);
    }
    return v;
  };
  const serve = express.static(root, {
    index: false,
    setHeaders(res, file) {
      const m = /\.(br|gz)$/.exec(file);
      const orig = m ? file.slice(0, -m[0].length) : file;
      const ext = path.extname(orig);
      if (COMPRESSIBLE.has(ext)) res.setHeader('Vary', 'Accept-Encoding');
      if (m) {
        res.setHeader('Content-Type', MIME[ext] ?? 'application/octet-stream');
        res.setHeader('Content-Encoding', m[1] === 'br' ? 'br' : 'gzip');
      }
      if (ext === '.html') {
        if (opts.htmlCsp) res.setHeader('Content-Security-Policy', opts.htmlCsp);
        res.setHeader('Cache-Control', 'no-cache');
      } else res.setHeader('Cache-Control', /[\\/]assets[\\/]/.test(orig) ? ASSET_CACHE : PUBLIC_CACHE);
    },
  });
  return (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const done = (err?: unknown) => {
      if (err || !req.path.startsWith('/assets/')) return next(err as Error | undefined);
      res.status(404).type('text/plain').send('Not found');
    };
    let rel: string;
    try {
      rel = decodeURIComponent(req.path);
    } catch {
      return next();
    }
    const ext = path.extname(rel);
    if (!COMPRESSIBLE.has(ext) || rel.includes('..')) return serve(req, res, done);
    const acc = accepts(req);
    const v = variants(rel);
    const suffix = acc.br && v.br ? '.br' : acc.gzip && v.gzip ? '.gz' : null;
    if (!suffix) return serve(req, res, done);
    // serve-static reads the path from req.url: point it at the compressed file, put it back afterwards.
    const url = req.url;
    const q = url.indexOf('?');
    req.url = (q < 0 ? url : url.slice(0, q)) + suffix + (q < 0 ? '' : url.slice(q));
    serve(req, res, (err?: unknown) => {
      req.url = url;
      done(err);
    });
  };
}

interface Packed {
  mtimeMs: number;
  size: number;
  raw: Buffer;
  br?: Buffer;
  gzip?: Buffer;
  ready: boolean;
  etag: string;
}

const brotliAsync = promisify(zlib.brotliCompress);
const gzipAsync = promisify(zlib.gzip);

/**
 * /content (stickers, base scenes, JSON): compressed bytes kept in memory, built in the background from the files on
 * disk. A request that comes before its file is ready falls through to the plain handler, so nothing ever waits.
 * Register it in front of the plain `express.static` of the same folder; `cacheControl` sets the headers of a hit.
 */
export function compressedFiles(dir: string, cacheControl: (res: Response) => void, prod: boolean): RequestHandler {
  const root = path.resolve(dir);
  const cache = new Map<string, Packed>();
  const build = (rel: string, file: string, st: fs.Stats) => {
    const raw = fs.readFileSync(file);
    const p: Packed = { mtimeMs: st.mtimeMs, size: st.size, raw, ready: false, etag: `W/"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"` };
    cache.set(rel, p);
    if (raw.length < MIN_BYTES) return p;
    void Promise.all([
      brotliAsync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.length } }),
      gzipAsync(raw, { level: 9 }),
    ]).then(([br, gz]) => {
      if (br.length < raw.length) p.br = br;
      if (gz.length < raw.length) p.gzip = gz;
      p.ready = true;
    }, () => {});
    return p;
  };
  const lookup = (rel: string): Packed | null => {
    const file = path.join(root, rel);
    if (!file.startsWith(root + path.sep)) return null;
    const cached = cache.get(rel);
    if (cached && prod) return cached;
    let st: fs.Stats;
    try {
      st = fs.statSync(file);
    } catch {
      return null;
    }
    if (!st.isFile()) return null;
    if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size) return cached;
    try {
      return build(rel, file, st);
    } catch {
      return null;
    }
  };
  if (prod) {
    // Warm up: every compressible file, in the background, a few at a time (the first phones should hit the cache).
    setTimeout(() => {
      const list: string[] = [];
      const walk = (d: string) => {
        for (const e of fs.readdirSync(d, { withFileTypes: true })) {
          const f = path.join(d, e.name);
          if (e.isDirectory()) walk(f);
          else if (COMPRESSIBLE.has(path.extname(e.name))) list.push(path.relative(root, f).split(path.sep).join('/'));
        }
      };
      try {
        walk(root);
      } catch {
        return;
      }
      let i = 0;
      const tick = () => {
        for (let n = 0; n < 4 && i < list.length; n++) lookup('/' + list[i++]);
        if (i < list.length) setTimeout(tick, 5);
      };
      tick();
    }, 500).unref();
  }
  return (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const ext = path.extname(req.path);
    if (!COMPRESSIBLE.has(ext) || req.path.includes('..')) return next();
    const acc = accepts(req);
    if (!acc.br && !acc.gzip) return next();
    let rel: string;
    try {
      rel = decodeURIComponent(req.path);
    } catch {
      return next();
    }
    const p = lookup(rel);
    const used: Encoding | null = !p?.ready ? null : acc.br && p.br ? 'br' : acc.gzip && p.gzip ? 'gzip' : null;
    if (!p || !used) return next();
    const z = used === 'br' ? p.br! : p.gzip!;
    res.setHeader('Content-Type', MIME[ext]!);
    res.setHeader('Content-Encoding', used);
    res.setHeader('Vary', 'Accept-Encoding');
    res.setHeader('Last-Modified', new Date(p.mtimeMs).toUTCString());
    res.setHeader('ETag', `${p.etag.slice(0, -1)}-${used}"`);
    cacheControl(res);
    if (req.fresh) {
      res.status(304).end();
      return;
    }
    res.setHeader('Content-Length', z.length);
    res.status(200).end(req.method === 'HEAD' ? undefined : z);
  };
}

/** One line for server/index.ts: dynamic compression for every route registered after it. */
export function registerCompression(app: Express): void {
  app.use(compression());
}
