/* Cunga Stock Enterprise service worker.
 * Caches the app shell (HTML, JS, CSS, icons, logo) so the app opens offline. Business data (Supabase API) is never
 * cached here: the app keeps the last answers of key screens on the device itself and shows
 * "Offline — showing data from 10:42" (src/shared/hooks/useCachedQuery.ts); POS sales made offline are queued.
 */
const VERSION = 'v1';
const SHELL = `cse-shell-${VERSION}`;
const ASSETS = `cse-assets-${VERSION}`;
const PRECACHE = ['/', '/index.html', '/site.webmanifest', '/icon-192.png', '/icon-512.png', '/brand/cunga-mark.png',
  '/brand/cunga-stock-wordmark.png', '/favicon.ico'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(SHELL).then(c => c.addAll(PRECACHE)));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keep = [SHELL, ASSETS];
    for (const key of await caches.keys()) if (!keep.includes(key)) await caches.delete(key);
    await self.clients.claim();
  })());
});

// The page asks the waiting worker to take over when the user taps "Update"
self.addEventListener('message', event => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Supabase API, fonts… go straight to the network

  // Pages: network first so a new version shows up; offline → the cached app shell
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const res = await fetch(req);
        const cache = await caches.open(SHELL);
        cache.put('/index.html', res.clone());
        return res;
      } catch {
        return (await caches.match('/index.html')) || (await caches.match('/')) || Response.error();
      }
    })());
    return;
  }

  // Built files have a hash in their name, so a cached copy is always right
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith((async () => {
      const cache = await caches.open(ASSETS);
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone());
      return res;
    })());
    return;
  }

  // Icons, logo, manifest: cached copy first, refreshed in the background
  event.respondWith((async () => {
    const cache = await caches.open(SHELL);
    const hit = await cache.match(req);
    const refresh = fetch(req).then(res => { if (res.ok) cache.put(req, res.clone()); return res; }).catch(() => hit);
    return hit || refresh;
  })());
});

// Tap on a notification → open the app on that page (ready for push notifications later)
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/home', self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of windows) {
      if (new URL(w.url).origin === self.location.origin) { await w.focus(); return w.navigate(url); }
    }
    return self.clients.openWindow(url);
  })());
});
