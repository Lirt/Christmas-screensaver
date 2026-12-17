# Christmas Screensaver

People scan a QR code, pick a nickname and decorate a Christmas scene on their phone. A wall on the projector or TV shows
all scenes live, as a slideshow, with voting and a Christmas surprise.

## Quickstart

Needs Node 22.13+.

```sh
npm start
```

- **Users:** `http://<laptop IP>:3000`, or scan the QR code on the wall (same Wi-Fi as the laptop)
- **Admin:** `http://localhost:3000/wall` on the projector. **Auto-tour** starts the slideshow. Voting, hiding scenes and the
  surprise need an `ADMIN_PIN` (see [Settings](#settings))

## Quickstart with your coding agent

Open this folder in Claude Code, Codex, Cursor or a similar agent and ask:

> Read AGENTS.md and help me run this app for my event. Ask me if I want it on this laptop or on Fly.io, then guide me step by step.

Type API keys into `.env` yourself, not into the chat.

## Settings

All are optional. Run `cp .env.example .env`, edit `.env` and restart.

| Variable | Default | Meaning |
|---|---|---|
| `ADMIN_PIN` | none | 6 digits. Without it there is no voting, hiding or surprise |
| `USER_PIN` | none | 8 digits people need to join. The QR code carries it once you log in on the wall (red button) |
| `PUBLIC_URL` | the laptop's network address | What the QR code opens. Set it for a tunnel or Fly.io |
| `AI_PROVIDER` | none (AI off) | `anthropic`, `openai` or `compatible` (DeepSeek, local models, ...) |
| `AI_API_KEY` | none | Key of that service. Use one with a spending limit |
| `AI_MODEL` | `claude-opus-5-5` for `anthropic` | Required for the other two |
| `AI_BASE_URL` | none | Required for `compatible`, e.g. `https://api.deepseek.com` |
| `AI_MAX_PER_SCENE` | `50` | AI generations per scene |
| `AI_MAX_TOTAL` | `1000` | AI generations in all |
| `AI_MAX_PARALLEL` | `8` | AI generations at the same time |
| `AI_EFFORT` | the model's own | `low`, `medium` or `high`, if the model supports it |
| `AI_MAX_OUTPUT_TOKENS` | `16000` | Longest AI answer |
| `PORT` | `3000` | Port of the server |
| `DATA_DIR` | `./data` | Folder of the database |

## Deploy to Fly.io

Replace `my-xmas-app`. The PINs and AI settings come from your `.env`. Fly bills for the machine and the volume.

```sh
fly auth login
fly apps create my-xmas-app
fly volumes create data -a my-xmas-app --region fra --size 3
fly secrets set -a my-xmas-app --stage PUBLIC_URL=https://my-xmas-app.fly.dev
grep -E '^(ADMIN_PIN|USER_PIN|AI_[A-Z_]+)=.' .env | fly secrets import -a my-xmas-app --stage   # never the whole .env
fly deploy -a my-xmas-app --primary-region fra --vm-size performance-1x --ha=false
```

Then open `https://my-xmas-app.fly.dev/wall`. Later deploys: `fly deploy -a my-xmas-app`. [Details](docs/spec/operations.md#deploy-on-flyio)

## More

- [Before the meetup](docs/developer/before-the-meetup.md): load test, demo scenes, export, backup, tunnel
- [Development](docs/developer/development.md)
- [Specs](docs/spec/README.md): what the app does and how it is built
