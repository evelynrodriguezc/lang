// Loads an exam module (exams/<id>/exam.json + its data files).

import { buildCards } from './cards.js';
import { buildSentenceCards } from './sentences.js';

export async function loadExam(examId, fetchJson = defaultFetch) {
  const base = `exams/${examId}/`;
  const exam = await fetchJson(`${base}exam.json`);
  const [decks, sets] = await Promise.all([
    Promise.all((exam.vocabDecks || []).map((p) => fetchJson(base + p))),
    Promise.all((exam.buildSentenceSets || []).map((p) => fetchJson(base + p))),
  ]);
  const vocab = buildCards(decks.map((d) => ({ deck: d.deck, entries: d.entries })));
  const sentences = sets.flatMap((s) => buildSentenceCards(s));
  const cards = [...vocab, ...sentences];
  const byId = new Map(cards.map((c) => [c.id, c]));
  return { exam, decks, sets, cards, vocab, sentences, byId };
}

async function defaultFetch(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load ${url} (${res.status})`);
  return res.json();
}
