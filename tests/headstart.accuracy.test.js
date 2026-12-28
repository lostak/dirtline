// A ride's downloads go out before anything else (src/headstart.js), and what was made cheaper on the way in gives the same as before
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { staticGraph } from './preload.test.js';
import { startTiles, spotOf, rideOf, spotData, ahead } from '../src/headstart.js';
import { Loader, TERRAIN_URL, tileUrl } from '../src/loader.js';
import { makeFrame, tileAt } from '../src/geo.js';
import { thinRun } from '../src/lod.js';
import { FEATURED } from '../src/spots.js';
import { FUN_START } from '../src/funmaps.js';
import { foliageLevels, foliageSteps } from '../src/foliage-paint.js';
import { floorSteps } from '../src/floor-paint.js';

test('the tiles sent for ahead are the ones the start waits on, its own first', () => {
  for (const [lat, lon] of [[50.1005, -122.9555], [-41.14, 147.77], [38.57, -109.55], [0.001, 0.001]]) {
    const c = tileAt(makeFrame(lat, lon), 14, 0, 0), want = []; for (let y = -1; y < 2; y++) for (let x = -1; x < 2; x++) want.push(tileUrl(TERRAIN_URL, 14, c.tx + x, c.ty + y));
    const got = startTiles(lat, lon); assert.equal(got[0], tileUrl(TERRAIN_URL, 14, c.tx, c.ty)); assert.deepEqual([...got].sort(), want.sort());
  }
});

test('the ride is read out of the link, and nothing out of a link without one', () => {
  assert.deepEqual(rideOf('?at=50.10050,-122.95550&n=Whistler&s=whistler'), { id: 'whistler', lat: 50.1005, lon: -122.9555 });
  assert.deepEqual(rideOf('?at=10,20&s=nowhere'), { id: undefined, lat: 10, lon: 20 });
  for (const q of ['', '?s=whistler', '?at=', '?at=abc,def', '?at=10', '?at=10,', '?at=95,10', '?at=10,20,30']) assert.equal(rideOf(q), null, q);
  assert.equal(spotOf({ lat: FEATURED[0].lat + 0.002, lon: FEATURED[0].lon }).id, FEATURED[0].id); assert.equal(spotOf({ lat: 1, lon: 1 }), null);
});

test('what was asked for ahead is used once and not downloaded twice; a failure is asked for again', async () => {
  const asked = []; let ok = true; const get = async (u) => { asked.push(u); return { ok, status: ok ? 200 : 500, json: async () => ({ elements: [u] }) }; }, tiles = [], loader = { ahead: (u) => tiles.push(...u) };
  const p = { id: 'whistler', lat: 50.1005, lon: -122.9555 }; ahead(loader, p, get); ahead(loader, p, get);
  assert.equal(tiles.length, 18); assert.deepEqual(asked, ['data/trails/whistler.json']);
  assert.deepEqual(await spotData('whistler', get), { elements: ['data/trails/whistler.json'] }); assert.equal(asked.length, 1);
  await spotData('whistler', get); assert.equal(asked.length, 2, 'riding there again asks again');
  ok = false; ahead(loader, p, get); await new Promise((r) => setTimeout(r, 5)); ok = true; assert.ok((await spotData('whistler', get)).elements, 'the failed one does not stick');
});

test('a fun map sends for nothing: its ground and trails are made up', () => {
  const tiles = [], asked = []; ahead({ ahead: (u) => tiles.push(u) }, { ...FUN_START }, async (u) => { asked.push(u); }); assert.deepEqual([tiles, asked], [[[]], []]);
});

