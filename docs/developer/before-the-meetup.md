# Before the meetup

Stop adding features, then go through the "Meetup checklist" in [operations.md](../spec/operations.md). The commands
for it (server running, `BASE_URL` = its address; add `USER_PIN=...` if the server has one):

```sh
export BASE_URL=http://localhost:3000
# Load test: 40 fake editors + a wall for 10 minutes (prints stats every 10 s, summary at the end)
EDITORS=40 MINUTES=10 npx tsx scripts/loadtest.ts
# Seed ~8 demo scenes (safe to run again), so the wall is not empty
npx tsx scripts/seed.ts
# Export everything (scenes incl. hidden, items, svg markup, ballots; no keys). Or open /api/admin/export in the
# logged-in wall browser.
curl -c jar -H 'Content-Type: application/json' -d '{"pin":"<ADMIN_PIN>"}' $BASE_URL/api/admin/login
curl -b jar -OJ $BASE_URL/api/admin/export
rm jar
# Backup: stop the server (or copy all three files together), the WAL holds recent writes
mkdir -p backup && cp data/christmas.db* backup/
```

The load test scenes are named `loadtest-<n>`; remove them on the wall or wipe the database afterwards.

## Plan B: run on a laptop and expose it

If the venue network or Fly misbehaves, or phones cannot reach your laptop over the Wi-Fi:

```sh
cloudflared tunnel --url http://localhost:3000   # prints https://...trycloudflare.com
# put that address into .env as PUBLIC_URL, then in a second terminal:
npm start
```

The address changes each time the tunnel starts.
