// Service worker logic (sw.js runs it; pure enough to test in node with fake caches and fetch).
//
// Ported from Kickline's src/swcore.js (Dec 18 2026); keep the two in step.
// Load speed (Dec 18 2026): a repeat visit shouldn't wait on the network for anything it already has.
// - The game's own files are served from a snapshot in Cache Storage, so the page and its ~50 modules
//   start instantly, even offline. After the game is up, the page asks for a check: every file is
//   revalidated (conditional requests, cheap 304s), and if any changed, the new versions replace the
//   old ones together, so a visit never mixes old and new modules (the reason sw.js first existed: Pages'
//   10-minute max-age once mixed a new main.js with an old trails.js). The page reloads into the update
//   when it's safe (on the globe, nothing open) or gets it next time. Baked park data (data/trails) is a
//   game file too: a weekly re-bake reaches riders through the same check.
// - Map data that never changes for a URL is kept: OpenFreeMap tiles (versioned paths), AWS
//   Terrarium elevation (2017 data), the Sentinel-2 2020 mosaic, web fonts. Esri imagery is kept for its
//   own max-age (a day).
//   The OpenFreeMap TileJSON answers from the cache at once and refreshes behind.
// - The worker renews the snapshot by itself behind every open too (Dec 26 2026). Before, only the game
//   page asked, once a map was up: a saved version that broke while starting would have stayed on that
//   phone for good, because nothing was left to ask for the repaired one.
// - Everything else (Overpass, Supabase, search) goes to the network untouched.
export const APP = 'dirtline-app-v1';
export const TILES = 'dirtline-tiles-v1';
export const MAX_TILES = 6000;                 // ~150 MB at ~25 kB a tile
export const CHECK_EVERY = 5 * 60 * 1000;      // revalidate the app at most every 5 min
export const META = 'dirtline-meta-v1';             // when the last whole check was (a worker is stopped after ~30 s idle)
export const OPEN_WAIT = 20e3;                 // the worker's own check waits for the game to start first...
export const QUIET = 3e3;                      // ...and for a moment with nothing being loaded
const TRIES = 3;                               // a file that doesn't come back is asked for this often

const DAY = 86400e3;
// how a cross-origin URL is cached: ttl in ms (Infinity = never changes), swr = answer cached, refresh behind
export function tileRule(url) {
  const u = new URL(url);
  if (u.host === 'tiles.openfreemap.org') return /^\/planet\/[^/]+\/\d+\/\d+\/\d+\.pbf$/.test(u.pathname) ? { ttl: Infinity } : u.pathname === '/planet' ? { swr: true } : null;
  if (u.host === 's3.amazonaws.com' && u.pathname.startsWith('/elevation-tiles-prod/')) return { ttl: Infinity };
  if (u.host === 'server.arcgisonline.com' && u.pathname.includes('/tile/')) return { ttl: DAY, maxAge: true };
  if (u.host === 'tiles.maps.eox.at' && u.pathname.includes('/s2cloudless-2020_3857/')) return { ttl: Infinity };
  if (u.host === 'fonts.gstatic.com') return { ttl: Infinity };
  if (u.host === 'fonts.googleapis.com') return { swr: true };
  return null;
}

