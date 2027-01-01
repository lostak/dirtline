// How a rider sits (src/posture.js) and how that is posed (src/model.js): on the saddle to pedal, over the pedals for everything else, without a jerk.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { BACK, DROPPER, Posture, SIT } from '../src/posture.js';
import { buildRider, poseRider, disposeRider } from '../src/model.js';
import { ARM, SHIN, THIGH, BONES } from '../src/body.js';
import { HB0, POST } from '../src/bikeparts.js';
import { BIKES } from '../src/bikes.js';

const DT = 1 / 60, near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ''} ${a} is not ${b} ± ${e}`);
const go = (p, secs, st, each) => { for (let t = 0; t < secs; t += DT) { const o = p.step(DT, st); if (each) each(o, t); } return { ...p.out }; };

test('pedalling along or up one sits with the post up; down, fast, rough, in the air or sprinting one stands', () => {
  const on = (st) => go(new Posture(), 4, { speed: 5, pedal: true, ...st }); for (const pitch of [0, 0.1, 0.3, -0.02]) { const o = on({ pitch }); assert.ok(o.sit > 0.98 && o.post === 1, `${pitch} ${JSON.stringify(o)}`); }
  for (const st of [{ pitch: -0.15 }, { speed: 12 }, { rough: 0.9 }, { grounded: false }, { busy: true }, { brake: 1 }, { crashed: true }, { speed: 0.2 }, { kind: 'dh' }, { kind: 'jump' }]) { const o = on(st); assert.equal(o.sit, 0, JSON.stringify(st)); assert.equal(o.post, 0, JSON.stringify(st)); }
  assert.equal(on({ pedal: false, pitch: -0.15 }).sit, 0); assert.ok(on({ pedal: false }).sit > 0.9, 'rolling along on the flat one sits down too'); for (const k of DROPPER) assert.ok(BIKES[k].rear > 0, k);
});

test('the post comes up before one sits and stays up for a sprint; over the edge both go', () => {
  const p = new Posture(), st = { speed: 5, pitch: 0.05, pedal: true }; let half = null; go(p, 3, st, (o) => { if (half === null && o.sit > 0.05) half = o.post; }); assert.ok(half > 0.5, `post ${half} as one sits down`);
  const s = go(p, 2, { ...st, busy: true }); assert.ok(s.sit < 0.02 && s.post === 1); go(p, 2, st); const d = go(p, 1.2, { speed: 7, pitch: -0.3, pedal: false }); assert.ok(d.sit < 0.02 && d.post === 0, JSON.stringify(d));
  const q = new Posture(); go(q, 3, st); let t0 = null; go(q, 1, { ...st, grounded: false, pedal: false }, (o, t) => { if (t0 === null && o.sit < 0.1) t0 = t; }); assert.ok(t0 < 0.45, `off the saddle ${t0} s after a lip`);
});

test('no jerk: neither value ever moves faster than a body does, nor flickers on ground that goes up and down', () => {
  const p = new Posture(); let was = { ...p.out }, turns = 0, on = false; for (let i = 0; i < 60 * 60; i++) { const t = i * DT, o = p.step(DT, { speed: 5 + 4 * Math.sin(t * 0.7), pitch: 0.12 * Math.sin(t * 2.3) + 0.05 * Math.sin(t * 9), pedal: Math.sin(t * 1.1) > -0.3, brake: Math.sin(t * 0.9) > 0.9 ? 1 : 0, busy: Math.sin(t * 0.4) > 0.95 });
    for (const [k, most] of [['sit', 4.5], ['post', 3.3], ['back', 4]]) { assert.ok(Math.abs(o[k] - was[k]) / DT < most, `${k} ${Math.abs(o[k] - was[k]) / DT}`); assert.ok(Number.isFinite(o[k])); } assert.ok(o.sit >= 0 && o.sit <= 1 && o.back >= -1.05 && o.back <= 1.05); was = { ...o }; if (p.on !== on) { on = p.on; turns++; } }
  assert.ok(turns < 40, `${turns} times up or down in a minute`);
  // the same at any frame rate
  const end = (dt) => { const q = new Posture(); for (let t = 0; t < 1.5 - 1e-9; t += dt) q.step(dt, { speed: 5, pitch: 0.1, pedal: true }); return q.out; }; near(end(1 / 30).sit, end(1 / 120).sit, 0.06); near(end(1 / 30).back, end(1 / 120).back, 0.03); const z = new Posture(); z.step(0, {}); assert.deepEqual(z.out, { sit: 0, post: 0, back: 0 });
});

test('back on the way down, more the steeper and the harder on the brakes, forward on a climb; nothing at a standstill', () => {
  const at = (pitch, brake = 0, speed = 6) => go(new Posture(), 4, { speed, pitch, brake }).back; near(at(0), 0, 1e-6); near(at(-BACK.FROM), 0, 1e-3); near(at(-BACK.FULL), 1, 0.01); assert.ok(at(-0.2) > 0.25 && at(-0.3) > at(-0.2)); near(at(0, 1, 9), BACK.BRAKE, 0.01); assert.ok(at(-0.2, 1) > at(-0.2) + 0.3); near(at(0.35), -1, 0.01); near(at(-0.5, 0, 0), 0, 1e-6);
});

// where the joints are, as the model is posed
function joints(g, q) { poseRider(g, q); g.updateMatrixWorld(true); const u = g.userData, w = (n) => new THREE.Vector3().setFromMatrixPosition(u.skin.skeleton.bones[BONES.indexOf(n)].matrixWorld); return { hip: w('thigh0').add(w('thigh1')).multiplyScalar(0.5), knee: w('shin0'), thigh: w('thigh0'), foot: w('foot0'), sh: w('up0'), hand: w('hand0'), saddle: new THREE.Vector3().setFromMatrixPosition(u.saddle.matrixWorld) }; }
test('posed: the hips come to rest on the saddle, legs and arms reach, and further back the steeper', () => {
  const g = buildRider(), stand = joints(g, {}), low = stand.saddle.y; near(low, 0, 1e-9);
  const up = joints(g, { post: 1 }); near(up.saddle.y, POST.LONG * POST.WAY.y, 1e-6); near(up.saddle.distanceTo(stand.saddle), POST.LONG, 1e-6); assert.ok(up.hip.y > stand.hip.y && up.hip.y - (POST.TOP + up.saddle.y) > 0.12, 'standing clear of it');
  for (let crank = 0; crank < 6.3; crank += 0.3) for (const back of [0, -1]) {
    const s = joints(g, { post: 1, sit: 1, back, crank }); near(s.hip.y - (POST.TOP + s.saddle.y), 0.07, 0.03, 'over the saddle'); near(s.hip.z, 0.31, 0.06); const leg = s.thigh.distanceTo(s.foot); assert.ok(leg < (THIGH + SHIN) * 0.995, `leg ${leg} at ${crank}`); assert.ok(s.sh.distanceTo(s.hand) < ARM * 2 * 1.02, `arm ${s.sh.distanceTo(s.hand)}`);
  }
  const low6 = joints(g, { post: 1, sit: 1, crank: Math.PI }), legs = low6.thigh.distanceTo(low6.foot) / (THIGH + SHIN); assert.ok(legs > 0.8, `the lowest foot nearly stretches the leg: ${legs}`);
  const d = [0, 0.5, 1].map((back) => joints(g, { back, crank: Math.PI / 2 })); assert.ok(d[2].hip.z > d[1].hip.z + 0.08 && d[1].hip.z > d[0].hip.z + 0.08 && d[2].hip.y < d[0].hip.y); for (const q of d) { assert.ok(q.sh.distanceTo(q.hand) < ARM * 2 * 1.02 && q.thigh.distanceTo(q.foot) < (THIGH + SHIN) * 0.995); assert.ok(q.hip.y > POST.TOP + 0.05, 'never through the saddle'); }
  disposeRider(g);
});

test('over the pedals on any slope: what the rider weighs stays between the wheels where a steep slope would tip them', () => {
  const g = buildRider(); for (const pitch of [-0.5, -0.35, -0.2, 0, 0.2, 0.3]) { const p = new Posture(), o = go(p, 4, { speed: 5, pitch, pedal: pitch >= 0 }), j = joints(g, { ...o, crank: Math.PI / 2 }), m = j.hip.clone().multiplyScalar(0.55).add(j.sh.clone().setX(0).multiplyScalar(0.45)).applyAxisAngle(new THREE.Vector3(1, 0, 0), pitch), f = HB0.clone().setY(0.37).setZ(-0.59).applyAxisAngle(new THREE.Vector3(1, 0, 0), pitch), r = new THREE.Vector3(0, 0.37, 0.59).applyAxisAngle(new THREE.Vector3(1, 0, 0), pitch); assert.ok(m.z > f.z + 0.12 && m.z < r.z - 0.05, `${pitch}: ${m.z.toFixed(2)} between ${f.z.toFixed(2)} and ${r.z.toFixed(2)}`); } disposeRider(g);
});
