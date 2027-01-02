// The first-ride tutorial (src/tutorial.js): a first run down a trail takes you through it, without leaving the trail or stopping.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LEARN, Tutorial } from '../src/tutorial.js';

const inp = (o = {}) => ({ pedal: 0, brake: 0, steer: 0, ...o }), bike = (o = {}) => ({ speed: 8, yaw: 0, grounded: true, ...o }), hold = (T, b, i, secs) => { let on = false; for (let t = 0; t < secs; t += 1 / 60) on = T.tick(b, i) || on; return on; };
const at = (id) => { const T = new Tutorial(); while (T.step.id !== id) T.advance(); return T; };
test('the steps come in the order a first run needs them, and each waits for its own thing', () => {
  const T = new Tutorial(), seen = []; while (!T.done) { seen.push(T.step.id); T.advance(); } assert.deepEqual(seen, ['pedal', 'steer', 'hop', 'air', 'brake', 'trails']); assert.equal(T.step, null); assert.equal(T.tick(bike(), inp()), false);
  const P = new Tutorial(); assert.equal(hold(P, bike({ speed: 3 }), inp(), 1), false); assert.ok(P.tick(bike({ speed: 4.1 }), inp())); assert.equal(P.step.id, 'steer'); assert.equal(P.event({ type: 'hop' }), false);
});
test('steering: a little to the left and a little to the right is enough on a straight trail; one side, or standing still, is not; a bendy trail does it as well', () => {
  const T = at('steer'); assert.equal(hold(T, bike(), inp({ steer: 1 }), 3), false); assert.equal(hold(T, bike({ speed: 0 }), inp({ steer: -1 }), 3), false); assert.equal(hold(T, bike(), inp({ steer: -0.1 }), 3), false); assert.ok(hold(T, bike(), inp({ steer: -0.6 }), LEARN.STEER + 0.05));
  const B = at('steer'); let on = false, yaw = 0; for (let i = 0; i < 600 && !on; i++) { yaw += 0.01; on = B.tick(bike({ yaw }), inp()); } assert.ok(on && Math.abs(yaw - LEARN.TURN) < 0.05, `${yaw}`);
});
test('braking: a third slower is enough, no need to stop; slowing down by itself does not count', () => {
  const T = at('brake'); T.tick(bike({ speed: 9 }), inp()); assert.equal(T.tick(bike({ speed: 7 }), inp({ brake: 1 })), false); assert.ok(T.tick(bike({ speed: 6.2 }), inp({ brake: 1 }))); const S = at('brake'); S.tick(bike({ speed: 9 }), inp()); for (let v = 9; v > 2; v -= 0.5) assert.equal(S.tick(bike({ speed: v }), inp()), false); assert.equal(S.tick(bike({ speed: 1 }), inp({ brake: 1 })), false, 'nor does a bike that hardly rolls');
});
test('hop and jump: a hop is not yet a jump, and a jump is one that is landed', () => {
  const T = at('hop'); assert.equal(T.event({ type: 'land', airtime: 1 }), false); assert.ok(T.event({ type: 'hop' })); assert.equal(T.event({ type: 'land', airtime: 0.3 }), false); assert.ok(T.event({ type: 'land', airtime: 0.5 })); assert.equal(T.step.id, 'brake'); T.advance(); assert.ok(T.event({ type: 'trails' })); assert.ok(T.done);
});
