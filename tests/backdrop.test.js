// The far mountains (world.js backdrop): an adaptive mesh at full DEM resolution keeps ridgelines and summits
// within BACK_TOL of the real terrain, for no more triangles than the old regular 64-segment grid that shaved
// sharp summits by up to ~110 m; labels and sight lines use the same heights (world.drawnGround).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildGrid, buildAdaptive } from '../src/grid.js';
import { makeFrame, lonToPx, latToPx } from '../src/geo.js';

// a z11 tile with two sharp peaks on a rolling base: a store shaped like Terrain (atPx in global pixels)
const lat = 50.08, lon = -122.95, z = 11, frame = makeFrame(lat, lon);
const tx = Math.floor(lonToPx(lon, z) / 256), ty = Math.floor(latToPx(lat, z) / 256);
const peaks = [[tx * 256 + 101.3, ty * 256 + 77.6, 900], [tx * 256 + 190.2, ty * 256 + 160.9, 700]];
const H = (px, py) => {
  let h = 1200 + 60 * Math.sin(px * 0.05) * Math.cos(py * 0.04);
  for (const [cx, cy, a] of peaks) h += a * Math.max(0, 1 - Math.hypot(px - cx, py - cy) / 30);   // ~1.5 km wide cones, sharp tops
  return h;
};
const store = { fallback: 0, atPx: (px, py) => H(px - 0.5, py - 0.5) };

test('backdrop: the adaptive mesh keeps both summits within the tolerance, the 64 grid shaves them; no more triangles', () => {
  const tol = 15, drop = 4;
  const grid = buildGrid(frame, store, z, tx, ty, 64, drop), ad = buildAdaptive(frame, store, z, tx, ty, 256, drop, { fx: 0, fy: 0, floor: tol, perM: 0 });
  const top = (g) => { let m = -1e9; for (let i = 1; i < g.pos.length; i += 3) m = Math.max(m, g.pos[i]); return m; };
  const trueTop = Math.max(...[...Array(257 * 257).keys()].map((k) => store.atPx(tx * 256 + (k % 257), ty * 256 + Math.floor(k / 257)))) - drop;
  assert.ok(trueTop - top(ad) <= tol, `adaptive summit ${top(ad).toFixed(0)} vs DEM ${trueTop.toFixed(0)}`);
  assert.ok(trueTop - top(grid) > 40, `the old grid shaved it: ${top(grid).toFixed(0)} vs ${trueTop.toFixed(0)}`);
  assert.ok(ad.idx.length <= grid.idx.length, `${ad.idx.length / 3} vs ${grid.idx.length / 3} triangles`);
});

test('drawnGround: riding tiles inside the built square, the backdrop (sunk BACK_DROP) outside it, null where neither is in', async () => {
  const { World } = await import('../src/world.js');
  const THREE = await import('../vendor/three.module.min.js');
  const w = Object.create(World.prototype);
  w.hole = { value: new THREE.Vector4(-100, -100, 100, 100) };
  w.terrain = { has: (x, z) => Math.abs(x) < 3000 && Math.abs(z) < 3000, ground: () => 1500 };
  w.bstore = { has: (x, z) => Math.abs(x) < 20000 && Math.abs(z) < 20000, ground: () => 1480 };
  w.farRoot = { visible: false }; w.fstore = { has: (x, z) => Math.abs(x) < 70000 && Math.abs(z) < 70000, ground: () => 2100 };
  assert.equal(w.drawnGround(0, 0), 1500, 'inside the built square: the riding mesh');
  assert.equal(w.drawnGround(1000, 0), 1476, 'outside it the backdrop is what shows, 4 m under');
  assert.equal(w.drawnGround(15000, 0), 1476);
  assert.equal(w.drawnGround(30000, 0), null, 'far view not showing: nothing drawn out there');
  w.farRoot.visible = true;
  assert.equal(w.drawnGround(30000, 0), 2100, 'far view showing: its ground (not sunk; it has its own pass)');
  assert.equal(w.drawnGround(15000, 0), 1476, 'the nearer backdrop still wins where it is');
  assert.equal(w.drawnGround(90000, 0), null);
  w.farRoot.visible = false;
  w.bstore = { has: () => false };
  assert.equal(w.drawnGround(1000, 0), 1500, 'no backdrop yet: the riding tiles');
});
