// Woods photographed out of leaf are forest again; fields, runs, roads and evergreen country stay as they are (src/woods.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { REGIONS, LEAF, regionAt, pinesAt, leafyShare, woodMask, leafless, leafOut, winterOf } from '../src/woods.js';
import { canopy, canopyGrid } from '../src/decode.js';
import { FEATURED } from '../src/spots.js';
import { plantChunk, HARDWOOD, hardwood, CHUNK } from '../src/forest.js';

const G = LEAF.G, green = (r, g, b) => canopy(r, g, b) > 0.35, EAST = REGIONS[0], AUS = REGIONS.find((r) => r.id === 'australia');
const noise = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s) - 0.5; };
// colours and roughness as measured on the real photos (Dec 2026): mean sRGB, and how far crowns or furrows swing it
const LOOK = { bare: [78, 68, 53, 0.55], bareSunny: [100, 88, 70, 0.5], gum: [82, 74, 57, 0.45], field: [140, 124, 95, 0.06], ploughed: [104, 92, 70, 0.08], pasture: [104, 122, 74, 0.1], evergreen: [44, 58, 40, 0.5], road: [165, 160, 150, 0.05], rock: [160, 145, 113, 0.3] };
// a photo, n x n, painted by at(u, v) -> a name in LOOK. The noise is one value a G cell, so it is the same photo at any size
const photo = (n, at) => { const px = new Uint8ClampedArray(n * n * 4); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const [r, g, b, a] = LOOK[at((x + 0.5) / n, (y + 0.5) / n)], t = 1 + a * noise(Math.floor(x * G / n), Math.floor(y * G / n)), k = (y * n + x) * 4; px[k] = r * t; px[k + 1] = g * t; px[k + 2] = b * t; px[k + 3] = 255; } return px; };
const all = (v) => new Uint8Array(G * G).fill(v), trees = (px, n, u0 = 0, u1 = 1) => { const c = canopyGrid(px, n, n, G); let s = 0, m = 0; for (let j = 8; j < G - 8; j++) for (let i = Math.ceil(u0 * G) + 8; i < u1 * G - 8; i++) { s += c[j * G + i]; m++; } return s / m / 255; };

test('a hillside of bare hardwoods was dirt to the game; now it is forest, on the map or not', () => {
  for (const [look, wood] of [['bare', all(1)], ['bareSunny', all(1)], ['bare', all(0)], ['bare', null], ['bareSunny', null]]) {
    const px = photo(512, () => look); assert.ok(trees(px, 512) < 0.05, `${look}: bare before`);
    const leaf = leafOut(px, 512, wood, EAST, green); assert.ok(leaf, look); assert.ok(trees(px, 512) > 0.9, `${look}: ${trees(px, 512)}`); assert.equal(winterOf(leaf), 1);
  }
  const px = photo(256, () => 'gum'); assert.ok(leafOut(px, 256, all(1), AUS, green) && trees(px, 256) > 0.85, 'gum trees');
});

test('fields, ploughed or not, pasture, rock and roads are never made forest', () => {
  for (const look of ['field', 'ploughed', 'pasture', 'road', 'rock']) for (const wood of [all(0), null]) { const px = photo(256, () => look), was = px.slice(); assert.equal(leafOut(px, 256, wood, EAST, green), null, look); assert.deepEqual(px, was, look); }
  // where the map isn't silent the photo alone decides nothing, and outside the eastern US it never does
  const half = Uint8Array.from({ length: G * G }, (_, i) => (i % G < G / 2 ? 1 : 0)), px = photo(256, () => 'bare'); leafOut(px, 256, half, EAST, green);
  assert.ok(trees(px, 256, 0, 0.5) > 0.9 && trees(px, 256, 0.5, 1) < 0.05, 'only the mapped half');
  const p2 = photo(256, () => 'bare'); assert.equal(leafOut(p2, 256, all(0), AUS, green), null); assert.equal(leafOut(p2, 256, null, AUS, green), null);
});

test('in mapped woods the runs, tracks and evergreens keep their own colour', () => {
  const n = 512, at = (u) => (u > 0.3 && u < 0.4 ? 'field' : u > 0.6 && u < 0.62 ? 'road' : u > 0.75 ? 'evergreen' : 'bare'), px = photo(n, at), was = px.slice(); leafOut(px, n, all(1), EAST, green);
  const mean = (p, u) => { const o = [0, 0, 0]; for (let y = 20; y < n - 20; y++) for (let c = 0; c < 3; c++) o[c] += p[(y * n + Math.floor(u * n)) * 4 + c]; return o.map((v) => v / (n - 40)); };
  for (const u of [0.35, 0.61, 0.9]) mean(px, u).forEach((v, c) => assert.ok(Math.abs(v - mean(was, u)[c]) < 4, `${at(u)}: ${mean(was, u)} -> ${mean(px, u)}`));
  const g = mean(px, 0.15); assert.ok(g[1] > g[0] * 1.15 && g[1] > g[2] * 1.4, `green now: ${g}`);
});

