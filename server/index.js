import http from 'node:http';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { WebSocketServer } from 'ws';
import { createRoomManager } from './room-manager.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const joinPageHtml = readFileSync(path.join(__dirname, 'join-page.html'), 'utf8');

export function createServer() {
  const roomManager = createRoomManager();

  // Public session info for the host's popup. The start-watch-party script POSTs
  // the tunnel room + public host here once the tunnel is up, so the popup can
  // adopt the same room and hand out a correct (public) invite link.
  let session = {
    room: process.env.ROOM_ID || null,
    host: process.env.PUBLIC_HOST || null,
  };

  const server = http.createServer((req, res) => {
    const host = req.headers.host || 'localhost';
    const url = new URL(req.url, `http://${host}`);

    if (url.pathname === '/session') {
      if (req.method === 'POST') {
        let body = '';
        req.on('data', (chunk) => { body += chunk; });
        req.on('end', () => {
          try {
            const parsed = JSON.parse(body);
            session = { room: parsed.room || null, host: parsed.host || null };
          } catch {}
          res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
          res.end(JSON.stringify({ ok: true }));
        });
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
      res.end(JSON.stringify(session));
      return;
    }

    if (url.pathname === '/join' || url.pathname === '/join/' || url.pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(joinPageHtml);
      return;
    }
    res.writeHead(404);
    res.end('Not found');
  });

  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (socket, req) => {
    const host = req.headers.host || 'localhost';
    const url = new URL(req.url, `http://${host}`);
    const roomId = url.searchParams.get('room');
    if (!roomId) {
      socket.close(4000, 'Missing room parameter');
      return;
    }

    roomManager.join(roomId, socket);
    const joinPresence = JSON.stringify({ type: 'presence', count: roomManager.roomSize(roomId) });
    roomManager.broadcastAll(roomId, joinPresence);

    const currentState = roomManager.getRoomState(roomId);
    if (currentState && currentState.url) {
      socket.send(JSON.stringify({
        type: 'sync-state',
        url: currentState.url,
        time: currentState.time || 0,
        paused: currentState.paused ?? false,
      }));
    }

    socket.on('message', (data) => {
      const msgStr = data.toString();
      try {
        const parsed = JSON.parse(msgStr);
        if (parsed.url || parsed.time !== undefined) {
          roomManager.setRoomState(roomId, {
            url: parsed.url,
            time: parsed.time,
            paused: parsed.paused,
          });
        }
      } catch {}
      roomManager.broadcast(roomId, msgStr, socket);
    });

    socket.on('close', () => {
      roomManager.leave(roomId, socket);
      const leavePresence = JSON.stringify({ type: 'presence', count: roomManager.roomSize(roomId) });
      roomManager.broadcastAll(roomId, leavePresence);
    });
  });

  return server;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const PORT = process.env.PORT || 8787;
  const server = createServer();
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Watch Party relay listening on port ${PORT}`);
  });
}
