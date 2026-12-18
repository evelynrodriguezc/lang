// "Hoy": decides what to study in today's session.
// Phase 1 only has vocabulary; other skills plug in later through `blocks`.

import { diffDays, addDays } from './dates.js';
import { buildQueue } from './srs.js';

export const SECONDS_PER_CARD = { review: 8, fresh: 15 };

/** Where the learner is relative to the exam date. */
export function examCountdown(today, examDay) {
  if (!examDay) return null;
  const days = diffDays(today, examDay);
  if (days < 0) return { days, weeksLeft: 0, phase: 'past' };
  const weeksLeft = Math.ceil(days / 7);
  const phase = days <= 7 ? 'final' : days <= 21 ? 'simulate' : 'build';
  return { days, weeksLeft, phase };
}

/**
 * Pick cards for one session of about `minutes` minutes.
 * Reviews come first; new cards fill the remaining time.
 * `extraNew` raises today's new-card limit (the "Keep going" button).
 */
export function planVocabSession(cards, states, today, settings, extraNew = 0) {
  const { reviews, fresh } = buildQueue(
    cards, states, today,
    { newPerDay: settings.newPerDay + extraNew },
    settings.examDay,
  );
  const budget = settings.sessionMinutes * 60;
  const pickedReviews = reviews.slice(0, Math.max(1, Math.floor(budget / SECONDS_PER_CARD.review)));
  const left = budget - pickedReviews.length * SECONDS_PER_CARD.review;
  const pickedFresh = fresh.slice(0, Math.max(0, Math.floor(left / SECONDS_PER_CARD.fresh)));
  const seconds = pickedReviews.length * SECONDS_PER_CARD.review + pickedFresh.length * SECONDS_PER_CARD.fresh;
  return {
    queue: [...pickedReviews, ...pickedFresh],
    reviews: pickedReviews.length,
    fresh: pickedFresh.length,
    dueTotal: reviews.length,
    freshTotal: fresh.length,
    minutes: Math.max(1, Math.round(seconds / 60)),
  };
}

/** How many cards are due tomorrow (for the end-of-session line). */
export function dueOn(states, day) {
  let n = 0;
  for (const s of states.values()) if (s.box > 0 && s.due && s.due <= day) n++;
  return n;
}

export function tomorrow(today) {
  return addDays(today, 1);
}

export const BLOCK_SIZE = 10;

/** Extra new cards granted today via "Keep going" (resets each day). */
export function extraFor(row, today) {
  return row && row.day === today && Number.isInteger(row.n) && row.n > 0 ? row.n : 0;
}
