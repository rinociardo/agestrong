// sw.js — offline shell for the basement.
//
// CACHE-FIRST, unlike WaterWise's network-first: on weak basement Wi-Fi a
// network-first request can hang for many seconds before falling back, and the
// app must open in under 2 s (NFR-9). New code arrives as a new service-worker
// version: it installs in the background, waits, and the page offers
// "Update ready" — never during a session (js/app.js decides when to show it).
//
// Bump CACHE on every release that changes any file below. A check in tests/run.js
// fails if a shipped file is missing from SHELL.

const CACHE = 'agestrong-v3';

const SHELL = [
  './',
  './styles.css',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './i18n/en.json',
  './data/exercises.json',
  './data/sessions.json',
  './data/environments.json',
  './data/equipment.json',
  './data/poses.json',
  './schemas/exercises.schema.json',
  './schemas/sessions.schema.json',
  './schemas/environments.schema.json',
  './schemas/equipment.schema.json',
  './schemas/poses.schema.json',
  './schemas/records.schema.json',
  './js/app.js',
  './js/i18n.js',
  './js/dom.js',
  './js/figure.js',
  './js/audio.js',
  './js/wakelock.js',
  './js/timer.js',
  './js/units.js',
  './js/engine/session.js',
  './js/engine/fit.js',
  './js/engine/safety.js',
  './js/engine/reasons.js',
  './js/engine/tempo.js',
  './js/engine/compare.js',
  './js/data/db.js',
  './js/data/memdb.js',
  './js/data/stores.js',
  './js/data/records.js',
  './js/data/seed.js',
  './js/data/validate.js',
  './js/data/export.js',
  './js/data/import.js',
  './js/data/store.js',
  './js/sync/hlc.js',
  './js/ui/format.js',
  './js/ui/today.js',
  './js/ui/library.js',
  './js/ui/environments.js',
  './js/ui/session.js',
  './js/ui/summary.js',
  './js/ui/settings.js',
  './js/ui/print.js',
  './js/ui/history.js',
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE).then(c =>
      Promise.all(SHELL.map(u => fetch(u, { cache: 'reload' }).then(r => {
        if (!r.ok) throw new Error(`${u}: ${r.status}`);
        return c.put(u, r);
      })))
    )
  );
  // No skipWaiting here: the page decides when it is safe to switch.
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('agestrong-v') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.includes('/api/')) return;          // Phase 4 sync: never cached

  // Navigations always get the app shell ('./'): Cloudflare Pages redirects
  // /index.html to /, and Safari refuses a redirected answer when opening an
  // installed app (found in Trails).
  if (req.mode === 'navigate') {
    e.respondWith(caches.match('./', { ignoreSearch: true }).then(hit => hit || fetch(req)));
    return;
  }
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(res => {
      if (res && res.ok && url.pathname.startsWith(new URL('./', location).pathname)) {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(req, copy));
      }
      return res;
    }))
  );
});

self.addEventListener('message', e => {
  if (e.data === 'skipWaiting') self.skipWaiting();
});
