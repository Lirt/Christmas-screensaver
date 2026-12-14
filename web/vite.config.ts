import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const server = 'http://localhost:3000';

export default defineConfig({
  root: import.meta.dirname,
  plugins: [react()],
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
