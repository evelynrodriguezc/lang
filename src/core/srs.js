// Leitner spaced repetition with 5 boxes and fixed intervals.
// Chosen over SM-2/FSRS: predictable, needs no calibration data, and the
// study horizon (weeks until the exam) is too short for long intervals.

import { addDays, diffDays, minDay } from './dates.js';

export const INTERVALS = { 1: 1, 2: 2, 3: 4, 4: 8, 5: 16 };
export const MAX_BOX = 5;
export const GRADES = ['again', 'good', 'easy'];

export const DEFAULT_LIMITS = {
  newPerDay: 15,
  maxReviews: 120,
  noNewDaysBeforeExam: 7,
};

/** A card that has never been studied. */
export function newState(id) {
  return { id, box: 0, due: null, reps: 0, lapses: 0, introduced: null, last: null };
}

/**
 * Apply a grade and return the next state (pure).
 * - again: back to box 1, due tomorrow.
 * - good:  up one box.
 * - easy:  up two boxes.
 * If an exam date is given and still ahead, the due date is capped to the day
 * before the exam so every card gets one last review before test day.
 */
export function grade(state, g, today, { examDay = null } = {}) {
  if (!GRADES.includes(g)) throw new RangeError(`Unknown grade: ${g}`);
  const box =
    g === 'again' ? 1 :
    g === 'good' ? Math.min(state.box + 1, MAX_BOX) :
    Math.min(state.box + 2, MAX_BOX);
  let due = addDays(today, INTERVALS[box]);
  if (examDay && diffDays(today, examDay) > 1) {
    due = minDay(due, addDays(examDay, -1));
  }
  return {
    ...state,
    box,
    due,
    reps: state.reps + 1,
    lapses: state.lapses + (g === 'again' && state.box > 0 ? 1 : 0),
    introduced: state.introduced ?? today,
    last: today,
  };
}

export function isNew(state) {
  return !state || state.box === 0;
}

export function isDue(state, today) {
  return !isNew(state) && state.due !== null && state.due <= today;
}

/** How many new cards may still be introduced today. */
export function newAllowance(states, today, { newPerDay, noNewDaysBeforeExam }, examDay = null) {
  if (examDay && diffDays(today, examDay) <= noNewDaysBeforeExam) return 0;
  let introducedToday = 0;
  for (const s of states) if (s && s.introduced === today) introducedToday++;
  return Math.max(0, newPerDay - introducedToday);
}

/**
 * Build today's queue.
 * @param {Array<{id:string, note:string}>} cards  all cards in content order;
 *        `note` groups sibling cards from the same vocabulary entry.
 * @param {Map<string,object>} states  saved SRS states by card id
 * @returns {{reviews: string[], fresh: string[]}}
 *
 * Rules: due reviews first (most overdue, then lowest box); then new cards in
 * content order up to the daily allowance. Only one card per note per day
 * (siblings are buried), and a note already reviewed today is skipped.
 */
export function buildQueue(cards, states, today, limits = DEFAULT_LIMITS, examDay = null) {
  const lim = { ...DEFAULT_LIMITS, ...limits };
  const usedNotes = new Set();
  for (const c of cards) {
    const s = states.get(c.id);
    if (s && s.last === today) usedNotes.add(c.note);
  }

  const due = cards
    .map((c) => ({ c, s: states.get(c.id) }))
    .filter(({ s }) => isDue(s, today))
    .sort((a, b) => (a.s.due < b.s.due ? -1 : a.s.due > b.s.due ? 1 : a.s.box - b.s.box));

  const reviews = [];
  for (const { c } of due) {
    if (reviews.length >= lim.maxReviews) break;
    if (usedNotes.has(c.note)) continue;
    usedNotes.add(c.note);
    reviews.push(c.id);
  }

  // Only this card set's introductions count (other skills have their own limits).
  const allowance = newAllowance(cards.map((c) => states.get(c.id)), today, lim, examDay);
  const fresh = [];
  for (const c of cards) {
    if (fresh.length >= allowance) break;
    if (!isNew(states.get(c.id)) || usedNotes.has(c.note)) continue;
    usedNotes.add(c.note);
    fresh.push(c.id);
  }
  return { reviews, fresh };
}

/** Count cards per box (0 = never studied). */
export function boxCounts(cards, states) {
  const counts = [0, 0, 0, 0, 0, 0];
  for (const c of cards) counts[states.get(c.id)?.box ?? 0]++;
  return counts;
}
