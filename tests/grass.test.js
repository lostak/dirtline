// Grass under the forest (src/grass.js): where the imagery shows tree canopy, tufts thin out toward UNDER of
// the open-meadow count and turn toward the needle-duff colour; open ground keeps its full meadow.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Grass, UNDER, PATCHY, VERGE, patchy, standing } from '../src/grass.js';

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
  assert.ok(full.g < open.g * 0.8, `green ${full.g.toFixed(3)} vs ${open.g.toFixed(3)}`);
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
const { FLOWERS, lush, flowerGeometry, patchOf } = await import('../src/grass.js');
const flowersOf = (world, n = 8) => {
  const g = new Grass({ add() {}, remove() {} }); g.q = { R: 32, S: 0.46 };
  const out = []; let tufts = 0;
  for (let ci = 0; ci < n; ci++) for (let cj = 0; cj < n; cj++) {
    const c = g.buildChunk(world, ci, cj); tufts += c.n;
    for (let k = 0; k < c.fn; k++) out.push({ x: c.fmat[16 * k + 12], y: c.fmat[16 * k + 13], z: c.fmat[16 * k + 14], h: c.fmat[16 * k + 5], sp: c.fcol[4 * k + 3] & 31, shape: c.fcol[4 * k + 3] >> 5, rgb: [c.fcol[4 * k], c.fcol[4 * k + 1], c.fcol[4 * k + 2]] });
  }
  return { f: out, tufts };
};

test('meadows flower in patches: about SHARE of the ground, one species leading each patch', () => {
  const { f, tufts } = flowersOf(fakeWorld(() => 0));
  const per = f.length / tufts, want = FLOWERS.SHARE * FLOWERS.DENSE;
  assert.ok(Math.abs(per - want) < want * 0.35, `${(per * 100).toFixed(1)}% of tufts flower (want ~${(want * 100).toFixed(1)}%)`);
  // patches: group by cell, the leading species holds ~1-MIX of each patch
  const cells = new Map();
  for (const x of f) { const k = patchOf(x.x, x.z).join(); (cells.get(k) || cells.set(k, []).get(k)).push(x.sp); }
  let lead = 0, all = 0;
  for (const sps of cells.values()) { if (sps.length < 8) continue; const cnt = {}; for (const s of sps) cnt[s] = (cnt[s] || 0) + 1; lead += Math.max(...Object.values(cnt)); all += sps.length; }
  assert.ok(all > 200 && lead / all > 1 - FLOWERS.MIX - 0.08, `lead share ${(lead / all).toFixed(2)}`);
  // flowering cells are a minority: whole patches are bare of flowers
  const open = Math.ceil((8 * 16) / FLOWERS.PATCH) ** 2;
  assert.ok(cells.size < open * 0.6, `${cells.size} of ~${open} cells`);
  // every species shows up, in its own colour, at its height on the ground
  const seen = new Set(f.map((x) => x.sp)); assert.equal(seen.size, FLOWERS.SPECIES.length);
  for (const x of f) {
    const sp = FLOWERS.SPECIES[x.sp], c = new THREE.Color(sp[1]); assert.equal(FLOWERS.SHAPES[x.shape], sp[3]);
    assert.ok(Math.abs(x.rgb[0] / c.r - x.rgb[1] / c.g) < 1e-3 || c.r === 0, 'species colour');
    assert.ok(x.h >= sp[2] * 0.8 - 1e-9 && x.h <= sp[2] * 1.2 + 1e-9, 'species height');
    assert.ok(Math.abs(x.y - 99.98) < 1e-4);
  }
});

test('no flowers in shade, on steep ground, on trails or on water; fewer where the grass is dry', () => {
  assert.equal(flowersOf(fakeWorld(() => 0.5)).f.length, 0, 'under canopy');
  assert.equal(flowersOf({ ...fakeWorld(() => 0), normal: () => ({ x: 0.55, y: 0.77, z: 0 }) }).f.length, 0, 'steep');
  assert.equal(flowersOf({ ...fakeWorld(() => 0), wet: () => true }).f.length, 0, 'water');
  const trail = { nearest: (x, z) => ({ dist: Math.abs(x - 40), trail: { width: 2 } }) };
  for (const x of flowersOf({ ...fakeWorld(() => 0), index: trail }).f) assert.ok(Math.abs(x.x - 40) > 1.2, 'on the trail');
  const green = flowersOf(fakeWorld(() => 0)).f.length, dry = flowersOf({ ...fakeWorld(() => 0), tintAt: () => [150, 140, 90] }).f.length;
  assert.ok(lush([96, 120, 60]) && !lush([150, 140, 90]));
  assert.ok(dry < green * 0.6 && dry > 0, `dry ${dry} vs green ${green}`);
});

