// Crashes (src/fall.js): a rider with loose limbs and a stiff bike, that stay whole, on the ground and out of trees
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Fall, FALL, BIKE, BODY, POINTS, HIP, SHOULDER, HEAD, ELBOW, HAND, KNEE, ANKLE, middle, trackAt, heart } from '../src/fall.js';
import { buildRider, poseRider, jointsOf, poseFallen } from '../src/model.js';
import { BONES } from '../src/body.js';

const slope = (k) => ({ height: (x, z) => 50 + k * z + 0.3 * k * x });
// a rider at (x, z) going forward (-z) at `speed`, in the pose the game draws
const rider = (world, { x = 0, z = 0, lean = 0, yaw = 0 } = {}) => { const m = buildRider(); m.position.set(x, world.height(x, z), z); m.rotation.set(0, yaw, -lean, 'YXZ'); poseRider(m, { lean, steer: 0.2 }); return m; };
const crash = (world, speed, o = {}) => { const m = rider(world, o); return { m, f: new Fall(jointsOf(m), { x: -Math.sin(o.yaw || 0) * speed, y: o.up || 0, z: -Math.cos(o.yaw || 0) * speed }, (o.lean || 0) < 0 ? -1 : 1) }; };
const d = (p, a, b) => Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]);
const FR = 1 / 60;

test('it starts from the very pose the rider was last drawn in, and is drawn back in it: nothing snaps', () => {
  const w = slope(-0.2), m = rider(w, { x: 812, z: -3300, lean: 0.4, yaw: 1.1 }), pts = jointsOf(m); assert.equal(pts.length, POINTS * 3);
  const f = new Fall(pts, { x: 3, y: 0, z: -9 }); poseFallen(m, f.p, f.o, 0); const back = jointsOf(m);
  for (let i = 0; i < POINTS; i++) assert.ok(Math.hypot(back[i * 3] - pts[i * 3], back[i * 3 + 1] - pts[i * 3 + 1], back[i * 3 + 2] - pts[i * 3 + 2]) < 0.03, `point ${i} moved ${Math.hypot(back[i * 3] - pts[i * 3], back[i * 3 + 1] - pts[i * 3 + 1], back[i * 3 + 2] - pts[i * 3 + 2])}`);
});

test('bones keep their length, the bike stays stiff, knees and elbows bend the way they do', () => {
  for (const [speed, k] of [[4, 0], [11, -0.25], [17, -0.5]]) {
    const w = slope(k), { f } = crash(w, speed, { lean: 0.3 }), L0 = [[SHOULDER, ELBOW], [ELBOW, HAND], [HIP, KNEE], [KNEE, ANKLE], [HIP, SHOULDER], [BIKE.F, BIKE.R], [BIKE.BAR, BIKE.SEAT]].map(([a, b]) => [a, b, d(f.p, a, b)]); let wrong = 0, n = 0;
    for (let t = 0; t < 2; t += FR) { f.step(w, FR);
      for (const [a, b, L] of L0) assert.ok(Math.abs(d(f.p, a, b) / L - 1) < 0.16, `${speed} m/s, ${t.toFixed(2)} s: ${a}-${b} ${d(f.p, a, b).toFixed(3)} was ${L.toFixed(3)}`);
      const [bx, by, bz] = f.back(); for (const s of [0, 1]) { n++; const q = (i, c) => f.p[(i + s) * 3 + c], mid = (c) => (q(HIP, c) + q(ANKLE, c)) / 2; if ((q(KNEE, 0) - mid(0)) * bx + (q(KNEE, 1) - mid(1)) * by + (q(KNEE, 2) - mid(2)) * bz > 0.05) wrong++; } }
    assert.ok(wrong / n < 0.05, `${speed} m/s: a knee bent backwards ${wrong} of ${n} times`);
  }
});

