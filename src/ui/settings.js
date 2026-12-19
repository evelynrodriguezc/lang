import { h, setChildren, plural } from './dom.js';
import { exportBackup, importBackup, backupFilename, BackupError } from '../core/backup.js';
import { STORES } from '../core/storage.js';
import { loadSettings } from '../core/settings.js';

const BAND_OPTIONS = [3, 3.5, 4, 4.5, 5, 5.5, 6];

export async function settingsScreen(ctx) {
  const s = structuredClone(ctx.settings);
  const status = h('p', { class: 'status', role: 'status' });
  const say = (text, kind = '') => { status.className = `status ${kind}`; status.textContent = text; };

  const save = async (patch) => {
    Object.assign(s, patch);
    await ctx.saveSettings(s);
    say('Saved.', 'ok');
  };

  // --- exam date
  const examInput = h('input', {
    id: 'exam-day', type: 'date', value: s.examDay || '',
    onchange: (e) => save({ examDay: e.target.value || null }),
  });

  // --- goals
  const goalSelect = (key, label, sec) => cell(label, `goal-${key}`,
    h('span', { class: 'select' },
      h('select', {
        id: `goal-${key}`,
        onchange: (e) => save({ goals: { ...s.goals, [key]: Number(e.target.value) } }),
      }, BAND_OPTIONS.map((b) => h('option', { value: b, selected: s.goals[key] === b }, b.toFixed(1))))),
    sec);

  // --- new cards per day
  const newInput = h('input', {
    id: 'new-per-day', type: 'number', min: 0, max: 50, step: 1, inputmode: 'numeric', value: s.newPerDay,
    onchange: (e) => {
      const n = Math.max(0, Math.min(50, Math.round(Number(e.target.value) || 0)));
      e.target.value = n;
      save({ newPerDay: n });
    },
  });

  // --- new Build a Sentence items per day
  const sentInput = h('input', {
    id: 'sentences-per-day', type: 'number', min: 0, max: 20, step: 1, inputmode: 'numeric', value: s.sentencesPerDay,
    onchange: (e) => {
      const n = Math.max(0, Math.min(20, Math.round(Number(e.target.value) || 0)));
      e.target.value = n;
      save({ sentencesPerDay: n });
    },
  });

  // --- session length
  const lengths = [5, 7, 10, 15];
  const seg = h('div', { class: 'seg', role: 'group', 'aria-labelledby': 'len-label' },
    lengths.map((m) => h('button', {
      type: 'button', 'aria-pressed': String(s.sessionMinutes === m),
      onclick: (e) => {
        seg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', 'false'));
        e.currentTarget.setAttribute('aria-pressed', 'true');
        save({ sessionMinutes: m });
      },
    }, `${m}′`)));

  // --- daily goal
  const goalSeg = h('div', { class: 'seg', role: 'group', 'aria-labelledby': 'goal-label' },
    [15, 30, 45, 60].map((m) => h('button', {
      type: 'button', 'aria-pressed': String(s.dailyGoalMinutes === m),
      onclick: (e) => {
        goalSeg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', 'false'));
        e.currentTarget.setAttribute('aria-pressed', 'true');
        save({ dailyGoalMinutes: m });
      },
    }, `${m} min`)));

  // --- color palette
  const PALETTE_INFO = [
    { id: 'classic', name: 'Classic' },
    { id: 'earth', name: 'Earth' },
    { id: 'neon', name: 'Neon' },
  ];
  const paletteRows = PALETTE_INFO.map((p) => h('button', {
    type: 'button', role: 'radio', class: 'cell palette', 'aria-checked': String(s.palette === p.id),
    onclick: async (e) => {
      paletteRows.forEach((r) => r.setAttribute('aria-checked', 'false'));
      e.currentTarget.setAttribute('aria-checked', 'true');
      await save({ palette: p.id });
      document.querySelectorAll('.palette .swatch').forEach(paintSwatch);
    },
  },
    h('span', { class: 'swatch', dataset: { palette: p.id }, 'aria-hidden': 'true' },
      ['r', 'l', 'w', 's'].map((k) => h('i', { dataset: { k } }))),
    h('span', {}, p.name),
    h('span', { class: 'check', 'aria-hidden': 'true' }, '✓')));
  paletteRows.forEach((r) => paintSwatch(r.querySelector('.swatch')));

  // --- backup
  const lastLine = h('span', {}, lastBackupText(s.lastBackup));
  const exportBtn = h('button', { class: 'cell action', onclick: doExport }, h('span', {}, 'Export backup'), h('span', { class: 'chev', 'aria-hidden': 'true' }, '›'));
  const fileInput = h('input', { type: 'file', id: 'import-file', accept: 'application/json,.json', hidden: true, onchange: onPick });
  const importBtn = h('button', { class: 'cell action', onclick: () => fileInput.click() }, h('span', {}, 'Import backup'), h('span', { class: 'chev', 'aria-hidden': 'true' }, '›'));
  const confirmBox = h('div', { class: 'confirm', hidden: true });

  async function doExport() {
    const now = new Date();
    const data = await exportBackup(ctx.store, now);
    const json = JSON.stringify(data);
    const name = backupFilename(now);
    const file = new File([json], name, { type: 'application/json' });
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Lang backup' });
      } else {
        const url = URL.createObjectURL(file);
        const a = h('a', { href: url, download: name });
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      }
    } catch (e) {
      if (e.name === 'AbortError') { say('Export cancelled.'); return; }
      say(`Export failed: ${e.message}`, 'bad');
      return;
    }
    await save({ lastBackup: now.toISOString() });
    lastLine.textContent = lastBackupText(s.lastBackup);
    say(`Backup ready: ${plural(data.cards.length, 'card', 'cards')}. Save it to Files or iCloud Drive.`, 'ok');
  }

  async function onPick() {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    const text = await file.text();
    confirmBox.hidden = false;
    setChildren(confirmBox, 
      h('p', {}, h('b', {}, 'Importing replaces all your current progress'), ` with “${file.name}”.`),
      h('div', { class: 'row' },
        h('button', {
          class: 'btn danger',
          onclick: async () => {
            try {
              const res = await importBackup(ctx.store, text);
              await ctx.reloadStates();
              ctx.settings = await loadSettings(ctx.store);
              confirmBox.hidden = true;
              say(`Imported ${plural(res.cards, 'card', 'cards')} and ${plural(res.answers, 'answer', 'answers')}.`, 'ok');
              setTimeout(() => { if (location.hash === '#/settings') ctx.go('settings'); }, 800);
            } catch (e) {
              confirmBox.hidden = true;
              say(e instanceof BackupError ? e.message : `Import failed: ${e.message}`, 'bad');
            }
          },
        }, 'Yes, replace'),
        h('button', { class: 'btn', onclick: () => { confirmBox.hidden = true; say('Import cancelled.'); } }, 'Cancel')));
    confirmBox.querySelector('button').focus();
  }

  // --- reset
  const resetBox = h('div', { class: 'confirm', hidden: true },
    h('p', {}, h('b', {}, "This erases all your progress and can't be undone."), ' Export a backup first if you want to keep it.'),
    h('div', { class: 'row' },
      h('button', {
        class: 'btn danger',
        onclick: async () => {
          for (const st of STORES) await ctx.store.clear(st);
          await ctx.reloadStates();
          await ctx.saveSettings({});
          ctx.go('today');
        },
      }, 'Erase everything'),
      h('button', { class: 'btn', onclick: () => { resetBox.hidden = true; } }, 'Cancel')));

  return h('div', { class: 'screen' },
    h('div', { class: 'bar' },
      h('button', { class: 'link', onclick: () => ctx.go('today') }, '‹ Today'),
      h('span')),
    h('h1', { class: 'title', 'data-focus': '' }, 'Settings'),
    status,

    group('Appearance', 'g-look',
      [h('div', { role: 'radiogroup', 'aria-label': 'Color theme', style: 'display:grid' }, paletteRows)],
      'Light or dark follows your iPhone setting.'),

    group('Exam', 'g-exam',
      [cell('Exam date', 'exam-day', examInput)],
      'No new cards in the final week, and no review is scheduled after the exam.'),

    group('Goals · 1–6 scale', 'g-goals',
      [
        goalSelect('overall', 'Overall'),
        goalSelect('reading', 'Reading', 'r'),
        goalSelect('listening', 'Listening', 'l'),
        goalSelect('writing', 'Writing', 'w'),
        goalSelect('speaking', 'Speaking', 's'),
      ],
      'Set a target band for each section.'),

    group('Study', 'g-study',
      [
        cell('New cards per day', 'new-per-day', newInput),
        cell('New sentences per day', 'sentences-per-day', sentInput),
        h('div', { class: 'cell stack' }, h('span', { id: 'len-label' }, 'Session length'), seg),
        h('div', { class: 'cell stack' }, h('span', { id: 'goal-label' }, 'Daily goal'), goalSeg),
      ],
      'Sentences are Build a Sentence items. Each session saves up to 40% of its time for them.'),

    group('Backup', 'g-backup',
      [exportBtn, importBtn, fileInput],
      [lastLine, ' Your progress lives only on this device, so save the file to Files or iCloud Drive.']),
    confirmBox,

    group('Start over', 'g-danger',
      [h('button', { class: 'cell action danger', onclick: () => { resetBox.hidden = false; resetBox.querySelector('button').focus(); } }, 'Erase all progress')]),
    resetBox,

    h('p', { class: 'small muted', style: 'padding-bottom:calc(2rem + env(safe-area-inset-bottom, 0px))' },
      `Lang ${ctx.version} · ${ctx.content.exam.title} (January 2026 format) · ${plural(ctx.content.vocab.length, 'card', 'cards')} · ${plural(ctx.content.sentences.length, 'sentence', 'sentences')}`),
  );
}

