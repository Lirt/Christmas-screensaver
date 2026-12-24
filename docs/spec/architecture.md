# Architecture

## Stack

- **One TypeScript repo, one Node process** (Node 22.13+ for the built-in `node:sqlite`; the Docker image uses Node 24).
- **Server:** Express 5, `node:sqlite` (WAL mode), Zod for validation, `@modelcontextprotocol/sdk`, `@xmldom/xmldom`
  (SVG cleaning), `qrcode`, `nanoid`, the Vercel AI SDK (`ai` + `@ai-sdk/*`, one interface to all AI services). Run with `tsx`, no server build.
- **Web:** Vite, React 19, TypeScript, `zustand`. No router: `App.tsx` switches on the path (`/` phone app, `/wall`,
  and the dev pages). The wall, the dev pages, the editor and the AI / Gizmos code are lazy chunks, so phones download less
  (see "Load performance").
- **Layout:** `shared/` (types, Zod schemas, limits, anchor placement), `server/`, `web/src/`, `content/`, `scripts/`.
  Imported as `@shared`. One `package.json`, one `tsconfig.json` (`npm run typecheck`).
- **Why SQLite on one machine:** about 50 people need nothing more, and it avoids a database service. The cost is one machine and a few seconds offline per deploy.
- **Why public hosting:** phones may be on mobile data, and the Claude app's custom connector only reaches public URLs.

## Stage and rendering

- The stage is a fixed **1920x1080** box scaled with CSS into its container. The same `<Stage>` shows the editor,
  wall tiles, focus view, tour, vote cards and the podium.
- An item's `x, y` is its **centre**, `w, h` its size, `rot` in degrees, `flip` mirrors it sideways, and the
  optional `tiltX`, `tiltY` lean it in 3D (see Item tilt).
- **4 layers**, back to front: sky, back, middle, front. Each layer first draws the base scene's SVG for that
  layer, then the items sorted by `z` (then id).
- **sticker, svg:** `<img>`. SVG animation runs only where the quality tier allows it (see Performance); scripts never run.
- **brush, lights, sketch:** inline SVG drawn from the stored numbers. Points are stored relative to a box (`data.box`),
  so resizing only changes `w, h` and the drawing scales with it.
- **code, tixy:** a `<canvas>` drawn by a sandbox worker (below).
- **Effects:** sway, bob, spin, blink, glow, pulse. CSS animations on the item wrapper.
- **3D view:** the same layers with CSS perspective and a depth per layer.
- **Item tilt** (`web/src/stage/tilt.ts`): `tiltX` / `tiltY` are degrees, -70..70 (`MAX_TILT`), absent = 0 = flat.
  `tiltX > 0` tips the top edge back (a sign leaning back, a rug on the floor), `tiltY > 0` swings the right edge
  back (a door opening). CSS: `translate(x - w/2, y - h/2) rotate(rot) perspective(P) rotateX(tiltX) rotateY(tiltY)
  [scaleX(-1)]`, origin at the centre, so the picture is mirrored first, then tilted around its own centre lines and
  seen in perspective, and `rot` stays a turn in the picture plane. P = 2 x the item's larger side: the look does
  not depend on the item's size and the nearest corner stays well in front of the eye (at 70 deg on both axes the
  far edge is ~0.8x, the near one ~1.3x). Flat items get exactly the old transform (no 3D layer). Effects run inside
  the tilted plane. Every kind tilts. GL draws the same as a projective 3x3 matrix (`gl/effects.ts` `Mat` = 6
  affine or 9 projective numbers; the vertex shader passes the matrix's third row as clip-space w, so the GPU does
  the divide and perspective-correct texture lookup); texture size for a tilted quad comes from its longest projected
  edge. GL redraws the whole stage on change, so there is no per-item dirty box to grow. Hit-testing: the DOM / GL
  hit boxes carry the same CSS transform, so the browser hit-tests the projected quad. Flip upside down of a tilted
  item also negates both tilts (rotate(180) moved in front of the tilt flips their sign), so it keeps leaning the
  same way. Stored in `items.tilt_x`, `tilt_y` (NULL = flat; added by a startup migration); items read back carry the
  fields only when non-zero.
- **Grid mode** (wall tiles, picker cards, vote cards) is cheaper: static art, static glow, lighter lights and neon
  sprites, code and tixy at 10 fps; below the high tier its decorations also hold still.

## Performance

Built for weak phones (e.g. Helio G85 / Mali-G52, DPR 2) and a wall with many tiles. What costs the most, measured
with throttled Chrome traces: (1) animated SVG inside `<img>` (the base layers' twinkles, the candle and lamp-post
stickers, AI SVGs): every animation frame restyles the SVG document and repaints the whole image, and everything
sharing its paint layer is re-rastered with it; (2) every running CSS animation costs main-thread style work each
frame, even a composited one, times every tile on the wall; (3) filters over animated content.

- **Quality tier** (`web/src/stage/quality.ts`): `high`, `medium` or `low` for the whole page, as `getQuality()`,
  `subscribeQuality()`, `useQuality()` and a `q-high|q-medium|q-low` class on `<html>`. Every device starts on
  `high` (decided 2026-12-15); the governor below steps slow devices down. `?quality=high|medium|low` forces a tier (kept in localStorage; `?quality=auto`
  clears it).
