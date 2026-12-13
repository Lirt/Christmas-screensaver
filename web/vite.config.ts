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
  build: { outDir: 'dist', emptyOutDir: true, sourcemap: false },
});
