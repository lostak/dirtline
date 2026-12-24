// What plants stand on and wheels roll on is the ground you see: Terrain.ground() against the mesh that is drawn, on a height
// map as rough as those of the high Alps, and across the edges of tiles.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Terrain } from '../src/terrain.js';
import { makeFrame } from '../src/geo.js';
import { buildAdaptive } from '../src/grid.js';

const Z = 14, frame = makeFrame(47.38, 12.65);
function land(rough) {
  const T = new Terrain(frame, Z), [px, py] = T.toPx(0, 0), tx = Math.floor(px / 256), ty = Math.floor(py / 256); let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) T.setTile(tx + i, ty + j, Float32Array.from({ length: 65536 }, (_, k) => { const x = i * 256 + (k & 255), y = j * 256 + (k >> 8); return 1500 + 60 * Math.sin(x / 40) * Math.cos(y / 55) + (rnd() - 0.5) * 2 * rough; }));
  return { T, tx, ty, px, py };
}
// how far ground() is from the drawn triangles within `reach` m of the middle: sorted
function gaps({ T, tx, ty, px, py }, reach) {
  const g = buildAdaptive(frame, T, Z, tx, ty, 256, 0, { fx: px - tx * 256, fy: py - ty * 256, floor: 0.05, perM: 0.0028 }), out = [];
  for (let i = 0; i < g.idx.length; i += 3) {
    const v = [0, 1, 2].map((k) => [0, 1, 2].map((c) => g.pos[g.idx[i + k] * 3 + c])); if (Math.hypot(v[0][0], v[0][2]) > reach) continue;
    if (Math.abs((v[1][0] - v[0][0]) * (v[2][2] - v[0][2]) - (v[2][0] - v[0][0]) * (v[1][2] - v[0][2])) < 1) continue;   // (a skirt)
    for (const [a, b] of [[1 / 3, 1 / 3], [0.5, 0.5], [0.5, 0], [0, 0.5], [0.2, 0.6], [1, 0]]) { const at = (c) => v[0][c] * a + v[1][c] * b + v[2][c] * (1 - a - b); out.push(Math.abs(T.ground(at(0), at(2)) - at(1))); }
  }
  return out.sort((p, q) => p - q);
}
test('near the rider the ground stands where it is drawn: a few cm on a rough height map, less on a smooth one', () => {
  const rough = gaps(land(0.8), 40), smooth = gaps(land(0), 40), at = (a, k) => a[Math.floor(k * (a.length - 1))];
  assert.ok(rough.length > 500 && smooth.length > 50);
  assert.ok(at(rough, 0.95) < 0.25 && at(rough, 0.5) < 0.09, `rough: ${at(rough, 0.5)} ${at(rough, 0.95)}`);
  assert.ok(at(smooth, 1) < 0.07, `smooth: ${at(smooth, 1)}`);
});
test('it runs on without a step over the edge of a tile, and a corner is the mean of the four pixels round it', () => {
  const { T, tx, ty } = land(0.8), X = tx * 256, Y = ty * 256;
  for (let k = 0; k < 200; k++) { const y = Y + 3 + k * 1.21; assert.ok(Math.abs(T.atPx(X - 1e-6, y) - T.atPx(X + 1e-6, y)) < 1e-4); assert.ok(Math.abs(T.atPx(X + 1 - 1e-6, y) - T.atPx(X + 1 + 1e-6, y)) < 1e-4); assert.ok(Math.abs(T.atPx(X + 40.3, Y + 1 - 1e-6) - T.atPx(X + 40.3, Y + 1 + 1e-6)) < 1e-4); }
  for (const [x, y] of [[X, Y], [X + 1, Y + 7], [X + 100, Y + 77], [X + 255, Y + 256]]) assert.ok(Math.abs(T.atPx(x, y) - (T.pix(x - 1, y - 1) + T.pix(x, y - 1) + T.pix(x - 1, y) + T.pix(x, y)) / 4) < 1e-3);
});
test('by a tile that has not come yet it goes by the pixels there are; far from any there is none', () => {
  const T = new Terrain(frame, Z), [px, py] = T.toPx(0, 0), tx = Math.floor(px / 256), ty = Math.floor(py / 256); T.setTile(tx, ty, new Float32Array(65536).fill(1234));
  assert.equal(T.atPx(tx * 256 + 0.2, ty * 256 + 40), 1234); assert.equal(T.atPx(tx * 256 + 255.9, ty * 256 + 255.9), 1234); assert.equal(T.atPx(tx * 256 - 5, ty * 256 + 40), null);
});
