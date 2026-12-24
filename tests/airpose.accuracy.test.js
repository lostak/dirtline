// In the air the bike and rider turn about their own middle; at the lip, on ordinary jumps and on the ground nothing moves.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { AIR, Airborne, tail } from '../src/airpose.js';
import { buildRider, poseRider } from '../src/model.js';
import { newBike, step, placeBike, drawPitch, drawYaw } from '../src/bike.js';
import { TestTerrain } from '../src/terrain.js';
import { Recorder } from '../src/replay.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), DT = 1 / 60, r = buildRider(), u = r.userData;
const NONE = { pedal: 0, brake: 0, steer: 0, lean: 0, hop: false, trick: false, tuck: false, sprint: false };
const pose = (pitch, lean, a, yaw = 0) => { r.rotation.set(pitch, yaw, -lean, 'YXZ'); poseRider(r, { lean, air: a.k, airRef: a.ref, airRoll: a.roll }); r.updateMatrixWorld(true); };
const at = (x, y, z) => V(x, y, z).applyMatrix4(u.swing.matrixWorld), middle = () => at(0, AIR.MID, 0);
const heading = (o) => { const d = V(0, 0, -1).transformDirection(o.matrixWorld); return Math.atan2(-d.x, -d.z); };

test('a flip turns about the rider\'s middle, not round the tyres', () => {
  const a = new Airborne(), held = V(0, AIR.MID, 0); a.step(DT, true, 0);
  let off = 0, old = 0, low = 9;
  for (let p = 0, t = 0; p < 2 * Math.PI; p += 6 * DT, t += DT) {
    a.step(DT, true, p); pose(p, 0, a); if (t > 0.2) off = Math.max(off, middle().distanceTo(held)); low = Math.min(low, middle().y);
    old = Math.max(old, V(0, AIR.MID, 0).applyEuler(r.rotation).distanceTo(held));
  }
  assert.ok(old > 1.8, `round the tyres it swung ${old} m`); assert.ok(off < 0.3, `the middle stays within ${off} m`);
  assert.ok(low > 0.7, `and never under the ground it took off from: ${low} m`);
});

test('leaving a lip moves nothing, whichever way the bike stands', () => {
  for (const [p, l] of [[0.5, 0], [-0.3, 0.5], [0.1, -0.6]]) {
    const a = new Airborne(); a.step(DT, false, p, l); a.step(DT, true, p, l); assert.ok(a.k > 0.2); pose(p, l, a);
    assert.ok(u.swing.position.length() < 0.03 && 2 * Math.acos(Math.min(1, Math.abs(u.swing.quaternion.w))) < 0.02, `${u.swing.position.length()} m at pitch ${p} lean ${l}`);
  }
});

// the real bike over a real jump: a ramp, a slope down, and what the rider does in the air
function flight(inp, secs = 4) {
  const w = new TestTerrain((x, z) => (z > -14 ? 12 : z > -20 ? 12 + (-14 - z) * 0.4 : Math.max(0, 14.4 + (z + 20) * 0.55))); w.surface = () => ({ grip: 1, roll: 0.012, onTrail: false, dir: null, dist: 99 });
  const b = newBike(0, 12, 0, 0); placeBike(w, b, 0, 0, 0); b.v.z = -14; const a = new Airborne(), out = [];
  for (let t = 0, air = 0; t < secs && !b.crashed; t += DT) {
    const evs = [...step(w, b, { ...NONE, ...(b.grounded ? {} : inp(air)) }, DT / 2), ...step(w, b, { ...NONE, ...(b.grounded ? {} : inp(air)) }, DT / 2)]; air = b.grounded ? 0 : air + DT;
    a.step(DT, !b.grounded && !b.crashed, drawPitch(b), b.lean); pose(drawPitch(b), b.lean, a, drawYaw(b));
    out.push({ t, air, k: a.k, lean: b.lean, mid: middle(), swing: u.swing.position.length(), turn: heading(u.bike), head: heading(u.head), yaw: drawYaw(b), evs });
  }
  return { out, b };
}

