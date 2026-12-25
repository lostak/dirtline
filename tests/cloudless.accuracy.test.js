// Clouds in the satellite photo come off, and the ground that shows is the right one (src/cloudless.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SEEN, looksCloudy, mapsOf, cloudMap, clearClouds, comesIn, mapAt, forgetMaps } from '../src/cloudless.js';
import { IMAGERY } from '../src/loader.js';

const N = SEEN.N, K = 2 ** (SEEN.MAP - SEEN.LOW);
const soft = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
// a country, in cells of the map all over the world: woods and meadows, as the photo has it
const wood = (x, y) => soft(-0.4, 0.4, Math.sin(x / 23) + Math.cos(y / 31 + x / 90));
const ground = (x, y) => { const w = wood(x, y), g = 1 + 0.08 * Math.sin(x * 1.7) * Math.sin(y * 2.1); return [(110 - 65 * w) * g, (118 - 50 * w) * g, (70 - 30 * w) * g]; };
// the coarse picture has it greener and darker, and white where bare says so
const coarseOf = (bare) => (x, y) => { const [r, g, b] = ground(x, y), k = bare(x, y); return [r * 0.6 + 170 * k, g * 0.8 + 150 * k, b * 0.5 + 160 * k]; };
const none = () => 0;
// how thick the clouds are: discs [x, y, radius, thickness], ragged
const disc = (list) => (x, y) => { let m = 0; for (const [a, b, r, t = 1] of list) m = Math.max(m, t * soft(1, 0.55, (Math.hypot(x - a, y - b) + 2.5 * Math.sin(x / 3) * Math.cos(y / 4)) / r)); return m; };
const photoOf = (cloud, { white = none, shade = none } = {}) => (x, y) => { const c = ground(x, y), m = cloud(x, y), w = white(x, y), s = 1 - 0.6 * shade(x, y); return c.map((v) => { const g = (v * s) * (1 - w) + 245 * w; return g * (1 - m) + 240 * m; }); };
function pic(f, x0, y0, step = 1, n = N) { const px = new Uint8ClampedArray(n * n * 4); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const c = f(x0 + (i + 0.5) * step, y0 + (j + 0.5) * step), k = (j * n + i) * 4; px[k] = c[0]; px[k + 1] = c[1]; px[k + 2] = c[2]; px[k + 3] = 255; } return px; }
const mapOf = (f, X, Y, bare = none) => cloudMap(pic(f, X * N, Y * N), pic(coarseOf(bare), Math.floor(X / K) * K * N, Math.floor(Y / K) * K * N, K), X, Y);
const lum = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
const off = (px, f, x0, y0, step, n, where) => { let s = 0, m = 0, worst = 0; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = x0 + (i + 0.5) * step, y = y0 + (j + 0.5) * step; if (!where(x, y)) continue; const c = f(x, y), k = (j * n + i) * 4, d = Math.abs(lum(c) - lum([px[k], px[k + 1], px[k + 2]])); s += d; m++; worst = Math.max(worst, d); } return { mean: s / m, worst, m }; };

const TWO = [[100, 90, 34], [170, 150, 22], [128, 122, 9, 0.8]], X = 8, Y = 6, at = (list, ox = X * N, oy = Y * N) => list.map(([x, y, ...r]) => [x + ox, y + oy, ...r]);

test('a cloud comes off, and the woods and meadows under it are the ones that are there', () => {
  const cloud = disc(at(TWO)), f = photoOf(cloud), px = pic(f, X * N, Y * N), was = off(px, ground, X * N, Y * N, 1, N, (x, y) => cloud(x, y) > 0.5);
  const map = mapOf(f, X, Y); assert.ok(map); clearClouds(px, N, map, { x: X, y: Y, u: 0, v: 0, s: 1 });
  const now = off(px, ground, X * N, Y * N, 1, N, (x, y) => cloud(x, y) > 0.5), hem = off(px, ground, X * N, Y * N, 1, N, (x, y) => cloud(x, y) > 0.05 && cloud(x, y) <= 0.5), far = off(px, f, X * N, Y * N, 1, N, (x, y) => cloud(x, y) === 0 && Math.hypot(x - X * N - 128, y - Y * N - 120) > 95);
  assert.ok(was.mean > 100, `the cloud was white: ${was.mean}`); assert.ok(now.mean < 14, `the ground is off by ${now.mean}`); assert.ok(hem.mean < 14, `and round the edge by ${hem.mean}`); assert.ok(far.mean < 0.8, `the rest stays as it was: ${far.mean}`);
  // woods stay darker than meadows under it, and nothing turns purple or blue
  let a = [0, 0], b = [0, 0]; for (let j = 60; j < 120; j++) for (let i = 70; i < 130; i++) { const w = wood(X * N + i, Y * N + j), k = (j * N + i) * 4; if (cloud(X * N + i, Y * N + j) < 0.9) continue; const l = lum([px[k], px[k + 1], px[k + 2]]); if (w > 0.9) { a[0] += l; a[1]++; } if (w < 0.1) { b[0] += l; b[1]++; } assert.ok(px[k + 1] >= px[k + 2] && px[k + 1] > px[k] * 0.85, `green, not ${px[k]},${px[k + 1]},${px[k + 2]}`); }
  assert.ok(a[1] > 100 && b[1] > 100 && b[0] / b[1] > a[0] / a[1] + 18, `meadow ${b[0] / b[1]} wood ${a[0] / a[1]}`);
});

