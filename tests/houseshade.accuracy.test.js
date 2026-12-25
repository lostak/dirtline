// Houses' shadows (src/houseshade.js), checked against rays of sun shot at the very triangles the houses are drawn with.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { HSH, HOUSE_GLSL, HOUSE_R, HouseField, HouseShade, houseShadeAt, hullOf, installHouseShade, solidsOf, wayOut } from '../src/houseshade.js';
import { GroundGrid, NMAX, TREE_TEX, TSH, installTreeShade } from '../src/treeshade.js';
import { installTerrainShade } from '../src/terrainshade.js';
import { buildingMesh, mesh } from '../src/buildings.js';
import { placeAt } from '../src/house-style.js';

const alps = placeAt(47.4, 12.8), riviera = placeAt(44.2, 8.3), unit = (x, y, z) => { const l = Math.hypot(x, y, z); return { x: x / l, y: y / l, z: z / l }; };
const RING = {
  box: (x, z, w = 12, d = 8, a = 0.4) => [[0, 0], [0, d], [w, d], [w, 0]].map(([p, q]) => [x + p * Math.cos(a) - q * Math.sin(a), z + p * Math.sin(a) + q * Math.cos(a)]),
  ell: (x, z) => [[0, 0], [0, 16], [8, 16], [8, 9], [18, 9], [18, 0]].map(([p, q]) => [x + p, z + q]),
  odd: (x, z) => [[0, 0], [-4, 14], [9, 20], [14, 12], [8, 9], [16, 2]].map(([p, q]) => [x + p, z + q]),
};
const house = (id, outer, h, ground, place = alps, more = {}) => { const b = { id, outer, holes: [], h, known: true, ...more }, M = mesh(), low = outer.map(([x, z]) => ground(x, z)); buildingMesh(b, Math.min(...low), M, place, low); b.tris = M.pos; return b; };
// is the sun hidden from p by these triangles?
const hidden = (houses, [px, py, pz], s) => houses.some(({ tris: T }) => { for (let i = 0; i < T.length; i += 9) {
  const ax = T[i], ay = T[i + 1], az = T[i + 2], e1x = T[i + 3] - ax, e1y = T[i + 4] - ay, e1z = T[i + 5] - az, e2x = T[i + 6] - ax, e2y = T[i + 7] - ay, e2z = T[i + 8] - az, hx = s.y * e2z - s.z * e2y, hy = s.z * e2x - s.x * e2z, hz = s.x * e2y - s.y * e2x, a = e1x * hx + e1y * hy + e1z * hz; if (Math.abs(a) < 1e-9) continue;
  const f = 1 / a, qx = px - ax, qy = py - ay, qz = pz - az, u = f * (qx * hx + qy * hy + qz * hz); if (u < 0 || u > 1) continue; const cx = qy * e1z - qz * e1y, cy = qz * e1x - qx * e1z, cz = qx * e1y - qy * e1x, v = f * (s.x * cx + s.y * cy + s.z * cz); if (v < 0 || u + v > 1) continue;
  if (f * (e2x * cx + e2y * cy + e2z * cz) > 0.05) return true;
} return false; });
const cast = (houses, sun, ground, n = 256) => {
  const x0 = -64, z0 = -64, gn = n * HSH.CELL / TSH.GCELL + 1, G = new GroundGrid(gn, TSH.GCELL, x0, z0); for (let j = 0; j < gn; j++) for (let i = 0; i < gn; i++) G.h[j * gn + i] = ground(x0 + i * TSH.GCELL, z0 + j * TSH.GCELL);
  const hl = Math.hypot(sun.x, sun.z), run = Math.min(TSH.MAX_RUN, hl / sun.y), dx = sun.x / hl * run, dz = sun.z / hl * run, F = new HouseField(n, HSH.CELL, x0, z0); for (const b of houses) for (const s of solidsOf(b)) for (const _ of F.stamp(s, dx, dz, G)) ;
  return (x, y, z) => houseShadeAt(F, G, x, y, z, dx, dz);
};
const inRing = (r, x, z) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < (r[j][0] - r[i][0]) * (z - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };

