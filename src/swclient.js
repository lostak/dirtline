// Page side of the service worker (sw.js, src/swcore.js): register it, ask it to check for an update
// once the game is idle (never during a park load: the check is ~50 small requests), and move into an
// update when it's safe: right away on the idle globe, else the next time you go to the globe (`waiting`
// tells the player so, once). A page that comes back after a minute away asks again: phones keep a game
// open for days. The worker also checks by itself behind every open, whatever state the page is in.
// Automated browsers (tests) run without it unless they ask (localStorage 'dirtline.sw' = '1', as
// tests/browser/sw.smoke.mjs and load.smoke.mjs do). Ported from Kickline's src/swclient.js.
export function swSupported(loc = location, nav = navigator, ls = globalThis.localStorage) {
  if (!('serviceWorker' in nav)) return false;
  if (nav.webdriver && !(ls && ls.getItem('dirtline.sw') === '1')) return false;
  return loc.protocol === 'https:' || loc.hostname === 'localhost' || loc.hostname === '127.0.0.1';
}

export const AWAY = 60e3;
export function startSW({ canReload, waiting = () => {}, reload = () => location.reload(), nav = navigator, perf = performance, loc = location, doc = globalThis.document, now = () => Date.now() } = {}) {
  const sw = { pending: false, ready: false, check() {}, atGlobe() {} };
  if (!swSupported(loc, nav)) return sw;
  nav.serviceWorker.register('sw.js', { type: 'module', updateViaCache: 'none' }).then(() => { sw.ready = true; }).catch(() => {});
  const ownUrls = () => [loc.href.split('#')[0], ...perf.getEntriesByType('resource').map((e) => e.name).filter((u) => u.startsWith(loc.origin))];
  let timer = 0, told = false, hiddenAt = 0;
  // ask for a check `ms` from now (calls in the meantime push it back: the game is still busy)
  sw.check = (ms = 3000) => {
    clearTimeout(timer);
    timer = setTimeout(() => nav.serviceWorker.ready.then((reg) => reg.active && reg.active.postMessage({ type: 'check', urls: ownUrls() })).catch(() => {}), ms);
  };
  sw.atGlobe = () => { if (sw.pending && canReload()) { sw.pending = false; reload(); } };
  nav.serviceWorker.addEventListener('message', (e) => {
    const d = e.data || {};
    if (d.type !== 'updated') return;
    sw.pending = true; sw.atGlobe();
    if (sw.pending && !told) { told = true; waiting(); }
  });
  if (doc && doc.addEventListener) doc.addEventListener('visibilitychange', () => {
    if (doc.hidden) hiddenAt = now();
    else if (hiddenAt && now() - hiddenAt >= AWAY) { sw.check(4000); sw.atGlobe(); }
  });
  return sw;
}
