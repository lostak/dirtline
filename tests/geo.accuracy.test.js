// Round 2 (Dec 18 2026): the small geo/vector helpers every ride leans on (nearest trail, distances to
// places, tile picking), with hand-worked numbers. R = 6,371 km for great circles, 6,378,137 m for mercator.
import test from 'node:test';
import assert from 'node:assert/strict';
import { R_EARTH, metersPerPx, makeFrame, tileRect, tileAt, tilesAround, tileKey, haversine, closestOnSeg, clamp, lerp, smooth, wrapAngle, terrarium } from '../src/geo.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} vs ${b} (±${tol})`);

test('haversine: a degree of latitude, a quarter and half of the equator, a real city pair', () => {
  near(haversine(0, 0, 1, 0), 6371000 * Math.PI / 180, 1e-6, '111,194.93 m');
  near(haversine(45, 7, 46, 7), 111194.93, 0.01, 'same along any meridian');
  near(haversine(0, 0, 0, 90), 6371000 * Math.PI / 2, 1e-6);
  near(haversine(0, 0, 0, 180), 6371000 * Math.PI, 1e-6, 'antipodes');
  near(haversine(60, 0, 60, 1), 111194.93 * 0.5, 2, 'a degree of longitude at 60° is about half');
  near(haversine(51.5074, -0.1278, 48.8566, 2.3522), 343560, 1000, 'London–Paris ≈ 343.6 km');
  assert.equal(haversine(12.3, 45.6, 12.3, 45.6), 0);
  near(haversine(10, 20, 30, 40), haversine(30, 40, 10, 20), 1e-9, 'symmetric');
});

test('closest point on a segment: middle, both ends clamped, zero-length segment', () => {
  assert.deepEqual(closestOnSeg(5, 5, 0, 0, 10, 0), { t: 0.5, x: 5, z: 0, d2: 25 });
  assert.deepEqual(closestOnSeg(-3, 4, 0, 0, 10, 0), { t: 0, x: 0, z: 0, d2: 25 });
  assert.deepEqual(closestOnSeg(13, 4, 0, 0, 10, 0), { t: 1, x: 10, z: 0, d2: 25 });
  assert.deepEqual(closestOnSeg(3, 4, 0, 0, 0, 0), { t: 0, x: 0, z: 0, d2: 25 });
  const c = closestOnSeg(0, 10, 0, 0, 10, 10);              // onto the diagonal: foot at (5, 5)
  near(c.t, 0.5, 1e-12); near(c.x, 5, 1e-12); near(c.z, 5, 1e-12); near(c.d2, 50, 1e-9);
});

test('clamp, lerp, smoothstep, wrapAngle', () => {
  assert.deepEqual([clamp(-1, 0, 1), clamp(0.3, 0, 1), clamp(7, 0, 1)], [0, 0.3, 1]);
  assert.deepEqual([lerp(10, 20, 0), lerp(10, 20, 0.25), lerp(10, 20, 1), lerp(10, 20, 2)], [10, 12.5, 20, 30]);
  assert.deepEqual([smooth(-1), smooth(0), smooth(0.25), smooth(0.5), smooth(1), smooth(3)], [0, 0, 0.15625, 0.5, 1, 1]);
  near(wrapAngle(3 * Math.PI / 2), -Math.PI / 2, 1e-12);
  near(wrapAngle(-7 * Math.PI / 2), Math.PI / 2, 1e-12);
  for (let a = -30; a <= 30; a += 0.71) { const w = wrapAngle(a); assert.ok(w >= -Math.PI && w <= Math.PI); near(Math.cos(w), Math.cos(a), 1e-9); }
});

test('tiles: metres per pixel, exact tile size in the local frame, tile under a point', () => {
  near(metersPerPx(0, 0), 2 * Math.PI * R_EARTH / 256, 1e-9);
  near(metersPerPx(60, 14), metersPerPx(0, 14) / 2, 1e-9);
  // the frame uses 111,320 m per degree of longitude at the equator: a z14 tile is 360/16384 degrees wide
  const f = makeFrame(0, 0);
  const r = tileRect(f, 14, 8192, 8192);
  near(r.x1 - r.x0, 360 / 16384 * 111320, 1e-6, '2,445.996 m');
  near(r.x0, 0, 1e-9); near(r.z0, 0, 1e-9);
  assert.deepEqual(tileAt(f, 1, 0, 0), { tx: 1, ty: 1 });
  assert.deepEqual(tileAt(f, 1, -1, 0), { tx: 0, ty: 1 }, 'a metre west of Greenwich is the western tile');
  assert.deepEqual(tileAt(f, 1, 0, -1), { tx: 1, ty: 0 }, 'a metre north of the equator is the northern tile');
  assert.equal(tileKey(14, 2596, 5549), '14/2596/5549');
});

test('tilesAround: nearest first, rings counted, square pattern', () => {
  const t = tilesAround(10, 20, 2);
  assert.equal(t.length, 25);
  assert.deepEqual(t[0], { tx: 10, ty: 20, ring: 0, d: 0 });
  assert.deepEqual([0, 1, 2].map((r) => t.filter((x) => x.ring === r).length), [1, 8, 16]);
  for (let i = 1; i < t.length; i++) assert.ok(t[i].d >= t[i - 1].d, 'sorted by distance');
  assert.deepEqual(t.slice(1, 5).map((x) => x.d), [1, 1, 1, 1]);
  assert.deepEqual(tilesAround(0, 0, 0), [{ tx: 0, ty: 0, ring: 0, d: 0 }]);
});

test('terrarium: sea level, a summit, the 1/256 m fraction', () => {
  assert.equal(terrarium(128, 0, 0), 0);
  assert.equal(terrarium(139, 4, 0), 2820);          // 35,584 + 4 − 32,768
  assert.equal(terrarium(127, 255, 128), -0.5);
});
