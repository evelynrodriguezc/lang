// Export / import of all progress as one JSON file.

import { isDay } from './dates.js';

export const APP_ID = 'lang';
export const BACKUP_SCHEMA = 1;

export async function exportBackup(store, now = new Date()) {
  const [kv, cards, log] = await Promise.all([store.getAll('kv'), store.getAll('cards'), store.getAll('log')]);
  return {
    app: APP_ID,
    schema: BACKUP_SCHEMA,
    exportedAt: now.toISOString(),
    kv: kv.filter((r) => r.key !== 'session'), // an in-progress session is not worth restoring
    cards,
    log,
  };
}

export function backupFilename(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `lang-backup-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}.json`;
}

export class BackupError extends Error {}

/** Upgrade older backup shapes to the current schema. Add steps here. */
const MIGRATIONS = {
  // 0 → 1: early drafts stored SRS level as `level` and had no log.
  0: (b) => ({
    ...b,
    schema: 1,
    cards: (b.cards || []).map(({ level, ...c }) => ({ box: level ?? 0, ...c })),
    log: b.log || [],
  }),
};

export function migrate(raw) {
  let b = raw;
  while (b.schema < BACKUP_SCHEMA) {
    const step = MIGRATIONS[b.schema];
    if (!step) throw new BackupError(`Backups from version ${b.schema} can't be converted.`);
    b = step(b);
  }
  return b;
}

/** Parse + validate + migrate. Throws BackupError with a message for the user. */
export function parseBackup(text) {
  let raw;
  try {
    raw = typeof text === 'string' ? JSON.parse(text) : text;
  } catch {
    throw new BackupError('This file is not valid JSON.');
  }
  if (!raw || raw.app !== APP_ID) throw new BackupError('This file is not a Lang backup.');
  if (!Number.isInteger(raw.schema) || raw.schema < 0) throw new BackupError('This backup has no version number.');
  if (raw.schema > BACKUP_SCHEMA) {
    throw new BackupError('This backup comes from a newer version of Lang. Update the app and try again.');
  }
  const b = migrate(raw);
  if (!Array.isArray(b.kv) || !Array.isArray(b.cards) || !Array.isArray(b.log)) {
    throw new BackupError('This backup is missing data.');
  }
  const cards = [];
  for (const c of b.cards) {
    if (!c || typeof c.id !== 'string') throw new BackupError('A card in this backup has no id.');
    const box = Number.isInteger(c.box) && c.box >= 0 && c.box <= 5 ? c.box : 0;
    cards.push({
      id: c.id,
      box,
      due: box > 0 && isDay(c.due) ? c.due : null,
      reps: Number.isInteger(c.reps) ? c.reps : 0,
      lapses: Number.isInteger(c.lapses) ? c.lapses : 0,
      introduced: isDay(c.introduced) ? c.introduced : null,
      last: isDay(c.last) ? c.last : null,
    });
  }
  const kv = b.kv.filter((r) => r && typeof r.key === 'string');
  const log = b.log.filter((r) => r && typeof r === 'object');
  return { kv, cards, log, exportedAt: b.exportedAt ?? null };
}

export async function importBackup(store, text) {
  const data = parseBackup(text);
  await store.replaceAll({ kv: data.kv, cards: data.cards, log: data.log });
  return { cards: data.cards.length, answers: data.log.length, exportedAt: data.exportedAt };
}
