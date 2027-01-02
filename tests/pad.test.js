import test from 'node:test';
import assert from 'node:assert/strict';
import { deadzone, curve, stick, trigger, readPad, merge, Edges, rumbleFor, phoneBuzz, trailFeel, TRAIL, Pad, BTN, STICK_DZ, TRIGGER_DZ } from '../src/pad.js';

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

const onTrail = (o) => ({ grounded: true, crashed: 0, speed: 10, rough: 0.45, skid: 0, brakeOn: 0, suspVF: 0, suspVR: 0, ...o });
test('the trail in your hands: blows, grain, a slide and a locked wheel, each in its own motor, and nothing in the air', () => {
  for (const o of [{ grounded: false }, { crashed: 1 }, { speed: 0.5 }]) assert.equal(trailFeel(onTrail({ ...o, suspVF: 2, skid: 1 })), null);
  const smooth = trailFeel(onTrail({ rough: 0.15, suspVF: 0.3 })), rooty = trailFeel(onTrail({ rough: 0.9, suspVF: 1.3 })); assert.equal(smooth.strong, 0, 'a smooth trail does not thump'); assert.ok(smooth.weak > 0 && smooth.weak < TRAIL.FAINT, 'nor buzz');
  assert.ok(rooty.strong > 0.25 && rooty.strong < 0.5 && rooty.weak > smooth.weak * 4); assert.ok(trailFeel(onTrail({ suspVR: -1.3 })).strong > 0.25, 'the back wheel counts, and a wheel that drops');
  assert.ok(trailFeel(onTrail({ speed: 14 })).weak > trailFeel(onTrail({ speed: 4 })).weak); assert.ok(trailFeel(onTrail({ skid: 1 })).weak > 0.45); assert.equal(trailFeel(onTrail({ skid: 1 })).left, 0, 'a slide without the brake');
  const lock = trailFeel(onTrail({ skid: 1, brakeOn: 1 })), brake = trailFeel(onTrail({ brakeOn: 1 })); assert.ok(lock.left > 0.6 && brake.left > 0 && brake.left < 0.12); assert.ok(trailFeel(onTrail({ rough: 0 }), true).weak >= TRAIL.WOOD, 'boards hum');
  assert.ok(TRAIL.STRONG < rumbleFor({ type: 'land', impact: 9 }).strong, 'no root is a landing');
});

test('the trail is played in small pieces, the strongest of each, a blow at once, a landing is left alone and a pad on the table is quiet', () => {
  const calls = [], actuator = { playEffect: (t, o) => { calls.push([t, o]); return Promise.resolve(); } }, p = new Pad({ getGamepads: () => [gamepad({ actuator })] }), f = (o) => trailFeel(onTrail(o));
  assert.equal(p.trail(f({ suspVF: 1.9 }), 50000), null, 'not touched for ten seconds'); p.used = 50000;
  for (let t = 50000; t < 51000; t += 16) p.trail(f({ rough: 0.9, suspVF: t === 50352 ? 1 : 0.2 }), t); assert.ok(calls.length >= 9 && calls.length <= 12, `${calls.length} in a second`);
  const top = Math.max(...calls.map((c) => c[1].strongMagnitude)); assert.ok(Math.abs(top - f({ suspVF: 1 }).strong) < 1e-3, 'the one blow is in it'); assert.ok(calls.every(([t, o]) => t === 'dual-rumble' && o.duration > TRAIL.EVERY && !('leftTrigger' in o)));
  calls.length = 0; p.trail(f({ suspVF: 0.2, rough: 0.9 }), 52000); p.trail(f({ suspVF: 1.9 }), 52016); assert.equal(calls.length, 2, 'a hard blow does not wait its turn');
  calls.length = 0; p.rumble({ strong: 1, weak: 0.5, ms: 200 }, 53000); for (let t = 53000; t < 53200; t += 16) p.trail(f({ suspVF: 1.9 }), t); assert.equal(calls.length, 1, 'a landing is heard out'); assert.equal(p.trail(f({ suspVF: 1.9 }), 53210), 'pad');
  calls.length = 0; p.trail(null, 53400); p.trail(f({ rough: 0.15 }), 53600); assert.equal(calls.length, 0, 'the motors rest on a smooth trail');
  actuator.effects = ['dual-rumble', 'trigger-rumble']; p.trail(f({ skid: 1, brakeOn: 1 }), 54000); assert.equal(calls[0][0], 'trigger-rumble'); assert.ok(calls[0][1].leftTrigger > 0.6 && calls[0][1].rightTrigger === 0);
});

test('a phone ticks at the hard roots only, six times a second at most, and not while a controller is in use', () => {
  const p = new Pad({ getGamepads: () => [] }), ticks = [], f = (v) => trailFeel(onTrail({ suspVF: v })); for (let t = 60000; t < 61000; t += 16) p.trail(f(1.5), t, (ms) => ticks.push(ms)); assert.ok(ticks.length >= 5 && ticks.length <= 6, `${ticks.length}`); assert.ok(ticks.every((ms) => ms >= 7 && ms <= 18));
  ticks.length = 0; for (let t = 61000; t < 62000; t += 16) p.trail(f(0.8), t, (ms) => ticks.push(ms)); assert.equal(ticks.length, 0); p.used = 62000; p.trail(f(1.9), 62100, (ms) => ticks.push(ms)); assert.equal(ticks.length, 0);
});
