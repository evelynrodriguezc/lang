import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newState, grade, buildQueue, newAllowance, isDue, boxCounts, INTERVALS } from '../src/core/srs.js';
import { addDays, diffDays, toDay, isDay } from '../src/core/dates.js';

const T = '2027-01-10';

test('dates: add/diff across month, year and DST boundaries', () => {
  assert.equal(addDays('2027-01-31', 1), '2027-02-01');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2027-03-13', 1), '2027-03-14'); // US DST starts 2027-03-14
  assert.equal(addDays('2028-02-28', 1), '2028-02-29'); // leap year
  assert.equal(diffDays('2027-01-10', '2027-02-10'), 31);
  assert.equal(diffDays('2027-02-10', '2027-01-10'), -31);
  assert.equal(toDay(new Date(2027, 0, 5, 23, 59)), '2027-01-05');
  assert.ok(isDay('2027-02-28'));
  assert.ok(!isDay('2027-02-30'));
  assert.ok(!isDay('27-2-3'));
});

test('grade: new card good → box 1, due tomorrow', () => {
  const s = grade(newState('a'), 'good', T);
  assert.equal(s.box, 1);
  assert.equal(s.due, '2027-01-11');
  assert.equal(s.introduced, T);
  assert.equal(s.reps, 1);
  assert.equal(s.lapses, 0);
});

test('grade: good climbs one box with intervals 1-2-4-8-16 and caps at 5', () => {
  let s = newState('a');
  let day = T;
  const seen = [];
  for (let i = 0; i < 7; i++) {
    s = grade(s, 'good', day);
    seen.push([s.box, diffDays(day, s.due)]);
    day = s.due;
  }
  assert.deepEqual(seen, [[1, 1], [2, 2], [3, 4], [4, 8], [5, 16], [5, 16], [5, 16]]);
});

test('grade: easy skips a box', () => {
  const s = grade({ ...newState('a'), box: 2, due: T }, 'easy', T);
  assert.equal(s.box, 4);
  assert.equal(s.due, addDays(T, INTERVALS[4]));
});

test('grade: again drops to box 1 and counts a lapse only for studied cards', () => {
  const studied = grade({ ...newState('a'), box: 4, due: T, introduced: '2027-01-01' }, 'again', T);
  assert.equal(studied.box, 1);
  assert.equal(studied.due, '2027-01-11');
  assert.equal(studied.lapses, 1);
  assert.equal(studied.introduced, '2027-01-01');
  const fresh = grade(newState('b'), 'again', T);
  assert.equal(fresh.lapses, 0);
});

test('grade: due date is capped to the day before the exam', () => {
  const s = grade({ ...newState('a'), box: 4, due: T }, 'good', T, { examDay: '2027-01-15' });
  assert.equal(s.box, 5);
  assert.equal(s.due, '2027-01-14');
  // Exam tomorrow or past: no cap
  const s2 = grade({ ...newState('a'), box: 1, due: T }, 'good', T, { examDay: '2027-01-11' });
  assert.equal(s2.due, '2027-01-12');
});

test('grade: rejects unknown grades and does not mutate input', () => {
  const s = newState('a');
  assert.throws(() => grade(s, 'hard', T), RangeError);
  grade(s, 'good', T);
  assert.equal(s.box, 0);
});

const cards = [
  { id: 'x/a#meaning', note: 'x/a' },
  { id: 'x/b#meaning', note: 'x/b' },
  { id: 'x/c#meaning', note: 'x/c' },
  { id: 'x/a#ctest', note: 'x/a' },
  { id: 'x/b#ctest', note: 'x/b' },
  { id: 'x/c#ctest', note: 'x/c' },
];

test('queue: reviews first, most overdue then lowest box', () => {
  const states = new Map([
    ['x/a#meaning', { ...newState('x/a#meaning'), box: 3, due: '2027-01-09' }],
    ['x/b#meaning', { ...newState('x/b#meaning'), box: 1, due: '2027-01-08' }],
    ['x/c#meaning', { ...newState('x/c#meaning'), box: 2, due: '2027-01-09' }],
  ]);
  const q = buildQueue(cards, states, T, { newPerDay: 0 });
  assert.deepEqual(q.reviews, ['x/b#meaning', 'x/c#meaning', 'x/a#meaning']);
  assert.deepEqual(q.fresh, []);
});

test('queue: siblings are buried (one card per entry per day)', () => {
  const states = new Map([['x/a#meaning', { ...newState('x/a#meaning'), box: 2, due: T }]]);
  const q = buildQueue(cards, states, T, { newPerDay: 10 });
  assert.deepEqual(q.reviews, ['x/a#meaning']);
  assert.deepEqual(q.fresh, ['x/b#meaning', 'x/c#meaning']); // x/a#ctest buried
});

test('queue: an entry studied earlier today is not shown again', () => {
  const states = new Map([['x/a#meaning', { ...newState('x/a#meaning'), box: 1, due: '2027-01-11', last: T, introduced: T }]]);
  const q = buildQueue(cards, states, T, { newPerDay: 10 });
  assert.ok(!q.fresh.includes('x/a#ctest'));
});

test('queue: new-card limit counts cards already introduced today', () => {
  const states = new Map([['x/a#meaning', { ...newState('x/a#meaning'), box: 1, due: '2027-01-11', introduced: T, last: T }]]);
  const q = buildQueue(cards, states, T, { newPerDay: 2 });
  assert.equal(q.fresh.length, 1);
});

test('queue: maxReviews caps reviews', () => {
  const states = new Map(cards.slice(0, 3).map((c) => [c.id, { ...newState(c.id), box: 1, due: T }]));
  const q = buildQueue(cards, states, T, { newPerDay: 0, maxReviews: 2 });
  assert.equal(q.reviews.length, 2);
});

test('no new cards in the last 7 days before the exam', () => {
  const lim = { newPerDay: 15, noNewDaysBeforeExam: 7 };
  assert.equal(newAllowance([], T, lim, '2027-01-17'), 0);
  assert.equal(newAllowance([], T, lim, '2027-01-18'), 15);
  assert.equal(newAllowance([], T, lim, null), 15);
});

test('isDue and boxCounts', () => {
  assert.equal(isDue(undefined, T), false);
  assert.equal(isDue({ box: 0, due: null }, T), false);
  assert.equal(isDue({ box: 2, due: T }, T), true);
  assert.equal(isDue({ box: 2, due: '2027-01-11' }, T), false);
  const states = new Map([['x/a#meaning', { box: 2 }], ['x/b#meaning', { box: 5 }]]);
  assert.deepEqual(boxCounts(cards, states), [4, 0, 1, 0, 0, 1]);
});
