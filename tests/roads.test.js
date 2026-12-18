// Roads (src/roads.js): OSM roads from the OpenFreeMap tiles, draped on the ground at the right width, facing
// the sky, bridges straight across, tunnels left out; the index finds them; riding on them is fast and smooth.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { roadsFromTile, roadEdges, roadMesh, RoadIndex, Roads, ROAD, roadMaterial } from '../src/roads.js';
import { roadSurface } from '../src/world.js';
import { makeFrame, lonToPx, latToPx } from '../src/geo.js';

test('roadsFromTile: road classes at their widths, tracks/paths/tunnels out, surfaces, bridges, lines', () => {
  const lat = 50.1, lon = -122.95, z = 14, frame = makeFrame(lat, lon);
  const tx = Math.floor(lonToPx(lon, z) / 256), ty = Math.floor(latToPx(lat, z) / 256);
  const line = [[100, 100], [900, 100]];
  const F = (tags) => ({ type: 2, tags, geom: [line] });
  const layers = { transportation: { extent: 4096, features: [
    F({ class: 'primary' }), F({ class: 'minor', surface: 'unpaved' }), F({ class: 'service', service: 'parking_aisle' }),
    F({ class: 'track' }), F({ class: 'path', subclass: 'path' }), F({ class: 'secondary', brunnel: 'tunnel' }),
    F({ class: 'tertiary', brunnel: 'bridge' }), F({ class: 'aerialway' }),
  ] } };
  const r = roadsFromTile(layers, z, tx, ty, frame);
  assert.deepEqual(r.map((x) => x.cls), ['primary', 'minor', 'service', 'tertiary']);
  assert.deepEqual(r.map((x) => x.w), [ROAD.WIDTH.primary, ROAD.WIDTH.minor, ROAD.PARKING, ROAD.WIDTH.tertiary]);
  assert.deepEqual(r.map((x) => x.paved), [true, false, true, true]);
  assert.deepEqual(r.map((x) => x.lined), [true, false, false, true]);
  assert.deepEqual(r.map((x) => x.bridge), [false, false, false, true]);
  const m = 40075016.7 * Math.cos(lat * Math.PI / 180) / 2 ** z / 4096;
  assert.ok(Math.abs(Math.hypot(r[0].pts[1][0] - r[0].pts[0][0], r[0].pts[1][1] - r[0].pts[0][1]) / (800 * m) - 1) < 0.01, 'length in metres');
});

test('roadEdges / roadMesh: full width at bends, faces the sky, follows the ground, bridges run straight', () => {
  const r = { cls: 'minor', w: 6, paved: true, lined: false, bridge: false, pts: [[0, 0], [30, 0], [30, 30]] };
  const E = roadEdges(r);
  for (const e of E) assert.ok(Math.hypot(e.lx - e.x, e.lz - e.z) >= 3 - 1e-9 && Math.hypot(e.rx - e.x, e.rz - e.z) >= 3 - 1e-9);
  // the 90° bend: the mitre corner is √2 x half width out (the edges meet, no gap)
  assert.ok(Math.abs(Math.hypot(E[1].lx - 30, E[1].lz) - 3 * Math.SQRT2) < 1e-9);
  assert.equal(E[2].s, 60);
  const ground = (x, z) => 100 + x * 0.1 + z * 0.05;
  const pos = [], rd = [];
  assert.equal(roadMesh(r, ground, pos, rd), true);
  assert.equal(rd.length, pos.length / 3 * 4);
  let area = 0;
  for (let k = 0; k < pos.length; k += 9) {
    const a = new THREE.Vector3(pos[k], pos[k + 1], pos[k + 2]), b = new THREE.Vector3(pos[k + 3], pos[k + 4], pos[k + 5]), c = new THREE.Vector3(pos[k + 6], pos[k + 7], pos[k + 8]);
    const n = b.clone().sub(a).cross(c.clone().sub(a));
    assert.ok(n.y > 0, 'faces up'); area += n.y / 2;
    for (const v of [a, b, c]) assert.ok(Math.abs(v.y - ground(v.x, v.z) - ROAD.LIFT) < 1e-6, 'draped LIFT above the ground');
  }
  // area: two 30 m legs 6 m wide around a mitred corner = 60 x 6 exactly
  assert.ok(Math.abs(area - 360) < 1e-6, `area ${area}`);
  for (let i = 0; i < rd.length; i += 4) { assert.ok(Math.abs(rd[i]) <= 3 + 1e-9); assert.equal(rd[i + 2], 3); assert.equal(rd[i + 3], 0); }
  assert.equal(roadMesh(r, (x) => (x > 20 ? null : 1), [], []), false, 'waits for the ground');
  // a bridge over a 20 m deep gully: straight from end to end, not down into it
  const br = { ...r, bridge: true, lined: true, pts: [[0, 0], [40, 0]] }, gully = (x) => (x > 5 && x < 35 ? 80 : 100), bp = [], brd = [];
  roadMesh(br, gully, bp, brd);
  for (let k = 1; k < bp.length; k += 3) assert.ok(Math.abs(bp[k] - (100 + ROAD.LIFT + 0.3)) < 1e-9);
  for (let i = 3; i < brd.length; i += 4) assert.equal(brd[i], 1, 'lined flag');
});

