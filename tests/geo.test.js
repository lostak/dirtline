import test from 'node:test';
import assert from 'node:assert/strict';
import { makeFrame, tileRect, tileAt, tilesAround, lonToPx, latToPx, pxToLon, pxToLat } from '../src/geo.js';
import { decodeHeights, canopy, findTrees } from '../src/decode.js';
import { Terrain } from '../src/terrain.js';

test('frame round-trips and tiles line up', () => {
  const f = makeFrame(46.2, 6.7);
  const g = f.toGeo(1234, -567), l = f.toLocal(g.lat, g.lon);
  assert.ok(Math.abs(l.x - 1234) < 1e-6 && Math.abs(l.z + 567) < 1e-6);
  const t = tileAt(f, 14, 0, 0), r = tileRect(f, 14, t.tx, t.ty), r2 = tileRect(f, 14, t.tx + 1, t.ty);
  assert.ok(r.x0 <= 0 && r.x1 > 0 && r.z0 <= 0 && r.z1 > 0);
  assert.ok(Math.abs(r.x1 - r2.x0) < 1e-9, 'neighbours share an edge');
  assert.ok(Math.abs(pxToLon(lonToPx(6.7, 14), 14) - 6.7) < 1e-9);
  assert.ok(Math.abs(pxToLat(latToPx(46.2, 14), 14) - 46.2) < 1e-9);
  assert.equal(tilesAround(0, 0, 2).length, 25);
  assert.equal(tilesAround(5, 5, 1)[0].tx, 5);
});

test('terrarium decode, smoothing, nodata', () => {
  const rgba = new Uint8ClampedArray(4 * 4 * 4);
  for (let i = 0; i < 16; i++) { rgba[i * 4] = 131; rgba[i * 4 + 1] = 232; rgba[i * 4 + 2] = 0; }   // 32768+1000 -> 1000 m
  rgba[0] = 0; rgba[1] = 0; rgba[2] = 0;   // nodata
  const h = decodeHeights(rgba, 4);
  assert.ok(h.every((v) => Math.abs(v - 1000) < 1e-3), Array.from(h).join(','));
});

test('canopy picks dark green, not grass or rock', () => {
  assert.ok(canopy(30, 52, 32) > 0.5);
  assert.equal(canopy(150, 150, 140), 0);
  assert.equal(canopy(120, 140, 90), 0);
  const N = 40, img = new Uint8ClampedArray(N * N * 4);
  for (let i = 0; i < N * N; i++) { const x = i % N; const c = x < 20 ? [28, 50, 30] : [140, 150, 100]; img.set([...c, 255], i * 4); }
  const t = findTrees(img, N, N, 4, 1000, 7);
  assert.ok(t.length / 3 > 5);
  for (let i = 0; i < t.length; i += 3) assert.ok(t[i] < 0.6, 'trees only in the dark half');
});

test('terrain samples across tile edges and adds features', () => {
  const f = makeFrame(46.2, 6.7), T = new Terrain(f, 14);
  const { tx, ty } = tileAt(f, 14, 0, 0);
  for (const [dx, dy] of [[-1, -1], [0, -1], [1, -1], [-1, 0], [0, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]) {
    const h = new Float32Array(65536);
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) h[y * 256 + x] = ((tx + dx) * 256 + x) * 0.5;   // ramps east
    T.setTile(tx + dx, ty + dy, h);
  }
  const a = T.ground(0, 0), b = T.ground(50, 0);
  assert.ok(b > a, 'rises to the east');
  const n = T.normal(0, 0);
  assert.ok(n.x < 0 && n.y > 0.5);
  T.features = { height: () => 2 };
  assert.ok(Math.abs(T.height(0, 0) - a - 2) < 1e-6);
});

test('medal times: steeper is faster, corners slow you down, medals in order', async () => {
  const { refTime, medalTimes, medalFor } = await import('../src/runs.js');
  const line = Array.from({ length: 201 }, (_, i) => ({ x: 0, z: -i * 5 }));
  const zig = Array.from({ length: 201 }, (_, i) => ({ x: 14 * Math.sin(i / 3), z: -i * 5 }));
  const flat = refTime(line, () => 0), down = refTime(line, (x, z) => z * 0.12), twisty = refTime(zig, (x, z) => z * 0.12);
  assert.ok(down < flat, `${down} < ${flat}`);
  assert.ok(twisty > down * 1.1, `${twisty} vs ${down}`);
  assert.ok(down > 1000 / 14.5, 'never faster than the 50 km/h reference cap');
  const r = { pts: line, statsOk: true }, m = medalTimes(r, (x, z) => z * 0.12);
  assert.ok(m.gold < m.silver && m.silver < m.bronze);
  assert.equal(medalFor(m.gold - 0.1, m), 3); assert.equal(medalFor(m.silver, m), 2); assert.equal(medalFor(m.bronze + 0.1, m), 0); assert.equal(medalFor(0, m), 0);
  assert.equal(medalTimes(r, () => 0), m, 'cached once measured');
});