- **Governor** (`startQualityGovernor()`, started once in `main.tsx` for the phone app and the wall): a
  requestAnimationFrame sampler, only while the page is visible. It ignores the first 3 s and 3 s after a tier change
  or becoming visible, and intervals over 1 s. A 2.5 s window is bad when its median frame interval is over 26 ms or
  more than 25% of its frames take over 34 ms; two bad windows in a row step the tier down one level. It is paused while a hold is open (`holdQualityGovernor()`, the wall's Christmas surprise). It never steps
  back up (no oscillation), is off when the tier is forced, and logs every change to the console (`[quality] ...`).
- **Static art:** the server serves any base layer, sticker or stored svg item with `?static=1` without its
  animations (`server/svg-static.ts`: SMIL elements and CSS `animation` declarations removed; an opacity twinkle is
  frozen at its most visible value, a `display`/`visibility` toggle at visible). Cached in memory; same caching
  headers and CSP as the original. The client picks the URL with `stillSrc()` (`stage/svgInfo.ts`).
- **What each tier does:**

  | | high | medium | low |
  |---|---|---|---|
  | SVG art in editor, focus, tour | animated, each animated `<img>` on its own compositing layer (`.stage-anim`, detected from the file) | static | static |
  | SVG art in grid mode | static | static | static |
  | Item effects (sway, bob, spin, blink, pulse) | animated | animated; paused in grid mode | animated; paused in grid mode |
  | Glow | drop-shadow + pulsing light | same | static soft light, no filter |
  | Lights, neon | 4 twinkle groups, fine sprites | same | 2 groups, coarse sprites, halos do not twinkle |
  | Code, tixy | see the sandbox section | | |

- Menus (base picker, sticker library, …) show static images only. The picker cards are 4 stacked `?static=1` layer `<img>`s over the sky gradient (`StaticBase` in `JoinScreen.tsx`), mounted only near the visible part of the row; no `<Stage>`, no looping decorative animation.
- **Add tab (sticker library) must switch instantly** (decided 2026-12-15). All sticker tiles are mounted once (memoised
  `StickerTile`) and the category select or search only toggles `display:none`, so a switch never creates, fetches or
  re-parses an `<img>` (remounting up to 131 SVG `<img>`s per switch re-parsed them on the main thread and, with a cold
  or evicted cache, re-requested them: 4 cycles at 20x CPU cold: p90 795 ms, max 1.4 s, 601 requests -> p90 91 ms,
  max 293 ms). Hidden `loading="lazy"` images do not load until first shown. When the editor opens, `warmStickerThumbs()`
  (`editor/stickers.ts`) fetches and decodes every `?static=1` thumbnail in idle time (6 per idle callback) and keeps the
  `Image`s alive so the browser does not drop the parsed SVGs. `/content` is cached for 1 h in production (5 min in dev)
  with `stale-while-revalidate=86400` (`CONTENT_MAX_AGE` in `server/svg-static.ts`).
- **Offscreen stages** (one shared IntersectionObserver in `Stage.tsx`) get `stage-off`, which pauses their CSS
  animations. The editor pauses decorations during a gesture (`stage-busy`) and makes the stage one layer while the
  view moves (`stage-moving`).
- **No permanent big layers:** `.stage-anim` uses `will-change: opacity` (a `will-change: transform` layer keeps its
  raster scale and blurs on zoom), only on animated pictures and only on high. 3D styles stay off in the flat view
  (many 1920x1080 layers crashed iOS Safari).
- **React:** items are memoised by identity; a drag changes one item and one layer's array, so only that item
  re-renders.
- **Measuring:** `scripts/perf-seed.ts` and `scripts/perf-measure.ts` (operations.md). On a fast Mac with CPU
  throttling (main thread busy, 10 s): phone editor at 6x 15% before, 14% / 3% / 2% on high / medium / low; base picker
  9% -> 1%; wall with 15 heavy scenes at 2x 72% -> 24-29% on high, 2% on medium. Forced to 40x, the wall ran at 3 fps;
  the governor stepped it to medium and it ran at 45 fps.
- **Long wall runs (2026-12-15, 30 heavy scenes, M4 Mac, headed Chrome, 12 min soak: grid, tour, focus, vote,
  surprise, an edit every 4 s):** no leaks (JS heap back to 13-25 MB, documents ~300, workers 3, blob URLs ~250
  bounded by the sprite cache, GL textures held at the 256 MB budget, server RSS ~100 MB, wall poll 0.5 KB idle /
  ~15 KB per changed scene). What made the wall drop to `low` for the rest of the evening was not the steady state:
  - the tile "Updated" pulse animated `box-shadow`, which repainted the whole tile every frame: with 2-5 glowing tiles
    the grid went 59 -> 42 fps (main thread 98%). Now a steady ring plus two pre-drawn glows cross-faded by opacity
    (compositor only); the scene clip moved from `.wall-tile` to `.wall-tile__stage` so the glow sits outside the tile.
    Grid with edits: 42 -> 59 fps at 1x.
  - Čert over the grid: his animated SVG parts repaint every frame and each repaint re-layerizes the whole page;
    with ~640 decoration animations in 30 tiles (paused ones keep their layers too, so the lower tiers do not help)
    he ran at 21-25 fps. While the surprise is on, grid tiles' item effects and light halos are `animation: none`
    (decided 2026-12-15: a minute of still tiles beats a stuttering show; damage effects are WAAPI and keep
    running): 57 fps at 1x, ~26 fps at 2x CPU.
  - The governor is held during the surprise (`holdQualityGovernor()`, `WallSurpriseSlot`), then settles 3 s.
  After the fixes the soak stays on `high` through grid, tour (60 fps), focus (57-58) and vote (60).

### Load performance

People scan a QR code and open the app on venue Wi-Fi or mobile data, so the first load is kept small.

- **Chunks** (`web/src/lazy.ts`): the entry (`index-*.js`: React, join screen, stage with the GL code, sync, ui; about 100 KB
  brotli) is all a new phone needs for the join screen. The editor (`EditorScreen`, panel, tabs, brushes; ~25 KB br) and
  the vote layer are separate chunks that `JoinScreen` prefetches when the browser is idle (600 ms after it shows), so
  they are there when the person taps "Start decorating"; a returning phone asks for the editor straight away
  (`Suspense` fallback: the plain `bg-phone` background). The AI dialog, the Gizmos tab and the tixy / code item editors
  with their examples (`examples-*.js`, ~25 KB br) are lazy too and `AiButton` prefetches them 2.5 s after the editor
  shows (not when the browser says `saveData`). `useAgentConnected` lives in its own file so the always-visible AI button
  does not pull the dialog in. The GL renderer stays in the entry: the join screen's stage and the renderer choice
  (`stage/gl/renderer.ts`) need it at start.
- **Stale chunks:** after a redeploy an open page may ask for a chunk that no longer exists. `main.tsx` reloads the page
  once (at most once a minute) on `vite:preloadError`; `/assets/*` that do not exist answer a real 404, never `index.html`.
- **Compression** (`server/compress.ts`, no dependency): `npm run build:web` writes `.br` (quality 11) and `.gz` (level 9)
  next to every text file of `web/dist` of 1 KB or more (a Vite plugin in `web/vite.config.ts`, so the Docker build
  does it too). `precompressedStatic` serves them with the right `Content-Type`, `Content-Encoding` and
  `Vary: Accept-Encoding` (brotli first, then gzip). `/content` files are compressed in memory in the background after
  start (brotli 9 / gzip 9); a request that beats its file gets the plain one. Dynamic text responses (JSON API incl.
  the wall feed, `/sandbox.js`, `/svg/...`, `?static=1` SVG) are compressed by a wrapper around `res.send` (brotli
  quality 4, gzip for bodies over 256 KB, nothing under 1 KB or over 8 MB); `/svg` and `/content` results are cached.
  ETag/304 and Content-Length are Express's own, computed on the compressed bytes. Images, fonts and MCP / streaming
  responses are never touched.
- **Caching:** `/assets/*` (hashed names) `public, max-age=31536000, immutable`; icons and manifest `public, max-age=3600`;
  `index.html` `no-cache`; `/content` 1 h + stale-while-revalidate (svg-static.ts), but the editor always revalidates `stickers.json`, so new stickers show at once; `/svg/...` immutable.
- **First paint:** `index.html` paints the phone background colour inline (no white flash before the CSS arrives) and
  preloads the three font files the first screen uses (Lilita One 400 latin, Nunito 700 and 800 latin: the build
  plugin `preloadFonts` finds their hashed names). The `@fontsource` CSS only declares unicode-range subsets, so a page
  downloads latin files (plus latin-ext when a sticker name needs it), never cyrillic or vietnamese.
- **Measured** (desktop Chrome, cache off, Pixel UA, CPU 4x, 9 Mbit/s / 60 ms "fast 4G" and 1.6 Mbit/s / 150 ms
  "slow"; bytes on the wire including headers, 3 s after the screen is ready): join screen of a new phone 780 KB ->
  212 KB, ready 0.90 s -> 0.50 s (slow: 4.0 s -> 1.5 s); returning phone, editor drawn 1.29 MB -> 440 KB, ready
  1.10 s -> 0.87 s (slow: 4.6 s -> 2.2 s); wall 1.14 MB -> 299 KB, tiles drawn 2.1 s -> 1.6 s (slow: 7.2 s -> 3.9 s).

### WebGL renderer

The scene picture can be drawn with WebGL (`web/src/stage/gl/`); the DOM renderer above stays as the fallback.

- **Hybrid:** only the picture moves to GL. The DOM keeps the editor hit boxes (empty `.stage-item[data-item-id]`
  boxes with the item transform, only when the stage takes pointer input) and the overlay (selection, handles,
  badges). Each `<Stage>` gets a `<canvas>` under `.stage-box`, sized CSS size x DPR, DPR capped by tier (high 2,
  medium 1.5, low 1.25). During a CSS view transition the scene reads the live computed transform every frame.
- **Choice** (`gl/renderer.ts`): `getRenderer()` / `useRenderer()` is `gl` or `dom`. `?renderer=gl|dom|auto`
  (kept in localStorage `xmas.renderer`). Auto = GL when a context is created without `failIfMajorPerformanceCaveat`
  and the startup probe passes. The console logs `[renderer] gl|dom (svg anim capture: smil=..., css=...)`.
  Falls back to DOM, for the rest of the page life, on: no context, context lost (`__xmasGl.lose()` simulates it),
  probe failure (Firefox: SMIL in an `<img>` does not tick for `drawImage`). The 3D view and the Christmas surprise
  (WAAPI on DOM items) always use DOM (`forceDom()` during the surprise).
- **Grid stages stay DOM** (wall tiles, phone vote cards): GL is for the editor, focus, tour and podium. With 15 wall
  tiles the Redmi 12C ran 7 fps in GL vs 23 fps in DOM, and a Mac was equal. `?glgrid=1` tries GL there
  (localStorage `xmas.glgrid`, `?glgrid=0` clears it).
- **One shared WebGL1 context** for all stages (premultiplied alpha, no AA). Present mode `copy` (default): the
  only GL stage on the page shows the shared canvas itself ("solo", editor, focus, tour); with more stages (wall
  grid, vote cards) each stage's region is copied with 2D `drawImage`. `?glpresent=bitmap` (OffscreenCanvas +
  `transferToImageBitmap`) was slower on the test phone (38 vs 51 fps) and is off by default.
