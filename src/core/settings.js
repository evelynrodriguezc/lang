// User settings, stored as one "kv" row.

import { isDay } from './dates.js';
import { DEFAULT_LIMITS } from './srs.js';

export const DEFAULT_SETTINGS = {
  exam: 'toefl-ibt-2026',
  examDay: null,           // "YYYY-MM-DD"
  goals: { overall: 4.5, reading: 4.5, listening: 4.5, writing: 4.5, speaking: 4.5 },
  newPerDay: DEFAULT_LIMITS.newPerDay,
  sentencesPerDay: 6,      // new Build a Sentence items per day (0–20)
  sessionMinutes: 7,
  dailyGoalMinutes: 30,     // 15 | 30 | 45 | 60
  lastBackup: null,        // ISO timestamp
  palette: 'classic',      // classic | earth | neon
  interviewShowText: true, // show Take an Interview questions as text (the real test is audio only)
  interviewTranscribe: true, // live transcript (Web Speech); off if it clashes with recording on iOS
};

export const PALETTES = ['classic', 'earth', 'neon'];

const BAND = (v) => Number.isFinite(v) && v >= 1 && v <= 6 && Math.round(v * 2) === v * 2;

/** Merge saved values over defaults, discarding anything invalid. */
export function normalizeSettings(saved = {}) {
  const s = structuredClone(DEFAULT_SETTINGS);
  if (typeof saved.exam === 'string') s.exam = saved.exam;
  if (saved.examDay === null || isDay(saved.examDay)) s.examDay = saved.examDay ?? null;
  for (const k of Object.keys(s.goals)) if (BAND(saved.goals?.[k])) s.goals[k] = saved.goals[k];
  if (Number.isInteger(saved.newPerDay) && saved.newPerDay >= 0 && saved.newPerDay <= 50) s.newPerDay = saved.newPerDay;
  if (Number.isInteger(saved.sentencesPerDay) && saved.sentencesPerDay >= 0 && saved.sentencesPerDay <= 20) s.sentencesPerDay = saved.sentencesPerDay;
  if ([5, 7, 10, 15].includes(saved.sessionMinutes)) s.sessionMinutes = saved.sessionMinutes;
  if ([15, 30, 45, 60].includes(saved.dailyGoalMinutes)) s.dailyGoalMinutes = saved.dailyGoalMinutes;
  if (typeof saved.lastBackup === 'string') s.lastBackup = saved.lastBackup;
  if (PALETTES.includes(saved.palette)) s.palette = saved.palette;
  if (typeof saved.interviewShowText === 'boolean') s.interviewShowText = saved.interviewShowText;
  if (typeof saved.interviewTranscribe === 'boolean') s.interviewTranscribe = saved.interviewTranscribe;
  return s;
}

export async function loadSettings(store) {
  const row = await store.get('kv', 'settings');
  return normalizeSettings(row?.value);
}

export async function saveSettings(store, settings) {
  const s = normalizeSettings(settings);
  await store.put('kv', { key: 'settings', value: s });
  return s;
}
