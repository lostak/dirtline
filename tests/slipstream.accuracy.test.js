// The slipstream behind another rider (src/slipstream.js): the measured numbers, where it is and where not, what it does to a bike on the real
// physics, and that it never comes or goes with a jerk. Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { WAKE, behind, easeTo, shelter, shown, wake, windLeft } from '../src/slipstream.js';
import { newBike, placeBike, step } from '../src/bike.js';
import { TestTerrain } from '../src/terrain.js';
import { Progress } from '../src/progress.js';

const fwd = (yaw) => ({ x: -Math.sin(yaw), z: -Math.cos(yaw) });
// a rider g m (between the wheels) in front of me, side m to my right
const ahead = (me, g, side = 0, more = {}) => { const f = fwd(me.yaw), d = g + WAKE.BIKE; return { x: me.x + f.x * d - f.z * side, y: me.y, z: me.z + f.z * d + f.x * side, yaw: me.yaw, speed: 10, ...more }; };
const ME = { x: 3, y: 100, z: -7, yaw: 0.7, speed: 10 };

test('as measured: 27 % on the wheel, 25 % a metre back; less and less behind that, and nothing from 12 m', () => {
  assert.ok(Math.abs(behind(0.01) - 0.271) < 0.002); assert.ok(Math.abs(behind(0.5) - 0.259) < 0.01); assert.ok(Math.abs(behind(1) - 0.25) < 0.006, String(behind(1)));
  for (let g = 0; g < 14; g += 0.1) { assert.ok(behind(g + 0.1) <= behind(g)); assert.ok(behind(g) - behind(g + 0.1) < 0.01, `no step at ${g}`); }
  assert.equal(behind(12), 0); assert.ok(behind(5) > 0.05 && behind(5) < 0.12);
});

test('only behind somebody who rides my way, at my height, in the saddle and moving; the same whichever way we face', () => {
  for (const yaw of [0, 0.7, 2, -3]) { const me = { ...ME, yaw }; assert.ok(Math.abs(wake(me, ahead(me, 1)) - behind(1)) < 1e-9); }
  const at = (g, side, more) => wake(ME, ahead(ME, g, side, more));
  assert.ok(at(1, 0.5) < at(1, 0) * 0.65 && at(1, 0.5) > at(1, 0) * 0.3); assert.ok(Math.abs(at(2, 0.4) - at(2, -0.4)) < 1e-9); assert.ok(at(1, 1.5) < 0.005);
  assert.equal(at(-WAKE.BIKE, 0.6), 0); assert.equal(at(-5, 0), 0);                     // beside them, and in front
  assert.equal(at(1, 0, { yaw: ME.yaw + Math.PI }), 0); assert.equal(at(1, 0, { y: 103 }), 0); assert.equal(at(1, 0, { speed: 2 }), 0); assert.equal(at(1, 0, { out: true }), 0); assert.equal(wake({ ...ME, out: true }, ahead(ME, 1)), 0);
});

test('round a bend it lies along the line they rode', () => {
  const R = 15, on = (s) => ({ x: R * Math.cos(s / R), y: 0, z: -R * Math.sin(s / R), yaw: s / R, speed: 9 });   // a left-hand circle
  const f = fwd(on(3).yaw), a = on(3), b = on(3.01); assert.ok((b.x - a.x) * f.x + (b.z - a.z) * f.z > 0.0099, 'the circle is ridden forwards');
  assert.ok(wake(on(0), on(4)) > behind(4 - WAKE.BIKE) * 0.9, `${wake(on(0), on(4))} of ${behind(4 - WAKE.BIKE)}`);
});

test('a second rider in front adds a little, a crowd no more than the most', () => {
  const one = shelter(ME, [ahead(ME, 1)]), two = shelter(ME, [ahead(ME, 3.5), ahead(ME, 1)]); assert.ok(two > one && two < one + 0.06);
  assert.ok(shelter(ME, Array.from({ length: 9 }, () => ahead(ME, 0.2))) <= WAKE.CAP); assert.equal(shelter(ME, []), 0);
});

test('on the real bike: nothing changes without it; with it you catch whoever makes the wind, by about what the drag says', () => {
  const go = { pedal: 1, brake: 0, steer: 0, lean: 0, hop: false, trick: false, tuck: false, sprint: false };
  const run = (tow, secs, land, v = 0) => { const T = new TestTerrain(land), b = newBike(0, 0, 0); placeBike(T, b, 0, 0, 0); b.v.z = -v; b.tow = tow; for (let i = 0; i < 120 * secs; i++) step(T, b, go, 1 / 120); return b; };
  const flat = () => 0, a = run(0, 40, flat), b = run(behind(1), 40, flat); assert.equal(newBike(0, 0, 0).tow, 0);
  const gain = b.speed / a.speed, most = 1 / Math.sqrt(1 - behind(1)); assert.ok(gain > 1.02 && gain < most, `${a.speed.toFixed(2)} m/s alone, ${b.speed.toFixed(2)} behind: ${gain.toFixed(3)} of at most ${most.toFixed(3)}`);
  // in the air as well: off a cliff at speed
  const cliff = (x, z) => (z < -12 ? (z + 12) * 3 : 0), c = run(0, 3, cliff, 14), d = run(behind(1), 3, cliff, 14); assert.ok(!c.grounded && !d.grounded);
  assert.ok(-d.v.z > -c.v.z + 0.05, `${c.v.z} ${d.v.z}`);
});

test('it comes and goes gently, and the bar, the wind you hear and your count go with it', () => {
  let v = 0, most = 0; for (let i = 0; i < 180; i++) { const n = easeTo(v, 0.27, 1 / 60); most = Math.max(most, n - v); v = n; } assert.ok(v > 0.26 && v <= 0.27); assert.ok(most < 0.012);
  for (let i = 0; i < 600; i++) v = easeTo(v, 0, 1 / 60); assert.equal(v, 0);
  assert.ok(Math.abs(easeTo(0, 0.27, 0.1) - easeTo(easeTo(0, 0.27, 0.05), 0.27, 0.05)) < 1e-12, 'the same at any frame rate');
  assert.equal(shown(0.01), 0); assert.equal(shown(1), 1); assert.equal(windLeft(0), 1); assert.equal(windLeft(undefined), 1); assert.ok(Math.abs(windLeft(WAKE.MOST) - 0.45) < 1e-9);
  const p = new Progress(); p.stats.towed = 499; assert.ok(!p.check().some((x) => x.id === 'tow1')); p.stats.towed = 500; const got = p.check(); assert.ok(JSON.stringify(got).includes('tow1') && !JSON.stringify(got).includes('tow2'));
});

test('in the game: off in the daily, the cup and the season, where everybody rides alone; rivals in a race count; the bar is there', () => {
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8'), html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(main, /me\.out \|\| \(run && \(run\.daily \|\| run\.cup \|\| run\.season\)\) \? \[\]/); assert.match(main, /racers = field\.on \? passers : \[\]/); assert.match(html, /<i id="tow"/);
  assert.match(readFileSync(new URL('../src/field.js', import.meta.url), 'utf8'), /z: o\.z, yaw: |yaw: o\.yaw, speed: o\.v/);
});
