// The folds water cuts into open mountainsides (src/gullies.js): down the slope, only where there is one, and the picture stays as light as it was.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SLOPE, slope } from '../scripts/bake-erosion.mjs';
import { erode } from '../src/erosion.js';
import { GULLY, paintFolds, foldsOf, layFolds } from '../src/gullies.js';

const baked = new Int8Array(readFileSync(new URL('../data/slope.bin', import.meta.url))), levels = paintFolds(baked), M = 6.6, F = 256;
const run = (g) => { let r = g.next(), n = 0; while (!r.done) { r = g.next(); n++; } return { folds: r.value, pauses: n }; };
const land = (f, tx = 0, ty = 0) => { const h = new Float32Array(65536); for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) h[y * 256 + x] = f(x + tx * 256, y + ty * 256); return h; };
const photo = (n, c) => { const px = new Uint8ClampedArray(n * n * 4); for (let i = 0; i < px.length; i += 4) { px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; px[i + 3] = 255; } return px; };
// how unlike a picture is to itself some points along a direction
const change = (a, n, dx, dy) => { let s = 0, k = 0; for (let y = 24; y < n - 24; y++) for (let x = 24; x < n - 24; x++) { s += Math.abs(a[(y + dy) * n + x + dx] - a[y * n + x]); k++; } return s / k; };
const MEADOW = [130, 135, 90];

test('the painted square joins on itself, both ways, on every level', () => {
  for (const l of levels) {
    const n = l.n; let inside = 0, over = 0; for (let y = 0; y < n; y++) { for (let x = 1; x < n; x++) inside = Math.max(inside, Math.abs(l.h[y * n + x] - l.h[y * n + x - 1]), Math.abs(l.h[x * n + y] - l.h[(x - 1) * n + y])); over = Math.max(over, Math.abs(l.h[y * n] - l.h[y * n + n - 1]), Math.abs(l.h[y] - l.h[(n - 1) * n + y])); }
    assert.ok(over <= inside * 1.05, `${n}: ${over} at the seam, ${inside} within`);
    assert.ok(Math.abs(l.h.reduce((a, b) => a + b) / l.h.length) < 1e-3, 'neither lighter nor darker on the whole');
  }
});

// (runnels that join on their way down lie some way off the straight line)
test('the folds run down the slope, whichever way it faces', () => {
  for (const [name, f, along, across] of [
    ['north to south', (x, y) => 3000 - y * M * 0.45, [0, 3], [3, 0]], ['west to east', (x) => 3000 - x * M * 0.45, [3, 0], [0, 3]],
    ['to the south-east', (x, y) => 3000 - (x + y) * M * 0.32, [2, 2], [2, -2]], ['to the south-west', (x, y) => 3000 + (x - y) * M * 0.32, [2, -2], [2, 2]]]) {
    const { folds } = run(foldsOf(land(f), M, 40, 50, F, levels)), a = change(folds, F, ...(name === 'to the south-west' ? [-2, 2] : along)), b = change(folds, F, ...across);
    assert.ok(b > a * 1.2, `${name}: ${a.toFixed(1)} down the slope, ${b.toFixed(1)} across it`);
  }
});

test('flat ground has none, a gentle slope fewer, and none at all is said so', () => {
  const much = (k) => { const { folds } = run(foldsOf(land((x, y) => 2000 - y * M * k), M, 3, 4, F, levels)); return folds ? folds.reduce((a, b) => a + Math.abs(b), 0) / folds.length : 0; };
  assert.equal(much(0), 0); assert.equal(much(GULLY.SLOPE[0] * 0.9), 0);
  const some = much((GULLY.SLOPE[0] + GULLY.SLOPE[1]) / 2), all = much(GULLY.SLOPE[1] * 1.1); assert.ok(some > 0 && some < all * 0.7, `${some} ${all}`);
});

test('two neighbours agree along their edge', () => {
  const f = (x, y) => 2500 - x * M * 0.3 - y * M * 0.35 + 60 * Math.sin(x / 40) * Math.cos(y / 55);
  const a = run(foldsOf(land(f, 9, 7), M, 9, 7, F, levels)).folds, b = run(foldsOf(land(f, 10, 7), M, 10, 7, F, levels)).folds;
  let over = 0, inside = 0; for (let y = 0; y < F; y++) { over += Math.abs(a[y * F + F - 1] - b[y * F]); inside += Math.abs(a[y * F + F - 1] - a[y * F + F - 2]); }
  assert.ok(over < inside * 2.2 + F * 3, `${(over / F).toFixed(1)} over the edge, ${(inside / F).toFixed(1)} beside it`);
});

test('a meadow stays as light as it was, and as green or a little greener', () => {
  const { folds, pauses } = run(foldsOf(land((x, y) => 3000 - y * M * 0.5), M, 5, 6, F, levels)); assert.ok(pauses >= 4, 'made a piece at a time');
  for (const n of [256, 512]) {
    const px = photo(n, MEADOW); run(layFolds(px, n, folds, F)); const sum = [0, 0, 0]; let lo = 255, hi = 0;
    for (let i = 0; i < px.length; i += 4) { for (let c = 0; c < 3; c++) sum[c] += px[i + c]; lo = Math.min(lo, px[i + 1]); hi = Math.max(hi, px[i + 1]); assert.equal(px[i + 3], 255); }
    const mean = sum.map((s) => s / (n * n)); MEADOW.forEach((v, c) => assert.ok(Math.abs(mean[c] / v - 1) < 0.06, `${n} colour ${c}: ${mean[c].toFixed(1)} for ${v}`));
    assert.ok(mean[1] / mean[0] >= MEADOW[1] / MEADOW[0] - 0.002); assert.ok(hi - lo > 30, 'they can be seen'); assert.ok(lo > MEADOW[1] * 0.5 && hi < MEADOW[1] * 1.45);
  }
});

