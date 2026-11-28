// Generated into dist/sw.js at build time. Precaches the whole build (app shell, wasm, model) under a version key.
const VERSION = '__VERSION__';
const FILES = __FILES__; // precache; the rest of the build is cached on first use
const CACHE = 'trackin-' + VERSION;
const SCOPE = self.registration.scope;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(SCOPE + f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('trackin-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET' || !r.url.startsWith(SCOPE)) return;
  // ignoreSearch: `?v=<build>`, `?demo`, `?bench` all resolve to the cached page.
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const hit = await c.match(r, { ignoreSearch: true });
    if (hit) return hit;
    try {
      const res = await fetch(r);
      if (res.ok && res.status === 200) c.put(r, res.clone()).catch(() => {}); // lazily cache files not in the precache (e.g. the wasm variant used only by the worker)
      return res;
    } catch (err) {
      if (r.mode === 'navigate') { const idx = await c.match(SCOPE + 'index.html'); if (idx) return idx; }
      throw err;
    }
  }));
});
