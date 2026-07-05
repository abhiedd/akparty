import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { createRoomManager } from './room-manager.js';

function startTestServer() {
  const roomManager = createRoomManager();
  const server = http.createServer();
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (socket, req) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const roomId = url.searchParams.get('room');
    roomManager.join(roomId, socket);
    socket.on('message', (data) => {
      roomManager.broadcast(roomId, data.toString(), socket);
    });
    socket.on('close', () => roomManager.leave(roomId, socket));
  });

  return new Promise((resolve) => {
    server.listen(0, () => {
      const { port } = server.address();
      resolve({ server, port });
    });
  });
}

test('broadcasts a message from one client to another in the same room, not back to sender', async () => {
  const { server, port } = await startTestServer();

  const clientA = new WebSocket(`ws://localhost:${port}/ws?room=test-room`);
  const clientB = new WebSocket(`ws://localhost:${port}/ws?room=test-room`);

  await Promise.all([
    new Promise((resolve) => clientA.on('open', resolve)),
    new Promise((resolve) => clientB.on('open', resolve)),
  ]);

  const receivedByB = new Promise((resolve) => {
    clientB.on('message', (data) => resolve(data.toString()));
  });
  const receivedByA = [];
  clientA.on('message', (data) => receivedByA.push(data.toString()));

  clientA.send(JSON.stringify({ type: 'pause', time: 12.3 }));

  const messageAtB = await receivedByB;
  assert.equal(messageAtB, JSON.stringify({ type: 'pause', time: 12.3 }));

  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.deepEqual(receivedByA, []);

  clientA.close();
  clientB.close();
  server.close();
});

test('does not broadcast a message to a client in a different room', async () => {
  const { server, port } = await startTestServer();

  const clientA = new WebSocket(`ws://localhost:${port}/ws?room=room-a`);
  const clientC = new WebSocket(`ws://localhost:${port}/ws?room=room-b`);

  await Promise.all([
    new Promise((resolve) => clientA.on('open', resolve)),
    new Promise((resolve) => clientC.on('open', resolve)),
  ]);

  const receivedByC = [];
  clientC.on('message', (data) => receivedByC.push(data.toString()));

  clientA.send(JSON.stringify({ type: 'pause', time: 5 }));

  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.deepEqual(receivedByC, []);

  clientA.close();
  clientC.close();
  server.close();
});
