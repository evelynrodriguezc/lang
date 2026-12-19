import { h, setChildren, announce, focusHeading } from './dom.js';
import {
  nextInterview, completedCount, scaffoldLevel, doneToday, analyzeTranscript, voiceStats, tips,
  FRAMES, OUTLINE, OPENERS, RUBRIC, CHECKS, DEFAULT_RESPONSE_SECONDS,
} from '../core/interview.js';
import { openMic, closeMic, createRecorder, createTranscriber, canTranscribe, speak, stopSpeaking, unlockSpeech, beep, SAMPLE_INTERVAL_MS } from './audio.js';

const KIND_LABEL = { personal: 'About you', opinion: 'Your opinion', choice: 'Choose and explain', hypothetical: 'Imagine' };

export async function interviewScreen(ctx) {
  const today = ctx.today();
  const interviews = ctx.content.interviews;
  if (!interviews.length) { ctx.go('today'); return h('div'); }
  const log = await ctx.store.getAll('log');
  const iv = nextInterview(interviews, log);
  const level = scaffoldLevel(completedCount(log));
  const task = ctx.content.exam.sections.find((s) => s.id === 'speaking')?.tasks.find((t) => t.id === 'take-interview');
  const seconds = task?.responseSeconds || DEFAULT_RESPONSE_SECONDS;
  const run = `${iv.id}|${Date.now()}`;

  const wrap = h('div', { class: 'screen' });
  const answers = []; // { row, rowKey, url, transcript, stats, tips }
  let stream = null;
  let audioCtx = null;
  let recorder = null;
  let transcriber = null;
  let ticking = null;
  let alive = true;

  function cleanup() {
    alive = false;
    clearInterval(ticking);
    stopSpeaking();
    transcriber?.stop(); // otherwise it restarts itself and keeps the mic open
    transcriber = null;
    recorder?.dispose();
    closeMic(stream);
    audioCtx?.close().catch(() => {});
    window.removeEventListener('hashchange', cleanup);
    // Recordings live only for this screen.
    setTimeout(() => answers.forEach((a) => a.url && URL.revokeObjectURL(a.url)), 0);
  }
  window.addEventListener('hashchange', cleanup);

  const exit = () => ctx.go('today');
  const show = (...view) => { setChildren(wrap, ...view); focusHeading(wrap); };

  function header(i, label) {
    return [
      h('div', { class: 'study-head', dataset: { sec: 's' } },
        h('span', { class: 'disc', 'aria-hidden': 'true' }, 'S'),
        h('span', { class: 'line' }, label),
        i != null && h('span', { class: 'count', 'aria-label': `Question ${i + 1} of 4` }, `${i + 1}/4`),
        h('button', { class: 'link', onclick: exit }, 'Exit')),
      h('div', { class: 'progress', dataset: { sec: 's' }, 'aria-hidden': 'true' },
        h('span', { style: `width:${i == null ? 0 : (i / 4) * 100}%` })),
    ];
  }

  // ---------- intro ----------
  function intro() {
    const showText = h('input', { type: 'checkbox', id: 'iv-text', checked: ctx.settings.interviewShowText });
    showText.addEventListener('change', () => ctx.saveSettings({ ...ctx.settings, interviewShowText: showText.checked }));
    const transcribeBox = h('input', { type: 'checkbox', id: 'iv-tr', checked: ctx.settings.interviewTranscribe });
    transcribeBox.addEventListener('change', () => ctx.saveSettings({ ...ctx.settings, interviewTranscribe: transcribeBox.checked }));
    const err = h('p', { class: 'status bad', role: 'alert' });
    const help = ['Frames and ideas on screen', 'Outline only; ideas if you ask', 'No help unless you ask'][level];

    show(
      ...header(null, 'Take an Interview'),
      h('div', { style: 'display:grid;gap:1rem' },
        h('h1', { class: 'title', 'data-focus': '' }, iv.topic),
        h('p', { class: 'bubble them', lang: 'en' }, iv.intro),
        h('ul', { class: 'facts' },
          h('li', {}, `4 questions, ${seconds} seconds each, no preparation time.`),
          h('li', {}, 'You hear each question, then a beep: start talking right away.'),
          h('li', {}, `Help: ${help}.`),
          h('li', {}, canTranscribe()
            ? 'Your answers are recorded on this iPhone only, and transcribed if a connection is available.'
            : 'Your answers are recorded on this iPhone only.')),
        doneToday(log, today) && h('p', { class: 'small muted' }, 'You already did an interview today. This is extra practice.'),
        h('label', { class: 'toggle', for: 'iv-text' }, h('span', {}, 'Show the question text'), showText),
        canTranscribe() && h('label', { class: 'toggle', for: 'iv-tr' }, h('span', {}, 'Transcribe my answers'), transcribeBox),
        h('p', { class: 'small muted' }, 'In the real test you only hear the question. Turn the text off to practice that. If your recordings come out silent, turn off transcription.'),
        err),
      h('div', { class: 'dock' },
        h('button', { class: 'primary', onclick: () => begin(false) }, 'Allow microphone and start'),
        h('button', { class: 'link', style: 'justify-self:center', onclick: () => begin(true) }, 'Practice without recording')),
    );

    async function begin(silent = false) {
      unlockSpeech(); // must run inside the tap, before any await
      audioCtx ??= new (globalThis.AudioContext || globalThis.webkitAudioContext)();
      await audioCtx.resume().catch(() => {});
      if (!silent) {
        try {
          stream = await openMic();
          recorder = createRecorder(stream, audioCtx);
        } catch (e) {
          err.textContent = `${e.message} You can still practice without recording.`;
          return;
        }
        transcriber = ctx.settings.interviewTranscribe ? createTranscriber() : null;
      }
      ask(0);
    }
  }

  // ---------- one question ----------
  function scaffold(q, iq) {
    const hintBox = h('div', { class: 'scaffold' });
    const used = { hint: false };
    const ideas = () => h('div', { class: 'ideas' },
      h('p', { class: 'eyebrow' }, 'Ideas'),
      h('ul', { lang: 'en' }, q.ideas.map((x) => h('li', {}, x))));
    const outline = () => h('ol', { class: 'outline', 'aria-label': 'Outline' }, OUTLINE.map((o) => h('li', {}, o)));
    if (level === 0) {
      setChildren(hintBox,
        h('ul', { class: 'frames', lang: 'en' }, FRAMES[q.kind].map((f) => h('li', {}, f))),
        iq === 0 && h('p', { class: 'small muted' }, 'Stuck at the start? Say: ', h('i', { lang: 'en' }, OPENERS[0])),
        ideas());
    } else {
      const reveal = h('button', {
        class: 'btn', type: 'button',
        onclick: () => {
          used.hint = true;
          reveal.replaceWith(level === 1 ? ideas() : h('div', { style: 'display:grid;gap:.75rem' }, outline(), ideas()));
        },
      }, level === 1 ? 'Need an idea?' : 'Need a hint?');
      setChildren(hintBox, level === 1 && outline(), reveal);
    }
    return { el: hintBox, used };
  }

  async function ask(i) {
    if (!alive) return;
    const q = iv.questions[i];
    const textOn = ctx.settings.interviewShowText;
    const help = scaffold(q, i);
    const status = h('p', { class: 'rec-status', role: 'status' }, 'Listen…');
    const ring = timerRing(seconds);
    const finishBtn = h('button', { class: 'primary', disabled: true, onclick: () => end() }, 'Finish answer');

    show(
      ...header(i, `Take an Interview · ${KIND_LABEL[q.kind]}`),
      h('div', { style: 'display:grid;gap:1rem' },
        h('h1', { class: 'sr-only', 'data-focus': '' }, `Question ${i + 1}`),
        textOn
          ? h('p', { class: 'bubble them', lang: 'en' }, q.text)
          : h('p', { class: 'bubble them muted' }, 'Listen to the question.'),
        h('div', { class: 'rec-row' }, ring.el, status),
        help.el),
      h('div', { class: 'dock' }, finishBtn),
    );

    await speak(q.text);
    if (!alive) return;
    beep(audioCtx);
    await new Promise((r) => setTimeout(r, 200));
    if (!alive) return;

    let ended = false;
    const t0 = performance.now();
    recorder?.start();
    transcriber?.start();
    status.textContent = recorder ? 'Recording · speak now' : 'Speak now';
    status.classList.add('live');
    finishBtn.disabled = false;
    announce('Speak now');
    ticking = setInterval(() => {
      const left = Math.max(0, seconds - (performance.now() - t0) / 1000);
      ring.set(left);
      if (left <= 0) end();
    }, 200);

    async function end() {
      if (ended) return;
      ended = true;
      clearInterval(ticking);
      finishBtn.disabled = true;
      status.classList.remove('live');
      status.textContent = 'Saving…';
      beep(audioCtx, 660);
      const elapsed = (performance.now() - t0) / 1000;
      const [rec, tr] = await Promise.all([
        recorder ? recorder.stop() : Promise.resolve(null),
        transcriber ? transcriber.stop() : Promise.resolve(null),
      ]);
      if (!alive) return;
      const vs = rec ? voiceStats(rec.samples, SAMPLE_INTERVAL_MS) : { latency: null, longestPause: 0, voiced: 0 };
      const ts = tr?.text ? analyzeTranscript(tr.text, vs.span || elapsed) : null;
      const stats = { ...vs, ...(ts || { words: 0, wpm: 0, fillers: 0, fillerWords: [] }), elapsed: Math.round(elapsed) };
      const row = {
        t: Date.now(), day: today, type: 'interview', set: iv.id, run, q: i, kind: q.kind, level,
        hint: help.used.hint, recorded: !!rec, transcribed: !!ts,
        latency: stats.latency, longestPause: stats.longestPause, voiced: stats.voiced,
        words: stats.words, wpm: stats.wpm, fillers: stats.fillers, elapsed: stats.elapsed,
        score: null, checks: [],
      };
      const rowKey = await ctx.store.put('log', row);
      answers.push({
        row: { ...row, n: rowKey }, url: rec?.url || null,
        transcript: tr?.text || '', transcriptError: tr?.error || null, stats,
        tips: rec ? tips(stats, seconds) : [],
      });
      if (i < 3) {
        status.textContent = 'Next question…';
        setTimeout(() => ask(i + 1), 900);
      } else {
        recorder?.dispose();
        closeMic(stream);
        stream = null;
        review(0);
      }
    }
  }

  // ---------- review ----------
  function review(i) {
    const a = answers[i];
    const q = iv.questions[i];
    const s = a.stats;
    const checks = new Set(a.row.checks);
    let score = a.row.score;

    const scoreSeg = h('div', { class: 'seg six', role: 'radiogroup', 'aria-labelledby': 'score-h' },
      [0, 1, 2, 3, 4, 5].map((n) => h('button', {
        type: 'button', role: 'radio', 'aria-checked': String(score === n),
        onclick: (e) => {
          score = n;
          scoreSeg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', 'false'));
          e.currentTarget.setAttribute('aria-checked', 'true');
          anchor.textContent = RUBRIC.find((r) => r.score === n).text;
          next.disabled = false;
        },
      }, String(n))));
    const anchor = h('p', { class: 'small muted', 'aria-live': 'polite' }, score != null ? RUBRIC.find((r) => r.score === score).text : 'Pick the score that matches your answer best.');
    const next = h('button', { class: 'primary', disabled: score == null, onclick: save }, i < 3 ? 'Next answer' : 'Finish');

    const chips = a.row.recorded ? [
      s.latency != null && ['Started after', `${s.latency} s`],
      ['Speaking time', `${s.voiced} s`],
      s.longestPause > 0 && ['Longest pause', `${s.longestPause} s`],
      a.row.transcribed && ['Words', String(s.words)],
      a.row.transcribed && ['Words per minute', String(s.wpm)],
      a.row.transcribed && ['Filler words', s.fillers ? `${s.fillers} (${s.fillerWords.join(', ')})` : '0'],
    ].filter(Boolean) : [];

    show(
      ...header(i, 'Review your answer'),
      h('div', { style: 'display:grid;gap:1rem' },
        h('h1', { class: 'sr-only', 'data-focus': '' }, `Review answer ${i + 1}`),
        h('p', { class: 'bubble them', lang: 'en' }, q.text),
        a.url && h('audio', { controls: true, src: a.url, preload: 'auto', class: 'player' }),
        chips.length > 0 && h('dl', { class: 'chips' }, chips.map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v)))),
        a.tips.length > 0 && h('ul', { class: 'tips' }, a.tips.map((t) => h('li', {}, t))),
        a.transcript
          ? h('details', { class: 'transcript' }, h('summary', {}, 'Transcript'), h('p', { lang: 'en' }, a.transcript))
          : a.row.recorded && h('p', { class: 'small muted' }, a.transcriptError
            ? 'No transcript (speech recognition was not available).'
            : 'No transcript this time.'),
        h('fieldset', { class: 'checks' },
          h('legend', { class: 'eyebrow' }, 'Checklist'),
          CHECKS.map((c) => {
            const box = h('input', { type: 'checkbox', id: `ck-${c.id}`, checked: checks.has(c.id) });
            box.addEventListener('change', () => (box.checked ? checks.add(c.id) : checks.delete(c.id)));
            return h('label', { for: `ck-${c.id}` }, box, h('span', {}, c.text));
          })),
        h('div', { style: 'display:grid;gap:.5rem' },
          h('h2', { class: 'eyebrow', id: 'score-h' }, 'Your score (0–5)'),
          scoreSeg,
          anchor)),
      h('div', { class: 'dock' }, next),
    );

    async function save() {
      a.row = { ...a.row, score, checks: [...checks] };
      await ctx.store.put('log', a.row);
      if (i < 3) review(i + 1);
      else done();
    }
  }

  function done() {
    const scores = answers.map((a) => a.row.score);
    const avg = scores.reduce((x, y) => x + y, 0) / scores.length;
    const allTips = answers.flatMap((a) => a.tips);
    const top = allTips.length ? mostCommonTip(allTips) : null;
    cleanup();
    show(
      h('div', { class: 'bar' },
        h('p', { class: 'eyebrow' }, 'Interview complete'),
        h('span')),
      h('h1', { class: 'title', 'data-focus': '' }, iv.topic),
      h('div', { class: 'stats' },
        h('div', {}, h('b', {}, avg.toFixed(1)), h('span', { class: 'small muted' }, 'your average')),
        h('div', {}, h('b', {}, String(answers.filter((a) => a.row.checks.length === CHECKS.length).length)), h('span', { class: 'small muted' }, 'full checklists')),
        h('div', {}, h('b', {}, String(answers.filter((a) => a.row.hint).length)), h('span', { class: 'small muted' }, 'hints used'))),
      top && h('p', {}, h('b', {}, 'Focus next time: '), top),
      h('p', { class: 'small muted' }, 'Recordings are not saved after you leave this screen. Your scores and measurements are.'),
      h('div', { class: 'dock' }, h('button', { class: 'primary', onclick: exit }, 'Back to Today')),
    );
  }

  intro();
  return wrap;
}

