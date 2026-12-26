// What light does on a car, its wheels and its windows (src/carpaint.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { PAINT, cabOf, wheelsOf, wheelTurn, steerFor, throughGlass, PAINT_FUNCS, WHEEL_NORMAL, PAINT_VERT, PAINT_COLOUR } from '../src/carpaint.js';
import { CARS, KINDS, carShape } from '../src/cars.js';
import { carBody } from '../src/carbody.js';
import * as THREE from '../vendor/three.module.min.js';

test('every kind of car has a cabin inside its own body, with its seats in it', () => {
  for (const k of KINDS) {
    const C = CARS[k], [belt, roof, z0, z1, front, back] = cabOf(k); assert.ok(belt > 0.8 && belt < roof - 0.35 && roof < C.H, `${k}: ${belt} ${roof}`);
    assert.ok(z0 > -C.L / 2 && z1 < C.L / 2 && z1 - z0 > 1 && z1 - z0 < 3.6, `${k}: ${z0} ${z1}`); assert.ok(front > z0 + 0.15 && front < z1 - 0.7, k); if (back > -8) assert.ok(back > z0 && front - back > 0.6, `${k}: ${back} ${front}`);
    assert.equal(back < -8, k === 'van' || k === 'pickup', 'no seats behind in a van or a pickup');
  }
});

test('through a side window: the back of a seat, or the world on the other side, or the dark under the roof and below the windows', () => {
  const cab = cabOf('wagon'), [belt, roof, , , front, back] = cab, mid = (belt + roof) / 2, at = (z, y = mid) => [PAINT.WIDE - 0.05, y, z];
  assert.equal(throughGlass(cab, at(front - 0.4, belt + 0.45), [-1, 0, 0]), 'out'); assert.equal(throughGlass(cab, at(front - 0.03, belt + 0.2), [-1, 0, 0]), 'seat', 'a head rest'); assert.equal(throughGlass(cab, at(front, belt + 0.05), [-1, 0, 0]), 'seat'); assert.equal(throughGlass(cab, at(back, belt + 0.05), [-1, 0, 0]), 'seat');
  assert.equal(throughGlass(cab, at(front - 0.4), [-0.3, -1, 0]), 'dark', 'down into it'); assert.equal(throughGlass(cab, at(front - 0.4), [-0.2, 1, 0]), 'dark', 'the roof'); assert.equal(throughGlass(cab, at(front + 0.05, roof - 0.05), [-1, 0, 0]), 'dark', 'the post between the doors');
  // from behind, over the back seats, out in front; and the same seen from either side
  assert.equal(throughGlass(cab, [0, roof - 0.1, cab[2] + 0.01], [0, 0, 1]), 'out');
  let seat = 0, out = 0, n = 0; for (let z = cab[2] + 0.1; z < cab[3]; z += 0.05) for (let y = belt + 0.02; y < roof; y += 0.05) for (const dz of [-0.4, 0, 0.3]) { const a = throughGlass(cab, at(z, y), [-1, -0.05, dz]), b = throughGlass(cab, [-at(z, y)[0], y, z], [1, -0.05, dz]); assert.equal(a, b); n++; if (a === 'seat') seat++; if (a === 'out') out++; }
  assert.ok(seat / n > 0.08 && seat / n < 0.4 && out / n > 0.3, `${seat / n} ${out / n}`);
});

test('wheels roll the way the car goes and steer to the side it turns to; nothing else of the car moves', () => {
  const W = wheelsOf('hatch'), [r, back, front, out] = W, x = CARS.hatch.W / 2, top = [x, 2 * r, front];
  // a quarter round: what was on top is in front (z: forwards)
  let p = wheelTurn(top, W, [Math.PI / 2, 0]); assert.ok(Math.abs(p[1] - r) < 1e-9 && Math.abs(p[2] - front - r) < 1e-9); p = wheelTurn([x, 2 * r, back], W, [Math.PI / 2, 0.5]); assert.ok(Math.abs(p[2] - back - r) < 1e-9 && p[0] === x, 'the back ones are not steered');
  p = wheelTurn([x, r, front + r], W, [0, 0.4]); assert.ok(p[0] > x && Math.abs(p[1] - r) < 1e-9); for (const q of [top, [x, r, front + 0.2], [-x, r + 0.1, back]]) for (const t of [[1.1, 0.3], [4, -0.6]]) { const o = wheelTurn(q, W, t), pin = Math.sign(q[0]) * (out + 0.13), z = q[2] > 0 ? front : back; assert.ok(Math.abs(Math.hypot(o[0] - pin, o[1] - r, o[2] - z) - Math.hypot(q[0] - pin, q[1] - r, q[2] - z)) < 1e-9, 'it stays as big as it is'); }
  for (const q of [[0.2, r, front], [x, 1.2, front], [x, r, 0]]) assert.deepEqual(wheelTurn(q, W, [1, 0.4]), q);
  // all that is not lacquer within a wheel's round is a wheel, and all of a wheel is within it
  for (const k of KINDS) for (const make of [carShape, carBody]) { const S = make(k).S, w = wheelsOf(k), P = S.pos; let n = 0; for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i]) >= w[3]) { const d = Math.min(Math.hypot(P[i + 1] - w[0], P[i + 2] - w[1]), Math.hypot(P[i + 1] - w[0], P[i + 2] - w[2])); if (d < w[0] * 1.02) n++; } assert.ok(n > 300, `${k}: ${n}`); }
});

test('the front wheels follow the road: none on a straight one, more in a tighter bend, to the right side', () => {
  assert.equal(steerFor('wagon', 0, 3), 0); const a = steerFor('wagon', 0.2, 3), b = steerFor('wagon', 0.4, 3); assert.ok(a > 0.1 && b > a && steerFor('wagon', -0.2, 3) === -a); assert.ok(Math.abs(steerFor('wagon', 0.2 - 2 * Math.PI, 3) - a) < 1e-9, 'all the way round is no bend'); assert.equal(steerFor('wagon', 3, 1), 0.6);
  // (Ackermann: on a circle of R m, atan(wheelbase / R))
  const { axles } = CARS.wagon; assert.ok(Math.abs(steerFor('wagon', 3 / 12, 3) - Math.atan((axles[1] - axles[0]) / 12)) < 1e-9);
});

test('the shader has the same numbers, and tells the lamps by the colours the cars have', () => {
  for (const v of [PAINT.WIDE, PAINT.POST, PAINT.SEAT.W, PAINT.SEAT.OVER, PAINT.REST.W, PAINT.REST.OVER, PAINT.SEAT.X]) assert.ok(PAINT_FUNCS.includes(v.toFixed(3)), `${v}`); assert.ok(WHEEL_NORMAL.includes('cabW.x * 1.02') && PAINT_VERT.includes('cabW.w + 0.13')); assert.ok(PAINT_COLOUR.includes(PAINT.DUST.join(', ')));
  const part = (hex) => { const { r, g, b } = new THREE.Color(hex); return r + g + b < 0.07 && r * 1.8 < b ? 2 : b > 0.72 ? 3 : r > 0.2 && g < 0.03 ? 4 : 0; };
  assert.deepEqual(['#1c242b', '#dfe3e2', '#8f1512', '#17181a', '#222527', '#141517', '#d9d8d0', '#a4a9ad', '#0c0d0e', '#b5651d'].map(part), [2, 3, 4, 0, 0, 0, 0, 0, 0, 0]);
});
