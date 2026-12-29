# Hurdle Rivals online multiplayer

A single authoritative WebSocket process runs 60 Hz physics and broadcasts race snapshots at 20 Hz. Private six-character rooms for 2–8 phones. The host chooses any of the 30 tracks, players ready up, then every client must load its models before the shared countdown starts. No client-supplied position, score, or stats are accepted. Each player uses their chosen athlete and outfit; online competition is balanced (equal stats) and does not change local career progress. Four-lane track uses two starting rows when more than four runners join.

## Development
From `web`:
```
npm ci
npm run build:server
npm run test:server
npm run start:server
```
Open a second terminal and run `npm run dev`. Localhost defaults to ws://localhost:8080/ws; override using VITE_MULTIPLAYER_WS at build time. Health endpoint: GET /health. Public deployment uses TLS via Railway's edge. Vercel builds the mobile web frontend as before. The Android app uses the same public server address.

The server accepts only known browser origins (and non-browser clients without an Origin), validates player profiles, limits room and client counts, message size and frequency, and uses cryptographically generated room codes and private session tokens. Tokens allow 90 seconds to reconnect; a disconnected runner continues without inputs. Rooms are temporary, and server restarts/redeploys clear rooms. Use a single replica: multiple replicas need a shared room coordinator. No new database or user account is necessary. Rooms expire when idle.
