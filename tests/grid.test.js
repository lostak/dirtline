import test from 'node:test';
import assert from 'node:assert/strict';
import { makeFrame, tileAt } from '../src/geo.js';
import { Terrain } from '../src/terrain.js';
import { buildGrid } from '../src/grid.js';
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

test('baked spot data keeps only what the game reads', () => {
  const s = slim({ elements: [
    { type: 'way', id: 1, tags: { highway: 'path', name: 'X', 'mtb:scale': '2', surface: 'dirt', note: 'long note' }, geometry: [{ lat: 1.123456789, lon: 2.987654321 }] },
    { type: 'relation', id: 2, tags: { route: 'mtb', name: 'R' }, members: [{ type: 'way', ref: 1, role: '', geometry: [{ lat: 1, lon: 2 }] }, { type: 'node', ref: 5 }] },
  ] });
  assert.deepEqual(s.elements[0].tags, { highway: 'path', name: 'X', 'mtb:scale': '2' });
  assert.equal(s.elements[0].geometry[0].lat, 1.123457);
  assert.equal(s.elements[1].members.length, 1);
});
