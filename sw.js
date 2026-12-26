// Dirtline's service worker: instant repeat visits (see src/swcore.js for what it caches and why).
import { createWorker, CHECK_EVERY } from './src/swcore.js';

const W = createWorker({
  caches, fetch: (r) => fetch(r), scope: self.registration.scope,
  notify: (msg) => self.clients.matchAll({ type: 'window' }).then((cs) => cs.forEach((c) => c.postMessage(msg))),
});
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
// every open renews the saved game behind itself; a page that was open before this worker (its version may be
// the broken one) does so with its first request, but rarely: a long session wakes the worker many times
let woke = true;
self.addEventListener('fetch', (e) => {
  if (e.request.mode === 'navigate' || woke) {
    e.waitUntil(W.renew({ every: e.request.mode === 'navigate' ? CHECK_EVERY : 6 * CHECK_EVERY }).catch(() => {}));
    woke = false;
  }
  const p = W.handle(e.request);
  if (p) e.respondWith(p.catch(() => fetch(e.request)));
});
self.addEventListener('message', (e) => {
  const d = e.data || {};
  if (d.type === 'check') e.waitUntil(W.check(d.urls || [], { force: !!d.force }).then((r) => e.source && e.source.postMessage({ type: 'checked', ...r })));
});
