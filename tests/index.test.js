import test from 'node:test';
import assert from 'node:assert/strict';
import { skiRows, markBikeParks, networkRows, centroid } from '../scripts/build-index.mjs';

test('ski area rows from OpenSkiMap features', () => {
  const fc = { features: [
    { geometry: { type: 'Polygon', coordinates: [[[-123, 50], [-122.9, 50], [-122.9, 50.1], [-123, 50.1]]] }, properties: { type: 'skiArea', name: 'Whistler', status: 'operating', activities: ['downhill'], location: { localized: { en: { country: 'Canada', region: 'BC' } } },
      statistics: { runs: { byActivity: { downhill: { byDifficulty: { easy: { count: 10 }, advanced: { count: 5 } } } } }, lifts: { byType: { chair_lift: { count: 3 }, t_bar: { count: 1 } } }, minElevation: 650, maxElevation: 2180 } } },
    { geometry: { type: 'Point', coordinates: [1, 2] }, properties: { type: 'skiArea', name: 'Gone', status: 'abandoned' } },
    { geometry: { type: 'Point', coordinates: [1, 2] }, properties: { type: 'skiArea', name: 'XC only', activities: ['nordic'], statistics: { runs: { byActivity: { nordic: { byDifficulty: { easy: { count: 4 } } } } } } } },
  ] };
  const rows = skiRows(fc);
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].slice(3), ['BC, Canada', 15, 4, 1530, 1]);
  markBikeParks(rows, [[50.04, -122.95], [50.05, -122.95], [50.06, -122.94]]);
  assert.equal(rows[0][7], 3);
  assert.deepEqual(centroid({ type: 'Point', coordinates: [3, 4] }), [3, 4]);
});

test('network rows dedupe nearby names', () => {
  const n = networkRows([
    { center: { lat: 44.0, lon: -121.3 }, tags: { name: 'Phil' } },
    { center: { lat: 44.001, lon: -121.301 }, tags: { name: 'Phil 2' } },
    { center: { lat: 45, lon: -121 }, tags: {} },
  ]);
  assert.equal(n.length, 1);
});

test('grass tint: open-ground colour ignores canopy, and grass only grows on green ground', async () => {
  const { groundTint, grassy } = await import('../src/decode.js');
  const N = 64, px = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) { const tree = i % 3 === 0; px.set(tree ? [30, 52, 30, 255] : [120, 132, 88, 255], i * 4); }
  const t = groundTint(px, N, N, 1);
  assert.deepEqual(t, [120, 132, 88]);
  assert.ok(grassy(t));
  assert.ok(!grassy([196, 160, 120]), 'desert');
  assert.ok(!grassy([228, 232, 236]), 'snow');
  assert.ok(!grassy([128, 128, 126]), 'rock');
  assert.ok(!grassy(null));
  const forest = new Uint8Array(N * N * 4); for (let i = 0; i < N * N; i++) forest.set([30, 52, 30, 255], i * 4);
  assert.equal(groundTint(forest, N, N, 1), null, 'all canopy: no open ground');
});

test('camera tree check: crowns block, trunks-only height and open ground do not', async () => {
  const { World } = await import('../src/world.js');
  const w = Object.create(World.prototype);
  w.treeGrid = new Map();
  w.indexTrees({ treePts: [10, 10, 100, 1, 8.4, 20, 100, 1] });   // trees at (10, 10) and (8.4, 20), ground 100 m, scale 1
  assert.equal(w.treeBlock(10.5, 104, 10), true);         // in the crown
  assert.equal(w.treeBlock(10.5, 100.5, 10), false);      // under the crown, by the trunk
  assert.equal(w.treeBlock(14, 104, 10), false);          // beside it
  assert.equal(w.treeBlock(10, 112, 10), false);          // above it
  assert.equal(w.treeBlock(7.6, 103, 20), true);          // a crown reaching into the neighbouring 8 m cell
});

test('field of view: narrower than before and capped on wide screens', async () => {
  const { baseFov } = await import('../src/scene.js');
  assert.equal(baseFov(16 / 9), 56);
  assert.equal(baseFov(9 / 16), 68);
  const h = (v, a) => (2 * Math.atan(Math.tan((v * Math.PI) / 360) * a) * 180) / Math.PI;
  for (const a of [16 / 9, 21 / 9, 32 / 9]) assert.ok(h(baseFov(a), a) <= 92.01, `horizontal view at ${a.toFixed(2)}`);
});
