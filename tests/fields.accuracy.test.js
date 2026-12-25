// Crops and meadows as dark green as a forest are open ground (src/fields.js); woods, hedges and lone trees stay
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { FIELD, OPEN, smoothGround, markFields } from '../src/fields.js';
import { canopy, canopyGrid, coverGrid, findTrees, groundTint, COVER_G } from '../src/decode.js';
import { findSpires } from '../src/spires.js';

const G = FIELD.G, rnd = (s) => { let a = s >>> 0; return () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296; }; };
// a photo n px wide, painted cell by cell (256 across): kind(i, j) -> 'crop' (one tone, 3% uneven), 'wood' (crowns and
// shadows, 12% uneven), 'hedge' (dark, a few cells wide), 'soil', 'soft' (a forest in a blurred photo), 'lull' (a spot in it with no crown to be seen) or 'lawn'
const TONE = { crop: [50, 78, 44, 0.03], wood: [44, 60, 34, 0.13], hedge: [28, 40, 24, 0.13], soil: [150, 128, 100, 0.03], soft: [44, 60, 34, 0.06], lull: [44, 60, 34, 0.03], lawn: [58, 84, 42, 0.03] };
function photo(kind, n = 512, seed = 7) {
  const px = new Uint8ClampedArray(n * n * 4), r = rnd(seed), q = n / G, v = new Float32Array(G * G); for (let c = 0; c < v.length; c++) v[c] = (r() + r() + r() - 1.5) * 2;   // (spread 1)
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = Math.floor(i / q), b = Math.floor(j / q), [R, g, B, u] = TONE[kind(a, b)], f = 1 + u * v[b * G + a], k = (j * n + i) * 4; px[k] = R * f; px[k + 1] = g * f; px[k + 2] = B * f; px[k + 3] = 255; }
  return px;
}
const share = (M, is) => { let n = 0, on = 0; for (let j = 4; j < G - 4; j++) for (let i = 4; i < G - 4; i++) if (is(i, j)) { n++; if (M[j * G + i]) on++; } return on / n; };
const half = (i) => (i < 128 ? 'crop' : 'wood');

test('a crop and a wood of the same green: only the wood is forest', () => {
  assert.ok(canopy(...TONE.crop) > 0.35 && canopy(...TONE.wood) > 0.35, 'by colour alone both are');
  for (const n of [256, 512, 1024]) {
    const M = smoothGround(photo(half, n), n);
    assert.ok(share(M, (i) => i < 124) > 0.99, `crop, ${n} px`); assert.ok(share(M, (i) => i > 132) < 0.005, `wood, ${n} px`);
  }
});

test('a field runs to its own edge, and the hedge round it stays', () => {
  const hedge = (i, j) => i % 64 < 3 || j % 64 < 3, M = smoothGround(photo((i, j) => (hedge(i, j) ? 'hedge' : 'crop')), 512);
  assert.ok(share(M, (i, j) => !hedge(i, j)) > 0.97, 'no fringe of trees left inside the hedge');
  assert.ok(share(M, hedge) < 0.02, 'the hedge is still trees');
});

test('a smooth gap between crowns is not a field; one 80 m across is', () => {
  const patch = (s) => (i, j) => (Math.abs(i - 100) <= s && Math.abs(j - 100) <= s ? 'crop' : 'wood');
  assert.equal(smoothGround(photo(patch(3)), 512).reduce((a, b) => a + b, 0), 0);
  assert.ok(share(smoothGround(photo(patch(9)), 512), (i, j) => patch(9)(i, j) === 'crop') > 0.9);
  // the same at the rim of the tile, where there is only half as much to look at
  const rim = smoothGround(photo((i) => (i < 12 ? 'crop' : 'wood')), 512); let on = 0; for (let j = 0; j < G; j++) on += rim[j * G]; assert.ok(on > G * 0.95, `${on} of ${G}`);
});

test('a blurred photo of a forest is no meadow, in the eastern US, where the map leaves woods out; fields stay fields', () => {
  const tree = (r, g, b) => canopy(r, g, b) > 0.35, at = (i, j, x, y, r) => Math.hypot(i - x, j - y) < r, lulls = (i, j) => at(i, j, 60, 60, 16) || at(i, j, 180, 190, 25), byRoad = (i, j) => i > 60 && i < 100 && j > 150 && j < 240;
  const hill = (i, j) => (i > 101 && i < 105 ? 'soil' : lulls(i, j) || byRoad(i, j) ? 'lull' : at(i, j, 200, 60, 22) ? 'lawn' : 'soft');
  const was = smoothGround(photo(hill), 512), now = smoothGround(photo(hill), 512, tree);
  assert.ok(share(was, lulls) > 0.9, 'smooth enough to be taken for fields'); assert.ok(share(now, lulls) < 0.02, `${share(now, lulls)}`); assert.ok(share(now, (i, j) => byRoad(i, j) && i > 64 && i < 96) < 0.1, 'beside a road too'); assert.ok(share(now, (i, j) => at(i, j, 200, 60, 18)) > 0.9, 'a lawn in it is still one');
  for (const kind of [half, (i, j) => (i % 60 < 4 ? 'hedge' : 'crop'), (i, j) => (at(i, j, 128, 128, 40) ? 'crop' : 'wood'), (i, j) => (at(i, j, 128, 128, 40) ? 'lull' : 'wood')]) assert.deepEqual([...smoothGround(photo(kind), 512, tree)], [...smoothGround(photo(kind), 512)]);
});

