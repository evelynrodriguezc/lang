// Loads an exam module (exams/<id>/exam.json + its data files).

import { buildCards } from './cards.js';

export async function loadExam(examId, fetchJson = defaultFetch) {
  const base = `exams/${examId}/`;
  const exam = await fetchJson(`${base}exam.json`);
  const decks = await Promise.all((exam.vocabDecks || []).map((p) => fetchJson(base + p)));
  const cards = buildCards(decks.map((d) => ({ deck: d.deck, entries: d.entries })));
  const byId = new Map(cards.map((c) => [c.id, c]));
  return { exam, decks, cards, byId };
}

async function defaultFetch(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load ${url} (${res.status})`);
  return res.json();
}
