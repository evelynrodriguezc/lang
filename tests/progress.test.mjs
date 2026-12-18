import { test } from 'node:test';
import assert from 'node:assert/strict';
import { secondsByDay, streak, dailyProgress, FIRST_ANSWER_SECONDS, STREAK_MIN_SECONDS } from '../src/core/progress.js';

const at = (day, sec) => ({ day, t: Date.parse(`${day}T10:00:00Z`) + sec * 1000 });

test('secondsByDay: sums short gaps, credits a fixed time after pauses', () => {
  const log = [at('2027-01-10', 0), at('2027-01-10', 20), at('2027-01-10', 50), at('2027-01-10', 500), at('2027-01-10', 530)];
  const s = secondsByDay(log);
  // first answer 10 + 20 + 30, pause (450s) → 10, then + 30
  assert.equal(s.get('2027-01-10'), FIRST_ANSWER_SECONDS + 20 + 30 + FIRST_ANSWER_SECONDS + 30);
});

test('secondsByDay: days are separate, order does not matter, bad rows ignored', () => {
  const log = [at('2027-01-11', 10), at('2027-01-10', 0), { t: 'x' }, null, at('2027-01-11', 0)];
  const s = secondsByDay(log);
  assert.equal(s.get('2027-01-10'), FIRST_ANSWER_SECONDS);
  assert.equal(s.get('2027-01-11'), FIRST_ANSWER_SECONDS + 10);
});

test('streak counts back from today, or from yesterday if today is not done yet', () => {
  const full = STREAK_MIN_SECONDS;
  const byDay = new Map([['2027-01-07', full], ['2027-01-08', full], ['2027-01-09', full]]);
  assert.deepEqual(streak(byDay, '2027-01-10'), { days: 3, todayCounts: false });
  byDay.set('2027-01-10', full);
  assert.deepEqual(streak(byDay, '2027-01-10'), { days: 4, todayCounts: true });
  assert.deepEqual(streak(byDay, '2027-01-12'), { days: 0, todayCounts: false });
});

test('streak ignores days below the minimum', () => {
  const byDay = new Map([['2027-01-09', STREAK_MIN_SECONDS - 1], ['2027-01-08', STREAK_MIN_SECONDS]]);
  assert.equal(streak(byDay, '2027-01-10').days, 0);
});

test('dailyProgress caps at 100% and flags done', () => {
  const byDay = new Map([['2027-01-10', 12 * 60 + 30]]);
  assert.deepEqual(dailyProgress(byDay, '2027-01-10', 30), { minutes: 12, goalMinutes: 30, fraction: 0.4, done: false });
  byDay.set('2027-01-10', 45 * 60);
  assert.equal(dailyProgress(byDay, '2027-01-10', 30).fraction, 1);
  assert.equal(dailyProgress(byDay, '2027-01-10', 30).done, true);
  assert.equal(dailyProgress(new Map(), '2027-01-10', 30).minutes, 0);
});
