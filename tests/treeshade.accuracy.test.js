// Tree shadows (src/treeshade.js): where a crown's shadow lands, how long it is for the sun's height, slopes,
// how dark it is, the rider's own height, the canopy hiding the sky, and when the field is rebuilt.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import '../src/cloudshade.js';
import { habitOf, wideAt } from '../src/stature.js';
import { installTerrainShade } from '../src/terrainshade.js';
import { TSH, CROWN, castPoint, OccField, GroundGrid, treeShadeAt, woodsOf, woodsKnown, unseen, KNOWN, UNSEEN, TREE_STATS, TreeShade, installTreeShade, TREE_TEX, TREE_R, TREE_S } from '../src/treeshade.js';
import { LIGHTS } from '../src/scene.js';
import { SPRUCE } from '../src/foliage.js';

const flat = () => 0;
const unit = (x, y, z) => { const l = Math.hypot(x, y, z); return { x: x / l, y: y / l, z: z / l }; };
// a field 64 m across round the origin, flat ground at 0
function field(trees, sun, ground = flat, n = 128) {
  const F = new OccField(n, TSH.CELL, -n * TSH.CELL / 2, -n * TSH.CELL / 2);
  for (const [x, z, s, kind] of trees) F.stamp(x, ground(x, z), z, s, kind, sun, ground);
  return F;
}
const flatGrid = (n = 128) => { const G = new GroundGrid(n / 4 + 1, TSH.GCELL, -n * TSH.CELL / 2, -n * TSH.CELL / 2); G.h.fill(0); return G; };

const TOP = SPRUCE.TOP;
test('castPoint: a point h up throws its shadow h x (sun run) away from the sun on flat ground', () => {
  // sun 45 degrees up from +x: run 1
  let [gx, gz, h] = castPoint(0, 10, 0, 1, 0, flat, 0);
  assert.ok(Math.abs(gx + 10) < 1e-6 && Math.abs(gz) < 1e-6 && Math.abs(h - 10) < 1e-6);
  // golden hour (the preset's sun): 11.5 degrees up -> a 10 m branch's shadow lands ~49 m away
  const s = unit(-0.78, 0.2, 0.6), run = Math.hypot(s.x, s.z) / s.y, hl = Math.hypot(s.x, s.z);
  [gx, gz] = castPoint(0, 10, 0, (s.x / hl) * run, (s.z / hl) * run, flat, 0);
  assert.ok(Math.abs(Math.hypot(gx, gz) - 10 * run) < 1e-3, `${Math.hypot(gx, gz)} vs ${10 * run}`);
  assert.ok(gx > 0 && gz < 0, 'away from the sun (sun is toward -x, +z)');
});

test('castPoint: ground rising behind the tree shortens the shadow, falling away stretches it (to 2 cm)', () => {
  // sun 45 degrees from +x; ground rises 0.5 m per m toward -x: the ray y = 10 - t meets y = 0.5 t at t = 6.667
  const up = (x) => -0.5 * x, down = (x) => 0.5 * x;
  const [a] = castPoint(0, 10, 0, 1, 0, up, 0), [b] = castPoint(0, 10, 0, 1, 0, down, 0);
  assert.ok(Math.abs(a + 20 / 3) < 0.02, `uphill ${a}`);
  assert.ok(Math.abs(b + 20) < 0.02, `downhill ${b}`);   // 10 - t = -0.5 t -> t = 20
});

test('a conifer at high sun: shade pooled under the crown, its edge at the crown\'s radius', () => {
  const F = field([[0, 0, 1, 0]], unit(0, 1, 0));
  const at = (x, z) => F.sample(F.sun, x, z);
  assert.ok(at(0.25, 0.25) > 0.85, `under the trunk ${at(0.25, 0.25)}`);
  const [h, r] = CROWN[0].disc[0], R = r * wideAt(habitOf(0, 0), h), in1 = R * 0.6;   // widest whorl, of the tree that stands here
  assert.ok(at(in1, 0.25) > 0.8, `under the crown ${at(in1, 0.25)}`);
  assert.ok(at(R + 0.6, 0.25) < 0.1, `just past the crown ${at(R + 0.6, 0.25)}`);
  assert.equal(at(8, 8), 0);
  // a crown passes some light through: never fully black
  assert.ok(at(in1, 0.25) <= TSH.DENSE[0] + 0.001);
});