test('a flower clump has its species\' shape: petals round a disc, a tapering spike, a tuft of bracts, a cup or a ball, on green stems with leaves', () => {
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
    assert.ok(green > 0 && foot > 18, 'stems and leaves'); assert.equal(disc > 0, shape === 'daisy' || shape === 'cup', 'a daisy has a disc, a cup a heart');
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
  for (const ch of gr.chunks.values()) for (let k = 0; k < ch.fn; k++) { want.set(ch.fmat[16 * k + 12] + ',' + ch.fmat[16 * k + 14], [FLOWERS.SPECIES[ch.fcol[4 * k + 3] & 31][3], ch.fcol[4 * k]]); }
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
    const w = coverOf(...lin(rgb)), want = Object.keys(STAND).reduce((s, k) => s + (w[k] || 0) * STAND[k], 0);
    assert.ok(Math.abs(got.n / plain - want) < 0.04, `${name}: ${(got.n / plain).toFixed(2)} of a full stand, want ${want.toFixed(2)}`);
  }
  assert.ok(green.n > soil.n * 1.3 && soil.n > stone.n * 2);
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
  const g = tuftGeometry(), P = g.attributes.position; assert.equal(P.count, TUFT.BLADES * 3 + SOD.CARDS * 6);
  let far = 0, top = 0, low = 0; for (let i = 0; i < TUFT.BLADES * 3; i += 3) { const w = Math.hypot(P.getX(i) - P.getX(i + 1), P.getZ(i) - P.getZ(i + 1)), h = P.getY(i + 2), long = Math.hypot(h, P.getX(i + 2) - (P.getX(i) + P.getX(i + 1)) / 2, P.getZ(i + 2) - (P.getZ(i) + P.getZ(i + 1)) / 2); assert.ok(w < 0.03 && long > w * 3.5, `blade ${w} x ${long}`); if (h < 0.21) low++; far = Math.max(far, Math.hypot(P.getX(i), P.getZ(i))); top = Math.max(top, h); }
  assert.ok(far > 0.44 / 2 && far < 0.4 && top < 0.55, `spread ${far}, height ${top}`);
  assert.ok(low > TUFT.BLADES * 0.5 && low < TUFT.BLADES * 0.75, `${low} short blades: a sward with some standing in it`);
  // it grows out of the ground: in its own shade at the foot, sunlit at the tip, on the whole neither darker nor paler than it
  for (const q of [tuftGeometry(), clumpGeometry()]) { const K = { count: (q.attributes.sod ? TUFT : CLUMP).BLADES * 3, getX: (i) => q.attributes.color.getX(i), getY: (i) => q.attributes.color.getY(i), getZ: (i) => q.attributes.color.getZ(i) }, L = (i) => 0.3 * K.getX(i) + 0.59 * K.getY(i) + 0.11 * K.getZ(i); let all = 0; for (let i = 0; i < K.count; i += 3) { assert.ok(L(i) > 0.55 && L(i) < 0.85 && L(i + 2) > L(i) * 1.5, `${L(i)} to ${L(i + 2)}`); all += (L(i) + L(i + 1) + L(i + 2)) / 3; } assert.ok(Math.abs(all / (K.count / 3) - 0.97) < 0.08, `mean ${all / (K.count / 3)}`); }
});

// ---------- the ring beyond, and only what is in view ----------
import { BEYOND, RINGS, CLUMP, clumpGeometry, TURN, inView, viewOf } from '../src/grass.js';

const meadow = (over = {}) => ({ ...fakeWorld(() => 0), ...over });
const grown = (name, world = meadow(), camera = null, x = 64, z = 64) => { const g = new Grass({ add() {}, remove() {} }); g.setQuality(name); for (let i = 0; i < 60; i++) g.update(world, x, z, 1e9, camera); return g; };
const spots = (g) => { const o = []; for (let k = 0; k < g.mesh.count; k++) o.push([g.mesh.instanceMatrix.array[16 * k + 12], g.mesh.instanceMatrix.array[16 * k + 14]]); return o; };
const lookAt = (yaw, { fov = 62, aspect = 16 / 9, pitch = -0.15 } = {}) => { const c = new THREE.PerspectiveCamera(fov, aspect, 0.1, 100); c.position.set(64, 101.6, 64); c.rotation.set(pitch, yaw, 0, 'YXZ'); c.updateMatrixWorld(); return c; };

test('grass goes on past the near ring, about three times as far, without a gap or a trebled bill', () => {
  for (const name of ['low', 'medium', 'high']) {
    const g = grown(name), near = spots(g).map(([x, z]) => Math.hypot(x - 64, z - 64)), far = spots(g.beyond).map(([x, z]) => Math.hypot(x - 64, z - 64)), R = RINGS[name].R, F = BEYOND[name].R;
    assert.ok(F >= R * 2.9, `${name}: ${R} m, then ${F} m`); assert.ok(Math.max(...near) <= R + 2.5 + 1e-6 && Math.max(...far) <= F + 2.5 + 1e-6 && Math.max(...far) > F - 1);
    assert.ok(Math.min(...far) >= R - 8 - 2.5 - 1e-6, 'none where the near tufts stand at full height');
    // every 6 m wide band out to the edge has clumps in it
    for (let a = R - 6; a < F - 6; a += 6) assert.ok(far.filter((d) => d >= a && d < a + 6).length > 20, `${name}: bare between ${a} and ${a + 6} m`);
    const tris = (m) => m.count * m.geometry.attributes.position.count / 3; assert.ok(tris(g.beyond.mesh) < tris(g.mesh) * 1.6, `${name}: ${tris(g.beyond.mesh)} triangles beyond, ${tris(g.mesh)} near`);
    assert.equal(g.beyond.flowers, null); g.clear(); assert.equal(g.beyond.mesh, null);
    g.q = null; g.setQuality(name); assert.ok(g.mesh && g.beyond.mesh, 'comes back');
  }
});