test('woods and water keep their picture; scree gets the folds too', () => {
  const { folds } = run(foldsOf(land((x, y) => 3000 - y * M * 0.5), M, 5, 6, F, levels));
  const moved = (c) => { const px = photo(F, c), was = px.slice(); run(layFolds(px, F, folds, F)); let n = 0; for (let i = 0; i < px.length; i++) n += Math.abs(px[i] - was[i]) > 2; return n / (px.length * 0.75); };
  assert.equal(moved([38, 56, 34]), 0, 'spruce'); assert.equal(moved([40, 78, 104]), 0, 'a lake');
  assert.ok(moved([150, 148, 145]) > 0.6, 'scree'); assert.ok(moved(MEADOW) > 0.6, 'meadow');
});

test('the same tile twice is the same', () => {
  const h = land((x, y) => 3000 - y * M * 0.4 + 30 * Math.sin(x / 30)); assert.deepEqual(run(foldsOf(h, M, 5, 6, 128, levels)).folds, run(foldsOf(h, M, 5, 6, 128, paintFolds(baked))).folds);
});

test('the square is cut by rain: the file is what the simulation makes, its gullies join on the way down and hold silt, and rain moves soil without making any', () => {
  const again = slope(); let off = 0; for (let i = 0; i < baked.length; i++) off = Math.max(off, Math.abs(again[i] - baked[i])); assert.ok(baked.length === SLOPE.N ** 2 && off <= 1, `${off}`);
  // water let run over it from everywhere (two laps, as the square joins) gathers: a few places carry most of it
  const n = SLOPE.N, w = new Float32Array(n * n).fill(1); for (let lap = 0; lap < 2; lap++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const d = ((y + 1) % n) * n, to = [x, (x + 1) % n, (x + n - 1) % n].reduce((a, b) => (baked[d + b] < baked[d + a] ? b : a)); if (!lap || y < n - 1) w[d + to] += w[y * n + x] * 0.97; }
  const s = [...w].sort((a, b) => b - a), all = s.reduce((a, b) => a + b), top = s.slice(0, s.length / 20).reduce((a, b) => a + b); assert.ok(top > all * 0.4, `a twentieth of the ground carries ${(100 * top / all).toFixed(0)} % of the water`);
  // the simulation itself: on a closed square what is taken somewhere lies somewhere else
  const m = 64, g = Float32Array.from({ length: m * m }, (_, i) => Math.sin(i % m / m * 6.2832 * 3) + Math.cos(Math.floor(i / m) / m * 6.2832 * 2)), sum = (a) => a.reduce((p, q) => p + q, 0), was = sum(g), from = g.slice(); erode(g, m, m, 1, { seed: 3, wrap: true, tilt: [0, -0.3], carry: 2, take: 0.05, pull: 0.1 });
  assert.ok(Math.abs(sum(g) - was) < 0.02 * m, `${sum(g) - was}`); assert.ok(g.some((v, i) => Math.abs(v - from[i]) > 0.05)); assert.ok(g.every(Number.isFinite));
  // it did not come: painted ones
  assert.ok(paintFolds(null)[0].h.some((v) => v !== 0) && paintFolds(new Int8Array(5))[0].h.some((v) => v !== 0));
});

test('loose stones keep no runnels: a scree is blocks and hollows, as light as it was; a meadow has the folds alone', () => {
  const folds = new Int8Array(F * F); for (let y = 0; y < F; y++) for (let x = 0; x < F; x++) folds[y * F + x] = Math.round(70 * Math.sin(x / F * 2 * Math.PI * 16));   // runnels straight down the tile
  // how much of what was drawn goes along with the runnel (the mean of a column), and how much is its own
  const drawn = (c) => { const px = photo(F, c); run(layFolds(px, F, folds, F)); let sum = 0, along = 0, own = 0; for (let x = 0; x < F; x++) { let m = 0; for (let y = 0; y < F; y++) m += px[(y * F + x) * 4 + 1] / F; sum += m / F; along += (m / c[1] - 1) ** 2 / F; for (let y = 0; y < F; y++) own += (px[(y * F + x) * 4 + 1] / c[1] - m / c[1]) ** 2 / (F * F); } return [Math.sqrt(along), Math.sqrt(own), sum / c[1]]; };
  const scree = drawn([150, 148, 145]), grass = drawn(MEADOW); assert.ok(scree[0] < grass[0] * 0.4, `${scree} ${grass}`); assert.ok(scree[1] > scree[0], 'more blocks than runnels'); assert.ok(grass[1] < 0.01); assert.ok(Math.abs(scree[2] - 1) < 0.03, `${scree[2]}`);
});
