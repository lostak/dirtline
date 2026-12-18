// Adaptive terrain meshes (src/rtin.js, src/grid.js buildAdaptive): watertight, upward, and never further off
// the true ground than the tolerance allows at that distance from the rider.
import test from 'node:test';
import assert from 'node:assert/strict';
import { rtinErrors, rtinMesh, tolerance, distanceField } from '../src/rtin.js';
import { buildGrid, buildAdaptive } from '../src/grid.js';
import { makeFrame, tileAt } from '../src/geo.js';
import { Terrain } from '../src/terrain.js';

// a rough mountainside: ridges, gullies and bumps at several scales (metres), size = 2^k + 1
function mountain(size, seed = 1) {
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let v = 1500 - y * 2.2 + 40 * Math.sin(x * 0.045 + seed) * Math.cos(y * 0.031);
    v += 9 * Math.sin(x * 0.21 + y * 0.13 + seed * 2) + 2.5 * Math.sin(x * 0.37 - y * 0.29);
    v += Math.abs(x - 90) < 4 ? -6 * (1 - Math.abs(x - 90) / 4) : 0;            // a sharp gully
    h[y * size + x] = v;
  }
  return h;
}
// every grid point: how far the mesh is from it (the triangle that holds it, interpolated)
function worstOff(h, size, tri, allow) {
  let worst = 0;
  for (let t = 0; t < tri.length; t += 3) {
    const P = [tri[t], tri[t + 1], tri[t + 2]].map((g) => [g % size, Math.floor(g / size), h[g]]);
    const [A, B, C] = P;
    const minX = Math.min(A[0], B[0], C[0]), maxX = Math.max(A[0], B[0], C[0]), minY = Math.min(A[1], B[1], C[1]), maxY = Math.max(A[1], B[1], C[1]);
    const det = (B[1] - C[1]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[1] - C[1]);
    for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
      const l1 = ((B[1] - C[1]) * (x - C[0]) + (C[0] - B[0]) * (y - C[1])) / det, l2 = ((C[1] - A[1]) * (x - C[0]) + (A[0] - C[0]) * (y - C[1])) / det, l3 = 1 - l1 - l2;
      if (l1 < -1e-9 || l2 < -1e-9 || l3 < -1e-9) continue;
      const off = Math.abs(l1 * A[2] + l2 * B[2] + l3 * C[2] - h[y * size + x]);
      worst = Math.max(worst, off / allow(x, y));
    }
  }
  return worst;   // ≤ 1 means within tolerance everywhere
}
// watertight: every edge inside the tile is shared by exactly two triangles (a T-junction leaves a long edge alone)
function openEdges(tri, size) {
  const count = new Map(), t = size - 1;
  for (let k = 0; k < tri.length; k += 3) for (let e = 0; e < 3; e++) {
    const a = tri[k + e], b = tri[k + (e + 1) % 3], key = a < b ? a * 1e6 + b : b * 1e6 + a;
    count.set(key, (count.get(key) || 0) + 1);
  }
  let open = 0;
  for (const [key, c] of count) {
    const a = Math.floor(key / 1e6), b = key % 1e6, ax = a % size, ay = Math.floor(a / size), bx = b % size, by = Math.floor(b / size);
    const onBorder = (ax === bx && (ax === 0 || ax === t)) || (ay === by && (ay === 0 || ay === t));
    if (c !== 2 && !(c === 1 && onBorder)) open++;
  }
  return open;
}
const upward = (tri, size) => {
  for (let k = 0; k < tri.length; k += 3) {
    const [a, b, c] = [tri[k], tri[k + 1], tri[k + 2]].map((g) => [g % size, Math.floor(g / size)]);
    // three.js up (+y) with x east and z = grid y south: (b - a) x (c - a) has y = dz1*dx2 - dx1*dz2 > 0
    if ((b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) <= 0) return false;
  }
  return true;
};

test('splitting everything keeps every grid triangle; the mesh is watertight and faces up', () => {
  const S = 33, h = mountain(S), err = rtinErrors(h, S);
  const tri = rtinMesh(err, S, () => -1);
  assert.equal(tri.length / 3, 32 * 32 * 2);
  assert.equal(openEdges(tri, S), 0);
  assert.ok(upward(tri, S));
  assert.equal(worstOff(h, S, tri, () => 1e-6), 0);
});

test('a fixed tolerance: no grid point is more than that far from the mesh, no cracks, far fewer triangles', () => {
  const S = 257, h = mountain(S), err = rtinErrors(h, S);
  for (const eps of [0.05, 0.3, 1.5]) {
    const tri = rtinMesh(err, S, () => eps);
    assert.ok(worstOff(h, S, tri, () => eps) <= 1 + 1e-6, `eps ${eps}`);
    assert.equal(openEdges(tri, S), 0, `eps ${eps}: cracks`);
    assert.ok(upward(tri, S));
  }
  assert.ok(rtinMesh(err, S, () => 0.3).length / 3 < 131072 * 0.6);
});

