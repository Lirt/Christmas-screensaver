# Christmas Screensaver: brainstorm notes

Saved 2026-12-13, updated after round 11. **Phase: design done, technical plan written (`TECH-PLAN.md`). Nothing is implemented yet. Next: build step 1 of `TECH-PLAN.md` §12.**
Where this file conflicts with `TECH-PLAN.md`, the plan wins (older rounds below keep superseded ideas for history).
Deadline: Tuesday evening (about 1.5 days of build time).

## How to continue

Start a fresh Claude Code session in the project folder and say something like:
> Read CLAUDE.md, TECH-PLAN.md and design/README.md. Start the implementation with step 1 of TECH-PLAN.md §12.

Project files: `CLAUDE.md` (entry point), `TECH-PLAN.md` (build spec), `design/` (accepted prototypes), this file (history).
On another PC, copy the whole project folder.

---

## 1. The idea in one paragraph

A small web app for a local IT meetup that makes a nice Christmas background projected on the wall.
Attendees open the web on their phones (via a QR code shown on the wall) and enter a nickname.
They **pick one of several predefined base scenes and decorate it** with stickers and pictures, animations,
brushes (snow, grass, …), a "magic pen", code, or AI.
An **admin** view shows all scenes as tiles, can maximize one (nickname in the corner), and has an
**auto-tour** screensaver mode.

## 2. Decisions so far

| Topic | Decision |
|---|---|
| Editor | **Phone-first** ✅ |
| Storage | **Scenes are saved as data (JSON), not pictures**, and rendered live on the wall ✅ |
| Motion | Anything *can* move (behaviors), but **not everything has to** ✅ |
| Structure | **Predefined base scenes**: user picks one, then decorates it ✅ (new) |
| Decorations | Basically all ideas from the brainstorm: stickers/pics, animations, snow/grass brushes, magic pen, etc. ✅ |
| Admin wall | Tile grid + maximize with nickname in the corner ✅ |
| Auto-tour | Cycle through scenes every N seconds ✅ |
| QR code | Always visible in a corner of the wall ✅ |
| Moderation | **None** ❌, but admin can **hide** a user (eye icon) |
| Voting | ✅ Admin opens it. Each user ranks up to 3 *other* scenes: 1st = 3 pts (required), 2nd = 2, 3rd = 1 |
| Admin side menu | ✅ Foldable left/right panel with nicknames: click = focus, eye/crossed-eye = hide from tiles. Eye also on each tile corner |
| AI | ✅ **No server-side AI / no API key.** All AI comes from users' own agents (Claude Code, Codex, …) via **MCP** |
| Devices | ✅ Phones **and** laptops |
| Session length | ✅ Whole evening. Save button + autosave (user proposed every 5 min if changed; see round 3 note) |
| Visibility | ✅ Users see only their own scene (except during voting). Only the admin wall shows everyone |
| Base scenes | Predefined; which ones is decided later |
| Saving | ✅ Save button + autosave a few seconds after each change, item by item |
| Identity | ✅ Scene belongs to the nickname. Entering the same nickname again opens and edits that scene |
| Editor without MCP | ✅ Bottom panel: categories + search; tap or drag a component to place it. Game must be fully playable without MCP |
| Connect panel | ✅ Show URL + token first, then ready commands for the most used agents |
| Layers | ✅ 4 layers. A Layers button tilts the scene into an angled "exploded" 3D view of the layers |
| Wall updates | ✅ An updated tile gets a visible effect |

## 3. New ideas from round 2 (Claude's notes, still brainstorm)

### 3.1 One shared format for all decorations (main design idea)
Every way of creating something (hand, brush, magic pen, in-app AI, MCP, code) should produce **the same
item format** in the scene JSON. The renderer then only needs to know a few item types:

