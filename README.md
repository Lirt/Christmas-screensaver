# Christmas Screensaver

A Christmas "screensaver" web app for a local IT meetup. People scan a QR code, pick a nickname and a base scene and
decorate it on their phone (or with their own AI agent through MCP). An admin wall shows all scenes.
Specs: `TECH-PLAN.md` (build plan), `design/README.md` (UI), `christmas-screensaver.md` (product history).

## Local dev

Needs Node 22.13+ (built-in `node:sqlite`).

```sh
npm install
npm run dev        # server on :3000 (tsx watch) + Vite on :5173 (proxies /api /mcp /svg /content)
npm run typecheck  # shared/, server/ and web/
```

Open http://localhost:5173 (phone app) and http://localhost:5173/wall (admin wall).
The SQLite file lives in `./data` (gitignored). Env: `PORT` (3000), `DATA_DIR` (`./data`), `ADMIN_PIN`
(default `1225`, set it for real), `PUBLIC_URL` (optional, e.g. `https://xmas.example.com`, used for the QR code and
the MCP URL; falls back to the request host).

## Production run

```sh
npm run build      # Vite -> web/dist
ADMIN_PIN=1234 npm start   # serves web/dist, /content, /api on :3000
```

## Deploy to Fly.io

```sh
fly launch --no-deploy        # keep the existing Dockerfile and fly.toml
fly volumes create data --size 1
fly secrets set ADMIN_PIN=1234
fly deploy
```

One machine only (SQLite on a volume). `fly.toml` keeps it running (`auto_stop_machines = "off"`).
Check: `curl https://<app>.fly.dev/api/health`.

## Backup: run on a laptop and expose it

```sh
npm run build && ADMIN_PIN=1234 npm start
cloudflared tunnel --url http://localhost:3000
```

Set `PUBLIC_URL` to the printed `https://...trycloudflare.com` URL before starting if you want the QR code to match.
