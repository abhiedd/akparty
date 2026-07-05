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

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (url.pathname === '/join') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(joinPageHtml);
      return;
    }
    res.writeHead(404);
    res.end('Not found');
  });

  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (socket, req) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const roomId = url.searchParams.get('room');
    if (!roomId) {
      socket.close(4000, 'Missing room parameter');
      return;
    }

    roomManager.join(roomId, socket);

    socket.on('message', (data) => {
      roomManager.broadcast(roomId, data.toString(), socket);
    });

    socket.on('close', () => {
      roomManager.leave(roomId, socket);
    });
  });

  return server;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const PORT = process.env.PORT || 8787;
  const server = createServer();
  server.listen(PORT, () => {
    console.log(`Watch Party relay listening on port ${PORT}`);
  });
}
