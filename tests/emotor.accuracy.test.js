// The electric bike's motor (src/emotor.js): as strong as a real one and no stronger, only with the rider, only up to the law's speed, a battery
// that empties by what it gives, and off while a clock runs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ClimbOffer, MOTOR, OFFER, humOf, lawAt, pull, shownAs, stepMotor } from '../src/emotor.js';
import { BIKES } from '../src/bikes.js';
import { WALK, WHEEL_R, newBike, placeBike, step } from '../src/bike.js';
import { cadence } from '../src/legs.js';

const still = { pedal: 0, brake: 0, steer: 0, lean: 0, hop: false, trick: false, tuck: false, sprint: false }, DT = 1 / 120, near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ''} ${a} is not ${b} ± ${e}`);
// a slope going up ahead (-z), g: metres up a metre on
const slope = (g, grip = 0.9) => { const L = Math.hypot(1, g); return { height: (x, z) => -z * g, normal: () => ({ x: 0, y: 1 / L, z: g / L }), surface: () => ({ grip, roll: 0.02, rough: 0, onTrail: true, dir: null, dist: 0 }) }; };
const ride = (kind, w, secs, inp = { pedal: 1 }, set = {}) => { const b = Object.assign(newBike(0, 0, 0, 0, kind), set); placeBike(w, b, 0, 0, 0); let most = 0; for (let i = 0; i < secs / DT; i++) { step(w, b, { ...still, ...(typeof inp === 'function' ? inp(i * DT) : inp) }, DT); most = Math.max(most, b.drive * b.speed); } return { b, most }; };

test('what it gives: never more than 600 W, 85 Nm through the lowest gear at a crawl, nothing above the limit, nothing without the rider', () => {
  const cut = MOTOR.LAW[1], start = MOTOR.NM / MOTOR.GEAR / WHEEL_R; near(start, 373, 1);
  for (let u = 0; u < 12; u += 0.1) for (const own of [0, 60, 200, 330, 750]) { const F = pull(u, own, cut, WHEEL_R); assert.ok(F >= 0 && F * u <= MOTOR.WATT + 1e-6 && F <= start + 1e-6, `${u} ${own} ${F}`); if (u >= cut || !own) assert.equal(F, 0); assert.ok(F * u <= MOTOR.SUPPORT * own + 1e-6); }
  near(pull(0.1, 330, cut, WHEEL_R), start, 1e-6); near(pull(4, 330, cut, WHEEL_R), 150, 1e-6); near(pull(4, 100, cut, WHEEL_R) * 4, 340, 1e-6); near(pull(cut - MOTOR.FADE / 2, 330, cut, WHEEL_R) * (cut - MOTOR.FADE / 2), 300, 1e-6);
});

test('the law: 20 mph in North America, 25 km/h elsewhere', () => {
  for (const [lat, lon] of [[39.84, -105.77], [34.85, -111.79], [50.09, -122.95], [43.6, -72.8]]) near(lawAt(lat, lon) * 2.23694, 19.9, 0.1); for (const [lat, lon] of [[47.43, 12.72], [56.8, -5.07], [-45.03, 168.66], [46.73, 9.55], [44.2, 8.3]]) near(lawAt(lat, lon) * 3.6, 25, 1e-9);
});

test('uphill it is the one to be on: 18 % at some 16 km/h where the trail bike is pushed; down and on the flat it helps nobody past the limit', () => {
  const e = ride('electric', slope(0.18), 30), t = ride('trail', slope(0.18), 30); near(e.b.speed * 3.6, 16, 1.5, 'km/h'); near(t.b.speed, WALK.V, 0.1); assert.ok(e.most <= MOTOR.WATT * 1.04);
  const gentle = [ride('electric', slope(0.086), 30).b.speed * 3.6, ride('trail', slope(0.086), 30).b.speed * 3.6]; assert.ok(gentle[0] > 21 && gentle[0] < 25 && gentle[1] < 13, String(gentle));
  const flat = ride('electric', slope(0), 40).b; assert.ok(flat.speed < ride('trail', slope(0), 40).b.speed && flat.speed * 3.6 > 25); assert.equal(flat.drive, 0); const down = ride('electric', slope(-0.1), 10).b; assert.equal(down.drive, 0); assert.ok(down.speed > 8);
  assert.ok(ride('electric', slope(0), 40, { pedal: 1 }, { cut: MOTOR.LAW[0] }).b.stats.dist > ride('electric', slope(0), 40).b.stats.dist);
});

test('without the feet it does nothing, and it lets go soon after they stop; off or empty it is a heavy trail bike', () => {
  const w = slope(0.12), idle = ride('electric', w, 3, {}); assert.equal(idle.b.cell, 1); assert.equal(idle.most, 0);
  const b = ride('electric', w, 5).b; assert.ok(b.drive > 100); for (let i = 0; i < 1.5 / DT; i++) step(w, b, still, DT); assert.ok(b.drive < 3, String(b.drive));
  for (const set of [{ motor: false }, { cell: 0 }]) { const r = ride('electric', w, 20, { pedal: 1 }, set); assert.equal(r.most, 0); assert.equal(r.b.cell, set.cell ?? 1); assert.ok(r.b.speed < ride('trail', w, 20).b.speed + 1e-9); }
  for (const kind of ['trail', 'dh', 'jump']) { const r = ride(kind, w, 5); assert.equal(r.most, 0, kind); assert.equal(r.b.cell, 1); }
});

test('it takes hold smoothly, never in a jerk, and never harder than the rear tyre can take', () => {
  const b = newBike(0, 0, 0, 0, 'electric'), w = slope(0.05); placeBike(w, b, 0, 0, 0); let was = 0, v = 0; for (let i = 0; i < 4 / DT; i++) { step(w, b, { ...still, pedal: i > 60 ? 1 : 0 }, DT); assert.ok(Math.abs(b.drive - was) < 30, `${was} ${b.drive}`); assert.ok(b.speed >= v - 1e-3); was = b.drive; v = b.speed; }
  const ice = ride('electric', slope(0.05, 0.15), 1).b, dry = ride('electric', slope(0.05), 1).b; assert.ok(ice.drive < dry.drive * 0.4 && ice.speed < dry.speed);
  const air = ride('electric', w, 3).b; air.grounded = false; air.air = { t: 0, spin: 0, flip: 0, whip: 0, whipMax: 0, y0: 30, maxY: 30, hop: false, pitchV: 0, spinV: 0, lock: false, scrub: 0 }; air.p.y += 30; step(w, air, { ...still, pedal: 1 }, DT); assert.equal(air.drive, 0);
});

test('the battery: 800 Wh empties by what the motor gives, an hour flat out, some 2,500 to 3,300 m of climbing', () => {
  const b = { cell: 1, drive: 0, cut: MOTOR.LAW[0], motor: true }; let t = 0; while (b.cell > 0 && t < 9000) { stepMotor(b, 330, 4, WHEEL_R, 1e4, 0.05); t += 0.05; } near(t / 60, MOTOR.WH * MOTOR.EFF / MOTOR.WATT * 60, 0.5, 'minutes'); assert.equal(b.cell, 0);
  const r = ride('electric', slope(0.18), 60).b, climbs = r.p.y / (1 - r.cell); assert.ok(climbs > 2500 && climbs < 3300, String(climbs));
});

test('the display and the sound say what it does', () => {
  const b = { cell: 1, drive: 150, motor: true }; assert.deepEqual(shownAs(b, 4), { cell: 100, low: false, load: 1, off: '' }); assert.equal(shownAs({ ...b, cell: 0.501 }, 2).cell, 51); assert.equal(shownAs({ ...b, cell: 0.5 }, 2).cell, 50); near(shownAs(b, 2).load, 0.5, 1e-9); assert.equal(shownAs({ ...b, cell: 0.0001 }, 2).cell, 1);
  assert.equal(shownAs({ ...b, cell: 0 }, 2).off, 'empty'); assert.equal(shownAs({ ...b, motor: false }, 2).off, 'off'); assert.ok(shownAs({ ...b, cell: 0.2 }, 2).low && !shownAs({ ...b, cell: 0.21 }, 2).low);
  const [hz, g] = humOf(150, 4, cadence(4)); assert.ok(hz > 400 && hz < 700 && g > 0.04 && g <= 0.05); assert.equal(humOf(0, 4, 8)[1], 0); assert.equal(humOf(undefined, 4, 8)[1], 0); assert.ok(humOf(100, 6, cadence(6))[0] > hz);
});

test('the offer: after some seconds of pushing uphill, and back to your own bike where the climb is over', () => {
  const o = new ClimbOffer(), up = { pitch: 0.2, speed: 1.2, pedal: true, electric: false }; let t = 0; while (!o.step(0.1, up) && t < 20) t += 0.1; near(t, OFFER.AFTER, 0.2); o.took('dh');
  assert.equal(o.step(0.1, { ...up, speed: 4, electric: true }), ''); assert.equal(o.step(0.1, { pitch: 0.2, speed: 0, pedal: false, electric: true }), ''); assert.equal(o.step(0.1, { pitch: 0, speed: 0, pedal: false, electric: true }), 'back'); assert.equal(o.was, 'dh');
  const n = new ClimbOffer(); for (let i = 0; i < 200; i++) { assert.equal(n.step(0.1, { ...up, speed: 3 }), ''); assert.equal(n.step(0.1, { ...up, pitch: 0.02 }), ''); } assert.equal(n.step(0.1, { pitch: 0, speed: 0, pedal: false, electric: true }), '', 'on it by choice: nothing to go back to');
  assert.ok(WALK.V < OFFER.WALK); assert.equal(Object.values(BIKES).filter((k) => k.motor).length, 1);
});
