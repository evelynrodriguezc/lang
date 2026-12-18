import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryStore } from '../src/core/storage.js';
import { exportBackup, importBackup, parseBackup, BackupError, BACKUP_SCHEMA, backupFilename } from '../src/core/backup.js';
import { loadSettings, saveSettings } from '../src/core/settings.js';
import { grade, newState } from '../src/core/srs.js';

async function seeded() {
  const store = createMemoryStore();
  await saveSettings(store, { examDay: '2027-02-12', newPerDay: 10 });
  await store.put('kv', { key: 'session', value: { queue: ['x'] } });
  await store.put('cards', grade(newState('d/a#meaning'), 'good', '2027-01-10'));
  await store.put('cards', grade(newState('d/b#ctest'), 'again', '2027-01-10'));
  await store.put('log', { t: 1, card: 'd/a#meaning', g: 'good' });
  await store.put('log', { t: 2, card: 'd/b#ctest', g: 'again' });
  return store;
}

test('export → import round trip restores progress', async () => {
  const src = await seeded();
  const backup = await exportBackup(src, new Date('2027-01-10T12:00:00Z'));
  assert.equal(backup.schema, BACKUP_SCHEMA);
  assert.ok(!backup.kv.some((r) => r.key === 'session'), 'session is not exported');

  const dst = createMemoryStore();
  await dst.put('cards', { id: 'stale', box: 3 });
  const res = await importBackup(dst, JSON.stringify(backup));
  assert.deepEqual(res, { cards: 2, answers: 2, exportedAt: '2027-01-10T12:00:00.000Z' });

  assert.deepEqual(
    (await dst.getAll('cards')).sort((a, b) => a.id.localeCompare(b.id)),
    (await src.getAll('cards')).sort((a, b) => a.id.localeCompare(b.id)),
  );
  assert.equal(await dst.get('cards', 'stale'), undefined, 'import replaces, not merges');
  assert.equal((await loadSettings(dst)).examDay, '2027-02-12');
  assert.equal((await dst.getAll('log')).length, 2);
});

test('log keeps auto-increment after import', async () => {
  const dst = createMemoryStore();
  await importBackup(dst, JSON.stringify(await exportBackup(await seeded())));
  const n = await dst.put('log', { t: 3 });
  assert.equal(n, 3);
});

test('parseBackup rejects files that are not Lang backups', () => {
  assert.throws(() => parseBackup('{nope'), BackupError);
  assert.throws(() => parseBackup('{"app":"other","schema":1}'), /not a Lang backup/);
  assert.throws(() => parseBackup({ app: 'lang' }), /version/);
  assert.throws(() => parseBackup({ app: 'lang', schema: 99, kv: [], cards: [], log: [] }), /newer version/);
  assert.throws(() => parseBackup({ app: 'lang', schema: 1, kv: [], cards: [{ box: 1 }], log: [] }), /no id/);
});

test('parseBackup sanitizes card fields', () => {
  const b = parseBackup({
    app: 'lang', schema: 1, kv: [], log: [],
    cards: [{ id: 'a', box: 9, due: 'tomorrow' }, { id: 'b', box: 2, due: '2027-01-12', reps: 3 }],
  });
  assert.deepEqual(b.cards[0], { id: 'a', box: 0, due: null, reps: 0, lapses: 0, introduced: null, last: null });
  assert.equal(b.cards[1].due, '2027-01-12');
  assert.equal(b.cards[1].reps, 3);
});

test('schema 0 backups are migrated (level → box, missing log)', () => {
  const b = parseBackup({ app: 'lang', schema: 0, kv: [], cards: [{ id: 'a', level: 3, due: '2027-01-12' }] });
  assert.equal(b.cards[0].box, 3);
  assert.deepEqual(b.log, []);
});

test('backupFilename uses local date', () => {
  assert.equal(backupFilename(new Date(2027, 0, 5, 9)), 'lang-backup-2027-01-05.json');
});
