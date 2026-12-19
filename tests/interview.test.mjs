import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  scaffoldLevel, completedCount, nextInterview, doneToday, analyzeTranscript, voiceStats, tips,
} from '../src/core/interview.js';
import { validateInterviewSet } from '../tools/validate-content.mjs';
import { secondsByDay } from '../src/core/progress.js';

const ROOT = new URL('..', import.meta.url).pathname;
const row = (set, day, q, t, run) => ({ type: 'interview', set, day, q, t, run: run ?? `${set}|${day}` });

test('scaffoldLevel: full help, then outline, then none', () => {
  assert.deepEqual([0, 2, 3, 6, 7, 20].map(scaffoldLevel), [0, 0, 1, 1, 2, 2]);
});

test('completedCount counts runs with all four answers', () => {
  const log = [
    ...[0, 1, 2, 3].map((q) => row('a', '2027-01-10', q, q)),
    ...[0, 1].map((q) => row('b', '2027-01-11', q, 10 + q)),
    { type: 'build', day: '2027-01-11', t: 99 },
  ];
  assert.equal(completedCount(log), 1);
});

test('nextInterview: unseen first in content order, then least recent', () => {
  const ivs = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.equal(nextInterview(ivs, []).id, 'a');
  assert.equal(nextInterview(ivs, [row('a', 'd', 0, 5)]).id, 'b');
  const all = [row('a', 'd', 0, 30), row('b', 'd', 0, 10), row('c', 'd', 0, 20)];
  assert.equal(nextInterview(ivs, all).id, 'b');
});

test('doneToday', () => {
  assert.equal(doneToday([row('a', '2027-01-10', 0, 1)], '2027-01-10'), true);
  assert.equal(doneToday([row('a', '2027-01-09', 0, 1)], '2027-01-10'), false);
});

test('analyzeTranscript: words, speed, fillers', () => {
  const r = analyzeTranscript('Um I think like libraries are, you know, still useful', 30);
  assert.equal(r.words, 10);
  assert.equal(r.wpm, 20);
  assert.equal(r.fillers, 3);
  assert.deepEqual(r.fillerWords.sort(), ['like', 'um', 'you know']);
  assert.deepEqual(analyzeTranscript('', 30), { words: 0, wpm: 0, fillers: 0, fillerWords: [] });
});

test('voiceStats: latency, longest pause and speaking time from volume samples', () => {
  const quiet = 0.005, loud = 0.2;
  // 2.5 s silence, 3 s speech, 0.2 s gap (ignored), 1 s speech, 4 s pause, 1 s speech, trailing silence
  const s = [
    ...Array(25).fill(quiet), ...Array(30).fill(loud), ...Array(2).fill(quiet), ...Array(10).fill(loud),
    ...Array(40).fill(quiet), ...Array(10).fill(loud), ...Array(30).fill(quiet),
  ];
  const v = voiceStats(s, 100);
  assert.equal(v.latency, 2.5);
  assert.equal(v.longestPause, 4);
  assert.equal(v.voiced, 5.2); // the 0.2 s gap between words counts as speaking
  assert.equal(v.span, 9.2);
  assert.equal(voiceStats(Array(50).fill(quiet)).latency, null);
  assert.equal(voiceStats([]).latency, null);
});

test('tips: concrete advice, at most three', () => {
  const t = tips({ latency: 4.2, longestPause: 5, voiced: 12, wpm: 70, fillers: 6, words: 20 }, 45);
  assert.equal(t.length, 3);
  assert.match(t[0], /4\.2 s/);
  assert.deepEqual(tips({ latency: 0.8, longestPause: 1, voiced: 38, wpm: 130, fillers: 1, words: 80 }, 45), []);
  assert.match(tips({ latency: null })[0], /No speech/);
});

test('interview rows count toward study time like other answers', () => {
  const t0 = Date.parse('2027-01-10T10:00:00Z');
  const log = [0, 1, 2, 3].map((q) => ({ ...row('a', '2027-01-10', q, t0 + q * 55000) }));
  assert.equal(secondsByDay(log).get('2027-01-10'), 10 + 55 * 3);
});

test('validator catches broken interviews', () => {
  const errs = validateInterviewSet({
    schema: 1,
    interviews: [
      { id: 'a', topic: 't', intro: 'i', questions: [{ kind: 'x', text: 'no mark', ideas: [] }] },
      { id: 'a', topic: '', intro: 'i', questions: [] },
    ],
  });
  for (const re of [/exactamente 4/, /id repetido/, /falta "topic"/]) assert.ok(errs.some((e) => re.test(e)), String(re));
});

test('real interview content: 4 questions each, all kinds used', () => {
  const set = JSON.parse(readFileSync(`${ROOT}exams/toefl-ibt-2026/speaking/interview.json`, 'utf8'));
  assert.ok(set.interviews.length >= 10);
  const kinds = new Set(set.interviews.flatMap((iv) => iv.questions.map((q) => q.kind)));
  assert.deepEqual([...kinds].sort(), ['choice', 'hypothetical', 'opinion', 'personal']);
});