/** One settings row: label on the left, control on the right. */
function cell(label, forId, control, sec) {
  return h('div', { class: 'cell', dataset: sec ? { sec } : null },
    h('label', { for: forId, class: sec ? 'dot' : null }, label),
    control);
}

/** A titled list of rows, with an optional footnote. */
function group(title, id, rows, note) {
  return h('section', { class: 'group', 'aria-labelledby': id },
    h('h2', { id, class: 'eyebrow' }, title),
    h('div', { class: 'list' }, rows),
    note && h('p', { class: 'small muted foot' }, note));
}

/** Show each palette's real colors (in the current light/dark mode) on its swatch. */
const SWATCH = {
  classic: { light: ['#0057B8', '#00754E', '#C8102E', '#E5A800'], dark: ['#4D9BFF', '#2FC28A', '#FF5A6E', '#FFC933'] },
  earth: { light: ['#2F5F8A', '#2E7A68', '#B0472F', '#8F6200'], dark: ['#8DB6DE', '#77C7B2', '#F08B70', '#E7B656'] },
  neon: { light: ['#5B4BDB', '#00838A', '#C2185B', '#C25E00'], dark: ['#A79CFF', '#4FD6DC', '#FF7BB0', '#FFAA55'] },
};
function paintSwatch(el) {
  const mode = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  [...el.children].forEach((i, n) => { i.style.background = SWATCH[el.dataset.palette][mode][n]; });
}

function lastBackupText(iso) {
  if (!iso) return 'Last backup: never.';
  const d = new Date(iso);
  return `Last backup: ${d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}.`;
}