test('one ring comes up as the other goes down, so a rider never sees a line in the grass', () => {
  const g = grown('medium'), sh = (m) => { const s = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }; m.onBeforeCompile(s); return s; };
  const far = sh(g.beyond.mat), near = sh(g.mat); assert.ok(!near.vertexShader.includes('uIn') && far.vertexShader.includes('clamp((gd - uIn) / 8.0, 0.0, 1.0)'));
  assert.equal(far.uniforms.uIn.value, RINGS.medium.R - 8); assert.notEqual(g.mat.customProgramCacheKey(), g.beyond.mat.customProgramCacheKey());
  const clamp = (v) => Math.min(1, Math.max(0, v)); for (let d = RINGS.medium.R - 10; d < RINGS.medium.R + 4; d += 0.25) assert.ok(clamp((RINGS.medium.R - d) / 6) + clamp((d - far.uniforms.uIn.value) / 8) > 0.6, `at ${d} m`);
});

test('the ring beyond keeps to the same clearings, trails and lakes', () => {
  const trail = { nearest: (x) => (Math.abs(x - 40) < 3.5 ? { dist: Math.abs(x - 40), trail: { width: 1.2, kind: 'mtb' } } : null) };
  const g = grown('medium', meadow({ index: trail, wet: (x, z) => z > 100 })), all = [...spots(g), ...spots(g.beyond)];
  assert.ok(spots(g.beyond).every(([x]) => Math.abs(x - 40) >= 0.6 + 0.6 - 1e-6), 'a clump is wider than a tuft'); assert.ok(all.every(([, z]) => z <= 100 + 1e-6));
  // where the near ring leaves a clearing the far one does too
  const S = RINGS.medium.S, cell = 9 * S, held = new Set(spots(grown('medium', meadow(), null, 64, 64)).map(([x, z]) => Math.floor(x / cell) + ',' + Math.floor(z / cell)));
  const far = spots(grown('medium', meadow(), null, 110, 64).beyond).filter(([x, z]) => Math.hypot(x - 64, z - 64) < 18); assert.ok(far.length > 30);
  const at = far.filter(([x, z]) => held.has(Math.floor(x / cell) + ',' + Math.floor(z / cell))).length / far.length; assert.ok(at > 0.9, `${(at * 100).toFixed(0)}% on grass the near ring has`);
  const G = clumpGeometry(); assert.equal(G.attributes.position.count, CLUMP.BLADES * 3); G.computeBoundingBox(); assert.ok(G.boundingBox.max.y < 0.55 && G.boundingBox.min.y === 0);
});

test('tufts behind the camera are left out; everything a rider can see is there, with room to turn', () => {
  for (const [aspect, fov, most] of [[16 / 9, 62, 0.55], [0.46, 75, 0.4]]) for (const yaw of [0, 1.1, 2.9, -2]) {
    const cam = lookAt(yaw, { aspect, fov }), g = grown('medium', meadow(), cam), whole = grown('medium');
    for (const [some, all] of [[g, whole], [g.beyond, whole.beyond]]) {
      const drawn = new Set(spots(some).map(String)), share = drawn.size / all.mesh.count; assert.ok(share < most && share > 0.1, `${(share * 100).toFixed(0)}% drawn`);
      // turned TURN either way before it is laid out again: still nothing missing on screen
      for (const turn of [0, TURN, -TURN]) { const c = lookAt(yaw + turn, { aspect, fov }), v = new THREE.Vector3(); c.matrixWorldInverse.copy(c.matrixWorld).invert();
        for (const [x, z] of spots(all)) { v.set(x, 100.2, z).project(c); const front = (x - 64) * -c.matrixWorld.elements[8] + (z - 64) * -c.matrixWorld.elements[10] > 0; if (front && v.z < 1 && Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1) assert.ok(drawn.has(String([x, z])), `missing at ${x.toFixed(1)}, ${z.toFixed(1)}`); } }
    }
  }
});

test('turning lays the grass out again, standing still does not; looking straight down draws all round', () => {
  const g = grown('medium', meadow(), lookAt(0)), v0 = g.view; g.update(meadow(), 64, 64, 1e9, lookAt(TURN * 0.8)); assert.equal(g.view, v0);
  g.update(meadow(), 64, 64, 1e9, lookAt(TURN * 1.3)); assert.notEqual(g.view, v0);
  assert.equal(viewOf(lookAt(0, { pitch: -1.45 })), null); const v = viewOf(lookAt(0)); assert.ok(inView(0, -30, 1, v) && !inView(0, 30, 1, v) && inView(0, 0.5, 1, v));
  const down = grown('medium', meadow(), lookAt(0, { pitch: -1.45 })); assert.equal(down.mesh.count, grown('medium').mesh.count);
});