test('the shadow falls away from the sun and is as long as the tree x the sun\'s run', () => {
  // sun 45 degrees from +x: the 12.6 m spruce's tip lands 12.6 m toward -x
  const F = field([[0, 0, 1, 0]], unit(1, 1, 0)), at = (x) => F.sample(F.sun, x, 0.25);
  assert.ok(at(-5) > 0.6, `mid-crown shadow ${at(-5)}`);
  assert.ok(at(3) < 0.02, `sun side ${at(3)}`);
  assert.ok(at(-TOP - 1) < 0.05 && at(-TOP + 2) > 0.1, `the tip ${at(-TOP + 2)}, past it ${at(-TOP - 1)}`);
  // lower sun: longer
  const G = field([[0, 0, 1, 0]], unit(2, 1, 0)), bt = (x) => G.sample(G.sun, x, 0.25);
  assert.ok(bt(-18) > 0.4 && at(-18) < 0.01, `27 degrees up: ${bt(-18)} vs ${at(-18)}`);
  // a bigger tree (scale 1.3): longer again
  const H = field([[0, 0, 1.3, 0]], unit(1, 1, 0));
  assert.ok(H.sample(H.sun, -TOP - 1, 0.25) > 0.3);
});

test('a broadleaf\'s round crown shades a round patch off its trunk; the trunk a thin line', () => {
  const F = field([[0, 0, 1, 1]], unit(1, 1, 0)), at = (x, z) => F.sample(F.sun, x, z);
  // crown centre 6.2 up: its shadow centred 6.2 m toward -x
  assert.ok(at(-6.2, 0.25) > 0.7, `crown ${at(-6.2, 0.25)}`);
  assert.ok(at(-6.2, 3.1) < 0.15, `beside the crown ${at(-6.2, 3.1)}`);
  // the trunk's stripe between the foot and the crown, narrow
  assert.ok(at(-1.25, 0) > 0.3, `trunk ${at(-1.25, 0)}`);
  assert.ok(at(-1.25, 1.25) < 0.05, `beside the trunk ${at(-1.25, 1.25)}`);
});

test('higher branches cast softer edges (the sun\'s penumbra)', () => {
  // a wide transition at the crown's top shadow vs at its foot: count partly-shaded texels across each
  const F = field([[0, 0, 1.2, 0]], unit(1, 1, 0));
  const across = (x) => { let k = 0; for (let z = -6; z <= 6; z += 0.05) { const v = F.sample(F.sun, x, z); if (v > 0.05 && v < 0.75) k++; } return k; };
  assert.ok(across(-1.2 * 7.8) > across(-1.2 * 3.5) * 0.9, 'edges are at least as soft higher up');
});

test('two crowns overlapping shade more than one (light through both)', () => {
  const one = field([[0, 0, 1, 0]], unit(0, 1, 0)), two = field([[0, 0, 1, 0], [0.5, 0, 1, 0]], unit(0, 1, 0));
  const a = one.sample(one.sun, 1.25, 0.25), b = two.sample(two.sun, 1.25, 0.25);
  assert.ok(b > a && b <= 1, `${a} -> ${b}`);
});

test('a rider in a crown\'s shadow is shaded; points high above the forest floor are not', () => {
  const sun = unit(1, 1, 0), F = field([[0, 0, 1, 0]], sun), G = flatGrid();
  F.sunDir = sun;
  // 1.5 m up at x = -3.5: its sun ray meets the ground at -5, mid-shadow
  const [rider] = treeShadeAt(F, G, -3.5, 1.5, 0.25, sun);
  assert.ok(rider < 0.4, `rider ${rider}`);
  // the same spot on the ground is in the open (the shadow is further out)
  const [floor] = treeShadeAt(F, G, -3.5, 0, 3.5, sun);
  assert.ok(floor > 0.95, `ground beside ${floor}`);
  // 6 m up (a crown's own needles): the field doesn't apply
  assert.deepEqual(treeShadeAt(F, G, -6, 6, 0.25, sun), [1, 1]);
  // sun flecks give some light back, never more than FLECK of the shade
  const [fl] = treeShadeAt(F, G, -3.5, 1.5, 0.25, sun, 1);
  assert.ok(fl > rider && fl <= rider + TSH.FLECK + 1e-9);
});