- **Textures** (`gl/textures.ts`): keyed by family + content, sizes in x1.5 buckets from 32 px, max side 2048 on
  phones and 4096 on desktop, ref-counted LRU with a byte budget (desktop 256 MB, phones 128 / 96 / 64 MB by tier),
  at most 3 rasters in flight, unused for 60 s = deleted. While zooming the nearest ready size is drawn and the right
  size is rastered after the view settles (300 ms), so zoom stays crisp. Pictures raster like `Picture.tsx`
  (contain or stretch); brush / lights / sketch raster from the same markup as the DOM (`Drawn.tsx` parts); halos and
  neon use the Sprite drawers; the glow is a soft radial light plus a canvas-shadow raster.
- **Effects** (`gl/effects.ts`): sway, bob, spin, blink, pulse, glow and the AddFx bounce are matrix / alpha math
  that matches `stage.css` (same durations, easing, origins, per-item phase).
- **Animated SVG:** (1) *native*: art whose SMIL is only `<animate>` of opacity / fill / stroke (base twinkles, the
  lamp-post) is parsed in `gl/baseAnim.ts`; each animated element's box is measured, the art is rastered once
  without them ("holes") plus once per distinct value, and each region is drawn as a mix of two state textures at the
  SMIL time (no per-frame raster or style work). (2) *clock*: anything else (animateTransform, CSS keyframes,
  candle) keeps a live `<img>` attached at 1x1 px / opacity 0.001 and its animated regions are re-rastered with
  `drawImage` at the anim fps. Clocks are ref-counted, stop after 3 s unused, and are capped (high 6 on phones / 12
  on desktop, medium 4, low 3; the rest show their still frame).
