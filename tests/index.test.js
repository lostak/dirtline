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

test('tree check: crowns block labels as drawn, never the camera; under, beside and above a crown is open', async () => {
  const { World } = await import('../src/world.js');
  const { SPRUCE, spruceRadius, CROWN_PAD } = await import('../src/foliage.js');
  const w = Object.create(World.prototype);
  w.treeGrid = new Map();
  w.indexTrees({ treePts: [10, 10, 100, 1, 8.4, 20, 100, 1] });   // trees at (10, 10) and (8.4, 20), ground 100 m, scale 1
  assert.equal(w.treeBlock(10.5, 104, 10), true);         // in the crown
  assert.equal(w.treeBlock(10.5, 100.5, 10), false);      // under the crown, by the trunk
  assert.equal(w.treeBlock(14, 104, 10), false);          // beside it
  assert.equal(w.treeBlock(10, 100 + SPRUCE.TOP + 0.3, 10), false);   // above it
  assert.equal(w.treeBlock(10, 100 + SPRUCE.TOP - 0.6, 10), true);    // the spire's tip
  assert.equal(w.treeBlock(7.4, 105, 20), true);          // a crown reaching into the neighbouring 8 m cell
  // the spruce's outline, above the round crown of a broadleaf: in just inside its radius, out just past it
  const r = spruceRadius(10) * CROWN_PAD.spruce;
  assert.equal(w.treeBlock(10 + r - 0.05, 110, 10), true); assert.equal(w.treeBlock(10 + r + 0.05, 110, 10), false);
  // the camera flies through branches (they dissolve in front of the rider: src/foliage.js) but not through walls
  assert.equal(w.sightBlock(10.5, 104, 10), false);
  w.buildings = { block: (x) => x > 50 };
  assert.equal(w.sightBlock(60, 104, 10), true); assert.equal(w.treeBlock(60, 104, 10), true);
});

test('field of view: narrower than before and capped on wide screens', async () => {
  const { baseFov } = await import('../src/scene.js');
  assert.equal(baseFov(16 / 9), 56);
  assert.equal(baseFov(9 / 16), 68);
  const h = (v, a) => (2 * Math.atan(Math.tan((v * Math.PI) / 360) * a) * 180) / Math.PI;
  for (const a of [16 / 9, 21 / 9, 32 / 9]) assert.ok(h(baseFov(a), a) <= 92.01, `horizontal view at ${a.toFixed(2)}`);
});

test('upload order: the ground photo round the rider never waits behind far meshes or re-meshes', async () => {
  const { UPLOAD } = await import('../src/world.js');
  // a tile's first mesh, then its imagery, then a refined re-mesh
  for (const r of [0, 1, 2, 3, 4]) assert.ok(UPLOAD.mesh(r, true) < UPLOAD.image(r) && UPLOAD.image(r) < UPLOAD.mesh(r, false));
  // the rider's tile and the next ring are photographed before any farther tile is meshed or re-meshed
  for (const near of [0, 1]) for (const far of [2, 3, 4]) {
    assert.ok(UPLOAD.image(near) < UPLOAD.mesh(far, true), `ring ${near} photo before ring ${far} mesh`);
    assert.ok(UPLOAD.image(near) < UPLOAD.mesh(far, false));
  }
  // ...and everything riding-tile comes before the backdrop (30, 40) and far view (45+) uploads, out to the spare ring
  assert.ok(UPLOAD.mesh(4, false) < 30 && UPLOAD.image(4) < 30);
  // a queue served lowest-first: a stream of re-meshes from arriving neighbours can't starve the rider's photo
  const Q = [...[3, 2, 1, 0, 1, 2].map((r) => ({ what: `remesh ${r}`, pri: UPLOAD.mesh(r, false) })), { what: 'photo 0', pri: UPLOAD.image(0) }, ...[3, 3, 2].map((r) => ({ what: `mesh ${r}`, pri: UPLOAD.mesh(r, true) }))];
  const order = Q.map((q, i) => [q, i]).sort((a, b) => a[0].pri - b[0].pri || a[1] - b[1]).map(([q]) => q.what);
  assert.equal(order[0], 'photo 0', order.join(', '));
});
