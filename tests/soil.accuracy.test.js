// Trail dirt in the colour of the ground it is cut into (src/soil.js), ground that gives way to what lies on it
// (world.js SINK), and typefaces served with the game.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import * as THREE from '../vendor/three.module.min.js';
import { SOIL, SOIL_U, EASE, soilSum, dirtTint, easeSoil } from '../src/soil.js';
import { srgbToLinear } from '../src/phototrue.js';
import { groundMaterial, trailMaterial, jumpMaterial, sinkAt, SINK } from '../src/world.js';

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