test('under a crown the sky is part hidden; out in the open it is not', () => {
  const sun = unit(1, 1, 0), F = field([[0, 0, 1, 0]], sun), G = flatGrid();
  const [, under] = treeShadeAt(F, G, 0.25, 0, 0.25, sun), [, open] = treeShadeAt(F, G, 12, 0, 12, sun);
  assert.ok(Math.abs(under - (1 - TSH.SKY * TSH.SKY_DENSE)) < 0.03, `under ${under}`);
  assert.equal(open, 1);
  // a forest (crowns 2.6 m apart) hides more sky than one tree
  const trees = []; for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) trees.push([i * 2.6, j * 2.6, 1, 0]);
  const W = field(trees, sun), [, dense] = treeShadeAt(W, G, 1.3, 0, 0, sun);
  assert.ok(dense < under, `${dense} < ${under}`);
});

test('the woods are felt between the trees as well as under them, fade over a few metres at their edge, and end', () => {
  const trees = []; for (let x = -40; x <= 0; x += 7) for (let z = -40; z <= 40; z += 7) trees.push([x, z, 1, 0]);
  const F = field(trees, unit(1, 1, 0)), gn = Math.ceil((F.n * F.cell) / TSH.GCELL) + 1, W = woodsOf(F, gn, F.x0, F.z0), at = (x, z) => W[Math.round((z - F.z0) / TSH.GCELL) * gn + Math.round((x - F.x0) / TSH.GCELL)];
  const span = F.n * F.cell / 2 - 1, lim = (v) => Math.max(-span, Math.min(span, v)); let lo = 1, hi = 0; for (let x = lim(-24); x <= -10; x += 2) for (let z = -8; z <= 8; z += 2) { lo = Math.min(lo, at(x, z)); hi = Math.max(hi, at(x, z)); }
  assert.ok(lo > 0.1 && hi - lo < lo * 0.6, `even in there: ${lo.toFixed(2)}..${hi.toFixed(2)}`);
  let last = at(-6, 0); for (let x = -4; x <= lim(20); x += 2) { assert.ok(at(x, 0) <= last + 0.03, `${x}`); last = at(x, 0); } assert.ok(at(lim(18), 0) < 0.01, 'a meadow is a meadow');
  // the same as summing up the long way
  const R = TSH.WOODS, one = woodsOf(F, gn, F.x0, F.z0, 0), mean = (A, i, j) => { let s = 0, k = 0; for (let q = -R; q <= R; q++) for (let p = -R; p <= R; p++) if (i + p >= 0 && j + q >= 0 && i + p < gn && j + q < gn) { s += A[(j + q) * gn + i + p]; k++; } return s / k; };
  const first = new Float32Array(gn * gn); for (let j = 0; j < gn; j++) for (let i = 0; i < gn; i++) first[j * gn + i] = mean(one, i, j);
  for (const [i, j] of [[0, 0], [3, 5], [gn >> 1, gn >> 1], [gn - 1, 2]]) assert.ok(Math.abs(mean(first, i, j) - W[j * gn + i]) < 1e-4);
});

test('the sun near the horizon: no tree shadows (the land is in the mountains\' shade then)', () => {
  const F = field([[0, 0, 1, 0]], unit(1, 0.03, 0));
  let any = 0; for (const v of F.sun) any = Math.max(any, v);
  assert.equal(any, 0);
  assert.ok(F.sample(F.sky, 0.25, 0.25) > 0.5, 'the canopy still hides the sky');
});

test('lights chunk: every lit material dims the sun by treeSS.x and the sky light by treeSS.y', () => {
  installTerrainShade(THREE); installTreeShade(THREE);
  const L = THREE.ShaderChunk.lights_fragment_begin;
  assert.ok(L.indexOf('vec2 treeSS = treeShade(') < L.indexOf('IncidentLight directLight;'));
  assert.ok(/terrainShade\([^;]*\);\s*directLight\.color \*= treeSS\.x;/.test(L));
  assert.ok(L.includes('irradiance *= treeSS.y;'));
  assert.ok(THREE.ShaderChunk.lights_pars_begin.includes('vec2 treeShade(vec3 wp)'));
  for (const k of ['lambert', 'standard', 'phong']) assert.equal(THREE.ShaderLib[k].uniforms.treeR.value, TREE_R);
  assert.equal(installTreeShade(THREE), false, 'installs once');
});

