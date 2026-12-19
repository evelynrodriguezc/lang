import { openStore } from './core/storage.js';
import { loadSettings, saveSettings } from './core/settings.js';
import { loadExam } from './core/content.js';
import { toDay } from './core/dates.js';
import { mount, h } from './ui/dom.js';
import { todayScreen } from './ui/today.js';
import { reviewScreen } from './ui/review.js';
import { settingsScreen } from './ui/settings.js';
import { interviewScreen } from './ui/interview.js';
import { repeatScreen } from './ui/repeat.js';

export const APP_VERSION = '0.6.0';

const root = document.getElementById('app');

async function boot() {
  const store = await openStore();
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
  const settings = await loadSettings(store);
  applyPalette(settings.palette);
  const content = await loadExam(settings.exam);
  const states = new Map((await store.getAll('cards')).map((s) => [s.id, s]));

  const ctx = {
    version: APP_VERSION,
    store,
    settings,
    content,
    states,
    today: () => toDay(),
    async saveSettings(next) {
      ctx.settings = await saveSettings(store, next);
      applyPalette(ctx.settings.palette);
      return ctx.settings;
    },
    async reloadStates() {
      ctx.states = new Map((await store.getAll('cards')).map((s) => [s.id, s]));
    },
    go(route) {
      if (location.hash === `#/${route}`) render();
      else location.hash = `#/${route}`;
    },
  };

  const screens = { today: todayScreen, review: reviewScreen, settings: settingsScreen, interview: interviewScreen, repeat: repeatScreen };
  const legacy = { hoy: 'today', repaso: 'review', ajustes: 'settings' };
  async function render() {
    const raw = location.hash.replace(/^#\/?/, '') || 'today';
    const route = legacy[raw] || raw;
    const screen = screens[route] || todayScreen;
    try {
      mount(root, await screen(ctx));
    } catch (e) {
      console.error(e);
      mount(root, h('div', { class: 'screen' },
        h('h1', { class: 'title' }, 'Something went wrong'),
        h('p', {}, String(e.message || e)),
        h('button', { class: 'btn', onclick: () => ctx.go('today') }, 'Back to Today')));
    }
  }
  window.addEventListener('hashchange', render);
  await render();
}

export function applyPalette(name) {
  if (name && name !== 'classic') document.documentElement.dataset.palette = name;
  else delete document.documentElement.dataset.palette;
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('sw.js').then((reg) => {
    const offer = (worker) => showUpdate(() => worker.postMessage('skipWaiting'));
    if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => {
        if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w);
      });
    });
    // Check for a new version whenever the app comes back to the foreground.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => {});
    });
  }).catch((e) => console.warn('Service worker not registered:', e));

  // Reload only when an update takes over, not when the very first worker does.
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading || !hadController) return;
    reloading = true;
    location.reload();
  });
}

function showUpdate(apply) {
  if (document.querySelector('.notice.update')) return;
  document.body.append(h('div', { class: 'notice update', role: 'status' },
    h('span', {}, 'A new version of Lang is available.'),
    h('button', { class: 'btn', onclick: apply }, 'Update')));
}

registerServiceWorker();
boot().catch((e) => {
  console.error(e);
  root.replaceChildren(h('div', { class: 'screen' },
    h('h1', { class: 'title' }, "Lang couldn't start"),
    h('p', {}, String(e.message || e)),
    h('p', { class: 'muted' }, 'If this is the first launch, open the app while online so it can download its content.')));
});