- **Code / tixy** come from the sandbox frames hook (`useSandboxFrames`): `onPixels` (raw RGBA, `texSubImage2D`)
  when `SandboxHost.pixelsSupported`, else ImageBitmaps; `?glcode=frames|pixels` overrides.
- **Loop:** one requestAnimationFrame loop for all stages. A static stage draws only on change. Animated stages are
  capped (fx: live 60 / 30 / 30, grid 30 / 20 / 15; SVG anim: live 30 / 20 / 12, grid 10 / 8 / 6 fps by tier).
  Offscreen (shared IntersectionObserver), hidden-page and zero-size stages are skipped.
- **Debug:** `?gldebug=nocode,noanim,noraster` switches parts off for measuring; `__xmasGlStats()` gives texture
  and anim-raster stats.
- **Measured** on a Redmi 12C (Chrome, editor with the heavy perf-01 scene, 10 s, fps / frames over 33 ms): DOM high
  15.7 / 100%, DOM medium 38.8 / 52%, DOM low 40.1 / 44% (SVG art static below high). GL with all SVG animations:
  low 59.9 / 0%, medium 53-59 / 1-12%, high 44.2 / 34%. Code transport on the phone: pixels beat frames (low 59.9 vs
  48.5, medium 53-59 vs 54, high 44 vs 33 fps), so pixels is the default. Headless Mac at 6x CPU (phone editor, main
  thread busy): DOM high 17% / low 2%, GL high 36% / low 12% (GL also animates SVG art and runs code uploads on the
  main thread; DOM low keeps it all static); wall at 2x: DOM 28% / 2%, GL 27% / 10%.

## Data model (SQLite)

| Table | What |
|---|---|
| `scenes` | id, nickname (as first typed), `name_key` (lower-case, the identity), secret `key`, `base_id`, `hidden`, `rev`, `agent_at`, `created_at` |
| `items` | id, scene, layer, z, kind, x, y, w, h, rot, flip, tilt_x, tilt_y (NULL = flat), effects (JSON), data (JSON), status, rev, deleted (tombstone) |
| `svgs` | sanitised SVG markup per item and revision |
| `ops_seen` | op ids already applied (so a resend does nothing) |
| `ballots` | one row per scene: first, second, third |
| `settings` | the global `seq` counter, the vote state, admin sessions, AI wishes used in all (`ai_total`) and the admin's AI switch (`ai_off`) |
| `ai_usage` | AI wishes used per scene |

`seq` is one global counter. Every write bumps it and stamps the item and its scene, so "what changed since X" is one
indexed query for both the editor and the wall.

### Item kinds and their `data`

| Kind | Data |
|---|---|
| `sticker` | `{ sticker }` id from the library |
| `svg` | `{ name, svgRev }`. The markup is in `svgs` and served as a file |
| `brush` | `{ brush: snow / grass / neon / garland / poop / ice / sand / gravel / rock, color, size, points, box }`. Renderers (`stage/Drawn.tsx`, `stage/brushArt.tsx`) pick stamps by the index of the sample along the stroke (`hash01`), many small things share one `<path>`, and the sample count is capped (poop 90, rock 100, pebbles about 1500) |
| `lights` | `{ points, colors, twinkle, style?, box }` bulbs along a path. `style`: `string` (default, the Light string brush), `fairy` (Fairy lights, no cable), `led` (LED lights, dense points). Halo reach and bulb spacing depend on the style |
| `sketch` | `{ points, strokes, hint, box }` a magic-pen scribble (`points` is the first stroke, `strokes` all of them, `hint` the free-text description) |
| `code` | `{ name, code }` (max 20 KB) |
| `tixy` | `{ name, expr, cols, rows, shape: dot / square / star / flake / bulb, colors: [positive, negative] }` |
| `image` | `{ src, name }` a small data URL. In the format and the renderer, but no screen or tool creates it |