test('the game hands the grass its camera', async () => { const { readFile } = await import('node:fs/promises'); assert.ok((await readFile(new URL('../src/main.js', import.meta.url), 'utf8')).includes('grass.update(world, S.camera.position.x, S.camera.position.z, 2.5 * B, S.camera);')); });

test('phones get a sward too: at least one and a half times the old tufts, for no more flowers and few triangles', () => {
  const g = grown('low'), tris = (m) => m.count * (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3, area = Math.PI * RINGS.low.R ** 2;
  assert.ok(1 / RINGS.low.S ** 2 > 1.5 / 0.66 ** 2 && 1 / BEYOND.low.S ** 2 > 1.5 / 1.2 ** 2);
  const all = tris(g.mesh) + tris(g.beyond.mesh); assert.ok(all < 110000, `${all} triangles all round, a quarter of them in view`); assert.ok(g.mesh.count / area > 1.5, `${(g.mesh.count / area).toFixed(2)} tufts a square metre on green ground`);
});

test('no grass comes up through a bridge or its ramps', () => {
  const deck = { on: (x, z, m) => Math.abs(x - 64) < 1 + m && Math.abs(z - 64) < 3 + m }, g = grown('low', meadow({ bridges: deck })), all = [...spots(g), ...spots(g.beyond)];
  assert.ok(all.length > 300 && all.every(([x, z]) => !deck.on(x, z, 1.4))); assert.ok(spots(grown('low')).some(([x, z]) => deck.on(x, z, 0)), 'there would have been');
});

// ---------- lit, the grass is the colour of the ground it stands on ----------
import { LEAN } from '../src/grass.js';
import { photoAlbedo } from '../src/phototrue.js';
import { meadow as meadowOf } from '../src/groundcover.js';

test('a tuft reflects what the ground under it does (it was drawn at a quarter to a half of that)', () => {
  const L = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2], g = new Grass({ add() {}, remove() {} }); g.q = { R: 32, S: 0.46 };
  for (const rgb of [[60, 84, 40], [94, 122, 60], [130, 160, 84]]) {
    const c = new THREE.Color().setRGB(...rgb.map((v) => v / 255), THREE.SRGBColorSpace), lin = [c.r, c.g, c.b], ground = photoAlbedo(meadowOf(lin)), k = g.buildChunk({ ...fakeWorld(() => 0), coverAt: () => rgb }, 0, 0);
    let sum = 0; for (let i = 0; i < k.n; i++) sum += L([k.col[i * 3], k.col[i * 3 + 1], k.col[i * 3 + 2]]); assert.ok(k.n > 300);
    assert.ok(Math.abs(sum / k.n / L(ground) - 1) < 0.05, `${rgb}: ${(sum / k.n / L(ground)).toFixed(2)} of the ground`); assert.ok(L(ground) > L(meadowOf(lin)) * 1.15, 'which is more than the photo itself: the two are not the same thing');
  }
});

test('on a slope a tuft leans most of the way out from it, so the sun lights both alike; on the flat it stands up', () => {
  const g = new Grass({ add() {}, remove() {} }); g.q = { R: 32, S: 0.46 }; const at = (n) => { const k = g.buildChunk({ ...fakeWorld(() => 0), normal: () => n }, 0, 0), M = k.mat; const o = []; for (let i = 0; i < k.n; i++) { const e = M.slice(i * 16 + 4, i * 16 + 7), l = Math.hypot(...e); o.push(e.map((v) => v / l)); } return o; };
  for (const e of at({ x: 0, y: 1, z: 0 })) assert.ok(e[1] > 0.99999);
  const n = { x: 0.5, y: Math.sqrt(0.75), z: 0 }; for (const e of at(n)) { const tilt = Math.atan2(e[0], e[1]) / (Math.PI / 6); assert.ok(Math.abs(tilt - LEAN) < 0.08 && Math.abs(e[2]) < 1e-5, `${tilt}`); }
});

// ---------- the third ring ----------
import { YONDER } from '../src/grass.js';
test('a third ring of broad tufts carries the grass on past 110 m: no gap, no line, no more triangles than the second', () => {
  for (const name of ['low', 'medium', 'high']) {
    const g = grown(name), y = g.beyond.beyond, d = spots(y).map(([x, z]) => Math.hypot(x - 64, z - 64)), B = BEYOND[name].R, R = YONDER[name].R; assert.equal(y.beyond, null); assert.ok(R > 110 && y.from.value === B - 8);
    assert.ok(Math.min(...d) >= B - 10.5 - 1e-6 && Math.max(...d) <= R + 2.5 + 1e-6); for (let a = B - 4; a < R - 10; a += 10) assert.ok(d.filter((v) => v >= a && v < a + 10).length > 20, `${name}: bare at ${a} m`);
    const tris = (m) => m.count * m.geometry.attributes.position.count / 3; assert.ok(tris(y.mesh) < tris(g.beyond.mesh) * 1.35, `${name}: ${tris(y.mesh)} against ${tris(g.beyond.mesh)}`);
    const clamp = (v) => Math.min(1, Math.max(0, v)); for (let m = B - 10; m < B + 4; m += 0.25) assert.ok(clamp((B - m) / 6) + clamp((m - y.from.value) / 8) > 0.6, `at ${m} m`);
    g.clear(); assert.equal(y.mesh, null);
  }
});
test('far grass is lit once a corner, and by the helmet lamp as well', () => {
  const s = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }; grown('low').beyond.mat.onBeforeCompile(s);
  assert.match(s.vertexShader, /float lampE = lampP\.w \* lampBeam\(lampV, lampD2\)[^;]*;\s*vLit \+= vec3\([^)]*\) \* \(lampE \* lampEye\(lampE\)\)/); assert.match(s.vertexShader, /treeShade\(litP\)/); assert.ok(!s.fragmentShader.includes('#include <lights_fragment_begin>') && s.fragmentShader.includes('* vLit'));
});

