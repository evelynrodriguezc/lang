// Validates every exam module under exams/. Run: node tools/validate-content.mjs
// Exits with code 1 and a list of problems if anything is wrong.

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PATTERNS, parseResponse } from '../src/core/sentences.js';
import { FRAMES } from '../src/core/interview.js';
import { parseSentence, audioJobs } from '../src/core/repeat.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const POS = new Set(['n.', 'v.', 'adj.', 'adv.']);

export function validateDeck(deck, file = 'deck') {
  const errors = [];
  const err = (m) => errors.push(`${file}: ${m}`);
  if (deck.schema !== 1) err('schema debe ser 1');
  if (!/^[a-z0-9-]+$/.test(deck.deck || '')) err('"deck" debe ser un id en minúsculas');
  if (!Array.isArray(deck.entries) || deck.entries.length === 0) { err('sin entradas'); return errors; }
  const ids = new Set();
  deck.entries.forEach((e, i) => {
    const at = `entrada ${i} (${e?.id ?? '?'})`;
    if (!e || typeof e !== 'object') return err(`${at}: no es un objeto`);
    if (!/^[a-z][a-z-]*$/.test(e.id || '')) err(`${at}: id inválido`);
    if (ids.has(e.id)) err(`${at}: id repetido`);
    ids.add(e.id);
    if (!/^[a-z]{2,20}$/.test(e.word || '')) err(`${at}: "word" debe ser una sola palabra en minúsculas`);
    if (!POS.has(e.pos)) err(`${at}: "pos" debe ser uno de ${[...POS].join(' ')}`);
    for (const k of ['es', 'def', 'example']) if (typeof e[k] !== 'string' || !e[k].trim()) err(`${at}: falta "${k}"`);
    if (typeof e.example === 'string' && e.word) {
      const n = (e.example.match(new RegExp(`\\b${e.word}\\b`, 'gi')) || []).length;
      if (n !== 1) err(`${at}: la palabra debe aparecer exactamente una vez en el ejemplo (aparece ${n})`);
    }
    if (typeof e.def === 'string' && e.word && new RegExp(`\\b${e.word}\\b`, 'i').test(e.def)) err(`${at}: la definición contiene la palabra`);
    if (e.family !== undefined) {
      if (!Array.isArray(e.family)) err(`${at}: "family" debe ser una lista`);
      else e.family.forEach((f, j) => {
        if (!f || typeof f.word !== 'string' || !POS.has(f.pos)) err(`${at}: family[${j}] necesita word y pos`);
        if (f?.word === e.word) err(`${at}: family[${j}] repite la palabra`);
      });
    }
    if (e.note !== undefined && typeof e.note !== 'string') err(`${at}: "note" debe ser texto`);
    if (e.tags !== undefined && !Array.isArray(e.tags)) err(`${at}: "tags" debe ser una lista`);
  });
  return errors;
}