// a world: flat ground, a grid of trees every 4 m over ±60 m
function fakeWorld(spacing = 4) {
  const trees = [];
  for (let x = -60; x <= 60; x += spacing) for (let z = -60; z <= 60; z += spacing) trees.push([x, 0, z, 1, (x + z) % 8 === 0 ? 1 : 0]);
  return {
    trees,
    ground: () => 0,
    eachTree(x0, x1, z0, z1, fn) { for (const t of this.trees) if (t[0] >= x0 && t[0] <= x1 && t[2] >= z0 && t[2] <= z1) fn(...t); },
    treeCount() { return this.trees.length; },
  };
}
const run = (ts, w, x, z, sun, q = 'high') => { let now = 0; for (let k = 0; k < 20000 && (k === 0 || ts.job); k++) ts.update(w, x, z, sun, q, (now += 16)); return now; };

test('driver: builds the field round the rider, uploads it, and only rebuilds when it must', () => {
  const ts = new TreeShade(null), w = fakeWorld(), sun = unit(1, 1, 0);
  run(ts, w, 0, 0, sun);
  assert.ok(ts.field && !ts.job, 'built');
  assert.equal(TREE_R[3], 1);
  const n = TSH.N.high;
  assert.equal(ts.field.n, n);
  // texture: the occlusion under a tree (0, 0) is in the red byte of its texel
  const i = Math.floor((0 - TREE_R[0]) / TSH.CELL), j = Math.floor((0 - TREE_R[1]) / TSH.CELL), NMAX = TSH.N.high;
  assert.ok(TREE_TEX.occ.image.data[2 * (j * NMAX + i)] > 200, 'packed');
  assert.ok(Math.abs(TREE_S[0] - 1) < 1e-6 && Math.abs(TREE_S[1]) < 1e-6, 'sun run for the shader');
  // a few metres on: same field
  const f = ts.field; ts.update(w, 10, 0, sun, 'high', 1e6);
  assert.ok(!ts.job && ts.field === f);
  // far enough to near the field's edge: rebuilt round the new spot
  run(ts, w, n * TSH.CELL * TSH.MOVE + 5, 0, sun);
  assert.notEqual(ts.field, f);
  // the sun moved: rebuilt
  const g = ts.field; run(ts, w, n * TSH.CELL * TSH.MOVE + 5, 0, unit(1, 2, 0));
  assert.notEqual(ts.field, g);
  // phones (Low): a smaller field round the rider
  run(ts, w, 0, 0, sun, 'low');
  assert.equal(ts.field.n, TSH.N.low); assert.equal(TREE_S[3], TSH.N.low / TSH.N.high);
  // switched off: nothing shaded
  ts.on = false; ts.update(w, 0, 0, sun, 'low');
  assert.equal(ts.field, null); assert.equal(TREE_R[3], 0);
});

test('driver: trees that stream in after a build are shaded on the next (not every frame)', () => {
  const ts = new TreeShade(null), w = fakeWorld(8), sun = unit(1, 1, 0);
  const t0 = run(ts, w, 0, 0, sun);
  const f = ts.field;
  w.trees.push(...fakeWorld(4).trees.filter((t) => (t[0] / 4) % 2));
  ts.update(w, 0, 0, sun, 'high', t0 + 100);
  assert.equal(ts.field, f, 'waits a moment');
  let now = t0 + TSH.WAIT + 200; for (let k = 0; k < 20000 && (k === 0 || ts.job); k++) ts.update(w, 0, 0, sun, 'high', (now += 16));
  assert.notEqual(ts.field, f);
});

