// Pack 828 app service worker: keeps the app opening offline. Bump CACHE when you change files.
const CACHE = 'p828-app-v15';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icons/icon-96.png', './icons/icon-192.png', './icons/icon-512.png', './icons/maskable-512.png', './icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // App pages: network first so updates show up, cached copy when offline
  // (skips the browser's 10-minute page cache so a new upload shows up on the next open)
  if (req.mode === 'navigate' || (url.origin === location.origin && url.pathname.endsWith('.html'))) {
    const isApp = url.origin === location.origin && /\/(index\.html)?$/.test(url.pathname);
    e.respondWith(fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }).then(res => {
      if (res.redirected) return Response.redirect(res.url, 302);
      if (isApp && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put('./index.html', copy)); }
      return res;
    }).catch(() => caches.match(isApp ? './index.html' : req).then(hit => hit || caches.match('./index.html'))));
    return;
  }
  // Own files and Google Fonts: cache first, refresh in the background
  if (url.origin === location.origin || /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    e.respondWith(caches.match(req).then(hit => {
      const net = fetch(req).then(res => { if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); } return res; }).catch(() => hit);
      return hit || net;
    }));
  }
  // Everything else (the Apps Script API) goes straight to the network
});

// Phone notifications: the server sends { title, body, tag, link } through Firebase Cloud Messaging
self.addEventListener('push', e => {
  let p = {};
  try { p = e.data ? e.data.json() : {}; } catch (_) { p = { data: { body: e.data ? e.data.text() : '' } }; }
  const d = p.data || (p.notification ? { title: p.notification.title, body: p.notification.body } : p);
  const opts = { body: d.body || '', icon: 'icons/icon-192.png', data: { link: d.link || './' } };
  if (d.tag) { opts.tag = d.tag; opts.renotify = true; }
  e.waitUntil(Promise.all([
    self.registration.showNotification(d.title || 'Pack 828', opts),
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => list.forEach(c => c.postMessage({ type: 'p828-push' })))
  ]));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const link = (e.notification.data && e.notification.data.link) || './';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) if (c.url.indexOf(self.registration.scope) === 0 && 'focus' in c) return c.focus();
    return self.clients.openWindow(link);
  }));
});
