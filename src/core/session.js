// A study session: the main queue, then one practice pass over the cards
// marked "again" (practice does not change their schedule).

export function createSession(queue, day) {
  return {
    day,
    queue: [...queue],
    pos: 0,
    relearn: [],
    rpos: 0,
    stats: { again: 0, good: 0, easy: 0 },
  };
}

export function current(s) {
  if (s.pos < s.queue.length) return { id: s.queue[s.pos], phase: 'main' };
  if (s.rpos < s.relearn.length) return { id: s.relearn[s.rpos], phase: 'relearn' };
  return null;
}

/** Record a graded answer in the main phase. */
export function answer(s, g) {
  const cur = current(s);
  if (!cur || cur.phase !== 'main') throw new Error('No main card pending');
  return {
    ...s,
    pos: s.pos + 1,
    relearn: g === 'again' ? [...s.relearn, cur.id] : s.relearn,
    stats: { ...s.stats, [g]: s.stats[g] + 1 },
  };
}

/** Move past a practice card. */
export function practiced(s) {
  const cur = current(s);
  if (!cur || cur.phase !== 'relearn') throw new Error('No practice card pending');
  return { ...s, rpos: s.rpos + 1 };
}

export function remaining(s) {
  return (s.queue.length - s.pos) + (s.relearn.length - s.rpos);
}

export function total(s) {
  return s.queue.length + s.relearn.length;
}

export function isResumable(s, today) {
  return !!s && s.day === today && current(s) !== null;
}
