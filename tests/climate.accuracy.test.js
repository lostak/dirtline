// Dry country: the climate map (data/climate.bin, src/climate.js) and what grows by it (junipers, sagebrush, straw grass).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { Climate, GRID, juniperShare, setClimate, dryness } from '../src/climate.js';
import { plantChunk, CHUNK } from '../src/forest.js';
import { dryMost } from '../src/woods.js';
import { plantUnder, sageOdds, PLANT, C } from '../src/understory.js';
import { JUNIPER, LEAFY } from '../src/foliage.js';
import { meadow, meadowHue, MEADOW } from '../src/groundcover.js';
import { spireGeometry } from '../src/farforest.js';

const at = (p) => new URL(`../data/${p}`, import.meta.url), map = new Climate(readFileSync(at('climate.bin')));

test('the climate map knows deserts, steppes and wet places, to a few kilometres', () => {
  const dry = { Sahara: [25, 10], Phoenix: [33.45, -112.07], 'Alice Springs': [-23.7, 133.88], Fruita: [39.29, -108.75], Moab: [38.58, -109.55], 'St George': [37.1, -113.58], Ouarzazate: [30.92, -6.9], Gobi: [43, 104] };
  const wet = { Amazon: [-5, -62], London: [51.5, 0], Whistler: [50.11, -122.95], Rotorua: [-38.16, 176.27], Vermont: [44.6, -72.8], 'the La Sal summits above Moab': [38.45, -109.23], Flagstaff: [35.2, -111.65], Pacific: [0, -150], 'the pole': [90, 0], 'the other pole': [-90, 180] };
  for (const [n, p] of Object.entries(dry)) assert.ok(map.at(...p) > 0.9, `${n} is dry: ${map.at(...p)}`);
  for (const [n, p] of Object.entries(wet)) assert.ok(map.at(...p) < 0.1, `${n} is not: ${map.at(...p)}`);
  // the featured parks: these grow junipers (round Laguna they stand for scrub oaks), the rest keep their forests: the Front Range has its ponderosas
  const junipers = readdirSync(at('trails')).map((f) => JSON.parse(readFileSync(at(`trails/${f}`)))).filter((s) => juniperShare(Math.min(dryMost(s.lat, s.lon), map.at(s.lat, s.lon))) > 0.5).map((s) => s.id);
  assert.deepEqual(junipers.sort(), ['fruita', 'gooseberry', 'laguna', 'moab', 'salida', 'sedona']);
  const golden = juniperShare(Math.min(dryMost(39.734, -105.228), map.at(39.734, -105.228))); assert.ok(golden > 0.05 && golden < 0.3, `a juniper here and there: ${golden}`); assert.equal(dryMost(38.57, -109.55), 1);
});

test('the map is whole, has no seams, and a damaged one is refused', () => {
  assert.equal(map.rows[GRID.H], map.end.length);
  for (let k = 0; k < 400; k++) { const la = -80 + k * 0.4, a = map.at(la, 179.9999), b = map.at(la, -179.9999); assert.ok(Math.abs(a - b) < 0.01, `date line at ${la}`); }
  // never a step: 100 m changes it by a few percent of the way at most
  for (let k = 0; k < 4000; k++) { const lo = -114 + k * 0.001; assert.ok(Math.abs(map.at(38.5, lo) - map.at(38.5, lo + 0.001)) < 0.013); }
  const b = readFileSync(at('climate.bin')); assert.throws(() => new Climate(b.subarray(0, b.length - 5))); assert.throws(() => new Climate(b.subarray(1)));
  assert.equal(dryness(25, 10), 0, 'not loaded: the usual plants'); setClimate(map); assert.equal(dryness(25, 10), 1); setClimate(null);
});

