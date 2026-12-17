# Development

Needs Node 22.13+ (built-in `node:sqlite`).

```sh
npm install
npm run dev        # server on :3000 (tsx watch) + Vite on :5173 (proxies /api /mcp /svg /content /sandbox.js)
npm run typecheck  # shared/, server/, web/ and scripts/
```

Open http://localhost:5173 (phone app) and http://localhost:5173/wall (wall). A phone on the same Wi-Fi can open port 5173 too.
The SQLite file lives in `./data` (gitignored). Settings come from `.env`; a variable set in the shell wins over it.

## Production build

```sh
npm start             # installs packages, builds the web app, then serves everything on :3000 (server from source, tsx)
npm run build         # Vite -> web/dist, esbuild -> dist-server/index.mjs
npm run start:bundle  # runs that build with plain node, like the Docker image (does not build)
```

## More

- How it is built: [architecture.md](../spec/architecture.md). What it does: [product.md](../spec/product.md). The look: [design.md](../spec/design.md).
- Smoke tests, load test and performance scripts: "Scripts" in [operations.md](../spec/operations.md).
