# Product: screens and flows

Phones come first (portrait and landscape), laptops work too. The scene is the main part of every screen; controls
are small and grouped in tabs.

## Join (phone and laptop at `/`)

1. **Nickname screen.** The logo, one field, a dice button for a random funny nickname, and the line "Same nickname =
   Same team/scene". Nickname rules: 2 to 16 characters, letters, digits, space and `- _ . &`.
   A returning device skips this screen (the nickname and scene key are kept in `localStorage`). On phones a
   one-time "install the app / add to home screen" offer appears here.
   With a user PIN on the server (`USER_PIN`, 8 digits) the QR code carries it, so people who scan see no difference.
   Someone who typed the address gets a second field, "PIN from the big screen". The PIN is asked once, when joining:
   a device that already has its scene is not asked again. An iPhone home-screen app has its own storage, so it can ask once more.
2. **Team sheet.** If the nickname already has a scene, a sheet shows it ("already has a scene") with a preview
   and a "Join the team" button. Anyone who types a nickname edits that scene. That is the team feature, on purpose.
3. **Base scene picker.** A big preview plus a scrolling list of 24 base scenes with short captions. Picking
   one starts the scene.
4. **Editor with 3 first-visit tips** (spotlight): this is your scene, add your first sticker, got an AI agent?
   The editor menu has "Help" to replay them. The tips show once per browser (flag `xmas.tipsSeen` in localStorage,
   kept when signing out or joining another nickname), not once per scene.

**Change background** (editor menu) reopens the picker. A person has one background, so a real change erases
the scene. If the scene has items, a red "Erase your scene?" dialog asks to type `DELETE`. "Cancel" restores the
old background. It is hidden while voting is open. **Log out** forgets the scene on this device (the scene stays on the server).

If the organisers remove a scene, the owner's phone returns to the join screen with a message and can start a
fresh one.

## Editor

### Layout

- **Phone portrait:** the whole scene sits at the top. A bottom sheet has the tabs; it covers about 40% of the
  screen when open and collapses to the tab bar (tap the active tab or the grip). The scene starts with the full
  height visible, a little wider than the screen: drag sideways. A tip says "Turn your phone sideways".
- **Phone landscape:** an icon rail on the right (64 px) plus a panel (216 px max), together at most a third of the width.
  The scene fits the free area. The panel collapses to the rail.
- **Laptop** (width 900 px or more): a docked 340 px panel on the right, always open, with its tab row on top.
  Stickers can be dragged in from the Add tab.
- **Top-left row:** a pill with your avatar and nickname (on phones just the avatar) that shows the save state
  and opens a menu (Help, Full screen, Change background, Log out); the **AI** button; the **Layers** menu.
- **Top-right row:** **Whole** (zoom to the whole scene), **Undo**, **Redo**, **Save now**.
- Small messages appear as a toast at the bottom ("Moved to the Front layer", "Prompt copied").

### Tabs

