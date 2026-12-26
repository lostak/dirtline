// The bike's shapes (src/bikeparts.js): solid, joined up, clear of the wheels, and where the rider's hands and feet go.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { bikeParts, loft, isBikeGeo, HB0, PIVOT, HUB, STAY, TYRE } from '../src/bikeparts.js';
import { buildRider, poseRider, disposeRider } from '../src/model.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), B = bikeParts(), TOP = TYRE.R + TYRE.r + TYRE.KNOB;
const verts = (g, o = V(0, 0, 0)) => Array.from({ length: g.attributes.position.count }, (_, i) => V().fromBufferAttribute(g.attributes.position, i).add(o));
const volume = (g) => { const P = g.attributes.position, I = g.index; let v = 0; const a = V(), b = V(), c = V(); for (let i = 0; i < I.count; i += 3) { a.fromBufferAttribute(P, I.getX(i)); b.fromBufferAttribute(P, I.getX(i + 1)); c.fromBufferAttribute(P, I.getX(i + 2)); v += a.dot(b.cross(c)) / 6; } return v; };

test('a loft is a closed tube of the size asked for, facing outwards whichever way it runs', () => {
  for (const [a, b, across] of [[V(0, 0, 0), V(0, 1, 0), V(1, 0, 0)], [V(0, 1, 0), V(0, 0, 0), V(1, 0, 0)], [V(-1, 0, 0), V(0, 0, 0), V(0, 1, 0)], [V(0, 0, 1), V(0, 0, 0), V(1, 0, 0)]]) {
    const v = volume(loft([[a, 0.1, 0.2], [b, 0.1, 0.2]], { across, n: 32 })); assert.ok(Math.abs(v - Math.PI * 0.1 * 0.2) < 0.0006, `volume ${v}`);
  }
  const taper = verts(loft([[V(0, 0, 0), 0.1, 0.1], [V(0, 0.5, 0), 0.06, 0.06], [V(0, 1, 0), 0.02, 0.02]]));
  for (const p of taper) if (p.y > 0.99) assert.ok(Math.hypot(p.x, p.z) < 0.021);
});

test('every part is solid from outside, with unit normals and nothing broken', () => {
  for (const [name, set] of Object.entries({ bike: B.bike, front: B.front, lowers: B.lowers, rear: B.rear, wheel: B.wheels[0], crank: B.crank, arm: { x: B.arm }, stay: { x: B.stay }, pedal: { x: B.pedal } })) for (const [mat, g] of Object.entries(set)) {
    const N = g.attributes.normal, P = g.attributes.position;
    for (let i = 0; i < P.count; i++) { assert.ok(Number.isFinite(P.getX(i) + P.getY(i) + P.getZ(i)), `${name} ${mat}`); const l = Math.hypot(N.getX(i), N.getY(i), N.getZ(i)); assert.ok(Math.abs(l - 1) < 0.02, `${name} ${mat} normal ${l}`); }
    assert.ok(volume(g) > 0, `${name} ${mat} faces outwards`);
  }
});

test('no part of the bike touches a tyre: frame, stays, crown and the fork\'s arch clear the knobs', () => {
  // inside the tyre's own cross-section (a ring of radius r + KNOB about the wheel's plane)?
  const hits = (p, hub) => Math.hypot(Math.hypot(p.y - hub.y, p.z - hub.z) - TYRE.R, p.x) < TYRE.r + TYRE.KNOB;
  const all = [...Object.values(B.bike).flatMap((g) => verts(g)), ...Object.values(B.front).flatMap((g) => verts(g, HB0)), ...Object.values(B.lowers).flatMap((g) => verts(g, HB0)), ...Object.values(B.rear).flatMap((g) => verts(g, PIVOT))];
  for (const p of all) for (const k of ['rear', 'front']) assert.ok(!hits(p, HUB[k]), `${k} tyre meets ${p.toArray().map((v) => v.toFixed(3))}`);
  // knobs stand out by KNOB, and the wheel is the size the physics rolls on
  const R = verts(B.wheels[1].parts).map((p) => Math.hypot(p.y, p.z)); assert.ok(Math.abs(Math.max(...R) - TOP) < 0.002, `${Math.max(...R)}`); assert.ok(Math.abs(TOP - 0.386) < 0.012);
});

test('it is one bike: grips under the hands, stays from the rocker to the hub, the seat on its post', () => {
  const near = (set, o, at, d, what) => assert.ok(Object.values(set).flatMap((g) => verts(g, o)).some((p) => p.distanceTo(at) < d), what);
  for (const s of [1, -1]) {
    near(B.front, HB0, V(0.39 * s, 1.03, -0.45), 0.025, 'grip ends'); near(B.bike, V(0, 0, 0), V(STAY.x * s, STAY.top.y, STAY.top.z), 0.015, 'rocker pin at the seat stay');
    near(B.rear, PIVOT, V(0.07 * s, 0.37, 0.59), 0.025, 'dropout at the hub'); near(B.lowers, HB0, V(0.067 * s, 0.37, -0.59), 0.03, 'fork leg at the hub');
  }
  // compressing the fork carries wheel and lowers up together; the stay still reaches the rear hub
  const r = buildRider(), u = r.userData; poseRider(r, { suspF: 0.1, suspR: 0.08, crank: 0.7 }); r.updateMatrixWorld(true);
  for (const ss of u.seatstays) { const end = V(0, -0.5, 0).applyMatrix4(ss.t.matrixWorld), end2 = V(0, 0.5, 0).applyMatrix4(ss.t.matrixWorld), hub = u.wheels[0].getWorldPosition(V()); hub.x = ss.x; assert.ok(Math.min(end.distanceTo(hub), end2.distanceTo(hub)) < 0.004, 'stay meets the hub'); }
  // each crank arm runs from the spindle to its pedal
  for (const { a, pedal } of u.arms) { const p = pedal.getWorldPosition(V()), tip = [V(0, -0.5, 0), V(0, 0.5, 0)].map((v) => v.applyMatrix4(a.matrixWorld).distanceTo(p)); assert.ok(Math.min(...tip) < 0.06, `pedal ${Math.min(...tip)} m off its arm`); }
});

test('riders share the shapes and keep their own colours; a rider that leaves takes no shape with it', () => {
  const a = buildRider({ frameColor: '#ff0000' }), b = buildRider({ frameColor: '#00ff00' }), bikes = (r) => { r.userData.bike.traverse((o) => assert.ok(!o.isMesh, 'only joints')); return [r.userData.whole]; };
  const A = bikes(a), C = bikes(b); assert.equal(A.length, C.length); A.forEach((m, i) => { assert.equal(m.geometry, C[i].geometry); assert.notEqual(m.material, C[i].material); }); assert.equal(A.length, 1, 'the whole bike in one mesh'); assert.ok(isBikeGeo(bikeParts().stay));
  let gone = 0; for (const m of A) m.geometry.addEventListener('dispose', () => gone++); disposeRider(a); assert.equal(gone, 0);
  let tris = 0; b.traverse((o) => { if (o.isMesh) tris += o.geometry.userData.full ? o.geometry.userData.full / 3 : o.geometry.index ? o.geometry.index.count / 3 : o.geometry.attributes.position.count / 3; }); assert.ok(tris < 36500, `${tris} triangles a rider`);
});