test('no clouds, no change: clear ground, a glacier, pale rock, snowed-in runs, roofs', () => {
  assert.equal(looksCloudy(pic(ground, 0, 0)), false);
  assert.ok(mapOf(photoOf(none), X, Y) === null);
  // white in both pictures: snow that never goes, or rock
  const ice = disc(at([[120, 120, 60]])); assert.ok(mapOf(photoOf(none, { white: ice }), X, Y, (x, y) => ice(x, y) * 0.9) === null, 'a glacier');
  // white rock where the coarse picture is lighter in the same places, if not white
  const crag = (x, y) => ice(x, y) * soft(-0.3, 0.3, Math.sin(x / 5) + Math.sin(y / 7)); assert.ok(mapOf(photoOf(none, { white: crag }), X, Y, (x, y) => crag(x, y) * 0.35) === null, 'crags');
  // white lines, 80 m wide
  const runs = (x, y) => ((x % 30 < 3 || (x + y) % 44 < 3) && Math.hypot(x - X * N - 120, y - Y * N - 120) < 80 ? 1 : 0); assert.ok(mapOf(photoOf(none, { white: runs }), X, Y) === null, 'ski runs');
  const roofs = (x, y) => (x % 9 < 2 && y % 7 < 2 ? 1 : 0); assert.equal(looksCloudy(pic(photoOf(none, { white: roofs }), X * N, Y * N)), false, 'roofs');
});

test('the shadow beside a cloud is lifted, but the sea stays dark', () => {
  const cloud = disc(at([[100, 100, 30]])), shade = disc(at([[140, 128, 22]])), f = photoOf(cloud, { shade }), px = pic(f, X * N, Y * N), core = (x, y) => shade(x, y) > 0.95 && cloud(x, y) === 0;
  const was = off(px, ground, X * N, Y * N, 1, N, core), map = mapOf(f, X, Y); clearClouds(px, N, map, { x: X, y: Y, u: 0, v: 0, s: 1 }); const now = off(px, ground, X * N, Y * N, 1, N, core);
  assert.ok(was.mean > 35 && now.mean < was.mean * 0.6, `${was.mean} -> ${now.mean}`);
  // a sea beside it: dark and blue in both
  const sea = (x) => x > X * N + 135, g = (x, y) => (sea(x) ? [8, 40, 70] : f(x, y)), low = (x, y) => (sea(x) ? [4, 20, 50] : coarseOf(none)(x, y));
  const m = cloudMap(pic(g, X * N, Y * N), pic(low, Math.floor(X / K) * K * N, Math.floor(Y / K) * K * N, K), X, Y); for (let j = 60; j < 160; j++) for (let i = 145; i < 200; i++) assert.ok(m.ink[j * N + i] < 0.01 && m.cloud[j * N + i] < 0.01);
});