test('the loader hands a tile that came ahead to the worker, once, and lets go of a place left again', async () => {
  const L = new Loader(), sent = []; L.spoke = true; L.worker = { postMessage: (m, t) => { sent.push([m, t]); setTimeout(() => { const f = L.pending.get(m.id); L.pending.delete(m.id); f.done({ ok: true }); }, 0); } };
  const buf = new ArrayBuffer(8), calls = [], get = async (u) => { calls.push(u); return u === 'bad' ? { ok: false } : { ok: true, arrayBuffer: async () => buf }; };
  L.ahead(['a', 'bad', 'left'], get); L.ahead(['a', 'bad'], get); assert.deepEqual(calls, ['a', 'bad', 'left']); assert.ok(!L.sent.has('left'));
  await L.request({ kind: 'height', url: 'a', urgent: true }); assert.equal(sent[0][0].png, buf); assert.deepEqual(sent[0][1], [buf]);
  await L.request({ kind: 'height', url: 'a', urgent: true }); assert.equal(sent[1][0].png, undefined, 'the worker downloads it itself this time');
  await L.request({ kind: 'height', url: 'bad', urgent: true }); assert.equal(sent[2][0].png, undefined); assert.equal(L.sent.size, 0);
});

test('it runs before the rest of the game is here: few files, late in the list, and no style sheet behind the code', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8'), pre = [...html.matchAll(/rel="modulepreload" href="([^"]+)"/g)].map((m) => m[1]), need = staticGraph('src/headstart.js');
  assert.ok(need.length < 30 && !need.some((f) => /three|world|scene/.test(f)), need.join(' ')); assert.ok(html.indexOf('<script type="module" src="src/headstart.js">') > 0 && html.indexOf('src="src/headstart.js"></script>') < html.indexOf('src="src/main.js"></script>'));
  const size = pre.map((f) => gzipSync(readFileSync(new URL('../' + f, import.meta.url))).length), all = size.reduce((a, b) => a + b), last = Math.max(...need.map((f) => pre.indexOf(f))), share = size.slice(0, last + 1).reduce((a, b) => a + b) / all;
  assert.ok(share > 0.7 && share < 0.92, `with ${(share * 100).toFixed(0)} % of the game in: any sooner and the ground would hold the game up`);
  const css = [...html.matchAll(/rel="stylesheet"/g)].map((m) => m.index); assert.ok(css.length && css.every((i) => i < html.indexOf('rel="modulepreload"')), 'a script waits for the styles above it');
  assert.ok(html.includes(`rel="preconnect" href="${new URL(TERRAIN_URL.replace(/[{}]/g, '')).origin}" crossorigin`), 'the line to the ground is open by then');
});

test('main.js starts with it, and index.html starts the tile worker', () => {
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8'), html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(main.split('\n').find((l) => l.startsWith('import')), /headstart\.js/); assert.ok(html.indexOf("new Worker('src/tiles.worker.js'") < html.indexOf('src="src/main.js"'));
});

test('a trail thinned for its ribbon asks for each height on its line once, and keeps the same points', () => {
  const h = (x, z) => 3 * Math.sin(x * 0.09) + 2 * Math.cos(z * 0.13 + x * 0.02), pts = Array.from({ length: 160 }, (_, i) => ({ x: i * 1.3, z: 14 * Math.sin(i * 0.05) }));
  const plain = (pts, height, { maxStep, maxTurn, maxRise, side }) => {   // as it was
    const out = [pts[0]]; let k = 0;
    for (let i = 1; i < pts.length - 1; i++) {
      const a = pts[k], p = pts[i], n = pts[i + 1], d = Math.hypot(n.x - a.x, n.z - a.z); let keep = d > maxStep + 1e-9;
      if (!keep) { const h1 = Math.atan2(p.x - a.x, p.z - a.z), h2 = Math.atan2(n.x - p.x, n.z - p.z); keep = Math.abs(Math.atan2(Math.sin(h2 - h1), Math.cos(h2 - h1))) > maxTurn; }
      if (!keep) for (const o of [0, -side, side]) { const ox = -(n.z - a.z) / d * o, oz = (n.x - a.x) / d * o, ha = height(a.x + ox, a.z + oz), hn = height(n.x + ox, n.z + oz); for (let j = k + 1; j <= i && !keep; j++) { const q = pts[j], t = Math.hypot(q.x - a.x, q.z - a.z) / d; keep = Math.abs(height(q.x + ox, q.z + oz) - (ha + (hn - ha) * t)) > maxRise; } if (keep) break; }
      if (keep) { out.push(p); k = i; }
    }
    out.push(pts[pts.length - 1]); return out;
  };
  for (const opt of [{ maxStep: 4.5, maxTurn: 0.06, maxRise: 0.05, side: 1.4 }, { maxStep: 14, maxTurn: 0.2, maxRise: 0.3, side: 1.4 }]) {
    let a = 0, b = 0; const was = plain(pts, (x, z) => (a++, h(x, z)), opt), now = thinRun(pts, (x, z) => (b++, h(x, z)), opt);
    assert.deepEqual(now, was); assert.ok(b < a, `${b} looks at the ground, not ${a}`);
  }
});

