# Private-room voice

Voice is opt-in and uses a dedicated authenticated WebSocket, independent of racing input and snapshots. Join initially listens only; Enable mic requests browser microphone permission. Mic off stops all capture tracks. The room's game session token authenticates voice membership, and leaving/disconnecting the game closes the voice connection. Rematches keep voice alive.

Browser peers prefer WebRTC audio. Signaling and room membership are routed on the private voice socket. Until direct media is established (or if ICE cannot connect), 16 kHz mono G.711 mu-law frames are sent only to the voice members who need the fallback. Traffic is transported over TLS in production. Audio relay frames are not recorded or persisted. Direct WebRTC connections may reveal network addresses to room peers.

Optional TURN: configure `VOICE_TURN_URLS` (comma-separated `turn:` / `turns:` URLs) and `VOICE_TURN_SECRET` (coturn REST shared secret) on Railway. Time-limited relay credentials are minted per authorized voice member. In the absence of TURN credentials, the existing authenticated WebSocket media relay handles restricted networks without another service.

## Tests

```sh
npm run build:server
node server/voice.test.mjs
npm run test:server
MIXED_HTTP=1 npm run test:server
npm run build
```
