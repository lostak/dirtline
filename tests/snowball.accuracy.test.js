// Snowballs: aimed at where somebody will be, so they hit who rides on and miss who swerves; what goes over the wire comes out
// the same; and nobody can fill a mountain with them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BALL, Snowballs, pickTarget, handAt, aim, missBy, packBall, cleanBall, cleanHit, splat } from '../src/snowball.js';
import { Crew } from '../src/crew.js';
import { GESTURE } from '../src/gesture.js';

const flat = () => 0, drive = (r, dt) => ({ ...r, x: r.x - Math.sin(r.yaw) * r.speed * dt, z: r.z - Math.cos(r.yaw) * r.speed * dt });
// one throw, frame by frame: does it land on them?
function play(me, you, { wild = [0, 0], fps = 60, turn = null, hop = null } = {}) {
  const hits = [], burst = [], s = new Snowballs({ splash: (x, y, z) => burst.push([x, y, z]), hit: (id, b) => hits.push([id, b.t]) }); assert.ok(s.throw(me, you, 0, wild));
  for (let i = 0, t = 0; i < fps * 5 && s.all.length; i++, t += 1 / fps) { you = drive(you, 1 / fps); if (turn) you = turn(you, t, 1 / fps); s.step(1 / fps, [hop ? { ...you, y: you.y + hop(t) } : you], flat); }
  assert.equal(s.all.length, 0, 'it ends'); assert.equal(burst.length, 1, 'with one burst'); return hits;
}
const ME = { id: 'me', x: 0, y: 0, z: 0, yaw: 0, speed: 9 };

