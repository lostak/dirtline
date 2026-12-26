// The line of the friend ahead or of the ghost you race (src/trace.js): where they rode, how fast, and where you have to brake
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { LINE, Trace, Line, ahead, leader, brakeFor, redness, lineColour } from '../src/trace.js';

// a run as it is recorded (src/runs.js): x, y, z, yaw every 0.1 s; along -z, speed(t)
const run = (speed, T = 20, at = (s) => [0, 100 - s * 0.1]) => { const g = []; let s = 0; for (let t = 0; t < T; t += 0.1) { const [x, y] = at(s); g.push(x, y, -s, 0); s += speed(t) * 0.1; } return g; };

test('a recorded run becomes points an even step apart, with the speed they were ridden at', () => {
  const T = Trace.of(run((t) => (t < 10 ? 10 : 5)), 0.1); for (let i = 1; i < T.p.length; i++) { assert.ok(Math.abs(T.p[i].s - T.p[i - 1].s - LINE.STEP) < 1e-6); assert.ok(Math.abs(Math.hypot(T.p[i].x - T.p[i - 1].x, T.p[i].z - T.p[i - 1].z) - LINE.STEP) < 1e-6); }
  const v = (z) => T.p[T.nearest(0, z, true).i].v; assert.ok(Math.abs(v(-50) - 10.05) < 0.1 && Math.abs(v(-120) - 5.03) < 0.1, `${v(-50)} ${v(-120)}`); assert.ok(Math.abs(T.p[T.nearest(0, -50, true).i].y - 95) < 0.05);
});

test('red is where you must brake: by the physics, only when you are faster than they were, and early enough', () => {
  assert.ok(Math.abs(brakeFor(10, 6, 16) - 2) < 1e-9); assert.equal(brakeFor(6, 10, 16), 0); assert.equal(redness(LINE.BRAKE[0]), 0); assert.equal(redness(LINE.BRAKE[1]), 1);
  const T = Trace.of(run((t) => (t < 5 ? 12 : 4)), 0.1), red = (z, v) => ahead(T, 0, z, v).map((q) => [q.d, q.red]);   // they slowed down 60 m on
  assert.ok(red(-2, 12).every(([d, r]) => d > 57 || r < 0.05), 'far off: nothing yet'); const near = red(-45, 12); assert.ok(near[0][1] > 0.8, `15 m before it, all the way there: ${near[0]}`); assert.ok(red(-45, 4).every(([, r]) => r === 0), 'as slow as they were: nothing to do');
  for (let z = 0; z > -50; z -= 5) assert.ok(red(z - 5, 12)[0][1] >= red(z, 12)[0][1] - 1e-9, 'it grows as you come nearer');
  assert.deepEqual(lineColour(0), LINE.PALE); assert.deepEqual(lineColour(1).map((v) => +v.toFixed(6)), LINE.RED); assert.deepEqual(lineColour(0.5), LINE.AMBER);
});

test('it is seen from just before the wheel to some way ahead, never behind you, and fades at both ends', () => {
  const T = Trace.of(run(() => 10), 0.1), L = ahead(T, 0.4, -40, 10); assert.ok(L[0].d >= LINE.FROM[0] && L.at(-1).d <= LINE.TO[1] && L.at(-1).d > LINE.TO[1] - 1); assert.ok(L.every((q) => q.p.z < -40)); assert.ok(L[0].a < 0.2 && L.at(-1).a < 0.05 && Math.max(...L.map((q) => q.a)) === 1); for (let i = 1; i < L.length; i++) assert.ok(Math.abs(L[i].a - L[i - 1].a) < 0.2);
  assert.equal(ahead(T, LINE.LOST + 1, -40, 10).length, 0, 'lost'); assert.ok(ahead(T, 17, -40, 10).every((q) => q.a < 0.6), 'paler the further you are off it');
});

test('a trail that comes back beside itself: the line stays on your part of it, and a new start is found', () => {
  const g = []; for (let i = 0; i < 100; i++) g.push(0, 0, -i, 0); for (let i = 0; i < 8; i++) g.push(i, 0, -100, 0); for (let i = 0; i < 100; i++) g.push(7, 0, -100 + i, 0);   // there, and back 7 m beside it
  const T = Trace.of(g, 0.1); for (let z = 0; z > -95; z -= 1) { T.nearest(3.6, z); assert.ok(Math.abs(T.p[T.at].s + z) < 6, `at ${z}: ${T.p[T.at].s}`); }   // (nearer to the way back all along)
  T.nearest(7, -20); assert.ok(T.p[T.at].x === 7 && Math.abs(T.p[T.at].z + 20) < 1);
});

