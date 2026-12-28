// Steering by turning the phone (src/tilt.js): the right way round however it is held, straight when level, and only when it may listen
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TILT, rollOf, steerOf, TiltSteer } from '../src/tilt.js';

const R = Math.PI / 180, mul = (A, B) => A.map((r) => B[0].map((_, j) => r.reduce((s, v, k) => s + v * B[k][j], 0)));
// a phone leant back from flat by `back` degrees with the picture turned by `turn` degrees clockwise about the line of sight, held at a screen angle:
// what its sensors say (W3C: R = Rz(alpha) Rx(beta) Ry(gamma); the last row of R is the way up, in the phone's own axes)
function held(back, turn, angle) {
  const Z = (a) => [[Math.cos(a), -Math.sin(a), 0], [Math.sin(a), Math.cos(a), 0], [0, 0, 1]], X = (a) => [[1, 0, 0], [0, Math.cos(a), -Math.sin(a)], [0, Math.sin(a), Math.cos(a)]];
  const M = mul(X(back * R), mul(Z(-turn * R), Z(angle * R))), up = M[2]; return { beta: Math.asin(Math.min(1, Math.max(-1, up[1]))) / R, gamma: Math.atan2(-up[0], up[2]) / R };
}
test('level is straight on, clockwise is right, in every way of holding it', () => {
  for (const angle of [0, 90, 180, 270]) for (const back of [25, 45, 70, 89]) {
    const at = (turn) => { const h = held(back, turn, angle); return rollOf(h.beta, h.gamma, angle); }; assert.ok(Math.abs(at(0)) < 1e-6, `${angle} ${back}`);
    for (const t of [5, 15, 30]) { assert.ok(Math.abs(at(t) + at(-t)) < 1e-6); assert.ok(Math.abs(Math.sin(at(t) * R) - Math.sin(t * R) * Math.sin(back * R)) < 1e-6, `${angle} ${back} ${t}: ${at(t)}`); }
  }
  assert.equal(rollOf(null, null, 0), 0);
});
test('nothing near level, all the way at the full angle, fine in between, the same both ways', () => {
  for (const k of ['1', '2']) { const F = TILT.FULL[k]; assert.equal(Math.abs(steerOf(TILT.DEAD, k)), 0); assert.equal(steerOf(F, k), 1); assert.equal(steerOf(-F, k), -1); assert.equal(steerOf(80, k), 1); const half = steerOf((F + TILT.DEAD) / 2, k); assert.ok(half > 0.3 && half < 0.5, `${half}`); let last = 0; for (let r = 0; r <= F; r += 0.5) { const s = steerOf(r, k); assert.ok(s >= last && s - last < 0.08); assert.equal(steerOf(-r, k) + s, 0); last = s; } }
  assert.equal(steerOf(30, '0'), 0); assert.ok(TILT.FULL[1] < 40, 'the picture must not turn over while you steer');
});
const phone = (ask) => { let now = 0; const on = new Map(), D = function () {}; if (ask) D.requestPermission = async () => ask; return { DeviceOrientationEvent: D, screen: { orientation: { angle: 0 } }, performance: { now: () => now }, addEventListener: (k, f) => on.set(k, f), removeEventListener: (k) => on.delete(k), on, go: (ms) => { now += ms; } }; };
test('it listens when it may, eases, and stands straight when the phone falls silent', async () => {
  const w = phone(), T = new TiltSteer(w); assert.equal(T.read(), 0); assert.equal(await T.set('1'), true); const h = held(60, 40, 0); w.on.get('deviceorientation')(h); w.go(16); const first = T.read(); assert.ok(first > 0.1 && first < 0.6, `${first}`);
  for (let i = 0; i < 25; i++) { w.on.get('deviceorientation')(h); w.go(16); T.read(); } w.go(1); const full = T.read(); assert.ok(full > 0.98); w.go(1); assert.ok(Math.abs(T.read(true) - TILT.AIR) < 0.02); w.go(900); assert.ok(T.read() > 0.98, 'held still'); w.go(TILT.STALE); for (let i = 0; i < 80; i++) { w.go(16); T.read(); } assert.equal(T.read(), 0, 'silent');
  await T.set('0'); assert.equal(w.on.size, 0); assert.equal(T.read(), 0);
});
test('an iPhone is asked on a tap only, and a no is a no', async () => {
  const yes = phone('granted'), T = new TiltSteer(yes); assert.equal(await T.set('2'), false); assert.equal(yes.on.size, 0); assert.equal(await T.set('2', true), true); assert.equal(await T.set('1'), true, 'once is enough');
  assert.equal(await new TiltSteer(phone('prompt')).set('1', true), true);
  const no = phone('denied'), N = new TiltSteer(no); assert.equal(await N.set('1', true), false); assert.equal(no.on.size, 0); assert.equal(N.kind, '0'); assert.equal(await new TiltSteer({ ...phone(), DeviceOrientationEvent: undefined }).set('1', true), false);
  assert.match(readFileSync(new URL('../src/main.js', import.meta.url), 'utf8'), /tilt: '0'/, 'off until somebody wants it');
});
test('switched off again before the phone has answered, it stays off', async () => {
  const w = phone('granted'), T = new TiltSteer(w), on = T.set('2', true), off = T.set('0', true);
  assert.equal(await on, false); assert.equal(await off, false); assert.equal(T.kind, '0'); assert.equal(w.on.size, 0);
  assert.equal(await T.set('1', true), true); assert.equal(T.kind, '1');
});
