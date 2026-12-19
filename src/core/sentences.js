// "Build a Sentence" (Writing): put word tiles in order to complete a reply.
// Content format: in `response`, every [tile] is a piece to order and the
// text outside brackets is given. `distractor` is one extra tile that does
// not belong (the typical mistake). `accept` lists other valid orders.

export const PATTERNS = {
  'indirect-question': 'Indirect questions',
  'present-perfect': 'Present perfect vs. past simple',
  'perfect-continuous': 'Present perfect continuous',
  'past-perfect': 'Past perfect',
  passive: 'Passive voice',
  conditional: 'Conditionals',
  'modal-perfect': 'Past modals (should have…)',
  'reported-speech': 'Reported speech',
  future: 'Future forms',
  'verb-patterns': 'Gerund or infinitive',
  'relative-clause': 'Relative clauses',
  agreement: 'Subject–verb agreement',
};

/**
 * Split a response into fixed text and tile slots.
 * "I [have] [lived] here." → { parts: ['I ', 0, ' ', 1, ' here.'], tiles: ['have', 'lived'] }
 * Numbers in `parts` are slot indexes; strings are given text.
 */
export function parseResponse(response) {
  const parts = [];
  const tiles = [];
  const re = /\[([^\[\]]+)\]/g;
  let last = 0;
  let m;
  while ((m = re.exec(response))) {
    if (m.index > last) parts.push(response.slice(last, m.index));
    parts.push(tiles.length);
    tiles.push(m[1].trim());
    last = m.index + m[0].length;
  }
  if (last < response.length) parts.push(response.slice(last));
  return { parts, tiles };
}

/** The full correct sentence, without brackets. */
export function fullSentence(response) {
  return response.replace(/\[([^\[\]]+)\]/g, '$1');
}

/**
 * Cards for a Build a Sentence set. New items are introduced round-robin by
 * pattern, so the first days already mix every grammar point.
 */
export function buildSentenceCards({ set, items }) {
  const byPattern = new Map();
  for (const item of items) {
    if (!byPattern.has(item.pattern)) byPattern.set(item.pattern, []);
    byPattern.get(item.pattern).push(item);
  }
  const groups = [...byPattern.values()];
  const out = [];
  for (let i = 0; groups.some((g) => i < g.length); i++) {
    for (const g of groups) {
      if (i >= g.length) continue;
      const item = g[i];
      const note = `${set}/${item.id}`;
      out.push({ id: `${note}#build`, note, type: 'build', item });
    }
  }
  return out;
}

/** Small deterministic PRNG (mulberry32) seeded from a string. */
function rng(seedText) {
  let a = 0;
  for (const ch of seedText) a = (Math.imul(a ^ ch.charCodeAt(0), 2654435761) + 1) >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The tile bank in shuffled order: the answer tiles plus the distractor.
 * Same seed → same order (so a resumed session looks the same). The bank is
 * never shown in the correct order.
 */
export function shuffledBank(item, seed) {
  const { tiles } = parseResponse(item.response);
  const bank = tiles.map((text, i) => ({ text, key: `t${i}` }));
  if (item.distractor) bank.push({ text: item.distractor, key: 'x' });
  const rand = rng(`${item.id}|${seed}`);
  for (let i = bank.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [bank[i], bank[j]] = [bank[j], bank[i]];
  }
  const inOrder = bank.slice(0, tiles.length).every((b, i) => b.key === `t${i}`);
  if (inOrder && bank.length > 1) bank.push(bank.shift());
  return bank;
}

const norm = (s) => String(s).trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * Check an answer (tile texts in slot order). Compares text, not tile
 * identity, so two identical tiles are interchangeable.
 */
export function checkSentence(item, answer) {
  const { tiles } = parseResponse(item.response);
  const given = answer.map(norm).join(' | ');
  const valid = [tiles, ...(item.accept || [])].map((o) => o.map(norm).join(' | '));
  const correct = valid.includes(given);
  const usedDistractor = !!item.distractor && answer.some((t) => norm(t) === norm(item.distractor));
  return { correct, usedDistractor };
}