## Sync

**Ops** are the only way to change a scene, for the editor and MCP alike: `put` (create or replace), `patch`
(field by field), `delete`.

- Applied in arrival order. A patch merges field by field, so two people moving and recolouring the same item both win.
- A put or patch on a deleted item is ignored (**delete beats edit**). Deleted ids are tombstoned, which is why undoing a delete makes a new id.
- A repeated `opId` returns OK without applying again.
- **Editor:** applies a change locally, keeps it in an outbox in `localStorage`, sends it 2 seconds after the last change
  (or at once on Save). It polls `GET /api/scenes/:id?since=rev` every 2 seconds and re-applies unsent ops on top of the server state.
  Voting returns 423, so the outbox waits and retries when editing reopens. A rejected op is dropped and logged. A 403 or 404 on save stops the retry loop.
- **Wall:** polls `GET /api/wall?since=seq` every 3 seconds (not while the tab is hidden). It gets changed scenes with all their items (hidden scenes without items: the wall never draws them), and the ids of all scenes, so removed scenes disappear.
- **Phone voting** polls `GET /api/vote` every 3 seconds, and fetches the candidates' items once.
- Raw SVG travels in an op as a write-only `data.svg`. The server cleans it, stores it under a new revision and strips the field.
- Requests time out after 15 seconds. Each device sends an `X-Client-Id` so the server can count editors.

## HTTP API

All JSON. Editor calls carry the scene key in `X-Scene-Key`. Admin calls need the admin cookie.

| Route | Purpose |
|---|---|
| `GET /api/join` | `{ pinRequired }`: does the join screen need a user PIN |
| `POST /api/join` | Find or create a scene by nickname (and `pin`, with a user PIN on the server: 401 `pin_required` / `wrong_pin`). Returns the scene, its key, `isNew` and the editor count |
| `POST /api/scenes/:id/base` | Pick or change the base scene (a change erases the items) |
| `GET /api/scenes/:id?since=` | Poll own scene: changed items, deleted ids, vote state, built-in AI state and wishes left |
| `POST /api/scenes/:id/ops` | Apply ops. 423 while voting, 429 if too fast |
| `PUT /api/scenes/:id/layer-pick` | The layer the user picked (kept in memory, used by MCP as the default) |
| `POST /api/items/:id/status` | The sandbox reports a code error or pause |
| `POST /api/scenes/:id/ai`, `GET /api/scenes/:id/ai/:jobId` | Built-in AI: start a generation (202 + job id), poll its result |
| `GET /api/scenes/:id/prompt?type=` | The "Copy AI prompt" text (svg, code or tixy) |
| `GET /svg/:itemId/:rev.svg` | Cleaned SVG. Immutable cache, own strict CSP, `nosniff` |
| `GET /api/wall?since=` | Wall poll. Public, never contains keys |
| `GET /api/vote`, `PUT /api/vote/ballot` | Vote state, candidates, own ballot; save the ballot |
| `POST /api/admin/login`, `GET /api/admin/me`, `POST /api/admin/logout` | Admin session. `me` also returns the user PIN to a logged-in admin |
| `GET /api/admin/ai`, `POST /api/admin/ai` | Wishes used; switch the built-in AI on or off |
| `POST /api/admin/scenes/:id/hide` | Hide or unhide |
| `DELETE /api/admin/scenes/:id` | Remove a scene for good |
| `POST /api/admin/vote`, `POST /api/admin/vote/reset`, `GET /api/admin/results` | Vote state, clear ballots, results |
| `GET /api/admin/export` | Everything as one JSON file (no scene keys) |
| `GET /api/health` | `{ ok, seq }` |
| `POST /mcp/:key` | The MCP server |
| `GET /content/...`, `GET /sandbox.js` | Base scenes and stickers; the sandbox worker |

## Built-in AI

`server/ai.ts`, configured in the environment only (operations.md). Off unless `AI_PROVIDER` is set.

- **Library:** the Vercel AI SDK, one `generateText` call for Claude (`anthropic`), OpenAI (`openai`) and everything that
  speaks the OpenAI chat format (`compatible`: DeepSeek, Mistral, OpenRouter, a local Ollama...).
- **Jobs, not one long request:** an answer can take longer than the phone's 15 s fetch limit. `POST` returns a job id,
  the phone polls every 1.5 s. Jobs live in memory (15 minutes after they finish); a restart loses them and the phone
  says "try again". The server gives up after 3 minutes.
- **The result never goes into the scene from the server.** The phone shows it and adds it with normal ops, so undo,
  limits, the SVG cleaner and the voting pause need no second version. Replacing a sketch is a `put` with the same id
  (undo action `replace` in `editor/actions.ts`).
- **Prompt** (`buildAiPrompt` in `agent-text.ts`): our style and format rules, the base scene, the wish; for a sketch its
  strokes as one SVG path (at most about 600 points, text only, so any model works); for a change the current code or formula and
  its error. No nickname, no tools, no secrets: a wish that tries to trick the model can only spoil its own picture.
- **Answers are checked:** SVG goes through `sanitizeSvg`, code and tixy are compiled but never run (`code-check.ts`).
  Tixy comes back as JSON with the look, so "make it blue" can change colours; a bare formula works too.