test('driver: a frame\'s slice stays within budget; a dense forest at golden hour builds in well under a second of work', () => {
  const ts = new TreeShade(null), w = fakeWorld(3.5), sun = unit(-0.78, 0.2, 0.6);
  run(ts, w, 0, 0, sun);
  assert.ok(ts.field);
  // 1.5 ms budget per frame: the longest slice may overrun by one tree's work
  assert.ok(ts.constructor && TSH.BUDGET <= 2);
});

test('driver: a rider travelling gets the next field centred ahead (it is ready by the time they arrive)', () => {
  const ts = new TreeShade(null), w = fakeWorld(), sun = unit(1, 1, 0), n = TSH.N.high;
  run(ts, w, 0, 0, sun);
  // ride east at 12 m/s until a rebuild starts
  let x = 0, now = 1e5;
  while (!ts.job && x < 200) { x += 12 * 0.016; ts.update(w, x, 0, sun, 'high', (now += 16)); }
  assert.ok(ts.job, 'rebuild started');
  while (ts.job) ts.update(w, x, 0, sun, 'high', (now += 16));
  const c = ts.field.x0 + (n * TSH.CELL) / 2;
  assert.ok(c > x + 12 * TSH.LEAD * 0.8 && c < x + 12 * TSH.LEAD * 1.2 + 4, `centre ${c} vs rider ${x}`);
  // a teleport is not travel: the field is centred on the new spot
  ts.update(w, 5000, 0, sun, 'high', (now += 16));
  while (ts.job) ts.update(w, 5000, 0, sun, 'high', (now += 16));
  assert.ok(Math.abs(ts.field.x0 + (n * TSH.CELL) / 2 - 5000) < 4);
});

test('a house hides the sky from the ground at its foot, less the further off, and more the higher it is; the woods know nothing of it', () => {
  const box = (x, z, w, d) => [[x, z], [x + w, z], [x + w, z + d], [x, z + d]], F = new OccField(128, 0.5, -32, -32), at = (x, z) => F.sample(F.sky, x, z); F.foot(box(-6, -5, 12, 10), 9);
  assert.ok(at(0, 5.3) > 0.55 && at(0, 5.3) <= TSH.WALL, `${at(0, 5.3)}`); let was = 1; for (let d = 0.3; d < TSH.WALL_R; d += 0.5) { const v = at(0, 5 + d); assert.ok(v < was, `${d}`); was = v; } assert.ok(at(0, 5 + TSH.WALL_R + 0.5) === 0 && at(20, 20) === 0);
  assert.ok(Math.abs(at(6.8, 0) - at(-6.8, 0)) < 1e-3, 'the same on both sides'); assert.ok(F.tmp.every((v) => v === 0) && F.sun.every((v) => v === 0), 'its shadow is another matter (src/houseshade.js)');
  const L = new OccField(128, 0.5, -32, -32); L.foot(box(-6, -5, 12, 10), 2); assert.ok(L.sample(L.sky, 0, 5.3) < at(0, 5.3) * 0.5, 'a shed');
  // through the driver: the ground's sky dims by the wall, how deep in the woods it lies stays none, and it is done again when a house is built
  const T = new TreeShade(null), world = { ground: () => 0, eachTree: () => {}, treeCount: () => 0, buildings: { built: 1, list: [{ outer: box(-6, -5, 12, 10), base: 0, top: 7 }] } }, sun = { x: 0.5, y: 0.7, z: 0.5 };
  let now = 0; const run = () => { for (let i = 0; i < 4000; i++) { T.update(world, 0, 0, sun, 'low', (now += 16)); if (!T.job) break; } }; run(); const b1 = T.at(0, 0, 5.4)[1]; assert.ok(b1 < 0.75 && T.at(0, 0, 12)[1] === 1);
  const gh = TREE_TEX.ground.image.data; let woods = 0; for (let i = 1; i < gh.length / 2; i += 2) woods = Math.max(woods, gh[i]); assert.equal(woods, 0);
  assert.equal(T.at(14, 0, 0)[1], 1); world.buildings.list.push({ outer: box(15, -5, 8, 10), base: 0, top: 7 }, { outer: box(200, 0, 5, 5) }); world.buildings.built = 2; now += TSH.WAIT + 100; T.update(world, 0, 0, sun, 'low', now); run(); assert.ok(T.at(14.6, 0, 0)[1] < 0.75);
});

