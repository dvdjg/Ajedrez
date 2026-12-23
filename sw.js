/**
 * @file sw.js
 * @summary Service worker que precarga la app y sirve respuestas offline.
 * @requires Navegador con Service Worker, HTTPS o localhost y offline-assets.json.
 * @usedBy App.registerOfflineWorker y la PWA instalada.
 * @see docs/REFERENCIA_CODIGO.md y docs/APK.md
 */

const CACHE_NAME = 'ajedrez-offline-v48';
const PIPER_CACHE = 'ajedrez-piper-voices-v1';
const ASSET_LIST = 'offline-assets.json';

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    try {
      const response = await fetch(ASSET_LIST, { cache: 'no-store' });
      if (!response.ok) throw new Error(`No se pudo leer ${ASSET_LIST}`);
      const manifest = await response.json();
      const assets = Array.isArray(manifest.assets) ? manifest.assets : [];
      await cache.addAll([ASSET_LIST, ...assets]);
    } catch {
      await cache.addAll(['./', 'index.html']);
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith('ajedrez-offline-') && key !== CACHE_NAME).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    // Los modelos Piper pueden vivir en un CDN externo (GitHub Pages/R2). Se cachean
    // aparte para que la voz siga disponible sin red tras descargarla desde Ajustes.
    if (/\.onnx(?:\.json)?$/.test(url.pathname)) {
      event.respondWith((async () => {
        const cache = await caches.open(PIPER_CACHE);
        const cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response.ok) cache.put(request, response.clone());
        return response;
      })().catch(() => Response.error()));
    }
    return;
  }
  if (url.pathname.includes('/api/') || url.pathname.endsWith('/ws')) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request, { cache: 'no-store' });
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          cache.put(request, response.clone());
        }
        return response;
      } catch {
        const cache = await caches.open(CACHE_NAME);
        return (await cache.match(request)) ?? (await cache.match('index.html')) ?? Response.error();
      }
    })());
    return;
  }

  const mutable = /\.(?:html|js|css|webmanifest|json)$/.test(url.pathname);
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request);
    if (!mutable && cached) return cached;
    try {
      const response = await fetch(request, { cache: 'no-cache' });
      if (response.ok && response.type === 'basic') cache.put(request, response.clone());
      return response;
    } catch {
      return cached ?? Response.error();
    }
  })());
});