- **Counting** in SQLite, so it survives restarts: 50 per scene, 1000 in all (adjustable). Counted when started; given
  back only when the service refused or was unreachable. Removing a scene does not lower the total. At most 3 at once
  per scene and 8 in all.
- **Phone side:** `web/src/editor/ai/genStore.ts` holds wishes outside the components, one slot per place, so a tab change loses nothing.

## MCP server

`POST /mcp/:key`: Streamable HTTP, **stateless** (a new server and transport per request). The key in the URL picks
the scene, so setup needs no headers. Server instructions and tool descriptions explain the stage, layers, style
rules (flat, chunky, toy-like, the palette, no outline thinner than 4 px), SVG limits and "call `get_my_scene` first".
Every call updates `agent_at`, which lights "Agent connected".

| Tool | Does |
|---|---|
| `get_my_scene` | Base description, anchors, layers, items with status, vote state, the layer the user picked |
| `get_guide` | Longer how-to: style, svg, code, tixy, placement |
| `list_stickers` | Search the library (same matcher as the Add tab: `stickerMatches` in `shared/search.ts`, case- and diacritics-insensitive, also over the Slovak `sk` words) |
| `add_sticker`, `add_svg`, `add_code`, `add_tixy` | Add things. Code and tixy are compiled (never run) first, so syntax errors come back |
| `update_item`, `delete_item` | Fix or remove. `update_item` and the `add_*` tools take `tiltX` / `tiltY` (degrees, clamped to +-70) |
| `get_sketches` | Each sketch: box, nearest anchor, description, strokes as one SVG path |
| `replace_sketch` | Turn a sketch into an `svg` item in the same box and layer |

**Placement (`at`)** is an anchor name, `{anchor, dx, dy}` or `{x, y}`. A *surface* anchor (ground, roof) puts the
item's bottom centre on the point. An *area* anchor (sky, wall) centres it and spreads repeats. The result is kept
inside the stage. Layer order of choice: explicit `layer`, the user's picked layer, the anchor's layer, middle.

## Code and tixy sandbox

- **Code** defines `function draw(ctx, t, w, h)` (`t` in seconds). Top-level code runs once, so `let` state persists.
  Helpers: `lerp, ease, spring, loop, noise, rand, TAU, PALETTE`. The canvas is cleared each frame.
- **Tixy** is `(t, i, x, y)` with all `Math` functions in scope. The result is a number (size, sign gives colour), a colour string, an emoji or `{size, color, shape}`.
- **A page-wide worker pool** (`web/src/sandbox/SandboxPool.ts`), not one worker per Stage. Every `<Stage>` has a light
  `SandboxHost` client; all hosts share a few workers loaded from `/sandbox.js` (a hand-written JS file the server serves
  with the limits from `shared/limits.ts` prepended, with its own CSP: it may compile code but has no network). Workers
  start lazily: a new one only when every worker already has 3 canvases, up to min(3, cores - 2) (2 on touch devices);
  least-loaded worker wins. Spare workers end after 20 s idle, so tour/focus/picker stages start without a spawn.
  Each canvas is an "attachment" with its own id (the same item can be on screen in two stages at once).
- **One frame loop per worker** with a time budget (`SANDBOX.tickBudgetMs`, 12 ms): the items that waited longest are
  drawn first, the rest wait for the next tick, so one heavy item cannot starve the others.
- **Pause what is not seen:** `<SandboxCanvas>` watches its box with one shared IntersectionObserver and tells the worker
  to skip the item while it is off screen (the canvas keeps its last picture). `<SandboxPause paused>` does the same for
  a whole subtree; the wall uses it (plus `.is-covered`: `visibility:hidden`, CSS animations paused) for the grid/focus
  view while the auto-tour or the "voting open" screen covers it. The tab being hidden pauses all workers.
- **Quality tier** (`stage/quality.ts`): frame caps live (editor/focus/tour, asked for 60) high 60, medium 30, low 20;
  grid (asked for 10) high 10, medium 8, low 6. Canvas pixels per stage px: high as asked, medium at most 1.25, low at
  most 1; low also limits a canvas to 640x360. `CodeCanvas` caps the device pixel ratio per tier (2 / 1.5 / 1), which
  matters on phones (dpr 2.5-3). A tier change updates running items without recompiling.
- **Frames mode** (`SandboxHost.attachFrames`, hook `useSandboxFrames`): for the WebGL scene renderer. No DOM canvas: the
  worker makes its own `OffscreenCanvas`, draws as usual (same compile, budgets, tier fps, pixel caps) and posts each
  finished frame as a transferred `ImageBitmap` to `onFrame`, which owns and closes it. Flow control: at most 2 frames in
  flight per attachment, the host acks right after `onFrame` returns, so a slow main thread builds no queue. Inactive items
  (`setActive(false)`, `<SandboxPause>`, hidden tab, endless-loop culprit) post nothing; frames still in flight after
  `setActive(false)` or `detach` are closed, not delivered. Watchdog, `update`, `setFps`, `setPixelRatioCap`, quality tier and
  statuses behave as in canvas mode; on `onReattachNeeded` call `attachFrames` again (the hook does). Static content keeps
  posting at its fps. Feature test: `SandboxHost.framesSupported`. Dev check: `/dev/sandbox` (frames section).