test('a friend\'s line: only what they rode, remembered for a while, begun anew after a lift; the least far ahead of those that pass you', () => {
  const T = new Trace(); for (let i = 0; i < 4000; i++) T.push(0, 0, -i * 0.1, 6).trim(); assert.ok(T.p.length * LINE.STEP < LINE.KEEP + 45 * LINE.STEP && T.p.length * LINE.STEP > LINE.KEEP - 2); T.push(300, 50, 0, 6); assert.equal(T.p.length, 1);
  const L = new Line(new THREE.Scene()), far = (z, x = 0) => ({ id: `${x}|${z}`, x, y: 0, z, speed: 8, out: false }); const ride = (n, ids) => { for (let i = 0; i < n; i++) L.watch(ids.map(([id, z0, x]) => ({ id, x, y: 0, z: z0 - i * 0.5, speed: 8, out: false }))); };
  ride(120, [['a', 0, 0], ['b', -20, 1], ['c', 0, 30]]); const riders = [['a', 59.5], ['b', 79.5], ['c', 66]].map(([id, d]) => ({ id, d })); assert.equal(leader(riders, L.traces, 0, -25), 'a'); assert.equal(leader(riders, L.traces, 0, -58), 'b', 'beside one: the next'); assert.equal(leader(riders, L.traces, 300, 0), null);
  const h = () => 0, me = { x: 0, y: 0, z: -25, speed: 8 }; L.update(0.016, me, null, riders, h); assert.ok(L.mesh.visible); assert.ok(L.seen.at(-1).p.z >= -60 && L.seen.at(-1).a < 0.05, 'it ends behind their wheel');
  L.watch([{ id: 'a', x: 0, y: 0, z: -60, speed: 0, out: true }]); assert.equal(L.traces.get('a').p.length, 0); assert.ok(!L.traces.has('b')); L.update(0.016, me, null, riders, h); assert.ok(!L.mesh.visible); void far;
});

test('drawn: on the ground to both sides, in the air where they flew, in one call with nothing left over', () => {
  const scene = new THREE.Scene(), L = new Line(scene), h = (x, z) => 50 + x * 0.3 + z * 0.1, fly = (s) => (s > 20 && s < 26 ? 1.2 : 0); const g = run(() => 10, 20, (s) => [0, h(0, -s) + fly(s)]), me = { x: 0, y: h(0, 0), z: 0, speed: 10 };
  L.update(0.016, me, { ghost: g, every: 0.1 }, [], h); assert.equal(scene.children.length, 1); const n = L.seen.length, G = L.mesh.geometry, O = L.mesh.position; assert.equal(G.drawRange.count, (n - 1) * 6);
  for (let i = 0; i < n * 2; i++) { const x = L.pos[i * 3] + O.x, y = L.pos[i * 3 + 1] + O.y, z = L.pos[i * 3 + 2] + O.z, up = y - h(x, z) - LINE.LIFT, s = -z; assert.ok(Math.abs(Math.abs(x) - LINE.WIDE / 2) < 1e-6); if (s > 21 && s < 25) assert.ok(Math.abs(up - 1.2) < 0.05, `${s}: ${up}`); else if (s < 19 || s > 27) assert.ok(Math.abs(up) < 1e-4, `${s}: ${up}`); }
  assert.ok(L.pos.length / 6 >= n); const t = performance.now(); for (let i = 0; i < 300; i++) L.update(0.016, { ...me, z: -i * 0.3 }, { ghost: g, every: 0.1 }, [], h); assert.ok((performance.now() - t) / 300 < 0.5, `${(performance.now() - t) / 300} ms a frame`);
  const B = THREE.ShaderLib.basic, sh = { uniforms: {}, vertexShader: B.vertexShader, fragmentShader: B.fragmentShader }; L.mesh.material.onBeforeCompile(sh); assert.ok(sh.vertexShader.includes('vWay = way') && sh.fragmentShader.includes('float arrow') && LINE.RED.every((v) => sh.fragmentShader.includes(String(v)))); L.reset(); assert.ok(!L.mesh.visible);
});
