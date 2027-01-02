// Trail dirt in the colour of the ground it is cut into (src/soil.js), ground that gives way to what lies on it
// (world.js SINK), and typefaces served with the game.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import * as THREE from '../vendor/three.module.min.js';
import { SOIL, SOIL_U, EASE, PATCH, FOREST_ROAD, soilSum, dirtTint, patchTint, roadTint, redRock, redStone, easeSoil } from '../src/soil.js';
import { srgbToLinear } from '../src/phototrue.js';
import { World, groundMaterial, trailMaterial, jumpMaterial, sinkAt, SINK, TRAIL_GRAIN, TRAIL_EDGE, TURF_U } from '../src/world.js';
import { paintSward, SWARD } from '../src/sward-paint.js';
import { COVER_MAP, MEADOW, earthHue } from '../src/groundcover.js';

globalThis.document ||= { createElement: () => ({ getContext: () => ({ createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {} }) }) };
const grid = (...parts) => Uint8Array.from(parts.flatMap(([c, n]) => Array.from({ length: n }, () => c).flat()));
const lum = ([r, g, b]) => 0.3 * r + 0.59 * g + 0.11 * b, dirt = (k) => k.map((v, i) => v * SOIL.REF[i]);
const RED = [178, 104, 72], TAN = [186, 168, 136], GRASS = [96, 122, 62], WATER = [40, 60, 90];

test('red earth makes red trails, pale ground pale ones, and a green valley keeps the loam brown', () => {
  assert.ok(Math.abs(srgbToLinear(0x5c / 255) - SOIL.REF[0]) < 1e-3 && Math.abs(srgbToLinear(0x46 / 255) - SOIL.REF[1]) < 1e-3 && Math.abs(srgbToLinear(0x33 / 255) - SOIL.REF[2]) < 1e-3, 'REF is the trail colour');
  const red = dirt(dirtTint([soilSum(grid([RED, 3000], [GRASS, 3000]), 1)])), tan = dirt(dirtTint([soilSum(grid([TAN, 6000]), 1)]));
  assert.ok(red[0] / red[1] > SOIL.REF[0] / SOIL.REF[1] * 1.15, `redder than loam: ${red}`); assert.ok(red[0] > red[1] && red[1] > red[2]);
  assert.ok(lum(tan) > lum(SOIL.REF) * 1.5, 'lighter on pale ground'); assert.ok(lum(tan) <= SOIL.LUM[1] + 1e-9);
  assert.ok(tan[0] > tan[1] && tan[1] > tan[2], 'still brown, not grey or green');
  for (const c of [GRASS, WATER]) assert.deepEqual(dirtTint([soilSum(grid([c, 5000]), 1)]).map((v) => Math.round(v * 1e6) / 1e6), [1, 1, 1]);
  assert.deepEqual(dirtTint([]), [1, 1, 1]);
});

test('a few bare spots move the colour a little, not all the way; tiles add up by how much ground they show', () => {
  const at = (n) => lum(dirt(dirtTint([soilSum(grid([TAN, n], [GRASS, 10000 - n]), 1)])));
  let last = 0; for (const n of [100, 400, 800, 1200, 1600]) { const l = at(n); assert.ok(l >= last - 1e-12, `${n}: ${l}`); last = l; }
  assert.ok(at(100) < lum(SOIL.REF) * 1.001 && at(1600) > lum(SOIL.REF) * 1.5);
  const a = grid([RED, 500], [GRASS, 100]), b = grid([TAN, 900]), both = Uint8Array.from([...a, ...b]);
  dirtTint([soilSum(a, 1), soilSum(b, 1)]).forEach((v, i) => assert.ok(Math.abs(v - dirtTint([soilSum(both, 1)])[i]) < 1e-9));
});

