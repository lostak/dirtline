// Standing still: a foot on the ground, the bike held on a hill, the camera behind it; and wheels on the trail as it is drawn, not in it.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { FootDown, FOOT } from '../src/legs.js';
import { buildRider, poseRider } from '../src/model.js';
import { BONES, THIGH, SHIN } from '../src/body.js';
import { newBike, step, placeBike } from '../src/bike.js';
import { TestTerrain } from '../src/terrain.js';
import { TrailIndex, TreadIndex, FeatureIndex } from '../src/trails.js';
import { ROAD, RoadIndex } from '../src/roads.js';
import { World, SEAT, RIBBON_LIFT } from '../src/world.js';
import { ChaseRig } from '../src/camrig.js';

const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ''} ${a} vs ${b}`), DT = 1 / 60;
const at = (yaw = 0) => ({ x: 0, y: 0, z: 0, yaw }), flat = () => 0;
const stand = (f, s, o = {}, A = at(), H = flat) => { for (let t = 0; t < s - 1e-9; t += DT) f.step(DT, o, A, H); return f; };

test('the foot goes down a moment after the bike has stopped, and is up again with the first push', () => {
  const f = new FootDown(); stand(f, FOOT.WAIT - 0.05); assert.equal(f.k, 0, 'not at once'); stand(f, 0.05 + FOOT.DOWN + 0.1); assert.equal(f.k, 1);
  let was = 1, t = 0; while (f.k > 0 && t < 1) { f.step(DT, { speed: 0.2, pedal: true }, at(), flat); assert.ok(f.k <= was && was - f.k < 0.14, 'no jump'); was = f.k; t += DT; } near(t, FOOT.UP, 0.05);
  assert.equal(stand(new FootDown(), 3, { speed: 2 }).k, 0, 'never while rolling'); assert.equal(stand(new FootDown(), 3, { grounded: false }).k, 0);
  // rolling very slowly it stays as it is, up or down: no dithering at one speed
  assert.equal(stand(new FootDown(), 3, { speed: 0.7 }).k, 0); assert.equal(stand(stand(new FootDown(), 2), 2, { speed: 0.7 }).k, 1); assert.equal(stand(stand(new FootDown(), 2), 0.1, { crashed: true }).k, 0);
});

test('on the higher side of a slope, whichever way the bike points, and as high as the ground is there', () => {
  for (let yaw = -3; yaw < 3; yaw += 0.7) for (const s of [0.3, -0.3]) {
    const H = (x, z) => s * (x * Math.cos(yaw) - z * Math.sin(yaw)), f = stand(new FootDown(), 2, {}, at(yaw), H); assert.equal(f.side, s > 0 ? 1 : -1, `yaw ${yaw}`); near(f.y, 0.3 * FOOT.OUT, 1e-3);
  }
  const wall = stand(new FootDown(), 2, {}, at(), (x) => x * 5); assert.equal(wall.y, FOOT.REACH[1], 'no higher than a leg goes');
});

const bone = (r, n) => new THREE.Vector3().setFromMatrixPosition(r.userData.skin.skeleton.bones[BONES.indexOf(n)].matrixWorld).applyMatrix4(r.userData.body.matrixWorld);
// where the lowest point of a shoe is, in the world
function sole(r, i) {
  const m = r.userData.skin.meshes[2], g = m.geometry, sk = r.userData.skin.skeleton, P = g.attributes.position, I = g.attributes.skinIndex, b = BONES.indexOf('foot' + i), M = new THREE.Matrix4().multiplyMatrices(sk.bones[b].matrixWorld, sk.boneInverses[b]).premultiply(r.userData.body.matrixWorld), v = new THREE.Vector3(); let low = 9, x = 0;
  for (let k = 0; k < P.count; k++) if (I.getX(k) === b) { v.fromBufferAttribute(P, k).applyMatrix4(M); if (v.y < low) { low = v.y; x = v.x; } } return { low, x };
}
test('drawn so: that shoe on the ground, the other on its pedal, the bike leaning over to it, no leg stretched', () => {
  const r = buildRider(); r.updateMatrixWorld(true);
  for (const side of [1, -1]) for (const y of [FOOT.REACH[0], 0, FOOT.REACH[1]]) {
    poseRider(r, { crank: Math.PI / 2, foot: { k: 1, side, y } }); r.updateMatrixWorld(true); const i = side > 0 ? 0 : 1, s = sole(r, i);
    near(s.low, y, 0.045, `sole over the ground, side ${side}`); assert.ok(s.x * side > 0.15 && s.x * side < 0.42, `${s.x} beside the bike`); assert.ok(sole(r, 1 - i).low > 0.25, 'the other one is up on the pedal');
    for (const q of [0, 1]) { near(bone(r, 'thigh' + q).distanceTo(bone(r, 'shin' + q)), THIGH, 0.01); near(bone(r, 'shin' + q).distanceTo(bone(r, 'foot' + q)), SHIN, 0.01); }
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(r.userData.swing.quaternion); near(Math.asin(up.x * side), FOOT.TILT, 1e-6, 'over to that side'); for (const w of r.userData.wheels) near(w.getWorldPosition(new THREE.Vector3()).y, 0.37, 0.03, 'its wheels stay on the ground');
  }
  // on the way down nothing jumps, and riding is as it was
  let was = null; for (let k = 0; k <= 1; k += 0.02) { poseRider(r, { crank: 1.57, foot: { k, side: -1, y: 0 } }); r.updateMatrixWorld(true); const p = bone(r, 'foot1'); if (was) assert.ok(p.distanceTo(was) < 0.04); was = p; }
  poseRider(r, { crank: 1 }); r.updateMatrixWorld(true); const a = bone(r, 'foot1'); poseRider(r, { crank: 1, foot: { k: 0, side: 1, y: 0 } }); r.updateMatrixWorld(true); assert.equal(bone(r, 'foot1').distanceTo(a), 0); assert.ok(Math.abs(r.userData.swing.quaternion.w) === 1);
});

const surface = () => ({ grip: 1, roll: 0.012, onTrail: false, dir: null, dist: 99 }), NONE = { pedal: 0, brake: 0, steer: 0, lean: 0, hop: false, trick: false, tuck: false, sprint: false };
test('out of speed on a climb the bike is held there; pointed downhill it rolls as before', () => {
  for (const g of [0.05, 0.2, 0.45]) {
    const w = new TestTerrain((x, z) => -z * g); w.surface = surface; const b = newBike(0, 0, 0, 0); placeBike(w, b, 0, 0, 0); b.v = { x: 0, y: 0, z: -4 }; let top = 0;
    for (let t = 0; t < 12; t += 1 / 120) { step(w, b, NONE, 1 / 120); top = Math.min(top, b.p.z); assert.ok(b.p.z - top < 0.02, `rolled back ${b.p.z - top} m on a ${g * 100}% climb`); } assert.ok(b.speed < 0.05 && top < -0.5);
    placeBike(w, b, 0, 0, Math.PI); for (let t = 0; t < 4; t += 1 / 120) step(w, b, NONE, 1 / 120); assert.ok(b.speed > (g > 0.1 ? 4 : 0.8), 'downhill it goes');
  }
  // a slope too steep for the tyres to hold: it still slides
  const w = new TestTerrain((x, z) => -z * 1.1); w.surface = () => ({ ...surface(), grip: 0.6 }); const b = newBike(0, 0, 0, 0); placeBike(w, b, 0, 0, 0); for (let t = 0; t < 2; t += 1 / 120) step(w, b, NONE, 1 / 120); assert.ok(b.p.z > 1);
});

test('the camera stays behind a bike that slides backwards', () => {
  const rig = new ChaseRig(), H = { up: 2, back: 4, ahead: 4, lookY: 1 }, env = { height: () => 0, clearSight: () => false, blocked: () => false }; let v;
  for (let i = 0; i < 240; i++) v = rig.update(DT, { p: { x: 0, y: 0, z: 0 }, v: { x: 0, y: 0, z: 6 }, yaw: 0, grounded: true, airT: 0, crashed: false, yawRate: 0, lean: 0, H }, env); assert.ok(v.eye.z > 3 && Math.abs(v.eye.x) < 0.3, `eye at ${v.eye.x}, ${v.eye.z}`);
});

test('wheels stand on the trail as it is drawn: less than 2 cm in it, on every slope, and nothing changes off the trail', () => {
  const line = { id: 'x', kind: 'mtb', width: 1.4, pts: [{ x: 0, z: 0 }, { x: 0, z: -60 }], samples: [{ x: 0, z: 0 }, { x: 0, z: -60 }] };
  for (const askew of [0, 0.3, -0.5]) {
    const T = new TestTerrain((x, z) => 200 + 0.1 * z + askew * x); T.tread = new TreadIndex([line]); T.features = new FeatureIndex([]); const w = Object.assign(Object.create(World.prototype), { terrain: T, index: new TrailIndex([line]), features: T.features, bridges: { on: () => false }, roads: { index: null }, pave: { at: () => 0 } });
    let was = null, deep = 0; for (let x = -4; x <= 4; x += 0.05) {
      const s = w.seat(x, -30), drawn = w.trailY(x, -30, 0), ride = T.height(x, -30); assert.ok(s >= 0 && s < 0.5); near(w.top(x, -30), ride + s, 1e-9);
      if (Math.abs(x) < 0.7 + 1) near(drawn - (ride + s), SEAT.SINK, 1e-9, `at ${x}`); if (Math.abs(x) > 2.2) assert.equal(s, 0); if (was !== null) assert.ok(Math.abs(s - was) < 0.06, 'no step'); was = s; deep = Math.max(deep, s);
    }
    assert.ok(deep >= RIBBON_LIFT - SEAT.SINK - 1e-9, `${deep}`); if (!askew) near(w.seat(0, -30), 0.07 + RIBBON_LIFT + 0.01 - SEAT.SINK, 1e-6, 'the rut, and the dirt over it');
    // a model follows it smoothly, and at once when it is put somewhere
    const st = {}; near(w.sit(st, 0, -30, DT), w.seat(0, -30), 1e-9); const a = st.seat, b = w.sit(st, 4, -30, DT); assert.ok(b > a * 0.7 && b < a); for (let i = 0; i < 60; i++) w.sit(st, 4, -30, DT); near(st.seat, 0, 1e-3);
    // on a road, and up on the pavement beside it
    w.roads = { index: new RoadIndex([{ w: 6, rank: 6 * ROAD.RANK, pts: [[-20, -30], [-20, 30]] }]) }; w.pave = { at: (x) => (x < -23 && x > -25 ? 0.25 : 0) }; near(w.seat(-20, 0), ROAD.LIFT + 6 * ROAD.RANK - SEAT.SINK, 1e-9); near(w.seat(-24, 0), 0.25 - SEAT.SINK, 1e-9); assert.equal(w.seat(-26, 0), 0); near(w.top(-24, 0), T.height(-24, 0) + 0.25 - SEAT.SINK, 1e-9);
  }
});

test('a bike stands on its two tyres: neither hangs over a crest nor lies in the dirt of a dip', () => {
  const H = (x, z) => 50 + 0.35 * Math.sin(z * 1.1) + 0.02 * z, T = new TestTerrain(H); T.features = new FeatureIndex([]);
  const w = Object.assign(Object.create(World.prototype), { terrain: T, index: new TrailIndex([]), features: T.features, bridges: { on: () => false }, roads: { index: null }, pave: { at: () => 0 } });
  let middle = 0, tyres = 0, up = 0, down = 0;
  for (let z = -12; z < 0; z += 0.05) for (const yaw of [0, 0.4, Math.PI]) {
    const fx = -Math.sin(yaw) * SEAT.HALF, fz = -Math.cos(yaw) * SEAT.HALF, f = H(fx, z + fz), r = H(-fx, z - fz), pitch = Math.atan2(f - r, 2 * SEAT.HALF), s = w.sit({}, 0, z, 0, yaw), rise = Math.tan(pitch) * SEAT.HALF;
    middle = Math.max(middle, Math.abs(H(0, z) - rise - r)); for (const [e, k] of [[f, 1], [r, -1]]) tyres = Math.max(tyres, Math.abs(H(0, z) + s + k * rise - e)); up = Math.max(up, s); down = Math.min(down, s);
  }
  assert.ok(middle > 0.06, `it was ${middle} off`); assert.ok(tyres < 1e-9, `both tyres on the ground, ${tyres}`); assert.ok(up > 0.06 && down < -0.06 && up < SEAT.UP && down > SEAT.DOWN);
  // none of it on a plain slope, without a heading, or in the air; and off a lip and back there is no step
  const crest = Math.PI / 2 / 1.1 - 2 * Math.PI / 1.1; near(w.sit({}, 0, crest, 0), 0, 1e-9); near(w.sit({}, 0, crest, 0, 0, true), 0, 1e-9);
  const st = {}; let was = w.sit(st, 0, crest, DT, 0), most = 0; const top = was; for (const air of [true, false]) for (let i = 0; i < 40; i++) { const s = w.sit(st, 0, crest, DT, 0, air); most = Math.max(most, Math.abs(s - was)); was = s; if (air && i === 39) near(s, 0, 2e-3); }
  near(was, top, 2e-3); assert.ok(most < Math.abs(top) * 0.25, `${most}`);
  // a cliff's edge under one tyre: no more than a hand's width
  T.fn = (x, z) => (z < crest ? 0 : 9); near(w.span(0, crest, 0), SEAT.DOWN, 1e-9); T.fn = () => NaN; assert.equal(w.span(0, 0, 0), 0);
});
