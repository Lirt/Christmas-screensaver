# Christmas Screensaver

A Christmas "screensaver" web app for a local IT meetup (Tuesday 2026-12-15, evening). People scan a QR code on the
projector, pick a nickname and a base scene, and decorate it on their phone (stickers, brushes, code, tixy, or their
own AI agent through our MCP server). An admin wall shows all scenes, auto-tours them, runs voting and has a
"Christmas surprise" monster.

## Read first
1. `TECH-PLAN.md`: the build spec. Build in the order of its §12 (components one by one). It wins over older notes.
2. `design/README.md` and `design/prototypes/`: the accepted UI (style A "Toy workshop"). Match layout, copy and the
   style tokens in `TECH-PLAN.md` §14. Live canvas: https://claude.ai/artifact/5zspTG6G16ehiKJQ1MxxWe
3. `christmas-screensaver.md`: product decisions and history (rounds 1–11) when you need the "why".

## Working agreements
- The user trusts Claude with technical decisions and with screens that have no prototype: decide, note the decision
  in `TECH-PLAN.md`, and keep going. Ask only about product or look changes to the prototyped screens.
- Phones first (portrait and landscape), laptops too. The scene is the main part of the screen; controls are small.
- No server-side AI and no API keys: AI comes from users' own agents through MCP.
- Keep it playful, colourful, elfy. No cyberpunk or hacker look.
