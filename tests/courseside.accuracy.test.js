// What stands along a slopestyle course (src/courseside.js): off the course, clear of trunks, the same for everybody, the judges where they see it
// and on their deck, one light shape put up a little a frame and let go of again
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { CourseSide, SIDE, planSide, sideShape } from '../src/courseside.js';
import { layout } from '../src/slopestyle.js';
import { halfOf } from '../src/pieces.js';
import { CROWD, Crowd } from '../src/crowd.js';

// a course 300 m long that bends a little, down a hill
const LEN = 300, pts = Array.from({ length: 151 }, (_, i) => { const s = i * 2, a = s / 400; return { x: 400 * (1 - Math.cos(a)), z: -400 * Math.sin(a), s }; }), ground = (x, z) => 900 + z * 0.16, yes = () => true;
const course = (id = 'w1') => ({ id, pts, len: pts.at(-1).s, pieces: layout(LEN).map((p) => ({ ...p, k: p.k ?? p[0], s: p.s ?? p[2] })) }), off = (p) => Math.min(...pts.slice(1).map((b, i) => { const a = pts[i], dx = b.x - a.x, dz = b.z - a.z, u = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz))); return Math.hypot(p.x - a.x - u * dx, p.z - a.z - u * dz); }));
const all = (P) => [...P.flags, ...P.folk, ...P.boards.flatMap((b) => [b.a, b.b])];