- **Pixels mode** (`SandboxHost.attachPixels`, hook option `onPixels` of `useSandboxFrames`): for weak Android phones, where
  one GPU shared image per `transferToImageBitmap` keeps the GPU process busy. The worker draws into its own
  `OffscreenCanvas` with a CPU context (`willReadFrequently`), reads it with `getImageData`, copies the bytes into a
  recycled `ArrayBuffer` and posts it (transferred). `onPixels(pixels, width, height)` gets RGBA, not premultiplied,
  row 0 = top, valid only during the call; right after it returns the buffer goes back to the worker with the `ack`.
  Two buffers per attachment: the worker draws only when it has a free buffer, so there is no queue and no allocation per
  frame on the main thread. Everything else (statuses, watchdog, budgets, active / pause, fps and quality tier) is as in
  frames mode. Decision: pixels-mode canvases are capped at 640x360 on all tiers (desktop Chrome: `getImageData` 0.27 ms at
  640x360, 0.47 ms at 960x540, plus 0.02 / 0.06 ms copy; on a weak phone the readback and the 2 MB texture upload per frame
  matter more). Feature test: `SandboxHost.pixelsSupported`. Dev check: `/dev/sandbox` (pixels section).
- Tixy draws default dots/squares of one colour as one path per colour (one fill instead of one per cell).
- The worker deletes or shadows `fetch`, `XMLHttpRequest`, `WebSocket`, `importScripts`, timers, `eval`, `Function`, workers and similar.
  This guards against accidents. It is not a boundary against hostile code.
- Canvases are transferred as `OffscreenCanvas`, at most 960x540 (640x360 on the low tier).
- **Budget:** average over 8 ms per frame throttles an item to 15 fps. Over 25 ms pauses it ("paused: too slow").
- **Watchdog:** no heartbeat from a worker for 1 second (an endless loop) terminates that worker. Only the item that was running is paused ("paused: endless loop?"), in every stage that shows it, until it is edited. Everything else on that worker, from any stage, gets a fresh canvas on another worker. Each Stage still reports statuses of its own items (`onCodeStatus`).
- **Crash guard** (`sandbox/crashGuard.ts`, hooked into the pool): user code that keeps allocating makes the worker run
  out of memory and Chrome kills the whole tab ("Aw, Snap"); after a reload it would run and crash again. While the page is
  visible and code is attached, localStorage `xmas.sandbox.running.<first path part>` holds the running (item id, code
  hash, first seen) pairs and a heartbeat (written on change, coalesced to one write per task, and every 2 s; nothing per
  frame). A hidden page, `pagehide` or nothing running marks the record clean (the pool pauses code while hidden, so a
  phone that kills a background tab is not a crash). A record that is not clean and less than 30 min old at pool start
  means the last page died while running code: its pairs first seen in this browser less than 3 min before the crash
  become suspects (all its pairs if none is that young), in `xmas.sandbox.suspects` for 4 h. A suspect is treated like a
  hung item: not run, status "paused: crashed the page" (on the stage, and reported to the server so agents see it),
  until the item is edited (new code hash). Decision: "young" keeps the blame narrow on a wall that ran for hours (the
  new item is blamed, not everyone); a crash right after a page load blames every item that page ran, a slow leak that
  needs more than 3 min blames everything that ran. Known gap: two visible tabs of the same page kind in one browser
  share the record, so a crash in one can blame young items of the other. The wall's side menu shows "Code paused after
  a crash: <nicknames>" with "Run code again" (clears the suspects and reloads). Measured with Chrome at
  `--max-old-space-size=256`: the bomb crashed the wall 1.5 s after it was added, the reloaded wall stayed up with the
  bomb paused and the other code running.
- Errors show on the item and go to the server through the status endpoint, so agents can see them.

## Security and limits

Numbers are in `shared/limits.ts`. Limits are per scene or global, **never per IP**, because the whole meetup shares one Wi-Fi address.

- **App CSP:** `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self' blob:; worker-src 'self'; frame-ancestors 'none'` (plus fonts from self and data;
  `blob:` in connect-src because the editor reads the markup of a not-yet-uploaded SVG from its own blob: preview URL),
  on every HTML response (the SPA fallback and `/index.html` from disk).
- **Headers on every response:** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: same-origin`,
  no `X-Powered-By`; in production over https also `Strict-Transport-Security` (180 days). `trust proxy` is 1: Fly's
  proxy appends the real client address to `X-Forwarded-For` (and sets `X-Forwarded-Proto`), so `req.ip` and
  `req.secure` are right there. Without a proxy in front (a laptop) `X-Forwarded-For` can be faked; only the PIN
  limits use the IP.
- **SVG cleaning** (server, before storing): parse as XML, root must be `<svg>`, keep only an allowlist of elements, drop scripts, `foreignObject`, `on*`
  attributes, external references and `@import`, clamp heavy filter values. Max 150 KB and 5000 elements. User SVGs are shown through `<img>`, and `/svg/` has its own CSP, so a miss still cannot run script.
- **Per scene:** 300 items, 2000 item rows ever created, 3 MB of SVG, 1.5 MB of item data, 20 KB per code item, 2000 points per stroke, sketches 40 strokes, 4000 points and a 1500-character description (the editor shows "N letters left" from 200 left).
- **Request:** body 1 MB, 100 ops per request, ops at 30 per second per scene (burst 120), shared by the editor and MCP.
- **Whole wall:** 400 scenes. New scenes are limited to 30 per minute (burst 60). Joining an existing nickname is never limited.
- **Status writes:** 2 changes per item per 5 seconds. Ignored while voting.
- **Tombstones:** deleted items lose their data and SVG after 10 minutes.
- **Admin PIN:** exactly 6 digits, set in `ADMIN_PIN`, compared in constant time. Five wrong tries lock that IP for 60 seconds. Globally, once the last 10 minutes hold 50 wrong
  tries, every further wrong try locks everyone out for another 60 seconds (the window slides, a lock does not clear it), so even an attacker with
  many IPs gets about 60 PINs checked per 10 minutes (measured: 60/min before this rule). A valid cookie is never blocked, so log the wall in
  before the event. The cookie is a random 24-byte token (stored as a SHA-256 hash), HttpOnly, SameSite=Strict, Secure over https, lasts 3 days,
  and sessions survive a server restart.
- **User PIN** (optional): exactly 8 digits, set in `USER_PIN`, checked only in `POST /api/join`, the one place that hands
  out scene keys. The QR code opens `/#pin=...`: the part after `#` is never sent in a request, so it stays out of logs
  and referrers; the phone keeps it in localStorage and removes it from the address bar. Public responses only say that a PIN is
  needed; the PIN itself goes to a logged-in admin. Wrong tries: 30 per IP and 60 in all per sliding minute, then
  everyone typing a PIN waits (also with the right one) until the minute has passed. It is a door for strangers, not
  for guests: anyone who sees the screen has it.