test('what the map or the winter woods call a wood is one, however smooth', () => {
  const map = new Uint8Array(G * G), bare = new Uint8Array(G * G); for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { map[j * G + i] = j < 60 ? 1 : 0; bare[j * G + i] = j > 200 ? 200 : 90; }
  const M = smoothGround(photo(() => 'crop'), 512, [map, 1], [bare, 128]);
  assert.equal(share(M, (i, j) => j < 60 || j > 200), 0); assert.equal(share(M, (i, j) => j >= 60 && j <= 200), 1);
  assert.equal(share(smoothGround(photo(() => 'crop'), 512, [null, 1], [undefined, 128]), () => true), 1, 'no map yet: the photo alone');
});

test('trees, the near forest and the far forest all leave the field alone, and it keeps its colour', () => {
  const n = 512, plain = photo(half), px = photo(half), M = markFields(px, n); assert.ok(M);
  for (let k = 0; k < px.length; k += 4) assert.ok(px[k] === plain[k] && px[k + 1] === plain[k + 1] && px[k + 2] === plain[k + 2] && (px[k + 3] === OPEN || px[k + 3] === 255), 'only marked');
  const count = (a, w, u = 1) => { let l = 0, r = 0; for (let i = 0; i < a.length; i += w) (a[i] / u < 0.49 ? l++ : a[i] / u > 0.51 && r++); return [l, r]; };
  const T0 = count(findTrees(plain, n, n, 6, 1e5, 3), 3), T1 = count(findTrees(px, n, n, 6, 1e5, 3), 3); assert.ok(T0[0] > 500); assert.equal(T1[0], 0); assert.ok(T1[1] > T0[1] * 0.9);
  const S0 = count(findSpires(plain, n, n, 52, 3), 6, 65535), S1 = count(findSpires(px, n, n, 52, 3), 6, 65535); assert.ok(S0[0] > 500); assert.equal(S1[0], 0); assert.equal(S1[1], S0[1], 'the same trees in the wood');
  const C = canopyGrid(px, n, n); assert.equal(C[100 * 256 + 60], 0); assert.ok(C.filter((v, c) => c % 256 > 132).reduce((a, b) => a + b, 0) > 0.8 * 255 * 123 * 256);
  // grass there takes the field's own green, and so does the tile
  const V = coverGrid(px, n, n), o = (50 * COVER_G + 30) * 3; for (const c of [0, 1, 2]) assert.ok(Math.abs(V[o + c] - TONE.crop[c]) < 5, `cover ${V[o + c]}`);
  assert.ok(Math.abs(groundTint(px, n, n)[1] - TONE.crop[1]) < 4); assert.equal(groundTint(photo(() => 'wood'), n, n), null);
});

test('bright, black and odd-sized photos', () => {
  assert.equal(share(smoothGround(photo(() => 'soil'), 512), () => true), 0, 'soil was never forest: nothing to mark');
  assert.equal(smoothGround(new Uint8ClampedArray(512 * 512 * 4), 512).some(Boolean), false); assert.equal(smoothGround(new Uint8ClampedArray(300 * 300 * 4), 300), null); assert.equal(markFields(new Uint8ClampedArray(128 * 128 * 4), 128), null);
});

test('both ways a photo is read mark the fields, after the picture itself has been taken', async () => {
  const src = (f) => readFile(new URL(`../src/${f}`, import.meta.url), 'utf8'), w = await src('tiles.worker.js'), l = await src('loader.js');
  assert.ok(w.indexOf('putImageData') < w.indexOf('markFields(px') && w.indexOf('markFields(px') < w.indexOf('findTrees(px') && w.indexOf('markFields(px') > 0); assert.match(w, /markFields\(px, N, .*region\.photo \? \[inLeaf\]/);
  assert.ok(l.indexOf('markFields(px') > 0 && l.indexOf('markFields(px') < l.indexOf('findTrees(px'));
});
