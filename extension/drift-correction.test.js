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

test('treats drift exactly at the threshold as within tolerance', () => {
  assert.equal(computeDriftCorrection(100, 102, 2), null);
});

test('throws for NaN or Infinity input', () => {
  assert.throws(() => computeDriftCorrection(NaN, 105, 2), TypeError);
  assert.throws(() => computeDriftCorrection(100, Infinity, 2), TypeError);
});
