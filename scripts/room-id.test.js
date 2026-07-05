import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateRoomId } from './room-id.js';

test('generates an 8-character lowercase alphanumeric id', () => {
  const id = generateRoomId();
  assert.equal(id.length, 8);
  assert.match(id, /^[a-z0-9]{8}$/);
});

test('generates different ids across calls', () => {
  const ids = new Set(Array.from({ length: 50 }, () => generateRoomId()));
  assert.ok(ids.size > 40, 'expected at least some variation across 50 generated ids');
});
