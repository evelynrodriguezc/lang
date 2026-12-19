import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  parseSentence, prefixes, audioFile, audioJobs, responseSeconds, words, numberToWords, compareWords,
  nextScenario, repeatDoneToday,
} from '../src/core/repeat.js';
import { validateRepeatSet } from '../tools/validate-content.mjs';

const ROOT = new URL('..', import.meta.url).pathname;

test('parseSentence and prefixes', () => {
  const p = parseSentence('Please wear | your badge | at all times.');
  assert.equal(p.text, 'Please wear your badge at all times.');
  assert.deepEqual(p.chunks, ['Please wear', 'your badge', 'at all times.']);
  assert.deepEqual(prefixes(p.chunks), ['Please wear', 'Please wear your badge']);
  assert.deepEqual(prefixes(['One chunk.']), []);
});

test('audio file names and jobs', () => {
  assert.equal(audioFile('zoo', 0), 'speaking/audio/zoo-1.m4a');
  assert.equal(audioFile('zoo', 2, 1), 'speaking/audio/zoo-3-p1.m4a');
  const jobs = audioJobs({ id: 'zoo', voice: 'Samantha', sentences: ['A b | c d.', 'E f.'] });
  assert.deepEqual(jobs.map((j) => j.file), ['speaking/audio/zoo-1.m4a', 'speaking/audio/zoo-1-p1.m4a', 'speaking/audio/zoo-2.m4a']);
  assert.equal(jobs[1].text, 'A b');
});

test('responseSeconds grows with length', () => {
  assert.equal(responseSeconds('Welcome to your first day.'), 8);
  assert.equal(responseSeconds('The giraffes are fed twice a day in the morning and at noon.'), 10);
  assert.equal(responseSeconds('At the end of your shift please return your radio to the volunteer office and sign out.'), 12);
});

test('words: punctuation, case, hyphens, apostrophes and digits', () => {
  assert.deepEqual(words("Check-in starts at 3. Today's special!"), ['check', 'in', 'starts', 'at', 'three', 'todays', 'special']);
  assert.deepEqual(words('10,000 years'), ['ten', 'thousand', 'years']);
  assert.equal(numberToWords(42), 'forty two');
  assert.equal(numberToWords(115), 'one hundred fifteen');
});

test('compareWords marks missed words and ignores extra ones', () => {
  const r = compareWords('Please wear your badge at all times.', 'please wear the badge at all times');
  assert.deepEqual(r.marks.filter((m) => !m.ok).map((m) => m.word), ['your']);
  assert.equal(r.extra, 1);
  assert.equal(r.accuracy, 6 / 7);
  assert.equal(compareWords('The bus leaves at seven.', 'the bus leaves at 7').accuracy, 1);
  assert.equal(compareWords('Hello there.', '').accuracy, 0);
});

test('nextScenario and repeatDoneToday', () => {
  const scs = [{ id: 'a' }, { id: 'b' }];
  const row = (set, t, day = '2027-01-10') => ({ type: 'repeat', set, t, day });
  assert.equal(nextScenario(scs, []).id, 'a');
  assert.equal(nextScenario(scs, [row('a', 5)]).id, 'b');
  assert.equal(nextScenario(scs, [row('a', 5), row('b', 9)]).id, 'a');
  assert.equal(repeatDoneToday([row('a', 1)], '2027-01-10'), true);
  assert.equal(repeatDoneToday([row('a', 1)], '2027-01-11'), false);
});

test('validator catches broken scenarios', () => {
  const errs = validateRepeatSet({
    schema: 1,
    scenarios: [
      { id: 'a', topic: 't', intro: 'i', voice: 'v', sentences: ['Only one.'] },
      { id: 'a', topic: 't', intro: 'i', voice: '', sentences: ['A very long first sentence here.', 'b', 'c', 'd', 'e', 'f', 'It has 2 words | |'] },
    ],
  });
  for (const re of [/exactamente 7/, /id repetido/, /falta "voice"/, /más larga/, /números con letras/, /bloque vacío/]) {
    assert.ok(errs.some((e) => re.test(e)), String(re));
  }
});

test('real content: 12 scenarios, sentences get longer, audio generated for every sentence and part', () => {
  const set = JSON.parse(readFileSync(`${ROOT}exams/toefl-ibt-2026/speaking/listen-repeat.json`, 'utf8'));
  const index = JSON.parse(readFileSync(`${ROOT}exams/toefl-ibt-2026/speaking/audio/index.json`, 'utf8'));
  assert.ok(set.scenarios.length >= 12);
  const listed = new Set(index.files.map((f) => f.file));
  for (const sc of set.scenarios) {
    for (const j of audioJobs(sc)) assert.ok(listed.has(j.file), j.file);
    const n = sc.sentences.map((s) => parseSentence(s).text.split(' ').length);
    assert.ok(n[6] >= n[0] * 2, `${sc.id}: the last sentence should be much longer`);
  }
});
