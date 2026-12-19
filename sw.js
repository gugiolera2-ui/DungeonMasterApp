// Service worker: precarica app e database, poi serve tutto dalla cache
// (cache-first) aggiornando in background. Per pubblicare una nuova
// versione basta aumentare APP_VERSION: la vecchia cache viene rimossa.

const APP_VERSION = '3.0.0';
const CACHE_NAME = `dm-assistant-v${APP_VERSION}`;

const ASSETS = [
  './',
  './index.html',
  './css/style.css',
  './js/app.js',
  './js/core/rules.js',
  './js/core/state.js',
  './js/core/data.js',
  './manifest.json',
  './icons/icon.svg',
  './data/monsters/v35_low_cr.json',
  './data/monsters/v35_high_cr.json',
  './data/monsters/v5_low_cr.json',
  './data/monsters/v5_high_cr.json',
  './data/spells/v35_lvl0.json',
  './data/spells/v35_lvl1.json',
  './data/spells/v35_lvl2.json',
  './data/spells/v35_lvl3plus.json',
  './data/spells/v5_lvl0.json',
  './data/spells/v5_lvl1.json',
  './data/spells/v5_lvl2.json',
  './data/spells/v5_lvl3plus.json',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      // Un asset mancante non deve bloccare l'installazione degli altri.
      .then((cache) => Promise.allSettled(ASSETS.map((asset) => cache.add(asset))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(
        names.filter((name) => name !== CACHE_NAME).map((name) => caches.delete(name)),
      ))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;

  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached
          ?? (request.mode === 'navigate'
            ? caches.match('./index.html')
            : new Response('Non disponibile offline', { status: 503 })));
      // Dalla cache subito (anche offline), rete in background per aggiornare.
      return cached ?? network;
    }),
  );
});