/** The tip that came up most often (first sentence only). */
function mostCommonTip(list) {
  const key = (t) => t.split(/[.:]/)[0].replace(/[0-9.]+/g, '#');
  const count = new Map();
  for (const t of list) count.set(key(t), (count.get(key(t)) || 0) + 1);
  const best = [...count.entries()].sort((a, b) => b[1] - a[1])[0][0];
  return list.find((t) => key(t) === best);
}

/** Circular countdown. */
function timerRing(total) {
  const R = 26, C = 2 * Math.PI * R;
  const el = h('div', { class: 'timer', role: 'timer', 'aria-label': `${total} seconds` });
  el.innerHTML = `<svg viewBox="0 0 60 60" aria-hidden="true"><circle class="trk" cx="30" cy="30" r="${R}"/>`
    + `<circle class="val" cx="30" cy="30" r="${R}" stroke-dasharray="${C}" stroke-dashoffset="0"/></svg><b>${total}</b>`;
  const val = el.querySelector('.val');
  const num = el.querySelector('b');
  let lastShown = total;
  return {
    el,
    set(left) {
      val.setAttribute('stroke-dashoffset', String(C * (1 - left / total)));
      const s = Math.ceil(left);
      if (s !== lastShown) {
        lastShown = s;
        num.textContent = String(s);
        el.classList.toggle('low', s <= 10);
        if (s === 10) announce('10 seconds left');
      }
    },
  };
}
