import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseResponse, fullSentence, buildSentenceCards, shuffledBank, checkSentence } from '../src/core/sentences.js';
import { validateSentenceSet } from '../tools/validate-content.mjs';
import { planSession, SECONDS_PER_SENTENCE } from '../src/core/planner.js';
import { buildCards } from '../src/core/cards.js';
import { DEFAULT_SETTINGS } from '../src/core/settings.js';
import { grade, newState } from '../src/core/srs.js';

const ROOT = new URL('..', import.meta.url).pathname;
const item = {
  id: 'x-01', pattern: 'present-perfect', context: 'c',
  response: 'Yes, I [have] [lived] [here] since May.', distractor: 'for', note: 'n',
};

test('parseResponse splits given text and tiles', () => {
  assert.deepEqual(parseResponse(item.response), {
    parts: ['Yes, I ', 0, ' ', 1, ' ', 2, ' since May.'],
    tiles: ['have', 'lived', 'here'],
  });
  assert.deepEqual(parseResponse('[a] [b]').parts, [0, ' ', 1]);
  assert.equal(fullSentence(item.response), 'Yes, I have lived here since May.');
});

test('checkSentence: correct order, wrong order, distractor, accept list', () => {
  assert.deepEqual(checkSentence(item, ['have', 'lived', 'here']), { correct: true, usedDistractor: false });
  assert.deepEqual(checkSentence(item, ['lived', 'have', 'here']), { correct: false, usedDistractor: false });
  assert.deepEqual(checkSentence(item, ['have', 'lived', 'for']), { correct: false, usedDistractor: true });
  const alt = { ...item, accept: [['have', 'here', 'lived']] };
  assert.equal(checkSentence(alt, ['have', 'here', 'lived']).correct, true);
  assert.equal(checkSentence(item, [' Have ', 'lived', 'here']).correct, true);
});

test('shuffledBank: all tiles plus distractor, stable per seed, never in answer order', () => {
  const a = shuffledBank(item, '2027-01-10');
  assert.deepEqual(a.map((t) => t.text).sort(), ['for', 'have', 'here', 'lived']);
  assert.deepEqual(shuffledBank(item, '2027-01-10'), a);
  for (let d = 1; d <= 60; d++) {
    const b = shuffledBank(item, `seed-${d}`).map((t) => t.text);
    assert.notDeepEqual(b.slice(0, 3), ['have', 'lived', 'here']);
  }
});

test('buildSentenceCards introduces patterns round-robin', () => {
  const items = [
    { id: 'a1', pattern: 'a' }, { id: 'a2', pattern: 'a' }, { id: 'a3', pattern: 'a' },
    { id: 'b1', pattern: 'b' },
  ];
  const cards = buildSentenceCards({ set: 's', items });
  assert.deepEqual(cards.map((c) => c.item.id), ['a1', 'b1', 'a2', 'a3']);
  assert.equal(cards[0].id, 's/a1#build');
  assert.equal(cards[0].type, 'build');
});

test('validator catches broken sentence items', () => {
  const errs = validateSentenceSet({
    schema: 1, set: 's',
    items: [
      { id: 'a', pattern: 'nope', context: 'c', response: '[Starts] [with] [tile].', note: 'n' },
      { id: 'a', pattern: 'passive', context: 'c', response: 'Only [two] [tiles].', note: 'n' },
      { id: 'b', pattern: 'passive', context: 'c', response: 'It [was] [built] [in] 1900.', distractor: 'was', note: 'n' },
      { id: 'c', pattern: 'passive', context: 'c', response: 'It [was] [built] [in] 1900.', accept: [['was', 'built', 'on']], note: 'n' },
      { id: 'd', pattern: 'passive', context: 'c', response: 'It [was] [built] in] 1900.', note: '' },
    ],
  });
  for (const re of [/pattern/, /empezar con texto/, /id repetido/, /entre 3 y 8/, /repite una ficha/, /mismas fichas/, /desbalanceados/, /falta "note"/]) {
    assert.ok(errs.some((e) => re.test(e)), `expected an error matching ${re}`);
  }
});

test('real Build a Sentence content: every item parses and its own answer is correct', () => {
  const set = JSON.parse(readFileSync(`${ROOT}exams/toefl-ibt-2026/writing/build-sentence.json`, 'utf8'));
  assert.ok(set.items.length >= 60);
  for (const it of set.items) {
    const { tiles } = parseResponse(it.response);
    assert.equal(checkSentence(it, tiles).correct, true, it.id);
    if (it.distractor) assert.equal(checkSentence(it, [...tiles.slice(0, -1), it.distractor]).correct, false, it.id);
  }
});

// --- planner: vocabulary and sentences share a session

const vocab = buildCards([{ deck: 'd', entries: Array.from({ length: 30 }, (_, i) => ({ id: `w${i}`, word: `word${i}`, family: [] })) }]);
const sentences = buildSentenceCards({ set: 's', items: Array.from({ length: 20 }, (_, i) => ({ ...item, id: `x${i}` })) });
const content = { vocab, sentences };
const T = '2027-01-10';

test('planSession: sentences come after vocabulary and stay within their share', () => {
  const settings = { ...DEFAULT_SETTINGS, sessionMinutes: 10, sentencesPerDay: 6 };
  const plan = planSession(content, new Map(), T, settings);
  assert.ok(plan.sentences.queue.length > 0);
  assert.ok(plan.vocab.queue.length > 0);
  assert.deepEqual(plan.queue, [...plan.vocab.queue, ...plan.sentences.queue]);
  assert.ok(plan.sentences.seconds <= 10 * 60 * 0.4);
  assert.ok(plan.sentences.fresh <= 6);
});

test('planSession: sentence intros do not use up the vocabulary new-card limit', () => {
  const settings = { ...DEFAULT_SETTINGS, sessionMinutes: 15, newPerDay: 5, sentencesPerDay: 6 };
  const states = new Map();
  for (const c of sentences.slice(0, 6)) states.set(c.id, grade(newState(c.id), 'good', T));
  const plan = planSession(content, states, T, settings);
  assert.equal(plan.vocab.fresh, 5);
  assert.equal(plan.sentences.fresh, 0); // today's 6 sentences already introduced
});

test('planSession: with no vocabulary work, sentences may fill the session', () => {
  const settings = { ...DEFAULT_SETTINGS, sessionMinutes: 5, newPerDay: 0, sentencesPerDay: 20 };
  const plan = planSession(content, new Map(), T, settings);
  assert.equal(plan.vocab.queue.length, 0);
  assert.equal(plan.sentences.fresh, Math.floor(300 / SECONDS_PER_SENTENCE.fresh));
});

test('planSession: Keep going adds half a block of sentences', () => {
  const settings = { ...DEFAULT_SETTINGS, sessionMinutes: 15, sentencesPerDay: 0 };
  assert.equal(planSession(content, new Map(), T, settings).sentences.fresh, 0);
  assert.equal(planSession(content, new Map(), T, settings, 10).sentences.fresh, 5);
});
