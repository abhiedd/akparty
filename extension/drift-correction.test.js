import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeDriftCorrection } from './drift-correction.js';

test('returns null when drift is within threshold', () => {
  assert.equal(computeDriftCorrection(100, 101, 2), null);
});

test('returns the remote time when drift exceeds threshold', () => {
  assert.equal(computeDriftCorrection(100, 105, 2), 105);
});

test('handles negative drift the same as positive drift', () => {
  assert.equal(computeDriftCorrection(105, 100, 2), 100);
});

test('throws for non-numeric input', () => {
  assert.throws(() => computeDriftCorrection('a', 1, 2), TypeError);
});
