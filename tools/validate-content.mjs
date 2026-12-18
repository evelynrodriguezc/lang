// Validates every exam module under exams/. Run: node tools/validate-content.mjs
// Exits with code 1 and a list of problems if anything is wrong.

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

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
