// Keeps the game's own files consistent after an update. GitHub Pages lets browsers reuse files for
// 10 minutes, so right after a deploy a visitor could get a new main.js next to an old trails.js
// (and a missing export breaks the page). This worker revalidates the site's code and data on every
// load: unchanged files come back as cheap 304s, changed ones fresh. Map and terrain tiles from
// other hosts are not touched. Offline, it falls back to whatever the browser cached.
const OWN = /\/(src|vendor|data)\/|\/(index\.html)?$|\.webmanifest$/;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || !OWN.test(url.pathname)) return;
  // navigations can't be re-made with options; rebuild them from the URL
  const fresh = req.mode === 'navigate' ? new Request(req.url, { cache: 'no-cache', credentials: 'same-origin' }) : new Request(req, { cache: 'no-cache' });
  e.respondWith(fetch(fresh).catch(() => fetch(req)));
});