- **AI key:** only in the environment. Never in a response, the UI or the log (the log has kind, seconds, tokens and the
  service's error message). The text people type goes to the AI service; the phone says so next to the button.
- **Code and tixy memory is not limited.** The worker guards time (budget, watchdog) but not memory: an item that keeps
  allocating crashes the whole tab that draws it (measured: the wall tab died within seconds). The crash guard (see
  "Code and tixy sandbox") makes it one crash per browser: after the reload the item stays paused until it is edited.
  Plan B is hiding the scene without opening the wall: see operations.md "Emergency". A real fix would run the sandbox
  in a cross-site iframe (own process); not done.
- **Floods:** there is no per-IP request limit (the venue is one NAT). Scripted joins can use up the new-scene bucket and
  the 400 scene cap, and a few scenes full of data (1.5 MB each) make every wall poll big. Admin hide and remove are the
  answer: a hidden scene is sent to the wall without items. Editor presence counts at most 50 devices per scene.
- **Nicknames** are only ever shown as text. Admin hide and remove are the moderation tools. Anyone who types a nickname edits that scene: that is the team feature, on purpose.
- **Ballots:** one per scene, only scenes with a base and at least one item may vote.

## Content pack

Files in `content/`, served at `/content/...`.

- **Base scenes:** `content/bases/<id>/` has `sky.svg`, `back.svg`, `middle.svg`, `front.svg` (1920x1080) and `base.json`:
  `{ id, name, description (for agents), palette, anchors }`. `content/bases/index.json` lists the bases in order with a
  short `blurb` for the picker. Generated art uses no filters or text and stays under about 30 KB a layer. Animation is
  light: opacity / fill twinkles (cheap, see "Animated SVG") and at most one layer with a few small `animateTransform`
  movers. Currently 24 bases:
  - `village`: Cottages under the Tatras
  - `valley`: A village seen from the hill
  - `room`: Sofa, fireplace, yours to decorate (bare on purpose: no tree, lights, gifts or carpet)
  - `forest`: Night pines, frozen lake
  - `snowfield`: Draw everything yourself
  - `tatras`: Stone hut below Tatra peaks
  - `strbske-pleso`: Frozen tarn under the Tatras
  - `telgart`: Stone viaduct, little red train
  - `stiavnica`: Calvary hill, snowy forest
  - `cicmany`: Painted log houses in snow
  - `bojnice`: Fairy-tale castle, snowy park
  - `bratislava`: Blue church, castle, UFO bridge
  - `prague`: Týn towers, stalls, big tree
  - `rink`: Free skating under the lights
  - `workshop`: The North Pole factory
  - `inventor-lab`: Cookie machine, ice angel, gears
  - `hackerden`: Coder attic, cat, bare tree
  - `hackerlab`: Neon monitors, server racks
  - `arctic`: Aurora, igloo and husky
  - `domica`: Underground river and dripstones
  - `moon`: Lilac craters, toy rocket
  - `underwater`: Coral tree, treasure chest
  - `beach`: Sunset palms, Santa chair
  - `halloween`: Crooked houses, Santa pumpkin
- **Movers in base art** (workshop elves, rink skaters): the GL renderer re-rasters only the resting bounding box of
  each animated element plus a margin, so a mover must stay inside it. The rink skaters glide back and forth (a short
  `translate` loop with a discrete `scale(-1 1)` turn at each end) and each mover group holds a `fill="none"` rect
  that spans its whole glide, which makes the measured box cover the path. The `?static=1` still is the resting pose.
- **Anchors:** `{ name, kind: surface | area, x, y, w, h, layer, note }`. For a surface anchor `x, y` is where an item's bottom centre sits and
  `w` the usable width; for an area it is the centre of a `w` x `h` box. `resolveAt()` in `shared/anchors.ts` is the one
  placement code, used by both MCP and the editor.
- **Stickers:** `content/stickers/<id>.svg` plus `stickers.json`, a list of `{ id, name, tags, sk, category, defaultWidth }`
  (`sk`: Slovak search words with diacritics, never displayed). 151 stickers in the categories Characters, People, Animals, Decor, Food, Scenery, Geeky and Weather (the editor adds "All", the default, and "My creations"). The first eight entries are the headline stickers (tree, star, gift, snowman, reindeer, sleigh, gingerbread, laptop-santa-hat) so they show first under "All".
- **Preview tool:** `content/preview.html` (open `/content/preview.html`) shows any base with its anchors drawn over it, and all stickers. Use it after changing content.
- To swap or add a base: add the folder, add it to `index.json`. No code change.
