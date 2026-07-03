import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRoomManager } from './room-manager.js';

function fakeSocket() {
  const sent = [];
  return { sent, send: (msg) => sent.push(msg) };
}

test('broadcasts a message to other members of the same room', () => {
  const manager = createRoomManager();
  const alice = fakeSocket();
  const bob = fakeSocket();
  manager.join('room-1', alice);
  manager.join('room-1', bob);

  manager.broadcast('room-1', 'hello', alice);

  assert.deepEqual(bob.sent, ['hello']);
  assert.deepEqual(alice.sent, []);
});

test('does not deliver messages to members of a different room', () => {
  const manager = createRoomManager();
  const alice = fakeSocket();
  const carol = fakeSocket();
  manager.join('room-1', alice);
  manager.join('room-2', carol);

  manager.broadcast('room-1', 'hello', alice);

  assert.deepEqual(carol.sent, []);
});

test('removes an empty room after the last member leaves', () => {
  const manager = createRoomManager();
  const alice = fakeSocket();
  manager.join('room-1', alice);
  assert.equal(manager.roomSize('room-1'), 1);

  manager.leave('room-1', alice);
  assert.equal(manager.roomSize('room-1'), 0);
});

test('joining the same socket to the same room twice does not duplicate membership', () => {
  const manager = createRoomManager();
  const alice = fakeSocket();
  manager.join('room-1', alice);
  manager.join('room-1', alice);

  assert.equal(manager.roomSize('room-1'), 1);
});

test('leaving a room the socket was never in is a no-op', () => {
  const manager = createRoomManager();
  const alice = fakeSocket();
  const bob = fakeSocket();
  manager.join('room-1', alice);

  assert.doesNotThrow(() => manager.leave('room-1', bob));
  assert.equal(manager.roomSize('room-1'), 1);

  assert.doesNotThrow(() => manager.leave('room-does-not-exist', alice));
});

test('broadcasting to a room that does not exist is a no-op', () => {
  const manager = createRoomManager();
  const alice = fakeSocket();

  assert.doesNotThrow(() => manager.broadcast('room-does-not-exist', 'hello', alice));
});
