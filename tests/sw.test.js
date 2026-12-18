// Service worker (load speed, Dec 18 2026; ported from Kickline with its tests): repeat visits take the
// game's files and unchanging map tiles from Cache Storage. These pin what is cached, for how long, and
// that an update swaps the whole snapshot at once (never a mix of old and new modules).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorker, tileRule, isOwn, appKey, APP, TILES, MAX_TILES } from '../src/swcore.js';

const SCOPE = 'https://lostak.github.io/dirtline/';
// a minimal Cache Storage: keys in insertion order, responses stored as bytes + headers
function fakeCaches() {
  const stores = new Map();
  const open = async (name) => {
    if (!stores.has(name)) {
      const m = new Map();
      stores.set(name, {
        m,
        async match(k) { const e = m.get(typeof k === 'string' ? k : k.url); return e ? new Response(e.body, { status: 200, headers: e.headers }) : undefined; },
        async put(k, r) { const url = typeof k === 'string' ? k : k.url; m.delete(url); m.set(url, { body: new Uint8Array(await r.arrayBuffer()), headers: [...r.headers] }); },
        async keys() { return [...m.keys()].map((url) => ({ url })); },
        async delete(k) { return m.delete(typeof k === 'string' ? k : k.url); },
      });
    }
    return stores.get(name);
  };
  return { open, stores };
}
// a server: path -> { body, etag, cc }; records every request
function fakeServer(files) {
  const log = [];
  const fetch = async (req) => {
    const url = typeof req === 'string' ? req : req.url;
    log.push({ url, cache: req.cache });
    if (fetch.offline) throw new TypeError('Failed to fetch');
    const f = files[url];
    if (!f) return new Response('nope', { status: 404 });
    const h = { 'content-type': 'text/plain' };
    if (f.etag) h.etag = f.etag;
    if (f.cc) h['cache-control'] = f.cc;
    return new Response(f.body, { status: 200, headers: h });
  };
  return { fetch, log };
}
const get = (url) => new Request(url);
const text = async (p) => (await p).text();

test('rules: which hosts are kept, and for how long', () => {
  assert.deepEqual(tileRule('https://tiles.openfreemap.org/planet/20261214_190122_pt/14/2808/6542.pbf'), { ttl: Infinity });
  assert.deepEqual(tileRule('https://tiles.openfreemap.org/planet'), { swr: true });
  assert.deepEqual(tileRule('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/15/5241/12663.png'), { ttl: Infinity });
  assert.equal(tileRule('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/19/1/2').ttl, 86400e3);
  assert.deepEqual(tileRule('https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2020_3857/default/g/14/5549/2596.jpg'), { ttl: Infinity });
  for (const u of ['https://overpass-api.de/api/interpreter', 'https://ybraimhrfirdwvvqgnan.supabase.co/rest/v1/x', 'https://nominatim.openstreetmap.org/search?q=x', 'https://s3.amazonaws.com/other-bucket/x', 'https://elevation.nationalmap.gov/arcgis/x']) assert.equal(tileRule(u), null, u);
  assert.ok(isOwn(SCOPE + 'src/main.js', SCOPE) && isOwn(SCOPE, SCOPE) && isOwn(SCOPE + 'data/spots/whistler.json', SCOPE));
  assert.ok(!isOwn(SCOPE + 'sw.js', SCOPE) && !isOwn('https://lostak.github.io/other/x.js', SCOPE));
  assert.equal(appKey(SCOPE + '?code=abc', SCOPE), SCOPE + 'index.html', 'the start page, with or without a query, is one entry');
  assert.equal(appKey(SCOPE + 'src/main.js?v=2', SCOPE), SCOPE + 'src/main.js');
});

test('game files: the first visit fetches fresh from the server and keeps them; the next is served with no network at all', async () => {
  const S = fakeServer({ [SCOPE + 'index.html']: { body: '<html>v1', etag: 'a' }, [SCOPE + 'src/main.js']: { body: 'main v1', etag: 'b' } });
  const W = createWorker({ caches: fakeCaches(), fetch: S.fetch, scope: SCOPE });
  assert.equal(await text(W.handle(get(SCOPE))), '<html>v1');
  assert.equal(await text(W.handle(get(SCOPE + 'src/main.js'))), 'main v1');
  assert.deepEqual(S.log.map((l) => l.cache), ['no-cache', 'no-cache'], 'first fetch skips a possibly stale HTTP-cache copy');
  S.fetch.offline = true;
  assert.equal(await text(W.handle(get(SCOPE + '?code=xyz'))), '<html>v1');
  assert.equal(await text(W.handle(get(SCOPE + 'src/main.js'))), 'main v1');
  assert.equal(S.log.length, 2, 'repeat visit: zero requests');
  assert.equal(W.handle(new Request('https://overpass-api.de/api/interpreter', { method: 'POST', body: 'x' })), null, 'Overpass left to the browser');
  assert.equal(W.handle(get('https://ybraimhrfirdwvvqgnan.supabase.co/rest/v1/x')), null);
});