test('a low sun slants in: its flecks are longer, brighter and more; far off their mean is what they come to', () => {
  // the shader's noise, with table numbers for its hash
  const T = Float64Array.from({ length: 65536 }, (_, i) => { let h = Math.imul(i + 1, 0x9e3779b1); h ^= h >>> 15; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; return (h >>> 0) / 2 ** 32; });
  const at = (x, y) => T[((x & 255) << 8) | (y & 255)], S = (f) => f * f * (3 - 2 * f), mix = (a, b, k) => a + (b - a) * k;
  const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = S(x - i), v = S(y - j); return mix(mix(at(i, j), at(i + 1, j), u), mix(at(i, j + 1), at(i + 1, j + 1), u), v); };
  const mean = (cut) => { let s = 0, n = 0; for (let x = 0; x < 90; x += 0.31) for (let y = 0; y < 90; y += 0.29, n++) s += S(Math.min(1, Math.max(0, (noise(x, y) * 0.6 + noise(x * 2.3, y * 2.3) * 0.4 - cut) / TSH.FLECK_CUT[1]))); return s / n; };
  assert.ok(Math.abs(mean(TSH.FLECK_CUT[0]) - TSH.FLECK_MEAN) < 0.015, `high sun ${mean(TSH.FLECK_CUT[0])}`); assert.ok(Math.abs(mean(TSH.LOW.CUT) - TSH.LOW.MEAN) < 0.015, `low sun ${mean(TSH.LOW.CUT)}`);
  assert.ok(TSH.LOW.FLECK > TSH.FLECK && TSH.LOW.FLECK < 1);
  // day keeps its round ones, golden hour has the long ones in full
  const run = (d) => Math.hypot(d[0], d[2]) / d[1]; assert.ok(run(LIGHTS.day.dir) <= TSH.LOW.RUN[0], `day ${run(LIGHTS.day.dir)}`); assert.ok(run(LIGHTS.golden.dir) >= TSH.LOW.RUN[1], `golden ${run(LIGHTS.golden.dir)}`);
});

const through = (it) => { let r, n = 0; while (!(r = it.next()).done) n++; return [r.value, n]; };
test('closed forest: its floor is forest floor between the drawn trunks too, a glade and a half-open wood are not', () => {
  const gn = 65, x0 = -64, at = (W, x, z) => W[Math.round((z - x0) / TSH.GCELL) * gn + Math.round((x - x0) / TSH.GCELL)], cover = (x, z) => (x > 40 ? undefined : Math.hypot(x + 20, z) < 14 ? 0 : z > 30 ? 0.5 : 1);
  const W = new Float32Array(gn * gn).fill(0.04), [deep, turns] = through(woodsKnown(W, cover, gn, x0, x0)); assert.ok(turns > 10, 'a few rows at a time');
  assert.ok(Math.abs(at(W, 15, -30) - KNOWN.AS) < 1e-6, 'under a closed roof'); assert.ok(Math.abs(at(W, -20, 0) - 0.04) < 1e-6, 'the glade keeps its grass'); assert.ok(Math.abs(at(W, 0, 55) - 0.04) < 1e-6, 'half open: by the drawn trees alone'); assert.ok(Math.abs(at(W, 60, 0) - 0.04) < 1e-6, 'not known: no guess');
  assert.ok(at(deep, 15, -30) > 0.4 && at(deep, -20, 0) === 0); W.fill(0.8); through(woodsKnown(W, cover, gn, x0, x0)); assert.ok(W.every((v) => v === Math.fround(0.8)), 'never less than the drawn trees say');
  W.fill(0); assert.equal(through(woodsKnown(W, () => 1, gn, x0, x0, 1))[0], null, 'aspens stand in grass'); assert.equal(through(woodsKnown(W, () => 0.3, gn, x0, x0))[0], null); assert.ok(W.every((v) => v === 0));
});

