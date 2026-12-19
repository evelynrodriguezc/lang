import { h, circled, plural } from './dom.js';
import { planSession, examCountdown } from '../core/planner.js';
import { boxCounts } from '../core/srs.js';
import { isResumable, remaining } from '../core/session.js';
import { diffDays, toDay } from '../core/dates.js';
import { getExtra, canKeepGoing, addBlock } from './blocks.js';
import { secondsByDay, streak, dailyProgress } from '../core/progress.js';
import { nextInterview, doneToday } from '../core/interview.js';
import { nextScenario, repeatDoneToday } from '../core/repeat.js';

const BANDS = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6];
const LATER = [
  { sec: 'r', name: 'Reading', detail: 'Complete the Words, Daily Life, Academic Passage · phase 2' },
  { sec: 'w', name: 'Writing', detail: 'Write an Email, Academic Discussion · phase 4' },
  { sec: 'l', name: 'Listening', detail: 'Four audio tasks · phase 5' },
];

export async function todayScreen(ctx) {
  const today = ctx.today();
  const { settings, content, states } = ctx;
  const saved = (await ctx.store.get('kv', 'session'))?.value;
  const resume = isResumable(saved, today) ? saved : null;
  const extra = await getExtra(ctx, today);
  const plan = planSession(content, states, today, settings, extra);
  const cd = examCountdown(today, settings.examDay);
  const log = await ctx.store.getAll('log');
  const byDay = secondsByDay(log);
  const iv = content.interviews.length ? nextInterview(content.interviews, log) : null;
  const ivDone = doneToday(log, today);
  const lr = content.repeat.length ? nextScenario(content.repeat, log) : null;
  const lrDone = repeatDoneToday(log, today);
  const day = dailyProgress(byDay, today, settings.dailyGoalMinutes);
  const run = streak(byDay, today);

  const eyebrow = !cd ? 'Today'
    : cd.phase === 'past' ? 'Today · exam date has passed'
    : cd.days === 0 ? 'Today · exam day'
    : `Today · ${cd.weeksLeft === 1 ? 'final week' : `${cd.weeksLeft} weeks to go`}`;

  const minutes = resume ? Math.max(1, Math.round(remaining(resume) * 10 / 60)) : plan.minutes;
  const hasWork = resume || plan.queue.length > 0;

  const detail = (p, newOne, newMany) => (p.queue.length
    ? [p.reviews && plural(p.reviews, 'review', 'reviews'), p.fresh && plural(p.fresh, newOne, newMany)].filter(Boolean).join(' · ')
    : 'Nothing due today');
  const lines = resume
    ? [{ sec: 'v', name: 'Session in progress', min: minutes, detail: plural(remaining(resume), 'item left', 'items left') }]
    : [
        { sec: 'v', name: 'Academic vocabulary', min: plan.vocabMinutes, detail: detail(plan.vocab, 'new card', 'new cards') },
        content.sentences.length > 0 && { sec: 'w', name: 'Build a Sentence', min: plan.sentenceMinutes, detail: detail(plan.sentences, 'new sentence', 'new sentences') },
      ].filter(Boolean);

  const startLabel = resume ? `Continue · ${minutes} min` : hasWork ? `Start · ${minutes} min` : 'All caught up';

  return h('div', { class: 'screen' },
    h('div', { class: 'bar' },
      h('p', { class: 'eyebrow' }, eyebrow),
      h('button', { class: 'link', onclick: () => ctx.go('settings') }, 'Settings')),

    todayProgress(day, run),

    h('div', { style: 'display:grid;gap:.375rem' },
      h('h1', { class: 'title', 'data-focus': '' }, hasWork ? `${minutes}-minute plan` : 'Done for today'),
      cd?.phase === 'final' && h('p', { class: 'muted' }, 'Final week: reviews only, no new cards.')),

    h('ol', { class: 'plan', 'aria-label': "Today's plan" },
      lines.map((l) => h('li', { dataset: { sec: l.sec } },
        h('span', { class: 'name' }, l.name),
        h('span', { class: 'min' }, l.min ? `${l.min}′` : '—'),
        h('span', { class: 'detail' }, l.detail))),
    ),

    backupNudge(ctx, today),
    h('div', { class: 'dock inline' },
      hasWork
        ? h('button', {
            class: 'primary',
            onclick: async () => {
              if (!resume) await ctx.store.put('kv', { key: 'session', value: null });
              ctx.go('review');
            },
          }, startLabel)
        : canKeepGoing(ctx, today, extra)
          ? h('button', { class: 'primary', onclick: () => addBlock(ctx, today) }, 'Keep going · another block')
          : h('button', { class: 'primary', disabled: true }, 'All caught up')),
    (iv || lr) && h('div', { style: 'display:grid;gap:.5rem' },
      h('h2', { class: 'eyebrow', id: 'speak-h' }, 'Speaking'),
      h('ul', { class: 'plan', 'aria-labelledby': 'speak-h' },
        lr && speakItem(ctx, 'repeat', 'Listen and Repeat', lrDone, `7 sentences · ${lr.topic}`, 3),
        iv && speakItem(ctx, 'interview', 'Take an Interview', ivDone, `4 questions · ${iv.topic}`, 4))),
    h('div', { style: 'display:grid;gap:.5rem' },
      h('h2', { class: 'eyebrow', id: 'later-h' }, 'Coming soon'),
      h('ul', { class: 'plan later', 'aria-labelledby': 'later-h' },
        LATER.map((l) => h('li', { dataset: { sec: l.sec } },
          h('span', { class: 'name' }, l.name),
          h('span', { class: 'detail' }, l.detail))))),
    goalPanel(ctx, cd),

  );
}

