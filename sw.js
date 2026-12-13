// Offline-first, one version at a time.
// A new version installs as a whole: every file is downloaded fresh (past the browser and CDN caches) into a new
// cache, and only then replaces the old one. Pages are always served from one complete version, so old and new
// files are never mixed. The library and plans live in IndexedDB and are never touched here.
// Bump VERSION on every change to the app files.
const VERSION = 'ofp-review-v22';
const FILES = ['./', './index.html', './app.js', './engine.js', './fpl.js', './mel.js', './brief1.js', './oceanic.js', './firreport.js', './fir_rules.js', './tools.js', './search.js', './local-shim.js', './manifest.webmanifest', './logo.svg', './icon-180.png', './icon-192.png', './icon-512.png',
  './pdf.min.js', './pdf.worker.min.js', './pdf-lib.min.js', './tesseract.min.js', './tesseract-worker.min.js',
  './tesseract-core-simd-lstm.wasm.js', './tesseract-core-lstm.wasm.js', './eng.traineddata.b64.txt'];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await Promise.all(FILES.map(async f => {
      const res = await fetch(f + (f.includes('?') ? '&' : '?') + 'v=' + VERSION, { cache: 'reload' });
      if (!res.ok) throw new Error(f + ' ' + res.status);       // any failure: keep running the old version
      await cache.put(f, res);
    }));
    await self.skipWaiting();
  })().catch(async err => { await caches.delete(VERSION); throw err; }));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const hit = await cache.match(e.request, { ignoreSearch: true });
    if (hit) return hit;
    if (e.request.mode === 'navigate') {
      const page = await cache.match('./index.html');
      if (page) return page;
    }
    try { return await fetch(e.request); } catch (err) { return Response.error(); }
  })());
});
