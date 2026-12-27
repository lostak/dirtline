// A crew's group photo (src/groupshot.js): everyone is in it, from the front, over the ground, and nobody behind anybody.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { GROUP, cleanPose, groupEye, handOf, packPose, poseWords, seenAt } from '../src/groupshot.js';

const cam = (fov, aspect, e) => { const c = new THREE.PerspectiveCamera(fov, aspect, 0.1, 1000); c.position.set(e.eye.x, e.eye.y, e.eye.z); c.lookAt(e.look.x, e.look.y, e.look.z); c.updateMatrixWorld(); return c; };
const VIEWS = [[78, 0.46], [62, 2.1], [65, 1.6]];
let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const crowd = (n, wide, ground, yaw = null) => Array.from({ length: n }, () => { const x = 100 + (rnd() - 0.5) * wide, z = -40 + (rnd() - 0.5) * wide; return { x, z, y: ground(x, z), yaw: yaw == null ? rnd() * 6.28 : yaw + (rnd() - 0.5) * 0.4 }; });

test('a point is where the camera sees it', () => {
  for (const [fov, aspect] of VIEWS) for (let i = 0; i < 20; i++) {
    const e = { eye: { x: rnd() * 9, y: 3 + rnd() * 4, z: rnd() * 9 }, look: { x: 20, y: rnd() * 3, z: 14 } }, p = { x: 16 + rnd() * 6, y: rnd() * 4, z: 12 + rnd() * 6 }, v = new THREE.Vector3(p.x, p.y, p.z).project(cam(fov, aspect, e)), s = seenAt(p, e.eye, e.look, Math.tan(fov * Math.PI / 360), aspect);
    assert.ok(Math.abs(v.x - s[0]) < 1e-6 && Math.abs(v.y - s[1]) < 1e-6 && s[2] > 0, `${v.x} ${s[0]} ${v.y} ${s[1]}`);
  }
});
test('everyone is in the picture from wheel to hand, over the caption, on a flat and on a steep slope, phone up or sideways', () => {
  for (const ground of [() => 5, (x, z) => x * 0.35 - z * 0.2]) for (const [fov, aspect] of VIEWS) for (let n = 2; n <= 7; n++) {
    const R = crowd(n, 3 + n * 1.5, ground), e = groupEye(R, { tan: Math.tan(fov * Math.PI / 360), aspect, ground }), c = cam(fov, aspect, e); assert.ok(e.ok); assert.ok(e.eye.y >= ground(e.eye.x, e.eye.z) + GROUP.LOW - 1e-9);
    for (const r of R) for (const y of [0, GROUP.TALL]) { const v = new THREE.Vector3(r.x, r.y + y, r.z).project(c); assert.ok(Math.abs(v.x) < GROUP.FILL && v.y < GROUP.FILL && v.y > -GROUP.FOOT - 1e-6, `${n} riders, ${fov}: ${v.x.toFixed(2)} ${v.y.toFixed(2)}`); }
  }
});
test('it is taken from the front, as near as they fit, with the sun behind it where that leaves a choice, and never through a rise', () => {
  const flat = () => 0, o = { tan: 0.7, aspect: 0.5, ground: flat };
  for (const yaw of [0, 1.3, 3, 5]) { const R = crowd(3, 4, flat, yaw), e = groupEye(R, o); let f = 0; for (const r of R) f += (-Math.sin(r.yaw) * (e.eye.x - r.x) - Math.cos(r.yaw) * (e.eye.z - r.z)) / Math.hypot(e.eye.x - r.x, e.eye.z - r.z) / 3; assert.ok(f > 0.6, `faces ${f}`); }
  const two = [{ x: 0, y: 0, z: -1.2, yaw: 0 }, { x: 0, y: 0, z: 1.2, yaw: Math.PI }], left = groupEye(two, { ...o, sun: [-1, 0.5, 0] }), right = groupEye(two, { ...o, sun: [1, 0.5, 0] }); assert.ok(left.eye.x < 0 && right.eye.x > 0);
  const near = groupEye(two, o), wide = groupEye([...two, { x: 9, y: 0, z: 0, yaw: 0 }], o), d = (e) => Math.hypot(e.eye.x - e.look.x, e.eye.z - e.look.z); assert.ok(d(near) < 9 && d(wide) > d(near));
  const R = crowd(3, 4, flat, 0), free = groupEye(R, o), wall = groupEye(R, { ...o, hid: (e) => e.z < -40 }); assert.ok(free.eye.z < -40 && wall.eye.z >= -40);
});
test('two side by side are not one behind the other', () => {
  for (let i = 0; i < 12; i++) { const a = i / 12 * 6.28, R = [0, 1.6].map((k) => ({ x: Math.sin(a) * k, y: 0, z: Math.cos(a) * k, yaw: a })), e = groupEye(R, { tan: 0.7, aspect: 0.5, ground: () => 0 }), [p, q] = R.map((r) => seenAt({ ...r, y: 1 }, e.eye, e.look, 0.7, 0.5)); assert.ok(Math.abs(p[0] * p[2] - q[0] * q[2]) * 0.35 > 0.45, `${i}`); }
});
test('the call over the wire, everybody the same hand on every phone, and what the countdown says', () => {
  assert.deepEqual(cleanPose(packPose({ lat: 50.12345678, lon: -122.9 })), { lat: 50.123457, lon: -122.9 }); for (const bad of [null, {}, { lat: 'x', lon: 2 }, { lat: 91, lon: 0 }, { lat: NaN, lon: 0 }]) assert.equal(cleanPose(bad), null);
  assert.ok(!('n' in packPose({ lat: 1, lon: 2 })));
  assert.equal(handOf('abc'), handOf('abc')); assert.equal(new Set(Array.from({ length: 40 }, (_, i) => handOf(`r${i}`))).size, 3);
  assert.equal(poseWords('Sam', 3), 'Sam takes a group photo in 3'); assert.equal(poseWords('', 1), 'Group photo in 1'); assert.equal(poseWords('Sam', 0), 'Smile!');
});
