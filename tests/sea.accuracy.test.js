// The open sea (src/heights.js SEA, src/water.js SEA_LOOK, src/world.js groundMaterial): at 0 and level, blue, out to the horizon.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { seaAt0, coastal, loadHeights, SEA, HOLE } from '../src/heights.js';
import { farSea, SEA_LOOK, SEA_GLSL, Water, waterMaterial, calmOf } from '../src/water.js';
import { groundMaterial } from '../src/world.js';
import { lonToPx, latToPx } from '../src/geo.js';

const N = 256, tileOf = (z, lat, lon) => [Math.floor(lonToPx(lon, z) / 256), Math.floor(latToPx(lat, z) / 256)];
const fill = (f) => Float32Array.from({ length: N * N }, (_, i) => f(i % N, Math.floor(i / N)));
const rgba = (h) => { const o = new Uint8ClampedArray(N * N * 4); h.forEach((v, i) => { const u = v + 32768; o.set([Math.floor(u / 256), Math.floor(u) % 256, Math.floor((u % 1) * 256), 255], i * 4); }); return o; };

test('the sea floor off Finale comes up to the surface at the levels the far land is drawn from, and land stays as it is', () => {
  const [tx, ty] = tileOf(9, 44.0, 8.6), deep = () => fill((x, y) => (x < 100 ? 300 - x : -2500 + y)), h = seaAt0(deep(), 9, tx, ty), was = deep();
  h.forEach((v, i) => assert.equal(v, was[i] < SEA.MARSH ? 0 : was[i]));
  assert.deepEqual(seaAt0(deep(), 14, ...tileOf(14, 44.0, 8.6)), was, 'the ground under the wheels is left alone');
  const polder = fill(() => -5); assert.deepEqual(seaAt0(polder.slice(), 9, tx, ty), polder, 'a polder is land');
  const hole = fill(() => HOLE.VOID - 1); assert.equal(seaAt0(hole, 9, tx, ty)[0], HOLE.VOID - 1, 'a hole is not sea: it is mended elsewhere');
});

test('deep dry basins keep their depth: Death Valley, the Dead Sea, Turpan', () => {
  for (const [lat, lon] of [[36.25, -116.85], [31.5, 35.45], [42.65, 89.3]]) for (const z of [9, 11]) { const h = seaAt0(fill(() => -80), z, ...tileOf(z, lat, lon)); assert.equal(h[500], -80, `${lat}, ${lon} at ${z}`); }
  for (const [lat, lon] of [[44, 8.6], [49.3, -123.4], [-41, 148.6], [55, -7]]) assert.equal(seaAt0(fill(() => -80), 9, ...tileOf(9, lat, lon))[500], 0, `${lat}, ${lon}`);
});

test('a height tile of open sea loads dead level at 0 (it used to load as steps of its own median, or a pit)', async () => {
  const [tx, ty] = tileOf(9, 43.7, 8.9), url = `https://x/terrarium/9/${tx}/${ty}.png`, px = rgba(fill((x, y) => -300 - x * 8 - y));
  const { heights } = await loadHeights(url, async () => px); assert.ok(heights.every((v) => v === 0));
});

test('a tile knows it is on the coast: level at 0 to the last bit, which no land is', () => {
  assert.ok(coastal(fill(() => 0))); assert.ok(coastal(fill((x) => (x < 235 ? 12 + x * 0.3 : 0)))); assert.ok(!coastal(fill((x, y) => 0.4 + Math.sin(x) * 0.3 + y * 0.01))); assert.ok(!coastal(fill(() => 312)));
});

test('from afar the sea is darker and bluer than the haze above it, more so the steeper you look down, at noon and at dusk', () => {
  const lum = ([r, g, b]) => 0.3 * r + 0.59 * g + 0.11 * b;
  for (const hz of [[0.66, 0.74, 0.82], [0.9, 0.5, 0.35], [0.05, 0.07, 0.12]]) {
    const zn = [hz[0] * 0.42, hz[1] * 0.6, hz[2] * 0.95]; let last = Infinity;
    for (const d of [0.005, 0.03, 0.1, 0.25, 0.6]) { const c = farSea(d, hz, zn); assert.ok(lum(c) < last, 'darker the steeper'); last = lum(c); assert.ok(c[2] / c[0] > hz[2] / hz[0] * 1.1, 'bluer than the sky it mirrors'); }
    const edge = lum(farSea(0.005, hz, zn)) / lum(hz); assert.ok(edge > 0.25 && edge < 0.75, `a line on the horizon, not a wall: ${edge}`);
  }
  for (const v of [SEA_LOOK.TIP.toFixed(2), SEA_LOOK.LIFT.toFixed(2), SEA_LOOK.BODY.join(', ')]) assert.ok(SEA_GLSL.includes(v), 'the shader has the same numbers');
});

