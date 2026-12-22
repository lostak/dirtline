// Grass under the forest (src/grass.js): where the imagery shows tree canopy, tufts thin out toward UNDER of
// the open-meadow count and turn toward the needle-duff colour; open ground keeps its full meadow.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Grass, UNDER } from '../src/grass.js';

const fakeWorld = (canopy) => ({
  tintAt: () => [96, 120, 60],
  terrain: { has: () => true },
  normal: () => ({ x: 0, y: 1, z: 0 }),
  index: { nearest: () => null },
  features: null,
  ground: () => 100,
  canopyAt: (x, z) => canopy(x, z),
});
const build = (canopy, n = 6) => {
  const g = new Grass({ add() {}, remove() {} });
  g.q = { R: 32, S: 0.46 };
  let tufts = 0, green = 0, red = 0;
  for (let ci = 0; ci < n; ci++) for (let cj = 0; cj < n; cj++) {
    const c = g.buildChunk(fakeWorld(canopy), ci, cj);
    tufts += c.n; for (let k = 0; k < c.n; k++) { red += c.col[3 * k]; green += c.col[3 * k + 1]; }
  }
  return { tufts, g: green / tufts, r: red / tufts };
};

test('full canopy leaves UNDER of the open-ground tufts; half canopy about halfway', () => {
  const open = build(() => 0), full = build(() => 1), half = build(() => 0.5), none = build(() => undefined);
  assert.ok(open.tufts > 5000, `open ground ${open.tufts} tufts`);
  assert.equal(none.tufts, open.tufts, 'no canopy data yet: plain meadow');
  const share = full.tufts / open.tufts, mid = half.tufts / open.tufts;
  assert.ok(Math.abs(share - UNDER) < 0.03, `full canopy keeps ${share.toFixed(3)} (UNDER ${UNDER})`);
  assert.ok(Math.abs(mid - (1 - 0.5 * (1 - UNDER))) < 0.03, `half canopy keeps ${mid.toFixed(3)}`);
});

test('tufts under canopy are darker and browner (duff), open ones keep the imagery tint', () => {
  const open = build(() => 0), full = build(() => 1);
  assert.ok(full.g < open.g * 0.6, `green ${full.g.toFixed(3)} vs ${open.g.toFixed(3)}`);
  assert.ok(full.r / full.g > open.r / open.g, 'shifted toward brown');
});

test('the canopy edge is honoured tuft by tuft', () => {
  const g = new Grass({ add() {}, remove() {} });
  g.q = { R: 32, S: 0.46 };
  const c = g.buildChunk(fakeWorld((x) => (x < 8 ? 1 : 0)), 0, 0);
  let left = 0, right = 0;
  for (let k = 0; k < c.n; k++) { if (c.mat[16 * k + 12] < 8) left++; else right++; }
  assert.ok(left < right * UNDER * 1.6 && left > 0, `forest side ${left}, meadow side ${right}`);
});

test('no tufts on water', () => {
  const g = new Grass({ add() {}, remove() {} });
  g.q = { R: 32, S: 0.46 };
  const c = g.buildChunk({ ...fakeWorld(() => 0), wet: (x) => x < 8 }, 0, 0);
  assert.ok(c.n > 300);
  for (let k = 0; k < c.n; k++) assert.ok(c.mat[16 * k + 12] >= 8, 'tuft on the lake');
});

// ---------- wildflowers ----------
import * as THREE from '../vendor/three.module.min.js';
const { FLOWERS, lush, flowerGeometry } = await import('../src/grass.js');
const flowersOf = (world, n = 8) => {
  const g = new Grass({ add() {}, remove() {} }); g.q = { R: 32, S: 0.46 };
  const out = []; let tufts = 0;
  for (let ci = 0; ci < n; ci++) for (let cj = 0; cj < n; cj++) {
    const c = g.buildChunk(world, ci, cj); tufts += c.n;
    for (let k = 0; k < c.fn; k++) out.push({ x: c.fmat[16 * k + 12], y: c.fmat[16 * k + 13], z: c.fmat[16 * k + 14], h: c.fmat[16 * k + 5], sp: c.fcol[4 * k + 3], rgb: [c.fcol[4 * k], c.fcol[4 * k + 1], c.fcol[4 * k + 2]] });
  }
  return { f: out, tufts };
};