test('on the ground: shade where a drawn house hides the sun and nowhere else, for every kind of roof, level or on a slope', () => {
  const flat = () => 0, slope = (x, z) => 50 + 0.18 * x - 0.1 * z, seen = new Set();
  for (const ground of [flat, slope]) for (const sun of [unit(0.5, 0.75, 0.35), unit(-0.7, 0.45, 0.5), unit(0.1, 0.5, -0.9)]) for (const [id, ring, h, place, more] of [[1, RING.box(-6, -4), 6, alps], [7, RING.box(-6, -4), 9, riviera], [3, RING.ell(-9, -8), 7, alps], [5, RING.odd(-6, -9), 8, riviera], [11, RING.box(-6, -4, 22, 10), 9, alps, { church: true }]]) {
    const b = house(id, ring, h, ground, place, more), at = cast([b], sun, ground); seen.add(b.roof); let wrong = 0, n = 0, dark = 0;
    for (let x = -45; x <= 45; x += 1.7) for (let z = -45; z <= 45; z += 1.7) {
      if (inRing(ring, x, z)) continue; const y = ground(x, z), near = [[0, 0], [0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8]].map(([a, c]) => hidden([b], [x + a, ground(x + a, z + c) + 0.02, z + c], sun)); if (near.some((v) => v !== near[0])) continue;   // (its soft edge)
      n++; const v = at(x, y, z); if (near[0]) { dark++; if (v > 0.15) wrong++; } else if (v < 0.85) wrong++;
    }
    assert.ok(dark > 15, `house ${id}: ${dark} in the shade`); assert.ok(wrong <= n * 0.004, `house ${id} (${b.roof}): ${wrong} of ${n} wrong, ${dark} in the shade`);
  }
  assert.ok(seen.size >= 3, [...seen].join());
});

test('a house stands in its own light: walls and roofs the sun falls on are bright, right down to the ground and up to the eaves', () => {
  const flat = () => 0; let n = 0;
  for (const sun of [unit(0.5, 0.75, 0.35), unit(-0.7, 0.4, 0.5)]) for (const [id, ring, h] of [[1, RING.box(-6, -4), 6], [2, RING.box(-6, -4, 14, 9, 1.1), 10], [3, RING.ell(-9, -8), 7]]) {
    const b = house(id, ring, h, flat), at = cast([b], sun, flat), T = b.tris;
    for (let i = 0; i < T.length; i += 9) {
      const N = new THREE.Vector3(T[i + 3] - T[i], T[i + 4] - T[i + 1], T[i + 5] - T[i + 2]).cross(new THREE.Vector3(T[i + 6] - T[i], T[i + 7] - T[i + 1], T[i + 8] - T[i + 2])).normalize(); if (N.x * sun.x + N.y * sun.y + N.z * sun.z < 0.25) continue;
      for (const [u, v] of [[0.1, 0.1], [0.3, 0.3], [0.6, 0.2], [0.2, 0.7], [0.05, 0.9]]) { const p = [0, 1, 2].map((k) => T[i + k] + (T[i + 3 + k] - T[i + k]) * u + (T[i + 6 + k] - T[i + k]) * v); if (p[1] < 0.1 || hidden([b], p.map((q, k) => q + [N.x, N.y, N.z][k] * 0.02), sun)) continue; n++; assert.ok(at(...p) > 0.75, `house ${id} at ${p.map((q) => q.toFixed(1))}: ${at(...p).toFixed(2)}`); }
    }
  }
  assert.ok(n > 60, `${n} spots`);
});

test('the house across the road is shaded as far up as the shadow climbs', () => {
  const flat = () => 0, sun = unit(0, 0.6, 0.8), A = house(1, RING.box(-10, 1, 20, 8, 0), 9, flat, riviera), B = house(2, RING.box(-10, -12, 20, 8, 0), 9, flat, riviera), at = cast([A, B], sun, flat);
  let low = 0, high = 0; for (let y = 0.3; y < 8; y += 0.25) { const p = [0, y, -4], h = hidden([A], p, sun), v = at(...p); if (h) { low = y; if (!hidden([A], [0, y + 0.8, -4], sun)) continue; assert.ok(v < 0.2, `${y} m up: ${v.toFixed(2)}`); } else { high ||= y; if (y > high + 0.6) assert.ok(v > 0.8, `${y} m up, in the sun: ${v.toFixed(2)}`); } }
  assert.ok(low > 1 && high < 7, `shade up to ${low} m`);
  // a rider in between, and one on the far side of it
  assert.ok(at(0, 1, -1) < 0.1); assert.ok(at(0, 1, 18) > 0.99);
});

test('the hull and the way out of a block', () => {
  assert.equal(hullOf([[0, 0], [2, 0], [2, 2], [0, 2], [1, 1], [1, 0]]).length, 4);
  const s = { foot: [[0, 0], [0, 4], [4, 4], [4, 0]], planes: [[5, 0, 0]] };
  assert.ok(Math.abs(wayOut(s, -1, 0, 2, 1, 0) - 5) < 1e-9, 'out through the roof'); assert.ok(Math.abs(wayOut(s, -3, 0, 2, 2, 0) - 3.5) < 1e-9, 'out through the far wall'); assert.equal(wayOut(s, -1, 0, 9, 1, 0), 0); assert.equal(wayOut(s, 5, 0, 2, 1, 0), 0, 'behind'); assert.equal(wayOut(s, -8, 0, 2, 1, 0), 0, 'over it');
});

