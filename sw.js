// Dirtline's service worker: instant repeat visits (see src/swcore.js for what it caches and why).
import { createWorker } from './src/swcore.js';

const W = createWorker({
  caches, fetch: (r) => fetch(r), scope: self.registration.scope,
  notify: (msg) => self.clients.matchAll({ type: 'window' }).then((cs) => cs.forEach((c) => c.postMessage(msg))),
});
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const p = W.handle(e.request);
  if (p) e.respondWith(p.catch(() => fetch(e.request)));
});
self.addEventListener('message', (e) => {
  const d = e.data || {};
  if (d.type === 'check') e.waitUntil(W.check(d.urls || [], { force: !!d.force }).then((r) => e.source && e.source.postMessage({ type: 'checked', ...r })));
});
