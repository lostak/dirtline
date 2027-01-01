// Braking bumps: where they lie, how deep, and that the picture, the ground under the tyres and the fork tell the same story
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { BUMPS, BUMPS_LAY, BUMPS_PARS, across, depthFor, stretches, swell, wave } from '../src/brakebumps.js';
import { pointAt } from '../src/trails.js'; import { withRows } from '../src/lod.js';
import { newBike, step } from '../src/bike.js';

function line(parts) { const pts = [{ x: 0, z: 0 }]; let x = 0, z = 0, h = 0; for (const [m, r] of parts) for (let s = 0; s < m; s += 0.5) { h += r ? 0.5 / r : 0; x += Math.sin(h) * 0.5; z += Math.cos(h) * 0.5; pts.push({ x, z }); } let len = 0; pts.forEach((p, i) => { if (i) len += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z); }); return { id: 'way/7', kind: 'mtb', diff: 2, pts, len, width: 1.4 }; }
// so many corners alike, a straight between them: what share of them has any
const many = (r, straight, n = 60) => line(Array.from({ length: n }, (_, i) => [[straight, 0], [11.5, i % 2 ? r : -r]]).flat());

test('they lie before tight corners with a run at them, and end just in the corner', () => {
  const t = many(8, 40), L = stretches(t), down = L.filter((z) => z.way > 0), cell = 51.5; assert.ok(down.length > 60 * BUMPS.SHARE - 12 && down.length < 60 * BUMPS.SHARE + 12, `${down.length} of 60`);
  for (const z of down) { const at = (z.b % cell + cell) % cell; assert.ok(at > 40 && at < 44, `ends ${at.toFixed(1)} m into 40 m of straight`); assert.ok(z.b - z.a >= BUMPS.LONG[0] - 0.1 && z.b - z.a <= BUMPS.LONG[1] + 0.1); assert.ok(z.k >= 0.6 && z.k <= 1); }
  const up = L.filter((z) => z.way < 0); assert.ok(up.length > 30); for (const z of up) { const at = z.a % cell; assert.ok(at > 47 && at < 51, `the other way they end at the corner too: ${at.toFixed(1)}`); }
});
test('none on wide bends, without a run at the corner, on easy trails, roads or short stubs', () => {
  assert.equal(stretches(many(30, 40)).length, 0); assert.equal(stretches(many(8, 8)).length, 0); const t = many(8, 40); assert.equal(stretches({ ...t, diff: 0 }).length, 0); assert.equal(stretches({ ...t, kind: 'track' }).length, 0); assert.equal(stretches({ ...t, len: 40 }).length, 0);
  assert.deepEqual(stretches(t), stretches(many(8, 40)), 'the same for everybody'); assert.notDeepEqual(stretches({ ...t, id: 'way/8' }), stretches(t));
});
test('as deep as the land is steep, and none where one climbs into the corner', () => {
  const z = { a: 10, b: 20, k: 1, way: 1 }; assert.equal(depthFor(z, 0.4), 0); assert.equal(depthFor(z, -3), 0); assert.equal(depthFor(z, 2), 1); const m = depthFor(z, 0.9); assert.ok(m > 0.3 && m < 0.7); assert.equal(depthFor({ ...z, way: -1 }, 2), 0); assert.equal(depthFor({ ...z, way: -1 }, -2), 1);
});
test('they grow towards the corner, without a step, and leave the edges of the trail smooth', () => {
  const z = { a: 10, b: 24, k: 1, way: 1 }; let was = 0, top = 0; for (let s = 9; s < 25; s += 0.05) { const v = swell(z, 1, s); assert.ok(Math.abs(v - was) < 0.1); was = v; if (v > top) top = v; if (s < 15) assert.ok(v < 0.8); } assert.ok(top > 0.98); assert.ok(Math.abs(swell({ ...z, way: -1 }, 1, 12) - swell(z, 1, 22)) < 1e-9);
  assert.equal(across(0, 0.7), 1); assert.equal(across(0.6, 0.7), 0); assert.equal(across(-0.6, 0.7), 0);
});
test('the wave is as long as it says, never quite even, and the shader has the same one', () => {
  const tops = []; for (let s = 0.01; s < 200; s += 0.01) if (wave(s) > wave(s - 0.01) && wave(s) >= wave(s + 0.01)) tops.push(s); const gaps = tops.slice(1).map((v, i) => v - tops[i]), mean = gaps.reduce((a, b) => a + b) / gaps.length; assert.ok(Math.abs(mean - BUMPS.WAVE) < 0.02, `${mean}`); assert.ok(Math.max(...gaps) - Math.min(...gaps) > 0.05 && Math.min(...gaps) > 0.5);
  const js = BUMPS_PARS.match(/\{ (float q[^}]+)\}/)[1].replace('float q', 'const q').replaceAll('sin(', 'Math.sin('), glsl = new Function('s', 'mod', js), mod = (v, m) => v - Math.floor(v / m) * m; for (let s = 0; s < 9000; s += 7.37) assert.ok(Math.abs(glsl(s, mod) - wave(s)) < 1e-2, `${s}`);
  for (let s = 73.5; s < 74.5; s += 0.01) assert.ok(Math.abs(wave(s) - wave(s - 0.01)) < 0.1, 'no step where it starts again'); assert.match(BUMPS_LAY, /am = mod\(al/); assert.ok(!/sin\([^)]*\bal\b/.test(BUMPS_LAY), 'no sine of a number in the thousands: graphics chips get it wrong');
});
test('a thinned line keeps rows where they begin, grow and end', () => {
  const S = Array.from({ length: 41 }, (_, i) => ({ s: i * 1.5, x: i * 1.5, z: 0 })), L = withRows([S[0], S[40]], S, [{ a: 20, b: 33 }]), at = L.map((p) => p.s); assert.deepEqual(at, [...at].sort((a, b) => a - b)); assert.ok(at.some((s) => Math.abs(s - 20) <= 1.6) && at.some((s) => Math.abs(s - 33) <= 1.6)); assert.ok(L.length >= 7 && L.length < 14); assert.equal(withRows(L, S, [{ a: 20, b: 33 }]).length, L.length); assert.equal(withRows([S[0], S[5]], S, [{ a: 20, b: 33 }]).length, 2);
});