test('the driver: a slice a frame, again only when it must, nothing asked of the shader where there is no house', () => {
  const flat = () => 10, list = []; for (let i = 0; i < 60; i++) list.push(house(i + 1, RING.box((i % 10) * 24 - 120, Math.floor(i / 10) * 24 - 70), 7, flat)); const world = { ground: flat, buildings: { list, built: 1 } }, H = new HouseShade(null), sun = unit(0.5, 0.6, 0.3); let now = 0, frames = 0;
  const go = (x, z, s = sun) => { H.update(world, x, z, s, (now += 16)); for (let k = 0; k < 5000 && H.job; k++) { frames++; H.update(world, x, z, s, (now += 16)); } };
  go(0, 0); assert.equal(H.builds, 1); assert.ok(frames > 5, `${frames} frames`); assert.equal(HOUSE_R[3], 1); assert.ok(TREE_TEX.occ.layerUpdates.has(1)); let any = 0; for (let k = NMAX * NMAX * 2; k < NMAX * NMAX * 4; k += 2) any = Math.max(any, TREE_TEX.occ.image.data[k]); assert.equal(any, 255);
  go(10, 0); assert.equal(H.builds, 1, 'a few metres on'); go(HSH.N * HSH.CELL * HSH.MOVE + 2, 0); assert.equal(H.builds, 2); go(40, 0, unit(0.5, 0.5, 0.3)); assert.equal(H.builds, 3, 'the sun moved');
  world.buildings.built++; now += HSH.WAIT; go(40, 0, unit(0.5, 0.5, 0.3)); assert.equal(H.builds, 4, 'a house was built');
  go(5000, 0); assert.equal(HOUSE_R[3], 0, 'none about'); assert.equal(H.at(5000, 10, 0), 1); const was = H.builds; go(5001, 0); assert.equal(H.builds, was);
  go(0, 0, unit(1, 0.01, 0)); assert.equal(H.field, null, 'the sun is down');
});

test('every lit material asks it, through the trees\' look-up, with the same numbers', () => {
  installTerrainShade(THREE); installTreeShade(THREE); installHouseShade(THREE); assert.equal(installHouseShade(THREE), false);
  const L = THREE.ShaderChunk.lights_pars_begin; assert.ok(L.indexOf('float houseShade(') < L.indexOf('vec2 crownShade(') && L.indexOf('vec2 crownShade(') < L.indexOf('vec2 treeShade(')); assert.equal(L.split('vec2 treeShade(vec3 wp)').length, 2);
  for (const v of [`${HSH.HIGH.toFixed(1)}`, HSH.DARK.toFixed(2), HSH.EDGE.toFixed(3)]) assert.ok(HOUSE_GLSL.includes(v)); assert.equal(THREE.ShaderLib.lambert.uniforms.houseR.value, HOUSE_R);
});

test('a shadow\'s edge is a straight line at any angle to the texels, and no more than about half a metre soft', () => {
  const flat = () => 0;
  for (const turn of [0.08, 0.21, 0.4, 0.7]) {
    // the sun square onto the long side of a flat-roofed block: the far edge of its shadow runs along that side
    const h = 6, sun = unit(-Math.sin(turn), 1, Math.cos(turn)), ring = RING.box(-15, -4, 30, 8, turn), at = cast([house(2, ring, h, flat, alps, { form: 'flat' })], sun, flat), out = [sun.x, sun.z].map((v) => -v / Math.hypot(sun.x, sun.z)), along = [-out[1], out[0]], m = [0, 1].map((k) => ring.reduce((s, p) => s + p[k], 0) / 4), cross = [], soft = [];
    for (let a = -9; a <= 9; a += 0.17) {
      const v = (t) => at(m[0] + along[0] * a + out[0] * t, 0, m[1] + along[1] * a + out[1] * t), first = (lim) => { let t = 6; while (v(t) < lim && t < 25) t += 0.02; return t; };
      cross.push(first(0.5)); soft.push(first(0.9) - first(0.1));
    }
    const mid = cross.reduce((s, v) => s + v, 0) / cross.length, off = Math.max(...cross.map((v) => Math.abs(v - mid)));
    assert.ok(mid > 7 && mid < 24, `turn ${turn}: edge at ${mid}`); assert.ok(off < 0.08, `turn ${turn}: up to ${off.toFixed(2)} m off a straight line`); assert.ok(Math.max(...soft) < 0.65, `turn ${turn}: ${Math.max(...soft).toFixed(2)} m soft`);
  }
});
