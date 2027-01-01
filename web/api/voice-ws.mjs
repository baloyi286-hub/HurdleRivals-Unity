// Separate voice WebSocket bridge. Audio never enters the game connection.
import { createServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';

const UPSTREAM = 'wss://race-server-production-986d8944.up.railway.app/voice';
const allowedOrigin = origin => origin === 'https://hurdlerivals.online' ||
  origin === 'https://www.hurdlerivals.online' ||
  /^https:\/\/hurdle-rivals-mobile-test(?:-[a-z0-9.-]+)?\.vercel\.app$/i.test(origin || '');
const server = createServer((_req, res) => {
  res.writeHead(426, {'Content-Type':'application/json','Cache-Control':'no-store'});
  res.end(JSON.stringify({status:'websocket-required'}));
});
const wss = new WebSocketServer({
  server, maxPayload: 16384, perMessageDeflate: false,
  verifyClient: ({origin}) => allowedOrigin(origin),
});
const BUFFER_LIMIT = 512 * 1024;
const forward = (target, data, binary) => {
  if (target.readyState !== WebSocket.OPEN || target.bufferedAmount > BUFFER_LIMIT) return false;
  try { target.send(data, {binary}); return true; } catch { return false; }
};
wss.on('connection', (client, req) => {
  const upstream = new WebSocket(UPSTREAM, {
    origin: req.headers.origin, perMessageDeflate:false, handshakeTimeout:8000,
    maxPayload:BUFFER_LIMIT,
  });
  let closed = false;
  const stop = (code=1011, reason='Voice connection interrupted') => {
    if (closed) return;
    closed = true;
    for (const socket of [client, upstream]) {
      if (socket.readyState === WebSocket.CONNECTING) socket.terminate();
      else if (socket.readyState === WebSocket.OPEN) socket.close(code, reason);
    }
  };
  upstream.on('message', (data, binary) => {
    if (!forward(client, data, binary)) stop();
  });
  client.on('message', (data, binary) => {
    if (binary) return stop(1003, 'Text messages only');
    // Clients wait for Railway's hello before sending their first message.
    if (!forward(upstream, data, false)) stop();
  });
  client.on('close', () => stop(1000, 'Client disconnected'));
  upstream.on('close', (code) => stop(code === 4001 ? 4001 : 1012, 'Voice server disconnected'));
  client.on('error', () => stop());
  upstream.on('error', () => stop());
});
export default server;
