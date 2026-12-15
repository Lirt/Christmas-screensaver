import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const server = 'http://localhost:3000';

/**
 * Build step: write `<file>.br` (brotli 11) and `<file>.gz` (gzip 9) next to every text file of the build that is at
 * least 1 KB and gets smaller. server/compress.ts (precompressedStatic) serves them with Content-Encoding; no CPU at run time.
 */
function precompress(): Plugin {
  const TEXT = /\.(?:js|css|html|svg|json|webmanifest|txt)$/;
  return {
    name: 'xmas-precompress',
    apply: 'build',
    enforce: 'post',
    closeBundle() {
      const out = path.resolve(import.meta.dirname, 'dist');
      const walk = (dir: string): void => {
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
          const f = path.join(dir, e.name);
          if (e.isDirectory()) walk(f);
          else if (TEXT.test(e.name)) {
            const raw = fs.readFileSync(f);
            if (raw.length < 1024) continue;
            const br = zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.length } });
            const gz = zlib.gzipSync(raw, { level: 9 });
            if (br.length < raw.length) fs.writeFileSync(f + '.br', br);
            if (gz.length < raw.length) fs.writeFileSync(f + '.gz', gz);
          }
        }
      };
      walk(out);
    },
  };
}

/**
 * Preload the three font files the first screen uses (latin Lilita One 400, latin Nunito 700 and 800): without it the
 * browser only asks for them after the JS has rendered text. `crossorigin` is required for fonts (else they load twice).
 */
function preloadFonts(): Plugin {
  return {
    name: 'xmas-preload-fonts',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        const names = Object.keys(ctx.bundle ?? {}).filter((n) => /^assets\/(?:lilita-one-latin-400|nunito-latin-700|nunito-latin-800)-normal-[\w-]+\.woff2$/.test(n));
        return names.map((n) => ({
          tag: 'link',
          attrs: { rel: 'preload', as: 'font', type: 'font/woff2', href: `/${n}`, crossorigin: '' },
          injectTo: 'head-prepend' as const,
        }));
      },
    },
  };
}

export default defineConfig({
  root: import.meta.dirname,
  plugins: [react(), preloadFonts(), precompress()],
  resolve: {
    alias: { '@shared': path.resolve(import.meta.dirname, '../shared') },
  },
  server: {
    port: 5173,
    host: true, // reachable from a phone on the LAN
    proxy: {
      '/api': server,
      '/mcp': server,
      '/svg': server,
      '/content': server,
      '/sandbox.js': server,
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    // shared/schemas.ts (zod, server-side validation) builds its schemas at module level; the web app uses none of
    // them, so let the bundler drop it (and zod) instead of keeping it for "side effects".
    rolldownOptions: {
      treeshake: { moduleSideEffects: (id: string) => !/[\\/]shared[\\/]schemas\.ts$/.test(id) },
    },
  },
});