test('distance-based tolerance: within `floor` around the rider, within perM x distance beyond, still watertight', () => {
  const S = 257, h = mountain(S, 3), err = rtinErrors(h, S), unit = 6.1;
  for (const [fx, fy] of [[128, 128], [10, 240], [-60, 128], [300, -40]]) {
    const o = { fx, fy, unit, floor: 0.04, perM: 0.0012 };
    const tri = rtinMesh(err, S, tolerance(o));
    const allow = (x, y) => Math.max(o.floor, Math.hypot(x - fx, y - fy) * unit * o.perM);
    assert.ok(worstOff(h, S, tri, allow) <= 1 + 1e-6, `focus ${fx},${fy}`);
    assert.equal(openEdges(tri, S), 0, `focus ${fx},${fy}: cracks`);
    assert.ok(upward(tri, S));
  }
  // an inner tile at ~1 px is a small fraction of the full grid; a neighbour seen from 400 m away even less
  const inner = rtinMesh(err, S, tolerance({ fx: 128, fy: 128, unit, floor: 0.04, perM: 0.0012 })).length / 3;
  const outer = rtinMesh(err, S, tolerance({ fx: -65, fy: 128, unit, floor: 0.04, perM: 0.0012 })).length / 3;
  assert.ok(inner < 131072 * 0.4, `inner ${inner}`);
  assert.ok(outer < inner, `outer ${outer} vs inner ${inner}`);
});

test('cells near a trail keep a quarter of the tolerance (ribbons never sink into a coarse triangle)', () => {
  const S = 129, h = mountain(S, 5), err = rtinErrors(h, S), unit = 12;
  const mask = new Uint8Array(S * S); for (let y = 0; y < S; y++) mask[y * S + 100] = 1;   // a trail down x = 100
  const D = distanceField(mask, S);
  assert.equal(D[50 * S + 100], 0); assert.equal(D[50 * S + 97], 3); assert.ok(Math.abs(D[10 * S + 103] - 3) < 1e-6);
  const o = { fx: 0, fy: 64, unit, floor: 0.05, perM: 0.003, near: (mx, my, r) => D[my * S + mx] <= r + 1, nearTol: (d) => Math.max(0.05, d * 0.003 * 0.25) };
  const tri = rtinMesh(err, S, tolerance(o));
  assert.equal(openEdges(tri, S), 0);
  const allow = (x, y) => (Math.abs(x - 100) <= 1 ? Math.max(0.05, Math.hypot(x, y - 64) * unit * 0.003 * 0.25) : Infinity);
  assert.ok(worstOff(h, S, tri, allow) <= 1 + 1e-6, 'trail cells');
  const plain = rtinMesh(err, S, tolerance({ ...o, near: null })).length;
  assert.ok(tri.length > plain, 'the trail adds detail');
});

test('buildAdaptive: same heights and normals as the full grid at every vertex it keeps, a skirt 25 m under each border vertex', () => {
  const f = makeFrame(50.1, -122.95), T = new Terrain(f, 14), { tx, ty } = tileAt(f, 14, 0, 0);
  const S = 257, m = mountain(S, 7), hts = new Float32Array(65536);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) hts[y * 256 + x] = m[y * S + x];
  for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) T.setTile(tx + dx, ty + dy, dx || dy ? new Float32Array(65536).fill(1300) : hts);
  const full = buildGrid(f, T, 14, tx, ty, 64), cache = {};
  const ad = buildAdaptive(f, T, 14, tx, ty, 64, 0, { fx: 32, fy: 32, floor: 0.04, perM: 0.0012, cache });
  const n = 65, key = (x, z) => `${x.toFixed(3)},${z.toFixed(3)}`, byPos = new Map();
  for (let k = 0; k < n * n; k++) byPos.set(key(full.pos[k * 3], full.pos[k * 3 + 2]), k);
  const nv = ad.pos.length / 3; let tops = 0, skirts = 0;
  for (let k = 0; k < nv; k++) {
    const g = byPos.get(key(ad.pos[k * 3], ad.pos[k * 3 + 2]));
    assert.ok(g !== undefined, 'every vertex sits on the grid');
    const dy = full.pos[g * 3 + 1] - ad.pos[k * 3 + 1];
    if (Math.abs(dy) < 1e-4) tops++; else { assert.ok(Math.abs(dy - 25) < 1e-4, `skirt drop ${dy}`); skirts++; }
    for (let a = 0; a < 3; a++) assert.ok(Math.abs(full.nor[g * 3 + a] - ad.nor[k * 3 + a]) < 1e-5, 'normal');
  }
  assert.ok(skirts >= 4 * 2 && tops > skirts);
  assert.ok(ad.idx.length < full.idx.length, `${ad.idx.length / 3} vs ${full.idx.length / 3} triangles`);
  assert.ok(Math.max(...ad.idx) < nv);
  // the cache is reused: a second build with the rider elsewhere needs no new error map
  const err = cache.err;
  buildAdaptive(f, T, 14, tx, ty, 64, 0, { fx: 60, fy: 5, floor: 0.04, perM: 0.0012, cache });
  assert.equal(cache.err, err);
});