// ---------- the painted sward between the blades ----------
import { SOD, SOD_GLSL, paintSod, sodCards, sodTop } from '../src/sod.js';

test('the low grass is painted: blades thinning to their tips, ragged above and below, as bright as the ground on the whole', () => {
  const { W, H, CUT } = SOD, px = paintSod(), full = (y) => { let n = 0; for (let x = 0; x < W; x++) if (px[(y * W + x) * 4 + 3] >= CUT * 255) n++; return n / W; };
  assert.ok(full(10) > 0.9, `closed low down: ${full(10)}`); assert.ok(full(0) > 0.1 && full(0) < 0.6, `no straight lower edge: ${full(0)}`);
  assert.ok(full(Math.round(H * 0.45)) < full(10) && full(Math.round(H * 0.7)) < 0.5 && full(H - 1) < 0.08, 'open towards the tips');
  let sum = 0, n = 0, lo = 0, hi = 0, ln = 0, hn = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = (y * W + x) * 4; if (px[k + 3] < CUT * 255) continue; const l = px[k] / 127.5; sum += l; n++; if (y < H * 0.25) { lo += l; ln++; } else if (y > H * 0.5) { hi += l; hn++; } }
  assert.ok(Math.abs(sum / n - 1) < 0.08, `mean ${sum / n}`); assert.ok(hi / hn > lo / ln * 1.15, 'lighter tips');
  // the strip meets itself: no seam beyond what any two neighbouring columns differ by
  const diff = (a, b) => { let d = 0; for (let y = 0; y < H; y++) d += Math.abs(px[(y * W + a) * 4 + 3] - px[(y * W + b) * 4 + 3]); return d; }; let worst = 0; for (let x = 0; x < W - 1; x++) worst = Math.max(worst, diff(x, x + 1)); assert.ok(diff(W - 1, 0) <= worst);
});

test('from a phone the painted grass still has blades: seen at the size it is drawn there it goes from dark to light, with gaps between its fans', () => {
  const { W, H, CUT } = SOD, px = paintSod(), k = 2, L = []; let gaps = 0, was = false;   // every dot the mean of 2 x 2: a softer copy than the one a phone picks (KEEN) beside the wheel
  for (let y = 0; y < H * 0.5; y += k) for (let x = 0; x < W; x += k) { let l = 0, a = 0; for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) { const q = ((y + j) * W + x + i) * 4; l += px[q] / 127.5; a += px[q + 3] / 255; } if (a / k / k > CUT) L.push(l / k / k); }
  const m = L.reduce((s, v) => s + v, 0) / L.length, sd = Math.sqrt(L.reduce((s, v) => s + (v - m) ** 2, 0) / L.length); assert.ok(sd > 0.2, `${sd}`);
  const y = Math.round(H * 0.4); for (let x = 0; x < W; x++) { const on = px[(y * W + x) * 4 + 3] >= CUT * 255; if (was && !on) gaps++; was = on; } assert.ok(gaps >= SOD.FANS, `${gaps} gaps`);
  assert.ok(SOD.KEEN >= 0.5 && SOD.KEEN <= 1.5 && SOD_GLSL.includes(`-${SOD.KEEN.toFixed(1)} )`)); assert.ok(SOD.WIDE / SOD.SPAN / W * 3 < 0.02, 'and a blade is no wider than two centimetres');
});