test('the colour eases as you travel (the same at any frame rate), and trails, jumps and dust read one array', () => {
  const run = (hz) => { const u = new Float32Array([1, 1, 1]); for (let i = 0; i < hz * EASE; i++) easeSoil([2, 2, 2], 1 / hz, u); return u[0]; };
  assert.ok(Math.abs(run(30) - run(120)) < 1e-3); assert.ok(Math.abs(run(60) - (2 - Math.exp(-1))) < 1e-3);
  for (const m of [trailMaterial(), jumpMaterial()]) { const L = THREE.ShaderLib.lambert, sh = { uniforms: {}, vertexShader: L.vertexShader, fragmentShader: L.fragmentShader }; m.onBeforeCompile(sh); assert.equal(sh.uniforms.soilK, SOIL_U); assert.ok(sh.fragmentShader.includes('diffuseColor.rgb *= soilK;')); }
  assert.ok(SOIL_U.value instanceof Float32Array);
});

// the depth the GPU compares, for a point d metres away along a line of sight, and for ground there (the shader's sum)
const cam = new THREE.PerspectiveCamera(60, 1.8, 0.1, 60000); cam.updateProjectionMatrix();
const P = cam.projectionMatrix.elements, depth = (d) => (P[10] * -d + P[14]) / d;
const ground = (d) => (P[10] * -d + P[14] - P[14] * sinkAt(d) / (d + sinkAt(d))) / d;
test('ground gives way to a trail a triangle covers by 15 cm, from every camera, and still hides what is behind a crest', () => {
  for (let d = 0.5; d < 400; d *= 1.3) assert.ok(Math.abs(ground(d) - depth(d + sinkAt(d))) < 1e-9, 'as if it lay sinkAt further away');
  for (const eye of [1.7, 2.4, 3.4]) for (let x = 2; x <= 45; x += 1) {
    // looking from eye metres up at the trail x metres ahead; a sheet of ground 0.15 m above it is met this much sooner
    const d = Math.hypot(x, eye), before = d * 0.15 / eye; if (before > d * 0.5) continue;
    if (x <= 25) assert.ok(ground(d - before) > depth(d), `eye ${eye} m, ${x} m ahead: sheet ${before.toFixed(2)} m nearer`);
  }
  for (let d = 5; d < 3000; d *= 1.5) assert.ok(ground(d) < depth(d + SINK.MAX + 1), `a crest ${d.toFixed()} m away hides what is 5 m behind it`);
  const L = THREE.ShaderLib.lambert, sh = { uniforms: {}, vertexShader: L.vertexShader, fragmentShader: L.fragmentShader }; groundMaterial(null).onBeforeCompile(sh);
  assert.ok(sh.vertexShader.indexOf('gl_Position.z -= projectionMatrix[3][2]') > sh.vertexShader.indexOf('#include <project_vertex>')); assert.ok(!/gl_FragDepth|discard/.test(sh.fragmentShader.replace(/#include <[^>]+>/g, '')), 'the GPU may still test depth first');
});

test('both typefaces ship with the game: every file is there, no font server is asked, every use has a fallback', () => {
  const root = new URL('../', import.meta.url), html = readFileSync(new URL('index.html', root), 'utf8'), css = readFileSync(new URL('vendor/fonts/fonts.css', root), 'utf8');
  assert.ok(!/fonts\.(googleapis|gstatic)\.com/.test(html)); assert.ok(html.includes('href="vendor/fonts/fonts.css"'));
  const files = [...css.matchAll(/url\(([^)]+)\)/g)].map((m) => m[1]); assert.equal(files.length, 8);
  for (const f of files) { assert.ok(existsSync(new URL(`vendor/fonts/${f}`, root)), f); assert.equal(readFileSync(new URL(`vendor/fonts/${f}`, root)).subarray(0, 4).toString(), 'wOF2'); }
  assert.ok(!/"Barlow Condensed"\s*[;}]/.test(html) && !/px Inter\s*[;}]/.test(html), 'a fallback after each');
});