test('update check: nothing changed means nothing swapped; a changed module and its new import arrive together, then the page is told', async () => {
  const files = { [SCOPE + 'index.html']: { body: 'i1', etag: 'i1' }, [SCOPE + 'src/main.js']: { body: 'm1', etag: 'm1' }, [SCOPE + 'src/a.js']: { body: 'a1', etag: 'a1' } };
  const S = fakeServer(files), C = fakeCaches(), msgs = [];
  let t = 0;
  const W = createWorker({ caches: C, fetch: S.fetch, scope: SCOPE, now: () => t, notify: (m) => msgs.push(m) });
  for (const p of ['', 'src/main.js', 'src/a.js']) await W.handle(get(SCOPE + p));
  let r = await W.check([SCOPE, SCOPE + 'src/main.js', SCOPE + 'src/a.js']);
  assert.deepEqual(r.changed, []); assert.deepEqual(msgs, []);
  // a deploy: main.js changes and imports a new module
  files[SCOPE + 'src/main.js'] = { body: 'm2', etag: 'm2' }; files[SCOPE + 'src/b.js'] = { body: 'b1', etag: 'b1' };
  t += 60e3;
  r = await W.check([SCOPE + 'src/b.js']);
  assert.equal(r.skipped, true, 'at most one check every 5 minutes');
  t += 5 * 60e3;
  r = await W.check([SCOPE + 'src/b.js']);
  assert.deepEqual(r.changed, [SCOPE + 'src/main.js']);
  assert.deepEqual(r.added, [SCOPE + 'src/b.js']);
  assert.deepEqual(msgs, [{ type: 'updated', changed: [SCOPE + 'src/main.js'] }]);
  S.fetch.offline = true;
  assert.equal(await text(W.handle(get(SCOPE + 'src/main.js'))), 'm2');
  assert.equal(await text(W.handle(get(SCOPE + 'src/b.js'))), 'b1');
  assert.equal(await text(W.handle(get(SCOPE + 'src/a.js'))), 'a1');
});

test('update check: if any file fails to come back, nothing is swapped (no half-updated game)', async () => {
  const files = { [SCOPE + 'src/main.js']: { body: 'm1', etag: 'm1' }, [SCOPE + 'src/a.js']: { body: 'a1', etag: 'a1' } };
  const S = fakeServer(files), C = fakeCaches();
  const W = createWorker({ caches: C, fetch: S.fetch, scope: SCOPE, now: () => 0 });
  for (const p of ['src/main.js', 'src/a.js']) await W.handle(get(SCOPE + p));
  files[SCOPE + 'src/main.js'] = { body: 'm2', etag: 'm2' }; files[SCOPE + 'src/a.js'] = { body: 'a2', etag: 'a2' };
  const real = S.fetch;
  const W2 = createWorker({ caches: C, fetch: async (req) => { if (req.url.endsWith('a.js')) throw new TypeError('offline'); return real(req); }, scope: SCOPE, now: () => 1e9 });
  const r = await W2.check([], { force: true });
  assert.deepEqual(r.changed, []);
  assert.equal(await text(W2.handle(get(SCOPE + 'src/main.js'))), 'm1', 'old main.js kept with the old a.js');
});

test('files without an ETag are compared by their bytes', async () => {
  const files = { [SCOPE + 'data/spots/whistler.json']: { body: '{"v":1}' } };
  const S = fakeServer(files), W = createWorker({ caches: fakeCaches(), fetch: S.fetch, scope: SCOPE, now: () => 0 });
  await W.handle(get(SCOPE + 'data/spots/whistler.json'));
  assert.deepEqual((await W.check([], { force: true })).changed, []);
  files[SCOPE + 'data/spots/whistler.json'] = { body: '{"v":2}' };
  assert.deepEqual((await W.check([], { force: true })).changed, [SCOPE + 'data/spots/whistler.json']);
});

