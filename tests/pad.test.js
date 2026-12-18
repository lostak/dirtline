import test from 'node:test';
import assert from 'node:assert/strict';
import { deadzone, curve, stick, trigger, readPad, merge, Edges, rumbleFor, phoneBuzz, Pad, BTN, STICK_DZ, TRIGGER_DZ } from '../src/pad.js';

const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} ≈ ${b}`);
const btn = (pressed, value = pressed ? 1 : 0) => ({ pressed, value });
function gamepad({ axes = [0, 0, 0, 0], held = {}, analog = {}, mapping = 'standard', index = 0, actuator } = {}) {
  const buttons = Array.from({ length: 17 }, (_, i) => btn(false));
  for (const [k, on] of Object.entries(held)) buttons[BTN[k]] = btn(on);
  for (const [k, v] of Object.entries(analog)) buttons[BTN[k]] = btn(v > 0.5, v);
  return { axes, buttons, mapping, index, connected: true, vibrationActuator: actuator };
}

test('stick dead zone: nothing inside 0.15, rescaled to reach ±1 outside', () => {
  assert.equal(STICK_DZ, 0.15);
  assert.equal(deadzone(0.1), 0); assert.equal(deadzone(-0.15), 0); assert.equal(deadzone(NaN), 0);
  near(deadzone(0.575), 0.5); near(deadzone(-0.575), -0.5);
  assert.equal(deadzone(1), 1); assert.equal(deadzone(-1.2), -1);
});

test('steering curve: fine near the centre, full lock at the edge', () => {
  near(curve(0.5), 0.35);           // 0.25·0.6 + 0.5·0.4
  near(curve(-0.5), -0.35);
  assert.equal(curve(1), 1); assert.equal(curve(0), 0);
  near(stick(0.575), 0.35);
});

test('triggers: 6% dead zone, analog after it', () => {
  assert.equal(TRIGGER_DZ, 0.06);
  assert.equal(trigger(0.05), 0);
  near(trigger(0.53), 0.5);
  assert.equal(trigger(1), 1);
});

test('standard mapping: stick, triggers and buttons land on the right controls', () => {
  const s = readPad(gamepad({ axes: [0.575, -1, 0, 0], analog: { RT: 0.53, LT: 0.06 }, held: { A: true, X: true, RB: true, LB: true, Y: true, VIEW: true } }));
  near(s.steer, 0.35);
  assert.equal(s.fwd, 1, 'stick up = +1 (nose down in the air)');
  near(s.pedal, 0.5); assert.equal(s.brake, 0);
  assert.deepEqual([s.hop, s.trick, s.sprint, s.tuck, s.cam, s.replay], [true, true, true, true, true, true]);
  assert.equal(readPad(gamepad({ held: { B: true } })).brake, 1, 'B brakes too');
  near(readPad(gamepad({ analog: { LT: 0.53 } })).brake, 0.5);
  const d = readPad(gamepad({ held: { LEFT: true, DOWN: true } }));
  assert.deepEqual([d.steer, d.fwd], [-1, -1], 'd-pad steers when the stick is centred');
  const none = readPad(gamepad());
  assert.deepEqual([none.steer, none.fwd, none.pedal, none.brake, none.hop], [0, 0, 0, 0, false]);
});

test('merge: the biggest push on each axis wins, buttons OR together', () => {
  const m = merge({ steer: -1, fwd: 1, pedal: 1, brake: 0, hop: false }, { steer: 0.35, fwd: 0, pedal: 0.2, brake: 0.7, hop: true }, null);
  assert.deepEqual(m, { steer: -1, fwd: 1, pedal: 1, brake: 0.7, hop: true, trick: false, sprint: false, tuck: false, cam: false, replay: false });
  assert.equal(merge({ steer: 0.2 }, { steer: -0.6 }).steer, -0.6);
  assert.equal(merge().steer, 0);
});

test('press-once buttons fire on the frame they go down only', () => {
  const e = new Edges();
  assert.deepEqual([e.down('y', false), e.down('y', true), e.down('y', true), e.down('y', false), e.down('y', true)], [false, true, false, false, true]);
});

test('Pad.poll: picks the standard pad, edge-triggers camera and replay, null without a pad', () => {
  let pads = [null, gamepad({ mapping: '', index: 1 }), gamepad({ index: 2, held: { Y: true } })];
  const p = new Pad({ getGamepads: () => pads });
  const a = p.poll();
  assert.equal(p.index, 2); assert.equal(a.camPress, true); assert.equal(a.replayPress, false);
  assert.equal(p.poll().camPress, false, 'held Y does not repeat');
  pads = [];
  assert.equal(p.poll(), null);
  pads = [gamepad({ held: { Y: true } })];
  assert.equal(p.poll().camPress, true, 'reconnecting with Y held counts as a new press');
  assert.equal(new Pad({ getGamepads: () => { throw new Error('policy'); } }).poll(), null, 'blocked API is just no pad');
  assert.equal(new Pad(null).poll(), null);
});

test('rumble strength by event', () => {
  assert.equal(rumbleFor({ type: 'land', impact: 2 }), null, 'soft landings: nothing');
  assert.deepEqual(rumbleFor({ type: 'land', impact: 6.5 }), { strong: 0.575, weak: 0.3, ms: 135 });
  assert.deepEqual(rumbleFor({ type: 'land', impact: 20 }), { strong: 1, weak: 0.5, ms: 200 });
  assert.deepEqual(rumbleFor({ type: 'crash' }), { strong: 1, weak: 0.8, ms: 380 });
  assert.deepEqual(rumbleFor({ type: 'bottom', speed: 2 }), { strong: 0.55, weak: 0.25, ms: 90 });
  assert.equal(rumbleFor({ type: 'respawn' }), null);
  assert.equal(phoneBuzz({ type: 'land', impact: 3 }), 0, 'phones skip small landings');
  assert.equal(phoneBuzz({ type: 'land', impact: 6.5 }), 81);
  assert.equal(phoneBuzz({ type: 'crash' }), 228);
});

test('rumble plays a dual-rumble effect on the active pad', () => {
  const calls = [];
  const actuator = { playEffect: (t, o) => { calls.push([t, o]); return Promise.resolve('complete'); } };
  const p = new Pad({ getGamepads: () => [gamepad({ actuator })] });
  assert.equal(p.rumble(rumbleFor({ type: 'crash' })), true);
  assert.deepEqual(calls, [['dual-rumble', { duration: 380, strongMagnitude: 1, weakMagnitude: 0.8 }]]);
  assert.equal(p.rumble(null), false);
  assert.equal(new Pad({ getGamepads: () => [gamepad()] }).rumble({ strong: 1, weak: 1, ms: 10 }), false, 'no actuator: false (main.js falls back to the phone)');
});