test('trail grain: the painted earth keeps the dirt\'s own colour on average, and the ridden line is smoother than the rest', () => {
  const N = 128, px = paintSward(N, 600, 40), G = [], A = []; for (let i = 0; i < N * N; i++) { G.push(px[i * 4 + 1] / 255); A.push(px[i * 4 + 3] / 255); }
  const lum = TRAIL_GRAIN.STONE[0] * 0.3 + TRAIL_GRAIN.STONE[1] * 0.59 + TRAIL_GRAIN.STONE[2] * 0.11;
  // the shader's sum for one grey dirt colour of 1, the two looks taken at unrelated spots
  const look = (line) => { let s = 0, s2 = 0, n = 0; for (let i = 0; i < G.length; i += 3) { const j = (i * 7919 + 13) % G.length, loose = 1 - TRAIL_GRAIN.PACKED * line, deep = 1 - TRAIL_GRAIN.SUNK * line, gv = Math.max(A[i] * loose, A[j] * 0.7 * deep), v = (1 + (lum - 1) * gv * 0.6) * (1 + TRAIL_GRAIN.K * (loose * (G[i] - 0.5) + deep * (G[j] - 0.5))); s += v; s2 += v * v; n++; } const m = s / n; return { m, sd: Math.sqrt(s2 / n - m * m) }; };
  const off = look(0), on = look(1);
  assert.ok(Math.abs(off.m - 1) < 0.08 && Math.abs(on.m - 1) < 0.05, `mean ${off.m.toFixed(3)} beside the line, ${on.m.toFixed(3)} on it`);
  assert.ok(off.sd > 0.08 && on.sd < off.sd * 0.78, `rougher beside the line (${off.sd.toFixed(3)}) than on it (${on.sd.toFixed(3)})`);
  assert.ok(TRAIL_GRAIN.SUNK > 0.6 && TRAIL_GRAIN.PACKED < 0.4, 'on the line the big lumps are ridden in, its own fine grain is still there');
  const L = THREE.ShaderLib.lambert, sh = { uniforms: {}, vertexShader: L.vertexShader, fragmentShader: L.fragmentShader }; trailMaterial().onBeforeCompile(sh);
  assert.ok(sh.uniforms.swardMap.value.isTexture); assert.equal(sh.fragmentShader.split('texture2D(swardMap').length - 1, 2, 'two look-ups, no more');
  assert.ok(sh.fragmentShader.includes(`vTg * ${(1 / SWARD.M).toFixed(4)}`), 'at its true size: a tile is SWARD.M metres');
  // the sun is painted in it, so nothing may turn it: laid as the land lies, not along the trail
  assert.ok(sh.vertexShader.includes('vTg = (modelMatrix * vec4(transformed, 1.0)).xz')); const J = { uniforms: {}, vertexShader: L.vertexShader, fragmentShader: L.fragmentShader }; jumpMaterial().onBeforeCompile(J);
  for (const s of [sh.fragmentShader, J.fragmentShader, COVER_MAP]) for (const m of s.matchAll(/texture2D\(swardMap, ([^)]*)/g)) assert.ok(!/mat2/.test(m[1]), m[0]);
});

// the trail's edge up close (trailMaterial): blades reach in over the dirt, but the trail stays as wide as it is ridden
test('grass blades cross the edge of the trail, which stays as wide as before; a desert trail ends softly with no lip', () => {
  const { px, n } = (() => { const r = paintSward(), d = r.data || r; return { px: d, n: Math.round(Math.sqrt(d.length / 4)) }; })(), hw = 0.8, E = TRAIL_EDGE;
  const reach = (r, g, turfy) => ((r / 255 - 0.45) * E.BLADE * (0.4 + 0.6 * turfy) * Math.min(1, 0.8 / hw) + (g / 255 - 0.5) * 0.12) * hw;   // metres
  for (const turfy of [1, 0]) {
    let sum = 0, over = 0, far = 0; for (let i = 0; i < n * n; i++) { const m = reach(px[i * 4], px[i * 4 + 1], turfy); sum += m; if (m > 0.06) over++; far = Math.max(far, Math.abs(m)); }
    assert.ok(Math.abs(sum / (n * n)) < 0.05 * hw + 0.02, `the edge moved by ${(sum / (n * n)).toFixed(3)} m`); assert.ok(far < 0.36 * hw + 0.1, `a blade reaches ${far.toFixed(2)} m`);
    if (turfy) assert.ok(over / (n * n) > 0.08 && over / (n * n) < 0.6, `blades cover ${(over / (n * n)).toFixed(2)} of the rim`);
  }
  assert.ok(E.CRISP < E.WIDE / 2, 'sharper near you than far off');
  assert.ok(E.DRY > 0.7 && E.DRY < 0.88, 'dust, yet dark enough beside the ground to follow');
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }; trailMaterial().onBeforeCompile(sh);
  assert.equal(sh.uniforms.turfy, TURF_U); assert.match(sh.fragmentShader, /uniform float turfy/); assert.ok(!/undefined|NaN/.test(sh.fragmentShader));
  assert.match(sh.fragmentShader, new RegExp(`${E.LIP.toFixed(2)} \\* turfy \\* near`), 'no lip where there is no turf'); assert.ok(sh.fragmentShader.includes(`mix(${E.DRY.toFixed(2)}, 1.0, turfy)`), 'only where it is dry');
});

