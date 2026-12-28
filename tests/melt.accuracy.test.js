// Snow in a winter photo is melted off the runs a bike park rides in summer; glaciers and white roofs stay (src/melt.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { MELT, summerSnowLine, snowy, thinSnow, melts, meltSnow } from '../src/melt.js';
import { coverGrid } from '../src/decode.js';
import { coverOf } from '../src/groundcover.js';
import { srgbToLinear } from '../src/phototrue.js';

const N = 128, WOOD = [96, 86, 66], SNOW = [246, 249, 250];
// a hill of bare woods with a white run down the middle
const hill = (white = SNOW, from = 40, to = 80) => { const px = new Uint8ClampedArray(N * N * 4); for (let i = 0; i < N * N; i++) { const x = i % N, c = x >= from && x < to ? white : WOOD; px.set([...c, 255], i * 4); } return px; };
const flat = (h) => new Float32Array(65536).fill(h);
const at = (px, x, y) => [...px.slice((y * N + x) * 4, (y * N + x) * 4 + 3)];

test('the summer snow line: real mountains fall on the right side of it', () => {
  // (peak or resort, latitude, metres, snow all year?)
  for (const [name, lat, h, all] of [['Mont Blanc', 45.83, 4800, 1], ['Les 2 Alpes glacier', 45.0, 3400, 1], ['Kilimanjaro top', -3.07, 5850, 1], ['Rainier top', 46.85, 4390, 1], ['Aletsch', 46.45, 3000, 1],
    ['Killington', 43.6, 1290, 0], ['Whistler village', 50.1, 670, 0], ['Mammoth mid-mountain', 37.64, 3070, 0], ['Livigno', 46.54, 2300, 0], ['Thredbo', -36.5, 1900, 0], ['Trestle top', 39.88, 3000, 0]]) {
    const m = melts(h, summerSnowLine(lat)); if (all) assert.ok(m < 0.05, `${name} keeps its snow (${m})`); else assert.ok(m > 0.95, `${name} is clear in summer (${m})`);
  }
  assert.equal(summerSnowLine(-44), summerSnowLine(44)); assert.equal(summerSnowLine(90), 0);
  for (let a = 30; a < 90; a++) assert.ok(summerSnowLine(a + 1) <= summerSnowLine(a));
});

test('what counts as snow: white and no warmer than that', () => {
  for (const c of [SNOW, [255, 255, 255], [226, 234, 244]]) assert.equal(snowy(...c), 1, String(c));
  for (const c of [[205, 200, 188], [240, 228, 205], WOOD, [120, 150, 80], [150, 160, 175], [60, 80, 110]]) assert.equal(snowy(...c), 0, String(c));
});

test('Killington: the run turns to grass, the woods beside it are untouched, and grass now grows there', () => {
  const px = hill(), was = px.slice(), done = meltSnow(px, N, flat(900), 43.6); assert.equal(done, 40 * N);
  for (const y of [3, 64, 120]) { assert.deepEqual(at(px, 20, y), WOOD); assert.deepEqual(at(px, 100, y), WOOD); }
  const [r, g, b] = at(px, 60, 64); assert.ok(g >= r && g > b * 1.2 && g < 150, `a summer green-brown: ${r},${g},${b}`);
  const grass = (p) => { const G = 32, c = coverGrid(p, N, N, G), k = (16 * G + 15) * 3; return coverOf(...[c[k], c[k + 1], c[k + 2]].map((v) => srgbToLinear(v / 255))); };
  assert.ok(grass(was).stone > 0.9, 'as it came it read as bare stone'); assert.ok(grass(px).stone < 0.05 && grass(px).veg > 0.2, `veg ${grass(px).veg.toFixed(2)}`);
});

test('a glacier stays, and the line between is drawn by the height of each pixel', () => {
  const high = hill(), keep = high.slice(); assert.equal(meltSnow(high, N, flat(3300), 45), 0); assert.deepEqual(high, keep);
  // the hill climbs from 1500 m at the bottom to 3500 m at the top
  const h = new Float32Array(65536); for (let i = 0; i < 65536; i++) h[i] = 3500 - Math.floor(i / 256) * 2000 / 255;
  const px = hill(); assert.ok(meltSnow(px, N, h, 45) > 0);
  assert.deepEqual(at(px, 60, 2), SNOW, 'white at the top'); assert.ok(at(px, 60, 125)[0] < 150, 'grass at the bottom');
  let last = 256; for (let y = 0; y < N; y++) { const v = at(px, 60, y)[0]; assert.ok(v <= last, `row ${y}`); last = v; }
});

