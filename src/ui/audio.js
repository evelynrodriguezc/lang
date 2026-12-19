// Browser audio helpers for Speaking: microphone recording with volume
// sampling, on-device text-to-speech for questions, live transcription and
// a short beep. Everything degrades gracefully when an API is missing.

const SAMPLE_MS = 100;

/** Ask for the microphone. Returns a MediaStream or throws with a readable message. */
export async function openMic() {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser cannot record audio.');
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  } catch (e) {
    if (e.name === 'NotAllowedError') throw new Error('Microphone access was denied. You can allow it in iPhone Settings › Safari › Microphone.');
    throw new Error(`Could not open the microphone (${e.message}).`);
  }
}

export function closeMic(stream) {
  stream?.getTracks().forEach((t) => t.stop());
}

function pickMime() {
  if (typeof MediaRecorder === 'undefined') return null;
  for (const m of ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm']) {
    if (MediaRecorder.isTypeSupported?.(m)) return m;
  }
  return '';
}

/**
 * Record one answer. start() begins; stop() resolves with
 * { url, blob, samples (RMS every 100 ms), seconds }.
 * Volume sampling works even where MediaRecorder doesn't (then url is null).
 */
export function createRecorder(stream, audioCtx) {
  const mime = pickMime();
  let rec = null;
  let chunks = [];
  let samples = [];
  let timer = null;
  let started = 0;
  const source = audioCtx.createMediaStreamSource(stream);
  const analyser = audioCtx.createAnalyser();
  analyser.fftSize = 1024;
  source.connect(analyser);
  const buf = new Float32Array(analyser.fftSize);

  return {
    start() {
      chunks = [];
      samples = [];
      started = performance.now();
      if (mime !== null) {
        rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
        rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
        rec.start(1000);
      }
      timer = setInterval(() => {
        analyser.getFloatTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += v * v;
        samples.push(Math.sqrt(sum / buf.length));
      }, SAMPLE_MS);
    },
    stop() {
      clearInterval(timer);
      const seconds = (performance.now() - started) / 1000;
      return new Promise((resolve) => {
        const done = () => {
          const blob = chunks.length ? new Blob(chunks, { type: rec?.mimeType || mime || 'audio/mp4' }) : null;
          resolve({ blob, url: blob ? URL.createObjectURL(blob) : null, samples, seconds });
        };
        if (rec && rec.state !== 'inactive') {
          rec.onstop = done;
          rec.stop();
        } else done();
      });
    },
    dispose() {
      clearInterval(timer);
      source.disconnect();
    },
  };
}

export const SAMPLE_INTERVAL_MS = SAMPLE_MS;

/** Live transcription (Web Speech API). Safari may need a connection for it. */
export function canTranscribe() {
  return !!(globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition);
}

export function createTranscriber(lang = 'en-US') {
  const SR = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
  if (!SR) return null;
  let active = false;
  let finals = [];
  let interim = '';
  let rec = null;
  let failed = null;

  const boot = () => {
    rec = new SR();
    rec.lang = lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => {
      interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finals.push(r[0].transcript.trim());
        else interim += r[0].transcript;
      }
    };
    rec.onerror = (e) => { if (e.error !== 'no-speech' && e.error !== 'aborted') failed = e.error; };
    // Safari ends recognition after a silence; restart while the answer lasts.
    rec.onend = () => { if (active && !failed) { try { boot(); rec.start(); } catch { /* ignore */ } } };
  };

  return {
    start() {
      finals = [];
      interim = '';
      failed = null;
      active = true;
      try { boot(); rec.start(); } catch (e) { failed = e.message; }
    },
    /** Resolves with { text, error } shortly after stopping (final results arrive late). */
    stop() {
      active = false;
      return new Promise((resolve) => {
        const finish = () => resolve({ text: [...finals, interim].join(' ').replace(/\s+/g, ' ').trim(), error: failed });
        if (!rec) return finish();
        const t = setTimeout(finish, 1200);
        rec.onend = () => { clearTimeout(t); finish(); };
        try { rec.stop(); } catch { clearTimeout(t); finish(); }
      });
    },
  };
}

/** Read text aloud with an English system voice. Resolves when done (or after a timeout). */
export function speak(text, { rate = 0.95 } = {}) {
  const synth = globalThis.speechSynthesis;
  if (!synth) return new Promise((r) => setTimeout(r, Math.min(8000, 1500 + text.length * 50)));
  return new Promise((resolve) => {
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const voices = synth.getVoices();
    u.voice = voices.find((v) => v.lang === 'en-US' && /samantha|ava|allison|google us/i.test(v.name))
      || voices.find((v) => v.lang === 'en-US')
      || voices.find((v) => v.lang?.startsWith('en')) || null;
    u.lang = 'en-US';
    u.rate = rate;
    const fallback = setTimeout(resolve, 2000 + text.length * 90);
    u.onend = u.onerror = () => { clearTimeout(fallback); resolve(); };
    synth.speak(u);
  });
}

/**
 * iOS only lets a page speak after a tap. Call this inside the tap handler,
 * before any await, so later questions can be read aloud.
 */
export function unlockSpeech() {
  const synth = globalThis.speechSynthesis;
  if (!synth) return;
  const u = new SpeechSynthesisUtterance(' ');
  u.volume = 0;
  synth.speak(u);
}

export function stopSpeaking() {
  globalThis.speechSynthesis?.cancel();
}

/** Short beep: the cue that recording has started. */
export function beep(audioCtx, freq = 880, ms = 160) {
  try {
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.25, audioCtx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + ms / 1000);
    o.connect(g).connect(audioCtx.destination);
    o.start();
    o.stop(audioCtx.currentTime + ms / 1000 + 0.02);
  } catch { /* no audio output */ }
}
