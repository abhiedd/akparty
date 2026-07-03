import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEchoSuppressor } from './echo-suppression.js';

test('suppresses an echo that arrives within the window', () => {
  let now = 0;
  const suppressor = createEchoSuppressor(500, () => now);
  suppressor.markApplied('pause');
  now = 100;
  assert.equal(suppressor.shouldSuppress('pause'), true);
});

test('does not suppress an action after the window has passed', () => {
  let now = 0;
  const suppressor = createEchoSuppressor(500, () => now);
  suppressor.markApplied('pause');
  now = 600;
  assert.equal(suppressor.shouldSuppress('pause'), false);
});

test('does not suppress a type that was never marked applied', () => {
  const suppressor = createEchoSuppressor(500, () => 0);
  assert.equal(suppressor.shouldSuppress('play'), false);
});

test('only suppresses once per markApplied call', () => {
  let now = 0;
  const suppressor = createEchoSuppressor(500, () => now);
  suppressor.markApplied('pause');
  assert.equal(suppressor.shouldSuppress('pause'), true);
  assert.equal(suppressor.shouldSuppress('pause'), false);
});

test('tracks each type independently', () => {
  let now = 0;
  const suppressor = createEchoSuppressor(500, () => now);
  suppressor.markApplied('pause');
  now = 100;
  assert.equal(suppressor.shouldSuppress('play'), false);
  assert.equal(suppressor.shouldSuppress('pause'), true);
});
