// "Take an Interview" (Speaking): four questions on one topic, 45 seconds
// each, no preparation time. This module is pure (no DOM, no audio APIs):
// it picks the next interview, decides how much help to show, and turns raw
// measurements (volume samples, transcript) into feedback.

export const DEFAULT_RESPONSE_SECONDS = 45;

/** Sentence frames by question kind. Level 0 shows them in full. */
export const FRAMES = {
  personal: ['Usually, I …', 'For example, last week I …', 'I like it because …'],
  opinion: ['In my opinion, …', 'The main reason is that …', 'For instance, …'],
  choice: ['I’d choose … over …', 'mainly because …', 'For example, when I …'],
  hypothetical: ['If I could, I would …', 'That’s because …', 'This would help people …'],
};

/** Level 1 shows only this outline. */
export const OUTLINE = ['Answer', 'Reason', 'Example'];

/** A short opener buys a second or two without silence. */
export const OPENERS = ['That’s a good question.', 'Let me think… I’d say…', 'Honestly, I think…'];

/**
 * How much help to show, from how many interviews you have finished:
 * 0 = frames + ideas, 1 = outline (ideas on request), 2 = nothing (hint on request).
 */
export function scaffoldLevel(completed) {
  if (completed < 3) return 0;
  if (completed < 7) return 1;
  return 2;
}

/** Interview rows in the answer log, one per question. */
export function interviewRows(log) {
  return log.filter((r) => r && r.type === 'interview');
}

/** Number of distinct interviews (set + day) with all questions answered. */
export function completedCount(log, questionsPer = 4) {
  const byRun = new Map();
  for (const r of interviewRows(log)) {
    const k = r.run ?? `${r.set}|${r.day}`;
    byRun.set(k, (byRun.get(k) || 0) + 1);
  }
  let n = 0;
  for (const c of byRun.values()) if (c >= questionsPer) n++;
  return n;
}

/** The interview to do next: never practiced first (content order), then least recent. */
export function nextInterview(interviews, log) {
  const last = new Map();
  for (const r of interviewRows(log)) {
    if (!last.has(r.set) || r.t > last.get(r.set)) last.set(r.set, r.t);
  }
  let best = null;
  for (const iv of interviews) {
    const t = last.has(iv.id) ? last.get(iv.id) : -Infinity;
    if (!best || t < best.t) best = { iv, t };
  }
  return best?.iv ?? null;
}

export function doneToday(log, today) {
  return interviewRows(log).some((r) => r.day === today);
}

// ---------- transcript ----------

const FILLER_RE = /\b(um+|uh+|er+|erm|hmm+|like|you know|i mean|kind of|sort of|basically|actually)\b/gi;

/** Word count, speed and filler words from a transcript. */
export function analyzeTranscript(text, speakingSeconds) {
  const clean = String(text || '').trim();
  const words = clean ? clean.split(/\s+/).filter((w) => /[a-z0-9]/i.test(w)).length : 0;
  const fillers = (clean.match(FILLER_RE) || []).map((f) => f.toLowerCase());
  const wpm = speakingSeconds > 0 ? Math.round((words / speakingSeconds) * 60) : 0;
  return { words, wpm, fillers: fillers.length, fillerWords: [...new Set(fillers)] };
}

// ---------- volume samples ----------

/**
 * Speech/silence from RMS volume samples taken every `stepMs`.
 * The threshold adapts to the room: three times the quietest 10% of samples,
 * but never below `minLevel`.
 * Returns times in seconds:
 *   latency       time until the first voiced moment (how long you froze)
 *   longestPause  longest silence after you started speaking
 *   voiced        speaking time (short gaps between words included)
 *   span          from the first to the last voiced moment
 */
export function voiceStats(samples, stepMs = 100, minLevel = 0.01) {
  const none = { latency: null, longestPause: 0, voiced: 0, span: 0, threshold: minLevel };
  if (!samples.length) return none;
  const sorted = [...samples].sort((a, b) => a - b);
  const floor = sorted[Math.floor(sorted.length * 0.1)];
  const threshold = Math.max(minLevel, floor * 3);
  const loud = samples.map((v) => v > threshold);
  const first = loud.indexOf(true);
  if (first === -1) return { ...none, threshold };
  const last = loud.lastIndexOf(true);
  // Gaps under half a second are the normal space between words: they count
  // as speaking time, not as pauses.
  const wordGap = Math.ceil(500 / stepMs);
  let longest = 0;
  let voiced = 0;
  let run = 0;
  for (let i = first; i <= last + 1; i++) {
    if (i <= last && !loud[i]) { run++; continue; }
    if (run > 0) {
      if (run < wordGap) voiced += run;
      else longest = Math.max(longest, run);
      run = 0;
    }
    if (i <= last) voiced++;
  }
  const sec = (n) => Math.round((n * stepMs) / 100) / 10;
  return { latency: sec(first), longestPause: sec(longest), voiced: sec(voiced), span: sec(last - first + 1), threshold };
}

// ---------- feedback ----------

/** Concrete, specific tips from the measurements (at most three). */
export function tips({ latency, longestPause, voiced, wpm, fillers, words }, responseSeconds = DEFAULT_RESPONSE_SECONDS) {
  const out = [];
  if (latency === null) {
    out.push('No speech was detected. Check the microphone, or speak closer to the phone.');
    return out;
  }
  if (latency > 3) out.push(`You started after ${latency} s. Open with a short phrase right away, like “That’s a good question. I’d say…”.`);
  if (longestPause >= 3) out.push(`Your longest pause was ${longestPause} s. When you get stuck, add an example: “For example, last week…”.`);
  if (voiced < responseSeconds * 0.55) out.push('You spoke for less than half the time. Add a reason and an example to every answer.');
  if (words > 0 && wpm > 0 && wpm < 90) out.push(`About ${wpm} words per minute. Aim for 110–150: short sentences, said without stopping.`);
  if (fillers >= 5) out.push(`${fillers} filler words. A short silent pause sounds better than “um” or “like”.`);
  return out.slice(0, 3);
}

/** Self-assessment, 0–5, in plain words (written for Lang, not ETS text). */
export const RUBRIC = [
  { score: 5, text: 'Full answer, well developed. Speech flows; small slips only.' },
  { score: 4, text: 'Clear answer with a reason and detail. Some pauses or errors, easy to follow.' },
  { score: 3, text: 'Answers the question, but thin or partly unclear. Noticeable pauses.' },
  { score: 2, text: 'Partly answers. Short, hard to follow, many pauses.' },
  { score: 1, text: 'Very little that relates to the question.' },
  { score: 0, text: 'No answer, or off topic.' },
];

export const CHECKS = [
  { id: 'answered', text: 'I answered the actual question' },
  { id: 'reason', text: 'I gave a reason' },
  { id: 'example', text: 'I gave an example or a detail' },
  { id: 'kept-going', text: 'I kept talking until close to the end' },
];
