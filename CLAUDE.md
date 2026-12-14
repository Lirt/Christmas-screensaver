# Christmas Screensaver

A Christmas "screensaver" web app for a local IT meetup (Tuesday 2026-12-15, evening). People scan a QR code on the
projector, pick a nickname and a base scene, and decorate it on their phone (stickers, brushes, code, tixy, or their
own AI agent through our MCP server). An admin wall shows all scenes, auto-tours them, runs voting and has a
"Christmas surprise" monster.

## Read first
1. `docs/spec/README.md`: what the app is, with links to the product, design, architecture and operations specs.
   The app is the truth: if the spec and the code differ, fix whichever is wrong.
2. `docs/spec/design.md`: the look (style A "Toy workshop"), tokens and layout rules. `design/` has the older
   prototypes for reference only (the app wins). Live canvas: https://claude.ai/artifact/5zspTG6G16ehiKJQ1MxxWe

## Working agreements
- The user trusts Claude with technical decisions and with screens that have no prototype: decide, note the decision
  in the matching `docs/spec` file, and keep going. Ask only about product or look changes to the prototyped screens.
- Phones first (portrait and landscape), laptops too. The scene is the main part of the screen; controls are small.
- No server-side AI and no API keys: AI comes from users' own agents through MCP.
- Keep it playful, colourful, elfy. No cyberpunk or hacker look.