```json
{
  "nick": "elf42",
  "baseScene": "village-night",
  "env": { "snow": 0.6, "wind": 0.2, "aurora": true },
  "items": [
    { "type": "sticker", "src": "kenney/tree_big", "x": 0.5, "y": 0.7, "scale": 1.4, "layer": "mid", "fx": ["sway"] },
    { "type": "svg",     "svg": "<svg …/>",        "x": 0.3, "y": 0.4, "scale": 1,   "layer": "front", "fx": ["glow"] },
    { "type": "brush",   "kind": "snow",  "strokes": [[[0.1,0.8],[0.2,0.79]]] },
    { "type": "lights",  "path": [[0.1,0.3],[0.4,0.35]], "colors": ["#f33","#fd3"], "fx": ["chase"] },
    { "type": "code",    "src": "export function draw(ctx, t, w, h) { … }", "x": 0.7, "y": 0.2, "w": 0.2, "h": 0.2 },
    { "type": "tixy",    "expr": "sin(y/8+t)", "x": 0.8, "y": 0.6, "size": 0.15, "colors": ["#fff", "#f33"] }
  ]
}
```
Coordinates are 0–1 on a fixed 16:9 canvas, so a scene renders the same as a small tile or full-screen.

### 3.2 Predefined base scenes
- Ideas: snowy village street at night, forest clearing, cabin by a frozen lake, city rooftops,
  North Pole workshop, "Christmas in space" / server room (IT joke), cozy living room with a fireplace.
- A base scene could include: parallax layers (sky / back / mid / ground / front), **ground surfaces** that
  brushes stick to (snow piles on roofs, grass on the ground), optional **anchor points** (windows, roof,
  tree spot), its own ambient animation (smoke, twinkling stars), and a color palette.
- All 16:9.

### 3.3 Magic pen ("draw something ugly → get something nice")
Options, simplest first:
1. **Shape recognition + clipart swap** (like Google AutoDraw): recognize the scribble and offer nice icons.
2. **Vision LLM → SVG**: send the strokes or a PNG of the sketch to an LLM and ask for a clean, stylized SVG in
   the scene's style. The result stays vector, so it fits "scenes as data". *Claude's pick.*
3. Image model (sketch → raster image): prettiest, but produces pixels, is slower, and costs more.

### 3.4 AI dynamic components (code blocks)
- A "✨ Describe it" box, e.g. *"a reindeer that jumps over the moon every 10 seconds"*. The server asks an
  LLM for a component that follows a fixed contract, `draw(ctx, t, w, h)` on a canvas, and places it in the scene.
- The same contract works for **hand-written code** (Dwitter style) and for code sent via **MCP**.
- **tixy.land-style component**: one expression `(t, i, x, y) => …` drawn as a small LED panel or window in the scene.
  Cheap, fun, very IT-meetup.

### 3.5 MCP: users connect their own AI tools to the game
- The game backend also serves a **remote MCP server** (HTTP), e.g. `https://<host>/mcp`.
- The editor has a "Connect your AI" button that shows a personal token or a ready command, e.g.
  `claude mcp add --transport http xmas https://<host>/mcp --header "Authorization: Bearer <token>"`
  (works similarly in other MCP clients).
- Possible tools:
  - `list_base_scenes`, `list_stickers`
  - `get_my_scene`: returns the JSON and a rendered PNG, so the AI can *see* the scene
  - `add_svg(svg, x, y, scale, layer, fx[])`
  - `add_component(code, x, y, w, h)`: `draw(ctx, t, w, h)` contract
  - `add_tixy(expr, x, y, size, colors)`
  - `update_item`, `remove_item`, `set_environment`
- People can then use Claude Code, Claude Desktop, Cursor, etc. and say "draw a pixel-art Santa on my roof".

### 3.6 Security notes (not moderation, just keeping the wall from breaking)
- **SVG**: strip `<script>`, `on*` attributes and `<foreignObject>`, or render SVGs as `<img>` from a blob URL,
  where scripts don't run.
- **Code components**: run them in a Web Worker with an `OffscreenCanvas`, so an infinite loop can be killed instead
  of freezing the admin wall. Set a per-frame time budget.

