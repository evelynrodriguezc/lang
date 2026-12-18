// Calendar-day helpers. Days are local "YYYY-MM-DD" strings so SRS scheduling
// never drifts with time zones or daylight-saving changes.

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isDay(s) {
  if (typeof s !== 'string' || !DAY_RE.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** Local calendar day of a Date (defaults to now). */
export function toDay(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toUTC(day) {
  if (!isDay(day)) throw new TypeError(`Invalid day: ${day}`);
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function addDays(day, n) {
  const dt = new Date(toUTC(day) + n * 86400000);
  return dt.toISOString().slice(0, 10);
}

/** Whole days from a to b (b - a). */
export function diffDays(a, b) {
  return Math.round((toUTC(b) - toUTC(a)) / 86400000);
}

export function minDay(a, b) {
  return a <= b ? a : b;
}