| Tab | What it does |
|---|---|
| **Add** | Search plus a category select (All, Characters, People, Animals, Decor, Food, Scenery, Geeky, Weather, My creations; All is the default and shows every sticker). A search looks through all stickers whatever the category, and the select is hidden while a search is typed. It matches English names and tags and also Slovak words ("stromček", "snehuliak", "čert"), ignoring case and diacritics, so "cert" and "darcek" work too. Tap a sticker to place it in the middle of the view; on a laptop drag it onto the scene. "My creations" lists the scene's own svg, code and tixy items (tap to duplicate) |
| **Brushes** | Draw with one finger (two fingers still move the scene). Brush select: Snow, Grass, Light string, Fairy lights (no visible cable), LED lights (dense tiny points on a faint cable), Neon, Garland, Poop (cute swirl poops, some with eyes), Ice (translucent band with icicles and cracks), Sand, Gravel, Rock. Size slider (not for the light brushes) and colour swatches. Stamped textures are seeded from the stroke, so every screen shows the same pebbles and poops. New drawings go to the Front layer |
| **Magic pen** | Scribble a rough picture. Strokes made close together and soon after each other join one sketch (max 40 strokes). A "What is it?" line describes it for the AI, "Make it nice" turns it into a picture. See [AI and MCP](#ai-and-mcp) |
| **Gizmos** | Tixy and Code each start with two tabs, **Text** (first: describe it, "Make it") and **Formula** / **Code** (write it yourself); the preview, the selects and the Add button stay in both. See [AI and MCP](#ai-and-mcp). Three sub-tabs: **Tixy** (expression, an example select: Falling snow, Blinking tree, Chasing lights, Twinkling stars, Candy stripes, Pulsing heart, Snowflake ring, Snowstorm, Colour bulbs; grid size, shape, two colours, live preview, one Add button), **Code** (an example select: Bouncing bauble (the starter), Snowball, Snowstorm, Fireplace, Candle; picking one replaces the draft and sets the item size (Fireplace 400 x 340, Candle 200 x 300, the rest 480 x 270), editing shows "Custom code"; a textarea, a live preview that follows the typing after ~500 ms, inline errors, one "Add to scene" button, disabled while the draft has an error), **Paste** (see below). The sub-tabs are folder tabs: the type row (Tixy | Code | Paste, sticky) is the top level, the active tab is white with a yellow cap and joins a white, blue-outlined card that holds that type's controls; inactive tabs are light blue and sit behind. No dividers between the tabs. In the narrow landscape side panel the preview sits above the controls instead of beside them. Gizmos only adds: Tixy ("Add"), Code ("Add to scene") and Paste never bind to the selection and have no Update button; adding does not select. Code has no name field (items are named after the picked example or the AI wish, otherwise "Code") and no Run button. The Tixy and Code controls are the same components as in the Edit tab's Tixy / Code sub-tab. Tixy colours are named **Above 0** and **Below 0**: the formula's value per cell picks the colour (above 0 the first, below 0 the second) and the size (how far from 0, up to 1). Many formulas never go below 0, then the second colour stays unused; a tooltip and a note in the colour palette say so |
| **Edit** | For the selected item: name and layer, an effect select (None, Sway, Glow, Blink, Spin, Bob, Pulse), layer buttons, **3D tilt** (two sliders, "Lean ↕" tips the top back or forward and "Turn ↔" swings a side back, -70..70 degrees, snapping to 0 near the middle, and a "Flat" reset; dragging previews live and one fiddling run is one undo step), Flip sideways and Flip upside down. Tixy items have no effects. A magic-pen sketch shows only its description, "Make it nice" and the 3D tilt (the picture keeps the tilt). A **tixy or code item** gets two folder sub-tabs (the Gizmos look): **Tixy** / **Code** (shown first whenever such an item gets selected) and **Edit** (the controls above). Tixy / Code hold the Gizmos controls bound to the item, with no Add or Update button: picks (effect, shape, colours, grid size) apply at once, the formula / code after a ~350 ms pause in typing, and only once the small preview ran it without an error for ~250 ms; broken text stays in the box with the error shown and the item keeps its last good version. One editing run on an item is one undo step (writes within 4 s of each other merge). Selecting another item, undo/redo and changes by a teammate or agent refresh the fields (a teammate's change waits while you are typing in the box). An item's runtime problem in the Edit sub-tab has a "Fix it in Tixy / Code" button that opens that sub-tab |

Adding something never selects it. Tapping an item on the scene selects it and opens the Edit tab.

### Working on the scene

- **Select and move:** with a mouse or pen, press-drag on any item selects and moves it. With a finger, tap an item to
  select it first; then a drag that starts on the selected item moves it. A finger drag that starts on an item that is
  not selected pans the view, exactly like a drag on empty space (it only pans when zoomed in; at whole view nothing
  happens), and never selects or moves that item. On empty space a tap deselects. Drawing tools still own one-finger input.
- **Handles on the selected item:** a corner handle resizes (keeps the shape; bottom-right, or another corner when that one is off the screen or under the panel, so a phone always offers it when any corner is in view), side handles stretch one way, a handle above rotates (snaps to 90 degrees, Shift for 15). A tilted item keeps its handles on its flat (untilted) box, shown as a faint dotted frame; the dashed selection outline follows the tilt. Tilt is set only in the Edit tab.
- **Floating toolbar** next to the selected item: effects, forward, back, copy, delete. Size, turn, order, copy and delete live here and on the handles, not in the Edit tab.
- **Order:** forward moves an item above the next item that overlaps it in the layer; if nothing covers it, it moves to the bottom of the next layer up (and says so).
- **Layer for new things:** until you pick a layer, stickers use a natural layer (moon, cloud, snowflake, star,
  sleigh and angel go to Sky; snow pile to Front; the rest to Middle) and brushes go to Front. After you pick one in
  the Layers menu (or move something), new things go there.
- **Zoom and pan:** pinch or double-tap on phones, 1x to 5x. Home view, Whole view and free view are three modes;
  "Whole" is disabled when already whole. A minimap shows where you are while zoomed. There is no zoom pill on phones. On a
  laptop the mouse wheel zooms around the cursor, trackpad pinch zooms, and right-drag or middle-drag pans. A right-click (no drag) on the
  scene turns the active tool (brush, magic pen) off, or deselects the selected item when no tool is active; the browser
  context menu is suppressed on the scene. Two-finger
  gestures never select or move items by accident.
- **Layers menu:** a popover with an eye and an "Only" button per layer, and "All layers". The 3D view has its own round button next to it.
- **3D view:** the four layers pull apart in 3D. Drag to orbit, pinch or wheel to zoom. Eye buttons float at each
  layer to dim it, and next to each an "open" button that leaves 3D with only that layer shown (like "Only" in the
  Layers menu), ready to edit. It is view only: nothing can be edited there.
- **Undo and redo:** 100 steps. Undoing a delete brings the item back under a new id.
- **Shortcuts (laptop):** Ctrl/Cmd+Z undo, Ctrl/Cmd+Shift+Z or Ctrl+Y redo, Ctrl/Cmd+S save, Delete, Ctrl/Cmd+D
  copy, arrows nudge 4 px (Shift 40), `[` and `]` order, H and V flip, 0 whole scene, Escape deselects or leaves 3D.

### Saving

Changes apply on the device first, then go to the server about 2 seconds later (or at once with Save). The pill shows
**Saved**, **Saving...**, **Offline, N changes kept on this device** or **Editing paused for voting**. If the network drops, nothing is
lost: the changes wait on the device and are sent later. The last copy of the scene is also kept, so reopening it
without network still shows it. Teammates' and the agent's changes appear within about 2 seconds.

## AI and MCP

Four ways to get AI help:

1. **The built-in AI** (when the host configured one). One generation is called a "wish".
   - **Tixy and Code:** the **Text** tab has a box and a "Make it" button. The answer fills the editor and the preview; the
     user looks at it and taps Add. A draft that is not an untouched example is sent along, so "slower" changes it.
   - **Tixy and Code items in the Edit tab:** the same box changes the item ("make it blue"). The answer goes through the
     small preview like typed text, so one that fails never reaches the scene. One undo step.
   - **Magic pen:** "Make it nice" (Magic pen tab, and Edit tab of a sketch) shows the picture first, with **Use it** and
     **Try again**. Use it replaces the sketch in the same place; Undo brings the sketch back.
   - A wish keeps running while the user is in another tab. Under the button: the seconds while waiting, what went
     wrong, or "Your text goes to an AI service. 47 wishes left."
   - **Not configured:** the button is disabled, with "LLM/AI integration is not enabled in this instance." The same
     line says when the admin switched the AI off or the wishes are used up.
2. **Connect an agent.** The **AI** button (top row) opens a dialog: a status light ("Agent connected" while a tool was
   called in the last minute), the personal MCP link with Copy, and a chip per app with the right setup command:
   Claude Code, Codex, Gemini CLI, Cursor, VS Code, the Claude app (custom connector), or any other agent. Then the
   user asks something like "Draw a reindeer on the left roof."
3. **No agent: copy a prompt.** In Gizmos, **Paste** has "Copy AI prompt" for SVG, Code or Tixy. It copies a prompt with the
   scene description, anchors and format rules for any chatbot.
4. **Paste the answer.** The paste box detects what it got (SVG, `draw` code, or a single tixy expression), shows a
   preview and adds it to the scene.

**Magic pen flow.** The user scribbles in Magic pen. The sketch shows as a dashed box "waiting for the AI".
The user can describe it ("What is it?", or "Describe it for the AI" in the Edit tab). Then they tap "Make it nice", or tell their own
agent "make my sketch nice". The agent reads the sketch (strokes and description) and replaces it with an SVG in
the same place. Until then the sketch has only that free-text description (up to 1500 characters); in the scene it shows only "Make it nice with AI".

**What agents can do:** read the scene and its anchors, list stickers, add stickers, SVG, code and tixy, move,
resize or delete items, and read and replace sketches. If the user picked a layer, the agent's new things go there
unless the agent names a layer. Code errors show up in the scene state so the agent can fix them.

## Wall (`/wall`)

- **Title bar:** "Christmas Wall", **Back to all tiles** (enabled in focus view), **Remove** (in focus view), **Auto-tour**,
  **Open voting / Close voting / Show results**, **Christmas surprise**.
- **Grid:** all tiles at once, no scrolling. The column count that gives the biggest 16:9 tiles is chosen. Each tile
  is the live scene with a nickname pill and an eye button. The last tile is the **QR tile** "Join the wall". Hidden
  scenes and scenes without a base leave the grid.
- **Address as text:** the QR tile and the tour's corner print the app's address next to the code for people who cannot
  scan: `http://192.168.1.20:3000`, or just `xmas.example.com` for an https address. The PIN is never part of it. Tiles too small for
  readable text show only the QR code.
- **Updated:** a tile whose scene changed glows with an "Updated" badge for 20 seconds. The admin's own hide/unhide does not count.
- **Side menu** "Elves N" (foldable, 260 to 320 px wide so nicknames fit; at most 46% of a narrow screen): every nickname. Click to focus (click again to go back), the eye hides or shows,
  the bin removes the scene for good. Logged in and with the built-in AI configured, a line on top shows the wishes used
  ("AI 12 / 1000") and a switch that stops the AI for everyone. Hidden scenes are dimmed, scenes without a base say "picking...".
  After a tab crash caused by code (out of memory), a small note on top names whose code is paused, with "Run code again".
- **Focus view:** one scene big, with a big nickname. Esc or "Back to all tiles" returns.
- **Auto-tour:** full screen, 8 seconds per scene with a crossfade, a big nickname, a corner QR and a small round
  clock. Scenes that changed since they were last shown come first, then the one shown longest ago, never the same
  twice in a row. Click or Esc stops it.
- **Admin PIN:** the wall opens for everyone. A modal with a 6-digit keypad appears when you start voting, use the
  surprise, hide, or remove. After a correct PIN the action runs, and the browser stays logged in for 3 days.
  There is no default PIN: without `ADMIN_PIN` on the server, admin login is off and the modal says so.
- **User PIN in the QR code:** the wall opens for everyone, so only a logged-in wall gets the user PIN. Then every QR code
  carries it and the QR tile and the tour's corner also print it ("PIN 2412 2026") for people who cannot scan. Before
  that a red "Log in to put the PIN in the QR code" button shows in the title bar.
- **Hide** takes a scene off the grid, the tour and the ballot. **Remove** deletes it for good (confirmation dialog):
  its items, its nickname and its key. Its picks on other ballots drop out and the ones below move up. The owner's phone goes back to join.
- Code and tixy items run at 10 fps in the grid and at full speed in focus view and the tour.

## Voting

- The admin opens voting from the wall. **Editing pauses** on every phone while voting is open and after results.
- **Phone:** a "Voting is open!" sheet, then rank: tap a scene for 1st, again for 2nd and 3rd, tap a chosen one to
  remove it. Your own scene is not in the list. 1st is required, 2nd and 3rd are optional (no 3rd without a 2nd).
  "Check & send" shows the podium, then "Send ballot", then "Ballot sent!". The ballot can be changed until voting
  closes. **One ballot per scene:** teammates share it. A scene can only vote if it has a base and at least one item.
- **Wall while open:** "Vote on your phone", a QR code and a live count ("12 of 31 ballots in"). Buttons: "Close voting & show
  results" and "Cancel voting".
- **Points:** 3, 2, 1. **Ties:** total points, then more 1st places, then more 2nd places, otherwise a shared place
  (places go 1, 1, 3).
- **Hidden scenes** are not on the ballot and get no points, but they may still vote.
- **Results:** a podium reveals 3rd, then 2nd, then 1st, with the scenes playing live and confetti. Scenes with zero points never
  stand on it. Buttons: "Back to the wall" (hides the podium only), "Replay", "Reopen editing" (state back to closed).
- Ballots stay when voting closes or reopens, so an accidental close can be undone. The state can move in any
  order (closed, open, revealed). Clearing all ballots exists only in the API (`POST /api/admin/vote/reset`), not as a button.

## Christmas surprise (Čert)

A funny devil character (our own design) the admin steers around the wall. It exists only in the admin's browser:
nothing is saved and nothing is sent to the server. Needs the PIN to switch on.

- A small bar at the top: **Walk** (1), **Coal hands** (2), **Fire** (3), and **Call Čert here** (C) when he is
  not in the current view. A hint line says what a click does.
- **Walking** is harmless. **Weapons** only work in the focus view (one scene), not in the grid.
- He walks fast (about 640 px/s on a 1920 px wide wall); the walk cycle follows his speed and size so the feet keep up.
- **Coal hands:** click a point, he throws a big coal lump from a distance (about a quarter of the wall's width; he only walks if he is
  too close or too far). Where it lands the ground cracks into a crater (fades after about 10 s), rocks, coal bits, snow and dust fly,
  the scene shakes, items within about 220 stage px fly off, items further out (to about 520 px) get knocked, tumble and settle back,
  and coal lumps stay around the crater.
- **Fire:** click a point, he throws fire from his hands (a fireball) or breathes it from his mouth, one after another. Hold the
  pointer down to keep breathing fire at the pointer. Items within about 210 px burn and turn charred, a second hit turns them to ash.
  Where fire lands, small flames burn for a few seconds, then smoke and a scorch mark fade.
- The effects are canvas particles (flames with additive blending, embers, smoke, debris) with a cap that follows the quality tier.
- Čert belongs to the view he was called into. Switching views leaves him behind. During the auto-tour he and the bar hide.
- Damage is remembered per scene while the surprise is on, so it also shows on the grid tile. Turning it off: he waves, walks
  out, items fly back, char fades, coal pops away.
- With "reduce motion" set, he fades instead of walking and damage only fades.

## Other behaviour

- **PWA:** a web manifest and an "install the app" offer. There is no service worker, so a reload with no network shows
  the browser's offline page. Full screen is in the editor menu.
- **Fonts and assets** are self-hosted, so venue Wi-Fi does not need Google Fonts.