test('no mustard trails: the less red the dirt, the greyer it is; red country keeps its depth', () => {
  const own = (c, dry = 0) => dirt(dirtTint([soilSum(grid([c, 6000]), 1)], dry));
  for (const c of [[170, 140, 74], [150, 120, 60], [186, 150, 90], TAN, RED]) for (const dry of [0, 1]) { const [r, g, b] = own(c, dry), most = SOIL.TAN[0] + Math.max(0, r / g - SOIL.LOAM) * SOIL.TAN[1]; assert.ok(g / b < most + 1e-6, `${c}: green over blue ${(g / b).toFixed(2)}`); }
  // (a yellow photo: capped; Moab's red: as deep as the photo has it, within the share it is taken over by)
  const y = own([170, 140, 74]); assert.ok(y[1] / y[2] < 2.6, (y[1] / y[2]).toFixed(2)); const r = own(RED); assert.ok(r[0] / r[2] > 3, (r[0] / r[2]).toFixed(2));
});

test('red rock country: only where the earth in the photos is truly red and the country dry; then dirt, ground and stones go red, each as light as it was', () => {
  // the open ground's sums as the game reads them from the photos round each park (Dec 2026): [r g b weight | earth's | cells]
  const at = { sedona: [6448, 4878, 2658, 39646, 4453, 3069, 1612, 25666, 49158], moab: [13812, 10673, 6406, 36871, 9768, 7047, 4154, 22824, 49158], fruita: [10666, 9892, 6524, 31839, 1184, 1002, 650, 2934, 43696], angelfire: [6719, 5742, 2592, 36624, 2629, 2046, 894, 12192, 49158], bend: [3337, 3129, 2034, 20871, 450, 354, 229, 2405, 49158] };
  const red = (k, dry) => redRock([at[k]], dry); assert.ok(red('sedona', 1) > 0.95 && red('moab', 1) > 0.5, `${red('sedona', 1)} ${red('moab', 1)}`);
  for (const k of ['fruita', 'angelfire', 'bend']) assert.equal(red(k, 1), 0, `${k} is tan`); assert.equal(red('sedona', 0), 0, 'red clay in green country keeps its own way (RICH)'); assert.equal(redRock([], 1), 0);
  const d = dirt(dirtTint([at.sedona], 1)), t = dirt(dirtTint([at.fruita], 1)); assert.ok(d[0] / d[1] > 2.2 && d[0] / d[1] < 3.2, `iron red: ${(d[0] / d[1]).toFixed(2)}`); assert.ok(t[0] / t[1] < 1.7);
  assert.ok(lum(d) >= SOIL.LUM[0] && lum(d) <= SOIL.DRY.LIGHT);
  assert.deepEqual(earthHue(0), MEADOW.SOIL.HUE); for (const r of [0, 0.5, 1]) { const h = earthHue(r); assert.ok(Math.abs(lum(h) - 1) < 0.04, `hue ${r} keeps the brightness: ${lum(h)}`); } assert.ok(earthHue(1)[0] / earthHue(1)[1] > 2.5);
  const lin = (c) => c.map((v) => srgbToLinear(v / 255)), s = [128, 99, 71], r = redStone(s, 1); assert.ok(Math.abs(lum(lin(r)) - lum(lin(s))) < 0.004 && lin(r)[0] / lin(r)[1] > 2); assert.equal(redStone(s, 0), s); assert.equal(redStone(null, 0.2), null); { const p = redStone(null, 1); assert.ok(lin(p)[0] / lin(p)[1] > 2, "a stone in Sedona is red before the photo is in"); }
});

