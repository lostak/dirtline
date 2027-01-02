// A line without heights on the trail as it is built (src/overground.js): on the ground where that is smooth, in the air off a lip for as long as physics says.
import test from 'node:test';
import assert from 'node:assert/strict';
import { OVER, Overground, ofClip, ofGhost, over } from '../src/overground.js';
import { runClip } from '../src/watchrun.js';
import { ghostAt } from '../src/runs.js';
import { G } from '../src/bike.js';

const V = 8, times = (a, b, hz = 30) => Array.from({ length: Math.round((b - a) * hz) + 1 }, (_, i) => a + i / hz), at = (t) => ({ x: 0, z: -V * t });
// a table: 4 m up to 1.2 m, 5 m flat, 5 m down; its lip at 60 m
const table = (x, z) => { const s = -z; return s < 56 || s > 70 ? 0 : s < 60 ? 1.2 * (s - 56) / 4 : s < 65 ? 1.2 : 1.2 * (70 - s) / 5; };
test('on smooth ground it is on it, pointing as the ground does', () => {
  const hill = (x, z) => 500 + 0.15 * z + 2 * Math.sin(z / 25), T = times(0, 20), o = over(at, hill, T); T.forEach((t, i) => { const p = at(t), slope = (hill(p.x, p.z - 0.5) - hill(p.x, p.z + 0.5)); assert.ok(Math.abs(o.y[i] - hill(p.x, p.z)) < 0.01, `${t}`); if (t > 0.3 && t < 19.7) assert.ok(Math.abs(o.pitch[i] - Math.atan(slope)) < 0.02, `${t}: ${o.pitch[i]} ${slope}`); assert.equal(o.air[i], 0); });
});
test('off a lip it flies as far as its speed takes it, never into the ground, and is down again', () => {
  const T = times(0, 12, 60), o = over(at, table, T), air = T.filter((t, i) => o.y[i] - table(0, -V * t) > OVER.LOW); assert.ok(air.length > 10); T.forEach((t, i) => assert.ok(o.y[i] >= table(0, -V * t) - 1e-6));
  // (take-off at 60 m with a climb of 0.3: up at 2.4 m/s from 1.2 m)
  const up = 0.3 * V, first = air[0], last = air.find((t, i) => !(air[i + 1] - t < 0.02));   // (then down on its deck, and off that again)
   assert.ok(Math.abs(first * V - 60) < 0.8, `${first * V}`); let t = 0.02; while (1.2 + up * t - G * t * t / 2 > table(0, -(60 + V * t))) t += 0.001; assert.ok(Math.abs(last - 60 / V - t) < 0.08, `${last - 60 / V} for ${t} s`);
  const top = Math.max(...o.y); assert.ok(Math.abs(top - 1.2 - up * up / (2 * G)) < 0.06, `${top}`); assert.ok(o.air.at(-1) === 0 && Math.max(...o.air) > 0.9);
  // slowly it only rolls over it
  const slow = (t) => ({ x: 0, z: -2 * t }), S = times(20, 40), q = over(slow, table, S); assert.ok(Math.max(...S.map((t, i) => q.y[i] - table(0, -2 * t))) < 0.12);
});
test('worked out stretch by stretch, in any order and only where the ground is there, it is one line without a seam', () => {
  const line = () => { const g = new Float32Array(4 * 100); for (let i = 0; i < 100; i++) { g[i * 4] = 0; g[i * 4 + 1] = -99; g[i * 4 + 2] = -V * 0.2 * i; } return g; }, whole = over(at, table, Array.from({ length: 100 }, (_, i) => i * 0.2)), a = line(); let far = 90; const O = new Overground(ofGhost(a, 0.2), { high: table, here: (x, z) => -z < far });
  O.near(9); O.near(9); assert.equal(a[4 * 10 + 1], -99); assert.ok(a[4 * 44 + 1] > -1); assert.equal(O.near(12), 0, 'not loaded there'); far = 1e9; for (let t = 0; t < 21; t += 0.3) O.near(t); for (let i = 0; i < 100; i++) assert.ok(Math.abs(a[i * 4 + 1] - whole.y[i]) < 0.04, `${i}: ${a[i * 4 + 1]} ${whole.y[i]}`); assert.ok(Math.abs(ghostAt(a, 7.7, 0.2).y - table(0, -61.6)) < 0.5); assert.equal(O.near(5), 0, 'once is enough');
});
test('a recording for the replay gets heights, nose and flight of it, and keeps everything else', () => {
  const g = []; for (let i = 0; i < 100; i++) g.push(0, 0, -V * 0.2 * i, 0); const c = runClip(Float32Array.from(g), 19.9, 'x'), was = c.sample(7.9), O = new Overground(ofClip(c), { high: table, here: () => true }); for (let t = 0; t < 20; t += 0.2) O.near(t);
  const f = c.sample(7.9); assert.ok(f.y > table(0, f.z) + 0.15 && f.air > 0.5, `${f.y} ${f.air}`); assert.equal(f.x, was.x); assert.equal(f.z, was.z); assert.equal(f.wheel, was.wheel); assert.ok(c.sample(7.3).pitch > 0.2 && c.sample(8.4).pitch < -0.1); assert.ok(Math.abs(c.sample(15).y) < 0.01);
});
