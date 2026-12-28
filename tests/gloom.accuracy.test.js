// Woods too dark to tell (src/decode.js GLOOM): half the forest on Queenstown's shaded side was missing, because its photo is nearly black there
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canopy, canopyGrid, outOfGloom, GLOOM } from '../src/decode.js';
import { smoothGround } from '../src/fields.js';
import { findSpires, FARF } from '../src/spires.js';
import { placeSpires } from '../src/farforest.js';

const N = 512, r = (i, j, s = 0) => { const v = Math.sin(i * 12.9898 + j * 78.233 + s * 37.7) * 43758.5453; return v - Math.floor(v); };
// a photo from tone(x, y): what is there, in blobs of 4 pixels
const photo = (tone) => { const px = new Uint8ClampedArray(N * N * 4); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) px.set([...tone(x, y, r(x >> 2, y >> 2)), 255], (y * N + x) * 4); return px; };
const BLACK = [2, 1, 2], WOOD = [16, 26, 14], ROCK = [120, 104, 88], share = (px, x0, x1) => { let n = 0, m = 0; for (let y = 40; y < N - 40; y++) for (let x = x0; x < x1; x++, m++) { const k = (y * N + x) * 4; n += canopy(px[k], px[k + 1], px[k + 2]) > 0.35; } return n / m; };

test('a black pixel goes by those round it: trees in a wood, nothing on rock or in a black lake', () => {
  const px = photo((x, y, h) => (x < N / 2 ? (h < 0.45 ? BLACK : WOOD) : h < 0.45 ? BLACK : ROCK)), was = share(px, 40, 216), rock = px.slice();
  assert.ok(was < 0.62, `half the wood is lost: ${was}`); const n = outOfGloom(px, N); assert.ok(n > 40000, `${n}`);
  assert.ok(share(px, 40, 216) > 0.995, `${share(px, 40, 216)}`); assert.equal(share(px, 300, N - 40), 0);
  for (let y = 0; y < N; y += 7) for (let x = 300; x < N; x += 5) for (let a = 0; a < 3; a++) assert.equal(px[(y * N + x) * 4 + a], rock[(y * N + x) * 4 + a], 'rock is left alone');
  const lake = photo((x, y) => (Math.hypot(x - 256, y - 256) < 230 ? BLACK : ROCK)); assert.equal(outOfGloom(lake, N), 0);
  const day = photo((x, y, h) => (h < 0.5 ? WOOD : ROCK)), same = day.slice(); assert.equal(outOfGloom(day, N), 0); assert.deepEqual(day, same, 'a photo without it stays as it is, byte for byte');
});
test('a black patch with nothing to go by in it looks further, and does not become a field', () => {
  const px = photo((x, y, h) => (Math.hypot(x - 256, y - 256) < 26 ? BLACK : h < 0.3 ? BLACK : WOOD.map((v) => v * (0.5 + h)))); outOfGloom(px, N); const k = (256 * N + 256) * 4; assert.ok(canopy(px[k], px[k + 1], px[k + 2]) > 0.35, 'its middle too');
  const open = smoothGround(px, N); let f = 0; for (const v of open) f += v; assert.ok(f / open.length < 0.02, `taken for fields: ${f / open.length}`);
  const g = canopyGrid(px, N, N, 256); assert.ok(g.reduce((s, v) => s + v, 0) / g.length > 250); assert.ok(findSpires(px, N, N, 64, 5).length / 6 > 64 * 64 * 0.98, 'a far tree in every cell');
});
test('the worker does it once the snow is off the photo and before anything looks for trees; so does the page without a worker', () => {
  const w = readFileSync(new URL('../src/tiles.worker.js', import.meta.url), 'utf8'), l = readFileSync(new URL('../src/loader.js', import.meta.url), 'utf8'), at = ['meltSnow(px', 'outOfGloom(px', 'leafOut(px', 'markFields(px', 'findTrees(px'].map((s) => w.indexOf(s));
  assert.ok(at.every((v, i) => v > 0 && (!i || v > at[i - 1])), `${at}`); assert.ok(l.indexOf('outOfGloom(px') > 0 && l.indexOf('outOfGloom(px') < l.indexOf('markFields(px')); assert.equal(GLOOM.G % GLOOM.FAR, 0);
});
test('far off a slope keeps the trees that flat woods can spare, the more the steeper; those that stay come first', () => {
  const spots = new Uint16Array(400 * 6), block = { ids: Array.from({ length: 400 }, (_, i) => i), stay: 100 }, at = (slope) => { const it = placeSpires(spots, () => [0, 0, 0, false, 1, slope, 0], block); let q; while (!(q = it.next()).done); return q.value; };
  const all = [0, FARF.FACE[0], 0.85, FARF.FACE[1], 2].map(at), kept = all.map((s) => s.stay); assert.equal(kept[0], 100); assert.equal(kept[1], 100); assert.ok(kept[2] > 220 && kept[2] < 280, `${kept}`); for (const k of [3, 4]) assert.equal(kept[k], all[k].at.length, 'whatever stands on a face stays');
  // (and a sheer wall is bare but for one in ten: STEEP.WALL)
  assert.ok(kept[3] > 340, `${kept}`); assert.ok(kept[4] > 15 && kept[4] < 80, `${kept}`);
  const p = at(0.85); assert.equal(p.at.length, 400); p.at.forEach(([, , thin], i) => assert.equal(thin, i < p.stay ? 0 : 1)); assert.equal(new Set(p.at.map((a) => a[0])).size, 400);
});
