import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitWord, ctestParts, checkCtest, buildCards, editDistance } from '../src/core/cards.js';
import { planVocabSession, examCountdown } from '../src/core/planner.js';
import { normalizeSettings, DEFAULT_SETTINGS } from '../src/core/settings.js';

test('splitWord keeps floor(n/2) letters (C-test rule)', () => {
  assert.deepEqual(splitWord('substantial'), { shown: 'subst', hidden: 'antial' });
  assert.deepEqual(splitWord('data'), { shown: 'da', hidden: 'ta' });
  assert.deepEqual(splitWord('ox'), { shown: 'o', hidden: 'x' });
});

test('ctestParts finds the word as a whole word, keeping case', () => {
  const p = ctestParts('Analysis showed that the analysis was wrong.', 'analysis');
  assert.equal(p.before, '');
  assert.equal(p.shown, 'Anal');
  assert.equal(p.hidden, 'ysis');
  assert.equal(p.after, ' showed that the analysis was wrong.');
  assert.throws(() => ctestParts('No match here.', 'data'));
});

test('checkCtest: exact, full word, case and spaces', () => {
  assert.deepEqual(checkCtest('antial', 'substantial'), { correct: true, nearMiss: false });
  assert.deepEqual(checkCtest(' ANTIAL ', 'substantial'), { correct: true, nearMiss: false });
  assert.deepEqual(checkCtest('substantial', 'substantial'), { correct: true, nearMiss: false });
  assert.deepEqual(checkCtest('antail', 'substantial'), { correct: false, nearMiss: false });
  assert.deepEqual(checkCtest('antil', 'substantial'), { correct: false, nearMiss: true });
  assert.deepEqual(checkCtest('', 'substantial'), { correct: false, nearMiss: false });
});

test('editDistance', () => {
  assert.equal(editDistance('kitten', 'sitting'), 3);
  assert.equal(editDistance('', 'ab'), 2);
});

const decks = [{
  deck: 'd',
  entries: [
    { id: 'a', word: 'alpha', family: [{ word: 'alphas', pos: 'n.' }] },
    { id: 'b', word: 'beta', family: [] },
  ],
}];

test('buildCards introduces all meaning cards before C-tests, family last', () => {
  const ids = buildCards(decks).map((c) => c.id);
  assert.deepEqual(ids, ['d/a#meaning', 'd/b#meaning', 'd/a#ctest', 'd/b#ctest', 'd/a#family']);
});

test('planVocabSession fits the time budget with reviews first', () => {
  const cards = buildCards(decks);
  const states = new Map([['d/a#meaning', { id: 'd/a#meaning', box: 1, due: '2027-01-10' }]]);
  const plan = planVocabSession(cards, states, '2027-01-10', { ...DEFAULT_SETTINGS, sessionMinutes: 5 });
  assert.deepEqual(plan.queue, ['d/a#meaning', 'd/b#meaning']);
  assert.equal(plan.reviews, 1);
  assert.equal(plan.fresh, 1);
  assert.ok(plan.minutes >= 1);
});

test('examCountdown phases', () => {
  assert.equal(examCountdown('2027-01-10', null), null);
  assert.deepEqual(examCountdown('2027-01-10', '2027-02-14'), { days: 35, weeksLeft: 5, phase: 'build' });
  assert.equal(examCountdown('2027-01-10', '2027-01-25').phase, 'simulate');
  assert.equal(examCountdown('2027-01-10', '2027-01-15').phase, 'final');
  assert.equal(examCountdown('2027-01-10', '2027-01-01').phase, 'past');
});

test('normalizeSettings keeps valid values and drops invalid ones', () => {
  const s = normalizeSettings({
    examDay: '2027-02-30', goals: { speaking: 3.7, reading: 5 }, newPerDay: 999, sessionMinutes: 10,
  });
  assert.equal(s.examDay, null);
  assert.equal(s.goals.speaking, 4.5);
  assert.equal(s.goals.reading, 5);
  assert.equal(s.newPerDay, DEFAULT_SETTINGS.newPerDay);
  assert.equal(s.sessionMinutes, 10);
  assert.equal(normalizeSettings({ examDay: '2027-02-10' }).examDay, '2027-02-10');
});

test('normalizeSettings accepts known palettes only', () => {
  assert.equal(normalizeSettings({ palette: 'earth' }).palette, 'earth');
  assert.equal(normalizeSettings({ palette: 'neon' }).palette, 'neon');
  assert.equal(normalizeSettings({ palette: 'pink' }).palette, 'classic');
  assert.equal(normalizeSettings({}).palette, 'classic');
});

test('extraFor only counts today\'s extra blocks', async () => {
  const { extraFor } = await import('../src/core/planner.js');
  assert.equal(extraFor({ day: '2027-01-10', n: 20 }, '2027-01-10'), 20);
  assert.equal(extraFor({ day: '2027-01-09', n: 20 }, '2027-01-10'), 0);
  assert.equal(extraFor(null, '2027-01-10'), 0);
});

test('planVocabSession: extra blocks raise the new-card limit', () => {
  const many = buildCards([{ deck: 'd', entries: Array.from({ length: 40 }, (_, i) => ({ id: `w${i}`, word: `word${i}`, family: [] })) }]);
  const base = { ...DEFAULT_SETTINGS, newPerDay: 5, sessionMinutes: 15 };
  assert.equal(planVocabSession(many, new Map(), '2027-01-10', base).fresh, 5);
  assert.equal(planVocabSession(many, new Map(), '2027-01-10', base, 10).fresh, 15);
});

test('normalizeSettings: daily goal accepts 15/30/45/60 only', () => {
  assert.equal(normalizeSettings({}).dailyGoalMinutes, 30);
  assert.equal(normalizeSettings({ dailyGoalMinutes: 60 }).dailyGoalMinutes, 60);
  assert.equal(normalizeSettings({ dailyGoalMinutes: 20 }).dailyGoalMinutes, 30);
});
