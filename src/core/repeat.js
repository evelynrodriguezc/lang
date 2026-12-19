// "Listen and Repeat" (Speaking): hear a sentence once, repeat it exactly.
// Seven sentences per scenario, getting longer. Pure module: parsing,
// audio file names, response windows and word-by-word comparison.

/** "Please wear | your badge." → { text: 'Please wear your badge.', chunks: ['Please wear', 'your badge.'] } */
export function parseSentence(raw) {
  const chunks = raw.split('|').map((c) => c.trim()).filter(Boolean);
  return { text: chunks.join(' '), chunks };
}

/** Growing beginnings for practice in parts: chunk 1, chunks 1–2, … (the full sentence not included). */
export function prefixes(chunks) {
  const out = [];
  for (let k = 1; k < chunks.length; k++) out.push(chunks.slice(0, k).join(' '));
  return out;
}

/** Audio file for sentence i (0-based); with `part`, the k-th growing beginning (1-based). */
export function audioFile(scenarioId, i, part = null) {
  return `speaking/audio/${scenarioId}-${i + 1}${part ? `-p${part}` : ''}.m4a`;
}

/** Every audio file a scenario needs, with the text to synthesize. */
export function audioJobs(scenario) {
  return scenario.sentences.flatMap((raw, i) => {
    const { text, chunks } = parseSentence(raw);
    return [
      { file: audioFile(scenario.id, i), text, voice: scenario.voice },
      ...prefixes(chunks).map((p, k) => ({ file: audioFile(scenario.id, i, k + 1), text: p, voice: scenario.voice })),
    ];
  });
}

/** Seconds to answer: longer sentences get more time (8, 10 or 12 s). */
export function responseSeconds(text) {
  const n = words(text).length;
  return n <= 8 ? 8 : n <= 13 ? 10 : 12;
}

// ---------- comparing what was said ----------

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

/** 42 → "forty two"; 10000 → "ten thousand" (enough for speech-recognition output). */
export function numberToWords(n) {
  if (n < 20) return ONES[n];
  if (n < 100) return `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`;
  if (n < 1000) return `${ONES[Math.floor(n / 100)]} hundred${n % 100 ? ` ${numberToWords(n % 100)}` : ''}`;
  if (n < 1e6) return `${numberToWords(Math.floor(n / 1000))} thousand${n % 1000 ? ` ${numberToWords(n % 1000)}` : ''}`;
  return String(n);
}

/** Lowercase words without punctuation; digits become words; "check-in" → "check in"; "today's" → "todays". */
export function words(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/(\d),(\d)/g, '$1$2')
    .replace(/[-–—/]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .flatMap((w) => (/^\d+$/.test(w) ? numberToWords(Number(w)).split(' ') : [w]));
}

/**
 * Word-by-word comparison (longest common subsequence).
 * Returns the target words marked ok/missed, how many extra words were said,
 * and accuracy = words matched / words in the sentence.
 */
export function compareWords(target, said) {
  const t = words(target);
  const s = words(said);
  const dp = Array.from({ length: t.length + 1 }, () => new Array(s.length + 1).fill(0));
  for (let i = t.length - 1; i >= 0; i--) {
    for (let j = s.length - 1; j >= 0; j--) {
      dp[i][j] = t[i] === s[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const marks = [];
  let i = 0, j = 0;
  while (i < t.length) {
    if (j < s.length && t[i] === s[j]) { marks.push({ word: t[i], ok: true }); i++; j++; }
    else if (j < s.length && dp[i][j + 1] >= dp[i + 1][j]) j++;
    else { marks.push({ word: t[i], ok: false }); i++; }
  }
  const matched = marks.filter((m) => m.ok).length;
  return {
    marks,
    matched,
    extra: s.length - matched,
    accuracy: t.length ? matched / t.length : 0,
  };
}

/** Self-check when there is no transcript: how much of the sentence you got. */
export const SELF_CHECK = [
  { id: 'all', text: 'Every word', accuracy: 1 },
  { id: 'most', text: 'Most words', accuracy: 0.75 },
  { id: 'some', text: 'About half', accuracy: 0.5 },
  { id: 'little', text: 'Only a few', accuracy: 0.2 },
];

// ---------- choosing a scenario ----------

export function repeatRows(log) {
  return log.filter((r) => r && r.type === 'repeat');
}

/** Never practiced first (content order), then the least recent. */
export function nextScenario(scenarios, log) {
  const last = new Map();
  for (const r of repeatRows(log)) if (!last.has(r.set) || r.t > last.get(r.set)) last.set(r.set, r.t);
  let best = null;
  for (const sc of scenarios) {
    const t = last.has(sc.id) ? last.get(sc.id) : -Infinity;
    if (!best || t < best.t) best = { sc, t };
  }
  return best?.sc ?? null;
}

export function repeatDoneToday(log, today) {
  return repeatRows(log).some((r) => r.day === today);
}