test('its cards fall outwards all round, so a tuft is a tuft from the saddle too and not a star of sticks; the same draw call, two triangles each', () => {
  const { pos, at, tint } = sodCards(); assert.equal(pos.length, SOD.CARDS * 18); assert.equal(at.length, pos.length); const ways = [];
  for (let c = 0; c < SOD.CARDS; c++) {
    const v = (i) => pos.slice((c * 6 + i) * 3, (c * 6 + i) * 3 + 3), [a, b, t, , , u] = [0, 1, 2, 3, 4, 5].map(v), foot = [(a[0] + b[0]) / 2, (a[2] + b[2]) / 2], top = [(t[0] + u[0]) / 2, (t[2] + u[2]) / 2], out = Math.hypot(top[0] - foot[0], top[1] - foot[1]);
    ways.push(Math.atan2(top[1] - foot[1], top[0] - foot[0])); assert.ok(Math.abs(Math.hypot(t[0] - u[0], t[2] - u[2]) - SOD.WIDE) < 1e-6 && a[1] === 0 && t[1] > 0.1 && t[1] <= SOD.HIGH * 1.1);
    assert.ok(out > t[1] && out < 3 * t[1], 'lying over, neither flat nor upright'); assert.ok(Math.hypot(...top) > Math.hypot(...foot), 'outwards');
  }
  for (let i = 0; i < ways.length; i++) for (let j = 0; j < i; j++) { const d = Math.abs(ways[i] - ways[j]) % (2 * Math.PI); assert.ok(Math.min(d, 2 * Math.PI - d) > 1.9, 'evenly round the middle'); }
  // looked down on at 25 to 90 degrees, from any side, it fills a good part of the round it stands in (crossed upright cards: a tenth, from above)
  const T = []; for (let i = 0; i < pos.length; i += 9) T.push([0, 3, 6].map((k) => pos.slice(i + k, i + k + 3)));
  for (const down of [25, 45, 90]) for (let yaw = 0; yaw < 6; yaw += 0.7) {
    const e = down * Math.PI / 180, P = T.map((t) => t.map(([x, y, z]) => { const X = x * Math.cos(yaw) - z * Math.sin(yaw), Z = x * Math.sin(yaw) + z * Math.cos(yaw); return [X, y * Math.cos(e) - Z * Math.sin(e)]; })), side = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); let hit = 0, all = 0;
    for (let x = -0.36; x <= 0.36; x += 0.04) for (let z = -0.36; z <= 0.36; z += 0.04) { if (x * x + z * z > 0.13) continue; all++; const p = [x, -z * Math.sin(e)]; if (P.some((t) => { const s = [0, 1, 2].map((k) => side(t[k], t[(k + 1) % 3], p)); return s.every((v) => v >= 0) || s.every((v) => v <= 0); })) hit++; }
    assert.ok(hit / all > 0.5, `${down} degrees down, turned ${yaw.toFixed(1)}: ${hit / all}`);
  }
  assert.ok(SOD.WIDE > RINGS.low.S * 1.5, 'neighbouring tufts run together'); assert.ok(Math.abs(0.3 * tint[0] + 0.59 * tint[1] + 0.11 * tint[2] - 1) < 0.05, 'a hue, not a shade');
  const g = tuftGeometry(), S = g.attributes.sod; let on = 0; for (let i = 0; i < S.count; i++) if (S.getZ(i) > 0.5) on++; assert.equal(on, SOD.CARDS * 6); assert.equal(S.count, g.attributes.position.count);
});

test('a card has no square ends: its grass is low there and grows towards the middle, the same sum in the shader', () => {
  assert.equal(sodTop(1), SOD.END); assert.equal(sodTop(-1), SOD.END); assert.equal(sodTop(0), 1); let was = 0; for (let s = -1; s <= 0; s += 0.05) { const h = sodTop(s); assert.ok(h >= was && Math.abs(h - sodTop(-s)) < 1e-9); was = h; }
  assert.deepEqual([...new Set(sodCards().at.filter((_, i) => i % 3 === 2))].sort(), [1, 3], 'from one end to the other');
  const js = SOD_GLSL.split(';')[0].replace('float st =', 'const st =').replaceAll('clamp(', 'clamp(').replaceAll('abs(', 'Math.abs('), sv = new Function('vSod', 'clamp', `${js}; return sv;`);
  for (const s of [-1, -0.6, -0.1, 0.3, 0.9]) for (const y of [0.1, 0.5, 1]) assert.ok(Math.abs(sv({ y, z: 2 + s }, (v, a, b) => Math.min(b, Math.max(a, v))) - y / sodTop(s)) < 0.01);
});

// the ground from 0 to n x n chunks of 16 m, planted with a quality's own ring
const sown = (name, world, n = 12) => {
  const g = new Grass({ add() {}, remove() {} }), at = []; g.q = { ...RINGS[name] }; let flowers = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const c = g.buildChunk(world, i, j); flowers += c.fn; for (let k = 0; k < c.n; k++) at.push([c.mat[16 * k + 12], c.mat[16 * k + 14], Math.hypot(c.mat[16 * k], c.mat[16 * k + 1], c.mat[16 * k + 2])]); }
  return { at, area: (n * 16) ** 2, flowers };
};
const pathAt = (X, width) => ({ nearest: (x, z, r) => (Math.abs(x - X) < width / 2 + r ? { dist: Math.abs(x - X), trail: { width, kind: 'mtb' } } : null) });