test('it lies on the ground, on any slope: never through it, not hovering, and it comes to rest', () => {
  for (const [speed, k] of [[5, 0], [9, 0.3], [12, -0.3]]) {
    const w = slope(k), { f } = crash(w, speed, { up: 2 }), over = (i) => f.p[i * 3 + 1] + f.o[1] - w.height(f.p[i * 3] + f.o[0], f.p[i * 3 + 2] + f.o[2]);
    for (let t = 0; t < 2; t += FR) { f.step(w, FR); for (let i = 0; i < POINTS; i++) assert.ok(over(i) > -0.05, `${speed} m/s, ${t.toFixed(2)} s: point ${i} is ${(-over(i)).toFixed(2)} m under the ground`); }
    const body = Array.from({ length: BODY }, (_, i) => over(i)); assert.ok(Math.min(...body) < 0.2 && body[HIP] < 0.75, `it hovers: ${Math.min(...body)}, hips ${body[HIP]}`);
    const go = Math.max(...[HIP, SHOULDER].map((i) => Math.hypot(f.v[i * 3], f.v[i * 3 + 2]))); assert.ok(go < (k > 0 ? 3.5 : 1.5), `${speed} m/s on ${k}: still going ${go.toFixed(1)} m/s after 2 s`);
  }
});

test('thrown clear: the rider flies on over the bars while the bike digs in, further the faster', () => {
  const gone = [5, 10, 15].map((s) => { const w = slope(0), { f } = crash(w, s); for (let t = 0; t < 1.9; t += FR) f.step(w, FR); const a = middle(f.p, 0, BODY), b = middle(f.p, BODY, POINTS); assert.ok(a.z < b.z - 0.5, `${s} m/s: rider ${a.z.toFixed(1)}, bike ${b.z.toFixed(1)}`); assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 0.8, 'clear of it'); return -a.z; });
  assert.ok(gone[0] > 1 && gone[1] > gone[0] + 1.5 && gone[2] > gone[1] + 1.5 && gone[2] < 25, gone.map((v) => v.toFixed(1)).join(', '));
});

test('a trunk or a wall stops both: nobody goes through it (they used to), and nobody is shot out of it', () => {
  const R = 0.22, tree = { x: 0.05, z: -0.7 }, w = { ...slope(0), trunk: (x, y, z, r) => { const dx = x - tree.x, dz = z - tree.z, L = Math.hypot(dx, dz); return L < R + r ? { x: dx / L, z: dz / L, deep: R + r - L } : null; } };
  for (const speed of [6, 10, 16]) { const { f } = crash(w, speed); let fast = 0;
    for (let t = 0; t < 1.9; t += FR) { f.step(w, FR); fast = Math.max(fast, ...Array.from({ length: BODY }, (_, i) => f.v[i * 3 + 2])); const h = middle(f.p, HIP, SHOULDER); assert.ok(Math.hypot(h.x + f.o[0] - tree.x, h.z + f.o[2] - tree.z) > R - 0.02, `${speed} m/s: hips in the trunk`); }
    const h = middle(f.p, HIP, SHOULDER); assert.ok(h.z + f.o[2] > tree.z - 2.2, `${speed} m/s: stopped by it, at ${(h.z + f.o[2]).toFixed(1)}`); assert.ok(fast < speed * 0.8 + 3, `thrown back at ${fast.toFixed(1)} m/s`); assert.ok(f.heard().length > 0, 'and it is heard'); }
  const wall = { ...slope(0), trunk: (x, y, z, r, vx, vz) => { const L = Math.hypot(vx, vz); return z < -1 && L > 0.05 ? { x: -vx / L, z: -vz / L, deep: L / 60 } : null; } }, { f } = crash(wall, 12);
  for (let t = 0; t < 1.9; t += FR) f.step(wall, FR); assert.ok(middle(f.p, HIP, SHOULDER).z + f.o[2] > -1.5, `through the wall, at ${middle(f.p, HIP, SHOULDER).z + f.o[2]}`);
});

