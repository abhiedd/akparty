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
