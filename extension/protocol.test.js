import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeMessage, decodeMessage, isValidMessage } from './protocol.js';

test('encodes and decodes a play message round-trip', () => {
  const msg = { type: 'play', time: 42.5 };
  const encoded = encodeMessage(msg);
  assert.deepEqual(decodeMessage(encoded), msg);
});

test('encodes and decodes a reaction message round-trip', () => {
  const msg = { type: 'reaction', emoji: '❤️' };
  assert.deepEqual(decodeMessage(encodeMessage(msg)), msg);
});

test('rejects an unknown message type', () => {
  assert.equal(isValidMessage({ type: 'nonsense' }), false);
});

test('rejects a play message missing time', () => {
  assert.equal(isValidMessage({ type: 'play' }), false);
});

test('throws when decoding malformed JSON', () => {
  assert.throws(() => decodeMessage('{not json'), /Malformed JSON/);
});

test('throws when encoding an invalid message', () => {
  assert.throws(() => encodeMessage({ type: 'play' }), /Invalid message/);
});

test('rejects a play message with a NaN time', () => {
  assert.equal(isValidMessage({ type: 'play', time: NaN }), false);
});

test('encodes and decodes a heartbeat message round-trip', () => {
  const msg = { type: 'heartbeat', time: 88.2, paused: false };
  assert.deepEqual(decodeMessage(encodeMessage(msg)), msg);
});

test('encodes and decodes a chat message round-trip', () => {
  const msg = { type: 'chat', text: 'hello there' };
  assert.deepEqual(decodeMessage(encodeMessage(msg)), msg);
});

test('rejects a chat message with empty text', () => {
  assert.equal(isValidMessage({ type: 'chat', text: '' }), false);
});

test('rejects a heartbeat message with a non-boolean paused', () => {
  assert.equal(isValidMessage({ type: 'heartbeat', time: 1, paused: 'yes' }), false);
});

test('encodes and decodes a presence message round-trip', () => {
  const msg = { type: 'presence', count: 2 };
  assert.deepEqual(decodeMessage(encodeMessage(msg)), msg);
});