test('an ordinary jump looks as it did: wheels on the bike\'s own path, and home again on landing', () => {
  const { out, b } = flight(() => ({})), high = out.filter((s) => s.air > 0);
  assert.ok(high.length > 30, 'it flew'); assert.equal(b.crashed, 0);
  assert.ok(Math.max(...out.map((s) => s.swing)) < 0.25, `moved ${Math.max(...out.map((s) => s.swing))} m at most`);
  assert.equal(out.at(-1).swing, 0);
});

test('a whip kicks the tail out: the nose goes the way the bike lies over, the rider looks where they fly', () => {
  const { out, b } = flight((t) => ({ trick: t > 0.05 && t < 0.6 })), most = out.reduce((m, s) => (s.lean > m.lean ? s : m));
  assert.ok(most.lean > 0.9, `a real whip: ${most.lean}`);
  const nose = most.yaw - most.turn; assert.ok(nose > 0.4 && nose < 0.7, `nose ${nose} rad to the right, the side it lies on`);
  assert.ok(Math.abs(most.head - most.yaw) < 0.2, `the head is ${most.head - most.yaw} rad off the way it flies`);
  // the middle keeps going on its way: seen from the bike's own place it never jumps
  for (let i = 1; i < out.length; i++) { const d = out[i - 1].k > 0 ? out[i].mid.distanceTo(out[i - 1].mid) : 0; assert.ok(d < 0.12, `a jerk of ${d} m at ${out[i].t}`); }
  if (!b.crashed) assert.equal(out.at(-1).swing, 0);
  const a = { k: 1, ref: 0, roll: 0 }; pose(0, 1, a); const right = heading(u.bike); pose(0, -1, a); assert.ok(Math.abs(right + heading(u.bike)) < 1e-6, 'the other way round is its mirror');
});

test('small hops through a corner do not twitch: upright from the lean it had, no tail', () => {
  const a = new Airborne(); let lean = 0.6, was = null, most = 0; a.step(DT, false, 0, lean);
  for (let i = 0; i < 120; i++) {
    const air = i % 20 > 11; lean += ((air ? 0 : 0.6) - lean) * 0.12; a.step(DT, air, 0, lean); pose(0, lean, a);
    const own = V(0, AIR.MID, 0).applyEuler(r.rotation), m = middle(); if (was) most = Math.max(most, m.distanceTo(was.m), 0); was = { m, own };
    assert.ok(Math.abs(tail(lean, a.k, a.roll)) < 0.2, `tail ${tail(lean, a.k, a.roll)}`);
  }
  assert.ok(most < 0.09, `the most the middle moves in a frame: ${most} m`);
});

test('replays keep it, frame for frame', () => {
  const rec = new Recorder({ hz: 30, keep: 5 }); for (let i = 0; i < 30; i++) rec.tick(1 / 30, { x: i, air: i / 30, ref: 0.4, roll: -0.2 });
  const f = rec.recent(5).sample(0.5); assert.ok(Math.abs(f.air - f.x / 30) < 1e-6 && Math.abs(f.ref - 0.4) < 1e-6 && Math.abs(f.roll + 0.2) < 1e-6);
});

test('a whip goes the way you steer or lean into it, left as well as right, and stays on that side', () => {
  const most = (inp) => flight(inp).out.filter((s) => s.air > 0).reduce((m, s) => (Math.abs(s.lean) > Math.abs(m.lean) ? s : m)), T = (steer) => (t) => ({ trick: t > 0.05 && t < 0.6, steer: t < 0.12 ? steer : 0 });
  const R = most(T(0.5)), L = most(T(-0.5)); assert.ok(R.lean > 0.9 && L.lean < -0.9, `${R.lean.toFixed(2)}, ${L.lean.toFixed(2)}`); assert.ok(Math.abs(R.lean + L.lean) < 0.05, 'the same either way');
  assert.ok(most(T(0)).lean > 0.9, 'to the right by itself');
  // steering the other way half way through turns the bike round, it does not throw it over to the other side
  const { out } = flight((t) => ({ trick: t > 0.05 && t < 0.6, steer: t < 0.12 ? -0.5 : t < 0.4 ? 0.4 : 0 })); assert.ok(out.filter((s) => s.air > 0.2 && s.air < 0.6).every((s) => s.lean < 0.02));
});