## 4. Tech sketch (from round 1)
- Backend: Node or Bun + SQLite (or one JSON file). For ~50 people, phones and the wall can check for updates
  every 3–5 s, so WebSockets aren't needed. MCP and the AI endpoints live in the same backend.
- Frontend: Canvas2D or PixiJS, **2D with parallax layers** (editing 3D on a phone is painful).
- Performance: many animated tiles → draw them all on one canvas, or lower FPS for tiles and raise it in focus mode.
- Hosting: meetup Wi-Fi often blocks phones from reaching each other → use a small hosted server (Fly, Render,
  VPS) or a Cloudflare tunnel. Test at the venue.
- AI features need an API key on the server. Estimate the cost per attendee before the event.

## 5. Open questions
All settled in round 10; see `TECH-PLAN.md` §1. Base scenes are 4 placeholders that can still be swapped (content only).

## 6. Things to try / inspiration
- **tixy.land**: https://tixy.land (by Martin Kleppe). Untested Christmas expressions to paste in:
  - Falling snow: `(t*(2+x%3) - y + 16 + x*x*7) % 16 < 1 ? .7 : 0`
  - Tree with blinking baubles and star:
    `y<2 ? (abs(x-7.5)<1 ? sin(t*5) : 0) : y<13 ? (abs(x-7.5) < y/2 ? (sin(i*7+t*3)>.8 ? -1 : .5) : 0) : abs(x-7.5)<1 ? .5 : 0`
  - Chasing light string: `abs(y - 5 - 2*sin(x/2.5)) < .6 ? ((x + floor(t*4)) % 3 ? .4 : -1) : 0`
  - (positive = white dot, negative = red dot, size = value. If bare `sin` fails, use `Math.sin`.)
- Snowglobe Maker (itch.io): https://nicholaswswift.itch.io/snowglobe-maker
- MerrySketch (draw ornaments, hang them on a 3D tree): https://www.producthunt.com/posts/merrysketch
- Wishfultree (shared WebGL tree): https://www.trendhunter.com/trends/wishfultree
- Xmas Scene Designer (classroom scene builder): https://andyvaisey.itch.io/xsd-web
- Google Santa Tracker "Snowbox" (open source): https://github.com/google/santa-tracker-web
- Townscaper web demo (desktop only): oskarstalberg.com/Townscaper
- Christmas Experiments (WebGL advent calendar): https://www.itsnicethat.com/articles/christmas-experiments
- Dwitter (140-char JS demos): https://dwitter.net/about
- Google AutoDraw (scribble → clipart, relevant for the magic pen): https://www.autodraw.com
- Paper snowflake maker: https://gigazine.net/gsc_news/en/20250118-super-snowflake-maker
- Assets: Kenney Holiday Kit (CC0, ~100 models): https://kenney.nl/assets/holiday-kit. OpenMoji / Twemoji for emoji stickers.

---

## 7. Round 3 decisions and clarifications (2026-12-13)

- **Voting:** admin opens/closes. A ballot lists every other (non-hidden) scene; 1st place required, 2nd/3rd optional, no duplicates, no voting for yourself.
- **Admin UI:** foldable side menu with nicknames (click to focus, eye to hide/unhide). Eye button also on each tile corner. Hidden tiles disappear from the grid, so unhiding happens in the side menu. Auto-tour skips hidden users.
- **No server-side AI.** The old "✨ Describe it" box (server calls an LLM) is dropped. Users describe things to *their own agent*, which calls our MCP tools. Fallback for people without an agent: a **"Copy AI prompt"** button (includes the format/contract) and a **"Paste SVG / code"** box, so ChatGPT/Claude in a browser also works.
- **Magic pen via MCP:** user sketches in the web editor → sketch is saved as a `sketch` item → user tells their agent "make my sketch nice" → agent calls `get_sketches` (PNG + position) → generates SVG → `replace_sketch(id, svg)`. No AI needed in our backend. Non-AI fallback: smoothing / neon glow / mirror.
- **MCP setup, easiest form:** put the user's secret token in the URL so no headers or env vars are needed:
  - Claude Code: `claude mcp add --transport http xmas https://<host>/mcp/<token>`
  - Codex: `codex mcp add xmas --url https://<host>/mcp/<token>`
  - The editor's "Connect your AI" panel shows these ready to copy. Test both clients before the event.
