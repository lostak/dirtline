// Two riders standing on one spot (src/elbow.js): one of them, and only one, rolls aside to free, level ground.
import test from 'node:test';
import assert from 'node:assert/strict';
import { aside, rollTo, rub, rubbed, ELBOW, RUB } from '../src/elbow.js';

const flat = () => 100, R = (id, x = 0, z = 0, speed = 0, yaw = 0.7) => ({ id, x, z, speed, yaw });
const settle = (rs, height = flat, turns = 12) => { for (let k = 0; k < turns; k++) for (const r of rs) { const to = aside(r, rs.filter((o) => o !== r), height); if (to) Object.assign(r, to); } return rs; };
const closest = (rs) => Math.min(...rs.flatMap((a, i) => rs.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.z - b.z))));

test('the later id moves, the other stays, whichever game works it out', () => {
  const a = R('a'), b = R('b'); assert.equal(aside(a, [b], flat), null);
  const to = aside(b, [a], flat); assert.ok(Math.abs(Math.hypot(to.x, to.z) - ELBOW.SIDE) < 1e-9);
  assert.ok(Math.abs(to.x * Math.sin(b.yaw) + to.z * Math.cos(b.yaw)) < 1e-9, 'straight to the side, not along the trail');
});

test('a whole crew on one start gets a place each and then stands still', () => {
  for (const n of [2, 3, 5, 7]) { const rs = settle(Array.from({ length: n }, (_, i) => R('r' + i))); assert.ok(closest(rs) > ELBOW.NEAR, `${n} riders ${closest(rs).toFixed(2)} m apart`); const was = JSON.stringify(rs); settle(rs); assert.equal(JSON.stringify(rs), was); }
});

test('nobody moves while riding, for someone riding past, or when there is room', () => {
  assert.equal(aside(R('b', 0, 0, 3), [R('a')], flat), null); assert.equal(aside(R('b'), [R('a', 0, 0, 4)], flat), null); assert.equal(aside(R('b', 1.2), [R('a')], flat), null); assert.equal(aside(R('b'), [], flat), null);
});

test('not off a drop: the level side is taken, and with a drop on both sides you stay', () => {
  const b = R('b', 0, 0, 0, 0), a = R('a'), cliff = (x) => (x > 0.5 ? 90 : 100); assert.ok(aside(b, [a], cliff).x < 0); assert.equal(aside(b, [a], (x) => (Math.abs(x) > 0.5 ? 90 : 100)), null);
});

test('the leveller of the two sides is taken, so a bike does not creep off', () => {
  const b = R('b', 0, 0, 0, 0), a = R('a'), bank = (s) => (x) => 100 + Math.max(0, s * x - 0.5) * 0.4; assert.ok(aside(b, [a], bank(1)).x < 0); assert.ok(aside(b, [a], bank(-1)).x > 0);
});

test('the roll gets there within two seconds at any frame rate, and is called off if you are somewhere else by now', () => {
  for (const hz of [20, 60, 120]) { const p = { x: 0, z: 0 }, to = { x: 1.3, z: 0 }; let n = 0; while (rollTo(p, to, 1 / hz)) assert.ok(++n < hz * 2); assert.ok(Math.abs(p.x - 1.3) < 0.06); }
  const p = { x: 500, z: -40 }; assert.equal(rollTo(p, { x: 1.3, z: 0 }, 1 / 60), false); assert.deepEqual(p, { x: 500, z: -40 });
});

// two games, each moving its own rider by what it sees of the other
const M = (id, x, z, more = {}) => ({ id, x, y: 100, z, yaw: 0.7, speed: 8, air: false, out: false, ...more });
const ride = (a, b, secs, hz = 60) => { let va = 0, vb = 0, most = 0; for (let i = 0; i < secs * hz; i++) { const ta = rub(a, [b]), tb = rub(b, [a]), na = rubbed(va, ta, 1 / hz); most = Math.max(most, Math.abs(na - va)); va = na; vb = rubbed(vb, tb, 1 / hz); for (const [r, v] of [[a, va], [b, vb]]) { r.x += Math.cos(r.yaw) * v / hz; r.z -= Math.sin(r.yaw) * v / hz; } } return most; };
const apart = (a, b) => Math.abs((a.x - b.x) * Math.cos(a.yaw) - (a.z - b.z) * Math.sin(a.yaw));

test('riding on one spot two riders ease apart, each half of the way, neither thrown off the line; the same at any frame rate', () => {
  for (const hz of [30, 60, 120]) {
    const a = M('a', 5, 5), b = M('b', 5, 5), most = ride(a, b, 2.5, hz); assert.ok(apart(a, b) > 0.55 && apart(a, b) < RUB.WIDE + 0.15, `${hz} Hz: ${apart(a, b).toFixed(2)} m`);
    for (const r of [a, b]) assert.ok(Math.hypot(r.x - 5, r.z - 5) < 0.6); assert.ok(Math.abs(Math.hypot(a.x - 5, a.z - 5) - Math.hypot(b.x - 5, b.z - 5)) < 1e-6); assert.ok(most < RUB.MOST * RUB.EASE / hz + 1e-9, 'no jerk');
  }
  const a = M('b', 0, 0), b = M('a', 0.2 * Math.cos(0.7), -0.2 * Math.sin(0.7)); assert.ok(rub(a, [b]) < 0 && rub(b, [a]) > 0, 'whoever is on the right goes right, whatever their names');
});

test('they only touch where they do: not beside, behind, over or against each other, not in the air, standing or fallen', () => {
  const me = M('b', 0, 0), right = (m) => ({ x: Math.cos(0.7) * m, z: -Math.sin(0.7) * m }), on = (m) => ({ x: -Math.sin(0.7) * m, z: -Math.cos(0.7) * m }), at = (p, more) => rub(me, [M('a', p.x, p.z, more)]);
  assert.ok(Math.abs(at(right(0.3))) > 0.3); assert.equal(at(right(0.8)), 0); assert.equal(at(on(1.6)), 0); assert.equal(at(on(-1.6)), 0);
  for (const more of [{ y: 101.2 }, { yaw: 0.7 + Math.PI }, { air: true }, { speed: 1 }, { out: true }]) assert.equal(at(right(0.3), more), 0, JSON.stringify(more));
  for (const more of [{ air: true }, { speed: 1 }, { out: true }]) assert.equal(rub({ ...me, ...more }, [M('a', 0, 0)]), 0);
  assert.ok(Math.abs(rub(me, Array.from({ length: 8 }, (_, i) => M('a' + i, 0, 0)))) <= RUB.MOST, 'a crowd pushes no harder');
  let v = 0.5; for (let i = 0; i < 120; i++) v = rubbed(v, 0, 1 / 60); assert.equal(v, 0);
});
