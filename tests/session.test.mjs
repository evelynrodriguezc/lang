import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSession, current, answer, practiced, remaining, total, isResumable } from '../src/core/session.js';

test('session: main queue then a practice pass over "again" cards', () => {
  let s = createSession(['a', 'b', 'c'], '2027-01-10');
  assert.deepEqual(current(s), { id: 'a', phase: 'main' });
  s = answer(s, 'good');
  s = answer(s, 'again');
  s = answer(s, 'easy');
  assert.deepEqual(s.stats, { again: 1, good: 1, easy: 1 });
  assert.deepEqual(current(s), { id: 'b', phase: 'relearn' });
  assert.equal(remaining(s), 1);
  assert.equal(total(s), 4);
  assert.throws(() => answer(s, 'good'));
  s = practiced(s);
  assert.equal(current(s), null);
  assert.equal(remaining(s), 0);
});

test('session: resumable only the same day and while unfinished', () => {
  const s = createSession(['a'], '2027-01-10');
  assert.ok(isResumable(s, '2027-01-10'));
  assert.ok(!isResumable(s, '2027-01-11'));
  assert.ok(!isResumable(answer(s, 'good'), '2027-01-10'));
  assert.ok(!isResumable(null, '2027-01-10'));
});

test('session: input arrays are not shared', () => {
  const q = ['a'];
  const s = createSession(q, '2027-01-10');
  q.push('b');
  assert.equal(s.queue.length, 1);
});
