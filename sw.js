// Service worker di Tavolo Arcano: precache completo, offline vero.
// Alza APP_VERSION a ogni rilascio per sostituire la cache.
const APP_VERSION = '1.11.0';
const CACHE_NAME = `tavolo-arcano-${APP_VERSION}`;

const ASSETS = [
  './',
  './index.html',
  './css/style.css',
  './js/app.js',
  './js/core/rules.js',
  './js/core/state.js',
  './js/core/data.js',
  './js/core/drive.js',
  './manifest.json',
  './icons/icon.svg',
  './data/monsters/v5_low_cr.json',
  './data/monsters/v5_high_cr.json',
  './data/spells/v5_lvl0.json',
  './data/spells/v5_lvl1.json',
  './data/spells/v5_lvl2.json',
  './data/spells/v5_lvl3plus.json',
  './data/reference/magic_items.json',
  './data/reference/conditions.json',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // Tutti gli asset sono essenziali per l'offline: se uno fallisce,
    // l'installazione fallisce e resta attiva la cache precedente.
    // cache:'reload' + versione in query: mai precaricare file vecchi
    // dalla cache HTTP (GitHub Pages li tiene fino a 10 minuti).
    try {
      await Promise.all(ASSETS.map(async (asset) => {
        const response = await fetch(`${asset}?v=${APP_VERSION}`, { cache: 'reload' });
        if (!response.ok) throw new Error(`Precache fallito: ${asset}`);
        await cache.put(asset, response);
      }));
    } catch (error) {
      await caches.delete(CACHE_NAME);
      throw error;
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    // Solo le nostre cache vecchie: sullo stesso dominio vive anche
    // il Libro dei Canti, la sua cache offline non va toccata.
    await Promise.all(names
      .filter((name) => name.startsWith('tavolo-arcano-') && name !== CACHE_NAME)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  // Google Drive e accesso: sempre dalla rete, mai in cache.
  if (new URL(request.url).origin !== self.location.origin) return;
  // Il Libro dei Canti (/canti/) ha il suo service worker: non
  // intercettare né mettere in cache le sue pagine.
  if (new URL(request.url).pathname.includes('/canti/')) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request, { ignoreSearch: true });
    // Solo i file della versione installata, senza riscriverli in
    // sottofondo: la memoria del browser può restituire quelli vecchi.
    if (cached) return cached;
    const response = await fetch(request.url, { cache: 'no-cache' }).then((r) => {
      if (r.ok) cache.put(request, r.clone());
      return r;
    }).catch(() => null);
    if (response) return response;
    if (request.mode === 'navigate') {
      return cache.match('./index.html');
    }
    return new Response('Offline', { status: 503 });
  })());
});