test('the same crash falls the same at any frame rate, and the kept fall is the one that was seen', () => {
  const w = slope(-0.2), run = (dt) => { const { f } = crash(w, 10, { lean: -0.3, x: 40, z: 70 }); for (let k = 0; k < Math.round(1.8 / dt); k++) f.step(w, dt); return f; }, a = run(1 / 60), b = run(1 / 30), c = run(1 / 120);
  for (const o of [b, c]) for (let q = 0; q < POINTS * 3; q++) assert.ok(Math.abs(a.p[q] - o.p[q]) < 1e-9);
  assert.ok(Math.abs(a.track.length - 1.8 * FALL.REC - 1) <= 1, `${a.track.length} kept`); const end = trackAt(a.track, 1.8); for (let q = 0; q < POINTS * 3; q++) assert.ok(Math.abs(end[q] - a.p[q]) < 0.08);
  const f = crash(w, 10, { lean: -0.3, x: 40, z: 70 }).f; for (let t = 1; t <= 90; t++) { f.step(w, 1 / 60); const s = trackAt(a.track, t / 60); for (const i of [HIP, HEAD, BIKE.F]) assert.ok(Math.hypot(s[i * 3] - f.p[i * 3], s[i * 3 + 1] - f.p[i * 3 + 1], s[i * 3 + 2] - f.p[i * 3 + 2]) < 0.09, `at ${t / 60} s`); }
  assert.ok(a.track.length * POINTS * 3 * 4 < 16000, 'a fall kept is a few kilobytes');
});

test('a camera on a fall looks at the rider first, near the ground they are on', () => {
  const w = slope(-0.2), { f } = crash(w, 12, { x: 900, z: -400 }); for (let t = 0; t < 1.5; t += FR) f.step(w, FR);
  const h = heart(f.p, f.o), a = middle(f.p, 0, BODY), b = middle(f.p, BODY, POINTS), to = (q) => Math.hypot(h.x - f.o[0] - q.x, h.z - f.o[2] - q.z); assert.ok(to(a) < to(b) && Math.abs(to(a) + to(b) - h.apart) < 1e-6 && h.apart > 1);
  assert.ok(Math.abs(h.y - w.height(h.x, h.z)) < 1.2);
});

test('drawn: every limb as long as it is, the head on its neck, the helmet the right way up on the body', () => {
  const w = slope(-0.3), { m, f } = crash(w, 12, { lean: 0.2 }), at = (n) => { const e = m.userData.skin.skeleton.bones[BONES.indexOf(n)].matrixWorld.elements; return [e[12], e[13], e[14]]; }, far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  for (let t = 0; t < 1.9; t += FR) { f.step(w, FR); poseFallen(m, f.p, f.o, f.t); m.updateMatrixWorld(true);
    for (const b of m.userData.skin.skeleton.bones) assert.ok(b.matrixWorld.elements.every(Number.isFinite) && b.matrixWorld.determinant() > 0, 'no bone inside out');
    assert.ok(Math.abs(far(at('thigh0'), at('shin0')) - 0.44) < 0.07 && Math.abs(far(at('lo1'), at('hand1')) - 0.31) < 0.06); const head = m.userData.head.position.toArray(); assert.ok(far(head, at('chest')) > 0.18 && far(head, at('chest')) < 0.36, `head ${far(head, at('chest'))}`); }
});

test('a fall costs next to nothing: a frame of it in well under a millisecond', () => {
  const w = slope(-0.2), { f } = crash(w, 10); const T = performance.now(); for (let k = 0; k < 110; k++) f.step(w, FR); const ms = (performance.now() - T) / 110; assert.ok(ms < 1.5, `${ms.toFixed(2)} ms a frame`);
});

test('riding, friends and replays all use it; the game keeps no more falls than it needs', async () => {
  const { readFile } = await import('node:fs/promises'), src = (n) => readFile(new URL(`../src/${n}.js`, import.meta.url), 'utf8'), [main, pals, replay] = await Promise.all(['main', 'together', 'replay'].map(src));
  assert.ok(main.includes('if (tumble) poseFallen(rider, tumble.p') && main.includes('if (fell) poseFallen(model, trackAt(fell.track, f.ft)') && main.includes('if (falls.size > KEPT) falls.delete(')); assert.ok(pals.includes('this.h.keepFall(u.fall)') && pals.includes('if (u.fall) { u.fall.step(world, dt); poseFallen(m,')); assert.ok(replay.includes("'fall', 'ft', 'up', 'bars'") && replay.includes('I.cut, I.fall]'));
});