test('the leaves are painted a piece at a time, so the ground of a return visit, here at once, never waits behind them', () => {
  const it = foliageSteps(), times = []; let r, t = performance.now(); do { r = it.next(); const n = performance.now(); times.push(n - t); t = n; } while (!r.done);
  const all = times.reduce((a, b) => a + b, 0); assert.ok(times.length > 25 && Math.max(...times) < all * 0.3, `${times.length} pieces, the longest ${Math.max(...times).toFixed(0)} of ${all.toFixed(0)} ms`);
  const L = foliageLevels(); r.value.forEach((l, i) => assert.deepEqual(l.data, L[i].data));
});

test('the forest floor is painted a piece at a time too', () => {
  const it = floorSteps(), times = []; let r, t = performance.now(); do { r = it.next(); const n = performance.now(); times.push(n - t); t = n; } while (!r.done);
  const all = times.reduce((a, b) => a + b, 0); assert.ok(times.length > 25 && Math.max(...times) < all * 0.3, `${times.length} pieces, the longest ${Math.max(...times).toFixed(0)} of ${all.toFixed(0)} ms`);
});

test('the tile worker: a ride\'s ground first, then the leaves the start waits for, then the other painting', async () => {
  const was = globalThis.self, C = globalThis.MessageChannel, out = []; let done;
  globalThis.MessageChannel = class { constructor() { this.port1 = {}; this.port2 = { postMessage: () => setImmediate(() => this.port1.onmessage()) }; } };   // (Node's own drains itself before anything else gets a turn; a browser's does not)
  const all = new Promise((r) => { done = r; }); globalThis.self = { postMessage: (m) => { out.push([m.id, m.ok, m.error]); if (out.length === 5) done(); } };
  try {
    await import('../src/tiles.worker.js'); const say = (m) => globalThis.self.onmessage({ data: m }), c = tileAt(makeFrame(FUN_START.lat, FUN_START.lon), 14, 0, 0);
    say({ id: 'leaves', kind: 'leaves', pines: false, desert: false }); say({ id: 'rock', kind: 'rock' }); say({ id: 'floor', kind: 'floor' });
    for (let i = 0; i < 3; i++) await new Promise((r) => setImmediate(r));   // (it is painting by now)
    for (const k of [0, 1]) say({ id: `ground ${k}`, kind: 'height', z: 14, tx: c.tx + k, ty: c.ty, url: tileUrl(TERRAIN_URL, 14, c.tx + k, c.ty), frame: { lat0: FUN_START.lat, lon0: FUN_START.lon } });
    await all; assert.deepEqual(out.map((o) => o[0]), ['ground 0', 'ground 1', 'leaves', 'rock', 'floor']); assert.ok(out.every((o) => o[1]), JSON.stringify(out));
  } finally { globalThis.MessageChannel = C; if (was === undefined) delete globalThis.self; else globalThis.self = was; }
});
