# Christmas Screensaver

A Christmas "screensaver" web app for events. People scan a QR code on the projector, pick a nickname and a base scene,
and decorate it on their phone (stickers, brushes, code, tixy, the built-in AI, or their own AI agent through our MCP
server). An admin wall shows all scenes, auto-tours them, runs voting and has a "Christmas surprise" monster.

Two kinds of requests come here: **someone wants to run the app** (next section) or **someone wants to change it**
("Changing the app").

## Helping someone run the app

Guide them one step at a time, in plain words, and run the commands for them where you can. The README has the short
version, `docs/developer/` the commands, `docs/spec/operations.md` every detail.

**1. Ask first** (all at once, with the suggested default):
- Where should it run? **This laptop** (free; everybody on the same Wi-Fi), **this laptop with a tunnel** (people on any
  network), or **Fly.io** (a public address that stays up; needs a Fly account and costs money). For a real event suggest Fly.io.
- Built-in AI? Optional. They need an API key from Claude, OpenAI or an OpenAI-compatible service such as DeepSeek.
- Should people need a PIN to join? Suggest yes on a public address, above all with the built-in AI on.

**2. Make `.env`:** `cp .env.example .env` (if there is no `.env` yet), then fill in random PINs (`ADMIN_PIN` 6 digits, `USER_PIN` 8 digits; not
`123456`) and the AI provider and model. **The API key is theirs to type:** ask them to put `AI_API_KEY` into `.env` in their
own editor. Never ask for it in the chat, never print `.env`, never commit it. Suggest a separate key with a spending limit.

**3a. This laptop:** needs Node 22.13+.
- Run `npm start` (it installs the packages and builds the web app first) and keep it running. It prints the addresses to open.
- `PUBLIC_URL` can stay empty: the QR code uses the laptop's network IP. Set it only if the laptop has several and the QR code shows the wrong one.
- If phones cannot open the address: a firewall blocks port 3000, or the venue Wi-Fi keeps devices apart (then use the tunnel or Fly.io).
- Tunnel: start `cloudflared tunnel --url http://localhost:3000`, put the printed `https://...trycloudflare.com` address
  into `PUBLIC_URL`, restart the server. The address changes each time the tunnel starts.

**3b. Fly.io:** follow "Deploy to Fly.io" in the README.
- They install `fly` and run `fly auth login` themselves. Ask for an app name and a region near the event.
- Before the first command that creates something, say what it creates and that Fly bills for it, and wait for a yes.
- Send secrets with the README's `grep ... | fly secrets import` line: it copies only the PINs and AI settings and shows
  nothing. **Never import the whole `.env`:** a `DATA_DIR` in it would move the database off the volume, and the next deploy would erase it.
- Exactly one machine (`--ha=false`), because the database is one SQLite file on a volume.

**4. Check it works:**
- `curl <address>/api/health` answers `{"ok":true,...}`. The startup log (`fly logs` on Fly) lists the addresses, every setting and warnings (PINs and the key only as "set"). A wrong
  setting stops the server and the log says which one.
- With AI on, let them try one wish of each kind (magic pen, Tixy, Code) on a phone. This uses their key.

**5. Tell them how to use it:** people open the address (or scan the QR code); the admin opens `/wall` on the projector, in full
screen. With a user PIN they must press the red "Log in to put the PIN in the QR code" button first. **Auto-tour** is
the slideshow. Before a real event, go through `docs/developer/before-the-meetup.md` with them.

## Changing the app

**Read first**
1. `docs/spec/README.md`: what the app is, with links to the product, design, architecture and operations specs.
   The app is the truth: if the spec and the code differ, fix whichever is wrong.
2. `docs/spec/design.md`: the look (style A "Toy workshop"), tokens and layout rules.

Commands: `docs/developer/development.md`.

**Check your work:** `npm run typecheck`, then the matching smoke test ("Scripts" in `docs/spec/operations.md`).

**Working agreements**
- The user trusts you with technical decisions and with new screens: decide, note the decision in the matching
  `docs/spec` file, and keep going. Ask only about product changes or changes to the look of existing screens.
- Phones first (portrait and landscape), laptops too. The scene is the main part of the screen; controls are small.
- AI comes two ways: the optional built-in AI (the host sets a service and key in the environment, `server/ai.ts`) and
  users' own agents through MCP. The app must work fully without the built-in AI. Keys stay on the server: never in
  the UI, a response or a log.
- A new environment variable goes into `server/config.ts`, `server/startup-info.ts`, `.env.example`, the README table and `docs/spec/operations.md`.
- Keep it playful, colourful, elfy. No cyberpunk or hacker look.
