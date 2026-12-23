// Two riders standing on one spot (src/elbow.js): one of them, and only one, rolls aside to free, level ground.
import test from 'node:test';
import assert from 'node:assert/strict';
import { aside, rollTo, ELBOW } from '../src/elbow.js';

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
