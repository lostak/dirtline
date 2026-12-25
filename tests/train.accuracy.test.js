// Riding as a train: who belongs to it, what it is worth, jumps taken together, and when it is over.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TRAIN, Train, linked, trainOf } from '../src/train.js';

const R = (id, z, o = {}) => ({ id, name: id.toUpperCase(), x: 0, y: 0, z, yaw: 0, speed: 8, air: false, out: false, ...o }), DT = 1 / 60;
// s seconds of riding: riders(t) -> [me, ...others]; every word it says
function ride(T, s, riders, trail = () => true, t0 = 0) { const said = []; for (let i = 0; i < Math.round(s / DT); i++) { const t = t0 + i * DT, [me, ...others] = riders(t), e = T.step(DT, me, others, trail(t)); if (e) said.push({ t, ...e, m: e.train.m, points: e.train.points }); } return said; }

test('two ride together when they are close for their speed, both roll, and go the same way', () => {
  assert.ok(linked(R('a', 0), R('b', 11.9)) && !linked(R('a', 0), R('b', 12.2)), '8 m/s: 12 m'); assert.ok(linked(R('a', 0, { speed: 4 }), R('b', 8.9, { speed: 4 })) && !linked(R('a', 0, { speed: 40 }), R('b', 26.1)), 'never less than 9 m nor more than 26');
  for (const o of [{ speed: 2 }, { out: true }, { yaw: Math.PI }, { y: 12 }]) { assert.ok(!linked(R('a', 0), R('b', 5, o))); assert.ok(!linked(R('b', 5, o), R('a', 0))); } assert.ok(linked(R('a', 0), R('b', 5, { yaw: 0.9 })), 'round a corner');
});
test('a train is a chain: the last one counts though it is far from the first, a rider past a hole does not', () => {
  assert.deepEqual(trainOf(R('me', 0), [R('d', 45), R('c', 20), R('b', 10)]).map((r) => r.id).sort(), ['b', 'c']); assert.deepEqual(trainOf(R('me', 0), [R('b', 13)]), []);
});
test('it takes a moment to form; each metre counts once for every rider with you; one who joins is said', () => {
  const T = new Train(), said = ride(T, 21.5, (t) => [R('me', -8 * t), R('b', -8 * t + 6), R('c', -8 * t + (t < 11.5 ? 80 : 14))]);
  assert.deepEqual(said.map((e) => e.kind), ['on', 'grow']); assert.ok(Math.abs(said[0].t - TRAIN.JOIN) < 0.05); assert.equal(said[1].train.most, 3); assert.ok(Math.abs(T.on.m - 8 * 20) < 0.5, `${T.on.m} m`); assert.ok(Math.abs(T.on.points - (80 + 80 * 2)) < 2, `${T.on.points} points`); assert.deepEqual([...T.on.names.values()].sort(), ['B', 'C']);
});
test('a short gap is forgiven and earns nothing; a longer one ends it, with what it came to', () => {
  const T = new Train(); let said = ride(T, 30, (t) => [R('me', -8 * t), R('b', -8 * t + (t > 10 && t < 12 ? 40 : t > 20 ? 60 : 6))]); assert.deepEqual(said.map((e) => e.kind), ['on', 'off']); const off = said[1]; assert.ok(Math.abs(off.t - 20 - TRAIN.GRACE) < 0.05); assert.ok(Math.abs(off.m - 8 * (20 - TRAIN.JOIN - 2)) < 1, `${off.m} m`); assert.ok(Number.isInteger(off.points)); assert.equal(T.on, null);
  said = ride(T, 6, (t) => [R('me', -8 * t), R('b', -8 * t + (t < 3 ? 6 : 60))]); assert.deepEqual(said.map((e) => e.kind), ['on'], 'a few metres are not worth a word');
});
test('off the trail there is none; a fall or a jump to elsewhere ends it at once', () => {
  assert.deepEqual(ride(new Train(), 10, (t) => [R('me', -8 * t), R('b', -8 * t + 6)], () => false), []);
  for (const o of [{ out: true }, { x: 500 }]) { const said = ride(new Train(), 14, (t) => [R('me', -8 * t, t > 12 ? o : {}), R('b', -8 * t + 6)]); assert.deepEqual(said.map((e) => e.kind), ['on', 'off']); assert.ok(said[1].t < 12.05); }
});
test('the same jump, one after the other: 50 for each who follows, once; a hop or another jump is none', () => {
  // the lip is at z = -80; b is 6 m behind (0.75 s), c 14 m; each flies for 0.9 s
  const fly = (z, s = 0.9) => z <= -80 && z > -80 - 8 * s, run = (s, more = []) => { const T = new Train(), said = ride(T, 14, (t) => [['me', 0], ['b', 6], ...more].map(([id, back]) => R(id, -8 * t + back, { air: fly(-8 * t + back, s) }))); return [T, said]; };
  let [T, said] = run(0.9), j = said.filter((e) => e.kind === 'jump'); assert.equal(j.length, 1); assert.equal(j[0].riders, 2); assert.ok(Math.abs(j[0].t - (10 + 0.75 + TRAIN.JUMP.AIR)) < 0.05); assert.equal(T.on.jumps, 1); assert.ok(Math.abs(T.on.points - T.on.m - 50) < 1);
  [T, said] = run(0.9, [['c', 14]]); j = said.filter((e) => e.kind === 'jump'); assert.deepEqual(j.map((e) => e.riders), [2, 3]); assert.equal(T.on.jumps, 1); assert.ok(Math.abs(T.on.points - 2 * T.on.m - 100) < 1);
  assert.equal(run(0.2)[1].filter((e) => e.kind === 'jump').length, 0); const far = ride(new Train(), 14, (t) => [R('me', -8 * t, { air: fly(-8 * t) }), R('b', -8 * t + 6, { air: fly(-8 * t + 16) })]); assert.equal(far.filter((e) => e.kind === 'jump').length, 0, 'ten metres on is another one');
});