test('beside the course and never on it: two flags a jump, boards on both sides of the run-out, people who face what they watch', () => {
  const t = course(), P = planSide(t, ground, yes); assert.ok(t.pieces.length >= 5); assert.equal(P.flags.length, t.pieces.length * 2); assert.equal(P.boards.length, 2 * Math.floor((SIDE.END[0] - SIDE.END[1]) / SIDE.BOARD));
  for (const p of all(P)) assert.ok(off(p) > 4.1, `${off(p).toFixed(2)} m from the middle`); for (const p of P.folk) assert.ok(off(p) < SIDE.STAND + 2);
  t.pieces.forEach((p, i) => { for (const f of P.flags.slice(i * 2, i * 2 + 2)) { const a = pts.reduce((m, q) => (Math.hypot(q.x - f.x, q.z - f.z) < Math.hypot(m.x - f.x, m.z - f.z) ? q : m)); assert.ok(Math.abs(a.s - (p.s - halfOf(p) - 0.6)) < 1.2, 'at the foot of its jump'); } });
  const watch = P.folk.filter((p) => p.top === undefined); assert.ok(watch.length >= t.pieces.length * 2 + 2 * SIDE.CROWD); for (const p of watch) { const ahead = { x: p.x - Math.sin(p.yaw) * off(p), z: p.z - Math.cos(p.yaw) * off(p) }; assert.ok(off(ahead) < off(p), 'looks at the course'); assert.ok(p.kit.every((k) => k >= 0 && k < CROWD.KITS.length)); }
});
test('everybody sees the same, and another course is dressed in another way', () => {
  assert.deepEqual(planSide(course(), ground, yes), planSide(course(), ground, yes)); assert.notDeepEqual(planSide(course(), ground, yes).folk, planSide(course('w2'), ground, yes).folk);
});
test('the judges: level ground with room, or another place, or none; they stand on the deck and face the course', () => {
  const P = planSide(course(), ground, yes), T = P.stand, J = P.folk.filter((p) => p.top !== undefined); assert.ok(T); assert.equal(J.length, 3); assert.ok(Math.abs(off(T) - SIDE.STAND) < 0.05); const mid = { x: T.x + T.fx * SIDE.STAND, z: T.z + T.fz * SIDE.STAND }; assert.ok(off(mid) < 0.1, 'its front is to the course');
  for (const p of J) { const dx = p.x - T.x, dz = p.z - T.z; assert.ok(Math.abs(dx * T.fx + dz * T.fz) < SIDE.D - 0.3 && Math.abs(dx * T.fz - dz * T.fx) < SIDE.W - 0.3, 'inside the rails'); assert.equal(p.top, T.y + SIDE.DECK); assert.ok(-Math.sin(p.yaw) * T.fx - Math.cos(p.yaw) * T.fz > 0.9); }
  const other = planSide(course(), ground, (x, z) => Math.hypot(x - T.x, z - T.z) > 3).stand; assert.ok(Math.hypot(other.x - T.x, other.z - T.z) > 3); assert.equal(planSide(course(), ground, () => false).stand, null); assert.equal(planSide(course(), (x, z) => 900 + z, yes).stand, null, 'too steep for it'); assert.equal(planSide(course(), () => null, yes), null, 'the land is not in yet');
});
test('no board through a trunk, no flag in one', () => {
  const P = planSide(course(), ground, yes), b = P.boards[2], f = P.flags[3], trunks = [{ x: (b.a.x + b.b.x) / 2, z: (b.a.z + b.b.z) / 2 }, f], bare = (x, z, r) => trunks.every((t) => Math.hypot(t.x - x, t.z - z) > r + 0.2), Q = planSide(course(), ground, yes, bare);
  assert.equal(Q.boards.length, P.boards.length - 1); assert.equal(Q.flags.length, P.flags.length, 'moved, not left out'); for (const p of Q.flags) assert.ok(bare(p.x, p.z, 0.5)); assert.deepEqual(Q.folk, P.folk);
});
test('the shape: whole, light, feet on the ground, built a few things a step', () => {
  const P = planSide(course(), ground, yes), it = sideShape(P, ground(P.x, P.z), ground); let n = 0, r; while (!(r = it.next()).done) n++; assert.ok(n >= P.flags.length + P.boards.length + 4); const g = r.value.geometry('#ff7a2f'), A = g.attributes.position; assert.ok(A.count / 3 < 9000, `${A.count / 3} triangles`);
  for (let i = 0; i < A.count; i++) { const x = A.getX(i) + P.x, y = A.getY(i) + ground(P.x, P.z), z = A.getZ(i) + P.z; assert.ok(Number.isFinite(x + y + z)); assert.ok(y > ground(x, z) - 1.2 && y < ground(x, z) + 6.5, `${(y - ground(x, z)).toFixed(2)} m over the ground`); assert.ok(off({ x, z }) > 3.2, 'nothing over the course'); }
});
test('put up when somebody is near, a piece a frame, and let go of when they are gone; the people are told to the crowd', () => {
  const scene = new THREE.Scene(), crowd = { more: [], also(l) { this.more = l; } }, S = new CourseSide(scene, crowd), world = { terrain: { has: yes, ground }, height: ground, readyAround: yes, trunkNear: () => false, index: { nearest: () => null }, roads: { at: () => null }, wet: () => false }, mid = pts[75];
  S.meet([course()]); S.update(world, { x: mid.x + 1000, z: mid.z }); assert.equal(crowd.more.length, 0); let k = 0; while (!scene.children.length && k < 400) { S.update(world, mid); k++; } assert.equal(scene.children.length, 1); assert.ok(k > 20, 'not all in one frame'); assert.ok(crowd.more.length > 15); const m = scene.children[0];
  S.meet([course()]); assert.equal(scene.children[0], m, 'listed anew: the same one stays'); S.update(world, { x: mid.x + SIDE.DROP + 50, z: mid.z }); assert.equal(scene.children.length, 0); while (!scene.children.length && k++ < 900) S.update(world, mid); assert.equal(scene.children.length, 1); S.meet([]); assert.equal(scene.children.length, 0); assert.equal(crowd.more.length, 0);
});
test('the crowd takes them in, and forgets them with the mountain', () => {
  const C = new Crowd(new THREE.Scene(), { value: new THREE.Vector4() }); C.meet([]); C.plan = []; C.also([]); assert.ok(C.plan, 'nobody new: nothing to plan again'); C.also([{ x: 0, z: 0 }]); assert.equal(C.plan, null); assert.equal(C.more.length, 1); C.reset(); assert.equal(C.more.length, 0);
});