function backupNudge(ctx, today) {
  if (ctx.states.size === 0) return null;
  const last = ctx.settings.lastBackup;
  const days = last ? diffDays(toDay(new Date(last)), today) : null;
  if (days !== null && days < 7) return null;
  return h('div', { class: 'notice' },
    h('span', {}, last ? `Last backup ${plural(days, 'day', 'days')} ago.` : "You haven't backed up your progress yet."),
    h('button', { class: 'btn', onclick: () => ctx.go('settings') }, 'Back up'));
}

function goalPanel(ctx, cd) {
  const goal = ctx.settings.goals.overall;
  const sections = ctx.content.exam.sections;
  const counts = boxCounts(ctx.content.vocab, ctx.states);
  const labels = ['unseen', '1 day', '2 days', '4 days', '8 days', '16 days'];

  return h('section', { class: 'goal-panel', 'aria-labelledby': 'goal-h' },
    h('div', { class: 'goal-top' },
      h('h2', { id: 'goal-h' }, 'Goal', circled(goal.toFixed(1))),
      ctx.settings.examDay
        ? h('p', { class: 'small muted' }, `Exam ${formatDay(ctx.settings.examDay)}${cd && cd.days >= 0 ? ` · ${plural(cd.days, 'day', 'days')} left` : ''}`)
        : h('button', { class: 'link small', onclick: () => ctx.go('settings') }, 'Add exam date ›')),
    h('div', { class: 'scale', 'aria-hidden': 'true' },
      BANDS.map((b) => h('span', { class: b === goal ? 'goal' : null }, String(b)))),
    h('div', { class: 'skills' },
      sections.map((s) => {
        const g = ctx.settings.goals[s.id] ?? goal;
        return h('div', { class: 'skill', dataset: { sec: s.short.toLowerCase() } },
          h('div', { class: 'skill-head' },
            h('span', { class: 'name' }, s.name),
            h('span', { class: 'rng' }, `no data yet · goal ${g.toFixed(1)}`)),
          h('div', { class: 'track', role: 'img', 'aria-label': `${s.name}: no data yet, goal ${g}` },
            BANDS.map((b) => h('span', { class: `st${b === g ? ' goal' : ''}` }))));
      })),
    h('p', { class: 'small muted' }, 'Each section gets an estimate once you practice it, shown as a range rather than an exact score.'),

    h('div', { style: 'display:grid;gap:.5rem;padding-top:.5rem' },
      h('h3', { style: 'font-size:1.05rem' }, 'Vocabulary by box'),
      h('div', { class: 'boxes', role: 'img', 'aria-label': labels.map((l, i) => `${counts[i]} ${l}`).join(', ') },
        counts.map((n, i) => h('div', { class: [n > 0 && 'has', i === 5 && 'end'].filter(Boolean).join(' ') },
          h('i'), h('b', {}, String(n)), h('small', {}, labels[i])))),
      h('p', { class: 'small muted' }, 'Each correct answer moves a card to the next box, so you see it again later. The last box means you know it.')),
  );
}

function formatDay(day) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

const FLAME = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5c.4 2.2-1.6 3.4-2.6 5A4.6 4.6 0 008 14.5a4.5 4.5 0 004.5-4.6c0-1.9-1-3.1-1.8-4-.1 1.1-.6 1.9-1.4 2.3C9.6 5.8 9.4 3.3 8 1.5z"/></svg>';

/** Small daily-goal ring + streak, shown under the top bar. */
function todayProgress(day, run) {
  const R = 15, C = 2 * Math.PI * R;
  const ring = h('span', { class: `day-ring${day.done ? ' done' : ''}`, 'aria-hidden': 'true' });
  ring.innerHTML = `<svg viewBox="0 0 36 36"><circle class="trk" cx="18" cy="18" r="${R}"/>`
    + `<circle class="val" cx="18" cy="18" r="${R}" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - day.fraction)}"/></svg>`
    + (day.done ? '<svg class="tick" viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7"/></svg>' : '');
  const flame = h('span', { class: `streak${run.todayCounts ? ' lit' : ''}`, 'aria-label': `${plural(run.days, 'day', 'days')} in a row` });
  flame.innerHTML = FLAME;
  flame.append(h('b', {}, String(run.days)));
  return h('div', { class: 'today-progress' },
    ring,
    h('div', { class: 'day-text' },
      h('b', {}, `${day.minutes} of ${day.goalMinutes} min today`),
      h('span', {}, day.done ? 'Daily goal reached' : `${day.goalMinutes - day.minutes} min to go`)),
    flame);
}

/** A Speaking activity: tap the row to start it. */
function speakItem(ctx, route, name, done, detail, minutes) {
  return h('li', { dataset: { sec: 's' }, class: 'tap' },
    h('button', { class: 'row-btn', onclick: () => ctx.go(route), 'aria-label': `${done ? 'Again: ' : 'Start '}${name}, ${detail}` },
      h('span', { class: 'name' }, name),
      h('span', { class: 'min' }, done ? '✓' : `${minutes}′`),
      h('span', { class: 'detail' }, done ? 'Done today · tap to practice again' : detail),
      h('span', { class: 'chev', 'aria-hidden': 'true' }, '›')));
}