test('a steady hand hits who rides straight on, near and far, ahead, beside and behind, at every frame rate', () => {
  for (const [x, z, yaw, speed] of [[0, -8, 0, 9], [3, -20, 0.3, 12], [-14, -10, 1.2, 6], [2, 9, 0, 11], [0, -30, 0, 9], [6, -6, 3.1, 8], [-5, 0, 0, 0]]) for (const fps of [20, 60, 144]) {
    const h = play(ME, { id: 'a', x, y: 0, z, yaw, speed }, { fps }); assert.deepEqual(h.map((q) => q[0]), ['a'], `${x} ${z} at ${fps} pictures a second`); assert.ok(h[0][1] < 2.6, `${h[0][1]} s`);
  }
});
test('up and down hill too, and from a lift', () => { for (const y of [-12, -3, 4, 9]) assert.equal(play({ ...ME, y: 14 }, { id: 'a', x: 4, y: 14 + y, z: -17, yaw: 0, speed: 8 }).length, 1, `${y} m`); });
test('who brakes, swerves or hops in time gets away', () => {
  const far = { id: 'a', x: 1, y: 0, z: -24, yaw: 0, speed: 10 };
  assert.equal(play(ME, far, { turn: (r) => ({ ...r, yaw: Math.PI / 2 }) }).length, 0, 'a swerve'); assert.equal(play(ME, far, { turn: (r) => ({ ...r, speed: Math.max(0, r.speed - 0.25) }) }).length, 0, 'the brakes'); assert.equal(play(ME, far, { hop: () => 2.2 }).length, 0, 'high in the air');
});
test('a hand is unsteady: sure from near by, a matter of luck from far', () => {
  let near = 0, far = 0, n = 0; for (let a = -1; a <= 1; a += 0.25) for (let b = -1; b <= 1; b += 0.25) { n++; near += play(ME, { id: 'a', x: 1, y: 0, z: -7, yaw: 0, speed: 9 }, { wild: [a, b] }).length; far += play(ME, { id: 'a', x: 1, y: 0, z: -31, yaw: 0, speed: 9 }, { wild: [a, b] }).length; }
  assert.equal(near, n); assert.ok(far > n * 0.5 && far < n * 0.98, `${far} of ${n}`);
});
test('at the nearest, rather one ahead, and at nobody out of reach', () => {
  const at = (x, z) => ({ id: `${x}|${z}`, x, z }); assert.equal(pickTarget(ME, []), null); assert.equal(pickTarget(ME, [at(0, -(BALL.REACH + 1))]), null);
  assert.equal(pickTarget(ME, [at(0, 8), at(0, -14)]).z, -14); assert.equal(pickTarget(ME, [at(0, 4), at(0, -25)]).z, 4); assert.equal(pickTarget(ME, [at(0, -12), at(3, -9)]).x, 3);
  const v = aim(ME, null); assert.ok(v[2] < -20 && v[1] > 3 && Math.abs(v[0]) < 1e-9, `straight ahead: ${v}`);
  // out of the right hand
  const h = handAt(ME); assert.ok(h.x > 0.2 && h.y > 1.2 && h.z < 0); const e = handAt({ ...ME, yaw: Math.PI / 2 }); assert.ok(e.z < -0.2 && e.x < 0, 'heading west, the right hand is north');
  assert.ok(BALL.WIND < GESTURE.LAST.throw && BALL.WIND >= GESTURE.IN, 'it leaves while the arm comes round');
});
test('somebody else sees the same flight; one for you is led on by as much as you are seen late', () => {
  const s = new Snowballs({ splash() {}, hit() { assert.fail('only who threw it says so'); } }), b = s.throw(ME, { id: 'a', x: 0, y: 0, z: -15, yaw: 0, speed: 8 }, 0, [0, 0]);
  const m = JSON.parse(JSON.stringify(packBall({ lat: 50.1234567, lon: -122.95, h: b.p.y, v: b.v, i: b.i, g: 'a' }))), c = cleanBall(m); assert.ok(Math.abs(c.h - b.p.y) < 0.006); c.v.forEach((v, i) => assert.ok(Math.abs(v - b.v[i]) < 0.006)); assert.equal(c.g, 'a'); assert.ok(!('n' in m) && !('from' in m) && !('to' in m) && !('c' in m));
  const o = new Snowballs({ splash() {}, hit() { assert.fail(); } }), p = o.heard('me', c, { ...b.p }, [0, -8]); for (let i = 0; i < 50; i++) { s.step(1 / 60, [], flat); o.step(1 / 60, [{ id: 'a', x: 0, y: 0, z: b.p.z }], flat); }
  assert.ok(Math.abs(p.p.x - b.p.x) < 0.02 && Math.abs(p.p.y - b.p.y) < 0.02); assert.ok(Math.abs(p.p.z - b.p.z + 8 * BALL.LAG) < 0.05, `${p.p.z - b.p.z}`);
  assert.ok(o.gone('me', c.i) && !o.all.length && !o.gone('me', c.i));
});
test('what is not a snowball is not taken for one', () => {
  const ok = { lat: 50, lon: 8, h: 150, v: [1, 2, 3], i: 4 }; assert.ok(cleanBall(ok));
  for (const bad of [null, {}, { ...ok, lat: 91 }, { ...ok, v: [1, 2] }, { ...ok, v: [1, NaN, 2] }, { ...ok, v: [1e9, 0, 0] }, { ...ok, i: -1 }, { ...ok, i: 1.5 }, { ...ok, h: 1e6 }, { ...ok, h: '1' }]) assert.equal(cleanBall(bad), null, JSON.stringify(bad));
  assert.deepEqual(cleanHit({ i: 3, w: 'bob' }), { i: 3, w: 'bob' }); for (const bad of [null, { i: 3 }, { w: 'bob' }, { i: 3, w: '' }, { i: 'x', w: 'bob' }]) assert.equal(cleanHit(bad), null);
});
test('one at a time, and the snow stays on them', () => {
  const s = new Snowballs({ splash() {}, hit() {} }); assert.ok(s.throw(ME, null, 0)); assert.equal(s.throw(ME, null, BALL.REST - 1), null); assert.ok(s.throw(ME, null, BALL.REST));
  for (let i = 2; i < 30; i++) s.throw(ME, null, i * BALL.REST); assert.ok(s.all.length <= BALL.MAX);
  const v = [0.2, 0.1, 0, 0]; splat(v); assert.equal(v[3], BALL.POWDER); splat(v); assert.ok(v[3] > BALL.POWDER && v[3] < 1); assert.deepEqual(v.slice(0, 3), [0.2, 0.1, 0]);
});
test('missBy knows a rider from the ground beside them', () => { const p = { x: 0, y: 5, z: 0 }; assert.ok(missBy({ x: -1, y: 6, z: 0 }, { x: 1, y: 6, z: 0 }, p) < 0.01); assert.ok(missBy({ x: -1, y: 9, z: 0 }, { x: 1, y: 9, z: 0 }, p) > 2); assert.ok(missBy({ x: -1, y: 6, z: 1 }, { x: 1, y: 6, z: 1 }, p) > 0.9); });
