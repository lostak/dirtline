// The photo's tree shadows, lifted off the ground (src/lift.js), and the scattered trees that stand there instead (src/spires.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { liftShadows, LIFT } from '../src/lift.js';
import { findSpires, FARF } from '../src/spires.js';

const photo = (n, f) => { const p = new Uint8ClampedArray(n * n * 4); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) p.set([...f(x, y), 255], (y * n + x) * 4); return p; };
const at = (p, n, x, y) => [...p.slice((y * n + x) * 4, (y * n + x) * 4 + 4)], lum = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
const SOIL = [140, 128, 96], CROWN = [34, 44, 30];
// a lone crown 5 m across every 40 m on bare soil, 2 m a pixel
const lone = (x, y) => (Math.hypot((x % 20) - 10, (y % 20) - 10) < 2.6 ? CROWN : SOIL);

test('a crown\'s dark blob gives back most of its difference, and the open ground beside it stays as it was', () => {
  const n = 256, p = photo(n, lone); liftShadows(p, n, 2);
  const c = at(p, n, 130, 130), was = lum(SOIL) - lum(CROWN), now = lum(SOIL) - lum(c); assert.ok(now < was * 0.35, `${was.toFixed(0)} -> ${now.toFixed(0)}`);
  assert.deepEqual(at(p, n, 120, 120), [...SOIL, 255]); assert.ok(c[0] > c[1] && c[1] > c[2], 'the soil\'s colour, not grey');
});

test('what is even stays exactly the same: a meadow, a whole wood, and the line between them away from it', () => {
  const n = 256, even = photo(n, () => SOIL), copy = even.slice(); liftShadows(even, n, 2); for (let i = 0; i < even.length; i++) assert.ok(Math.abs(even[i] - copy[i]) <= 1);
  const p = photo(n, (x) => (x < 128 ? CROWN : SOIL)); liftShadows(p, n, 2); const far = Math.ceil(LIFT.REACH * 2 / 2) + 1;
  for (const y of [3, 128, 252]) { for (const x of [0, 60, 128 - far]) at(p, n, x, y).slice(0, 3).forEach((v, i) => assert.ok(Math.abs(v - CROWN[i]) <= 1, `wood ${x}`)); for (const x of [128, 200, 255]) assert.deepEqual(at(p, n, x, y).slice(0, 3), SOIL, `meadow ${x}`); }
});

test('nothing is ever made darker, the same at every sharpness, and the field marks in the alpha never reach the picture', () => {
  const rnd = (() => { let a = 7; return () => (a = (a * 48271) % 2147483647) / 2147483647; })();
  for (const n of [1, 7, 64, 200]) { const p = photo(n, () => [rnd() * 255, rnd() * 255, rnd() * 255]), q = p.slice(); for (let k = 3; k < p.length; k += 8) p[k] = 1; liftShadows(p, n, 1.9); for (let k = 0; k < p.length; k += 4) { assert.ok(lum(p.slice(k, k + 3)) >= lum(q.slice(k, k + 3)) - 1.5); assert.equal(p[k + 3], 255); } }
  const lit = [1, 2, 4].map((s) => { const n = 128 * s, p = photo(n, (x, y) => lone(x / s, y / s)); liftShadows(p, n, 2 / s); return lum(at(p, n, 70 * s, 70 * s)); }); for (const v of lit) assert.ok(Math.abs(v - lit[0]) < 5, `${lit.map((q) => q.toFixed(0))}`);
});

test('a neighbour\'s photo meets it without a step: both sides of a tile edge are compared with land that runs on', () => {
  const n = 256, p = photo(n, () => SOIL); for (let y = 0; y < n; y++) p.set([...CROWN, 255], (y * n + 100) * 4); liftShadows(p, n, 2);
  for (let y = 1; y < n; y++) assert.ok(Math.abs(lum(at(p, n, 100, y)) - lum(at(p, n, 100, y - 1))) < 2, `row ${y}`);
});

test('the worker lifts them last: after trees, woods, fields and colours have been read', async () => {
  const w = await readFile(new URL('../src/tiles.worker.js', import.meta.url), 'utf8'), i = w.indexOf('liftShadows(px');
  for (const f of ['meltSnow(px', 'leafOut(px', 'markFields(px', 'findTrees(px', 'canopyGrid(px', 'coverGrid(px', 'findSpires(px', 'groundTint(px']) assert.ok(w.indexOf(f) > 0 && w.indexOf(f) < i, f);
  assert.ok(i < w.indexOf('putImageData(shot, 0, 0)', i) && w.indexOf('putImageData(shot, 0, 0)', i) < w.indexOf('transferToImageBitmap'));
});

test('scattered trees stand on their own crowns; a full wood has one a cell as before; bare ground has none', () => {
  const n = 1024, N = FARF.low.N, sparse = photo(n, (x, y) => (Math.hypot((x % 20) - 10, (y % 20) - 10) < 5 ? CROWN : SOIL)), S = findSpires(sparse, n, n, N, 5), k = S.length / 6, share = Math.PI * 25 / 400;
  for (let i = 0; i < k; i++) { const x = S[i * 6] / 65535 * n, y = S[i * 6 + 1] / 65535 * n; assert.ok(Math.hypot((x % 20) - 10, (y % 20) - 10) < 7.5, 'on a crown'); }
  const once = N * N * share; assert.ok(k > once * 2 && k <= N * N, `${k} trees, one look a cell finds about ${Math.round(once)}`);
  assert.equal(findSpires(photo(n, () => CROWN), n, n, N, 5).length / 6, N * N); assert.equal(findSpires(photo(n, () => SOIL), n, n, N, 5).length, 0);
  // clearing one corner moves no tree elsewhere
  const cut = photo(n, (x, y) => (x < 200 && y < 200 ? SOIL : Math.hypot((x % 20) - 10, (y % 20) - 10) < 5 ? CROWN : SOIL)), C = findSpires(cut, n, n, N, 5), key = (A) => { const o = new Set(); for (let i = 0; i < A.length; i += 6) o.add(A[i] + ',' + A[i + 1]); return o; }, all = key(S);
  for (const q of key(C)) assert.ok(all.has(q));
});