const patched = (m) => { const L = THREE.ShaderLib[m.isMeshPhongMaterial ? 'phong' : 'lambert'], sh = { uniforms: {}, vertexShader: L.vertexShader, fragmentShader: L.fragmentShader }; const had = globalThis.document; globalThis.document = had || { createElement: () => ({ getContext: () => new Proxy({}, { get: (_, k) => (k === 'createImageData' || k === 'getImageData' ? (a, b, c, d) => ({ data: new Uint8ClampedArray((c || a) * (d || b) * 4) }) : () => {}) }) }) }; try { m.onBeforeCompile(sh); } finally { if (!had) delete globalThis.document; } return sh; };
test('land shaders draw the sea only where the tile takes it in, each variant compiled once under its own key', () => {
  const horizon = { value: new THREE.Color() }, zenith = { value: new THREE.Color() }, hole = { value: new THREE.Vector4() };
  const back = groundMaterial(hole, false, { level: -4, horizon, zenith }), far = groundMaterial(hole, false, { level: 0, horizon, zenith }), inland = groundMaterial(null), coast = groundMaterial(null, false, { level: 0, horizon, zenith });
  assert.equal(new Set([back, far, inland, coast, groundMaterial(hole)].map((m) => m.customProgramCacheKey())).size, 5);
  const a = patched(back), b = patched(inland); assert.equal(a.uniforms.uHorizon, horizon); assert.ok(a.fragmentShader.includes('vWorldP.y - -4.0') && a.fragmentShader.includes('if (atSea) {') && a.fragmentShader.includes('outgoingLight = farSea(toC.y, skyAt(') && a.fragmentShader.indexOf('vec3 skyThere(') > 0); assert.ok(!b.fragmentShader.includes('farSea') && !b.uniforms.uHorizon, 'inland nothing is added');
});

test('the sea near you is marked for the same look, a lake is not', () => {
  const sq = (x) => [[x, 0], [x + 50, 0], [x + 50, 50], [x, 50]], w = new Water(new THREE.Group());
  w.set({ polys: [{ cls: 'ocean', flat: true, outer: sq(0), holes: [] }, { cls: 'lake', flat: true, outer: sq(100), holes: [] }], lines: [] }); w.build(() => 0);
  const P = w.mesh.geometry.attributes.position, F = w.mesh.geometry.attributes.sea; let sea = 0, lake = 0;
  for (let i = 0; i < P.count; i++) { if (P.getX(i) <= 50) { assert.equal(F.getX(i), 1); sea++; } else { assert.ok(F.getX(i) <= 0 && Math.abs(F.getX(i) + calmOf({ outer: sq(100), holes: [] })) < 1e-6, 'as calm as a pond its size'); lake++; } }
  assert.ok(sea >= 6 && lake >= 6); const sh = patched(waterMaterial({ value: 0 })); assert.ok(sh.fragmentShader.includes('vSea > 0.5 ? 1.0'));
});

test('a lake mirrors its hills near by only: from afar it has the sea\'s look, no hills traced and no swell to break them into stripes', () => {
  const [a, b] = SEA_LOOK.STILL, f = patched(waterMaterial({ value: 0 })).fragmentShader; assert.ok(a >= 80 && b > a && b < SEA_LOOK.FULL);
  assert.ok(f.includes(`blur = vSea > 0.1 ? 0.0 : smoothstep(${a.toFixed(1)}, ${b.toFixed(1)}, eyeD)`)); assert.ok(f.includes('if (blur < 1.0) hit = ringed > 0.5 && Rf.y > ridge.x * '), 'no ray where it would not show');
  assert.ok(/swell \* waveK\.z \* mix\([\d.]+ \* \(1\.0 - blur\) \* \(1\.0 - blur\)/.test(f)); assert.ok(f.includes('blur * (1.0 - ice)'), 'ice stays ice');
});
