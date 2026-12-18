// app.js — boot, routing, tab bar, update banner. Screens live in js/ui/.

import { h, mount } from './dom.js';
import { loadStrings, t } from './i18n.js';
import { openDb } from './data/db.js';
import { openMemDb } from './data/memdb.js';
import { openStore } from './data/store.js';
import * as audio from './audio.js';

export const APP_VERSION = '0.1.0';   // bump with CACHE in sw.js on every release

const SCREENS = {
  today: () => import('./ui/today.js'),
  library: () => import('./ui/library.js'),
  env: () => import('./ui/environments.js'),
  session: () => import('./ui/session.js'),
  summary: () => import('./ui/summary.js'),
  history: () => import('./ui/history.js'),
  settings: () => import('./ui/settings.js'),
  print: () => import('./ui/print.js'),
};
const TABS = [
  ['today', '🏋️', 'tab.today'],
  ['library', '📖', 'tab.library'],
  ['history', '🗓️', 'tab.history'],
  ['settings', '⚙️', 'tab.settings'],
];
const NO_TABS = new Set(['session', 'print']);

const root = document.getElementById('app');
const app = {
  version: APP_VERSION,
  store: null,
  t,
  inSession: false,
  updateReady: null,     // a waiting service worker
  storageMode: 'indexeddb',
  persisted: null,
  go(route) { if (location.hash === `#/${route}`) app.render(); else location.hash = `#/${route}`; },
  render: () => route(),
  standalone: () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true,
  isIOS: () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1),
};
window.agestrong = app;   // for debugging in the console

function parseHash() {
  const parts = (location.hash.replace(/^#\/?/, '') || 'today').split('/').map(decodeURIComponent);
  return { name: SCREENS[parts[0]] ? parts[0] : 'today', params: parts.slice(1) };
}

let renderToken = 0;
async function route() {
  const { name, params } = parseHash();
  const token = ++renderToken;
  const mod = await SCREENS[name]();
  if (token !== renderToken) return;
  const screen = h('main', { class: `screen${NO_TABS.has(name) ? ' no-tabs' : ''}` });
  const parts = [];
  const banner = bannerFor(name);
  if (banner) parts.push(banner);
  parts.push(screen);
  if (!NO_TABS.has(name)) parts.push(tabBar(name));
  mount(root, ...parts);
  window.scrollTo(0, 0);
  try { await mod.render(app, screen, params); }
  catch (e) { console.error(e); mount(screen, h('div', { class: 'notice error' }, t('app.error'), h('pre', { class: 'small' }, String(e.stack || e)))); }
}

function tabBar(active) {
  return h('nav', { class: 'tabs no-print' }, TABS.map(([name, ico, key]) =>
    h('a', { href: `#/${name}`, 'aria-current': active === name || (active === 'env' && name === 'today') || (active === 'summary' && name === 'history') ? 'page' : null },
      h('span', { class: 'ico', 'aria-hidden': 'true' }, ico), t(key))));
}

function bannerFor(name) {
  if (app.updateReady && name !== 'session' && !app.inSession) {
    return h('div', { class: 'banner no-print' }, h('span', { class: 'grow' }, t('app.updateReady')),
      h('button', { onclick: () => app.updateReady.postMessage('skipWaiting') }, t('app.reload')));
  }
  return null;
}

// ---------- service worker: install quietly, offer the update, never mid-session
async function setupServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloading) { reloading = true; location.reload(); } });
  try {
    const reg = await navigator.serviceWorker.register('./sw.js');
    const offer = w => { if (w && navigator.serviceWorker.controller) { app.updateReady = w; if (!app.inSession) app.render(); } };
    if (reg.waiting) offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); });
    });
    // look for a new version when the app comes back to the front
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  } catch (e) { console.warn('service worker', e); }
}

async function fetchJson(path) {
  const r = await fetch(`./${path}`);
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  return r.json();
}

/** A marker outside IndexedDB, to tell "never used" from "storage was cleared". */
export async function markData(sessionCount) {
  try { const c = await caches.open('agestrong-marker'); await c.put('./__marker', new Response(JSON.stringify({ sessionCount, at: Date.now() }))); } catch {}
}
export async function readMarker() {
  try { const c = await caches.open('agestrong-marker'); const r = await c.match('./__marker'); return r ? r.json() : null; } catch { return null; }
}

async function boot() {
  await loadStrings('en');
  let backend;
  try { backend = await openDb(); }
  catch (e) { console.warn('IndexedDB unavailable, data will not be kept', e); backend = openMemDb(); app.storageMode = 'memory'; }
  app.store = await openStore({ backend, fetchJson });
  audio.setMode(await app.store.setting('cueMode', 'voice'));
  // ask the browser to keep our data (iOS: granted for home-screen apps)
  try { app.persisted = navigator.storage?.persist ? await navigator.storage.persist() : null; } catch { app.persisted = null; }
  // storage cleared? (data gone but the marker says there were sessions)
  const sessions = await app.store.sessions();
  const marker = await readMarker();
  app.dataCleared = sessions.length === 0 && marker && marker.sessionCount > 0;
  if (sessions.length) markData(sessions.length);
  window.addEventListener('hashchange', route);
  await route();
  setupServiceWorker();
}

boot().catch(e => {
  console.error(e);
  mount(root, h('div', { class: 'screen' }, h('h1', {}, 'AgeStrong'), h('div', { class: 'notice error' }, String(e.message || e))));
});