test('map tiles: unchanging ones are kept for good, Esri photos for their max-age, failures and 404s are never kept', async () => {
  const OFM = 'https://tiles.openfreemap.org/planet/20261214_190122_pt/14/2808/6542.pbf';
  const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/19/100/200';
  const GONE = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/15/1/1.png';
  const S = fakeServer({ [OFM]: { body: 'pbf' }, [ESRI]: { body: 'jpg1', cc: 'max-age=86400' } });
  let t = 0;
  const W = createWorker({ caches: fakeCaches(), fetch: S.fetch, scope: SCOPE, now: () => t });
  await W.handle(get(OFM)); await W.handle(get(ESRI));
  assert.equal((await W.handle(get(GONE))).status, 404);
  t += 3 * 86400e3;
  S.log.length = 0;
  assert.equal(await text(W.handle(get(OFM))), 'pbf');
  assert.equal(S.log.length, 0, 'vector tile from the cache, days later');
  assert.equal(await text(W.handle(get(ESRI))), 'jpg1');
  assert.equal(S.log.length, 1, 'photo older than its max-age asked again');
  t += 3600e3; S.log.length = 0;
  await W.handle(get(ESRI)); assert.equal(S.log.length, 0, 'fresh photo from the cache');
  await W.handle(get(GONE)); assert.equal(S.log.length, 1, '404 not kept');
  // offline with a stale photo: the stale one beats nothing
  S.fetch.offline = true; t += 5 * 86400e3;
  assert.equal(await text(W.handle(get(ESRI))), 'jpg1');
});

test('the TileJSON answers from the cache at once and refreshes behind', async () => {
  const TJ = 'https://tiles.openfreemap.org/planet';
  const files = { [TJ]: { body: 'v1' } };
  const S = fakeServer(files), W = createWorker({ caches: fakeCaches(), fetch: S.fetch, scope: SCOPE, now: () => 0 });
  assert.equal(await text(W.handle(get(TJ))), 'v1');
  files[TJ] = { body: 'v2' };
  assert.equal(await text(W.handle(get(TJ))), 'v1', 'cached answer, no wait');
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(await text(W.handle(get(TJ))), 'v2', 'refreshed behind');
});

test('the tile cache is trimmed to its size, oldest first', async () => {
  const C = fakeCaches(), files = {};
  const url = (i) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/15/${i}/1.png`;
  for (let i = 0; i < MAX_TILES + 50; i++) files[url(i)] = { body: 'x' };
  const S = fakeServer(files), W = createWorker({ caches: C, fetch: S.fetch, scope: SCOPE });
  const c = await C.open(TILES);
  // fill straight into the store (fast), then one trim pass
  for (let i = 0; i < MAX_TILES + 50; i++) c.m.set(url(i), { body: new Uint8Array(1), headers: [] });
  await W.trim();
  assert.equal(c.m.size, MAX_TILES);
  assert.ok(!c.m.has(url(0)) && !c.m.has(url(49)) && c.m.has(url(50)) && c.m.has(url(MAX_TILES + 49)));
  assert.notEqual(APP, TILES);
});

test('the page registers the worker on https and localhost, and automated test browsers only when they ask', async () => {
  const { swSupported } = await import('../src/swclient.js');
  const nav = (o = {}) => ({ serviceWorker: {}, ...o });
  const ls = (v) => ({ getItem: () => v });
  assert.equal(swSupported({ protocol: 'https:', hostname: 'lostak.github.io' }, nav(), ls(null)), true);
  assert.equal(swSupported({ protocol: 'http:', hostname: 'example.com' }, nav(), ls(null)), false, 'plain http elsewhere: no');
  assert.equal(swSupported({ protocol: 'https:', hostname: 'lostak.github.io' }, {}, ls(null)), false, 'no worker support');
  assert.equal(swSupported({ protocol: 'http:', hostname: '127.0.0.1' }, nav({ webdriver: true }), ls(null)), false, 'test browser');
  assert.equal(swSupported({ protocol: 'http:', hostname: '127.0.0.1' }, nav({ webdriver: true }), ls('1')), true, 'test browser that asks');
});

test('the page moves into an update only when it may reload (on the globe, nothing open), and asks for checks once idle', async () => {
  const { startSW } = await import('../src/swclient.js');
  let onMsg = null, reloads = 0, can = false, posted = [];
  const reg = { active: { postMessage: (m) => posted.push(m) } };
  const nav = { serviceWorker: { register: async () => reg, ready: Promise.resolve(reg), addEventListener: (k, f) => { onMsg = f; } } };
  const loc = { protocol: 'https:', hostname: 'lostak.github.io', href: 'https://lostak.github.io/dirtline/#x', origin: 'https://lostak.github.io' };
  const perf = { getEntriesByType: () => [{ name: 'https://lostak.github.io/dirtline/src/main.js' }, { name: 'https://s3.amazonaws.com/x.png' }] };
  const sw = startSW({ canReload: () => can, reload: () => reloads++, nav, perf, loc });
  onMsg({ data: { type: 'updated', changed: ['x'] } });
  assert.equal(reloads, 0, 'riding: no reload');
  can = true; sw.atGlobe();
  assert.equal(reloads, 1, 'on the idle globe: reload into the update');
  sw.atGlobe(); assert.equal(reloads, 1, 'once');
  sw.check(5); sw.check(5);
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(posted.length, 1, 'repeated asks fold into one check');
  assert.deepEqual(posted[0].urls, ['https://lostak.github.io/dirtline/', 'https://lostak.github.io/dirtline/src/main.js'], 'only the site\'s own files');
});
