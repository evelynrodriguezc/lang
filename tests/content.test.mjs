import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { validateAll, validateDeck } from '../tools/validate-content.mjs';
import { buildCards, ctestParts } from '../src/core/cards.js';

const ROOT = new URL('..', import.meta.url).pathname;

test('all exam content is valid', () => {
  assert.deepEqual(validateAll(), []);
});

test('validator catches common mistakes', () => {
  const errs = validateDeck({
    schema: 1, deck: 'x',
    entries: [
      { id: 'a', word: 'alpha', pos: 'n.', es: 'a', def: 'the alpha thing', example: 'No word here.' },
      { id: 'a', word: 'Beta', pos: 'noun', es: '', def: 'd', example: 'Beta beta.' },
    ],
  });
  assert.ok(errs.some((e) => /aparecer exactamente una vez/.test(e)));
  assert.ok(errs.some((e) => /definición contiene/.test(e)));
  assert.ok(errs.some((e) => /id repetido/.test(e)));
  assert.ok(errs.some((e) => /"pos"/.test(e)));
  assert.ok(errs.some((e) => /falta "es"/.test(e)));
});

test('every vocabulary entry renders as a C-test card', () => {
  const deck = JSON.parse(readFileSync(join(ROOT, 'exams/toefl-ibt-2026/vocab/academic-core.json'), 'utf8'));
  const cards = buildCards([{ deck: deck.deck, entries: deck.entries }]);
  for (const c of cards.filter((c) => c.type === 'ctest')) {
    const p = ctestParts(c.entry.example, c.entry.word);
    assert.equal((p.shown + p.hidden).toLowerCase(), c.entry.word);
  }
  assert.ok(cards.length >= 300);
});

function walk(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

test('service worker precaches every app file', () => {
  const sw = readFileSync(join(ROOT, 'sw.js'), 'utf8');
  const list = JSON.parse(sw.match(/const PRECACHE = (\[[\s\S]*?\]);/)[1].replace(/'/g, '"').replace(/,\s*\]/, ']'));
  const needed = ['index.html', 'manifest.webmanifest',
    ...['src', 'exams', 'icons'].flatMap((d) => walk(join(ROOT, d)).map((p) => relative(ROOT, p)))]
    .filter((p) => !p.endsWith('.DS_Store'));
  // Audio listed in a generated index (AUDIO_INDEXES in sw.js) is precached through it.
  const indexes = JSON.parse(sw.match(/const AUDIO_INDEXES = (\[[^\]]*\]);/)[1].replace(/'/g, '"'));
  for (const idx of indexes) {
    const { base, files } = JSON.parse(readFileSync(join(ROOT, idx), 'utf8'));
    list.push(idx, ...files.map((f) => base + f.file));
  }
  const missing = needed.filter((p) => !list.includes(p));
  assert.deepEqual(missing, [], 'Agrega estos archivos a PRECACHE en sw.js');
  const extra = list.filter((p) => p !== './' && !needed.includes(p));
  assert.deepEqual(extra, [], 'PRECACHE lista archivos que no existen');
});

test('app and service worker versions match', () => {
  const sw = readFileSync(join(ROOT, 'sw.js'), 'utf8').match(/const VERSION = '([^']+)'/)[1];
  const app = readFileSync(join(ROOT, 'src/app.js'), 'utf8').match(/APP_VERSION = '([^']+)'/)[1];
  assert.equal(sw, app);
});
