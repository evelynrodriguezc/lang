import { h, setChildren, announce, focusHeading } from './dom.js';
import {
  parseSentence, prefixes, audioFile, responseSeconds, compareWords, nextScenario, repeatDoneToday, SELF_CHECK,
} from '../core/repeat.js';
import {
  openMic, closeMic, createRecorder, createTranscriber, canTranscribe, unlockSpeech, beep,
  loadClip, playClip, stopClip, stopSpeaking,
} from './audio.js';

/** Stop recording after this much quiet once you have started speaking. */
const QUIET_STOP_MS = 1500;

export async function repeatScreen(ctx) {
  const today = ctx.today();
  const scenarios = ctx.content.repeat;
  if (!scenarios.length) { ctx.go('today'); return h('div'); }
  const log = await ctx.store.getAll('log');
  const sc = nextScenario(scenarios, log);
  const base = `exams/${ctx.settings.exam}/`;
  const items = sc.sentences.map((raw, i) => ({ ...parseSentence(raw), i, url: base + audioFile(sc.id, i) }));
  const run = `${sc.id}|${Date.now()}`;

  const wrap = h('div', { class: 'screen' });
  const answers = [];
  let stream = null;
  let audioCtx = null;
  let recorder = null;
  let transcriber = null;
  let ticking = null;
  let alive = true;

  function cleanup() {
    alive = false;
    clearInterval(ticking);
    stopClip();
    stopSpeaking();
    transcriber?.stop();
    transcriber = null;
    recorder?.dispose();
    closeMic(stream);
    audioCtx?.close().catch(() => {});
    window.removeEventListener('hashchange', cleanup);
    setTimeout(() => answers.forEach((a) => a?.url && URL.revokeObjectURL(a.url)), 0);
  }
  window.addEventListener('hashchange', cleanup);

  const exit = () => ctx.go('today');
  const show = (...view) => { setChildren(wrap, ...view); focusHeading(wrap); };

  function header(i, label) {
    return [
      h('div', { class: 'study-head', dataset: { sec: 's' } },
        h('span', { class: 'disc', 'aria-hidden': 'true' }, 'S'),
        h('span', { class: 'line' }, label),
        i != null && h('span', { class: 'count', 'aria-label': `Sentence ${i + 1} of 7` }, `${i + 1}/7`),
        h('button', { class: 'link', onclick: exit }, 'Exit')),
      h('div', { class: 'progress', dataset: { sec: 's' }, 'aria-hidden': 'true' },
        h('span', { style: `width:${i == null ? 0 : (i / items.length) * 100}%` })),
    ];
  }

  // ---------- intro ----------
  function intro() {
    const err = h('p', { class: 'status bad', role: 'alert' });
    const transcribeBox = h('input', { type: 'checkbox', id: 'lr-tr', checked: ctx.settings.interviewTranscribe });
    transcribeBox.addEventListener('change', () => ctx.saveSettings({ ...ctx.settings, interviewTranscribe: transcribeBox.checked }));
    show(
      ...header(null, 'Listen and Repeat'),
      h('div', { style: 'display:grid;gap:1rem' },
        h('h1', { class: 'title', 'data-focus': '' }, sc.topic),
        h('p', { class: 'bubble them', lang: 'en' }, sc.intro),
        h('ul', { class: 'facts' },
          h('li', {}, '7 sentences, from short to long. You hear each one once.'),
          h('li', {}, 'After the beep, repeat it exactly. Recording stops when you stop talking.'),
          h('li', {}, 'At the end you see which words you missed and can practice the hard ones in parts.')),
        repeatDoneToday(log, today) && h('p', { class: 'small muted' }, 'You already practiced this today. This is extra practice.'),
        canTranscribe() && h('label', { class: 'toggle', for: 'lr-tr' }, h('span', {}, 'Check my words automatically'), transcribeBox),
        canTranscribe() && h('p', { class: 'small muted' }, 'Needs a connection on iPhone. Without it, you check your answer yourself.'),
        err),
      h('div', { class: 'dock' },
        h('button', { class: 'primary', onclick: () => begin(false) }, 'Allow microphone and start'),
        h('button', { class: 'link', style: 'justify-self:center', onclick: () => begin(true) }, 'Practice without recording')),
    );

    async function begin(silent) {
      unlockSpeech();
      audioCtx ??= new (globalThis.AudioContext || globalThis.webkitAudioContext)();
      await audioCtx.resume().catch(() => {});
      items.forEach((it) => loadClip(audioCtx, it.url).catch(() => {})); // warm up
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
      attempt(0);
    }
  }

  // ---------- one sentence ----------
  async function attempt(i) {
    if (!alive) return;
    const it = items[i];
    const seconds = responseSeconds(it.text);
    const status = h('p', { class: 'rec-status', role: 'status' }, 'Listen…');
    const bar = h('div', { class: 'countbar', 'aria-hidden': 'true' }, h('span'));
    const finishBtn = h('button', { class: 'primary', disabled: true, onclick: () => end() }, 'Done');

    show(
      ...header(i, 'Listen and Repeat'),
      h('div', { style: 'display:grid;gap:1.25rem;justify-items:center;padding-top:2rem' },
        h('h1', { class: 'sr-only', 'data-focus': '' }, `Sentence ${i + 1}`),
        h('div', { class: 'listen-orb', 'aria-hidden': 'true' }),
        status,
        bar),
      h('div', { class: 'dock' }, finishBtn),
    );
    const orb = wrap.querySelector('.listen-orb');
    orb.classList.add('playing');
    await playClip(audioCtx, it.url, it.text);
    orb.classList.remove('playing');
    if (!alive) return;
    beep(audioCtx);
    await new Promise((r) => setTimeout(r, 150));
    if (!alive) return;

    let ended = false;
    const t0 = performance.now();
    let spokeAt = null;
    let quietSince = null;
    recorder?.start();
    transcriber?.start();
    orb.classList.add('rec');
    status.textContent = recorder ? 'Repeat now' : 'Repeat it out loud';
    status.classList.add('live');
    finishBtn.disabled = false;
    ticking = setInterval(() => {
      const ms = performance.now() - t0;
      bar.firstChild.style.width = `${Math.min(100, (ms / (seconds * 1000)) * 100)}%`;
      if (recorder) {
        const lv = recorder.level();
        const floor = Math.max(0.01, Math.min(...recorder.levels()) * 3); // 3× the quietest moment so far
        if (lv > floor) { spokeAt ??= ms; quietSince = null; }
        else if (spokeAt != null) {
          quietSince ??= ms;
          if (ms - quietSince > QUIET_STOP_MS) end();
        }
      }
      if (ms >= seconds * 1000) end();
    }, 100);

    async function end() {
      if (ended) return;
      ended = true;
      clearInterval(ticking);
      finishBtn.disabled = true;
      orb.classList.remove('rec');
      status.classList.remove('live');
      status.textContent = 'Saved';
      const [rec, tr] = await Promise.all([
        recorder ? recorder.stop() : Promise.resolve(null),
        transcriber ? transcriber.stop() : Promise.resolve(null),
      ]);
      if (!alive) return;
      const cmp = tr?.text ? compareWords(it.text, tr.text) : null;
      const row = {
        t: Date.now(), day: today, type: 'repeat', set: sc.id, run, q: i,
        words: cmp ? cmp.marks.length : it.text.split(/\s+/).length,
        accuracy: cmp ? Math.round(cmp.accuracy * 100) / 100 : null,
        auto: !!cmp, recorded: !!rec,
      };
      const n = await ctx.store.put('log', row);
      answers[i] = { row: { ...row, n }, url: rec?.url || null, said: tr?.text || '', cmp };
      if (i < items.length - 1) setTimeout(() => attempt(i + 1), 600);
      else {
        recorder?.dispose();
        recorder = null;
        closeMic(stream);
        stream = null;
        review();
      }
    }
  }

  // ---------- review ----------
  function review() {
    const done = h('button', { class: 'primary', onclick: finish }, 'Finish');
    const needSelf = () => answers.some((a) => a.row.accuracy == null);
    const refresh = () => { done.disabled = needSelf(); };

    show(
      ...header(null, 'Your sentences'),
      h('h1', { class: 'sr-only', 'data-focus': '' }, 'Review'),
      h('ol', { class: 'lr-list' }, items.map((it, i) => sentenceCard(it, answers[i], refresh))),
      h('div', { class: 'dock' }, done),
    );
    refresh();

    async function finish() {
      for (const a of answers) await ctx.store.put('log', a.row);
      summary();
    }
  }

  function sentenceCard(it, a, refresh) {
    const box = h('li', { class: 'lr-item' });
    const pct = a.row.accuracy;
    const words = a.cmp
      ? h('p', { class: 'lr-words', lang: 'en' }, a.cmp.marks.map((m) => h('span', { class: m.ok ? null : 'miss' }, m.word)))
      : h('p', { class: 'lr-words', lang: 'en' }, it.text);
    const self = !a.cmp && h('div', { class: 'seg four', role: 'radiogroup', 'aria-label': 'How much did you repeat?' },
      SELF_CHECK.map((c) => h('button', {
        type: 'button', role: 'radio', 'aria-checked': String(a.row.selfCheck === c.id),
        onclick: (e) => {
          a.row = { ...a.row, accuracy: c.accuracy, selfCheck: c.id };
          e.currentTarget.parentElement.querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', 'false'));
          e.currentTarget.setAttribute('aria-checked', 'true');
          refresh();
        },
      }, c.text)));
    const parts = h('div', { class: 'lr-parts', hidden: true });

    setChildren(box,
      h('div', { class: 'lr-top' },
        h('span', { class: 'lr-n' }, String(it.i + 1)),
        pct != null && a.cmp && h('span', { class: `lr-pct ${pct >= 0.9 ? 'ok' : pct >= 0.6 ? 'mid' : 'bad'}` }, `${Math.round(pct * 100)}%`)),
      words,
      a.cmp && a.said && h('p', { class: 'small muted' }, 'You said: ', h('span', { lang: 'en' }, a.said)),
      !a.cmp && h('p', { class: 'small muted' }, a.url ? 'Listen to yourself, then choose how much you repeated:' : 'How much did you repeat?'),
      self,
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: () => playClip(audioCtx, it.url, it.text) }, '▶ Original'),
        a.url && h('button', { class: 'btn', onclick: () => new Audio(a.url).play().catch(() => {}) }, '▶ You'),
        it.chunks.length > 1 && h('button', { class: 'btn', onclick: () => practiceParts(it, parts) }, 'Practice in parts')),
      parts);
    return box;
  }

  /** Hear the sentence growing chunk by chunk and repeat each step out loud. */
  function practiceParts(it, panel) {
    const steps = [...prefixes(it.chunks).map((text, k) => ({ text, url: `exams/${ctx.settings.exam}/${audioFile(sc.id, it.i, k + 1)}` })),
      { text: it.text, url: it.url }];
    let k = 0;
    panel.hidden = false;
    const render = () => {
      const st = steps[k];
      const textEl = h('p', { class: 'lr-words', lang: 'en', hidden: true }, st.text);
      setChildren(panel,
        h('p', { class: 'eyebrow' }, `Part ${k + 1} of ${steps.length}`),
        h('p', { class: 'small muted' }, 'Listen, then say it out loud without looking.'),
        textEl,
        h('div', { class: 'row' },
          h('button', { class: 'btn', onclick: () => playClip(audioCtx, st.url, st.text) }, '▶ Play'),
          h('button', { class: 'btn', onclick: () => { textEl.hidden = !textEl.hidden; } }, 'Show text'),
          k < steps.length - 1
            ? h('button', { class: 'btn', onclick: () => { k++; render(); playClip(audioCtx, steps[k].url, steps[k].text); } }, 'Next part ›')
            : h('button', { class: 'btn', onclick: () => { panel.hidden = true; stopClip(); } }, 'Done')));
    };
    render();
    playClip(audioCtx, steps[0].url, steps[0].text);
    announce(`Part 1 of ${steps.length}`);
  }

  function summary() {
    const accs = answers.map((a) => a.row.accuracy ?? 0);
    const avg = accs.reduce((x, y) => x + y, 0) / accs.length;
    const long = accs.slice(-2);
    const longAvg = long.reduce((x, y) => x + y, 0) / long.length;
    cleanup();
    show(
      h('div', { class: 'bar' }, h('p', { class: 'eyebrow' }, 'Listen and Repeat complete'), h('span')),
      h('h1', { class: 'title', 'data-focus': '' }, sc.topic),
      h('div', { class: 'stats' },
        h('div', {}, h('b', {}, `${Math.round(avg * 100)}%`), h('span', { class: 'small muted' }, 'words repeated')),
        h('div', {}, h('b', {}, String(accs.filter((x) => x >= 0.9).length)), h('span', { class: 'small muted' }, 'sentences almost exact')),
        h('div', {}, h('b', {}, `${Math.round(longAvg * 100)}%`), h('span', { class: 'small muted' }, 'on the two longest'))),
      longAvg < avg - 0.15 && h('p', {}, h('b', {}, 'Tip: '), 'long sentences are where you lose words. Try “Practice in parts” on them: repeat the sentence in blocks, not word by word.'),
      h('p', { class: 'small muted' }, 'Recordings are not saved after you leave this screen. Your results are.'),
      h('div', { class: 'dock' }, h('button', { class: 'primary', onclick: exit }, 'Back to Today')),
    );
  }

  intro();
  return wrap;
}
