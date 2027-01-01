// The bikes (src/bikes.js; the electric one's motor: tests/emotor.accuracy.test.js): the trail bike rides as it always has, the others are better and worse where they say they are,
// each looks like what it is, and friends see which one you are on.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { BIKES, BIKE_IDS, cleanBike, bikeOf, ratings, bikeCards } from '../src/bikes.js';
import { newBike, step, placeBike, sagOf, SUSP } from '../src/bike.js';
import { bikeParts, TYRES, HUB } from '../src/bikeparts.js';
import { buildRider, poseRider, disposeRider } from '../src/model.js';
import { Progress } from '../src/progress.js';
import { Crew } from '../src/crew.js';

const still = { pedal: 0, brake: 0, steer: 0, lean: 0, hop: false, trick: false, tuck: false, sprint: false }, DT = 1 / 120;
const world = (height, rough = 0, roll = 0.02) => ({ height, normal: (x, z) => { const e = 0.05, a = height(x + e, z) - height(x - e, z), b = height(x, z + e) - height(x, z - e), L = Math.hypot(a, 2 * e, b); return { x: -a / L, y: 2 * e / L, z: -b / L }; }, surface: () => ({ grip: 0.9, roll, rough, onTrail: true, dir: null, dist: 0 }) });
const flat = world(() => 0), ride = (kind, w, secs, inp = {}, v = 0) => { const b = newBike(0, 0, 0, 0, kind), ev = []; placeBike(w, b, 0, 0, 0); b.v.z = -v; for (let i = 0; i < secs / DT; i++) ev.push(...step(w, b, { ...still, ...(typeof inp === 'function' ? inp(i * DT, b) : inp) }, DT)); return { b, ev, far: -b.p.z }; };

test('the trail bike is the measure: all its numbers are 1, and what is not a bike is one', () => {
  for (const k of ['power', 'roll', 'grip', 'brake', 'turn', 'quick', 'hop', 'pump', 'spin', 'flip']) assert.equal(BIKES.trail[k], 1, k); assert.equal(BIKES.trail.front, SUSP.travelF); assert.equal(BIKES.trail.rear, SUSP.travelR);
  for (const v of [undefined, null, '', 'x', '__proto__', 'constructor', 7, {}]) assert.equal(cleanBike(v), 'trail'); assert.equal(bikeOf('dh').name, 'Downhill bike'); assert.equal(newBike(0, 0, 0).kind, 'trail');
});

test('each is better at what it says: pedalling, rough ground, hops, spins, landings', () => {
  const far = (w, inp, v) => Object.fromEntries(BIKE_IDS.map((k) => [k, ride(k, w, 8, inp, v).far])), pedal = far(flat, { pedal: 1 }), rough = far(world((x, z) => 0.14 * z, 0.8, 0.05), {}, 6);
  assert.ok(pedal.trail > pedal.dh * 1.05, `pedalling ${JSON.stringify(pedal)}`); assert.ok(pedal.jump > pedal.dh * 1.05);
  assert.ok(rough.dh > rough.trail * 1.03 && rough.trail > rough.jump * 1.03, `rough and downhill ${JSON.stringify(rough)}`);
  const high = (kind) => { let top = 0; const b = newBike(0, 0, 0, 0, kind); placeBike(flat, b, 0, 0, 0); b.v.z = -6; for (let i = 0; i < 240; i++) { step(flat, b, { ...still, hop: i < 60 }, DT); top = Math.max(top, b.p.y); } return top; };
  assert.ok(high('jump') > high('trail') * 1.2 && high('trail') > high('dh') * 1.15);
  const spin = (kind) => { const b = newBike(0, 0, 0, 0, kind); b.p.y = 30; b.grounded = false; b.air = { t: 0, spin: 0, flip: 0, whip: 0, whipMax: 0, y0: 30, maxY: 30, hop: false, pitchV: 0, spinV: 0, lock: false, scrub: 0 }; for (let i = 0; i < 120; i++) step(flat, b, { ...still, steer: 1 }, DT); return b.air.spin; };
  assert.ok(spin('jump') > spin('trail') * 1.1 && spin('trail') > spin('dh') * 1.1);
  assert.ok(high('electric') < high('trail') && high('electric') < high('dh') && spin('electric') < spin('trail'), 'the motor and its battery are weight');
  // dropped from the same height: the downhill bike rides it out
  const drop = (kind, y) => { const b = newBike(0, y, 0, 0, kind); b.grounded = false; b.v.z = -14; b.air = { t: 0, spin: 0, flip: 0, whip: 0, whipMax: 0, y0: y, maxY: y, hop: false, pitchV: 0, spinV: 0, lock: false, scrub: 0 }; b.pitch = 0; for (let i = 0; i < 400; i++) for (const e of step(flat, b, still, DT)) if (e.type === 'land' || e.type === 'crash') return e.type; return null; };
  assert.deepEqual(BIKE_IDS.map((k) => drop(k, 7.5)), ['crash', 'land', 'crash', 'crash']); assert.deepEqual(BIKE_IDS.map((k) => drop(k, 5.5)), ['land', 'land', 'crash', 'land']); assert.deepEqual(BIKE_IDS.map((k) => drop(k, 2)), ['land', 'land', 'land', 'land']);
});

