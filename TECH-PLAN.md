# Christmas Screensaver: technical plan

Written 2026-12-13. Deadline: the meetup on Tuesday 2026-12-15 evening.

**Where things are:**
- `christmas-screensaver.md`: product decisions and brainstorm history (rounds 1–11). Where it conflicts with this plan, this plan wins.
- `design/`: the accepted UI prototypes (style A "Toy workshop") and a guide to them. Live canvas: https://claude.ai/artifact/5zspTG6G16ehiKJQ1MxxWe
- This file: how to build it, in build order (§12).

The user handed all technical decisions and the screens that weren't prototyped to Claude. Everything below is
decided unless it is marked **Could**.

---

## 1. Decisions made in this plan

| Question | Decision |
|---|---|
| Coordinates | Virtual **1920×1080 stage**, origin top-left. An item's `x, y` is its **centre**, `w, h` its size, `rot` in degrees. Agents handle pixel numbers better than 0–1 |
| Hidden scenes and voting | A hidden scene is **not on the ballot** and gets no points. It can still vote |
| Tie-breaker | Total points → more 1st places → more 2nd places → otherwise a shared place |
| Editing during voting | **Paused** while voting is open and after results. Admin can reopen editing (state back to `closed`) |
| Changing the ballot | Allowed, by any team member, until voting closes |
| Voting API details | `GET /api/vote` (optional `X-Scene-Key` adds `ownBallot`; `?items=1` adds each candidate's items, the phone polls without and fetches once). Candidates = visible scenes with a base, only while `open`/`revealed`. `PUT /api/vote/ballot` only while `open` (else 423), rejects own scene, duplicates, hidden or base-less scenes, a 3rd without a 2nd; hidden voter scenes may vote. Ballots survive close/reopen (an accidental close can be undone); `POST /api/admin/vote/reset` clears them. Every vote state change and reset bumps `seq`. Any state change is allowed (closed/open/revealed in any order). Places use competition ranking (1, 1, 3); scoring lives in `server/vote-score.ts` (test: `npx tsx --test server/vote-score.test.ts`), smoke: `scripts/vote-smoke.ts` |
| Voting UI | Phone: `web/src/vote/PhoneVoteLayer.tsx` (mounted in `PhoneApp`, polls every 3 s). The voter's own scene is left out of the rank grid (as in the prototype). Wall: `web/src/vote/wall/` (`useAdminVote` shared store, `WallVoteOverlay`, `ResultsPodium`) mounted from `web/src/wall/WallVoteLayer.tsx`; the title bar button cycles Open voting / Close voting (= reveal) / Show results; "Back to the wall" only hides the podium, "Reopen editing" sets the state to `closed` |
| Image upload | **Could** (PNG/JPG/GIF as a sticker) |
| Base scenes v1 | 4 placeholders: Snowy village, Winter forest, Elf workshop, Snowfield. Swapping one is a content change only (§11) |
| Laptop editor | Same app. At ≥ 900 px width the panel is docked on the right (340 px), always open, and stickers can be dragged in |
| Wall layout | Plain tile grid (as prototyped) |
| Screens without a prototype | Built straight in code in style A (§10 lists them) |
| SQLite driver | Built-in **`node:sqlite`** (`DatabaseSync`), not better-sqlite3: no native build. Local Node 26, prod image `node:24-slim`. WAL mode. The experimental warning is hidden by `server/quiet.ts` (import it first) |
| Repo shape | **One root `package.json`**, ESM, no workspaces. One root `tsconfig.json` (`npm run typecheck` covers `shared/`, `server/`, `web/src`). Server runs with `tsx` in dev (`tsx watch`) and prod (`tsx server/index.ts`), no server build. Web: Vite, root `web/`, output `web/dist` |
| Shared imports | `@shared` → `shared/` (barrel `shared/index.ts`), works in Vite, `tsc` and `tsx`. Server may use it or relative paths |
| Routing in the web app | No router library: `App.tsx` switches on `location.pathname`. `/` = phone app (join → editor, voting is a state inside), `/wall` = admin wall |
| Server modules | Each feature file exports `register(app: Express)`, wired in `server/index.ts`: `api/{join,scenes,wall,vote,admin}.ts`, `mcp.ts`, `svg-sanitize.ts` (also owns `GET /svg/...`). `db.ts` exports `db`, `nextSeq()`, `currentSeq()`, `getSetting/putSetting`, `transaction(fn)`. `config.ts` holds env (`PORT`, `DATA_DIR`, `ADMIN_PIN`, `PUBLIC_URL`) and `APP_CSP`; `util.ts` has `publicUrl(req)` |
| Config | `PORT` (3000), `DATA_DIR` (`./data`, gitignored), `ADMIN_PIN` (default `1225` in dev; in production without it admin login answers 503 "ADMIN_PIN not configured" and a loud error is logged, no fallback, no crash), `PUBLIC_URL` (optional, falls back to the request host) |
| Content formats | `content/bases/<id>/base.json` is one `BaseScene`; `content/stickers/stickers.json` is a plain `Sticker[]`; files at `/content/bases/<id>/<layer>.svg` and `/content/stickers/<id>.svg` (URL helpers in `shared/anchors.ts`) |
| Anchor placement | `resolveAt()` in `shared/anchors.ts` is the one implementation (MCP and editor both use it). Surface anchor: bottom centre on the point. Area anchor: centre. Repeats spread by the `existingCountAtAnchor` argument. Result is clamped so the item stays inside the stage |
| UI kit | `web/src/ui/` (`theme.css` tokens as CSS variables, `ToyButton`, `Card`, `Chip`, `Pill`, `Sheet`, `Icon`). Import from `../ui`. Backgrounds: classes `bg-phone` and `bg-wall` |
| Drawn items scale | brush/lights/sketch `data.box?: [w,h]` is the box the points are measured in (default: the item's w,h). Resizing changes only w,h; the drawing scales uniformly, centred |
| Stage API | `web/src/stage`: `<Stage>` fits 1920×1080 with `fit` or takes the editor's `viewTransform {scale,tx,ty}`; `useStageFit`, `clientToStage(El)`; 3D view = prototype values ×(1920/370). Wall tiles (`mode="grid"`) use a static glow |
| Sync client | `web/src/sync`: visible items = server items + acked-but-not-yet-polled ops + outbox + drag preview. Outbox in `localStorage` (`xmas.outbox.<sceneId>`); a rejected op is dropped and logged; a rejected batch is retried one op at a time. Requests carry `X-Client-Id` (`xmas.clientId`) |
| Sandbox worker | **Plain hand-written JS**, no build step: `web/src/sandbox/sandbox-worker.js`, served at `GET /sandbox.js` by `server/sandbox-route.ts` (own CSP, `no-cache`). The server prepends `self.__SANDBOX_CFG = {...SANDBOX, maxStatusChars}` from `shared/limits.ts`, so the budgets and blocked globals live in one place. Works unchanged in dev (Vite proxies `/sandbox.js` to :3000) and in the Docker image (`COPY web`). Host side: `web/src/sandbox/` (`SandboxHost`, `<SandboxCanvas>`, `useSandbox`), dev page `/dev/sandbox` |
| Wall (steps 10 + 15) | `web/src/wall/`. Sizes are in `--u` (1px at 1280×720, 1.5px at 1920×1080, min .75), so the prototype layout holds at any projector size. Grid shows **all tiles at once**: `computeGrid` picks the column count with the biggest 16:9 tiles (cap 560·u), no scrolling or pagination (48 tiles at 1920×1080 ran at 60 fps headless). Tiles are `Stage mode="grid" fit="cover"`, memoised, and the grid unmounts while a focus view or the tour is open. Hidden or base-less scenes leave the grid but stay in the side menu (dimmed / "picking…"). An admin's own hide/unhide does not make a tile glow "Updated". Auto-tour order: scenes changed since they were last shown first (newest change first), then the one shown longest ago; never the same scene twice in a row. Hook points: `useOpenVoting()` (`wallActions.ts`), `<WallVoteLayer/>`, `<WallSurpriseSlot/>` and `useWallStore().surprise`. `scripts/seed.ts` seeds 8 demo scenes (idempotent) |
| Editor store (steps 8–9) | `web/src/editor/editorStore.ts`: one zustand store `useEditor` (layout, tab, panelOpen, selectedId, activeLayer, view3d, readOnly, zoom/view/viewport, gesture, sceneTool, toast, undoCount) + helpers `clientToStagePoint`, `viewCenterStage`, `defaultLayerForNew`. Item changes go through `web/src/editor/actions.ts` (`addItem`, `addItemAtViewCenter`, `updateItem`, `removeItem`, `duplicateItem`, `bringForward`, `sendBackward`, `moveToLayer`, `toggleEffect`, `nudge`, `undo`). Tabs in `editor/tabs/` are prop-less components. Brushes take over one-finger input with `setSceneTool(tool)` (two fingers still pan/zoom); `tool.Overlay` renders in stage coordinates |
| Editor layout | Portrait: open sheet ≈ 38–42 % of the height (min 280 px), collapsed 84 px; the scene is fitted between the corner pill and the *open* sheet and does not move when the sheet collapses. Landscape: rail 64 + panel ≤ 216 px (together ≤ 1/3 width); the scene fits the free area left of them (it grows when the panel collapses). Laptop = width ≥ 900 and (height ≥ 560 or a fine pointer), docked 340 px panel with its tab row on top. Zoom 1–5× of "whole" |
| Editor gestures | One finger on an item: select + move (`setDragPreview`, one `patchItem` at the end). On empty scene: tap deselects, double-tap zooms 2.5× / back to whole, drag pans when zoomed. Two fingers starting on the selected item: pinch-resize + rotate it; otherwise pinch-zoom + pan the view. Handles: bottom-right resize (keeps aspect, about the centre), rotate above (snaps to 90°, Shift = 15°). Laptop: Ctrl/Cmd+wheel zooms, wheel pans, HTML5 drag of stickers from the Add tab |
| Layer for new items | Selecting works across layers and does not change the active layer. Until the user picks a layer in the Layers tab, stickers use a natural layer (moon, cloud, snowflake, star, sleigh, angel → Sky; snow pile → Front; else Middle); after that, everything goes on the picked layer. Placed at the view centre, nudged 36 px if something sits exactly there, `z` = top of layer |
| Editor undo | Own stack of inverse ops (100 deep, no redo). Undoing a delete re-creates the item under a **new id** (ids are tombstoned on the server) and remaps older entries; svg markup is re-fetched from `/svg/...`. Arrow nudges within 1 s merge into one step. Keys: Cmd/Ctrl+Z, Cmd/Ctrl+S save, Delete/Backspace, Cmd/Ctrl+D, arrows (4 px, Shift 40), `[` `]`, Escape |
| Editor during voting | `readOnly` from `voteState != 'closed'`: actions refuse with a toast, selection is cleared, scene and Layers/AI tabs stay usable. The editor sets CSS vars `--ed-float-bottom/right` so the vote layer's floating pill clears the sheet, zoom pill and side panel. Code/tixy runtime status goes to `POST /api/items/:id/status` via Stage `onCodeStatus` (deduped) |
| Brushes and magic pen (step 17) | Code in `web/src/editor/brushes/` (`tool.ts` the `SceneTool`, `LiveStroke.tsx` overlay, `brushStore.ts` settings and brush definitions, `geometry.ts` RDP + box layout) and `tabs/BrushesTab.tsx`. Points are collected in stage px (a new point every ≥ 4 px, clamped to the stage), shown live through `tool.Overlay` with the real `BrushView`/`LightsView` (only the overlay re-renders), and on release simplified with RDP (ε 2.5 px), boxed (bounds + padding for stroke width, bulbs, glow) and stored box-relative with `box: [w,h]`. Strokes under 6 px (taps) are ignored. New drawings go to the **Front** layer (always visible above the base art) unless the user picked a layer in the Layers tab, and are **not selected** so the next stroke can follow at once; "Undo last" in the tab and the top bar undo work. Light string is a `lights` item (bulb colour sets as swatches), the rest `brush` items; sizes are in stage px (snow 20–100, grass 16–70, neon 8–40, garland 14–54). Garland colour `#187A43` means mixed baubles, any other colour means baubles in that colour with a gold/red one every third |
| Magic pen sketches | `SketchData.strokes?: Point[][]` (max 40 strokes, `MAX_STROKES_PER_SKETCH`) holds every stroke; `points` = the first stroke, kept for older clients. A stroke starting within 2 s of the last one, touching the sketch box (+50 px) and with the sketch unchanged is **appended** (one `patch` with new x/y/w/h/box/strokes, one undo step); otherwise a new sketch. The box is at least 380×280 with extra room at the bottom for the label. The "What is it? (optional)" field in the tab patches `data.hint` (debounced, not an undo step). `get_sketches` returns `strokeCount` and one `pathD` with a subpath per stroke, already mapped into item-local coordinates (viewBox `0 0 w h`); `replace_sketch` is unchanged and turns the sketch into an svg item in place |
| AI & code tab (steps 12 + 14 UI) | `web/src/editor/tabs/AiTab.tsx` + `web/src/editor/ai/`. Four sub-tabs: **Connect** (status light from `agentAt` < `AGENT_CONNECTED_MS`, `location.origin/mcp/<key>` + Copy, agent chips with the §7 commands), **Paste** (Copy AI prompt SVG/Code/Tixy via `GET /api/scenes/:id/prompt`, then the paste box), **Code**, **Tixy**. Drafts live in `ai/aiStore.ts` (survive tab switches). Copy: `navigator.clipboard`, a `ClipboardItem` holding the pending fetch (Safari needs the write inside the tap) and a hidden-textarea `execCommand` fallback; if all fail the prompt is shown in a textarea. Paste detection (`ai/detect.ts`): `<svg` (first `<svg…</svg>` out of fences and prose, aspect from viewBox, DOMParser check) → `function draw` / `draw =` (fenced block with draw, else text without fences) → a single tixy expression (fences/backticks, `(t,i,x,y)=>` prefix and `{ return … }` stripped, prose rejected). Preview: svg as `<img>` from a blob URL, code/tixy in their own `SandboxCanvas` (own worker, separate from the Stage's). Sizes: svg 360 wide (max 600 tall), code 480×270, tixy square cells (16×16 = 320×320). Code runs only on **Run** (no run per keystroke, so a half-typed `while(` cannot hang the worker); tixy previews after 300 ms. Add is disabled while the preview reports an `error:` status. Selecting a code/tixy item loads it into its editor (and opens the sub-tab when it is a new item or has an error/paused status); **Update selected** patches `data` (clears paused). A rejected op surfaces as a toast: `ai/watch.ts` clears `lastError`, calls `saveNow()` and toasts the next "rejected" error from the sync store (e.g. `svg: more than 5000 elements`) |
| Hardening (review round) | Details in §9. Per-scene data budget and tighter point caps; tombstoned items lose their svg rows after 10 min; wall-wide scene cap and a join bucket for NEW nicknames only; admin PIN lockout per IP plus a high global safety net; ballots need a scene with a base and an item; one per-scene op token bucket shared by the editor API and MCP; status writes throttled; stricter SVG sanitiser; stricter sandbox worker; client requests time out (15 s) and a 403/404 on save stops the retry loop |
| Integration QA (12-14) | App CSP adds `font-src 'self' data:` (Vite inlines the small woff files). `App.tsx` lazy-loads the wall and the dev pages, and `web/vite.config.ts` marks `shared/schemas.ts` side-effect free so zod stays out of the phone bundle (phone JS 530 → 365 KB). The first tip spotlights an invisible `[data-tip=scene]` box over the fitted scene (the scene host covers the whole screen). Phone landscape: the team sheet hides its preview so "Join the team" stays on screen; the AI tab's sub-tabs are 2×2. Wall QR tile drops its text when tiles get small. `index.html` is sent root-relative (`sendFile('index.html', {root})`) so a dot-folder in the repo path cannot 404 it. No service worker: a reload while fully offline shows the browser's offline page; the scene cache only helps when the page loads but the API does not. `scripts/smoke.ts`, `vote-smoke.ts`, `mcp-smoke.ts` expect a scratch DB (fixed ids/opIds; vote-smoke counts every candidate) |
| Feedback round 1 (Dec 14): input | Mouse wheel zooms around the cursor (~16 %/notch); trackpad pinch and Ctrl/Cmd+wheel zoom; trackpad two-finger scroll pans when zoomed (mouse vs trackpad guessed per wheel stream from deltaX/deltaMode/fractional deltas, so a Magic Mouse may pan). Right or middle drag pans from anywhere; left press on an item selects and drags it in one motion. Touch unchanged. |
| Feedback round 1: transforms | **Flip ↔ / Flip ↕** in the Edit tab plus H / V keys. Vertical flip = `flip` toggled + `rot` +180° (one undo step), so no schema change. **Free stretch**: side handles (edge midpoints, shown when the item is ≥ 64 px along / 40 px across on screen) change only w or h in the rotated frame, opposite edge fixed; corners stay proportional. Stretched stickers/svgs render at natural ratio then squeezed with a CSS scale (`web/src/stage/Picture.tsx`, ratio read from the svg); raster images use `object-fit: fill`. Drawn kinds stretch their points; line widths and bulbs use sqrt(sx*sy) so bulbs stay round (MCP `sketchPathD` matches). |
| Feedback round 1: order | Forward/Back use the Stage order (z, then id). Forward moves above the next overlapping item in the layer; if nothing in the layer covers it, it moves to the bottom of the next layer up (toast "Moved to the Front layer"); Back mirrors it. Equal z ties renumber the layer 1..n, patching only changed items; `updateItems()` records several patches as one undo step. |
| Feedback round 1: layers UI | Top-left row: `?`, a round **3D** button (all layouts), and on laptop a **Layers** dropdown (All + checkable layers; `visibleLayers` in editorStore; hidden layers render nothing so their items can't be hit; one visible layer becomes the active layer; phones ignore the filter). 3D pose: upright cards turned left (yaw -38°, pitch -8°), view-only; one finger / mouse drag orbits (yaw ±75°, pitch ±35°), two fingers / wheel zoom the stack (`web/src/editor/useOrbit3d.ts`, native listeners that stop events before SceneView). Eye chips per layer dim it to 0.22 opacity (`dimmedLayers`); leaving 3D resets orbit and dimming. |
| Feedback round 1: layer pick | Layers tab shows **Auto** until the user taps a layer (each thing then uses its natural layer; brushes/magic pen go to Front); an "Auto" link clears the pick. The pick is sent to the server (`PUT /api/scenes/:id/layer-pick`, in memory only) and MCP uses it as the default layer: explicit `layer` > user pick > anchor's layer > middle. `get_my_scene` returns `userPickedLayer`. |
| Feedback round 1: lights | Lights glow: white-hot cores, one radialGradient halo per colour (r 110 px, spills outside the box, `pointer-events: none`), a pale wide band along the wire; twinkle animates halo + bulb opacity (wall grid: halos static). No blur filters. `.fx-glow` slightly stronger. |
| Feedback round 2 (Dec 14): bases | 15 base scenes. New: `hackerden` (cosy, style A) and `hackerlab` (dark neon "Hacker lair": the one deliberate exception to "no hacker look", asked for by the user), `tatras` (High Tatras · Rainer's hut), `telgart` (viaduct), `stiavnica` (calvary), `bratislava` (blue church), `prague` (Christmas market), `arctic`, `moon`, `underwater`, `beach`; `village` got the Tatras in `back.svg` (anchors unchanged, + `tatras` area). New bases are generated SVG (no filters/text/animation, ids prefixed with the base id, ≤ 30 KB a layer). `bases/index.json` entries carry an optional `blurb` (picker caption). The picker's card list scrolls (`.join-cards-scroll`, 3 columns on large screens). Editor menu **Change background** reopens the picker (`session.switchFrom` = base to restore on Cancel; hidden while voting). One scene per person: switching to a different base erases all items (server tombstones them in `POST /api/scenes/:id/base`, clears the layer pick; client drops queued ops/cache via `forgetSceneLocal`). If the scene has items the picker shows a red "Erase your scene?" dialog that needs DELETE typed. |
| Feedback round 3 (Dec 14): login + picker | Login screen: the helper line under the nickname is one centred "Same nickname = Same team/scene" and the "No account, no password…" footer is gone. Change-background picker (`session.switchFrom`): one top row = user chip (avatar + nickname, ellipsis) · **Log out** · **Cancel** (the bottom Log out is only shown in the first-pick mode, where the top row stays Back + "Hi, name!"). |
| Feedback round 3: logo | `web/src/join/Logo.tsx` replaces the star + h1: inline SVG "Christmas / Screensaver" (Lilita One, red with white outline and a dark red drop), a wavy light string per word woven through the letters (wire is behind the text, then drawn again in front on every other 30-unit stretch via a clipPath), glowing bulbs (radialGradient halo, CSS twinkle, off for `prefers-reduced-motion`), a pine garland with baubles over "Christmas" and a reindeer head in the corner (^ ^ eyes, red nose, Santa hat). Words use `textLength` (spacing only) so the layout holds if the font is late. Width-driven size in `logo.css`. |
| Feedback round 3: layer solo | `selectVisibleLayers` no longer ignores the filter on phones. Layers tab: an icon toggle top-right ("Show only the chosen layer"): on = `visibleLayers` is just the active layer and follows the layer you tap; off or "Auto" = all four. Laptop Layers menu: every layer row gets a small "Only" button (`title` "Show only this layer") that sets `visibleLayers` to that layer; the checkbox row itself still toggles. Both have fine-pointer hover effects. |
| Deploy | Step 1 ships `Dockerfile`, `fly.toml`, `README.md` but was **not** deployed (no flyctl or credentials on the build machine). Deploying is a manual step: see README |

---

## 2. Stack and hosting

- **One TypeScript repo, one Node process.** Node 22.13+ (built-in `node:sqlite`), Express, `@modelcontextprotocol/sdk`, `zod`,
  `@xmldom/xmldom` (SVG sanitising), `qrcode`, `nanoid`. **Could:** `@resvg/resvg-js` for the agent snapshot PNG.
- **Web:** Vite + React + TypeScript, `zustand` for state. Fonts self-hosted with `@fontsource/lilita-one` and
  `@fontsource/nunito`, so the venue Wi-Fi doesn't need Google Fonts.
- **Hosting:** a public HTTPS host with a persistent disk for SQLite: Fly.io (1 machine + 1 GB volume) or Railway
  with a volume. It has to be public: phones may be on mobile data, and the Claude app's custom connector only
  reaches public URLs. **Backup:** run on a laptop and expose it with `cloudflared tunnel --url http://localhost:3000`.
- **Deploy in the very first step** (§12, step 1), so HTTPS, the MCP endpoint and phones are tested from the start.

```
christmas-screensaver/
  shared/        types.ts (Item, Scene, Op), limits.ts, anchors.ts
  server/        index.ts, db.ts, api/*.ts, mcp.ts, svg-sanitize.ts, vote.ts, snapshot.ts (Could)
  web/           index.html, src/{stage,editor,wall,join,vote,sync,sandbox,ui}/
  content/       bases/<id>/{sky,back,middle,front}.svg + base.json, stickers/<id>.svg + stickers.json
  scripts/       loadtest.ts, seed.ts
  design/        accepted prototypes (reference only)
```

Dev: `vite` with a proxy to the server. Prod: the server also serves `web/dist` and `content/`.

---

## 3. Data model

### SQLite (WAL mode, file on the volume)

```sql
CREATE TABLE scenes (
  id        TEXT PRIMARY KEY,          -- nanoid
  nickname  TEXT NOT NULL,             -- as typed first, shown on the wall
  name_key  TEXT NOT NULL UNIQUE,      -- lower-cased, spaces collapsed: the identity
  key       TEXT NOT NULL UNIQUE,      -- secret, 16 chars: API and MCP access (/mcp/<key>)
  base_id   TEXT,                      -- null until a base scene is picked
  hidden    INTEGER NOT NULL DEFAULT 0,
  rev       INTEGER NOT NULL,          -- global seq of the last change
  agent_at  INTEGER,                   -- last MCP call (for the "agent connected" light)
  created_at INTEGER NOT NULL
);
CREATE TABLE items (
  id        TEXT PRIMARY KEY,          -- made by the client (nanoid) or the server (MCP)
  scene_id  TEXT NOT NULL REFERENCES scenes(id),
  layer     TEXT NOT NULL,             -- sky | back | middle | front
  z         REAL NOT NULL,             -- order inside the layer
  kind      TEXT NOT NULL,             -- sticker | svg | brush | lights | sketch | code | tixy | image(Could)
  x REAL, y REAL, w REAL, h REAL, rot REAL DEFAULT 0, flip INTEGER DEFAULT 0,
  effects   TEXT DEFAULT '[]',         -- JSON array: sway, bob, spin, blink, glow, pulse
  data      TEXT NOT NULL,             -- JSON, depends on kind (below)
  status    TEXT,                      -- code/tixy runtime status: ok | error: … | paused
  rev       INTEGER NOT NULL,
  deleted   INTEGER NOT NULL DEFAULT 0 -- tombstone: delete beats edit
);
CREATE TABLE svgs     (item_id TEXT, rev INTEGER, body TEXT, PRIMARY KEY (item_id, rev));
CREATE TABLE ops_seen (op_id TEXT PRIMARY KEY, at INTEGER);           -- idempotent resend
CREATE TABLE ballots  (scene_id TEXT PRIMARY KEY, first TEXT NOT NULL, second TEXT, third TEXT, updated_at INTEGER);
CREATE TABLE settings (k TEXT PRIMARY KEY, v TEXT);                    -- seq, vote_state
```

`seq` is one global counter. Every write bumps it and stamps the item and its scene with the new value, so
"what changed since X" is a single indexed query for both the editor and the wall.

### Item `data` per kind

| kind | data |
|---|---|
| sticker | `{ sticker: "reindeer" }`, from the library |
| svg | `{ name, svgRev }`. The markup is in `svgs` and served as a file (§6) |
| brush | `{ brush: "snow"\|"grass"\|"neon"\|"garland", color, size, points: [[x,y],…] }`, points relative to the item box, simplified (Ramer–Douglas–Peucker) |
| lights | `{ points, colors: [...], twinkle: true }`, a string of bulbs along a path (made by the "Light string" brush) |
| sketch | `{ points, strokes?, hint?, box? }`, a magic-pen scribble waiting for an agent (`strokes` = all strokes, `points` = the first) |
| code | `{ name, code }`, max 20 KB |
| tixy | `{ name, expr, cols, rows, shape: "dot"\|"square"\|"star"\|"flake"\|"bulb", colors: [pos, neg] }` |

---

## 4. Rendering (one `<Stage>` component everywhere)

- The stage is a fixed **1920×1080 box scaled with CSS `transform: scale()`** into its container. The same component
  serves the editor, wall tiles, focus, auto-tour, vote cards and the results podium.
- **4 layer `<div>`s** stacked: Sky, Back, Middle, Front. Each layer starts with the base scene's SVG for that layer
  (`<img>`), followed by the items sorted by `z`.
- Items are absolutely positioned wrappers: `translate(x-w/2, y-h/2) rotate(rot) scaleX(flip)`. Effects are CSS
  keyframes on the wrapper (sway, bob, spin, blink, glow, pulse). "Follow path" is **Could**.
- **sticker / svg / image:** `<img src>`. SVG animations (SMIL, CSS) keep running and scripts never run.
- **brush / lights / sketch:** inline `<svg>` that our own code generates from the numbers. This is safe because no
  user markup is involved. Lights twinkle with CSS.
- **code / tixy:** `<canvas>` handed to the sandbox worker (§8).
- **3D layer view:** the same 4 layers with `perspective`, `preserve-3d` and `translateZ` per layer (values in
  `design/prototypes/PhonePortrait.dc.html`). Free orbit with cardboard card edges stays an experiment.
- **Wall performance:** tiles are full stages scaled down. Code/tixy run at 10 fps in grid view and at full speed in
  focus/tour. If the wall laptop struggles, show code items as their last frame in the grid.

---

## 5. Sync, saving, offline

**Ops** are the only way to change a scene, from the editor and from MCP alike:

```ts
type Op =
  | { opId: string; type: "put";    item: Item }                      // create or replace
  | { opId: string; type: "patch";  id: string; fields: Partial<Item> } // field-level, e.g. move
  | { opId: string; type: "delete"; id: string };
```

- **Server rules:**
  - Ops are applied in arrival order.
  - A `patch` merges field by field, so two people moving and recolouring the same item both win.
  - A `put`/`patch` on a deleted item is ignored (delete beats edit).
  - An `opId` seen before returns OK without being applied again.
- **Editor:** each change is applied locally first and appended to an **outbox in `localStorage`**. The outbox is
  flushed **2 s after the last change**, and immediately on **Save**. A drag sends one op when it ends.
- **Polling:**
  - The editor calls `GET /api/scenes/:id?since=<rev>` every **2 s**. The answer has changed items, tombstones, the vote state and `agent_at`.
  - The client applies the server items, then re-applies any still-pending outbox ops on top.
  - MCP and teammate edits show up within about 2 s.
- **Status pill** (top-left): Saved · Saving… · Offline, N changes kept on this device · Editing paused for voting.
  On HTTP 423 (voting) the outbox keeps the ops and retries when editing reopens.
- **Wall:** `GET /api/wall?since=<seq>` every **3 s** returns the changed scenes (meta + items). A tile whose rev
  changed gets the glow and "Updated" badge for 20 s.
- **Load:** 40 editors × 0.5 req/s + the wall ≈ 25 req/s of small SQLite reads, fine on one small machine.

---

## 6. HTTP API

All JSON. Editor calls carry the scene key in `X-Scene-Key`. Admin calls need the admin cookie.

| Method & path | Purpose |
|---|---|
| `POST /api/join {nickname}` | Find or create the scene by `name_key`. Returns `{scene, key, isNew, editors}`. Nickname: 2–16 chars of letters, digits, space and `- _ . &` |
| `POST /api/scenes/:id/base {baseId}` | Pick or switch the base scene |
| `GET /api/scenes/:id?since=rev` | Poll own scene (§5) |
| `POST /api/scenes/:id/ops {ops}` | Apply ops → `{rev, results}`. Returns 423 while voting |
| `POST /api/items/:id/status {status}` | Sandbox reports a runtime error or pause |
| `GET /svg/:itemId/:rev.svg` | Sanitised SVG. Headers: `Cache-Control: immutable`, `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; sandbox`, `nosniff` |
| `GET /api/wall?since=seq` | Wall poll (no keys in the answer) |
| `GET /api/vote` · `PUT /api/vote/ballot` | Vote state, candidates and own ballot · save the ballot `{first, second?, third?}` |
| `POST /api/admin/login {pin}` | 4-digit PIN → HttpOnly session cookie |
| `POST /api/admin/scenes/:id/hide {hidden}` | Eye toggle |
| `POST /api/admin/vote {state}` | `closed` → `open` → `revealed`, or back to `closed` (reopens editing) |
| `GET /api/admin/results` | Points, places, ballot count |
| `GET /api/admin/export` | **Could:** all scenes as JSON, to keep after the event |

**Rate limits are per scene, never per IP**, because the whole meetup sits behind one Wi-Fi NAT. Ops are capped at
30/s per scene. After 5 wrong PIN tries in total, the PIN form locks for 60 s.

---

## 7. MCP server

- **Endpoint** `POST /mcp/:key`: Streamable HTTP, **stateless** (a new `McpServer` + transport per request,
  `sessionIdGenerator: undefined`). The key in the URL picks the scene, so setup needs no headers. Check the
  current SDK README for exact import paths.
- **Server `instructions`** cover:
  - what the app is, the 1920×1080 stage, the 4 layers, and "call `get_my_scene` first"
  - style rules: flat, chunky, toy-like, the style A palette, no outlines thinner than 4 px
  - SVG limits: ≤ 150 KB, no external references; animated SVG (SMIL/CSS) is welcome

  They are short and repeated in the tool descriptions, because not every client reads server instructions.
- Every tool call updates `agent_at`, which lights "Agent connected" in the editor's AI tab.

| Tool | Input → output |
|---|---|
| `get_my_scene` | `{include_snapshot?}` → base scene description, **anchors**, layers, items (id, kind, name, layer, box, status), vote state, snapshot PNG (**Could**) |
| `get_guide` | `{topic: style\|svg\|code\|tixy\|placement}` → longer how-to with examples |
| `list_stickers` | `{query?}` → library stickers (id, name, tags) |
| `add_sticker` | `{sticker, at, width?, layer?}` → id |
| `add_svg` | `{svg, name, at, width, layer?, effects?}` → id, or sanitiser errors |
| `add_code` | `{code, name, at, width, height, layer?}` → id. The server first compiles it with `new vm.Script(...)` (compile only, never run) and returns syntax errors |
| `add_tixy` | `{expr, name, at, width, height, cols?, rows?, shape?, colors?, layer?}` → id |
| `update_item` | `{id, …fields}`: move, resize, layer, effects, new svg/code |
| `delete_item` | `{id}` |
| `get_sketches` | → each sketch: id, box, nearby anchor, hint, strokes as SVG path |
| `replace_sketch` | `{id, svg}` → the sketch becomes an `svg` item in the same box and layer |

**`at`** is an anchor name (`"roof_left"`), `{anchor, dx, dy}`, or `{x, y}`:
- A *surface* anchor (ground, roof, windowsill) puts the item's bottom centre on the point.
- An *area* anchor (sky, wall) centres the item and spreads out repeated items.

Runtime errors of code items come back through `status` in `get_my_scene`, so the agent can fix its code.

**Connect panel commands** (URL = `https://<host>/mcp/<key>`):
- Claude Code: `claude mcp add --transport http xmas <URL>`
- Codex: `codex mcp add xmas --url <URL>`
- Gemini CLI: `gemini mcp add --transport http xmas <URL>`
- Cursor `~/.cursor/mcp.json`: `{"mcpServers":{"xmas":{"url":"<URL>"}}}`
- VS Code `.vscode/mcp.json`: `{"servers":{"xmas":{"type":"http","url":"<URL>"}}}`
- Claude app: Settings → Connectors → Add custom connector → paste the URL
- Anything else: "Connect to the MCP server at <URL> and decorate my Christmas scene."

**Without an agent:**
- **Copy AI prompt** copies a prompt with the scene description, anchors and format rules, ending with "answer with
  one SVG" (or code, or tixy).
- **Paste SVG / code** detects the type: `<svg` → svg, `function draw` → code, a single expression using
  `t, i, x, y` → tixy. It shows a preview, then "Add to scene".

---

## 8. Code and tixy sandbox

- **Code contract:**
  - The code defines `function draw(ctx, t, w, h)`. `t` is seconds.
  - Top-level code runs once, so `let` state persists between frames.
  - Helpers in scope: `lerp, ease, spring, loop, noise, rand(seed), TAU, PALETTE`.
  - The canvas is cleared before each frame.
- **Tixy contract:** `(t, i, x, y)` with the `Math` functions in scope. The return value can be:
  - a number (tixy rules: size, and sign → colour)
  - a colour string
  - an emoji
  - `{size, color, shape}`
- **One worker per scene view**, loaded from `/sandbox.js`.
  - The worker has its own response header `Content-Security-Policy: script-src 'self' 'unsafe-eval'; connect-src 'none'`: it can compile user code but can't reach the network.
  - Before compiling, the worker also deletes `fetch`, `XMLHttpRequest`, `WebSocket`, `importScripts`, `EventSource`, `indexedDB` and `caches`.
- Canvases go to the worker with `transferControlToOffscreen()`, at most 960×540 px each.
- **Budget:** the worker measures each item every frame.
  - Over 8 ms on average → throttled to 15 fps.
  - Over 25 ms → paused with status `paused: too slow`.
- **Watchdog:** the worker sends a heartbeat every frame.
  - If none arrives for 1 s (an endless loop), the main thread terminates the worker.
  - It marks that scene's code items `paused` and restarts only the tixy items.
  - Editing an item clears its paused state.
- **Details decided while building (step 14):**
  - Helpers: `lerp(a,b,k)`, `ease(k)` (in-out cubic), `spring(k)` (0..1, overshoots), `loop(t, period=1)` (sawtooth 0..1),
    `noise(x,y?,z?)` (Perlin, **0..1**), `rand(seed)` (returns a function giving 0..1), `TAU`, `PALETTE` (frozen object:
    `skyDark sky moon snow snowBlue wood pine pineLight bulbRed bulbYellow bulbGreen red yellow green greenLight navy wall gold silver bronze`).
    Tixy has the same helpers plus every `Math` function and constant (bare `sin`, `PI`, ...).
  - Code: `draw(ctx, t, w, h)` gets `w,h` = item box in stage px and the context is pre-scaled to them; the canvas backing store is at most 960x540 px.
    User code is compiled inside an inner function, so `const lerp = ...` at top level is fine.
  - Tixy: `y = 0` is the top row; a boolean `true` counts as 1; an arrow function `(t,i,x,y) => ...` or a body with `return` is accepted too.
    Colour string = `#hex`, `rgb()/hsl()...` or a CSS name; any other short string is drawn as a glyph.
  - Blocked in the worker (deleted and shadowed in the compile scope): the §8 list plus `postMessage, Worker, SharedWorker, BroadcastChannel, WebTransport, close, self, globalThis`. It is a guard against accidents, not a hostile-code boundary.
  - Budget: the first 3 frames of an item get 4x the pause limit (JIT warm-up). A throttled item stays throttled until edited.
  - The worker posts `busy {id}` before running user code, so after a watchdog kill only the item that was running is marked `paused: endless loop?` and all others are re-attached on a new worker (unknown culprit: all code items paused, tixy restarted). The same code is not run again until edited.
  - Integration: `<Stage>` wraps itself in `<SandboxProvider onStatus={onCodeStatus}>` (one worker per Stage); `stage/CodeCanvas.tsx` renders `<SandboxCanvas>` from the provider's host and shows a status badge. `Stage` takes an optional `onCodeStatus(itemId, status)` for the editor to report statuses to the server.
  - Canvases transfer only once: `<SandboxCanvas>` creates a fresh `<canvas>` in an effect (StrictMode-safe) and re-creates it when the host says `onReattachNeeded`.
- Errors (`error: ReferenceError … line 3`) show on the item in the editor and go to the server through the status
  endpoint.

---

## 9. Security and limits

- **App CSP:** `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; worker-src 'self'; frame-ancestors 'none'`.
- **SVG sanitiser** (server, before storing):
  - Parse as XML. The root must be `<svg>`.
  - Keep only an allowlist: shape, gradient, filter, text, `use`/`symbol` and animation elements.
  - Drop `script`, `foreignObject`, `iframe`, every `on*` attribute, and any `href` that isn't `#…` or `data:image/(png|jpeg|gif)`.
  - Strip `@import` and external `url()` inside `<style>`.
  - Add a `viewBox` if it's missing.
  - Limits: ≤ 150 KB and ≤ 5000 elements.
  - `<img>` rendering plus the CSP on `/svg/` mean a case the sanitiser misses still can't run script.
- **Limits:** 300 items per scene, 3 MB of SVG per scene, 20 KB per code item, request body ≤ 1 MB.
- **More limits** (constants in `shared/limits.ts`; everything per scene or global, never per IP, because the whole meetup shares one NAT):
  - **Scene data budget:** `MAX_SCENE_DATA_BYTES` = 1.5 MB of stored `data` JSON over the live items of a scene (svg markup has its own 3 MB budget). Over it: op error `too_much_data`. A write that does not grow an item is always allowed.
  - **Points:** ≤ 2000 per brush/lights item and per sketch stroke; a sketch has ≤ 4000 in total over `points` + `strokes` (the first stroke is stored twice, so the pen client keeps its strokes to 2000 in total). The brushes simplify with RDP (2.5 px), so normal strokes stay far below.
  - **Image kind:** only `data:image/(png|jpeg|gif|webp);base64,...`, ≤ 300,000 chars. No URLs.
  - **Ids:** item ids, sticker ids (and scene ids in ballots) match `^[A-Za-z0-9_-]{1,64}$`.
  - **Tombstones:** items deleted more than 10 min ago lose their svg rows and `data` (purged at most once a minute, on any write). Until then their svg rows count against the 3 MB SVG budget. A scene may ever create 2000 item rows (live + deleted), so put/delete loops cannot grow the DB.
  - **Whole wall:** at most 400 scenes (a NEW nickname then gets 503 "The wall is full"). Creating NEW scenes goes through one token bucket (30 per minute, burst 60, 429 when empty). Joining an existing nickname is never limited.
  - **Op rate:** one per-scene token bucket (30 ops/s, burst 120) lives in `applyOps`, so the editor API (429 + `Retry-After`) and MCP (tool error "Slow down ...") share it.
  - **Item status** (`POST /api/items/:id/status`): at most 2 changes per item per 5 s (the newest one is applied later, not lost); ignored while voting is open or revealed (it would only bump `seq`; the wall does not show statuses).
  - **Ballots:** a scene may vote only if it has a base and at least one live item (403 `empty_scene`, the phone shows the message).
  - **Admin PIN:** 5 wrong tries lock that IP for 60 s; a global safety lock (50 wrong tries in 10 min, 60 s) catches spreading across IPs. A request with a valid admin cookie is never blocked by either. Production without `ADMIN_PIN`: login returns 503, never the dev PIN.
  - **SVG filters:** `feGaussianBlur`/`feDropShadow` `stdDeviation` ≤ 50, `feTurbulence` `numOctaves` ≤ 4, `feMorphology` `radius` ≤ 20, `feConvolveMatrix` `order` ≤ 5, `feDisplacementMap` `scale` ≤ 200 (clamped, with a warning). Nesting ≤ 64 levels. `cleanCss` repeats until the text stops changing (so `@imp@import;ort` cannot re-form).
  - **Sandbox worker:** user code is strict mode, `Function`, timers, `requestAnimationFrame`, `queueMicrotask`, `OffscreenCanvas`, `createImageBitmap`, `SharedArrayBuffer`, `WebAssembly` are shadowed or deleted, `eval` and every `Function.prototype.constructor` (also async/generator) throw; the canvas backing store is re-clamped to 960×540 before and after each frame. Assigning to an undeclared variable is now a ReferenceError (strict mode).
  - **Client requests:** every request times out after 15 s (own combined abort controller, no `AbortSignal.any`). A save that gets 403/404 stops retrying: status `offline`, `lastError` set, ops stay on the device; a later successful poll resumes.
- **Nicknames** are only ever rendered as text. Admin hide is the moderation tool.
- **Who can edit:** anyone who types a nickname edits that scene. That is the team feature, by design. The scene key
  mainly keeps the wall API from handing out edit rights.
- `ADMIN_PIN` comes from an env var. The session cookie is HttpOnly and SameSite=Strict.

---

## 10. Screens

All in style A. "Prototyped" means a file in `design/prototypes/` shows it.

- **Join** (prototyped):
  - Flow: nickname → if the name exists, a "join the team" sheet → base scene picker → editor with 3 first-visit tips.
  - A returning device skips the nickname (stored in `localStorage`, with a "Not you?" link).
- **Editor** (prototyped):
  - Portrait and landscape as on the canvas. The open panel may take about 40 % of the screen, because it covers
    the scene and collapses.
  - Laptop: docked panel and drag and drop.
  - Keys: Delete, Cmd/Ctrl+Z (own undo stack of inverse ops), Cmd/Ctrl+D, arrows to nudge, `[` `]` for order.
- **Editor round 12 (user feedback):**
  - Tab bar: Add, Brushes, **Magic pen** (own tab, `PenTab`, the drawing tool forced to the pen), Edit, Layers. The Brushes tab no longer lists the pen (a stored `pen` pref falls back to Snow).
  - **AI & code** is a top-row button (`AiButton`: nickname pill, AI & code, 3D, laptop Layers combo), data-tip `ai-tab`. It opens the `ai` tab content; gold while shown; tapping again closes the panel on phones and returns to `prevTab` on the laptop.
  - Tapping an item on the scene (`pickItem` in `actions.ts`) always switches to the Edit tab and opens a collapsed panel. Phone portrait: the sheet is opened too (it covers the scene, it does not re-fit it), except when the item is zoomed in so low that the open sheet would hide it: then only the tab switches. Code/tixy items get an "Edit code" button in Edit that opens AI & code on the Code/Tixy sub-tab (the section loads the selected item when it mounts).
  - Adding never selects (stickers, creations, code, tixy, paste, brushes). A toast says it landed. Code/Tixy "Update in scene" targets `loadedId`, not the selection. Duplicate from Edit/toolbar/Ctrl+D still selects the copy (it is an edit action).
  - Nickname menu: Help (replays tips), Change background, Log out (no more `?` button, no "Not you?" row).
  - Hover effects (lift + brighten / tint, `cursor: pointer`) live in `@media (hover: hover) and (pointer: fine)` blocks at the end of `editor.css`, `ui/theme.css`, `wall/wall.css`, `vote/vote.css`; they use the `translate` property so they do not fight the pressed `transform`.
- **Edit tab:** selected item's name and layer, effect chips (Sway, Glow, Blink, Spin, Bob), Size and Turn sliders.
- **AI & code tab:**
  - Agent status light; the MCP URL with Copy; agent chips that show the matching command.
  - Copy AI prompt; Paste SVG / code.
  - Write code: a textarea with Run and inline errors.
  - Tixy panel: expression, grid, shape, colours, and examples from `christmas-screensaver.md` §6.
- **Brushes:**
  - Draw with one finger while the Brushes tab is open; two fingers pan.
  - Magic pen makes a `sketch` item with a dashed box, the text "Ask your AI to make it nice" and an optional hint field.
- **Voting on the phone** (prototyped): banner sheet when voting opens → rank 1st/2nd/3rd → check & send → sent.
- **Wall** (prototyped): grid, side menu, focus, eye, Updated glow, QR. Built in code in the same style:
  - **PIN screen**: 4 big digit buttons.
  - **Wall round 13 (user feedback):** `/wall` opens without a PIN (`GET /api/wall` is public). The PIN (same 4-digit screen, now a modal with Cancel/Esc, `wall/adminAccess.tsx`, `useRequireAdmin().run(action)`) is asked only for opening/closing/revealing/resetting voting, the Christmas surprise button and hiding/unhiding scenes; the pending action runs after a correct PIN, and a 401/403 from an admin call asks again. State at load from `GET /api/admin/me`. The side menu is small (about 148 px at 1280x720, 48 folded). Clicking the focused scene again (menu or tile) goes back to the grid. The auto-tour has no progress line any more: a small round clock (yellow wedge fills, navy hand turns once per scene interval, restarts per scene) sits top-right, away from the QR and the name pill.
  - **Auto-tour**: full-screen scene for 8 s each, crossfade, big nickname, QR stays; updated scenes first.
  - **Voting overlay**: "Vote on your phone" + QR + ballot count.
  - **Results**: podium reveal 3rd → 2nd → 1st, with the scenes playing live.
- **Christmas surprise (Čert):**
  - A client-only overlay on the wall. The character is an SVG in parts (body, horns, tail, chain, sack, legs, hands,
    open mouth) with a CSS walk cycle and attack poses (punch, throw, fire breath).
  - A small control bar (top centre of the wall area): **Walk** (1, default), **Coal hands** (2), **Fire** (3), and
    **Call Čert here** (C) when he is not in the current view. A hint pill under it says what a click does.
  - Walking never breaks anything. Weapons only work in the focus view (one scene); in the grid they are disabled
    ("Open a scene to attack").
  - **Coal hands:** click a point in the scene: he walks so his sooty black fist reaches it and slams; items within
    ~190 stage px fly off, the scene shakes, and a pile of coal lumps (with a soot blot) lands there and stays.
  - **Fire:** click a point: he throws fire, alternating hands (a fireball on an arc) and mouth (a flame stream). Items
    within ~210 stage px burn (orange flicker, then charred); burning a charred item crumbles it to ash. A scorch mark
    fades after ~5 s.
  - Views: Čert is bound to the view he was called to (the grid, or one focused scene). Switching views (side menu,
    Esc, "Back to all tiles", double-click a tile) leaves him behind; "Call Čert here" or a click in the area brings
    him in from a side. While the surprise is on, single clicks in the wall area steer him (a double-click on a tile
    opens it); the side menu, title bar, "Back to all tiles" and tile eyes work as usual. Auto-tour: he and the bar hide.
  - Damage is remembered per scene while the surprise is on, so it also shows on the grid tile and when the scene is
    opened again. Turning the surprise off: he waves and walks out, items fly back, char fades, coal pops away.
  - Nothing is sent to the server.
  - Built in `web/src/surprise/` (`<ChristmasSurprise active containerRef view canAttack onOpenScene/>`, mounted by
    `WallSurpriseSlot`; dev page `/dev/surprise`). `controller.ts` = views, input, walking, attack choreography;
    `damage.ts` = per-scene damage; `fx.ts` = overlay particles. Decisions: the overlay is `position: fixed`, tracked to
    the area rect every frame, and has `pointer-events: none` (input is captured on `window` for targets inside the
    area, so it never blocks the side menu); items are animated with WAAPI only (transform with `composite: 'add'`,
    opacity, filter), so React-owned inline styles are never touched, moved items keep their damage, and restore =
    cancel; coal/soot/scorch live in a `.cert-marks` element inside each `.stage-box` (stage px); a 500 ms sweep
    re-applies damage to re-mounted stages; at most 24 items per hit, 140 coal lumps per scene, 140 live particles;
    `prefers-reduced-motion`: no walking, poses or particles, he fades and damage only fades.

---

## 11. Content

- **Base scenes:** `content/bases/<id>/` holds 4 layer SVGs (1920×1080) and `base.json`:
  `{id, name, description (for agents), palette, anchors: [{name, kind: surface|area, x, y, w, h, layer, note}]}`.
  - Village anchors, for example: `sky, moon, roof_left, roof_right, chimney, door_left, between_houses, ground, ground_left, ground_right, hills`.
  - Placeholder art for all 4 is in `design/prototypes/JoinFlow.dc.html` (320×180, scale ×6).
- **Stickers:** about 30 SVGs in style A (flat shapes, the palette, chunky).
  - Examples: tree, star, gift, snowman, reindeer, sleigh, bell, bauble, candy cane, gingerbread, stocking, wreath,
    mug, penguin, fox, owl, lamp post, sign, snowflake, moon, house, elf hat, cookie, present pile, candle, angel,
    train, robot elf, laptop with a Santa hat.
  - `stickers.json` holds id, name, tags, category and default width.
  - Categories: Popular, Decor, Weather, Characters, My creations.

---

## 12. Build plan: components in order

Build the components one by one, in this order. Each step ends deployed and working. **Must** = the meetup
works without it failing. **Should** = the fun extras; cut these first if time runs out. **Could** = only with time left.
Step 3 can run in parallel with everything (a separate agent). Steps 8–9 (editor) and 10 (wall) can also run in
parallel once steps 4–6 are done.

### Step 1: Skeleton and deploy (Must)
- Builds: repo layout from §2, Express server serving a Vite React app, SQLite file on the volume, deploy to the host.
- Done when: the app's URL opens over HTTPS on a phone and the server survives a restart with its DB intact.

### Step 2: Shared types and limits (Must)
- Builds: `shared/types.ts` (Scene, Item per kind, Op, vote state), `limits.ts` (§9), anchor types.
- Done when: server and web both import them; `tsc` passes.

### Step 3: Content pack v0 (Must, parallel)
- Builds: 4 base scenes with layer SVGs + `base.json` with anchors; ~30 stickers + `stickers.json` (§11).
- Depends on: step 2 (anchor format).
- Done when: every file loads as an `<img>` and looks right on the 1920×1080 stage.

### Step 4: `<Stage>` renderer (Must)
- Builds: scaling, 4 layers, base scene layers, sticker/svg items, effects, the 3D layer view transform (§4).
- Depends on: steps 2, 3 (one base scene is enough to start).
- Done when: a hard-coded scene renders the same in a 390 px box and full screen, and the 3D toggle animates.

### Step 5: Server core (Must)
- Builds: DB schema (§3), `join`, `base`, `ops` (field-level patch, tombstones, idempotent opIds), scene poll, wall
  poll, `/svg/` route with the sanitiser (§9), per-scene rate limits.
- Depends on: steps 1, 2.
- Done when: a script can join, send ops twice (applied once), poll changes, and get a sanitised SVG back.

### Step 6: Sync client (Must)
- Builds: local store, outbox in `localStorage`, 2 s debounce + Save flush, 2 s polling with re-applying pending ops,
  status pill states, offline badge (§5).
- Depends on: step 5.
- Done when: two browsers editing one scene converge; going offline, editing, and reconnecting loses nothing.

### Step 7: Join flow (Must)
- Builds: nickname screen with dice, "already has a scene" sheet, base scene picker, remembered nickname, "Not you?".
- Depends on: steps 4, 5, 6. Prototype: `JoinFlow.dc.html`.
- Done when: a new nickname lands in an empty scene with the chosen base, an existing one joins that scene.

### Step 8: Editor shell (Must)
- Builds: portrait sheet, landscape rail + panel, laptop docked panel; tabs; collapse; corner pill + Save; zoom pill,
  double-tap, pinch, pan, minimap; "turn your phone" tip.
- Depends on: step 4. Prototypes: `PhonePortrait.dc.html`, `PhoneLandscape.dc.html`.
- Done when: the layout matches the prototypes on a real iPhone and Android phone in both orientations, and the
  scene starts whole in portrait.

### Step 9: Editing items (Must)
- Builds: Add tab (categories, search, tap to place in the view centre, drag in on laptop); select; move, pinch-resize,
  rotate; floating toolbar (effects, forward, back, delete); Edit tab (§10); Layers tab with active layer and 3D view.
- Depends on: steps 6, 8.
- Done when: a user can build a decorated scene by hand on a phone and every change survives a reload.

### Step 10: Admin wall (Must)
- Builds: PIN screen, tile grid with 3 s polling, Updated glow + badge, focus view with big nickname, side menu with
  focus and eye, hide/unhide via API, QR tile from the public URL.
- Depends on: steps 4, 5. Prototype: `ToyWall.dc.html`.
- Done when: phones joining and editing show up on the wall within a few seconds, and hidden scenes disappear.

### Step 11: MCP server (Must)
- Builds: stateless Streamable HTTP endpoint, server instructions, tools from §7 except the sketch tools, anchor
  placement, `agent_at`.
- Depends on: step 5.
- Done when: Claude Code, Codex and the Claude app (custom connector) connect to the deployed URL, read the scene and
  add an SVG on the roof that appears in the editor and on the wall.

### Step 12: AI & code tab (Must)
- Builds: Connect panel (URL, Copy, per-agent commands, status light), Copy AI prompt, Paste SVG / code box with type
  detection and preview.
- Depends on: steps 9, 11.
- Done when: a user without an agent can paste an SVG from a chatbot and see it in the scene.

### Step 13: Voting (Must)
- Builds: vote state machine, edit freeze (423), ballot API with validation, phone screens (opens sheet, rank, check &
  send, sent + ballot count), wall voting overlay, results podium with the tie-breaker.
- Depends on: steps 7, 10. Prototype: `VoteFlow.dc.html`.
- Done when: a full round (open → ballots from several phones and a team → close → reveal) gives the right places.

### Step 14: Code and tixy (Should)
- Builds: sandbox worker with CSP, budget and watchdog (§8); code and tixy items in `<Stage>`; Write code and Tixy
  panels; `add_code` / `add_tixy` tools; status reporting.
- Depends on: steps 4, 11, 12.
- Done when: a snowfall tixy and a `draw()` animation run on the phone and the wall, and `while(true){}` only pauses
  that item.

### Step 15: Auto-tour (Should)
- Builds: full-screen tour on the wall (§10), start/stop from the title bar.
- Depends on: step 10.

### Step 16: Christmas surprise / Čert (Should)
- Builds: the 2D character, walk-to-click, view binding + "Call Čert here", coal hands and fire weapons (focus view
  only), restore on exit (§10). Wall only.
- Depends on: step 10.

### Step 17: Brushes and magic pen (Should)
- Builds: Snow, Grass, Light string, Neon and Garland brushes; magic pen sketch items; `get_sketches` /
  `replace_sketch` tools.
- Depends on: steps 9, 11.
- Done when: "make my sketch nice" in an agent turns a scribble into an SVG in place.

### Step 18: Polish (Should)
- Builds: first-visit tips (spotlight, 3 steps, "?" to replay), laptop keyboard shortcuts, undo.
- Depends on: steps 7–9.

### Could (only with time left)
Agent snapshot PNG (resvg), image upload, follow-path effect, admin export, admin "lock scene", free-orbit 3D view.

### Before the meetup
Stop adding features first. Then:
- Run `scripts/loadtest.ts` (40 fake editors sending ops and polling for 10 minutes).
- Test on iPhone Safari, Android Chrome and a laptop.
- Back up the DB.
- Go through §13.

---

## 13. Meetup checklist

- Wall laptop: Chrome full-screen (kiosk), sleep and screen saver off, projector at 1920×1080, sound off.
- Open the wall, log in with the PIN, check that the QR scans from the back of the room.
- Seed one demo scene (e.g. "Santa's helpers") so the wall isn't empty when people arrive.
- Test the venue Wi-Fi with a phone. Keep the tunnel command ready.
- Have one agent connected beforehand (Claude Code) for a live demo: "ask your agent to draw a reindeer on the roof".
- After the event: export the scenes and wipe the DB.

---

## 14. Style A tokens

Taken from the prototypes in `design/prototypes/`.

- **Fonts:** Lilita One for headings, big buttons and nicknames on the wall; Nunito 600/700/800 for everything else.
- **Text:** navy `#17325C` (darker `#0B1D3A`); secondary `#4A5F80` and `#2C4A70`; error `#C42B34`.
- **Brand colours:**
  - Red `#D7322A`, bottom shadow `#9E1F19`.
  - Yellow `#FFC531`, shadow `#C98F00`.
  - Green `#187A43` (shadow `#0F5A30`) and `#22A45D` (shadow `#13703D`).
  - Disabled `#C9D3DE`, shadow `#A9B6C4`.
- **Phone background:** `#BFE6FB` with a white dot pattern: `radial-gradient(rgba(255,255,255,.6) 1.5px, transparent 1.6px)` on a 24 px grid.
  - Fields: `#EEF7FD`. Card shadow: `#8CC8EA`.
- **Wall background:** `#1F5FC4` with the same dots at 28 px; shadow `#123E85`.
- **Medals:** gold `#FFC531`, silver `#C9D6E3`, bronze `#E59A5C`.
- **Scene palette:**
  - Sky `#3A86E8` / `#6CB8F5`, moon `#FFE27A`.
  - Snow `#FFFFFF` / `#E6F6FF`, wood `#8A5A2B`, pine `#187A43` / `#2FA36B`.
  - Bulbs `#FF5A5A`, `#FFE27A`, `#5AE08F`.
- **Shapes:**
  - "Toy buttons": solid fill, no border, radius 14–18 px, hard bottom shadow `0 4–6px 0 <darker>` with no blur.
  - Chips and pills: radius 999 px.
  - Cards: white, radius 18–22 px, `0 5px 0 #8CC8EA`.
  - Touch targets at least 44 px.
- **Icons:** inline stroke SVGs, 2.2–3 px stroke, round caps. No emoji in the UI.
- **Motion:** pulse ring for "Updated" and the tips spotlight. Respect `prefers-reduced-motion`.

---

## 15. Risks

| Risk | Plan |
|---|---|
| Time | Follow the order in §12. Cut Should steps from the bottom up |
| Venue Wi-Fi | Public host, tiny payloads, offline outbox. Phones on mobile data still work |
| Wall laptop too slow with many code items | 10 fps in grid view, last frame only as a fallback |
| MCP client quirks | Stateless Streamable HTTP, tested with 3 clients in step 11. Copy prompt / Paste box always works |
| Someone vandalises a scene by typing its nickname | Admin hide. **Could:** admin "lock scene" |
| Bad SVG / code | Sanitiser + `<img>` + CSP; sandbox worker with watchdog |