// the site's own files (anything under the worker's scope but the worker itself)
export function isOwn(url, scope) {
  if (!url.startsWith(scope)) return false;
  const p = url.slice(scope.length).split(/[?#]/)[0];
  return p !== 'sw.js';
}
// one cache key per file: the start page under its index.html name, no query strings
export function appKey(url, scope) {
  const p = url.slice(scope.length).split(/[?#]/)[0];
  return scope + (p === '' ? 'index.html' : p);
}

const cacheable = (r) => r && r.ok && r.status === 200 && r.type !== 'opaque' && r.type !== 'opaqueredirect';
function maxAgeOf(r) { const m = /max-age=(\d+)/.exec(r.headers.get('cache-control') || ''); return m ? Number(m[1]) * 1000 : null; }
// when a stored tile was fetched (we stamp it, Date headers can be missing or cached upstream)
const STAMP = 'x-dirtline-cached';
async function stamped(r, now) {
  const h = new Headers(r.headers); h.set(STAMP, String(now));
  return new Response(await r.blob(), { status: r.status, statusText: r.statusText, headers: h });
}

export function createWorker({ caches, fetch, scope, now = () => Date.now(), notify = () => {}, wait = (ms) => new Promise((ok) => setTimeout(ok, ms)) }) {
  let puts = 0, lastCheck = null, lastAsk = -Infinity, checking = null, renewing = null;
  const stampKey = scope + '__checked';
  async function checkedAt() {
    if (lastCheck === null) { const r = await (await caches.open(META)).match(stampKey); lastCheck = r ? Number(await r.text()) || 0 : -Infinity; }
    return lastCheck;
  }

  async function trim() {
    const c = await caches.open(TILES), keys = await c.keys();
    for (let i = 0; i < keys.length - MAX_TILES; i++) await c.delete(keys[i]);   // oldest first
  }

  async function appFile(req) {
    const key = appKey(req.url, scope), c = await caches.open(APP);
    const hit = await c.match(key);
    if (hit) return hit;
    // first time: straight from the server (not a possibly older HTTP-cache copy), and keep it
    const r = await fetch(new Request(key, { cache: 'no-cache', credentials: 'same-origin' }));
    if (cacheable(r)) await c.put(key, r.clone());
    return r;
  }

  async function tile(req, rule) {
    const c = await caches.open(TILES);
    const hit = await c.match(req.url);
    const t = now();
    if (hit) {
      const at = Number(hit.headers.get(STAMP)) || 0;
      const ttl = rule.maxAge ? Math.max(rule.ttl, maxAgeOf(hit) || 0) : rule.ttl;
      if (rule.swr) {
        fetch(req).then(async (r) => { if (cacheable(r)) await c.put(req.url, await stamped(r, now())); }).catch(() => {});
        return hit;
      }
      if (t - at < ttl) return hit;
    }
    let r;
    try { r = await fetch(req); } catch (e) { if (hit) return hit; throw e; }    // offline: a stale tile beats none
    if (cacheable(r)) {
      await c.put(req.url, await stamped(r.clone(), t));
      if (++puts % 100 === 0) trim().catch(() => {});
    }
    return r;
  }

  // what the fetch event does: a Response promise, or null to leave the request to the browser
  function handle(req) {
    if (req.method !== 'GET') return null;
    lastAsk = now();
    if (isOwn(req.url, scope)) return appFile(req);
    const rule = tileRule(req.url);
    return rule ? tile(req, rule) : null;
  }

  // one file from the server; a dropped connection or a server error gets another try
  async function again(k) {
    for (let i = 1; ; i++) {
      try {
        const r = await fetch(new Request(k, { cache: 'no-cache', credentials: 'same-origin' }));
        if (r.status < 500 || i >= TRIES) return r;
      } catch (e) { if (i >= TRIES) throw e; }
      await wait(1000 * i);
    }
  }

  // the worker's own check, started by the open itself (sw.js): after the game had time to start, in a
  // moment when nothing is being loaded. It needs nothing from the page, so a broken saved version heals.
  function renew({ every = CHECK_EVERY } = {}) {
    renewing = renewing || (async () => {
      await wait(OPEN_WAIT);
      for (let i = 0; i < 12 && now() - lastAsk < QUIET; i++) await wait(5e3);
      let r = await check([], { every });
      if (r.failed) { await wait(60e3); r = await check([], { every }); }
      return r;
    })().finally(() => { renewing = null; });
    return renewing;
  }

  // revalidate the snapshot (plus the files the page says it used); swap in changes all at once
  async function check(pageUrls = [], { force = false, every = CHECK_EVERY } = {}) {
    if (checking) return checking;
    if (!force && now() - await checkedAt() < every) return { changed: [], skipped: true };
    if (checking) return checking;                                   // another ask got here while we looked
    checking = (async () => {
      const c = await caches.open(APP);
      const keys = new Set((await c.keys()).map((r) => r.url));
      for (const u of pageUrls) if (isOwn(u, scope)) keys.add(appKey(u, scope));
      const fresh = [];
      let failed = false;
      await Promise.all([...keys].map(async (k) => {
        try {
          const r = await again(k);
          const old = await c.match(k);
          if (!cacheable(r)) { if (old && r.status !== 404) failed = true; return; }   // a 404 is a file that's gone
          if (old && (await same(old, r))) return;
          fresh.push([k, r, !!old]);
        } catch { failed = true; }
      }));
      // a file that didn't come back (offline, server error): keep the whole old snapshot
      if (failed) return { changed: [], added: [], failed: true };
      // puts only after every file came back: the snapshot changes in one go
      for (const [k, r] of fresh) await c.put(k, r);
      // only a check that went through counts: after a failed one the next ask tries again
      lastCheck = now(); await (await caches.open(META)).put(stampKey, new Response(String(lastCheck)));
      const changed = fresh.filter((f) => f[2]).map((f) => f[0]).sort();
      if (changed.length) notify({ type: 'updated', changed });
      return { changed, added: fresh.filter((f) => !f[2]).map((f) => f[0]).sort() };
    })();
    try { return await checking; } finally { checking = null; }
  }

  return { handle, check, renew, trim };
}

// two responses carry the same file: same ETag when both have one, else the same bytes
async function same(a, b) {
  const ea = a.headers.get('etag'), eb = b.headers.get('etag');
  if (ea && eb) return ea === eb;
  const [x, y] = await Promise.all([a.clone().arrayBuffer(), b.clone().arrayBuffer()]);
  if (x.byteLength !== y.byteLength) return false;
  const u = new Uint8Array(x), v = new Uint8Array(y);
  for (let i = 0; i < u.length; i++) if (u[i] !== v[i]) return false;
  return true;
}
