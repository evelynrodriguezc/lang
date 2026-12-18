// Daily study time and streaks, computed from the answer log.
// Each log row has `t` (ms timestamp) and `day` ("YYYY-MM-DD", local).

import { addDays } from './dates.js';

/** Time credited for an answer that starts a new burst of activity. */
export const FIRST_ANSWER_SECONDS = 10;
/** Gaps longer than this count as a pause, not study time. */
export const MAX_GAP_SECONDS = 60;
/** Minimum study time for a day to count toward the streak (about one short block). */
export const STREAK_MIN_SECONDS = 5 * 60;

/** Seconds of active study per day: Map<day, seconds>. */
export function secondsByDay(log) {
  const byDay = new Map();
  const rows = log.filter((r) => r && Number.isFinite(r.t) && typeof r.day === 'string').sort((a, b) => a.t - b.t);
  let prev = null;
  for (const r of rows) {
    const gap = prev && prev.day === r.day ? (r.t - prev.t) / 1000 : Infinity;
    const add = gap <= MAX_GAP_SECONDS ? Math.max(0, gap) : FIRST_ANSWER_SECONDS;
    byDay.set(r.day, (byDay.get(r.day) || 0) + add);
    prev = r;
  }
  return byDay;
}

/**
 * Consecutive days (ending today or yesterday) with at least STREAK_MIN_SECONDS.
 * Today not being done yet does not break the streak.
 */
export function streak(byDay, today) {
  const counts = (d) => (byDay.get(d) || 0) >= STREAK_MIN_SECONDS;
  let day = counts(today) ? today : addDays(today, -1);
  let n = 0;
  while (counts(day)) {
    n++;
    day = addDays(day, -1);
  }
  return { days: n, todayCounts: counts(today) };
}

/** Today's progress toward the daily goal. */
export function dailyProgress(byDay, today, goalMinutes) {
  const minutes = Math.floor((byDay.get(today) || 0) / 60);
  const fraction = goalMinutes > 0 ? Math.min(1, minutes / goalMinutes) : 0;
  return { minutes, goalMinutes, fraction, done: minutes >= goalMinutes };
}