test('meadows flower in patches: about SHARE of the ground, one species leading each patch', () => {
  const { f, tufts } = flowersOf(fakeWorld(() => 0));
  const per = f.length / tufts, want = FLOWERS.SHARE * FLOWERS.DENSE;
  assert.ok(Math.abs(per - want) < want * 0.35, `${(per * 100).toFixed(1)}% of tufts flower (want ~${(want * 100).toFixed(1)}%)`);
  // patches: group by cell, the leading species holds ~1-MIX of each patch
  const cells = new Map();
  for (const x of f) { const k = Math.floor(x.x / FLOWERS.PATCH) + ',' + Math.floor(x.z / FLOWERS.PATCH); (cells.get(k) || cells.set(k, []).get(k)).push(x.sp); }
  let lead = 0, all = 0;
  for (const sps of cells.values()) { if (sps.length < 8) continue; const cnt = {}; for (const s of sps) cnt[s] = (cnt[s] || 0) + 1; lead += Math.max(...Object.values(cnt)); all += sps.length; }
  assert.ok(all > 200 && lead / all > 1 - FLOWERS.MIX - 0.08, `lead share ${(lead / all).toFixed(2)}`);
  // flowering cells are a minority: whole patches are bare of flowers
  const open = Math.ceil((8 * 16) / FLOWERS.PATCH) ** 2;
  assert.ok(cells.size < open * 0.6, `${cells.size} of ~${open} cells`);
  // every species shows up, in its own colour, at its height on the ground
  const seen = new Set(f.map((x) => x.sp)); assert.equal(seen.size, FLOWERS.SPECIES.length);
  for (const x of f) {
    const sp = FLOWERS.SPECIES[x.sp], c = new THREE.Color(sp[1]);
    assert.ok(Math.abs(x.rgb[0] / c.r - x.rgb[1] / c.g) < 1e-3 || c.r === 0, 'species colour');
    assert.ok(x.h >= sp[2] * 0.8 - 1e-9 && x.h <= sp[2] * 1.2 + 1e-9, 'species height');
    assert.ok(Math.abs(x.y - 99.98) < 1e-4);
  }
});

test('no flowers in shade, on steep ground, on trails or on water; fewer where the grass is dry', () => {
  assert.equal(flowersOf(fakeWorld(() => 0.5)).f.length, 0, 'under canopy');
  assert.equal(flowersOf({ ...fakeWorld(() => 0), normal: () => ({ x: 0.5, y: 0.8, z: 0 }) }).f.length, 0, 'steep');
  assert.equal(flowersOf({ ...fakeWorld(() => 0), wet: () => true }).f.length, 0, 'water');
  const trail = { nearest: (x, z) => ({ dist: Math.abs(x - 40), trail: { width: 2 } }) };
  for (const x of flowersOf({ ...fakeWorld(() => 0), index: trail }).f) assert.ok(Math.abs(x.x - 40) > 1.2, 'on the trail');
  const green = flowersOf(fakeWorld(() => 0)).f.length, dry = flowersOf({ ...fakeWorld(() => 0), tintAt: () => [150, 140, 90] }).f.length;
  assert.ok(lush([96, 120, 60]) && !lush([150, 140, 90]));
  assert.ok(dry < green * 0.6 && dry > 0, `dry ${dry} vs green ${green}`);
});

test('a flower clump has its species\' shape: petals round a disc, a tapering spike, or a tuft of bracts, on green stems with leaves', () => {
  assert.deepEqual([...new Set(FLOWERS.SPECIES.map((sp) => sp[3]))].sort(), [...FLOWERS.SHAPES].sort());
  for (const shape of FLOWERS.SHAPES) {
    const g = flowerGeometry(shape), at = (n) => g.getAttribute(n).array, pt = at('petal'), col = at('color'), pos = at('position'), n = pt.length;
    assert.ok(n / 3 >= 40 && n / 3 <= 90, `${shape}: ${n / 3} triangles`);
    let lo = Infinity, hi = 0, green = 0, foot = 0, disc = 0;
    for (let v = 0; v < n; v++) {
      const x = pos[3 * v], y = pos[3 * v + 1], z = pos[3 * v + 2];
      assert.ok(y >= 0 && y < 1.25 && Math.hypot(x, z) < 0.14, `${shape} vertex at ${x},${y},${z}`);
      if (pt[v]) { lo = Math.min(lo, y); hi = Math.max(hi, y); assert.equal(col[3 * v], col[3 * v + 1], 'petals carry only shade: the species gives the colour'); }
      else if (col[3 * v + 1] > col[3 * v]) { green++; if (y < 0.45) foot++; } else disc++;
    }
    assert.ok(lo > 0.3 && hi > 0.95, `${shape}: heads from ${lo} to ${hi}`);
    assert.ok(green > 0 && foot > 18, 'stems and leaves'); assert.equal(disc > 0, shape === 'daisy', 'only a daisy has a disc');
  }
  // the spike narrows to its tip, the main stem's florets at x = z = 0
  const p = flowerGeometry('spike'), P = p.getAttribute('position'), Q = p.getAttribute('petal'); const wide = (a, b) => { let w = 0; for (let v = 0; v < P.count; v++) if (Q.getX(v) && P.getY(v) >= a && P.getY(v) < b && Math.hypot(P.getX(v), P.getZ(v)) < 0.035) w = Math.max(w, Math.hypot(P.getX(v), P.getZ(v))); return w; };
  assert.ok(wide(0.45, 0.6) > 2 * wide(0.92, 1.1));
});

