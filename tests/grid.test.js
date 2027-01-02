import test from 'node:test';
import assert from 'node:assert/strict';
import { makeFrame, tileAt } from '../src/geo.js';
import { Terrain } from '../src/terrain.js';
import { buildGrid, buildAdaptive, fallAt } from '../src/grid.js';
import { slim } from '../scripts/bake-spots.mjs';

test('grid: sizes, heights from the store, upward normals, skirt below', () => {
  const f = makeFrame(46, 7), T = new Terrain(f, 14), { tx, ty } = tileAt(f, 14, 0, 0);
  const h = new Float32Array(65536).fill(1500); T.setTile(tx, ty, h);
  const g = buildGrid(f, T, 14, tx, ty, 16);
  const n = 17;
  assert.equal(g.pos.length, (n * n + 4 * n) * 3);
  assert.equal(g.pos[1], 1500);
  assert.ok(Math.abs(g.nor[1] - 1) < 1e-6);
  assert.equal(g.pos[(n * n) * 3 + 1], 1475);
  assert.ok(Math.max(...g.idx) < n * n + 4 * n);
  assert.equal(g.idx.length, 16 * 16 * 6 + 4 * 16 * 6);
});

test('grid: the rim of the land is lit like the land beside it, whether the next tile is in, on its way or never comes', () => {
  const f = makeFrame(46, 7), { tx, ty } = tileAt(f, 14, 0, 0), slope = (ox, oy) => Float32Array.from({ length: 65536 }, (_, i) => 1500 + ((i & 255) + ox * 256) * 2 + ((i >> 8) + oy * 256) * -1), T = new Terrain(f, 14); T.setTile(tx, ty, slope(0, 0));
  const inner = (g) => { const k = (8 * 17 + 8) * 3; return g.nor.slice(k, k + 3); }, lod = () => ({ fx: 128, fy: 128, floor: 0.1, perM: 0.001 });
  for (const next of [false, true]) {
    if (next) { T.setTile(tx + 1, ty, slope(1, 0)); T.setTile(tx, ty - 1, slope(0, -1)); }
    const g = buildGrid(f, T, 14, tx, ty, 16), n = inner(g); for (const m of [g, buildAdaptive(f, T, 14, tx, ty, 256, 0, lod())]) for (let i = 0; i < m.nor.length; i += 3) assert.ok(m.nor[i] * n[0] + m.nor[i + 1] * n[1] + m.nor[i + 2] * n[2] > 0.985, `corner ${i / 3} leans ${m.nor.slice(i, i + 3)}, the land ${n}`);
  }
  assert.deepEqual(fallAt(new Terrain(f, 14), 5, 5), [0, 0], 'no land at all: flat');
});

test('grid: the land is lit as steep as it is: a slope of 30 in 100 has the normal of one, at the rim and inside, in both meshes', () => {
  const f = makeFrame(46, 7), { tx, ty } = tileAt(f, 14, 0, 0), T = new Terrain(f, 14); T.setTile(tx, ty, Float32Array.from({ length: 65536 }, (_, i) => 1500 + (i & 255) * 2 - (i >> 8))); const full = buildGrid(f, T, 14, tx, ty, 16), mpp = (full.pos[16 * 3] - full.pos[0]) / 256;
  for (const g of [buildGrid(f, T, 14, tx, ty, 16), buildAdaptive(f, T, 14, tx, ty, 256, 0, { fx: 128, fy: 128, floor: 0.1, perM: 0.001 })]) {
    const P = g.pos, at = (x, z) => 1500 + ((x - full.pos[0]) * 2 - (z - full.pos[2])) / mpp, want = [-2, mpp, 1].map((v) => v / Math.hypot(2, mpp, 1)); let n = 0;
    for (let q = 0; q < P.length; q += 3) { if (P[q + 1] < at(P[q], P[q + 2]) - 8) continue; n++; assert.ok(Math.abs(P[q + 1] - at(P[q], P[q + 2])) < 5, `the slope it was made with: ${P.slice(q, q + 3)} ${at(P[q], P[q + 2])} ${P.length}`); const off = Math.min(...[0, 2].map((k) => { const u = Math.abs(P[q + k] - full.pos[k]) / mpp; return Math.min(u, Math.abs(256 - u)); })), slack = off > 0.5 && off < 1.5 ? 0.08 : 0.01; for (const k of [0, 1, 2]) assert.ok(Math.abs(g.nor[q + k] - want[k]) < slack, `corner ${q / 3}: ${off} ${g.nor.slice(q, q + 3)} ${want}`); }   // (the skirt hangs; the outermost half pixel of a tile alone is level, and the dot next to it knows)
    assert.ok(n >= 4 && want[1] < 0.96, `${n}`);
  }
});

test('baked spot data keeps only what the game reads', () => {
  const s = slim({ elements: [
    { type: 'way', id: 1, tags: { highway: 'path', name: 'X', 'mtb:scale': '2', surface: 'dirt', note: 'long note' }, geometry: [{ lat: 1.123456789, lon: 2.987654321 }] },
    { type: 'relation', id: 2, tags: { route: 'mtb', name: 'R' }, members: [{ type: 'way', ref: 1, role: '', geometry: [{ lat: 1, lon: 2 }] }, { type: 'node', ref: 5 }] },
  ] });
  assert.deepEqual(s.elements[0].tags, { highway: 'path', name: 'X', 'mtb:scale': '2', surface: 'dirt' });
  assert.equal(s.elements[0].geometry[0].lat, 1.123457);
  assert.deepEqual(s.elements[1].ways, [1]); assert.equal(s.elements[1].members, undefined);
});