test('the springs stay inside their travel, and a dirt jumper has none at the back', () => {
  const bumps = world((x, z) => 0.06 * Math.sin(z * 3), 0.9); for (const k of BIKE_IDS) {
    const b = newBike(0, 0, 0, 0, k); placeBike(bumps, b, 0, 0, 0); b.v.z = -9; assert.deepEqual([b.suspF, b.suspR], sagOf(b)); let bottom = 0;
    for (let i = 0; i < 400; i++) { for (const e of step(bumps, b, still, DT)) if (e.type === 'bottom' && e.wheel === 'r') bottom++; assert.ok(b.suspF >= 0 && b.suspF <= BIKES[k].front && b.suspR >= 0 && b.suspR <= BIKES[k].rear && Number.isFinite(b.susp), k); }
    if (k === 'jump') assert.equal(bottom, 0);
  }
});

test('the bars in the garage say what the numbers do', () => {
  const at = (id) => Object.fromEntries(ratings(id)); for (const id of BIKE_IDS) for (const [what, n] of ratings(id)) assert.ok(Number.isInteger(n) && n >= 1 && n <= 10, `${id} ${what} ${n}`);
  assert.ok(at('dh')['Rough ground'] > at('trail')['Rough ground'] && at('trail')['Rough ground'] > at('jump')['Rough ground']); assert.ok(at('trail').Pedalling > at('dh').Pedalling); assert.ok(at('electric').Climbing === 10 && at('trail').Climbing > at('dh').Climbing && at('trail').Climbing > at('jump').Climbing); assert.ok(at('jump')['Jumps and tricks'] > at('trail')['Jumps and tricks'] && at('trail')['Jumps and tricks'] > at('dh')['Jumps and tricks']); assert.ok(at('dh')['Hard landings'] > at('jump')['Hard landings']);
  assert.equal(bikeCards('dh').match(/aria-checked="true" data-bike="(\w+)"/)[1], 'dh'); assert.equal(bikeCards('nope').match(/aria-checked="true" data-bike="(\w+)"/)[1], 'trail');
});

test('their own shapes, the same height on the ground and the same places to hold and stand on; each built once', () => {
  for (const k of BIKE_IDS) {
    const T = TYRES[k], P = bikeParts(k); assert.ok(Math.abs(T.R + T.r + T.KNOB - 0.386) < 1e-9, k); assert.ok(T.R - T.r > 0.283 && T.R - T.r < 0.306, `${k}: the tyre sits on the rim`); assert.equal(bikeParts(k), P);
    const A = buildRider({ bike: k }), B = buildRider({ bike: k }); assert.equal(A.userData.whole.geometry, B.userData.whole.geometry); poseRider(A, { susp: 0.05 }); A.updateMatrixWorld(true);
    assert.equal(A.userData.rear.rotation.x === 0, k === 'jump', 'only the dirt jumper is stiff at the back');
    const at = new THREE.Vector3().setFromMatrixPosition(A.userData.wheels[1].matrixWorld); assert.ok(Math.abs(at.z - HUB.front.z) < 0.06); disposeRider(A); disposeRider(B);
  }
  assert.notEqual(buildRider({ bike: 'dh' }).userData.whole.geometry, buildRider().userData.whole.geometry); assert.equal(bikeParts('jump').stays, false);
});

test('it goes along with your kit: to friends, into a saved setup', () => {
  const c = new Crew(() => ({}), { id: 'me', name: 'Me', bike: 'dh' }, { RTC: null }); assert.equal(c.card().bike, 'dh'); assert.equal(typeof c.card().bike, 'string');
  const p = new Progress(); p.savePreset(0, { frame: 'orange', jersey: 'blue', helmet: 'white', rims: 'alloy', bike: 'jump' }); assert.deepEqual(p.presetPlan(0).put.find(([k]) => k === 'bike'), ['bike', 'jump']); assert.equal(p.matchPreset({ frame: 'orange', jersey: 'blue', helmet: 'white', rims: 'alloy', bike: 'dh' }), -1); assert.equal(p.matchPreset({ frame: 'orange', jersey: 'blue', helmet: 'white', rims: 'alloy', bike: 'jump' }), 0);
  p.savePreset(1, { frame: 'orange', bike: 'x' }); assert.equal('bike' in p.preset(1).ids, false);
});