export function validateSentenceSet(set, file = 'set') {
  const errors = [];
  const err = (m) => errors.push(`${file}: ${m}`);
  if (set.schema !== 1) err('schema debe ser 1');
  if (!/^[a-z0-9-]+$/.test(set.set || '')) err('"set" debe ser un id en minúsculas');
  if (!Array.isArray(set.items) || set.items.length === 0) { err('sin ítems'); return errors; }
  const ids = new Set();
  const norm = (t) => String(t).trim().toLowerCase();
  set.items.forEach((it, i) => {
    const at = `ítem ${i} (${it?.id ?? '?'})`;
    if (!it || typeof it !== 'object') return err(`${at}: no es un objeto`);
    if (!/^[a-z0-9-]+$/.test(it.id || '')) err(`${at}: id inválido`);
    if (ids.has(it.id)) err(`${at}: id repetido`);
    ids.add(it.id);
    if (!Object.hasOwn(PATTERNS, it.pattern)) err(`${at}: "pattern" desconocido (${it.pattern}); usa uno de ${Object.keys(PATTERNS).join(', ')}`);
    for (const k of ['context', 'response', 'note']) if (typeof it[k] !== 'string' || !it[k].trim()) err(`${at}: falta "${k}"`);
    if (typeof it.response !== 'string') return;
    const stripped = it.response.replace(/\[[^\[\]]+\]/g, '');
    if (/[\[\]]/.test(stripped)) err(`${at}: corchetes desbalanceados en "response"`);
    if (it.response.trimStart().startsWith('[')) err(`${at}: "response" debe empezar con texto dado, no con una ficha (la mayúscula delataría la respuesta)`);
    const { tiles } = parseResponse(it.response);
    if (tiles.length < 3 || tiles.length > 8) err(`${at}: debe tener entre 3 y 8 fichas (tiene ${tiles.length})`);
    if (it.distractor !== undefined) {
      if (typeof it.distractor !== 'string' || !it.distractor.trim()) err(`${at}: "distractor" vacío`);
      else if (tiles.some((t) => norm(t) === norm(it.distractor))) err(`${at}: "distractor" repite una ficha de la respuesta`);
    }
    if (it.accept !== undefined) {
      if (!Array.isArray(it.accept)) err(`${at}: "accept" debe ser una lista de órdenes`);
      else it.accept.forEach((order, j) => {
        const sorted = (a) => a.map(norm).sort().join('|');
        if (!Array.isArray(order) || sorted(order) !== sorted(tiles)) err(`${at}: accept[${j}] debe usar exactamente las mismas fichas`);
        else if (order.map(norm).join('|') === tiles.map(norm).join('|')) err(`${at}: accept[${j}] repite el orden principal`);
      });
    }
  });
  return errors;
}

export function validateInterviewSet(set, file = 'set') {
  const errors = [];
  const err = (m) => errors.push(`${file}: ${m}`);
  if (set.schema !== 1) err('schema debe ser 1');
  if (!Array.isArray(set.interviews) || set.interviews.length === 0) { err('sin entrevistas'); return errors; }
  const ids = new Set();
  set.interviews.forEach((iv, i) => {
    const at = `entrevista ${i} (${iv?.id ?? '?'})`;
    if (!/^[a-z0-9-]+$/.test(iv?.id || '')) err(`${at}: id inválido`);
    if (ids.has(iv?.id)) err(`${at}: id repetido`);
    ids.add(iv?.id);
    for (const k of ['topic', 'intro']) if (typeof iv?.[k] !== 'string' || !iv[k].trim()) err(`${at}: falta "${k}"`);
    if (!Array.isArray(iv?.questions) || iv.questions.length !== 4) { err(`${at}: debe tener exactamente 4 preguntas`); return; }
    iv.questions.forEach((q, j) => {
      if (!Object.hasOwn(FRAMES, q?.kind)) err(`${at}, pregunta ${j + 1}: "kind" debe ser uno de ${Object.keys(FRAMES).join(', ')}`);
      if (typeof q?.text !== 'string' || !/[?.]$/.test(q.text.trim())) err(`${at}, pregunta ${j + 1}: "text" debe terminar en ? o .`);
      if (!Array.isArray(q?.ideas) || q.ideas.length < 1 || q.ideas.some((x) => typeof x !== 'string' || !x.trim())) err(`${at}, pregunta ${j + 1}: "ideas" debe ser una lista de textos`);
    });
  });
  return errors;
}

