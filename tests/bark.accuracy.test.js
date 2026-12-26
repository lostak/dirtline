// The painted bark (src/bark-paint.js): it tiles, keeps a tree's colour, leans no way on the whole, and each kind looks like itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BARKS, barkAt, barkPieces, paintBark } from '../src/bark-paint.js';
import { KINDS, SPRUCE, PINE, barkOf } from '../src/foliage.js';

const { W, H, N, MEAN } = BARKS, px = paintBark(), at = (kind, x, y, c) => px[(kind * W * H + ((y + H) % H) * W + ((x + W) % W)) * 4 + c];
const NAMES = ['spruce', 'oak', 'pine', 'birch', 'gum'];
const mean = (kind, c) => { let s = 0; for (let i = 0; i < W * H; i++) s += px[(kind * W * H + i) * 4 + c]; return s / (W * H); };

test('each sheet is as light as a half on the whole, has as much on it as its stand-in says, and leans no way', () => {
  assert.equal(px.length, W * H * 4 * N); assert.equal(MEAN.length, N);
  for (let k = 0; k < N; k++) {
    assert.ok(Math.abs(mean(k, 0) / 255 - 0.5) < 0.012, `${NAMES[k]}: ${mean(k, 0) / 255}`); assert.ok(Math.abs(mean(k, 1) / 255 - MEAN[k]) < 0.015, `${NAMES[k]}: ${mean(k, 1) / 255}, said to be ${MEAN[k]}`);
    for (const c of [2, 3]) assert.ok(Math.abs(mean(k, c) - 128) < 2.5, `${NAMES[k]} leans: ${mean(k, c)}`);
  }
});

test('it tiles: across the seam it changes no more than anywhere else', () => {
  for (let k = 0; k < N; k++) for (const [dx, dy, n, m] of [[1, 0, W, H], [0, 1, H, W]]) {
    const step = (i) => { let s = 0; for (let j = 0; j < m; j++) { const x = dx ? i : j, y = dx ? j : i; s += Math.abs(at(k, x, y, 0) - at(k, x + dx, y + dy, 0)); } return s / m; };
    let all = 0; for (let i = 0; i < n - 1; i += 5) all = Math.max(all, step(i)); assert.ok(step(n - 1) < all * 1.15, `${NAMES[k]} ${dx ? 'round' : 'up'}: ${step(n - 1).toFixed(1)}, at most ${all.toFixed(1)} elsewhere`);
  }
});

test('each kind like itself: long ridges up an oak, marks across a birch, plates as tall as wide on a pine, a gum smooth', () => {
  const rough = (k, dx, dy, d) => { let s = 0; for (let y = 0; y < H; y += 3) for (let x = 0; x < W; x += 3) s += Math.abs(at(k, x, y, 0) - at(k, x + dx * d, y + dy * d, 0)); return s / (W * H / 9); };
  const way = (k) => rough(k, 1, 0, 6) / rough(k, 0, 1, 6);   // over 1: it changes more round the trunk than up it
  assert.ok(way(1) > 1.5, `oak ${way(1)}`); assert.ok(way(4) > 1.15, `gum ${way(4)}`); for (const k of [0, 2]) assert.ok(way(k) > 0.75 && way(k) < 1.5, `${NAMES[k]} ${way(k)}`);
  // a birch's marks: runs of black much longer round the trunk than up it
  const run = (dx, dy) => { let n = 0, s = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (at(3, x, y, 1) > 110) { s++; if (at(3, x - dx, y - dy, 1) <= 110) n++; } return s / n; }; assert.ok(run(1, 0) > run(0, 1) * 2.2, `${run(1, 0)} round, ${run(0, 1)} up`);
  const lean = (k) => { let s = 0; for (let i = 0; i < W * H; i++) s += Math.abs(px[(k * W * H + i) * 4 + 2] - 128); return s / (W * H); }; assert.ok(lean(1) > lean(4) * 2.5 && lean(2) > lean(4) * 1.8, `oak ${lean(1)}, pine ${lean(2)}, gum ${lean(4)}`);
});

test('its slopes are the ones of what it stands out by', () => {
  const o = [0, 0, 0], m = BARKS.DRAWN / W, n = (v, k) => (v + k) % k; let far = 0, count = 0, big = 0;
  for (let k = 0; k < N; k++) for (let i = 0; i < 400; i++) { const x = (i * 97) % W, y = (i * 181) % H, h = (a, b) => barkAt(k, n(a, W) / W, n(b, H) / H, o)[0], s = (h(x + 1, y) - h(x - 1, y)) / (2 * m), want = Math.min(1, Math.max(-1, s / BARKS.MOST)); far = Math.max(far, Math.abs((at(k, x, y, 2) - 128) / 127 - want)); count++; if (Math.abs(want) > 0.3) big++; }
  assert.ok(far < 0.006, `${far} off`); assert.ok(big > count * 0.05, 'and some of it is steep');
});

test('painted piece by piece it is the same sheet, in pieces short enough for the worker', () => {
  const it = barkPieces(64, 128); let n = 0, r = it.next(); while (!r.done) { n++; r = it.next(); } assert.deepEqual(r.value, paintBark(64, 128)); assert.ok(n >= N * 5);
});

test('every tree has the bark of its kind', () => {
  assert.deepEqual([barkOf('spruce').id, barkOf('pine').id, KINDS.aspen.BARK, KINDS.birch.BARK, KINDS.gum.BARK], [-1, -6, -2, -3, -4]); assert.ok(SPRUCE.TRUNK && PINE);
  for (const [name, K] of Object.entries(KINDS)) if (!['aspen', 'birch', 'gum'].includes(name)) assert.ok(K.BARK === -5 || K.BARK === -6, `${name}: ${K.BARK}`);
});
