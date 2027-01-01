// A park worked out in the worker and sent over packed (src/area.js, src/area.worker.js) is the park the page works out by itself, to the
// last number: riders with and without that worker share the same trails, jumps, roots and ladders. And the short way its map data is written in
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { workOut, openSteps, prepareArea, laddersOf, mappedOf, packCells, Cells } from '../src/area.js';
import { parseArea } from '../src/trails.js';
import { makeFrame, rng, packLine, unpackLine, packPark, unpackPark } from '../src/geo.js';
import { parkOf } from '../src/headstart.js';
import { World } from '../src/world.js';
import { DRESS } from '../src/lod.js';
import { staticGraph } from './preload.test.js';

const park = (n) => { const j = JSON.parse(gunzipSync(readFileSync(new URL(`./fixtures/${n}.json.gz`, import.meta.url)))); return { ...j, lat: j.lat ?? 50.1, lon: j.lon ?? -122.95 }; };
const bare = (t) => { const { samples, ...o } = t; return o; };

test('worked out by the worker or by the page: the same park', () => {
  for (const n of readdirSync(new URL('./fixtures/', import.meta.url)).filter((f) => f.endsWith('.json.gz')).map((f) => f.slice(0, -8))) {
    const j = park(n), F = makeFrame(j.lat, j.lon), A = parseArea(j.elements, F), P = prepareArea(A), L = laddersOf(A.trails, P, F);
    const { say, send } = workOut(j.elements, j.lat, j.lon), B = {}; for (const s of openSteps(structuredClone(say, { transfer: send }), B)) s(); const Q = B.prepared;
    assert.deepEqual(B.trails.map(bare), A.trails.map(bare), n); assert.deepEqual(B.lifts, A.lifts); assert.deepEqual(B.spans, A.spans); assert.deepEqual(Q.featureList, P.featureList); assert.deepEqual(Q.ladders, L); assert.deepEqual(Q.mapped, mappedOf(A.trails, A.spans)); assert.ok(A.trails.length > 50 && P.featureList.length > 50, n);
    for (let i = 0; i < A.trails.length; i += 23) assert.deepEqual(B.trails[i].samples, A.trails[i].samples);
    // every square of every lookup, and squares where there is nothing
    const no = new Map([...A.trails.map((t, i) => [t, i]), ...B.trails.map((t, i) => [t, i]), ...P.featureList.map((t, i) => [t, i]), ...Q.featureList.map((t, i) => [t, i])]), num = (l) => l.map((v) => (typeof v === 'number' ? v : no.get(v)));
    for (const [a, b] of [[P.index.map, Q.index.map], [P.features.map, Q.features.map], [P.detail.waiting, Q.detail.waiting], [P.tread.blocks, Q.tread.blocks]]) {
      assert.ok(a.size > 50); for (const [k, l] of a) assert.deepEqual(num(b.get(k)), num(l)); let none = 0; for (let k = 1; none < 200; k += 7919) if (!a.has(k)) { none++; assert.equal(b.get(k), undefined); }
    }
    // and what is asked of them: the nearest trail, what is built there, the roots and stones, the tread
    const r = rng(7), hill = (x, z) => x * 0.1 + Math.sin(z * 0.02) * 9; let near = 0;
    for (let i = 0; i < 1500; i++) {
      const t = A.trails[Math.floor(r() * A.trails.length)], p = t.pts[Math.floor(r() * t.pts.length)], x = p.x + (r() - 0.5) * 12, z = p.z + (r() - 0.5) * 12, a = P.index.nearest(x, z, 15), b = Q.index.nearest(x, z, 15);
      assert.equal(!!a, !!b); if (a) { near++; assert.deepEqual([b.trail.id, b.seg, b.dist], [a.trail.id, a.seg, a.dist]); } assert.equal(Q.features.height(x, z), P.features.height(x, z)); assert.equal(Q.tread.height(hill, x, z), P.tread.height(hill, x, z)); if (i < 200) assert.equal(Q.detail.height(x, z), P.detail.height(x, z));
    }
    assert.ok(near > 1000); assert.equal(Q.detail.items.length, P.detail.items.length); assert.ok(P.detail.items.length > 20);
  }
});

test('a lookup in flat arrays answers as the Map did, and forgets what is taken out', () => {
  const r = rng(3), m = new Map(); for (let i = 0; i < 5000; i++) m.set(Math.floor((r() - 0.5) * 2 ** 32) | 0, Array.from({ length: Math.floor(r() * 5) }, () => Math.floor(r() * 1e6)));
  const c = new Cells(packCells(m)); for (const [k, l] of m) { assert.deepEqual(c.get(k), l); assert.equal(c.get(k), c.get(k), 'the same list each time'); }
  let gone = 0; for (const k of m.keys()) if (++gone % 3 === 0) { assert.equal(c.delete(k), true); assert.equal(c.delete(k), false); assert.equal(c.get(k), undefined); m.delete(k); } for (const [k, l] of m) assert.deepEqual(c.get(k), l);
  assert.equal(new Cells(packCells(new Map())).get(5), undefined);
});

