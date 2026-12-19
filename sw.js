// Service worker: everything the app needs is precached so Lang works offline.
// When you change any file, bump VERSION so phones download the new copy.
// `npm test` fails if a file is missing from PRECACHE.

const VERSION = '0.5.0';
const CACHE = `lang-${VERSION}`;

const PRECACHE = [
  './',
  'index.html',
  'manifest.webmanifest',
  'icons/apple-touch-icon.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'src/app.js',
  'src/styles/app.css',
  'src/core/backup.js',
  'src/core/cards.js',
  'src/core/content.js',
  'src/core/dates.js',
  'src/core/interview.js',
  'src/core/planner.js',
  'src/core/progress.js',
  'src/core/sentences.js',
  'src/core/session.js',
  'src/core/settings.js',
  'src/core/srs.js',
  'src/core/storage.js',
  'src/ui/audio.js',
  'src/ui/blocks.js',
  'src/ui/dom.js',
  'src/ui/interview.js',
  'src/ui/review.js',
  'src/ui/settings.js',
  'src/ui/today.js',
  'exams/toefl-ibt-2026/exam.json',
  'exams/toefl-ibt-2026/vocab/academic-core.json',
  'exams/toefl-ibt-2026/speaking/interview.json',
  'exams/toefl-ibt-2026/writing/build-sentence.json',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE.map((p) => new Request(p, { cache: 'reload' })))),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('lang-') && k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'skipWaiting') self.skipWaiting();
});

// Cache first; fall back to network (and cache same-origin GETs for next time).
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    if (req.mode === 'navigate') {
      const shell = await cache.match('index.html');
      if (shell) return shell;
    }
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  })());
});
