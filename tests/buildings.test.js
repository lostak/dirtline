// Buildings (src/buildings.js): OSM footprints extruded on the lowest ground under them, walls facing out,
// roofs facing the sky (hip on houses, flat on big ones), one copy per building across tiles.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { buildingsFromTile, buildingMesh, Buildings, BUILDING } from '../src/buildings.js';
import { ringArea } from '../src/water.js';
import { makeFrame, lonToPx, latToPx } from '../src/geo.js';

const sq = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];
const tri = (pos, k) => { const a = new THREE.Vector3(pos[k], pos[k + 1], pos[k + 2]), b = new THREE.Vector3(pos[k + 3], pos[k + 4], pos[k + 5]), c = new THREE.Vector3(pos[k + 6], pos[k + 7], pos[k + 8]); return { a, b, c, n: b.clone().sub(a).cross(c.clone().sub(a)), m: a.clone().add(b).add(c).divideScalar(3) }; };

test('buildingsFromTile: heights, defaults, tiny sheds and lifted parts out, each building once', () => {
  const lat = 50.1, lon = -122.95, z = 14, frame = makeFrame(lat, lon);
  const tx = Math.floor(lonToPx(lon, z) / 256), ty = Math.floor(latToPx(lat, z) / 256);
  const layers = { building: { extent: 4096, features: [
    { type: 3, tags: { render_height: 14 }, geom: [sq(100, 100, 140, 140)] },            // ~15 m square lodge
    { type: 3, tags: {}, geom: [sq(300, 300, 330, 320)] },                                // no height: default
    { type: 3, tags: {}, geom: [sq(500, 500, 504, 504)] },                                // 1.5 m shed: out
    { type: 3, tags: { render_height: 9, render_min_height: 5 }, geom: [sq(700, 700, 760, 760)] }, // walkway
    { type: 3, tags: {}, geom: [sq(-30, 200, 20, 240)] },                                 // starts in the buffer: neighbour's
  ] } };
  const b = buildingsFromTile(layers, z, tx, ty, frame);
  assert.equal(b.length, 2);
  assert.equal(b[0].h, 14); assert.equal(b[1].h, BUILDING.DEFAULT_H);
  const m = 40075016.7 * Math.cos(lat * Math.PI / 180) / 2 ** z / 4096;               // metres per tile unit
  assert.ok(Math.abs(Math.abs(ringArea(b[0].outer)) / (40 * m) ** 2 - 1) < 0.02, 'footprint area in m²');
});

test('buildingMesh: walls from below the ground to the roofline facing out; hip roof on a house, flat on a hall', () => {
  for (const [w, d, h, hip] of [[10, 8, 6, true], [40, 25, 12, false]]) {
    const b = { outer: [[0, 0], [w, 0], [w, d], [0, d]], holes: [], h, id: 7 };
    for (const outer of [b.outer, [...b.outer].reverse()]) {                     // either winding in the data
      const pos = [], col = [];
      assert.equal(buildingMesh({ ...b, outer }, 100, pos, col), hip);
      assert.equal(pos.length, col.length);
      let roofArea = 0, walls = 0, maxY = -Infinity;
      for (let k = 0; k < pos.length; k += 9) {
        const t = tri(pos, k); maxY = Math.max(maxY, t.a.y, t.b.y, t.c.y);
        if (Math.abs(t.n.y) < 1e-9) {                                             // a wall: normal points away from the middle
          walls++;
          assert.ok(t.n.x * (t.m.x - w / 2) + t.n.z * (t.m.z - d / 2) > 0, 'wall faces out');
          assert.ok(Math.min(t.a.y, t.b.y, t.c.y) >= 100 - BUILDING.SINK - 1e-9 && Math.max(t.a.y, t.b.y, t.c.y) <= 100 + h + 1e-9);
        } else { assert.ok(t.n.y > 0, 'roof faces the sky'); roofArea += Math.hypot(t.n.x, t.n.z, t.n.y) / 2 * (t.n.y / Math.hypot(t.n.x, t.n.y, t.n.z)); }
      }
      assert.equal(walls, 8);
      assert.ok(Math.abs(roofArea - w * d) < 1e-6, `roof covers the footprint: ${roofArea}`);
      // hip: ridge over the centroid at PITCH x the shortest centre-to-corner distance (all corners equal here)
      if (hip) assert.ok(Math.abs(maxY - (100 + h + Math.max(1.2, Math.hypot(w / 2, d / 2) * BUILDING.PITCH))) < 1e-9, `ridge ${maxY}`);
      else assert.ok(Math.abs(maxY - (100 + h)) < 1e-9, 'flat roof at the roofline');
    }
  }
});

test('Buildings: sits on the lowest ground under it, waits for ground, inside() for planting', () => {
  const root = new THREE.Group(), B = new Buildings(root);
  const a = { outer: [[0, 0], [10, 0], [10, 8], [0, 8]], holes: [], h: 6, id: 1 }, c = { outer: [[100, 0], [110, 0], [110, 8], [100, 8]], holes: [], h: 6, id: 2 };
  B.set([a, c, { ...a }]);
  assert.equal(B.list.length, 2, 'duplicates from overlapping tiles dropped');
  const g = (x) => 500 + x * 0.2;                                                  // slope: lowest corner at x = 0
  B.build((x, z) => (x < 50 ? g(x) : null));
  assert.equal(B.count, 1); assert.equal(B.pending, 1); assert.ok(B.dirty);
  B.build(g);
  assert.equal(B.count, 2); assert.ok(!B.dirty);
  const P = root.children[0].geometry.attributes.position;
  let lo = Infinity; for (let i = 0; i < P.count; i++) if (P.getX(i) <= 10) lo = Math.min(lo, P.getY(i));
  assert.ok(Math.abs(lo - (500 - BUILDING.SINK)) < 1e-3, `walls start ${lo}`);
  assert.equal(B.inside(5, 4), true); assert.equal(B.inside(50, 4), false);
  B.dispose(); assert.equal(root.children.length, 0);
});