test('each flower is drawn once, in the mesh of its species\' shape and colour', () => {
  const added = [], gr = new Grass({ add: (m) => added.push(m), remove: (m) => added.splice(added.indexOf(m), 1) }); gr.setQuality('high');
  assert.equal(added.filter((m) => m.name === 'flowers').length, FLOWERS.SHAPES.length);
  for (const fm of gr.flowers) assert.ok(fm.instanceMatrix.count >= gr.mesh.instanceMatrix.count * FLOWERS.SHARE * FLOWERS.DENSE);
  for (let i = 0; i < 40; i++) gr.update(fakeWorld(() => 0), 64, 64, 1e9);
  const want = new Map(); let all = 0;
  for (const ch of gr.chunks.values()) for (let k = 0; k < ch.fn; k++) { want.set(ch.fmat[16 * k + 12] + ',' + ch.fmat[16 * k + 14], [FLOWERS.SPECIES[ch.fcol[4 * k + 3]][3], ch.fcol[4 * k]]); }
  gr.flowers.forEach((fm, o) => { for (let k = 0; k < fm.count; k++) { const M = fm.instanceMatrix.array, w = want.get(M[16 * k + 12] + ',' + M[16 * k + 14]); assert.ok(w, 'a planted flower'); assert.equal(w[0], FLOWERS.SHAPES[o]); assert.equal(w[1], fm.instanceColor.array[3 * k]); all++; } });
  assert.equal(all, want.size); assert.ok(all > 100, `${all} flowers`);
  gr.clear(); assert.equal(gr.flowers, null); assert.equal(added.length, 0);
});

// ---------- grass takes after the ground it stands on ----------
import { STAND, TUFT, tuftGeometry } from '../src/grass.js';
import { coverGrid, COVER_G } from '../src/decode.js';
import { coverOf } from '../src/groundcover.js';

const onGround = (rgb) => { const g = new Grass({ add() {}, remove() {} }); g.q = { R: 32, S: 0.46 }; let n = 0; const c = [0, 0, 0];
  for (let ci = 0; ci < 5; ci++) for (let cj = 0; cj < 5; cj++) { const k = g.buildChunk({ ...fakeWorld(() => 0), coverAt: () => rgb }, ci, cj); n += k.n; for (let i = 0; i < k.n; i++) for (let a = 0; a < 3; a++) c[a] += k.col[i * 3 + a]; }
  return { n, col: c.map((v) => v / n) }; };

test('grass stands thick on green ground, thin on soil, sparse among stones, and takes the colour of each', () => {
  const plain = build(() => 0, 5).tufts, lin = (rgb) => { const c = new THREE.Color().setRGB(...rgb.map((v) => v / 255), THREE.SRGBColorSpace); return [c.r, c.g, c.b]; };
  const green = onGround([94, 122, 60]), soil = onGround([138, 106, 74]), stone = onGround([190, 186, 180]);
  for (const [name, got, rgb] of [['green', green, [94, 122, 60]], ['soil', soil, [138, 106, 74]], ['stone', stone, [190, 186, 180]]]) {
    const w = coverOf(...lin(rgb)), want = Object.keys(STAND).reduce((s, k) => s + w[k] * STAND[k], 0);
    assert.ok(Math.abs(got.n / plain - want) < 0.04, `${name}: ${(got.n / plain).toFixed(2)} of a full stand, want ${want.toFixed(2)}`);
  }
  assert.ok(green.n > soil.n * 2 && soil.n > stone.n * 2);
  assert.ok(green.col[1] > green.col[0] * 1.1, 'green on green ground'); assert.ok(soil.col[0] > soil.col[1] && soil.col[1] > soil.col[2] * 1.4, 'straw on bare ground');
});

test('the ground colour grid reads each cell from the photo and leaves the trees out', () => {
  const W = 256, px = new Uint8ClampedArray(W * W * 4), half = W / 2;
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const k = (y * W + x) * 4; px.set(x < half ? [120, 140, 80, 255] : y < half ? [150, 120, 90, 255] : [30, 48, 26, 255], k); }
  const g = coverGrid(px, W, W), at = (i, j) => Array.from(g.slice((j * COVER_G + i) * 3, (j * COVER_G + i) * 3 + 3));
  assert.equal(g.length, COVER_G * COVER_G * 3);
  assert.deepEqual(at(10, 100), [120, 140, 80]); assert.deepEqual(at(100, 20), [150, 120, 90]);
  const under = at(100, 100); assert.ok(Math.abs(under[0] - 130) < 3 && Math.abs(under[1] - 133) < 3 && Math.abs(under[2] - 83) < 3, `all canopy: the tile's open ground, ${under}`);
});

test('a tuft is a patch of slender blades, one triangle each, that meets its neighbours', () => {
  const g = tuftGeometry(), P = g.attributes.position; assert.equal(P.count, TUFT.BLADES * 3);
  let far = 0, top = 0; for (let i = 0; i < P.count; i += 3) { const w = Math.hypot(P.getX(i) - P.getX(i + 1), P.getZ(i) - P.getZ(i + 1)), h = P.getY(i + 2); assert.ok(w < 0.025 && h > w * 6, `blade ${w} x ${h}`); far = Math.max(far, Math.hypot(P.getX(i), P.getZ(i))); top = Math.max(top, h); }
  assert.ok(far > 0.44 / 2 && far < 0.4 && top < 0.5, `spread ${far}, height ${top}`);
});