test('clearings are ragged: grass thins and shortens into them, and no square of ground is left out', () => {
  let sum = 0, full = 0, thin = 0, n = 0, jump = 0; for (let x = 0; x < 300; x += 1.3) for (let z = 0; z < 300; z += 1.3) { const v = patchy(x, z); assert.ok(v >= 0 && v <= 1); sum += v; n++; if (v > 0.99) full++; if (v < 0.01) thin++; jump = Math.max(jump, Math.abs(patchy(x + 0.1, z) - v)); }
  assert.ok(full / n > 0.3 && thin / n > 0.02 && thin / n < 0.3, `${full / n} thick, ${thin / n} thin`); assert.ok(jump < 0.25, `thick to thin in ${0.1 / jump} m: narrower than a tuft shows as an edge`);
  // every 4 m square of a meadow holds grass (whole squares used to be bare, in straight rows)
  const { at, area } = sown('medium', fakeWorld(() => 0)), held = new Set(at.map(([x, z]) => Math.floor(x / 4) + ',' + Math.floor(z / 4))); let bare = 0; for (let i = 1; i < 47; i++) for (let j = 1; j < 47; j++) if (!held.has(i + ',' + j)) bare++;
  assert.equal(bare, 0); assert.ok(Math.abs(at.length / area - 2.3) < 0.25, `${at.length / area} tufts a square metre`);
});

test('grass comes right down to a trail on both sides, thickest there and short, and none stands on the dirt', () => {
  for (const name of ['low', 'medium', 'high']) {
    const X = 96, W = 1.4, { at } = sown(name, { ...fakeWorld(() => 0), index: pathAt(X, W) }), long = 12 * 16;
    const band = (a, b, side) => at.filter(([x]) => { const o = (x - X) * side; return o >= W / 2 + a && o < W / 2 + b; }), per = (l, a, b) => l.length / long / (b - a);
    assert.equal(at.filter(([x]) => Math.abs(x - X) < W / 2 + VERGE.GAP - 1e-6).length, 0, 'on the dirt');
    for (const side of [-1, 1]) {
      const edge = band(VERGE.GAP, VERGE.FROM, side), out = band(5, 25, side), size = (l) => l.reduce((a, t) => a + t[2], 0) / l.length;
      assert.ok(per(edge, VERGE.GAP, VERGE.FROM) > 1.2 * per(out, 5, 25), `${name}: ${per(edge, VERGE.GAP, VERGE.FROM)} by the dirt, ${per(out, 5, 25)} out in the open`);
      assert.ok(size(edge) < 0.85 * size(out) && size(edge) > 0.5 * size(out), `${name}: ${size(edge)} by the dirt, ${size(out)} out`);
    }
  }
});

test('how grass stands by a trail: full at the dirt whatever the clearings say, their own way outside', () => {
  const at = standing(0, VERGE.GAP, 0.5), out = standing(0, 9, 0.5), thick = standing(1, 9, 0.5);
  assert.deepEqual(at, { verge: 0, full: 1, share: 1 }); assert.equal(out.verge, 1); assert.ok(Math.abs(out.share - PATCHY.THIN * 0.5) < 1e-9); assert.ok(Math.abs(thick.share - 0.5) < 1e-9);
  assert.equal(standing(1, 9).share, 1, 'a ring with no share of its own plants every site');
  let was = 1; for (let o = VERGE.GAP; o < 4; o += 0.05) { const v = standing(0.2, o, 0.5).share; assert.ok(v <= was + 1e-9 && was - v < 0.06, `no line in the grass at ${o} m`); was = v; }
});

test('a trail cut into a hillside keeps grass on its banks; ground that is steep of itself stays rock', () => {
  const X = 48, slope = (k) => ({ ...fakeWorld(() => 0), index: pathAt(X, 1.4), normal: (x) => ({ x: 0.7, y: Math.abs(x - X) < 2 ? 0.7 : 0.95, z: 0 }), ground: (x) => 100 + (x - X) * k });
  const near = (w) => sown('low', w, 6).at.filter(([x]) => Math.abs(x - X) < 2).length;
  assert.ok(near(slope(0.3)) > 200, `${near(slope(0.3))} on the banks`); assert.equal(near(slope(1.2)), 0, 'a cliff');
});

test('flowers are as many as they were on every setting', () => {
  for (const [name, want] of [['low', 0.124], ['medium', 0.205], ['high', 0.289]]) { const { flowers, area } = sown(name, fakeWorld(() => 0), 20); assert.ok(Math.abs(flowers / area / want - 1) < 0.12, `${name}: ${(flowers / area).toFixed(3)} a square metre, ${want} before`); }
});

test('grass takes the colour of the ground under it as soon as that is known, not the whole tile\'s for good', () => {
  // the tile is green on the whole (woods and fields); the hill you ride is cleared and brown. Its photo comes first, its ground's colours later
  const brown = [128, 118, 92]; let here; const world = { ...fakeWorld(() => 0), tintAt: () => [84, 118, 58], coverAt: () => here, terrain: { has: () => true } };
  const g = new Grass({ add() {}, remove() {} }); g.setQuality('low'); const lay = () => { for (let i = 0; i < 400; i++) g.update(world, 8, 8, 50); };
  const mean = (r) => { let R = 0, G = 0; for (const c of r.chunks.values()) for (let i = 0; i < c.n; i++) { R += c.col[i * 3]; G += c.col[i * 3 + 1]; } return R / G; }, rings = [g, g.beyond, g.beyond.beyond];
  lay(); const before = rings.map(mean); here = brown; lay(); const after = rings.map(mean);
  const fresh = new Grass({ add() {}, remove() {} }); fresh.setQuality('low'); for (let i = 0; i < 400; i++) fresh.update(world, 8, 8, 50); const right = [fresh, fresh.beyond, fresh.beyond.beyond].map(mean);
  rings.forEach((_, i) => { assert.ok(before[i] < 0.95, `ring ${i} was green: ${before[i]}`); assert.ok(Math.abs(after[i] - right[i]) < 1e-9, `ring ${i}: ${after[i]}, planted now it is ${right[i]}`); assert.ok(after[i] > before[i] + 0.1); });
  // and once it is known, nothing is laid again
  let built = 0; const make = Grass.prototype.planting; Grass.prototype.planting = function (...a) { built++; return make.apply(this, a); }; lay(); Grass.prototype.planting = make; assert.equal(built, 0);
});

