import { h, setChildren, announce, focusHeading, plural } from './dom.js';
import { grade as gradeCard, newState } from '../core/srs.js';
import { ctestParts, checkCtest } from '../core/cards.js';
import { planVocabSession, dueOn, tomorrow } from '../core/planner.js';
import { createSession, current, answer, practiced, remaining, total, isResumable } from '../core/session.js';
import { diffDays } from '../core/dates.js';
import { getExtra, canKeepGoing, addBlock } from './blocks.js';

const TYPE_INFO = {
  meaning: { sec: 'v', disc: 'V', line: 'Meaning' },
  ctest: { sec: 'r', disc: 'R', line: 'Complete the Words' },
  family: { sec: 'v', disc: 'V', line: 'Word family' },
};

export async function reviewScreen(ctx) {
  const today = ctx.today();
  const extraNow = await getExtra(ctx, today);
  let session = (await ctx.store.get('kv', 'session'))?.value;
  if (!isResumable(session, today)) {
    const plan = planVocabSession(ctx.content.cards, ctx.states, today, ctx.settings, await getExtra(ctx, today));
    session = createSession(plan.queue, today);
    await saveSession(ctx, session);
  }

  const wrap = h('div', { class: 'screen' });
  let cleanup = null;

  const show = () => {
    cleanup?.();
    cleanup = null;
    // Skip cards whose content was removed since the session started.
    let cur = current(session);
    while (cur && !ctx.content.byId.has(cur.id)) {
      session = cur.phase === 'main' ? { ...session, pos: session.pos + 1 } : practiced(session);
      cur = current(session);
    }
    const view = cur ? cardView(cur) : summaryView();
    setChildren(wrap, view);
    focusHeading(wrap);
  };

  async function onGrade(card, g) {
    const before = ctx.states.get(card.id) || newState(card.id);
    const after = gradeCard(before, g, today, { examDay: ctx.settings.examDay });
    ctx.states.set(card.id, after);
    await ctx.store.put('cards', after);
    await ctx.store.put('log', { t: Date.now(), day: today, card: card.id, type: card.type, g, box: after.box });
    session = answer(session, g);
    await saveSession(ctx, session);
    show();
  }

  async function onPracticed() {
    session = practiced(session);
    await saveSession(ctx, session);
    show();
  }

  function header(card, phase) {
    const info = TYPE_INFO[card.type];
    const done = total(session) - remaining(session);
    return [
      h('div', { class: 'study-head', dataset: { sec: info.sec } },
        h('span', { class: 'disc', 'aria-hidden': 'true' }, info.disc),
        h('span', { class: 'line' }, phase === 'relearn' ? `Practice · ${info.line}` : info.line),
        h('span', { class: 'count', 'aria-label': `Card ${done + 1} of ${total(session)}` }, `${done + 1}/${total(session)}`),
        h('button', { class: 'link', onclick: () => ctx.go('today') }, 'Exit')),
      h('div', { class: 'progress', dataset: { sec: info.sec }, 'aria-hidden': 'true' },
        h('span', { style: `width:${(done / total(session)) * 100}%` })),
    ];
  }

  function gradeButtons(card, phase, { allowed = ['again', 'good', 'easy'], main = 'good', extra = null } = {}) {
    if (phase === 'relearn') {
      return h('div', { class: 'dock' },
        h('button', { class: 'primary', onclick: onPracticed }, 'Next'));
    }
    const st = ctx.states.get(card.id) || newState(card.id);
    const label = { again: 'Again', good: 'Good', easy: 'Easy' };
    const buttons = allowed.map((g) => {
      const next = gradeCard(st, g, today, { examDay: ctx.settings.examDay });
      const days = diffDays(today, next.due);
      return h('button', {
        class: g === main ? 'main' : null,
        'aria-label': `${label[g]}, next review in ${plural(days, 'day', 'days')}`,
        onclick: () => onGrade(card, g),
      }, label[g], h('small', {}, days === 1 ? 'tomorrow' : `${days} days`));
    });
    return h('div', { class: 'dock' },
      extra,
      h('div', { class: `grades${buttons.length === 2 ? ' two' : ''}` }, buttons));
  }

  function keyHandler(map) {
    cleanup?.();
    const fn = (e) => {
      if (!wrap.isConnected) { document.removeEventListener('keydown', fn); return; } // screen was left
      if (e.target.matches?.('input, textarea, select')) return;
      const action = map[e.key];
      if (action) { e.preventDefault(); action(); }
    };
    document.addEventListener('keydown', fn);
    cleanup = () => document.removeEventListener('keydown', fn);
  }

  function cardView({ id, phase }) {
    const card = ctx.content.byId.get(id);
    if (card.type === 'ctest') return ctestView(card, phase);
    return flipView(card, phase);
  }

  function backFor(card) {
    const e = card.entry;
    return h('div', { class: 'back' },
      h('p', { class: 'es', lang: 'es' }, e.es),
      h('p', {}, e.def),
      card.type !== 'family' && e.family?.length > 0 && h('p', { class: 'small muted' },
        'Family: ', e.family.map((f) => `${f.word} (${f.pos})`).join(' · ')),
      e.note && h('p', { class: 'note small', lang: 'es' }, e.note));
  }

  function flipView(card, phase) {
    const e = card.entry;
    const back = card.type === 'family'
      ? h('div', { class: 'back' },
          h('ul', { class: 'family', lang: 'en' },
            h('li', {}, h('span', { class: 'pos' }, e.pos), h('b', {}, e.word)),
            e.family.map((f) => h('li', {}, h('span', { class: 'pos' }, f.pos), h('span', {}, f.word)))),
          h('p', { class: 'small muted', lang: 'es' }, e.es))
      : backFor(card);
    back.hidden = true;

    const front = card.type === 'family'
      ? [
          h('p', { class: 'muted' }, 'What other forms of this word do you know?'),
          h('p', { class: 'small muted' }, 'Look for: ', [...new Set(e.family.map((f) => f.pos))].join(' · ')),
        ]
      : [h('p', { class: 'sentence', lang: 'en' }, ...highlight(e.example, e.word))];

    const dock = h('div', { class: 'dock' },
      h('button', { class: 'primary', onclick: reveal }, 'Show answer'));
    const body = h('div', { style: 'display:grid;gap:1.25rem' },
      h('div', { style: 'display:grid;gap:.25rem' },
        h('h1', { class: 'word', lang: 'en', 'data-focus': '' }, e.word),
        h('p', { class: 'pos' }, e.pos)),
      ...front,
      back);

    function reveal() {
      back.hidden = false;
      dock.replaceWith(gradeButtons(card, phase));
      announce(`${e.es}. ${e.def}`);
      keyHandler(gradeKeys(card, phase));
    }
    keyHandler({ ' ': reveal, Enter: reveal });
    return [...header(card, phase), body, dock];
  }

  function gradeKeys(card, phase) {
    if (phase === 'relearn') return { Enter: onPracticed, ' ': onPracticed };
    return { 1: () => onGrade(card, 'again'), 2: () => onGrade(card, 'good'), 3: () => onGrade(card, 'easy') };
  }

  function ctestView(card, phase) {
    const e = card.entry;
    const parts = ctestParts(e.example, e.word);
    const input = h('input', {
      id: 'ctest-input',
      type: 'text',
      inputmode: 'text',
      autocomplete: 'off',
      autocapitalize: 'off',
      autocorrect: 'off',
      spellcheck: 'false',
      enterkeyhint: 'done',
      style: `--len:${parts.hidden.length}`,
      'aria-label': `Complete the word that starts with ${parts.shown}`,
    });
    const verdict = h('p', { class: 'verdict', role: 'status' });
    const back = backFor(card);
    back.hidden = true;
    const dock = h('div', { class: 'dock' },
      h('button', { class: 'primary', onclick: check }, 'Check'),
      h('button', { class: 'link', style: 'justify-self:center', onclick: () => finish('') }, "I don't know"));

    function check() {
      if (!input.value.trim()) { input.focus(); return; }
      finish(input.value);
    }
    function finish(value) {
      const res = value ? checkCtest(value, parts.shown + parts.hidden) : { correct: false, nearMiss: false };
      input.disabled = true;
      const full = parts.shown + parts.hidden;
      verdict.className = `verdict ${res.correct ? 'ok' : 'bad'}`;
      setChildren(verdict, 
        h('span', { 'aria-hidden': 'true' }, res.correct ? '✓' : '✗'),
        h('span', {}, res.correct ? 'Correct: ' : 'Answer: '),
        h('span', { class: 'answer', lang: 'en' }, parts.shown, h('ins', {}, parts.hidden)),
        !res.correct && value && h('span', { class: 'small muted', style: 'font-weight:400' }, `(you wrote ${parts.shown}${value.trim()})`));
      back.hidden = false;
      announce(res.correct ? `Correct: ${full}` : `Incorrect. The answer is ${full}`);
      const opts = res.correct
        ? { allowed: ['again', 'good', 'easy'], main: 'good' }
        : {
            allowed: ['again'], main: 'again',
            extra: res.nearMiss && h('button', { class: 'btn', onclick: () => onGrade(card, 'good') }, 'Just a typo: count it as Good'),
          };
      dock.replaceWith(gradeButtons(card, phase, opts));
      keyHandler(res.correct ? gradeKeys(card, phase) : (phase === 'relearn' ? gradeKeys(card, phase) : { 1: () => onGrade(card, 'again'), Enter: () => onGrade(card, 'again') }));
    }
    input.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Enter') return;
      ev.preventDefault();
      ev.stopPropagation(); // the same Enter must not also trigger a grade shortcut
      check();
    });

    const body = h('div', { style: 'display:grid;gap:1.25rem' },
      h('h1', { class: 'sr-only', 'data-focus': '' }, 'Complete the word'),
      h('p', { class: 'muted' }, 'Type the missing letters.'),
      h('p', { class: 'sentence', lang: 'en' },
        parts.before,
        h('span', { class: 'gap', dataset: { sec: 'r' } }, parts.shown, input),
        parts.after),
      verdict,
      back);
    setTimeout(() => input.focus(), 150);
    return [...header(card, phase), body, dock];
  }

  function summaryView() {
    const s = session.stats;
    const n = s.again + s.good + s.easy;
    const pct = n ? Math.round(((s.good + s.easy) / n) * 100) : 0;
    const next = dueOn(ctx.states, tomorrow(today));
    ctx.store.put('kv', { key: 'session', value: null });
    return [
      h('div', { class: 'bar' },
        h('p', { class: 'eyebrow' }, 'Session complete'),
        h('button', { class: 'link', onclick: () => ctx.go('settings') }, 'Settings')),
      h('h1', { class: 'title', 'data-focus': '' }, n ? 'Done for now' : 'No cards were due'),
      n > 0 && h('div', { class: 'stats' },
        h('div', {}, h('b', {}, String(n)), h('span', { class: 'small muted' }, 'cards')),
        h('div', {}, h('b', {}, `${pct}%`), h('span', { class: 'small muted' }, 'correct')),
        h('div', {}, h('b', {}, String(s.again)), h('span', { class: 'small muted' }, 'to review'))),
      h('p', {}, next ? `${plural(next, 'card', 'cards')} due tomorrow.` : 'Nothing due tomorrow.'),
      h('div', { class: 'dock' },
        canKeepGoing(ctx, today, extraNow) && h('button', { class: 'primary', onclick: () => addBlock(ctx, today) }, 'Keep going · another block'),
        h('button', { class: canKeepGoing(ctx, today, extraNow) ? 'btn' : 'primary', onclick: () => ctx.go('today') }, 'Back to Today')),
    ];
  }

  show();
  return wrap;
}

function saveSession(ctx, session) {
  return ctx.store.put('kv', { key: 'session', value: session });
}

/** Example sentence with the target word in bold. */
function highlight(sentence, word) {
  const re = new RegExp(`\\b(${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})\\b`, 'i');
  const m = re.exec(sentence);
  if (!m) return [sentence];
  return [sentence.slice(0, m.index), h('mark', {}, m[0]), sentence.slice(m.index + m[0].length)];
}