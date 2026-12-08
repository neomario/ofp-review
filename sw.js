// Offline-first: serve from cache instantly; when online, refresh the cache in the background
// so the next launch picks up new versions of the app files.
const VERSION = 'ofp-review-v7';
const FILES = ['./', './index.html', './app.js', './engine.js', './fpl.js', './mel.js', './brief1.js', './oceanic.js', './firreport.js', './fir_rules.js', './tools.js', './local-shim.js', './manifest.webmanifest', './logo.svg', './icon-180.png', './icon-192.png', './icon-512.png',
  './pdf.min.js', './pdf.worker.min.js', './pdf-lib.min.js', './tesseract.min.js', './tesseract-worker.min.js',
  './tesseract-core-simd-lstm.wasm.js', './tesseract-core-lstm.wasm.js', './eng.traineddata.b64.txt'];
const LIBS = /(pdf\.min|pdf\.worker\.min|pdf-lib\.min|tesseract[\w.-]*|eng\.traineddata\.b64\.txt)$/;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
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
    const refresh = fetch(e.request, { cache: 'no-cache' }).then(res => { if (res.ok) cache.put(e.request, res.clone()); return res; }).catch(() => null);
    if (hit) {
      if (!LIBS.test(url.pathname)) e.waitUntil(refresh);
      return hit;
    }
    return (await refresh) || (await cache.match('./index.html')) || Response.error();
  })());
});
