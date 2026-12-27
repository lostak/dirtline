// Where the sun stands over a mountain (src/sunside.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { SIDE, fallAlong, fallOf, mainFall, sunOver } from '../src/sunside.js';
import { LIGHTS } from '../src/scene.js';
import { sunDir, sunPosition } from '../src/live.js';

const len = (v) => Math.hypot(...v), golden = LIGHTS.golden.dir;
test('the fall of a slope: which way and how steep, wherever it faces; none where the land is not in', () => {
  for (const [a, k] of [[0, 0.2], [1, 0.5], [2.6, 0.1], [4.4, 0.8]]) { const x = Math.cos(a), z = Math.sin(a), f = fallOf((p, q) => 900 - k * (p * x + q * z), 30, -70); assert.ok(Math.abs(f[0] - k * x) < 1e-9 && Math.abs(f[1] - k * z) < 1e-9, `${f}`); }
  assert.deepEqual(fallOf(() => null, 0, 0), [0, 0]); assert.deepEqual(fallOf(() => 5, 0, 0).map(Math.abs), [0, 0]);
  const f = fallAlong({ pts: [{ x: 0, z: 0 }, { x: 40, z: 500 }, { x: 0, z: 1000 }], drop: 250 }); assert.ok(Math.abs(f[0]) < 1e-12 && Math.abs(f[1] - 0.25) < 1e-12); assert.equal(fallAlong({ pts: [{ x: 0, z: 0 }, { x: 30, z: 0 }], drop: 5 }), null, 'a loop says nothing');
});
test('the golden hour ridden is the one that shines on the slope: evening on a west side, morning on an east side, never higher or lower', () => {
  const faces = (d, f) => (f[0] * d[0] + d[1] + f[1] * d[2]) / (Math.hypot(f[0], 1, f[1]) * len(d));
  assert.deepEqual(sunOver(golden, 46, [-0.4, 0]), golden, 'west side: the evening'); assert.equal(sunOver(golden, 46, [0.4, 0])[0], -golden[0], 'east side: the morning');
  assert.deepEqual(sunOver(golden, 46, [0, 0.4]), golden, 'south side: either, so the evening'); assert.deepEqual(sunOver(golden, 46, null), golden); assert.deepEqual(sunOver(golden, 46, [0.01, 0]), golden, 'nearly flat: no reason to change');
  let lit = 0, was = 0, n = 0; for (let a = 0; a < 6.28; a += 0.1) for (const k of [0.15, 0.35, 0.6]) { const f = [Math.cos(a) * k, Math.sin(a) * k], d = sunOver(golden, 46, f); n++; assert.ok(Math.abs(len(d) - len(golden)) < 1e-12 && d[1] === golden[1]); assert.ok(faces(d, f) >= faces(golden, f) - 1e-12); if (faces(d, f) > 0.05) lit++; if (faces(golden, f) > 0.05) was++; }
  assert.ok(lit > n * 0.78 && lit > was + n * 0.1, `${lit} ${was} of ${n}`);
});
test('noon, dusk, rain and night stay on their side; south of the equator each of them is in the north, as the real sun is', () => {
  for (const [name, L] of Object.entries(LIGHTS)) { if (name !== 'golden') assert.deepEqual(sunOver(L.dir, 40, [0.5, -0.5]), L.dir, name); const d = sunOver(L.dir, -45, null); assert.equal(d[2], -L.dir[2]); assert.ok(d[2] <= 0, `${name}: north`); }
  assert.ok(SIDE.TOO_LOW < golden[1] / len(golden) && golden[1] / len(golden) < SIDE.LOW);
});
test('the real sun agrees: at noon it is in the south at Whistler and in the north at Queenstown', () => {
  const noon = (lat, lon) => { let top = null; for (let h = 0; h < 24; h++) { const p = sunPosition(lat, lon, Date.UTC(2026, 6, 1, h)); if (!top || p.el > top.el) top = p; } return sunDir(top.el, top.az); };
  for (const [lat, lon] of [[50.1, -122.9], [-45, 168.7]]) assert.equal(Math.sign(noon(lat, lon)[2]), Math.sign(sunOver(LIGHTS.day.dir, lat)[2]), `${lat}`);
});
test('a crew has one sun: it goes by the longest trail, whatever order they are listed in and whoever asks', () => {
  const T = (name, len, x, kind = 'mtb') => ({ name, len, kind, drop: 300, pts: [{ x: 0, z: 0 }, { x, z: 0 }] }), L = [T('a', 900, 1000), T('b', 2400, -1000), T('c', 2400, 1000), T('road', 9000, 1000, 'road'), { ...T('loop', 8000, 10) }];
  assert.deepEqual(mainFall(L), [-0.3, 0]); assert.deepEqual(mainFall([...L].reverse()), [-0.3, 0]); assert.equal(mainFall([]), null); assert.equal(mainFall([L[3]]), null);
});
