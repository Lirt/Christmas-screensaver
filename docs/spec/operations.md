# Operations

## Run locally

Needs Node 22.13+ (built-in `node:sqlite`).

```sh
npm install
npm run dev        # server on :3000 (tsx watch) + Vite on :5173 (proxies /api /mcp /svg /content /sandbox.js)
npm run typecheck  # shared/, server/, web/ and scripts/
npm run build      # Vite -> web/dist (plus .br/.gz copies of the text files), esbuild -> dist-server/index.mjs (the whole server in one file)
npm start          # installs packages, builds the web app, then production mode via tsx: serves web/dist, /content and /api on :3000
npm run start:bundle  # same, but runs the bundle with plain node (what the Docker image does)
```

Open http://localhost:5173 for the phone app and http://localhost:5173/wall for the wall.
In dev the Vite server listens on the LAN, so a phone on the same Wi-Fi can open it.

Dev-only pages (also reachable in production, harmless): `/dev/stage` (renderer demo), `/dev/sandbox` (code and tixy sandbox),
`/dev/surprise` (Čert on a demo wall).

## Environment

Put them in `.env` (copy `.env.example`): the npm scripts read it. A variable set in the shell wins over `.env`. Docker and
Fly do not read `.env`; on Fly use secrets.

At startup the server prints the addresses to open, every setting (a default is marked), what is in the database, and warnings
(`server/startup-info.ts`). For PINs and the AI key it prints only "set" or "not set".

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `3000` | Port to listen on |
| `DATA_DIR` | `./data` | Folder of the SQLite file `christmas.db` (gitignored) |
| `ADMIN_PIN` | none | Admin PIN, **exactly 6 digits** (example: `123456`). There is no default PIN. If it is set but not 6 digits, the server refuses to start. Without it, admin login is disabled (answers 503, in dev and in production) and a warning is logged at startup |
| `USER_PIN` | none | Optional PIN people need to join, **exactly 8 digits**, otherwise the server refuses to start. The wall's QR code carries it once the wall is logged in (so `ADMIN_PIN` is needed too) |
| `AI_PROVIDER` | none | Turns on the built-in AI: `anthropic`, `openai`, or `compatible` (any service with an OpenAI-style chat API). A wrong or missing AI setting stops the server at startup with the reason |
| `AI_API_KEY` | none | Key of that service (optional for `compatible`, e.g. a local model). Set it as a secret, never in a file in git |
| `AI_MODEL` | `claude-opus-5-5` for `anthropic` | Model id. Required for `openai` and `compatible` |
| `AI_BASE_URL` | the service's own | Required for `compatible`, e.g. `https://api.deepseek.com` |
| `AI_MAX_PER_SCENE` | `50` | Generations per scene |
| `AI_MAX_TOTAL` | `1000` | Generations in all, over the whole database |
| `AI_MAX_PARALLEL` | `8` | Generations at the same time |
| `AI_EFFORT` | the model's own | How hard the model thinks (`low`, `medium`, `high`), for models that support it. Lower is faster and cheaper |
| `AI_MAX_OUTPUT_TOKENS` | `16000` | Longest answer, thinking included. Lower it if your model allows less |
| `PUBLIC_URL` | request host (this computer's network IP if that is localhost) | Public address without a trailing slash, for the QR code. Set it when the server sits behind a proxy or tunnel |
| `NODE_ENV` | `production` for `npm start` | Production serves `web/dist`; otherwise Vite serves the web app |

### Turning on the built-in AI

```sh
# Claude
AI_PROVIDER=anthropic AI_API_KEY=... USER_PIN=12345678 ADMIN_PIN=123456 npm start
# ChatGPT (OpenAI)
AI_PROVIDER=openai AI_MODEL=<model id> AI_API_KEY=... npm start
# DeepSeek or another OpenAI-compatible service
AI_PROVIDER=compatible AI_BASE_URL=https://api.deepseek.com AI_MODEL=deepseek-flash AI_API_KEY=... npm start
```

On Fly: `fly secrets set -a <app> AI_PROVIDER=... AI_API_KEY=... USER_PIN=...` (this restarts the machine). Use a separate key
for the event with a spending limit at the AI service, and delete it afterwards: our limits count generations, not money.
The startup log shows the service, the model, the limits and how many generations are used. Each generation logs its seconds and tokens (`[ai] svg stop, ...`).

The MCP link shown in the editor uses the address the phone opened (`location.origin`).

## Deploy on Fly.io

- **Live app:** `tatry-it-xmas` (https://tatry-it-xmas.fly.dev), region `fra`, **one machine**, 3 GB volume `data` mounted at `/data`.
- `fly.toml` is generic: no app name, region, URL or VM size. These are given per deployment. `ADMIN_PIN` and `PUBLIC_URL` are Fly **secrets**.
- The machine never stops (`auto_stop_machines = "off"`). Health check: `GET /api/health`.
- **No zero-downtime deploys:** a volume with SQLite means one machine, and bluegreen cannot move a volume. A deploy restarts it, a few seconds offline. Phones keep their changes and retry.
- The VM size is set with `fly scale vm` and stays across deploys. The volume survives deploys and restarts. Fly snapshots it daily.

Commands for the first and later deploys: "Deploy to Fly.io" in the [README](../../README.md#deploy-to-flyio).

- **Never import the whole `.env` as secrets:** a `DATA_DIR` in it would move the database off the volume, and the next deploy would erase it.
- Dedicated CPUs (`performance-*`) need a paid plan; on the Free plan use `--vm-size shared-cpu-1x --vm-memory 1024`.
- Change a setting: `fly secrets set -a <app> NAME=value` (restarts the machine). Check: `curl https://<app>.fly.dev/api/health`.

The Docker image is multi-stage. The build stage (`node:24-slim`) runs `npm ci` with dev dependencies, builds the web app with Vite (the build also writes the `.br` / `.gz` copies that the server sends, so the final stage just copies `web/dist/`) and bundles the server with esbuild into `dist-server/index.mjs` (all npm dependencies inside, so no `tsx` and no `node_modules` at runtime). The final `node:24-slim` stage holds only `dist-server/`, `web/dist/`, `content/` and `web/src/sandbox/sandbox-worker.js` (served as-is by `/sandbox.js`) and runs `node dist-server/index.mjs`. The server resolves `content/`, `web/dist` and the worker relative to the bundle's parent directory (`ROOT_DIR` in `server/config.ts`), so the bundle must stay one level below the app root. `node:24-alpine` should shrink it further (`node:sqlite` is part of the node binary) but has not been tested.

## Meetup checklist

Stop adding features first. The commands (load test, seed, export, backup, tunnel as plan B) are in
[developer/before-the-meetup.md](../developer/before-the-meetup.md). With the server running:

- Run the load test: `BASE_URL=... EDITORS=40 MINUTES=10 npx tsx scripts/loadtest.ts`. Its scenes are named `loadtest-<n>`: hide or remove them afterwards.
- Test on iPhone Safari, Android Chrome and a laptop.
- Back up the data: stop the server (or copy all `data/christmas.db*` files together, the WAL holds recent writes).
- Wall laptop: Chrome full screen, sleep and screen saver off, projector at 1920x1080, sound off.
- Open `/wall` and check the QR code scans from the back of the room.
- Render quality: the wall picks it itself (console `[quality] ...`). If the wall laptop stutters, open `/wall?quality=medium` (static art, tiles hold still; kept until `?quality=auto`). A phone that stutters can use `/?quality=low` the same way.
- Seed a few demo scenes (`scripts/seed.ts`) so the wall is not empty when people arrive.
- Test the venue Wi-Fi with a phone. Keep the tunnel command ready.
- Connect one agent beforehand (Claude Code) for a live demo: "ask your agent to draw a reindeer on the roof".
- With the built-in AI: try one wish of each kind (magic pen, tixy, code) with the real service, look at the `[ai]` log lines for
  time and tokens, and check that the limits fit the budget. The side menu of the logged-in wall has the off switch.
- With a user PIN: log in on the wall first (the red button in the title bar is gone), then scan the code with a phone.
- Have the admin PIN ready. Log in once on the wall browser (the cookie lasts 3 days). Use a fresh random PIN: not `123456`
  and not `122512` (an old dev default that is in the public git history).

## Emergency: a scene breaks the wall

A code or tixy item that eats memory crashes the tab that draws it ("Aw, Snap"). Click Reload: the crash guard
(architecture.md "Code and tixy sandbox") pauses the code that was new when the tab died, and the side menu says
"Code paused after a crash: <nickname>". Leave it paused (the owner sees "paused: crashed the page" and can fix it by
editing), or hide / remove the scene from the side menu. "Run code again" runs it again (and it will likely crash again).
A crash within 3 minutes of loading the wall pauses every item that tab ran (the guard cannot tell them apart): hide
the likely bad scene first, then "Run code again" brings the others back. If the wall crashes again after the reload (a slow leak that
the guard blamed wrongly), use plan B.

Plan B, also for spam scenes from a script: hide the scene without opening the wall (a hidden scene is never drawn and
comes to the wall without items):

```sh
B=https://<app>.fly.dev
curl -s $B/api/wall | jq -r '.scenes[] | "\(.scene.id)  \(.scene.nickname)"'           # find the id
curl -s -c /tmp/xmas-jar -H 'content-type: application/json' -d '{"pin":"<PIN>"}' $B/api/admin/login
curl -s -b /tmp/xmas-jar -H 'content-type: application/json' -d '{"hidden":true}' $B/api/admin/scenes/<id>/hide
curl -s -b /tmp/xmas-jar -X DELETE $B/api/admin/scenes/<id>                              # or remove it for good
```

Then reload the wall. Hidden scenes still have their ballot; removing a scene also deletes its ballot and its picks on
other ballots, so remove (not hide) spam scenes that voted.

## After the event

- Download the export: open `/api/admin/export` in the logged-in wall browser, or log in with curl and fetch it ([commands](../developer/before-the-meetup.md)). It holds all scenes (hidden ones too), items, SVG markup and ballots, and never the scene keys.
- Then wipe the data: stop the server and delete `christmas.db*` from the data folder (on Fly: `fly ssh console`, or destroy and recreate the volume).

## Scripts

All run with `npx tsx scripts/<name>.ts` against a running server, with `BASE_URL` set (default `http://localhost:3000`).
The smoke tests expect a fresh scratch database (fixed ids, counts), not the real one: restart the server with an empty `DATA_DIR` before each of `smoke.ts`, `vote-smoke.ts` and `mcp-smoke.ts`. Start the server with `ADMIN_PIN=123456` and run the scripts with the same `ADMIN_PIN` in the environment (there is no default PIN).

| Script | What it does |
|---|---|
| `smoke.ts` | Checks the server core: join, ops (applied once), polling, sanitised SVG, hide, admin login |
| `vote-smoke.ts` | A full voting round: ballots, closing, results and tie-breaks |
| `mcp-smoke.ts` | Connects as an MCP client and uses the tools |
| `ai-smoke.ts` | Built-in AI and user PIN. Starts its own servers and a fake AI service, calls nothing outside. `BUNDLE=1` tests the built server, `KEEP=1` leaves it running for a look in the browser |
| `seed.ts` | Creates about 8 demo scenes with stickers (safe to run again) |
| `loadtest.ts` | 40 fake editors and a wall for 10 minutes, with latency and error stats |
| `perf-seed.ts` | Creates `SCENES` (default 15) heavy scenes `perf-NN` (effects, lights, brushes, tixy, code, animated svg); writes `OUT` (JSON with ids and keys) |
| `perf-measure.ts` | Chrome (Playwright + CDP) fps, long tasks and CPU for phone editor, picker, wall and tour |

On a server with a `USER_PIN`, give `seed.ts`, `loadtest.ts` and the `perf-*` scripts the same `USER_PIN`.

Performance check (uses system Google Chrome via `playwright-core`; use a scratch `DATA_DIR`, the server built with `npm run build:web`):

```sh
BASE_URL=http://localhost:3201 OUT=/tmp/perf-scenes.json npx tsx scripts/perf-seed.ts
BASE_URL=http://localhost:3201 SCENES_FILE=/tmp/perf-scenes.json [TRACE=1] [CPU=6] [WALL_CPU=2] npx tsx scripts/perf-measure.ts [phone-editor|phone-landscape|phone-picker|wall|wall-tour]
```

Unit tests exist for scoring (`npx tsx --test server/vote-score.test.ts`) and sync merging
(`npx tsx --test web/src/sync/merge.test.ts`) and the item schema's tilt limits (`npx tsx --test shared/schemas.test.ts`). There is no `npm test` script.