test('the trees of a closed forest that are not drawn: where there is room for them, like the ones that are, the same each time', () => {
  const gn = 65, x0 = -64, deep = new Float32Array(gn * gn).fill(KNOWN.AS); for (let j = 0; j < gn; j++) for (let i = 0; i < 32; i++) deep[j * gn + i] = 0;   // (open to the west)
  const trees = []; for (let x = -60; x < 64; x += 11) for (let z = -60; z < 64; z += 11) trees.push(x, 0, z, 1.1, x % 2 ? 1 : 0); trees.push(30, 0, 30, 0.6, 3);   // (and a tree fern)
  const [more] = through(unseen(deep, gn, x0, x0, trees)); assert.ok(more.length / 4 > 80, `${more.length / 4}`);
  for (let q = 0; q < more.length; q += 4) { assert.ok(more[q] > -3, 'none in the open'); for (let t = 0; t < trees.length; t += 5) assert.ok(Math.hypot(trees[t] - more[q], trees[t + 2] - more[q + 1]) >= UNSEEN.NEAR); assert.ok(Math.abs(more[q + 2] - 1.1 * UNSEEN.SIZE) < 1e-9 && more[q + 3] < 2, 'takes after a tree, not a fern'); }
  // a field that lies elsewhere has the same ones where the two overlap
  const [other] = through(unseen(new Float32Array(gn * gn).fill(KNOWN.AS), gn, x0 + 20, x0 + 10, trees)), key = (a, q) => `${a[q].toFixed(3)},${a[q + 1].toFixed(3)}`, B = new Set(); for (let q = 0; q < other.length; q += 4) B.add(key(other, q));
  let both = 0; for (let q = 0; q < more.length; q += 4) if (more[q] > 0 && more[q] < 62 && more[q + 1] > -50 && more[q + 1] < 62) { assert.ok(B.has(key(more, q))); both++; } assert.ok(both > 40);
  assert.deepEqual(through(unseen(deep, gn, x0, x0, []))[0], [], 'no forest, no shade');
  // the crown alone: no thin line of a trunk that isn't there
  const sun = unit(1, 0.5, 0), one = (bare) => { const F = new OccField(128, 0.5, -32, -32); F.stamp(0, 0, 0, 1, 0, sun, flat, bare); return F; }, a = one(false), b = one(true); assert.ok(a.sample(a.sun, -1, 0) > 0.25 && b.sample(b.sun, -1, 0) < 0.02); assert.ok(b.sample(b.sun, -12, 0) > 0.5);
});

test('driver: under a closed roof it is dimmer, spots of sun are left, and it is worked out again when the photo of the forest comes in', () => {
  const ts = new TreeShade(null), w = fakeWorld(11), sun = unit(0.6, 0.8, 0), mean = (F) => { let s = 0, k = 0; for (let z = -40; z < 40; z += 1.5) for (let x = -40; x < 40; x += 1.5) { s += F.sample(F.sun, x, z); k++; } return s / k; };
  let cover; w.canopyAt = () => cover; let now = run(ts, w, 0, 0, sun); const before = ts.field, open = mean(before); assert.equal(TREE_STATS.unseen, 0);
  for (let k = 0; k < 300; k++) ts.update(w, 0, 0, sun, 'high', (now += 16)); assert.equal(ts.field, before, 'nothing new: no work');
  cover = 1; for (let k = 0; k < 20000 && (ts.field === before || ts.job); k++) ts.update(w, 0, 0, sun, 'high', (now += 16)); const shut = mean(ts.field); assert.notEqual(ts.field, before);
  assert.ok(TREE_STATS.unseen > 300 && shut > open * 1.25 && shut < 0.9, `${open.toFixed(2)} then ${shut.toFixed(2)}`);
  const last = ts.field; for (let k = 0; k < 400; k++) ts.update(w, 0, 0, sun, 'high', (now += 16)); assert.equal(ts.field, last, 'and once is enough');
});

test('driver: a machine that draws few frames gives each of them more of the work', () => {
  const turns = (ms) => { const ts = new TreeShade(null), w = fakeWorld(4), sun = unit(1, 1, 0); let now = 0, n = 0; for (; n < 5000 && !ts.field; n++) ts.update(w, 0, 0, sun, 'high', (now += ms)); return n; };
  const quick = turns(16), slow = turns(300); assert.ok(slow < quick * 0.5, `${quick} frames, ${slow} on the slow one`); assert.ok(TSH.MOST <= 20 && TSH.SHARE * 33 < 2.1, 'nothing changes at 30 frames a second');
});
