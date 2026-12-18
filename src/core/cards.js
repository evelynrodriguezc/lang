// Turns vocabulary entries (content JSON) into study cards, and checks
// "Complete the Words"-style answers.

export const CARD_TYPES = ['meaning', 'ctest', 'family'];

/**
 * Cards for one entry. Order matters: new cards are introduced in this order,
 * so meaning comes first, then the C-test, then word family.
 */
export function cardsForEntry(entry, deck) {
  const note = `${deck}/${entry.id}`;
  const out = [
    { id: `${note}#meaning`, note, type: 'meaning', entry },
    { id: `${note}#ctest`, note, type: 'ctest', entry },
  ];
  if (entry.family && entry.family.length) out.push({ id: `${note}#family`, note, type: 'family', entry });
  return out;
}

/**
 * Interleave so the first pass introduces every entry's meaning card before
 * any C-test card: [m1, m2, …, c1, c2, …, f1, f2, …].
 */
export function buildCards(decks) {
  const byType = { meaning: [], ctest: [], family: [] };
  for (const { deck, entries } of decks) {
    for (const e of entries) for (const c of cardsForEntry(e, deck)) byType[c.type].push(c);
  }
  return [...byType.meaning, ...byType.ctest, ...byType.family];
}

/** C-test rule: keep the first floor(n/2) letters (min 1), hide the rest. */
export function splitWord(word) {
  const keep = Math.max(1, Math.floor(word.length / 2));
  return { shown: word.slice(0, keep), hidden: word.slice(keep) };
}

/** Split an example sentence around the target word for rendering. */
export function ctestParts(example, word) {
  const re = new RegExp(`\\b${escapeRe(word)}\\b`, 'i');
  const m = re.exec(example);
  if (!m) throw new Error(`"${word}" not found in example`);
  const actual = m[0];
  const { shown, hidden } = splitWord(actual);
  return {
    before: example.slice(0, m.index),
    shown,
    hidden,
    after: example.slice(m.index + actual.length),
  };
}

function normalize(s) {
  return String(s).trim().toLowerCase().replace(/\s+/g, '');
}

/**
 * Check a typed answer for the hidden part.
 * Accepts the full word too (people often retype it).
 * Returns { correct, nearMiss } — nearMiss = one edit away (probable typo).
 */
export function checkCtest(input, word) {
  const { shown, hidden } = splitWord(word);
  let a = normalize(input);
  const full = word.toLowerCase();
  if (a.startsWith(shown.toLowerCase()) && a.length > hidden.length) a = a.slice(shown.length);
  const target = hidden.toLowerCase();
  if (a === target || normalize(input) === full) return { correct: true, nearMiss: false };
  return { correct: false, nearMiss: a.length > 0 && editDistance(a, target) === 1 };
}

export function editDistance(a, b) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
  }
  return dp[a.length][b.length];
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
