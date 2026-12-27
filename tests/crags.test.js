// Crags (src/crags.js): big half-buried rocks break out of steep faces only (none on ordinary slopes), more
// the steeper it is, never on trails, in forest or on water; each leans into its face; two LODs by distance.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { plantCrags, cragOdds, cragGeometry, Crags, CRAGS } from '../src/crags.js';

// a plane rising along +x at the given slope (rise per metre)
const plane = (slope, extra = {}) => ({ has: () => true, ground: (x) => 1000 + x * slope, clear: () => true, open: () => true, ...extra });
const count = (w, n = 6) => { let c = 0, sites = 0; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { c += plantCrags(w, i, j).rocks.length / 8; } sites = n * n * (CRAGS.CHUNK / CRAGS.S) ** 2; return { c, share: c / sites }; };

test('cragOdds: nothing on ordinary slopes, rising past ~39°, full at ~56°, thinning to none on a sheer wall', () => {
  assert.equal(cragOdds(0.3), 0); assert.equal(cragOdds(0.79), 0);
  assert.ok(cragOdds(1.1) > 0 && cragOdds(1.1) < CRAGS.ODDS);
  assert.equal(cragOdds(1.5), CRAGS.ODDS); assert.equal(cragOdds(2.3), 0); assert.equal(cragOdds(3), 0);
  assert.ok(cragOdds(1.9) > CRAGS.ODDS * 0.4 && cragOdds(1.9) < CRAGS.ODDS * 0.6);
});

test('plantCrags: none on a 30° slope, the expected share on 56° and 60° faces, sitting on the ground and leaning downhill', () => {
  assert.equal(count(plane(0.58)).c, 0);
  for (const slope of [1.5, 1.7]) { const { c, share } = count(plane(slope)); assert.ok(Math.abs(share - cragOdds(slope)) < 0.05, `${c} crags, ${(share * 100).toFixed(1)}% of sites at ${slope}`); }
  const r = plantCrags(plane(1.7), 2, 3).rocks;
  for (let k = 0; k < r.length; k += 8) {
    assert.ok(Math.abs(r[k + 1] - (1000 + r[k] * 1.7)) < 1e-3, 'on the ground');
    assert.ok(r[k + 3] >= CRAGS.MIN && r[k + 3] <= CRAGS.MAX, `radius ${r[k + 3]}`);
    assert.ok(Math.abs(r[k + 5] + 1) < 1e-6 && Math.abs(r[k + 6]) < 1e-6, 'downhill is -x on a face rising along +x');
  }
});

test('plantCrags: trails, forest and water keep them off; unloaded ground is retried later', () => {
  assert.equal(count(plane(1.7, { clear: () => false })).c, 0);
  assert.equal(count(plane(1.7, { open: () => false })).c, 0);
  const p = plantCrags(plane(1.7, { has: () => false }), 0, 0);
  assert.equal(p.rocks.length, 0); assert.equal(p.incomplete, true);
  assert.equal(plantCrags(plane(1.7), 0, 0).incomplete, false);
});

test('cragGeometry: blocky and cheap (80 / 20 triangles), flat-topped, wider at the buried base', () => {
  const near = cragGeometry(1), far = cragGeometry(0);
  assert.equal(near.attributes.position.count / 3, 80); assert.equal(far.attributes.position.count / 3, 20);
  const P = near.attributes.position; let top = -9, baseW = 0, topW = 0;
  for (let i = 0; i < P.count; i++) { const y = P.getY(i), r = Math.hypot(P.getX(i), P.getZ(i)); top = Math.max(top, y); if (y < -0.3) baseW = Math.max(baseW, r); if (y > 0.3) topW = Math.max(topW, r); }
  assert.ok(top <= 0.62 * 1.15 + 1e-6, `flat top at ${top.toFixed(2)}`);
  assert.ok(baseW > topW, 'spreads toward the base');
});

test('what broke off a crag lies on the slope below it, smaller, off the trails, the same every time', () => {
  const w = plane(1.3), { rocks, rubble } = plantCrags(w, 0, 0), n = rocks.length / 8, B = CRAGS.RUBBLE; assert.ok(n > 5 && rubble.length / 8 >= n * B.N[0] && rubble.length / 8 <= n * B.N[1]); assert.deepEqual(plantCrags(w, 0, 0).rubble, rubble);
  for (let k = 0; k < rubble.length; k += 8) { const [x, y, z, r] = rubble.slice(k, k + 4); assert.ok(Math.abs(y - w.ground(x, z)) < 1e-3); let ok = false; for (let i = 0; i < rocks.length && !ok; i += 8) { const R = rocks[i + 3], down = (x - rocks[i]) * rocks[i + 5] + (z - rocks[i + 2]) * rocks[i + 6]; ok = down > R * B.OUT[0] * 0.99 && down < R * B.OUT[1] * 1.01 && r < R * 0.53 && Math.hypot(x - rocks[i], z - rocks[i + 2]) < R * 2.7; } assert.ok(ok, `piece ${k / 8}`); }
  assert.equal(plantCrags({ ...w, clear: (x) => x < 0 }, 0, 0).rubble.length, 0);
});

test('Crags: builds the ring a chunk at a time, near rocks full detail, far ones light, none past R', () => {
  const root = new THREE.Group(), q = { R: 300 };
  const C = new Crags(root, plane(1.7), q);
  for (let i = 0; i < 400; i++) C.update(0, 0, 50);
  assert.ok(C.count > 0);
  const near = C.meshes[0].count, far = C.meshes[1].count;
  assert.ok(near > 0 && far > near, `${near} near, ${far} far`);
  const m = new THREE.Matrix4(), p = new THREE.Vector3();
  for (let i = 0; i < near; i++) { C.meshes[0].getMatrixAt(i, m); p.setFromMatrixPosition(m); assert.ok(Math.hypot(p.x, p.z) <= CRAGS.NEAR + 4); }
  // (what broke off them is light at any distance)
  let bits = 0; const s = new THREE.Vector3(), Q = new THREE.Quaternion(); for (let i = 0; i < far; i++) { C.meshes[1].getMatrixAt(i, m); m.decompose(p, Q, s); const d = Math.hypot(p.x, p.z), small = s.x < CRAGS.MAX * CRAGS.RUBBLE.SIZE[1] * 1.3 * 1.6; bits += d < CRAGS.NEAR - 4; assert.ok((small || d > CRAGS.NEAR - 4) && d <= q.R + 4, `far rock at ${d.toFixed(0)} m`); } assert.ok(bits > near, 'several to a rock');
  // leaning into the face: the rock's up axis tips toward downhill (-x)
  C.meshes[0].getMatrixAt(0, m); const up = new THREE.Vector3(0, 1, 0).transformDirection(m);
  assert.ok(up.x < -0.55 && up.y > 0.7, `up axis ${up.x.toFixed(2)}, ${up.y.toFixed(2)}`);
  C.reset(); assert.equal(C.count, 0); assert.equal(C.meshes[0].count, 0);
  C.dispose(); assert.equal(root.children.length, 0);
});