- **Sync model:** one small hosted server. Editors load/save *only their own* scene; the admin wall asks the server for changed scenes every few seconds. The editor also checks its own scene, so changes made by the user's agent via MCP show up. Save **per item (with ids)**, not whole-scene overwrite, so editor saves and MCP edits don't overwrite each other.
- **Identity:** nickname + secret token kept in the browser. A "continue on another device" QR/link moves you from phone to laptop.
- **Scene model:** 2D, fixed 16:9 world, x/y + scale + rotation + layer order. Renders the same on phone, tile and projector.

## 8. Round 4 notes (2026-12-13)

- **Agent context:** MCP server instructions + tool descriptions + `get_my_scene`, which returns the base scene description, style guide, **named anchors** (roof, chimney, ground, sky, windows) with positions and layers, current items, and a snapshot PNG. Tools accept an anchor name instead of x/y (`add_svg({svg, anchor: "roof_left"})`). Key context is repeated in tool descriptions and in `get_my_scene` output, because not every client reads server instructions.
- **Connect panel:** URL with token + token alone, then tabs: Claude Code, Codex, Cursor, VS Code Copilot, Gemini CLI, Claude app (custom connector), generic JSON, and a "tell your agent" sentence. A 🟢 "agent connected" light once the first MCP call arrives.
- **Rendering idea:** 4 stacked layer elements. Stickers/SVG/PNG/GIF as positioned `<img>` (SVG animations keep running, scripts don't). Canvas only for brushes, tixy and code components. CSS 3D transforms on the 4 layers give the exploded layer view (and parallax) cheaply.
- **Animation:** (1) SVG's own CSS keyframes / SMIL animation, (2) our effects on any item, PNG/JPG included (sway, bob, spin, blink, glow, pulse, follow path), (3) animated GIF/WebP/APNG and sprite sheets / flipbook frames, (4) code components.
- **Tixy, extended:** same `(t, i, x, y)` function, but configurable grid size, cell shape (dot, square pixel, star, snowflake, bulb, emoji), and return value can be a number (tixy-compatible), a color, an emoji or `{size, color, shape}`. Placed as an LED panel / window / sign, or as a big transparent overlay (custom snowfall). Runs in the worker sandbox.
- **Backlog idea (do not implement yet):** "You're on the wall!" When auto-tour reaches your scene, it **freezes** and your phone shows your items; tap them to bring them to life one by one. (Gifts and mini-challenges were dropped in round 5.)
- The user found the reference projects in section 6 weak (except tixy and the asset packs). Aim for something more playful.

## 9. Round 5 notes (2026-12-13)

- **Identity / teams:** nickname = scene, so a team can share one nickname and co-edit. Survives several editors (people or agents) if saves are **per item with ids**: different items never conflict; same item = last write wins; delete beats edit; editors poll their scene every few seconds so teammates see each other. Undo only undoes your own actions. Open: one ballot per device (Claude's suggestion) or per scene? Optional PIN still possible.
- **UI art direction:** 4 options offered (paper-cut diorama, neon terminal, pixel art, clean app chrome). Projector favors dark night scenes with glowing lights. Claude's pick: paper-cut diorama at night (fits the layer view; a shared drop shadow makes mixed content look like cutouts). Not decided.
- **3D layer view:** required. Start with a fixed exploded angle (CSS 3D). Experiment: free orbit by dragging; every item is its own flat card, still animating; at steep angles you see cardboard-like edges (fake thickness by stacking a few darker copies). CSS 3D keeps SVG animations running.
- **Remotion:** not used. It renders videos (needs Chrome + ffmpeg, slow, big files, not editable as data). We keep its core idea, animation as a pure function of time, in our `draw(ctx, t, w, h)` contract and add a small helper set (`lerp`, `ease`, `spring`, `loop`, `noise`). Skill vs MCP: MCP connects the agent to our server (needed); a skill is a local know-how pack (optional). All know-how goes through MCP so nothing needs installing. Possible later use of Remotion: a recap video after the event.
- **Admin monster (user's idea):** admin spawns a big 3D monster on the wall; it walks where the admin clicks and smashes things in tiles (items fall, crack, smoke; code components "blue screen"). Destruction lives only on the wall, never in saved data; turning the monster off makes it leave and everything flies back. Must be our **own** character, not the actual Grinch (copyrighted). Candidates: Krampus/čert (folklore), a snow yeti, or "The Bug" (IT joke). Tech: transparent Three.js overlay + CC0 animated glTF (e.g. Quaternius monsters) with walk/attack animations; 2D sprite fallback. Monster mode changes clicks from "maximize tile" to "walk here".

## 10. Round 6 decisions (2026-12-13)

- **Identity:** nickname only (final).
- **Offline / reconnect:** every change is applied locally first and queued in browser storage (survives reload). An "offline, changes kept on this device" badge shows while offline. On reconnect the queue is sent in order; each change has a unique id, so a resend never duplicates. Then the editor pulls the latest scene and merges with the per-item rules (different items: fine; same item: last write wins; delete wins). The wall keeps showing and animating its last state and catches up on reconnect.
- **Voting:** **one ballot per scene** (a team shares one ballot, so extra devices give no extra votes). Any team member can change the team's ballot until the admin closes voting.
- **Admin PIN:** 4-digit PIN in front of the admin view (all admin powers, Čert included). Set on the server; lock out briefly after a few wrong tries.
- **3D layer view:** yes (build the simple version first).
- **Remotion:** dropped.
- **Backlog only:** "You're on the wall!" (scene freezes, user taps items to animate them).
- **Admin monster = "Čert"** (folklore devil, our own design). **Start with a 2D version:** built from SVG parts (body, horns, tail, chain, legs) animated with CSS, walking to where the admin clicks; smashing as in round 5; nothing is saved; turning him off makes him leave and everything flies back.
- **UI prototypes:** canvas "Christmas screensaver UI prototypes" (claude.ai artifact, private): https://claude.ai/artifact/5zspTG6G16ehiKJQ1MxxWe. 4 looks, each with a phone editor (working 3D layer toggle, layer and category picking) and an admin wall (foldable menu, focus, eye to hide, updated-tile effect, QR, Čert button with lock):
  A. Toy workshop (bright, chunky toy buttons), B. Pixel village (16-bit), C. Paper-cut diorama (layered paper at night), D. Gingerbread & candy. User picks one (or a mix).

## 11. Round 7 decisions (2026-12-13)

- **Design: A (Toy workshop) picked.**
- **The scene is the main part of the screen.** Controls are small and use tabs, so only one group of controls shows at a time. On phones, controls take **at most 1/3 of the screen**.
- **The admin button is labelled "Christmas surprise"** (Čert stays the internal name; PIN-locked).
- **Landscape phone:** controls on the right side.
- **Under discussion (Claude's proposal):**
  - The scene itself is always 16:9 for everyone (the wall and full-screen projector view need it). Users don't choose the scene shape; the editor layout follows how the device is held, automatically (iOS Safari can't lock orientation anyway).
  - Portrait phone: a 16:9 scene can't be both whole and big. Proposal: the scene area fills ~2/3 of the screen and is zoomed in; swipe to pan, pinch to zoom, double-tap to toggle the whole view; a small minimap shows which part you're looking at. One-time hint: "Turn your phone for a bigger scene".
  - Landscape phone (844×390): controls ≤1/3 on the right (icon tab rail + panel) leave ~564×317 for the whole scene, about 2× the portrait full-width size.
  - Gestures: one finger on an item moves it; one finger on empty space pans (when zoomed); two fingers pinch/pan; laptop: wheel to zoom, +/- and Fit buttons. New items appear in the middle of the current view.
  - Controls: tabs (Add, Brushes, Edit, Layers, Code/AI); a sheet that collapses to just the tab bar; a small floating toolbar next to the selected item for delete / layer / effects.

## 12. Round 8 decisions (2026-12-13)

- **Portrait starts with the whole scene visible**; users zoom in themselves (+ / −, double-tap, pinch on real phones) and drag to move around. A minimap appears while zoomed in.
- **The controls panel covers the scene** (it doesn't shrink it). Portrait: bottom sheet, at most 1/3 of the height, collapses to the tab bar. Landscape: icon tab bar on the right + a panel, together at most 1/3 of the width; collapses to the tab bar.
- **Tabs:** Add · Brushes · Edit · Layers · AI & code. Small floating toolbar next to the selected item (effects, forward, back, delete). Nickname/saved status and Save float over the scene corners; no header bar.
- **Prototype:** "A v2 · Scene-first editor" (phone portrait + phone landscape) on the same canvas: https://claude.ai/artifact/5zspTG6G16ehiKJQ1MxxWe

## 13. Round 9 (2026-12-13)

- **Panel size:** the open control panel on phones may be larger than 1/3 (about 40%) because it overlays the scene and collapses; the scene view itself doesn't change.
- **Design status:** prototyped so far: phone editor (portrait + landscape, A v2) and admin wall (A). Not designed yet: join flow (QR → nickname → pick base scene), base scene picker, laptop editor layout, admin PIN screen, auto-tour view, voting (admin open/close + reveal, phone ballot), "Christmas surprise" monster visuals, Connect-your-AI detail, Paste/Code/Tixy editors, brush + magic pen interaction, offline/save states, empty states. Also no technical spec yet (data model, API, MCP tools, renderer).

## 14. Round 10 (2026-12-13)

- **The user trusts Claude's judgement on all technical decisions and on the remaining UI screens.** The main user screen (phone editor) and the admin wall are the synced designs.
- **Prototyped extra** on the canvas (https://claude.ai/artifact/5zspTG6G16ehiKJQ1MxxWe):
  - "Join" row: nickname with dice, "this name already has a scene → join the team" sheet, base scene picker, first-visit tips.
  - "Voting on the phone" row: voting-open sheet, rank 1st/2nd/3rd, check & send podium, ballot sent.
  - Everything else is built straight in code in style A.
- **Claude's decisions** (details in `TECH-PLAN.md`):
  - 1920×1080 stage with item centre coordinates.
  - Hidden scenes are not on the ballot but can vote.
  - Tie-break: points → 1st places → 2nd places → shared place.
  - **Editing pauses while voting is open.**
  - Image upload is a "Could".
  - Base scenes v1: Snowy village, Winter forest, Elf workshop, Snowfield (placeholders).
  - Laptop editor: docked right panel.
- **Technical plan:** `TECH-PLAN.md` covers stack and hosting (Node + Express + SQLite + Vite/React on a public HTTPS host), data model, renderer, sync/offline, API, MCP tools, code sandbox, security, screens, content, and a build plan.

## 15. Round 11 (2026-12-13)

- **Canvas cleaned up:** it now shows only the accepted designs, in build order:
  1. Phone editor (portrait + landscape)
  2. Join flow
  3. Voting on the phone
  4. Admin wall

  The rejected looks (B pixel, C paper, D candy) and the first A editor draft (`Main.dc.html`) were removed; they remain in the artifact's version history. Copies of the accepted files are in `design/prototypes/`, with a guide in `design/README.md`.
- **Build plan rewritten as components in order** (TECH-PLAN.md §12, steps 1–18 + Could), not by days. Each step has what it builds, what it depends on and when it's done.
- Added `TECH-PLAN.md` §14 "Style A tokens" (fonts, colours, button shapes) and `CLAUDE.md` as the entry point for the implementation sessions.

## 16. Conversation transcript

### User (round 1)
> I would like to create a creative christmas game. It might not be a game, but maybe rather something like a screensaver.
>
> There will be a web. Users will enter their nickname. Then in the web, the users will be able to create some kind of christmas place or a composition.
>
> There will be one special user - admin that can open the web and show all screensavers users created at once (as tiles) or click on any of them and maximize it. In the corner of the screensaver there will be a nickname.
>
> This is only a small thing for a local IT meetup to make a nice background on the projected wall (projektovane na platno).
>
> I would like users to be able to create very creative compositions.
>
> Brainstorm with me, suggest me how could it work, how could users be creative, how could they add their own content or create it in our web game.
>
> Also check if there is something like that on web already, that I can try.

### Claude (round 1)

I looked for existing projects first. Some build Christmas scenes, but I found none with an admin "wall" that shows everyone's work, so this is worth building.

**Four decisions that matter most**
1. **Save each scene as data, not as a picture.** Store a small JSON description, like "tree at (0.5, 0.7), blinking lights along this path, snow 60%", and draw it live on the wall. Then everything moves, it stays sharp at projector resolution, and you can even replay drawings stroke by stroke.
2. **Make the editor work on phones.** At a meetup nobody opens a laptop for this. Put a QR code in the corner of the wall: scan it, type a nickname, start building.
3. **Everything can move.** Something that only sits still is a poster. If every object can blink, sway, glow or give off particles, every scene looks alive without extra effort.
4. **Make it easy to start, with room to go deep.** That's the "low floor, high ceiling" idea from Scratch. Anyone can drop in a tree in 10 seconds, and the nerds can spend an hour (or write code).

**Concepts for the whole thing**
- **A. Snow Globe Shelf.** Each user builds a snow globe. The wall is a shelf of globes. Clicking one makes it fill the screen, and every so often it shakes and snow swirls. Charming, but round globes waste space in 16:9 tiles.
- **B. Night Village / Advent House.** Each user decorates a house or a window. The wall shows the whole street or building, and the "maximize" view becomes a slow camera tour from house to house with the nickname on each door. It feels like one shared piece rather than 30 separate ones.
- **C. Code a Christmas (for the IT crowd).** Each tile is a tiny program, like Dwitter (140 characters of JS) or tixy.land (one expression drawing a 16×16 dot grid). Write `draw(ctx, t)`, see a live preview, publish to the wall. It fits an IT meetup perfectly, and a ranking of the shortest or prettiest code could become its own contest.
- **D. Light show.** Everyone gets a virtual 32×16 LED panel or a string of lights. They paint animation frames or write a pattern function, and the wall becomes a building facade covered in blinking panels.

**Ways users can be creative**
- **Stickers:** the Kenney Holiday Kit is CC0 (free to use, no credit needed) and has about 100 models. Emoji sets like OpenMoji give you hundreds of Christmas items instantly.
- **Magic brushes:** where most of the creativity comes from.
  - **Light string:** draw a line and bulbs appear along it, chasing or blinking.
  - **Snow:** paint snow drifts onto roofs.
  - **Neon:** glowing strokes, good for signs.
  - **Mirror:** draw one sixth and get a full snowflake.
  - **Garland:** tinsel or fir branches along your stroke.
- **Behaviors:** sway, bob, spin, blink, glow, orbit. Best of all, **follow a path**: draw a curve and put a sleigh or a train on it.
- **Particle emitters:** chimney smoke, sparkles, falling stars, local snow.
- **Environment:** sky and time of day, aurora, moon, snow amount, wind direction. Wind can affect the snow *and* make objects sway.
- **Draw your own sticker:** a small drawing pad, and whatever you draw becomes a reusable sticker in a **shared library**. Someone's badly drawn reindeer ends up in 10 other scenes, which is great fun for a group.
- **Selfie stickers (opt-in):** your face on a gingerbread man, a snowman or a bauble. Usually the biggest laugh of the evening.
- **Remix / "fork":** start from someone else's scene. The joke writes itself: "git fork your neighbor's tree".
- **Code layer (stretch goal):** one layer type is a `draw(ctx, t)` function. That's concept C inside A or B.

**The admin wall**
- Tile grid that updates live, plus a **focus mode** with the nickname in the corner.
- **Auto-tour:** cycles through scenes every N seconds. This is the real "screensaver" mode.
- **Spotlight:** when a new scene is published, it gets a few seconds full-screen with "✨ elf42 just joined".
- **QR code** always visible in a corner.
- **One-key hide (moderation):** this is an IT meetup and the wall is projected, so someone *will* draw something rude.
- Optional: voting from phones, with "best scene" announced at the end.

**Tech sketch**
- **Backend:** Node or Bun with SQLite (or even one JSON file). Phones and the wall checking for updates every 3–5 s is plenty for about 50 people, so you don't need WebSockets.
- **Frontend:** Canvas2D or PixiJS. I'd use 2D with parallax layers rather than 3D, because editing 3D on a phone is painful and parallax gives cheap depth.
- **Coordinates:** 0–1 on a fixed 16:9 canvas, so a scene renders the same as a small tile or full-screen.
- **Performance:** with 30+ animated tiles, draw all tiles on one canvas, or lower tile FPS and raise it only in focus mode.
- **Code mode safety:** run user code in a Web Worker with an OffscreenCanvas (a background script that draws off-screen). Then a `while(true)` from a funny attendee can be killed instead of freezing the wall.
- **Hosting:** meetup Wi-Fi often blocks phones from reaching each other, so a server on your laptop may be unreachable. Use a small hosted server (Fly, Render, a VPS) or a Cloudflare tunnel, and test it at the venue beforehand.

**Similar things to try:** Snowglobe Maker, MerrySketch, Wishfultree, Xmas Scene Designer, Google Santa Tracker's Snowbox, Townscaper web demo, Christmas Experiments, Dwitter and tixy.land, paper snowflake makers. Links are in section 6.

**My recommendation:** Concept B (night village) with the brushes, behaviors and environment above, built for phones. Add code mode as a "nerd layer" if you have time.

A minimal version you can build in a weekend:
1. Nickname, then the editor: stickers, light-string brush, free draw, 4–5 behaviors, sky presets, snow.
2. Save.
3. Admin wall: grid, focus mode, auto-tour, hide key, QR code.

Questions: How many people, and how long will they spend? Mostly phones, or laptops too? How much time do you have to build it? Do you want code mode, or keep it accessible to non-coders?

### User (round 2)
> > Make the editor work on phones.
> True
>
> > Save each scene as data, not as a picture.
> Yes
>
> > Everything can move.
> Yes, but not everything has to.
>
> > Auto-tour: cycles through scenes every N seconds. This is the real "screensaver" mode.
> Yes
>
> > QR code always visible in a corner.
> Yes
>
> > One-key hide (moderation)
> No moderation
>
> > Optional: voting from phones, with "best scene" announced at the end.
> Hmmm, keep it as optional for now.
>
> I think if we do it this way, we can have some predefined scenes and users will pick one of them and decorate it.
>
> Do not implement or create anything yet. I like having the scene and then decorations - pics, animations, brushes of snow, grass, etc., some magic pen that can draw something ugly and convert it to something nice (basically all your ideas). I'm also thinking if we can use MCP to allow users to connect to the game and for example draw things as SVG or something and then send it to the web. Also the code blocks or draw elements where users would be able to use AI to add dynamic component.
>
> I'm thinking about the tixy.land, I want to try it, but PC is too used. Save current conversation so that I can copy it to other PC and continue there.

### Claude (round 2)
Saved this file (decisions in section 2, notes on the new ideas in section 3). Nothing implemented.
