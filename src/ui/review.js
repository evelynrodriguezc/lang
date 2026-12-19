import { h, setChildren, announce, focusHeading, plural } from './dom.js';
import { grade as gradeCard, newState } from '../core/srs.js';
import { ctestParts, checkCtest } from '../core/cards.js';
import { planSession, dueOn, tomorrow } from '../core/planner.js';
import { parseResponse, shuffledBank, checkSentence, fullSentence, PATTERNS } from '../core/sentences.js';
import { createSession, current, answer, practiced, remaining, total, isResumable } from '../core/session.js';
import { diffDays } from '../core/dates.js';
import { getExtra, canKeepGoing, addBlock } from './blocks.js';

const TYPE_INFO = {
  meaning: { sec: 'v', disc: 'V', line: 'Meaning' },
  ctest: { sec: 'r', disc: 'R', line: 'Complete the Words' },
  family: { sec: 'v', disc: 'V', line: 'Word family' },
  build: { sec: 'w', disc: 'W', line: 'Build a Sentence' },
};

export async function reviewScreen(ctx) {
  const today = ctx.today();
  const extraNow = await getExtra(ctx, today);
  let session = (await ctx.store.get('kv', 'session'))?.value;
  if (!isResumable(session, today)) {
    const plan = planSession(ctx.content, ctx.states, today, ctx.settings, await getExtra(ctx, today));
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
    const row = { t: Date.now(), day: today, card: card.id, type: card.type, g, box: after.box };
    if (card.type === 'build') row.pattern = card.item.pattern;
    await ctx.store.put('log', row);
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
      h('div', { class: `grades${buttons.length === 2 ? ' two' : buttons.length === 1 ? ' one' : ''}` }, buttons));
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
    if (card.type === 'build') return buildView(card, phase);
    return flipView(card, phase);
  }

  function backFor(card) {
    const e = card.entry;
    return h('div', { class: 'back' },
      h('p', { class: 'es', lang: 'es' }, e.es),
      h('p', {}, e.def),
      card.type !== 'family' && e.family?.length > 0 && h('p', { class: 'small muted' },
        'Family: ', e.family.map((f) => `${f.word} (${f.pos})`).join(' · ')),
      noteView(e));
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

  function buildView(card, phase) {
    const item = card.item;
    const { parts, tiles } = parseResponse(item.response);
    const bank = shuffledBank(item, `${today}|${phase}`);
    const slots = Array(tiles.length).fill(null); // bank index placed in each blank
    let locked = false;
    let marks = null; // after a wrong answer: true/false per blank

    const sentenceEl = h('p', { class: 'bubble me sentence', lang: 'en' });
    const bankEl = h('div', { class: 'bank', role: 'group', 'aria-label': 'Word tiles' });
    const verdict = h('p', { class: 'verdict', role: 'status' });
    const back = h('div', { class: 'back', hidden: true });
    const checkBtn = h('button', { class: 'primary', onclick: check, disabled: true }, 'Check');
    const dock = h('div', { class: 'dock' },
      checkBtn,
      h('button', { class: 'link', style: 'justify-self:center', onclick: () => finish(true) }, "I don't know"));

    const used = (i) => slots.includes(i);
    function place(i) {
      if (locked || used(i)) return;
      const free = slots.indexOf(null);
      if (free === -1) return;
      slots[free] = i;
      render(`${bank[i].text}, blank ${free + 1}`);
    }
    function unplace(slot) {
      if (locked || slots[slot] === null) return;
      const text = bank[slots[slot]].text;
      slots[slot] = null;
      render(`Removed ${text}`);
    }
    function undoLast() {
      for (let k = slots.length - 1; k >= 0; k--) if (slots[k] !== null) return unplace(k);
    }

    function render(message) {
      setChildren(sentenceEl, parts.map((p) => {
        if (typeof p === 'string') return p;
        const b = slots[p];
        if (b === null) return h('span', { class: 'slot empty', role: 'img', 'aria-label': `blank ${p + 1}` });
        return h('button', {
          class: `slot${marks ? (marks[p] ? ' ok' : ' bad') : ''}`, type: 'button', disabled: locked,
          'aria-label': `${bank[b].text}, blank ${p + 1}. Tap to remove.`,
          onclick: () => unplace(p),
        }, bank[b].text);
      }));
      setChildren(bankEl, bank.map((t, i) => h('button', {
        class: 'tile', type: 'button',
        disabled: locked || used(i),
        'aria-hidden': used(i) ? 'true' : null,
        onclick: () => place(i),
      }, t.text)));
      checkBtn.disabled = slots.includes(null);
      if (message) announce(message);
    }

    function check() {
      if (!slots.includes(null)) finish(false);
    }

    function finish(gaveUp) {
      locked = true;
      const answer = slots.map((b) => (b === null ? '' : bank[b].text));
      const res = gaveUp ? { correct: false, usedDistractor: false } : checkSentence(item, answer);
      if (!res.correct && !gaveUp) marks = answer.map((t, k) => t.trim().toLowerCase() === tiles[k].trim().toLowerCase());
      render();
      bankEl.hidden = true;
      verdict.className = `verdict ${res.correct ? 'ok' : 'bad'}`;
      setChildren(verdict,
        h('span', { 'aria-hidden': 'true' }, res.correct ? '✓' : '✗'),
        h('span', {}, res.correct ? 'Correct' : gaveUp ? 'Answer' : 'Not quite'));
      setChildren(back,
        h('p', { class: 'answer sentence', lang: 'en' },
          parts.map((p) => (typeof p === 'string' ? p : h('ins', {}, tiles[p])))),
        !res.correct && !gaveUp && h('p', { class: 'small muted' }, 'You wrote: ',
          h('span', { lang: 'en' }, fullFrom(parts, answer))),
        res.usedDistractor && h('p', { class: 'small' },
          h('b', { lang: 'en' }, `“${item.distractor}”`), ' was the extra tile.'),
        h('p', { class: 'small muted' }, PATTERNS[item.pattern] || item.pattern),
        h('p', { class: 'note', lang: 'es' }, item.note));
      back.hidden = false;
      announce(res.correct ? `Correct. ${fullSentence(item.response)}` : `The answer is: ${fullSentence(item.response)}`);
      const opts = res.correct
        ? { allowed: ['again', 'good', 'easy'], main: 'good' }
        : { allowed: ['again'], main: 'again' };
      dock.replaceWith(gradeButtons(card, phase, opts));
      keyHandler(res.correct || phase === 'relearn'
        ? gradeKeys(card, phase)
        : { 1: () => onGrade(card, 'again'), Enter: () => onGrade(card, 'again') });
    }

    // iPad keyboard: 1–9 pick a tile, Backspace undoes, Enter checks.
    const keys = { Backspace: undoLast, Enter: check };
    bank.forEach((_, i) => { if (i < 9) keys[String(i + 1)] = () => place(i); });
    keyHandler(keys);

    render();
    const body = h('div', { style: 'display:grid;gap:1rem' },
      h('h1', { class: 'sr-only', 'data-focus': '' }, 'Build a sentence'),
      h('p', { class: 'muted' }, item.distractor
        ? 'Put the words in order to reply. One word is extra.'
        : 'Put the words in order to reply.'),
      h('p', { class: 'bubble them', lang: 'en' }, item.context),
      sentenceEl,
      bankEl,
      verdict,
      back);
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
      h('h1', { class: 'title', 'data-focus': '' }, n ? 'Done for now' : 'Nothing was due'),
      n > 0 && h('div', { class: 'stats' },
        h('div', {}, h('b', {}, String(n)), h('span', { class: 'small muted' }, n === 1 ? 'item' : 'items')),
        h('div', {}, h('b', {}, `${pct}%`), h('span', { class: 'small muted' }, 'correct')),
        h('div', {}, h('b', {}, String(s.again)), h('span', { class: 'small muted' }, 'to review'))),
      h('p', {}, next ? `${plural(next, 'item', 'items')} due tomorrow.` : 'Nothing due tomorrow.'),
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
/** The learner's sentence: given text with their tiles in the slots. */
function fullFrom(parts, answer) {
  return parts.map((p) => (typeof p === 'string' ? p : answer[p] || '___')).join('');
}

/** The note under a word. False friends get a title that says what they are. */
function noteView(e) {
  if (!e.note) return null;
  if ((e.tags || []).includes('falso-amigo')) {
    return h('div', { class: 'note', lang: 'es' },
      h('p', { class: 'note-title' }, 'Falso amigo'),
      h('p', { class: 'small muted' }, 'Se parece a una palabra en español, pero significa otra cosa.'),
      h('p', {}, e.note));
  }
  return h('p', { class: 'note', lang: 'es' }, e.note);
}