const world = (dry, canopy) => ({ canopyAt: () => canopy, clear: () => true, has: () => true, ground: () => 1300, normalY: () => 1, trailEdge: () => Infinity, blocked: () => false, dryAt: () => dry });
const trees = (dry) => { const k = [0, 0, 0], all = []; for (let i = 0; i < 12; i++) { const a = plantChunk(world(dry, 0.9), i, 3, 3.5); for (let j = 0; j < a.trees.length; j += 5) { k[a.trees[j + 4]]++; all.push([...a.trees.subarray(j, j + 5)]); } k.logs = (k.logs || 0) + a.debris.filter((v, q) => q % 8 === 3 && v === 0).length; } return { k, all }; };
test('dry woods are all juniper, wet ones have none, in between they mix; the number of trees stays the photo\'s', () => {
  const wet = trees(0), dry = trees(1), mid = trees(0.525), n = (t) => t.k[0] + t.k[1] + t.k[2];
  assert.equal(wet.k[2], 0); assert.equal(dry.k[0] + dry.k[1], 0); assert.equal(n(wet), n(dry)); assert.ok(n(dry) > 12 * (CHUNK / 3.5) ** 2 * 0.8);
  assert.ok(Math.abs(mid.k[2] / n(mid) - 0.5) < 0.06, `half and half: ${mid.k}`); assert.equal(dry.k.logs, 0); assert.ok(wet.k.logs > 0);
  // a juniper's crown starts at the ground, and it stands 2.5 to 5.5 m tall
  for (const [, y, , s] of dry.all) { const foot = y + (LEAFY.C[1] - LEAFY.R[1]) * s - 1300, tip = y + (LEAFY.C[1] + LEAFY.R[1]) * s - 1300; assert.ok(foot > -0.05 && foot < 0.3 && tip > 2.5 && tip < 5.5, `${foot} .. ${tip}`); }
  assert.ok(JUNIPER.SIZE < 1);
});

test('dry ground grows sagebrush in drifts and no ferns; green ground no sagebrush, just a shrub here and there', () => {
  const grow = (dry, c) => { const o = { f: 0, s: 0, sage: 0 }; for (let i = 0; i < 40; i++) for (let j = 0; j < 40; j++) { const p = plantUnder(world(dry, c), i, j, 2.6); o.f += p.ferns.length / 6; for (let k = 0; k < p.shrubs.length; k += 6) { if (p.shrubs[k + 5] >= 1) { o.sage++; assert.ok(p.shrubs[k + 3] > 0.449 && p.shrubs[k + 3] < 1.201); } else o.s++; } } return o; };
  const open = grow(1, 0), wood = grow(1, 0.9), wet = grow(0, 0.9), lawn = grow(0, 0), sites = (40 * C / 2.6) ** 2;
  assert.equal(open.f + open.s + wood.f, 0); assert.equal(wet.sage + lawn.sage + lawn.f, 0); assert.ok(lawn.s / sites > 0.02 && lawn.s / sites < PLANT.HEATH * PLANT.LUSH, `lawn: ${lawn.s / sites}`); assert.ok(wet.f > 0);
  assert.ok(Math.abs(open.sage / sites - PLANT.SAGE / 2) < 0.05, `open: ${open.sage / sites}`); assert.ok(wood.sage < open.sage * 0.5);
  let lo = 1, hi = 0; for (let x = 0; x < 300; x += 3) for (let z = 0; z < 300; z += 3) { const o = sageOdds(0, x, z); lo = Math.min(lo, o); hi = Math.max(hi, o); } assert.ok(lo === 0 && hi > PLANT.SAGE * 0.95, `bare ground and thickets: ${lo} .. ${hi}`);
});

test('steppe grass is straw and olive, as bright as before; far junipers are small round trees', () => {
  const lum = ([r, g, b]) => 0.3 * r + 0.59 * g + 0.11 * b, c = [0.05, 0.08, 0.03], a = meadow(c), b = meadow(c, meadowHue(1));
  assert.deepEqual(meadowHue(0), MEADOW.HUE); assert.ok(a[1] / a[0] > 1.2 && b[1] / b[0] < 1.12 && b[0] / b[2] > 1.5, `${a} -> ${b}`); assert.ok(Math.abs(lum(b) / lum(a) - 1) < 0.06);
  const one = (p) => spireGeometry(Uint16Array.from([0, 0, 128, 60, 70, 40]), () => p, [0, 0, 0]).attributes.form, big = one([0, 0, 0, true]), small = one([0, 0, 0, true, 0.4]);
  assert.equal(big.count, 4); for (let i = 0; i < big.count; i++) assert.ok(Math.abs(small.getY(i) - big.getY(i) * 0.4) <= 1);
});