// stretch by stretch: src/soil.js patchTint, World.tintWay and tintJumps
const GRAVEL = [186, 184, 176], TURF = [88, 112, 58], K1 = [1, 1, 1];
test('a trail over pale gravel is pale and greyer, over turf, in the woods and on red rock it stays as it is', () => {
  const g = patchTint(GRAVEL, K1), d = dirt(g); assert.ok(lum(d) > lum(SOIL.REF) * 1.7 && lum(d) <= PATCH.LIGHT + 1e-9, `${lum(d)}`); assert.ok(d[0] / d[2] < SOIL.REF[0] / SOIL.REF[2] * 0.75, 'greyer'); assert.ok(d[0] > d[1] && d[1] > d[2], 'still earth');
  for (const c of [TURF, [30, 40, 28], WATER]) assert.deepEqual(patchTint(c, K1), [1, 1, 1], `${c}`); assert.deepEqual(patchTint(GRAVEL, K1, 1), [1, 1, 1]); assert.deepEqual(patchTint(GRAVEL, K1, 0, 1), [1, 1, 1]);
  const some = patchTint([188, 192, 172], K1), dark = patchTint([92, 72, 50], [2.2, 2.2, 2.2]); assert.ok(lum(dirt(some)) > lum(SOIL.REF) * 1.3, 'gravel with a little grass in it is still gravel'); assert.ok(lum(dirt(dark)) < lum(SOIL.REF) && dark[0] >= PATCH.LEAST * 0.8, 'a dark bank in pale country is darker');
  // told against the dirt round about: where all of it is pale already there is little to add
  const pale = [2.8, 2.9, 3.2], there = lum(dirt(patchTint(GRAVEL, pale)).map((v, i) => v * pale[i])); assert.ok(lum(patchTint(GRAVEL, pale)) < lum(g) * 0.6 && there <= PATCH.LIGHT * 1.02, `${there}`);
});
test('a forest road is paler than a trail there, never white, and lies as the patch has it', () => {
  const road = [0.266, 0.198, 0.133], path = [0.184, 0.117, 0.068], on = (b, t, k) => lum(b.map((v, i) => v * k[i] * t[i]));
  for (const k of [K1, [0.88, 1.2, 1.54], [1.9, 1.95, 2.1]]) for (const c of [GRAVEL, TURF, [92, 72, 50]]) for (const base of [road, path]) {
    const p = patchTint(c, k), t = roadTint(p, base, k), trail = lum(SOIL.REF.map((v, i) => v * k[i] * p[i])), whole = lum(SOIL.REF.map((v, i) => v * k[i])), is = on(base, t, k), top = Math.max(FOREST_ROAD.TOP, whole * FOREST_ROAD.OVER);
    assert.ok(Math.abs(is - Math.min(trail * FOREST_ROAD.PACK, top)) < 1e-9, `${c} ${is}`); assert.ok(is < 0.2, `no white road: ${is}`); assert.ok(Math.abs(t[0] / t[2] - p[0] / p[2]) < 1e-9, 'its hue is the patch\'s');
  }
  assert.ok(on(road, roadTint([1, 1, 1], road, K1), K1) > lum(SOIL.REF) * 1.5, 'in brown country a road is still told from a trail');
  // laid twice it is the same
  const w = Object.create(World.prototype), n = 5, P = [], T = [], C = [], W = []; w.canopyAt = () => 0; w.coverAt = () => GRAVEL; w.soilWant = { k: [0.88, 1.2, 1.54], red: 0 };
  for (let q = 0; q < 12; q++) for (const s of [-2, -1.5, 0, 1.5, 2]) { P.push(s, 0, q * 4); T.push(s, q * 4, 1.5); C.push(...road, 0.9); W.push(0, 0.5); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('trl', new THREE.Float32BufferAttribute(T, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 4)); g.setAttribute('way', new THREE.Float32BufferAttribute(W, 2)); g.userData.across = n;
  w.layWay(g); const A = g.attributes.color.array, L = () => lum([0, 1, 2].map((i) => A[i] * w.soilWant.k[i])), was = L(); assert.ok(Math.abs(was - FOREST_ROAD.TOP) < 0.01, `${was}`); w.layWay(g); assert.ok(Math.abs(L() - was) < 1e-5);
});
test('along a trail it comes over metres, the same right across, and laying it twice changes nothing', () => {
  const w = Object.create(World.prototype), n = 5, m = 60, P = [], T = [], C = [], W = []; w.canopyAt = () => 0; w.coverAt = (x, z) => (z > 100 ? GRAVEL : TURF); w.soilWant = { k: K1, red: 0 };
  for (let q = 0; q < m; q++) for (const s of [-1.5, -1, 0, 1, 1.5]) { P.push(s, 0, q * 4); T.push(s, q * 4, 1); C.push(0.1, 0.06, 0.03, 0.9); W.push(0, 0.5); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('trl', new THREE.Float32BufferAttribute(T, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 4)); g.setAttribute('way', new THREE.Float32BufferAttribute(W, 2)); g.userData.across = n;
  w.layWay(g); const A = g.attributes.color.array, red = (q, k = 0) => A[(q * n + k) * 4], was = A.slice(); assert.ok(Math.abs(red(0) - 0.1) < 1e-4 && red(m - 1) > 0.15); for (let q = 1; q < m; q++) { assert.ok(red(q) >= red(q - 1) - 1e-6 && red(q) - red(q - 1) < 0.04, `row ${q}`); for (let k = 1; k < n; k++) assert.equal(red(q, k), red(q)); } for (let i = 3; i < A.length; i += 4) assert.ok(Math.abs(A[i] - 0.9) < 1e-6, 'as solid as it was');
  w.layWay(g); A.forEach((v, i) => assert.ok(Math.abs(v - was[i]) < 1e-5));
  // not known yet what the dirt round about is like: it waits its turn
  w.soilWant = null; w.layWay(g); assert.ok(w.toTint.has(g)); w.toTint.clear();
  // a jump on the gravel is pale too, one on the turf is not
  w.soilWant = { k: K1, red: 0 }; const j = new THREE.BufferGeometry(), f = (z) => ({ x: 0, z, dx: 0, dz: 1, halfW: 1.4 }); j.setAttribute('color', new THREE.BufferAttribute(new Float32Array(16), 4)); j.setAttribute('ride', new THREE.BufferAttribute(new Float32Array(12), 3)); j.userData.turf = [[f(20), 2], [f(180), 2]]; w.growTurf(j); const a = j.attributes.color.array; assert.equal(a[3], 1); assert.ok(a[11] > 1.5 && a[11] === a[15]);
  assert.match(jumpMaterial().customProgramCacheKey(), /jump26/);
});

test('the earth of a region: known where people ride, plausible anywhere, and one box at a time', async () => {
  const { EARTHS, PLAIN, earthOf, earthAlbedo } = await import('../src/earths.js'), { readdirSync, readFileSync } = await import('node:fs'), lin = (c) => c.map((v) => srgbToLinear(v / 255)), warm = (c) => { const l = lin(c); return l[0] / l[1]; };
  for (const [s, n, w, e, c, what] of EARTHS) { assert.ok(s < n && w < e && s >= -90 && n <= 90 && w >= -180 && e <= 180, what); if (c) assert.ok(c[0] > c[1] && c[1] > c[2] && c[0] < 175 && c[2] > 50, what); }
  const dir = new URL('../data/trails/', import.meta.url); let boxed = 0, n = 0; for (const f of readdirSync(dir).filter((q) => q.endsWith('.json'))) { const o = JSON.parse(readFileSync(new URL(f, dir), 'utf8')); if (!Number.isFinite(o.lat)) continue; n++; if (EARTHS.some(([s, m, w, e]) => o.lat >= s && o.lat <= m && o.lon >= w && o.lon <= e)) boxed++; } assert.ok(n > 35 && boxed === n, `${boxed} of ${n}`);
  assert.equal(earthOf(38.57, -109.55), null, 'Moab has its own red'); assert.ok(warm(earthOf(35.3, -82.7)) > warm(earthOf(50.1, -122.95)) + 0.3, 'Pisgah is redder than Whistler'); assert.ok(lin(earthOf(37.65, -119.03))[1] > lin(earthOf(50.1, -122.95))[1] * 1.7, 'pumice is pale'); assert.ok(warm(earthOf(-25, 134)) > 2, 'red centre'); assert.ok(lin(earthOf(35.91, 138.2))[1] < lin(earthOf(47, 11))[1] && warm(earthOf(42.55, 1.49)) < warm(earthOf(40, -3)), 'Japan is darker than the Alps, the Pyrenees less red than Spain');
  assert.deepEqual(earthOf(60, 90, 0), PLAIN.WET); assert.deepEqual(earthOf(45, 90, 1), PLAIN.DRY); assert.deepEqual(earthOf(0, 20, 0), PLAIN.WARM);
  const a = earthAlbedo([108, 93, 74]), l = lin([108, 93, 74]); assert.ok(a[0] / a[1] < l[0] / l[1] && a[1] / a[2] < l[1] / l[2], 'the tone curve deepens browns: the albedo is greyer');
});

test('dirt goes by the known earth, the photo moves it a little, and its lightness still goes by the photo', async () => {
  const { earthOf, earthAlbedo } = await import('../src/earths.js'), whistler = earthOf(50.1, -122.95), pisgah = earthOf(35.3, -82.7), hue = (c) => [c[0] / c[1], c[1] / c[2]], none = [];
  for (const e of [whistler, pisgah]) { const d = dirt(dirtTint(none, 0, 0, e)), w = earthAlbedo(e); hue(d).forEach((v, i) => assert.ok(Math.abs(v / hue(w)[i] - 1) < 1e-6)); assert.ok(lum(d) > lum(SOIL.REF) * SOIL.KNOWN.LIGHT[0] - 1e-9 && lum(d) < lum(SOIL.REF) * SOIL.KNOWN.LIGHT[1] + 1e-9); }
  const red = [soilSum(grid([RED, 6000]), 1)], tan = [soilSum(grid([TAN, 6000]), 1)], r = hue(dirt(dirtTint(red, 0, 0, whistler)))[0], own = hue(earthAlbedo(whistler))[0]; assert.ok(r > own * 1.02 && r <= own * (1 + SOIL.KNOWN.OFF) + 1e-6, `${r} against ${own}`);
  assert.ok(lum(dirt(dirtTint(tan, 1, 0, whistler))) > lum(dirt(dirtTint(tan, 0, 0, whistler))) * 1.2, 'dry country is paler'); assert.deepEqual(dirtTint(red, 0, 0, null), dirtTint(red), 'without one as it was');
});

test('gravel, silt and road edges are of the dirt there: neutral at home, never green over grey earth', async () => {
  const { ofSoil, ofSoilAt } = await import('../src/soil.js'), { earthOf } = await import('../src/earths.js'), read = (f) => readFileSync(new URL(`../src/${f}.js`, import.meta.url), 'utf8');
  for (const [light, pure, was] of [[0.152, 0.85, [0.21, 0.135, 0.085]], [0.202, 0.55, [0.25, 0.19, 0.135]], [0.096, 0.55, [0.12, 0.09, 0.062]]]) {
    ofSoilAt(light, pure, [1, 1, 1]).forEach((v, i) => assert.ok(Math.abs(v / was[i] - 1) < 0.12, `${v} was ${was[i]}`));
    for (const at of [[50.1, -122.95], [56.8, -5], [35.3, -82.7], [44.2, 8.3]]) { const c = ofSoilAt(light, pure, dirtTint([], 0, 0, earthOf(...at))); assert.ok(c[0] > c[1] * 1.08 && c[1] > c[2] * 1.05, `${at}: ${c}`); }
  }
  assert.ok(ofSoil(0.152, 0.85).startsWith('(mix(vec3(dot(soilK')); for (const f of ['roads', 'creek']) assert.ok(!/vec3\([0-9., ]+\) \* soilK/.test(read(f)), f);
});
