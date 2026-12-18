import { h, circled, plural } from './dom.js';
import { planVocabSession, examCountdown } from '../core/planner.js';
import { boxCounts } from '../core/srs.js';
import { isResumable, remaining } from '../core/session.js';
import { diffDays, toDay } from '../core/dates.js';
import { getExtra, canKeepGoing, addBlock } from './blocks.js';

const BANDS = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6];
const LATER = [
  { sec: 'r', name: 'Reading', detail: 'Complete the Words, Daily Life, Academic Passage · phase 2' },
  { sec: 's', name: 'Speaking', detail: 'Listen and Repeat, Take an Interview · phase 3' },
  { sec: 'w', name: 'Writing', detail: 'Build a Sentence, Email, Academic Discussion · phase 4' },
  { sec: 'l', name: 'Listening', detail: 'Four audio tasks · phase 5' },
];

export async function todayScreen(ctx) {
  const today = ctx.today();
  const { settings, content, states } = ctx;
  const saved = (await ctx.store.get('kv', 'session'))?.value;
  const resume = isResumable(saved, today) ? saved : null;
  const extra = await getExtra(ctx, today);
  const plan = planVocabSession(content.cards, states, today, settings, extra);
  const cd = examCountdown(today, settings.examDay);

  const eyebrow = !cd ? 'Today'
    : cd.phase === 'past' ? 'Today · exam date has passed'
    : cd.days === 0 ? 'Today · exam day'
    : `Today · ${cd.weeksLeft === 1 ? 'final week' : `${cd.weeksLeft} weeks to go`}`;

  const minutes = resume ? Math.max(1, Math.round(remaining(resume) * 10 / 60)) : plan.minutes;
  const hasWork = resume || plan.queue.length > 0;

  const vocabDetail = resume
    ? `Session in progress · ${plural(remaining(resume), 'card left', 'cards left')}`
    : plan.queue.length
      ? [plan.reviews && plural(plan.reviews, 'review', 'reviews'), plan.fresh && plural(plan.fresh, 'new card', 'new cards')].filter(Boolean).join(' · ')
      : 'Nothing due today';

  const startLabel = resume ? `Continue · ${minutes} min` : hasWork ? `Start · ${minutes} min` : 'All caught up';

  return h('div', { class: 'screen' },
    h('div', { class: 'bar' },
      h('p', { class: 'eyebrow' }, eyebrow),
      h('button', { class: 'link', onclick: () => ctx.go('settings') }, 'Settings')),

    h('div', { style: 'display:grid;gap:.375rem' },
      h('h1', { class: 'title', 'data-focus': '' }, hasWork ? `${minutes}-minute plan` : 'Done for today'),
      cd?.phase === 'final' && h('p', { class: 'muted' }, 'Final week: reviews only, no new cards.')),

    h('ol', { class: 'plan', 'aria-label': "Today's plan" },
      h('li', { dataset: { sec: 'v' } },
        h('span', { class: 'name' }, 'Academic vocabulary'),
        h('span', { class: 'min' }, hasWork ? `${minutes}′` : '—'),
        h('span', { class: 'detail' }, vocabDetail)),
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
  const counts = boxCounts(ctx.content.cards, ctx.states);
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
