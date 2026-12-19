// Generates the Listen and Repeat audio with macOS voices (say + afconvert).
// Run on a Mac: npm run audio
// Only files whose text or voice changed are regenerated. Writes
// speaking/audio/index.json, which the service worker uses to precache them.

import { readFileSync, writeFileSync, existsSync, mkdirSync, unlinkSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { audioJobs } from '../src/core/repeat.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const EXAM = join(ROOT, 'exams/toefl-ibt-2026');
const AUDIO = join(EXAM, 'speaking/audio');
const RATE = 165; // words per minute: clear but natural
const BITRATE = 32000;

const set = JSON.parse(readFileSync(join(EXAM, 'speaking/listen-repeat.json'), 'utf8'));
const indexPath = join(AUDIO, 'index.json');
const old = existsSync(indexPath) ? JSON.parse(readFileSync(indexPath, 'utf8')) : { files: [] };
const previous = new Map(old.files.map((f) => [f.file, f]));
mkdirSync(AUDIO, { recursive: true });

const jobs = set.scenarios.flatMap(audioJobs);
let made = 0;
for (const job of jobs) {
  const out = join(EXAM, job.file);
  const prev = previous.get(job.file);
  if (prev && prev.text === job.text && prev.voice === job.voice && existsSync(out)) continue;
  const aiff = join(tmpdir(), `lang-${process.pid}.aiff`);
  execFileSync('say', ['-v', job.voice, '-r', String(RATE), '-o', aiff, job.text]);
  execFileSync('afconvert', ['-f', 'm4af', '-d', 'aac', '-c', '1', '-b', String(BITRATE), aiff, out]);
  unlinkSync(aiff);
  made++;
}

// Remove audio that no sentence uses any more.
const wanted = new Set(jobs.map((j) => j.file.split('/').pop()));
let removed = 0;
for (const f of readdirSync(AUDIO)) {
  if (f.endsWith('.m4a') && !wanted.has(f)) { unlinkSync(join(AUDIO, f)); removed++; }
}

const index = {
  note: 'Generado por tools/gen-audio.mjs. No editar a mano.',
  base: 'exams/toefl-ibt-2026/',
  files: jobs.map(({ file, text, voice }) => ({ file, text, voice })),
};
writeFileSync(indexPath, JSON.stringify(index, null, 1) + '\n');
console.log(`${jobs.length} archivos de audio (${made} nuevos, ${removed} borrados).`);