test('light and shade stay: a bright slope of the wood is still the brighter one', () => {
  const n = 256, px = photo(n, (u) => (u < 0.5 ? 'bare' : 'bareSunny')); leafOut(px, n, all(1), EAST, green);
  const L = (a, b) => { let s = 0, m = 0; for (let y = 8; y < n - 8; y++) for (let x = a; x < b; x++) { s += px[(y * n + x) * 4 + 1]; m++; } return s / m; }; assert.ok(L(140, 250) > L(6, 116) * 1.1);
});

test('a tile keeps its woods as its photo sharpens', () => {
  const at = (u, v) => (Math.hypot(u - 0.4, v - 0.5) < 0.25 ? 'bare' : 'field'), W = [256, 512, 1024].map((n) => leafless(photo(n, at), n, null, EAST, green));
  for (const w of W.slice(1)) { let i = 0, u = 0; for (let c = 0; c < G * G; c++) { const a = w[c] > 0.5, b = W[0][c] > 0.5; i += a && b; u += a || b; } assert.ok(i / u > 0.97, `${i / u}`); }
  let n = 0; for (const v of W[0]) n += v > 0.5; assert.ok(Math.abs(n / G / G - Math.PI * 0.0625) < 0.02, 'the wood\'s own area'); assert.equal(leafless(new Uint8ClampedArray(300 * 300 * 4), 300, null, EAST, green), null);
});

test('woods are read from the map: right place, holes left open, other land cover ignored', () => {
  const sq = (a, b) => [[a, a], [b, a], [b, b], [a, b]], layer = { extent: 4096, features: [{ type: 3, tags: { class: 'wood' }, geom: [sq(1024, 3072), sq(1536, 2048).reverse()] }, { type: 3, tags: { class: 'farmland' }, geom: [sq(0, 512)] }, { type: 3, tags: { class: 'wood' }, geom: [sq(-80, 256)] }] };
  const m = woodMask(layer), at = (x, y) => m[Math.floor(y / 16) * G + Math.floor(x / 16)];
  assert.equal(m.reduce((s, v) => s + v, 0), 128 * 128 - 32 * 32 + 16 * 16); assert.deepEqual([at(1100, 1100), at(1700, 1700), at(300, 300), at(100, 100), at(3500, 100)], [1, 0, 0, 1, 0]); assert.equal(woodMask(undefined).length, G * G);
});

test('every park has its own region\'s trees', () => {
  const by = Object.fromEntries(FEATURED.map((s) => [s.id, regionAt(s.lat, s.lon)?.id || null]));
  for (const s of ['pisgah', 'snowshoe', 'killington', 'thunder', 'kingdom', 'bentonville', 'mtstanne']) assert.equal(by[s], 'east-america', s);
  for (const s of ['thredbo', 'derby']) assert.equal(by[s], 'australia', s); for (const s of ['morzine', 'fortwilliam', 'finale', 'bpw', 'leogang']) assert.equal(by[s], 'europe', s);
  for (const s of ['whistler', 'squamish', 'northshore', 'cumberland', 'oakridge']) assert.equal(by[s], 'north-west', s);
  for (const s of ['moab', 'sedona', 'bend', 'mammoth', 'rotorua', 'queenstown', 'steamboat', 'sunvalley']) assert.equal(by[s], null, s);
  assert.equal(by.smithfield, 'wet-tropics'); assert.equal(regionAt(-22, 148).id, 'australia', 'the gums begin south of the rain forest');
  const pines = (id, y) => { const f = FEATURED.find((q) => q.id === id); return pinesAt(f.lat, f.lon, y); };
  assert.equal(pines('oakridge', 600), null, 'wet fir woods west of the Cascades'); assert.equal(pines('bend', 1500).id, 'west', 'and ponderosas east of them'); assert.equal(pines('laguna', 200).id, 'live oaks'); assert.equal(pines('stellenbosch', 400).id, 'cape'); assert.equal(pines('christchurch', 200).id, 'canterbury'); assert.equal(pines('queenstown', 500), null); assert.equal(pines('downieville', 1500).id, 'sierra');
  // the Appalachian spruce line: ~1700 m in the Smokies, ~800 m in Vermont
  assert.ok(leafyShare(1000, 35.3, -82.7) > 0.8 && leafyShare(1750, 35.3, -82.7) === 0); assert.ok(leafyShare(300, 43.6, -72.8) > 0.8 && leafyShare(900, 43.6, -72.8) === 0);
  assert.equal(leafyShare(1500, -36.5, 148.3), 1, 'no spruces among the gums'); for (const y of [200, 1000, 1225, 1500, 2500]) assert.equal(leafyShare(y, 50.88, -119.9), leafyShare(y), 'Sun Peaks as it was');
});