test('a tile that is woods all over: its ground has the green of its own crowns, never black, and grass grows along the trail there, as green as the ground', () => {
  const W = 256, px = new Uint8ClampedArray(W * W * 4), crowns = [[52, 74, 38], [40, 62, 34]]; for (let i = 0; i < W * W; i++) px.set([...crowns[(i ^ (i >> 8)) & 1], 255], i * 4);
  const g = coverGrid(px, W, W); let n = 0; for (let i = 0; i < g.length; i += 3) { for (let a = 0; a < 3; a++) assert.ok(g[i + a] >= crowns[1][a] - 1 && g[i + a] <= crowns[0][a] + 1, `${g[i + a]}`); n++; } assert.equal(n, COVER_G * COVER_G);
  // a trail through it, 2 m wide along z = 40
  const own = [46, 68, 36], w = { ...fakeWorld(() => 1), tintAt: () => null, coverAt: () => own }; w.index = { nearest: (x, z, r) => (Math.abs(z - 40) < r ? { dist: Math.abs(z - 40), trail: { width: 2, kind: 'mtb' } } : null) };
  const grass = (over) => { const G = new Grass({ add() {}, remove() {} }); G.q = { R: 16, S: 0.36, open: 1 }; return G.buildChunk({ ...w, ...over }, 1, 2); }, near = (k, a, b) => { let s = 0; for (let i = 0; i < k.n; i++) { const d = Math.abs(k.mat[i * 16 + 14] - 40) - 1; if (d >= a && d < b) s++; } return s / (b - a); };
  const lit = grass(), dark = near(lit, 5, 7); assert.ok(near(lit, 0.5, 2) > dark * 1.8 && dark > 0, `${near(lit, 0.5, 2)} by the trail, ${dark} under the trees`); assert.equal(grass({ coverAt: () => [0, 0, 0] }).n, 0, 'black ground is no ground to grow on');
  // whatever the open land is like whose colour the photo gives for it
  const green = (k) => { let r = 0, v = 0, m = 0; for (let i = 0; i < k.n; i++) if (Math.abs(k.mat[i * 16 + 14] - 40) < 2.4) { r += k.col[i * 3]; v += k.col[i * 3 + 1]; m++; } assert.ok(m > 20); return v / r; }, tan = { coverAt: () => [110, 107, 75] }, wood = green(grass(tan)), open = green(grass({ ...tan, canopyAt: () => 0 }));
  assert.ok(wood > 1.1 && wood > open * 1.15, `${wood} in the woods, ${open} in the open`);
});
import { stubbleAt } from '../src/grass.js';
import { SNOW as DEEP } from '../src/winter.js';
test('out of deep snow single dry stalks stick out, in drifts of them, and no tussock lies on it; as many as the share says', () => {
  const G = new Grass(new THREE.Scene()), shade = (m) => { const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }; m.onBeforeCompile(sh); return sh.vertexShader; }, near = shade(G.mat), far = shade(G.beyond.mat);
  assert.ok(near.includes('if (sod.z > 0.5) transformed *= 1.0 - wetP.w;') && !far.includes('sod.z')); for (const v of [near, far]) { const k = v.match(/< ([\d.]+) \* smoothstep\(0\.35, 0\.85, 0\.5 \+ 0\.25 \* \(sin\(instanceMatrix\[3\]\.x \* 0\.31 \+ 1\.7 \* sin\(instanceMatrix\[3\]\.z \* 0\.17\)\)/); assert.ok(k); assert.ok(Math.abs(Number(k[1]) - DEEP.GRASS.KEEP * 2) < 1e-3); }
  let s = 0, n = 0, none = 0, top = 0; for (let x = -900; x < 900; x += 3.7) for (let z = -900; z < 900; z += 4.1) { const k = stubbleAt(x, z); assert.ok(k >= 0 && k <= DEEP.GRASS.KEEP * 2 + 1e-9); s += k; n++; if (k < 0.02) none++; top = Math.max(top, k); } assert.ok(Math.abs(s / n / DEEP.GRASS.KEEP - 0.85) < 0.25, `${s / n} of ${DEEP.GRASS.KEEP}`); assert.ok(none / n > 0.15 && none / n < 0.5, `${none / n}`); assert.ok(top > DEEP.GRASS.KEEP * 1.9);
});