// a slope of 12 %, with or without bumps, ridden at v m/s
function ride(k, v, { brake = 0, secs = 1.5 } = {}) {
  const S = 0.12, w = { height: (x, z) => z * S, normal: () => { const l = Math.hypot(1, S); return { x: 0, y: 1 / l, z: -S / l }; }, surface: (x, z) => ({ onTrail: true, grip: 1.05, roll: 0.014, rough: 0.2 + BUMPS.ROUGH * k, dir: { x: 0, z: -1 }, dist: Math.abs(x), ...(k && { bumps: { k, s: -z } }) }), obstacles: () => [] };
  const b = newBike(0, 0, 0, 0, 'trail'); b.p.y = 0; b.v = { x: 0, y: -v * S, z: -v }; b.speed = v; const sus = [], ev = []; for (let i = 0; i < secs * 120; i++) { ev.push(...step(w, b, { pedal: 0, brake, steer: 0, lean: 0 }, 1 / 120)); sus.push(b.suspF); } return { b, ev, swing: Math.max(...sus.slice(30)) - Math.min(...sus.slice(30)), y: b.p.y - b.p.z * S };
}
test('the fork works on them, the bike stays on the ground, and one stops later than on smooth dirt', () => {
  for (const v of [4, 8, 12]) { const on = ride(1, v), off = ride(0, v); assert.ok(on.swing > off.swing + 0.01, `${v} m/s: ${on.swing.toFixed(3)} against ${off.swing.toFixed(3)} m`); assert.ok(on.swing < 0.17); assert.ok(on.b.grounded && !on.b.crashed); assert.ok(Math.abs(on.y - off.y) < 0.02); assert.ok(!on.ev.some((e) => e.type === 'crash' || e.type === 'land')); }
  const far = (k) => -ride(k, 9, { brake: 1, secs: 4 }).b.p.z; assert.ok(far(1) > far(0) * 1.03, `${far(1).toFixed(1)} m against ${far(0).toFixed(1)} m`); assert.ok(far(1) < far(0) * 1.6);
});
test('the trail is drawn by this wave, and the world asks for it', () => { const w = readFileSync(new URL('../src/world.js', import.meta.url), 'utf8'); for (const q of ['${BUMPS_PARS}', '${BUMPS_LAY}', '${BUMPS_LEAN}', "setAttribute('bmp'"]) assert.ok(w.includes(q), q); });
