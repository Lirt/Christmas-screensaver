# Christmas Screensaver

A Christmas "screensaver" web app for a local IT meetup. People scan a QR code, pick a nickname and a base scene and
decorate it on their phone (or with their own AI agent through MCP). An admin wall shows all scenes.
Specs: `docs/spec/` (what the app does, how it is built and run), `design/README.md` (older UI prototypes).

## Local dev

Needs Node 22.13+ (built-in `node:sqlite`).

```sh
npm install
npm run dev        # server on :3000 (tsx watch) + Vite on :5173 (proxies /api /mcp /svg /content /sandbox.js)
npm run typecheck  # shared/, server/, web/ and scripts/
```

Open http://localhost:5173 (phone app) and http://localhost:5173/wall (admin wall).
The SQLite file lives in `./data` (gitignored). Env: `PORT` (3000), `DATA_DIR` (`./data`), `ADMIN_PIN`
(required for admin features: exactly 6 digits, e.g. `123456`; there is no default PIN, and without it admin login is off), `PUBLIC_URL` (optional, e.g. `https://xmas.example.com`, used for the QR code and
the MCP URL; falls back to the request host).

## Production run

```sh
npm run build      # Vite -> web/dist, esbuild -> dist-server/index.mjs
ADMIN_PIN=123456 npm start   # serves web/dist, /content, /api on :3000 (tsx; `npm run start:bundle` runs the bundle with plain node, like Docker)
```

## Deploy to Fly.io

`fly.toml` has no app name, region, URL or VM size: they are per deployment. First time (replace `my-xmas-app`):

```sh
fly apps create my-xmas-app
fly volumes create data -a my-xmas-app --region fra --size 3
fly secrets set -a my-xmas-app --stage ADMIN_PIN=123456 PUBLIC_URL=https://my-xmas-app.fly.dev
fly deploy -a my-xmas-app --primary-region fra --vm-size performance-1x --ha=false
```

Later deploys: `fly deploy -a my-xmas-app` (keeps the machine size; change it with `fly scale vm ...`).
Dedicated CPUs (`performance-*`) need a paid plan; on the Free plan use `--vm-size shared-cpu-1x --vm-memory 1024`.

One machine only (SQLite on a volume), so `--ha=false`; a deploy restarts it (a few seconds offline). The volume
survives deploys and restarts; Fly snapshots it daily (kept 5 days). `fly.toml` keeps the machine running
(`auto_stop_machines = "off"`). Check: `curl https://<app>.fly.dev/api/health`.

## Backup: run on a laptop and expose it

```sh
npm run build && ADMIN_PIN=123456 npm start
cloudflared tunnel --url http://localhost:3000
```

Set `PUBLIC_URL` to the printed `https://...trycloudflare.com` URL before starting if you want the QR code to match.

## Before the meetup

Stop adding features, then (server running, `BASE_URL` = its address):

```sh
# Load test: 40 fake editors + a wall for 10 minutes (prints stats every 10 s, summary at the end)
BASE_URL=http://localhost:3000 EDITORS=40 MINUTES=10 npx tsx scripts/loadtest.ts
# Seed ~8 demo scenes (idempotent), so the wall is not empty
BASE_URL=http://localhost:3000 npx tsx scripts/seed.ts
# Export everything (scenes incl. hidden, items, svg markup, ballots; no keys). Or open /api/admin/export in the
# logged-in wall browser.
curl -c jar -H 'Content-Type: application/json' -d '{"pin":"123456"}' $BASE_URL/api/admin/login
curl -b jar -OJ $BASE_URL/api/admin/export
# Backup: stop the server (or copy all three files together), the WAL holds recent writes
cp data/christmas.db* backup/
```

The loadtest scenes are named `loadtest-<n>`; hide them from the wall (admin) or wipe the DB afterwards.
Fallback if the venue network or Fly misbehaves: run on the laptop (see "Backup: run on a laptop") and start
`cloudflared tunnel --url http://localhost:3000`, with `PUBLIC_URL` set to the printed URL. Full checklist: `docs/spec/operations.md`.