test('hardwoods stand further apart than spruces and mixed woods are as they were', () => {
  const w = (share) => ({ canopyAt: () => 1, clear: () => true, has: () => true, ground: () => 300, ...(share === null ? {} : { leafyAt: () => share }) }), plant = (s) => { let n = 0, broad = 0, size = 0; for (let i = 0; i < 40; i++) { const t = plantChunk(w(s), i, 3, 5).trees; for (let k = 0; k < t.length; k += 5) { n++; broad += t[k + 4] === 1; size += t[k + 3]; } } return { n, broad: broad / n, size: size / n }; };
  const mixed = plant(null), same = plant(0.5), hard = plant(0.9), gum = plant(1); assert.deepEqual(mixed, same); assert.equal(gum.broad, 1); assert.ok(hard.broad > 0.8);
  assert.ok(Math.abs(gum.n / mixed.n - (1 - HARDWOOD.FEWER)) < 0.05, `${gum.n} of ${mixed.n}`); assert.ok(Math.abs(gum.size / mixed.size - HARDWOOD.WIDER) < 0.03); assert.deepEqual([hardwood(0.5), hardwood(0.8), hardwood(1)], [0, 1, 1]); assert.ok(CHUNK > 0);
});

test('the worker paints before anything reads the photo, asks the map beside it, and says where', async () => {
  const src = (f) => readFile(new URL(`../src/${f}`, import.meta.url), 'utf8'), w = await src('tiles.worker.js'), m = await src('world.js');
  const o = ['onMap = ', 'await Promise.all(m.urls', 'meltSnow(px', 'leafOut(px', 'findTrees(px', 'canopyGrid(px', 'findSpires(px', 'groundTint(px', 'createImageBitmap(shot'].map((s) => w.indexOf(s)); assert.ok(o.every((v, i) => v > 0 && (!i || v > o[i - 1])), `${o}`);
  assert.equal((m.match(/woods: this\.woodsJob\(/g) || []).length, 4, 'near tiles, their first look, mid distance and far view'); assert.ok(m.includes('t.leaf = r.leaf'));
});

// ---------- woods the map knows, in a photo whose crowns don't read as trees (Squamish in April, Jan 2) ----------
const { markCrowns, CROWNS, crownIn, canopyGrid: gridOf, findTrees: treesOf, groundTint: tintOf, canopy: byColour, TREE } = await import('../src/decode.js'); const { OPEN: CLEAR } = await import('../src/fields.js');
// a photo of 256 x 256: olive crowns in the sun, black shade between them, a tan ski run down the middle, a grey road across
const SUN = [104, 101, 66], SHADE = [33, 38, 39], RUN = [150, 126, 92], ROAD = [84, 85, 84];
const april = () => { const N = 256, px = new Uint8ClampedArray(N * N * 4); for (let y = 0, k = 0; y < N; y++) for (let x = 0; x < N; x++, k += 4) { const c = x >= 112 && x < 144 ? RUN : y >= 120 && y < 126 ? ROAD : (x >> 2) + (y >> 2) & 1 ? SUN : SHADE; px[k] = c[0]; px[k + 1] = c[1]; px[k + 2] = c[2]; px[k + 3] = 255; } return px; };
test('crowns in a low sun and the shade between them are woods where the map has woods; a run, a road and what is off the map are not', () => {
  assert.ok(crownIn(...SUN) && crownIn(...SHADE) && !crownIn(...RUN) && !crownIn(...ROAD) && !crownIn(70, 90, 130) && !crownIn(200, 205, 210)); assert.ok(byColour(...SUN) <= 0.35, 'by its colour alone it is none');
  const wood = new Uint8Array(256 * 256).fill(1); for (let j = 200; j < 256; j++) wood.fill(0, j * 256, j * 256 + 256); const share = (G, x0, x1, y0, y1) => { let s = 0, n = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { s += G[y * 64 + x] / 255; n++; } return s / n; };
  const px = april(), was = gridOf(px, 256, 256, 64), n = markCrowns(px, 256, wood), now = gridOf(px, 256, 256, 64); assert.ok(n > 30000, `${n}`);
  assert.ok(share(was, 0, 27, 0, 29) < 0.6); assert.equal(share(now, 0, 27, 0, 29), 1); assert.equal(share(now, 29, 35, 0, 64), 0, 'the run stays open'); assert.equal(share(now, 0, 27, 30, 31), 0, 'so does the road'); assert.equal(share(now, 0, 27, 51, 64), share(was, 0, 27, 51, 64), 'no woods on the map: as it was');
  const at = treesOf(px, 256, 256, 6, 5000, 3), seen = { run: 0, wood: 0 }; for (let i = 0; i < at.length; i += 3) seen[at[i] * 256 > 114 && at[i] * 256 < 142 ? 'run' : 'wood']++; assert.equal(seen.run, 0); assert.ok(seen.wood > 400, `${seen.wood}`);
  const dry = april(); markCrowns(dry, 256, wood, false); const q = gridOf(dry, 256, 256, 64); assert.ok(share(q, 0, 27, 0, 29) < 0.75 && share(q, 0, 27, 0, 29) >= share(was, 0, 27, 0, 29), 'in open pine country olive brush is no tree, only the shade is');
  const t = tintOf(px, 256, 256, 2), plain = tintOf(april(), 256, 256, 2); assert.ok(t[0] > plain[0], 'the open ground takes its colour from the run, not from the crowns'); assert.equal(markCrowns(april(), 256, null), 0);
});
test('ground noted as open stays open, and the photo itself keeps every colour', () => {
  const px = april(), same = april(), wood = new Uint8Array(256 * 256).fill(1); px[3] = CLEAR; markCrowns(px, 256, wood); assert.equal(px[3], CLEAR); assert.equal(px[7], TREE); for (let k = 0; k < px.length; k += 4) if (px[k] !== same[k] || px[k + 1] !== same[k + 1] || px[k + 2] !== same[k + 2]) assert.fail(`${k}`);
});
test('the north-west coast: fir and cedar with some alder, up to a height; inland and the Sierra are as they were', () => {
  for (const [lat, lon] of [[49.7016, -123.13], [49.37, -123.02], [50.115, -122.95]]) { assert.equal(regionAt(lat, lon).id, 'north-west'); assert.ok(leafyShare(50, lat, lon) <= 0.25 && leafyShare(50, lat, lon) > 0.1); assert.equal(leafyShare(1200, lat, lon), 0); }
  for (const [lat, lon] of [[44.0, -121.33], [39.27, -120.13], [50.88, -119.9]]) assert.notEqual(regionAt(lat, lon)?.id, 'north-west');
});

const { findSpires: farSpires } = await import('../src/spires.js');
test('where the whole country is rain forest the photo alone tells it: bright crowns count, lawns, roofs and roads do not', () => {
  const N = 128, px = new Uint8ClampedArray(N * N * 4), all = new Uint8Array([1]), set = (i, c, a = 255) => { px[i * 4] = c[0]; px[i * 4 + 1] = c[1]; px[i * 4 + 2] = c[2]; px[i * 4 + 3] = a; };
  const CROWN = [112, 138, 88], GREY = [96, 102, 84], ROOF = [170, 172, 175], ROAD = [118, 117, 119];   // as the photo over Smithfield has them
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) set(y * N + x, y < 64 ? (x < 64 ? CROWN : GREY) : x < 64 ? ROOF : ROAD, y < 16 && x < 16 ? CLEAR : 255);
  const marked = (x0, y0) => { let n = 0; for (let y = y0; y < y0 + 48; y++) for (let x = x0; x < x0 + 48; x++) n += px[(y * N + x) * 4 + 3] === TREE; return n / 48 / 48; };
  markCrowns(px, N, all); assert.equal(marked(16, 16), 0, 'too bright for a crown anywhere else'); markCrowns(px, N, all, true, CROWNS.CLOSED);
  assert.deepEqual([marked(16, 16), marked(72, 8), marked(8, 72), marked(72, 72)], [1, 1, 0, 0]); assert.equal(px[3], CLEAR, 'a lawn stays open');
  const far = (marks) => { const S = farSpires(px, N, N, 16, 1, marks); let n = 0; for (let i = 0; i < S.length; i += 6) { assert.ok(S[i + 1] < 65535 * 0.53, 'only where the woods are'); n += S[i] < 65535 / 2; } return n; };
  assert.ok(far(true) > 40 && far(false) === 0, `${far(true)} far trees in the bright crowns, ${far(false)} by their colour`);
  assert.equal(regionAt(-16.808, 145.685).closed, true); assert.ok(!regionAt(-42.77, 146.64).closed);
});