test('white roofs, quarries and low warm country are left alone', () => {
  const roofs = hill(SNOW, 40, 41); for (let i = 0; i < N * N; i++) if (Math.floor(i / N) > 12) roofs.set([...WOOD, 255], i * 4);
  const keep = roofs.slice(); assert.equal(meltSnow(roofs, N, flat(900), 43.6), 0); assert.deepEqual(roofs, keep);
  assert.equal(meltSnow(hill(), N, flat(395), 36.4), 0, 'Bentonville: no winter snow to melt there');
  assert.equal(meltSnow(hill([240, 228, 205]), N, flat(900), 43.6), 0, 'a clay pit');
});

test('the worker melts before anything else reads the photo, with that tile\'s own heights', async () => {
  const src = async (f) => readFile(new URL(`../src/${f}`, import.meta.url), 'utf8'), w = await src('tiles.worker.js');
  const m = w.indexOf('meltSnow(px, N, land,'); assert.ok(m > 0);
  for (const later of ['findTrees(px', 'canopyGrid(px', 'coverGrid(px', 'findSpires(px', 'groundTint(px', 'createImageBitmap(shot']) assert.ok(w.indexOf(later) > m, later);
  const { World } = await import('../src/world.js');
  const job = World.prototype.imageryJob.call({ imagery: { url: 'https://p.test/{z}/{y}/{x}' } }, 14, 4879, 5984, 15, 512); assert.deepEqual(job.at, [14, 4879, 5984]);
  assert.equal((await src('world.js')).match(/at: \[z, tx, ty\]/g).length, 3, 'baked photos and fun maps too');
});

// Mammoth: tan pumice, streaked with thin snow that the photo shows as turquoise
const TAN = [158, 136, 104], THIN = [112, 138, 150];
const paint = (f) => { const px = new Uint8ClampedArray(N * N * 4); for (let i = 0; i < N * N; i++) px.set([...f(i % N, Math.floor(i / N)), 255], i * 4); return px; };

test('thin snow is lighter and bluer than ground: turquoise and shaded snow are, woods, rock, sand and deep water are not', () => {
  for (const c of [THIN, [120, 150, 165]]) assert.ok(thinSnow(...c) > 0.9, `${c}: ${thinSnow(...c)}`);
  for (const c of [TAN, WOOD, [140, 136, 130], [30, 45, 60], [20, 40, 35], MELT.GRASS]) assert.ok(thinSnow(...c) < 0.05, `${c}: ${thinSnow(...c)}`);
});

test('thin snow beside white snow goes with it, far from any white it stays: that is a lake', () => {
  // snow with thin edges in the left of the tile, water of the same colour in the right
  const px = paint((x, y) => (x < 20 ? (x < 10 ? SNOW : THIN) : x > 90 && x < 120 && y > 40 && y < 80 ? THIN : TAN)); assert.ok(meltSnow(px, N, flat(3000), 37.6) > 0);
  const [r, , b] = at(px, 13, 64); assert.ok(r > b + 15, `ground, not turquoise: ${at(px, 13, 64)}`); assert.deepEqual(at(px, 105, 60), THIN, 'the lake'); assert.deepEqual(at(px, 60, 64), TAN);
  // no white anywhere: nothing is touched, however blue
  const blue = paint((x) => (x < 60 ? THIN : TAN)), keep = blue.slice(); assert.equal(meltSnow(blue, N, flat(3000), 37.6), 0); assert.deepEqual(blue, keep);
});

test('high up among sand and stone the snow leaves stone, lower down and in the woods grass', () => {
  const sandy = () => paint((x) => (x < 40 ? SNOW : TAN)), high = sandy(), low = sandy(), line = summerSnowLine(37.6);
  meltSnow(high, N, flat(line - 600), 37.6); meltSnow(low, N, flat(line - 1600), 37.6);
  const warm = (px) => { const [r, g] = at(px, 12, 64); return r - g; }; assert.ok(warm(high) > 6, `stone: ${at(high, 12, 64)}`); assert.ok(warm(low) <= 6 && warm(low) < warm(high) - 4, `grass: ${at(low, 12, 64)}`);
  const wood = hill(); meltSnow(wood, N, flat(summerSnowLine(43.6) - 600), 43.6); const [r, g] = at(wood, 60, 64); assert.ok(g >= r, `no sand about, so grass: ${at(wood, 60, 64)}`);
});

test('no cell shows as a square: thin snow fades out from the white, evenly', () => {
  const px = paint((x) => (x < 24 ? SNOW : x < 100 ? THIN : TAN)); meltSnow(px, N, flat(3000), 37.6); let most = 0;
  for (let x = 26; x < 98; x++) most = Math.max(most, Math.abs(at(px, x, 64)[2] - at(px, x - 1, 64)[2])); assert.ok(most <= 14, `a step of ${most}`);
  assert.deepEqual(at(px, 90, 64), THIN);
});
