# Design prototypes (accepted, style A "Toy workshop")

Live canvas (private claude.ai artifact, Play mode works there):
https://claude.ai/artifact/5zspTG6G16ehiKJQ1MxxWe

`prototypes/` holds copies of the canvas files, so you can read them without the artifact tools. They are
**reference for layout, copy, colours and interactions**, not app code. They are Design-canvas components
(`.dc.html`, need the canvas runtime `support.js`), so they don't open standalone in a browser.

| File | Screen | What to take from it |
|---|---|---|
| `PhonePortrait.dc.html` | Phone editor, portrait (390×844) | Scene starts whole at the top; bottom sheet with tabs Add · Brushes · Edit · Layers · AI & code; tapping the active tab collapses the sheet to the tab bar; zoom pill (− / % / + / Whole), double-tap zoom, drag to pan, minimap while zoomed; floating toolbar next to the selected item; corner pill (avatar, nickname, Saved) + Save; "turn your phone" tip; 3D layer view (CSS values in the file) |
| `PhoneLandscape.dc.html` | Phone editor, landscape (844×390) | Right icon rail (64 px) + panel (216 px), together ≤ 1/3 of the width; collapses to the rail; scene centred in the free area |
| `JoinFlow.dc.html` | Join flow, 4 phones | Nickname + dice; "name already has a scene → join the team" sheet; base scene picker (big preview + 2×2 cards); 3 first-visit tips with spotlight |
| `VoteFlow.dc.html` | Voting, 4 phones | "Voting is open" sheet (editing paused); rank by tapping (1st/2nd/3rd); podium check & send; "Ballot sent" + live ballot count |
| `ToyWall.dc.html` | Admin wall, projector (1280×720 shown, real 1920×1080) | Title bar with Auto-tour · Open voting · Christmas surprise; tile grid (3 or 4 columns); Updated glow + badge; eye on each tile; QR "Join the wall" tile; foldable right side menu with names (click = focus, eye = hide); focus view with big nickname and "Back to all tiles" |
| `canvas.json` | Canvas layout and notes | Notes with "try it" hints and decisions |

Notes:
- The open phone panel may be bigger than in the prototype (about 40 % of the screen), because it covers the
  scene and collapses (user decision, round 9).
- `JoinFlow.dc.html` contains placeholder art for the 4 base scenes and 8 sample scenes as path data in a
  320×180 box (`this.SCN` in its script). Scale ×6 for the 1920×1080 stage if you want a quick start for
  `content/bases/`.
- Style tokens (fonts, colours, button shapes) are listed in `docs/spec/design.md`. The prototypes are older than the app; the app wins.