test('RoadIndex and Roads: on/at within the width, chunks built a slice at a time, far chunks hidden', () => {
  const a = { cls: 'primary', w: 9, paved: true, lined: true, bridge: false, pts: [[0, 0], [100, 0]] };
  const b = { cls: 'service', w: 3.5, paved: false, lined: false, bridge: false, pts: [[3000, 0], [3000, 50]] };
  const I = new RoadIndex([a, b]);
  assert.equal(I.at(50, 4.4), a); assert.equal(I.at(50, 4.6), null); assert.equal(I.at(50, 4.6, 0.5), a);
  assert.equal(I.at(3001.5, 20), b); assert.equal(I.at(-6, 0), null);
  const root = new THREE.Group(), R = new Roads(root);
  R.set([a, b]);
  assert.equal(R.chunks.size, 2); assert.equal(R.pending, 2);
  R.build(() => 0, 0); assert.equal(root.children.length, 1); assert.ok(R.dirty);
  R.build((x) => (x < 1000 ? 0 : null)); assert.equal(R.count, 1); assert.equal(R.pending, 1);
  R.touch(); R.build(() => 0); assert.equal(R.count, 2); assert.equal(R.pending, 0);
  R.update(0, 0);
  const vis = root.children.map((m) => m.visible);
  assert.deepEqual(vis, [true, false], 'the chunk 3 km away is hidden');
  R.update(3000, 0); assert.deepEqual(root.children.map((m) => m.visible), [false, true]);
  R.dispose(); assert.equal(root.children.length, 0);
});

test('riding on a road: asphalt grips and rolls best, gravel between it and the trail', () => {
  const p = roadSurface({ cls: 'minor', paved: true }, null), g = roadSurface({ cls: 'service', paved: false }, null);
  const trailRoll = 0.014, offRoll = 0.045;
  assert.ok(p.roll < g.roll && g.roll <= trailRoll + 0.005 && p.roll < trailRoll);
  assert.ok(p.grip > g.grip && p.rough < g.rough && g.rough < 0.6);
  assert.equal(p.onTrail, false); assert.equal(p.road, 'minor');
  assert.ok(g.roll < offRoll);
});

test('roadMaterial: shader hooks land in three.js Lambert', () => {
  const m = roadMaterial(), sh = { vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
  m.onBeforeCompile(sh);
  assert.match(sh.vertexShader, /attribute vec4 rd;[\s\S]*vRd = rd;/);
  assert.match(sh.fragmentShader, /varying vec4 vRd;[\s\S]*diffuseColor\.rgb = c;/);
  assert.ok(m.polygonOffset);
});