test('the parks as they are shipped: short, and to the last 0.1 m', () => {
  const r = rng(11); for (let i = 0; i < 200; i++) { const L = Array.from({ length: 1 + Math.floor(r() * 40) }, () => ({ lat: Math.round((r() * 170 - 85) * 1e6) / 1e6, lon: Math.round((r() * 360 - 180) * 1e6) / 1e6 })); assert.deepEqual(unpackLine(packLine(L)), L); }
  assert.deepEqual(unpackLine(''), []);
  const dir = new URL('../data/trails/', import.meta.url), files = readdirSync(dir); assert.ok(files.length >= 40);
  for (const f of files) {
    const text = readFileSync(new URL(f, dir), 'utf8'), raw = JSON.parse(text), j = unpackPark(raw); assert.ok(!text.includes('"geometry"'), f); assert.deepEqual(packPark(j), raw, f); assert.equal(`${j.id}.json`, f);
    let n = 0; for (const e of j.elements) for (const g of [e.geometry, ...(e.members || []).map((m) => m.geometry)]) for (const p of g || []) { n++; assert.ok(Math.abs(p.lat - j.lat) < 0.6 && Math.abs(p.lon - j.lon) < 0.9, `${f} ${e.id}`); } assert.ok(n > 500, `${f}: ${n} points`);
  }
  assert.ok(gzipSync(readFileSync(new URL('whistler.json', dir))).length < 260e3, 'half of what it was');
});

test('a park the worker has worked out is read by the page only when somebody asks for its ways', () => {
  const file = { v: 2, id: 'x', lat: 1, lon: 2, drops: { a: 3 }, elements: [{ type: 'way', id: 1, tags: { highway: 'path' }, geometry: [{ lat: 1, lon: 2 }, { lat: 1.001, lon: 2 }] }] }, text = JSON.stringify(packPark(file)); assert.deepEqual(parkOf(text, null), file);
  const { elements, ...about } = file, p = parkOf(text, { about }); assert.equal(p.drops, about.drops); assert.deepEqual(p.elements, elements); assert.equal(p.elements, p.elements);
  const G = staticGraph('src/area.worker.js'); assert.ok(!G.some((f) => /three/.test(f)) && G.length < 17, `the worker is small: ${G}`);
  const own = readFileSync(new URL('../src/area.worker.js', import.meta.url), 'utf8'); for (const f of G) if (f !== 'src/area.worker.js') assert.ok(own.includes(`'./${f.slice(4)}'`), `${f} is asked for with the others`);
});

test('the start: a small piece of trail first, and it goes in the very frame the chunks it reaches into show', () => {
  const R = DRESS.first, order = [], mk = (x0, x1, name) => ({ b: [x0, x1, -400, 400], name, lod: -1, geo: [null, null], built: [false, false] }), c = [mk(-800, 0, 'a'), mk(0, 800, 'b'), mk(800, 1600, 'c')];
  const w = Object.assign(Object.create(World.prototype), { q: { dressFar: { rib: 3000, feat: 3000 } }, waited: true, dressBudget: 1e9, tiles: new Map([['t', { dress: c }]]), slice: () => 1e9, gone: 0, steps: 0,
    dressWork(ch, lod) { if (ch.name === 'a' && ++this.steps < 3) return false; order.push(ch.name || 'start'); return ch.built[lod] = true; }, setDressLod(ch, lod) { ch.lod = lod; }, undress() { this.gone++; } });
  w.lodDress(-20, 0); assert.deepEqual(order, ['start']); assert.ok(w.dressedNear(-20, 0, 150) && !w.dressedNear(-20 + R, 0, 150) && w.dressWant); w.lodDress(-20, 0); assert.deepEqual(order, ['start'], 'no more behind the loading screen');
  w.waited = false; for (let i = 0; i < 9 && w.starter; i++) { w.lodDress(-20, 0); const up = c.slice(0, 2).filter((q) => q.lod >= 0).length; assert.equal(up, w.starter ? 0 : 2, 'both or none'); assert.equal(w.gone, w.starter ? 0 : 1); }
  assert.equal(w.starter, null); assert.ok(c.every((q) => q.lod >= 0) && w.dressedNear(-20, 0, 150)); w.lodDress(-20, 0); assert.equal(w.starter, null, 'only one a ride');
});
