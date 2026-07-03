import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseJoinLink } from './parse-join-link.js';

test('parses host and room from a valid join link', () => {
  const result = parseJoinLink('https://abc123.trycloudflare.com/join?room=xyz789');
  assert.deepEqual(result, { host: 'abc123.trycloudflare.com', room: 'xyz789' });
});

test('throws when the link has no room parameter', () => {
  assert.throws(() => parseJoinLink('https://abc123.trycloudflare.com/join'), /missing a room parameter/);
});

test('throws when the input is not a valid URL', () => {
  assert.throws(() => parseJoinLink('not-a-url'), /Not a valid URL/);
});

test('throws when the room parameter is present but empty', () => {
  assert.throws(() => parseJoinLink('https://abc123.trycloudflare.com/join?room='), /missing a room parameter/);
});

test('ignores unrelated query params and still extracts room', () => {
  const result = parseJoinLink('https://abc123.trycloudflare.com/join?foo=bar&room=xyz789&baz=qux');
  assert.deepEqual(result, { host: 'abc123.trycloudflare.com', room: 'xyz789' });
});