test('from tile to tile there is no edge: sharp tiles, the backdrop and the next map', async () => {
  // which part of which map a tile has
  assert.deepEqual(mapsOf([10, 5, 5]), []);
  assert.deepEqual(mapsOf([12, 7, 9]), [{ x: 7, y: 9, u: 0, v: 0, s: 1 }]);
  assert.deepEqual(mapsOf([14, 33, 26]), [{ x: 8, y: 6, u: 0.25, v: 0.5, s: 0.25 }]);
  assert.deepEqual(mapsOf([11, 4, 3]).map((w) => [w.x, w.y, w.u + 0, w.v + 0, w.s]), [[8, 6, 0, 0, 2], [9, 6, -1, 0, 2], [8, 7, 0, -1, 2], [9, 7, -1, -1, 2]]);
  // a cloud across the border of two maps, thick only in the west one
  const E = (X + 1) * N, cloud = disc([[E - 26, Y * N + 100, 34], [E + 4, Y * N + 104, 12, 0.6]]), f = photoOf(cloud), asked = [];
  const picture = async (z, x, y) => { asked.push(`${z}/${x}/${y}`); return z === SEEN.MAP ? pic(f, x * N, y * N) : pic(coarseOf(none), x * K * N, y * K * N, K); };
  forgetMaps(); const n = 128, tiles = []; for (const x of [35, 36]) { const px = pic(f, x * N / 4, 25 * N / 4, 0.5, n); for (const w of mapsOf([14, x, 25])) clearClouds(px, n, await mapAt(w, picture), w); tiles.push(px); }
  assert.equal(new Set(asked).size, asked.length, `each picture is sent for once: ${asked}`);
  let jump = 0; for (let j = 0; j < n; j++) { const a = (j * n + n - 1) * 4, b = j * n * 4; jump = Math.max(jump, Math.abs(lum([tiles[0][a], tiles[0][a + 1], tiles[0][a + 2]]) - lum([tiles[1][b], tiles[1][b + 1], tiles[1][b + 2]]))); }
  assert.ok(jump < 45, `at the border it jumps by ${jump}`);
  for (const [i, x] of [[0, 35], [1, 36]]) { const o = off(tiles[i], ground, x * N / 4, 25 * N / 4, 0.5, n, (a, b) => cloud(a, b) > 0.35); assert.ok(o.mean < 20, `tile ${x}: ${o.mean}`); }
  // the two sides of a border are the same cells
  const m = { cloud: new Float32Array(N * N) }; m.cloud[5 * N] = 1; assert.deepEqual(comesIn(null, m, 1), [5 * N + N - 1]); assert.deepEqual(comesIn({ cloud: new Float32Array(N * N).fill(1) }, m, 1), []);
});

test('it is only sent for where it is needed, and without it the photo stays as it is', async () => {
  const asked = [], clear = async (z, x, y) => { asked.push(z); return pic(ground, x * N, y * N); };
  forgetMaps(); assert.equal(await mapAt({ x: 3, y: 3 }, clear), null); await mapAt({ x: 3, y: 3 }, clear); assert.deepEqual(asked, [SEEN.MAP], 'one small copy, no coarse picture');
  let tries = 0; const gone = async () => { tries++; throw new Error('offline'); }; forgetMaps(); assert.equal(await mapAt({ x: 3, y: 3 }, gone), null); assert.equal(await mapAt({ x: 3, y: 3 }, gone), null); assert.equal(tries, 2, 'and it is tried again for the next tile');
  const px = pic(ground, 0, 0), was = px.slice(); assert.equal(clearClouds(px, N, null, { x: 3, y: 3, u: 0, v: 0, s: 1 }), 0); assert.ok(px.every((v, k) => v === was[k]));
  // the sharp photo is of another day, without the cloud: left alone
  const map = mapOf(photoOf(disc(at(TWO))), X, Y), sharp = pic(ground, X * N, Y * N), same = sharp.slice(); assert.equal(clearClouds(sharp, N, map, { x: X, y: Y, u: 0, v: 0, s: 1 }), 0); assert.ok(sharp.every((v, k) => v === same[k]));
  forgetMaps();
});

test('the tile worker does it before anything reads the photo, for the one imagery with clouds in it', () => {
  assert.deepEqual(Object.keys(IMAGERY).filter((k) => IMAGERY[k].sky), ['esri']);
  const w = fs.readFileSync(new URL('../src/tiles.worker.js', import.meta.url), 'utf8'), a = w.indexOf('clearClouds(px'); assert.ok(a > 0 && a < w.indexOf('meltSnow(px') && a < w.indexOf('findTrees(px') && a < w.indexOf('groundTint(px'));
  assert.ok(/createImageBitmap\(shot/.test(w), 'the picture is made of the pixels it cleared'); assert.ok(/Promise\.race\(\[map, late\]\)/.test(w), 'a slow line does not hold the ground up');
  // several painters may rest at once: each has its own turn
  const [, line] = /const turn = new MessageChannel\(\), resting = \[\], (breath = .*;)\n/.exec(w), [, wake] = /(turn\.port1\.onmessage = .*?;)/.exec(w);
  const run = new Function('MessageChannel', `let reading = 0; const turn = new MessageChannel(), resting = [], ${line}\n${wake} return { rest: Promise.all([breath(), breath(), breath()]), turn };`)(MessageChannel);
  return Promise.race([run.rest, new Promise((r) => setTimeout(r, 1500, 'stuck'))]).then((x) => { run.turn.port1.close(); assert.notEqual(x, 'stuck'); });
});
