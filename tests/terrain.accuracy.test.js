// Where a place lies in the height tiles (src/terrain.js): the quick sum near the middle against the mercator formula itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Terrain, nearY } from '../src/terrain.js';
import { makeFrame, latToPx, lonToPx, metersPerPx } from '../src/geo.js';

test('the quick sum gives the pixel the formula gives, to a hundredth of a millimetre, at every latitude one rides at', () => {
  for (const lat of [-45.02, -37.9, 0, 0.001, 20.7, 46.5, 50.1005, 57.1, 69.6]) for (const Z of [11, 14]) {
    const f = makeFrame(lat, 10.1), T = new Terrain(f, Z), m = metersPerPx(lat, Z); let worst = 0;
    for (let z = -26000; z <= 26000; z += 373.7) worst = Math.max(worst, Math.abs(T.yOf(z) - latToPx(f.lat0 - z / f.kz, Z)) * m);
    assert.ok(worst < 1e-5, `${lat} at zoom ${Z}: ${worst} m off`);
    for (const x of [-9000, 0.3, 14000]) assert.ok(Math.abs(T.px0 + x * T.pxPerM - lonToPx(f.lon0 + x / f.kx, Z)) * m < 1e-5);
    assert.equal(nearY(f, Z).length, 6);
  }
});

test('the ground is as high as before, and has() says the same, near and far off', () => {
  const f = makeFrame(46.5, 10.1), Z = 14, T = new Terrain(f, Z), X = Math.floor(lonToPx(f.lon0, Z) / 256), Y = Math.floor(latToPx(f.lat0, Z) / 256);
  for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) T.setTile(X + i, Y + j, Float32Array.from({ length: 65536 }, (_, k) => 900 + 80 * Math.sin((X + i) * 3 + (k & 255) / 9) + 60 * Math.cos((Y + j) * 5 + (k >> 8) / 7)));
  for (let q = 0; q < 4000; q++) { const x = (q * 137.31) % 5200 - 2600, z = (q * 71.77) % 5200 - 2600, [px, py] = T.toPx(x, z), h = T.atPx(px, py); assert.equal(T.has(x, z), T.pix(Math.floor(px), Math.floor(py)) !== null); if (h != null) assert.ok(Math.abs(T.ground(x, z) - h) < 1e-4, `${T.ground(x, z)} for ${h}`); }
  assert.equal(T.has(0, 25000), false); assert.equal(T.has(0, -25000), false);
});

test('and it is asked for quicker', () => {
  const T = new Terrain(makeFrame(46.5, 10.1), 14), ask = (g) => { let best = Infinity, s = 0; for (let k = 0; k < 7; k++) { const t = performance.now(); for (let i = 0; i < 200000; i++) s += g(i * 0.05); best = Math.min(best, performance.now() - t); } return s ? best : best; };
  const quick = ask((z) => T.yOf(z)), slow = ask((z) => latToPx(46.5 - z / 110540, 14)); assert.ok(quick < slow * 0.8, `${quick.toFixed(1)} ms for ${slow.toFixed(1)} ms`);
});

test('which pixel of the map lies at a spot: the quick way says what the formula says, near and far', () => {
  for (const [lat, lon] of [[50.1, -122.95], [-38.2, 176.3], [0.5, 10]]) {
    const f = makeFrame(lat, lon), T = new Terrain(f); for (const x of [-19000, -3211.7, 0, 812.3, 31000]) for (const z of [-26000, -19990, -512.4, 0, 6044.9, 24000]) {
      const [px, py] = T.toPx(x, z); assert.ok(Math.abs(px - lonToPx(f.lon0 + x / f.kx, T.z)) < 1e-5 && Math.abs(py - latToPx(f.lat0 - z / f.kz, T.z)) < 1e-5, `${lat} ${x} ${z}`);
    }
  }
});
