/* LifeVault service worker: share target + network-first caching. Bump VERSION when changing. */
const VERSION = 'lv-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  const keys = await caches.keys();
  await Promise.all(keys.filter((k) => k !== VERSION && k !== 'lv-share').map((k) => caches.delete(k)));
  await self.clients.claim();
})()));
self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method === 'POST' && url.pathname === '/share-target') {
    e.respondWith((async () => {
      try {
        const fd = await req.formData(), files = fd.getAll('files').filter((f) => f && f.size);
        const c = await caches.open('lv-share');
        await Promise.all((await c.keys()).map((k) => c.delete(k)));
        let i = 0;
        for (const f of files) await c.put('/shared/' + i++, new Response(f, { headers: { 'Content-Type': f.type || 'application/octet-stream', 'X-Name': encodeURIComponent(f.name || 'shared') } }));
      } catch (err) { /* fall through to the app */ }
      return Response.redirect('/app?shared=1', 303);
    })());
    return;
  }
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname === '/config.js') return;
  e.respondWith((async () => {
    try {
      const res = await fetch(req);
      if (res && res.ok && res.type === 'basic') { const c = await caches.open(VERSION); c.put(req, res.clone()); }
      return res;
    } catch (err) {
      const hit = await caches.match(req, { ignoreSearch: true });
      if (hit) return hit;
      if (req.mode === 'navigate') { const app = await caches.match('/app'); if (app) return app; }
      throw err;
    }
  })());
});
