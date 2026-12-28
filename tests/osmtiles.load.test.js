// loadAreaFromTiles (osmtiles.js): the backup trail source when Overpass is busy, run end to end with a stubbed
// fetch: TileJSON lookup (cached, retried after a failure), concurrent tile fetches, 404 = empty ocean/forest tile,
// the one-third failure limit, progress, and the decoded trails.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadAreaFromTiles, tilesForArea, OFM_TILEJSON } from '../src/osmtiles.js';
import { lonToPx, latToPx } from '../src/geo.js';
import { encodeTile } from './mvtenc.js';

const LAT = 50.1, LON = -122.95, R = 1500;
const TPL = 'https://tiles.test/planet/{z}/{x}/{y}.pbf';
const centre = { x: Math.floor(lonToPx(LON, 14) / 256), y: Math.floor(latToPx(LAT, 14) / 256) };
const TRAIL = encodeTile({
  transportation: [{ tags: { class: 'path', subclass: 'path', mtb_scale: 2 }, lines: [[[1000, 1000], [1600, 1300], [2200, 1500]]] }],
  transportation_name: [{ tags: { class: 'path', name: 'Fixture Flow' }, lines: [[[1000, 1000], [1600, 1300], [2200, 1500]]] }],
});

async function withFetch(handler, fn) {
  const real = globalThis.fetch, calls = [];
  globalThis.fetch = async (url, opts = {}) => { calls.push(String(url)); return handler(String(url), opts); };
  try { return await fn(calls); } finally { globalThis.fetch = real; }
}
const tileOf = (url) => { const m = url.match(/\/(\d+)\/(\d+)\/(\d+)\.pbf$/); return m && { z: +m[1], x: +m[2], y: +m[3] }; };

test('loadAreaFromTiles: a TileJSON failure throws, and the next call asks for it again', async () => {
  await withFetch(() => new Response('', { status: 500 }), async (calls) => {
    await assert.rejects(loadAreaFromTiles(LAT, LON, R), /tilejson 500/);
    assert.deepEqual(calls, [OFM_TILEJSON, OFM_TILEJSON, OFM_TILEJSON], 'three goes, with a pause between them');
  });
  await withFetch((url) => (url === OFM_TILEJSON ? Response.json({}) : new Response('', { status: 404 })), async () => {
    await assert.rejects(loadAreaFromTiles(LAT, LON, R), /no tiles/);
  });
});

test('loadAreaFromTiles: fetches every tile around the point once, 404s are empty land, trails come back as ways', async () => {
  const want = tilesForArea(LAT, LON, R);
  assert.ok(want.length >= 2, `${want.length} tiles`);
  const progress = [];
  await withFetch((url) => {
    if (url === OFM_TILEJSON) return Response.json({ tiles: [TPL] });
    const t = tileOf(url);
    return t.x === centre.x && t.y === centre.y ? new Response(TRAIL) : new Response('', { status: 404 });
  }, async (calls) => {
    const { elements } = await loadAreaFromTiles(LAT, LON, R, { concurrency: 3, onProgress: (f) => progress.push(f) });
    assert.equal(calls[0], OFM_TILEJSON);
    const tiles = calls.slice(1).map(tileOf);
    assert.equal(tiles.length, want.length);
    assert.deepEqual(new Set(tiles.map((t) => `${t.z}/${t.x}/${t.y}`)), new Set(want.map((t) => `14/${t.x}/${t.y}`)));
    assert.equal(progress.length, want.length);
    assert.equal(progress.at(-1), 1);
    for (let i = 1; i < progress.length; i++) assert.ok(progress[i] > progress[i - 1]);
    assert.equal(elements.length, 1);
    assert.deepEqual(elements[0].tags, { highway: 'path', 'mtb:scale': '2', name: 'Fixture Flow' });
    assert.equal(elements[0].type, 'way');
    assert.ok(elements[0].geometry.length >= 3);
    for (const p of elements[0].geometry) assert.ok(Math.abs(p.lat - LAT) < 0.02 && Math.abs(p.lon - LON) < 0.03);
  });
});

test('loadAreaFromTiles: the TileJSON is cached; more than a third of tiles failing is an error, fewer is fine', async () => {
  const want = tilesForArea(LAT, LON, 3000);
  const failN = (n) => {
    const bad = new Set(want.slice(-n).map((t) => `${t.x}/${t.y}`));
    return (url) => { const t = tileOf(url); return bad.has(`${t.x}/${t.y}`) ? new Response('', { status: 503 }) : t.x === centre.x && t.y === centre.y ? new Response(TRAIL) : new Response(null, { status: 204 }); };
  };
  const limit = Math.floor(want.length / 3);
  await withFetch(failN(limit), async (calls) => {
    const { elements } = await loadAreaFromTiles(LAT, LON, 3000);
    assert.ok(!calls.includes(OFM_TILEJSON), 'TileJSON from the earlier call');
    assert.equal(elements.length, 1);
  });
  await withFetch(failN(limit + 1), async () => {
    await assert.rejects(loadAreaFromTiles(LAT, LON, 3000), new RegExp(`vector tiles failed \\(${limit + 1}/${want.length}\\)`));
  });
  // network errors count as failures too
  await withFetch(() => { throw new Error('offline'); }, async () => {
    await assert.rejects(loadAreaFromTiles(LAT, LON, 3000), new RegExp(`vector tiles failed \\(${want.length}/${want.length}\\)`));
  });
});

test('loadAreaFromTiles: an aborted load stops fetching and reports no tiles', async () => {
  const ctrl = new AbortController(); ctrl.abort();
  await withFetch((url) => (url === OFM_TILEJSON ? Response.json({ tiles: [TPL] }) : new Response(TRAIL)), async (calls) => {
    await assert.rejects(loadAreaFromTiles(LAT, LON, R, { signal: ctrl.signal }), /vector tiles failed \(0\//);
    assert.deepEqual(calls.filter((u) => u !== OFM_TILEJSON), [], 'no tile requested');
  });
});
