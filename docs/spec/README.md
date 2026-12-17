# Christmas Screensaver: spec

A small web app for a local IT meetup (Tuesday 2026-12-15, evening). People scan a QR code on the projector, pick a
nickname and a base scene, and decorate it on their phone. The projector shows all scenes together, like a
screensaver. It is a toy, built in a few days. It does not need to be perfect, but it must not break during the event.

## Who uses it

- **Participants** use the phone app at `/`. They can also use a laptop. They type a nickname, choose a base scene
  and add stickers, brushes, code, tixy animations, or things made by AI (built in, or their own agent through MCP).
- **The admin** opens the wall at `/wall` on the laptop connected to the projector. The wall shows every scene,
  runs an auto-tour, runs voting and has the "Christmas surprise" monster. Opening the wall needs no PIN. Only
  voting, the surprise, hiding and removing scenes need the 6-digit admin PIN. With a user PIN on the server, the wall
  must be logged in for the QR code to carry it.

## Files

| File | What is in it |
|---|---|
| [product.md](product.md) | Screens and flows: join, editor, AI and MCP, wall, voting, Christmas surprise |
| [design.md](design.md) | Look (style A "Toy workshop"), colours, fonts, layout rules |
| [architecture.md](architecture.md) | Stack, data model, sync, API, MCP tools, sandbox, security, limits, content |
| [operations.md](operations.md) | Environment, hosting on Fly, meetup checklist, emergencies, scripts |

How-to pages with the commands are in [../developer/](../developer/): development, before the meetup.

The app is the truth: where a spec and the app differ, fix whichever is wrong.

## Key decisions

- **Built-in AI is optional, and only the host configures it.** With an AI service set in the server's environment
  (Claude, OpenAI, or any OpenAI-compatible address), people type what they want on the phone. Without one those
  buttons are disabled and say so. Users' own agents (MCP) and copy-a-prompt work either way.
- **The AI never edits a scene by itself.** It answers the phone, the phone shows a preview, the user adds it.
- **The user PIN is optional.** It keeps strangers on the internet from using up the AI. It travels in the QR code.
- **Scenes are data, not pictures.** A scene is a base scene plus a list of items. The wall renders them live.
- **Nickname = scene = team.** There are no accounts. Typing the same nickname opens the same scene, so a team can
  share it. One ballot per scene.
- **One Node process, SQLite on one disk.** About 50 people do not need more. It runs as one machine.
- **One background per person.** Changing the background erases the scene (after a confirmation).
- **Editing pauses while voting is open.**

## Glossary

- **Scene**: what one nickname decorates. A base scene plus items.
- **Base scene** (base): the ready-made background, 24 of them. It has 4 layers (sky, back, middle, front) and named anchors.
- **Stage**: the fixed 1920x1080 drawing area every scene uses, so it looks the same on a phone, a tile and the projector.
- **Layer**: one of 4 planes (sky, back, middle, front). Items sit on a layer and have an order inside it.
- **Item**: one thing in a scene. Kinds: sticker, svg, brush, lights, sketch, code, tixy. (An `image` kind exists in the data format, but nothing creates it.)
- **Anchor**: a named place on a base scene (`roof_left`, `sky`, `ground`). Agents place things by anchor name.
- **Sticker**: a ready-made picture from the library (139 of them).
- **Sketch** (magic pen): a scribble that the built-in AI or an AI agent turns into a picture.
- **Tixy**: one expression `(t, i, x, y)` that drives a small grid of dots.
- **Wall**: the admin screen with all scenes.
- **Tile**: one scene on the wall grid. **Focus**: one scene shown big.
- **Ballot**: a scene's vote. Up to 3 other scenes, 3 / 2 / 1 points.
- **Čert**: the Christmas surprise monster (internal name, the button says "Christmas surprise").
- **User PIN**: optional 8 digits people need to join (`USER_PIN`). Not the admin PIN.
- **Wish**: one generation of the built-in AI (that is what the phone calls it).
- **Scene key**: the secret 16-character key of a scene. It gives edit access and is used in the MCP URL.