/** `examDir` given → also checks that every audio file exists and matches its text. */
export function validateRepeatSet(set, file = 'set', examDir = null) {
  const errors = [];
  const err = (m) => errors.push(`${file}: ${m}`);
  if (set.schema !== 1) err('schema debe ser 1');
  if (!Array.isArray(set.scenarios) || set.scenarios.length === 0) { err('sin escenarios'); return errors; }
  const ids = new Set();
  set.scenarios.forEach((sc, i) => {
    const at = `escenario ${i} (${sc?.id ?? '?'})`;
    if (!/^[a-z0-9-]+$/.test(sc?.id || '')) err(`${at}: id inválido`);
    if (ids.has(sc?.id)) err(`${at}: id repetido`);
    ids.add(sc?.id);
    for (const k of ['topic', 'intro', 'voice']) if (typeof sc?.[k] !== 'string' || !sc[k].trim()) err(`${at}: falta "${k}"`);
    if (!Array.isArray(sc?.sentences) || sc.sentences.length !== 7) { err(`${at}: debe tener exactamente 7 frases`); return; }
    const lengths = sc.sentences.map((s) => parseSentence(s).text.split(/\s+/).length);
    if (lengths[0] > lengths[6]) err(`${at}: la última frase debe ser más larga que la primera`);
    sc.sentences.forEach((s, j) => {
      if (/\d/.test(s)) err(`${at}, frase ${j + 1}: escribe los números con letras (el reconocimiento de voz los compara mejor)`);
      if (/\|\s*\|/.test(s) || /^\s*\||\|\s*$/.test(s)) err(`${at}, frase ${j + 1}: bloque vacío entre |`);
    });
  });
  if (examDir && !errors.length) {
    const indexPath = join(examDir, 'speaking/audio/index.json');
    const index = existsSync(indexPath) ? JSON.parse(readFileSync(indexPath, 'utf8')) : { files: [] };
    const have = new Map(index.files.map((f) => [f.file, f]));
    const stale = set.scenarios.flatMap(audioJobs).filter((j) => {
      const f = have.get(j.file);
      return !f || f.text !== j.text || f.voice !== j.voice || !existsSync(join(examDir, j.file));
    });
    if (stale.length) err(`${stale.length} audio(s) faltan o no coinciden con el texto (p. ej. ${stale[0].file}). Ejecuta: npm run audio`);
  }
  return errors;
}

export function validateExam(examDir) {
  const errors = [];
  const examPath = join(examDir, 'exam.json');
  let exam;
  try { exam = JSON.parse(readFileSync(examPath, 'utf8')); } catch (e) { return [`${examPath}: ${e.message}`]; }
  if (!exam.id || !Array.isArray(exam.sections)) errors.push(`${examPath}: falta id o sections`);
  for (const s of exam.sections || []) {
    if (!s.id || !s.name || !/^[A-Z]$/.test(s.short || '')) errors.push(`${examPath}: sección incompleta (${s.id})`);
  }
  for (const rel of exam.vocabDecks || []) {
    const p = join(examDir, rel);
    if (!existsSync(p)) { errors.push(`${p}: no existe`); continue; }
    try {
      errors.push(...validateDeck(JSON.parse(readFileSync(p, 'utf8')), p.replace(ROOT + '/', '')));
    } catch (e) {
      errors.push(`${p}: JSON inválido (${e.message})`);
    }
  }
  for (const rel of exam.buildSentenceSets || []) {
    const p = join(examDir, rel);
    if (!existsSync(p)) { errors.push(`${p}: no existe`); continue; }
    try {
      errors.push(...validateSentenceSet(JSON.parse(readFileSync(p, 'utf8')), p.replace(ROOT + '/', '')));
    } catch (e) {
      errors.push(`${p}: JSON inválido (${e.message})`);
    }
  }
  for (const rel of exam.interviewSets || []) {
    const p = join(examDir, rel);
    if (!existsSync(p)) { errors.push(`${p}: no existe`); continue; }
    try {
      errors.push(...validateInterviewSet(JSON.parse(readFileSync(p, 'utf8')), p.replace(ROOT + '/', '')));
    } catch (e) {
      errors.push(`${p}: JSON inválido (${e.message})`);
    }
  }
  for (const rel of exam.repeatSets || []) {
    const p = join(examDir, rel);
    if (!existsSync(p)) { errors.push(`${p}: no existe`); continue; }
    try {
      errors.push(...validateRepeatSet(JSON.parse(readFileSync(p, 'utf8')), p.replace(ROOT + '/', ''), examDir));
    } catch (e) {
      errors.push(`${p}: JSON inválido (${e.message})`);
    }
  }
  return errors;
}

export function validateAll() {
  const examsDir = join(ROOT, 'exams');
  return readdirSync(examsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .flatMap((d) => validateExam(join(examsDir, d.name)));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const errors = validateAll();
  if (errors.length) {
    console.error(errors.join('\n'));
    console.error(`\n${errors.length} problema(s).`);
    process.exit(1);
  }
  console.log('Contenido válido.');
}
