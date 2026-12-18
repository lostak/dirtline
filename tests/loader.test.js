// loader.js: the tile queue in front of the worker, fetch with a hard timeout, Overpass with mirrors, and place
// search. All offline: fetch is stubbed, the queue's run() is replaced where the browser would draw.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Loader, fetchTimeout, overpass, searchPlace, tileUrl, TERRAIN_URL, IMAGERY } from '../src/loader.js';
import { encodeRGB, terrariumRGB } from './pngenc.js';

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });
async function withFetch(handler, fn) {
  const real = globalThis.fetch, calls = [];
  globalThis.fetch = async (url, opts = {}) => { calls.push({ url: String(url), opts }); return handler(String(url), opts, calls.length); };
  try { return await fn(calls); } finally { globalThis.fetch = real; }
}
const MIRRORS = ['overpass-api.de', 'overpass.private.coffee', 'overpass.kumi.systems', 'maps.mail.ru'];
const host = (u) => MIRRORS.find((m) => u.includes(m));
const queryOf = (opts) => decodeURIComponent(String(opts.body).replace(/^data=/, ''));

test('tileUrl fills z/x/y in any order the template uses', () => {
  assert.equal(tileUrl(TERRAIN_URL, 12, 654, 1402), 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/12/654/1402.png');
  assert.equal(tileUrl(IMAGERY.esri.url, 15, 5000, 11000), 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/15/11000/5000');
  assert.equal(tileUrl(IMAGERY.s2.url, 9, 1, 2), 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2020_3857/default/g/9/2/1.jpg');
  assert.ok(IMAGERY.s2.max < IMAGERY.esri.max);
});

// ---------- the queue ----------

function queue(parallel) {
  const L = new Loader({ parallel });
  assert.equal(L.worker, null, 'no Worker/OffscreenCanvas in Node: main-thread mode');
  const started = [], gates = new Map();
  L.run = (job) => { started.push(job.name); return new Promise((res) => gates.set(job.name, () => res({ ok: true, name: job.name }))); };
  const finish = async (name) => { gates.get(name)(); await new Promise((r) => setImmediate(r)); };
  return { L, started, finish };
}

test('Loader: never more than `parallel` jobs at once, lowest priority number first', async () => {
  const { L, started, finish } = queue(2);
  const ps = ['c', 'a', 'd', 'b', 'e'].map((name) => L.request({ name, priority: { a: 1, b: 2, c: 3, d: 4, e: 5 }[name] }));
  // c and a start straight away (the queue was empty when each arrived); then the rest by priority
  assert.deepEqual(started, ['c', 'a']);
  assert.equal(L.active, 2);
  await finish('a');
  assert.deepEqual(started, ['c', 'a', 'b']);
  await finish('c');
  assert.deepEqual(started, ['c', 'a', 'b', 'd']);
  await finish('b'); await finish('d'); await finish('e');
  assert.deepEqual(started, ['c', 'a', 'b', 'd', 'e']);
  assert.deepEqual((await Promise.all(ps)).map((r) => r.name), ['c', 'a', 'd', 'b', 'e'], 'each promise gets its own job\'s reply');
  assert.equal(L.active, 0);
});

test('Loader: a job nobody wants any more resolves as cancelled without running', async () => {
  const { L, started, finish } = queue(1);
  let want = true;
  L.request({ name: 'busy', priority: 0 });
  const stale = L.request({ name: 'stale', priority: 1, stillWanted: () => want });
  const next = L.request({ name: 'next', priority: 2, stillWanted: () => true });
  want = false;                                   // the camera moved on before the tile's turn
  await finish('busy');
  assert.deepEqual(await stale, { ok: false, cancelled: true });
  assert.deepEqual(started, ['busy', 'next']);
  await finish('next');
  assert.equal((await next).name, 'next');
});

test('Loader: reprioritize reorders what is still waiting', async () => {
  const { L, started, finish } = queue(1);
  L.request({ name: 'busy', priority: 0 });
  for (const [name, d] of [['far', 900], ['mid', 400], ['near', 50]]) L.request({ name, priority: d, dist: d });
  L.reprioritize((job) => -job.dist);              // e.g. flying away: far tiles first now
  for (const n of ['busy', 'far', 'mid']) await finish(n);
  assert.deepEqual(started, ['busy', 'far', 'mid', 'near']);
  await finish('near');
});

test('Loader: urgent jobs (the heights the loading screen waits on) and worker meshes skip the queue', async () => {
  const { L, started, finish } = queue(1);
  L.request({ name: 'img1', kind: 'image', priority: 5 });
  L.request({ name: 'img2', kind: 'image', priority: 5 });
  const h = L.request({ name: 'h', kind: 'height', priority: 10, urgent: true });
  assert.deepEqual(started, ['img1', 'h'], 'urgent starts at once although the only slot is busy');
  assert.equal(L.active, 1, 'and takes no slot');
  L.worker = {};                                   // a mesh is CPU work in the worker: no download slot either
  L.request({ name: 'mesh', kind: 'mesh', priority: -1 });
  assert.deepEqual(started, ['img1', 'h', 'mesh']);
  L.worker = null;
  L.request({ name: 'mesh2', kind: 'mesh', priority: -1 });   // no worker: meshes queue like anything else
  assert.deepEqual(started, ['img1', 'h', 'mesh']);
  await finish('h'); assert.equal((await h).name, 'h');
  await finish('img1');
  assert.deepEqual(started, ['img1', 'h', 'mesh', 'mesh2'], 'then the queue by priority');
  await finish('mesh2'); await finish('img2');
  assert.deepEqual(started, ['img1', 'h', 'mesh', 'mesh2', 'img2']);
});

test('Loader main thread: a Terrarium tile decodes to heights (ramp kept exact inside the tile)', async () => {
  // 500 m + 0.5 m per pixel east + 0.25 m per pixel south
  const png = encodeRGB(256, 256, (x, y) => terrariumRGB(500 + 0.5 * x + 0.25 * y));
  const L = new Loader();
  await withFetch(() => new Response(png), async (calls) => {
    const r = await L.run({ kind: 'height', url: 'https://tiles.test/t/1/2/3.png', priority: 0 });
    assert.equal(r.ok, true);
    assert.equal(r.heights.length, 256 * 256);
    for (const [x, y] of [[1, 1], [100, 37], [254, 254], [128, 200]]) assert.ok(Math.abs(r.heights[y * 256 + x] - (500 + 0.5 * x + 0.25 * y)) < 1e-3, `${x},${y}: ${r.heights[y * 256 + x]}`);
    assert.equal(calls[0].opts.mode, 'cors');
    assert.ok(calls[0].opts.signal instanceof AbortSignal);
  });
});

test('Loader main thread: failures resolve as { ok: false } instead of throwing', async () => {
  const L = new Loader();
  // the decoder fails and there is no canvas to fall back to in Node
  await withFetch(() => new Response('not a png'), async () => {
    const r = await L.run({ kind: 'height', url: 'https://tiles.test/x.png' });
    assert.equal(r.ok, false);
    assert.equal(typeof r.error, 'string');
  });
  const r2 = await L.run({ kind: 'imagery', size: 256, n: 2, urls: [] });
  assert.equal(r2.ok, false);
  // the queue passes such replies through to the caller
  const r3 = await L.request({ kind: 'imagery', size: 256, n: 2, urls: [], priority: 1 });
  assert.equal(r3.ok, false);
  assert.equal(L.active, 0);
  L.forget(1, 2, 3);                                 // no worker: harmless
});

// ---------- fetchTimeout ----------

test('fetchTimeout: aborts a hung request after ms, follows an outer abort, passes options through', async () => {
  const hang = (url, opts) => new Promise((res, rej) => opts.signal.addEventListener('abort', () => rej(new Error('aborted by signal'))));
  await withFetch(hang, async () => {
    const t0 = Date.now();
    await assert.rejects(fetchTimeout('https://x.test/a', {}, 40), /aborted by signal/);
    const dt = Date.now() - t0;
    assert.ok(dt >= 35 && dt < 1000, `${dt} ms`);
    const outer = new AbortController();
    const p = fetchTimeout('https://x.test/b', { signal: outer.signal }, 10000);
    setTimeout(() => outer.abort(), 10);
    await assert.rejects(p, /aborted by signal/);
  });
  await withFetch(() => new Response('ok'), async (calls) => {
    const r = await fetchTimeout('https://x.test/c', { method: 'POST', headers: { a: '1' } }, 50);
    assert.equal(await r.text(), 'ok');
    assert.equal(calls[0].opts.method, 'POST');
    assert.deepEqual(calls[0].opts.headers, { a: '1' });
    assert.notEqual(calls[0].opts.signal, undefined, 'its own signal replaces the caller\'s');
  });
});

test('fetchTimeout: an outer signal that is already aborted cancels at once (no request left hanging for ms)', async () => {
  const hang = (url, opts) => new Promise((res, rej) => {
    if (opts.signal.aborted) return rej(new Error('aborted by signal'));
    opts.signal.addEventListener('abort', () => rej(new Error('aborted by signal')));
  });
  await withFetch(hang, async () => {
    const gone = new AbortController(); gone.abort();
    const t0 = Date.now();
    await assert.rejects(fetchTimeout('https://x.test/d', { signal: gone.signal }, 3000), /aborted by signal/);
    assert.ok(Date.now() - t0 < 500, `took ${Date.now() - t0} ms`);
  });
});

// ---------- overpass ----------

test('overpass: POSTs the query; a mirror with a bad reply or a timed-out remark is skipped; the good one is remembered', async () => {
  const replies = {
    'overpass-api.de': () => json({}, 429),
    'overpass.private.coffee': () => json({ version: 0.6 }),                                          // no elements array
    'overpass.kumi.systems': () => json({ elements: [], remark: 'runtime error: Query timed out in "query" at line 1' }),
    'maps.mail.ru': () => json({ elements: [{ type: 'way', id: 1 }] }),
  };
  await withFetch((url) => replies[host(url)](), async (calls) => {
    const r = await overpass('[out:json];way(1);out;');
    assert.deepEqual(r.elements, [{ type: 'way', id: 1 }]);
    assert.equal(host(calls.at(-1).url), 'maps.mail.ru');
    assert.equal(calls.length, 4);
    assert.equal(queryOf(calls[0].opts), '[out:json];way(1);out;');
    assert.equal(calls[0].opts.headers['Content-Type'], 'application/x-www-form-urlencoded');
    calls.length = 0;
    await overpass('[out:json];way(2);out;');
    assert.deepEqual(calls.map((c) => host(c.url)), ['maps.mail.ru'], 'starts at the mirror that answered last');
  });
});

test('overpass: a remark with data is still data; all mirrors failing throws the last error', async () => {
  await withFetch(() => json({ elements: [{ type: 'node', id: 3 }], remark: 'runtime error: out of memory' }), async () => {
    const r = await overpass('[out:json];node(3);out;');
    assert.equal(r.elements.length, 1);
  });
  await withFetch(() => json({}, 504), async (calls) => {
    await assert.rejects(overpass('[out:json];node(4);out;'), /Overpass 504/);
    assert.equal(calls.length, 4);
    assert.equal(new Set(calls.map((c) => host(c.url))).size, 4);
  });
});

test('overpass: a caller abort stops at once; the 1.5 x budget stops a slow failover', async () => {
  const ctrl = new AbortController();
  await withFetch(async () => { ctrl.abort(); throw new Error('aborted'); }, async (calls) => {
    await assert.rejects(overpass('[out:json];node(5);out;', { signal: ctrl.signal }), /aborted/);
    assert.equal(calls.length, 1);
  });
  await withFetch(async () => { await new Promise((r) => setTimeout(r, 60)); throw new Error('slow'); }, async (calls) => {
    await assert.rejects(overpass('[out:json];node(6);out;', { ms: 20 }), /slow/);
    assert.equal(calls.length, 1, '60 ms > 1.5 x 20 ms');
  });
});

// ---------- searchPlace ----------

test('searchPlace: numbers from Nominatim strings, encoded query, at most one request per 1.1 s, errors surface', async () => {
  await withFetch(() => json([{ display_name: 'Whistler, BC, Canada', lat: '50.1163', lon: '-122.9574' }]), async (calls) => {
    assert.deepEqual(await searchPlace('Whistler / BC'), [{ name: 'Whistler, BC, Canada', lat: 50.1163, lon: -122.9574 }]);
    assert.ok(calls[0].url.endsWith('q=Whistler%20%2F%20BC'), calls[0].url);
    assert.equal(calls[0].opts.headers['Accept-Language'], 'en');
    const t0 = Date.now();
    await searchPlace('again');
    assert.ok(Date.now() - t0 >= 1000, 'politeness gap');
  });
  await withFetch(() => json({}, 500), async () => {
    await new Promise((r) => setTimeout(r, 1100));
    await assert.rejects(searchPlace('x'), /Search failed/);
  });
});
