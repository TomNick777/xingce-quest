import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateSm2 } from '../server/sm2.mjs';

test('SM-2 quality < 3 resets repetitions and sets interval to 1 day', () => {
  const res = calculateSm2({ easeFactor: 2.5, intervalDays: 12, repetitions: 4, quality: 1 });
  assert.equal(res.repetitions, 0);
  assert.equal(res.intervalDays, 1);
  assert.ok(res.easeFactor >= 1.3);
});

test('SM-2 quality 4 progresses 1 -> 6 -> round(6 * ef)', () => {
  const r1 = calculateSm2({ easeFactor: 2.5, intervalDays: 0, repetitions: 0, quality: 4 });
  assert.equal(r1.repetitions, 1);
  assert.equal(r1.intervalDays, 1);

  const r2 = calculateSm2({ easeFactor: r1.easeFactor, intervalDays: r1.intervalDays, repetitions: r1.repetitions, quality: 4 });
  assert.equal(r2.repetitions, 2);
  assert.equal(r2.intervalDays, 6);

  const r3 = calculateSm2({ easeFactor: r2.easeFactor, intervalDays: r2.intervalDays, repetitions: r2.repetitions, quality: 4 });
  assert.equal(r3.repetitions, 3);
  assert.equal(r3.intervalDays, Math.round(6 * r2.easeFactor));
});

test('SM-2 quality 5 enforces minimum 14 days interval', () => {
  const res = calculateSm2({ easeFactor: 2.5, intervalDays: 0, repetitions: 0, quality: 5 });
  assert.equal(res.intervalDays, 14);
  assert.equal(res.repetitions, 1);
});

test('SM-2 quality 0 resets repetitions and sets interval to 1 day', () => {
  const res = calculateSm2({ easeFactor: 2.5, intervalDays: 10, repetitions: 3, quality: 0 });
  assert.equal(res.repetitions, 0);
  assert.equal(res.intervalDays, 1);
});

test('SM-2 easeFactor never drops below 1.3', () => {
  let ef = 1.4;
  for (let i = 0; i < 5; i++) {
    ef = calculateSm2({ easeFactor: ef, intervalDays: 1, repetitions: 0, quality: 0 }).easeFactor;
  }
  assert.equal(ef, 1.3);
});
