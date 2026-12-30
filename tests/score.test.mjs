import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getReadiness } from '../skills/pdpa-audit-lk/scripts/lib/score.mjs';

const score = (...results) => getReadiness(results.map((result) => ({ result })));

test('scores only the duties that apply', () => {
  assert.deepEqual(score('met', 'partly_met', 'gap', 'gap', 'not_applicable'), { score: 37, highest: 37, applicable: 4, unverified: 0 });
  assert.equal(score('not_applicable'), null);
  assert.equal(score(), null);
});

test('gives no points for what could not be verified', () => {
  assert.deepEqual(score('met', 'cant_verify'), { score: 50, highest: 100, applicable: 2, unverified: 1 });
  assert.equal(score('cant_verify').score, 0);
});

test('reaches 100 only when every duty that applies is met', () => {
  assert.equal(score('met', 'met').score, 100);
  assert.equal(score(...Array(299).fill('met'), 'partly_met').score, 99);
});
