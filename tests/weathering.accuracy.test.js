// What years outdoors do to a house (src/weathering.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { AGE, AGE_GLSL, MOSS_U, ageOf, silver, mossy } from '../src/weathering.js';
import { COAT } from '../src/facade-paint.js';
import * as THREE from '../vendor/three.module.min.js';
import { facadeMaterial } from '../src/buildings.js';

test('houses are of every age, each always of its own', () => {
  const a = Array.from({ length: 251 }, (_, i) => ageOf(i)); assert.equal(new Set(a).size, 251); assert.ok(Math.min(...a) === 0 && Math.max(...a) < 1); assert.equal(ageOf(17), ageOf(17));
  let turns = 0; for (let i = 1; i < 251; i++) if (Math.abs(a[i] - a[i - 1]) > 0.2) turns++; assert.ok(turns > 200, 'neighbours by number are not neighbours in age');
});

test('bare boards go silver, painted ones hardly, plaster, stone and brick not; more on an old house, and patchy', () => {
  assert.ok(silver(COAT.BOARDS, 1, 1) === AGE.SILVER.bare && silver(COAT.LOGS, 1, 1) === AGE.SILVER.bare && silver(COAT.SIDING, 1, 1) === AGE.SILVER.painted); for (const c of [COAT.PLASTER, COAT.STONE, COAT.BRICK, COAT.TILES]) assert.equal(silver(c, 1, 1), 0);
  assert.equal(silver(COAT.BOARDS, 0, 1), 0); assert.ok(silver(COAT.BOARDS, 0.5, 0) > silver(COAT.BOARDS, 0.2, 0)); assert.equal(silver(COAT.BOARDS, 1, -1), 0); let last = -1; for (let b = -1; b <= 1; b += 0.1) { const v = silver(COAT.BOARDS, 1, b); assert.ok(v >= last); last = v; }
});

test('moss: on tiles and slates only, none in the desert, none on a new roof, never all of it', () => {
  assert.ok(mossy(COAT.TILES, 0.9, 0.8) > 0.4 && mossy(COAT.SLATE, 0.9, 0.8) > 0.4); assert.equal(mossy(COAT.SEAM, 1, 1), 0); assert.equal(mossy(COAT.IRON, 1, 1), 0); assert.equal(mossy(COAT.TILES, 1, 1, 0), 0); assert.equal(mossy(COAT.TILES, 0, 1), 0); assert.equal(mossy(COAT.TILES, 0.3, 0), 0);
  for (let a = 0; a <= 1; a += 0.1) for (let b = -1; b <= 1; b += 0.1) assert.ok(mossy(COAT.TILES, a, b) <= AGE.MOSS); assert.equal(mossy(COAT.TILES, 1, -0.5), 0, 'bare in between');
});

test('the shader ages by the same numbers, before the windows go on, and only what weathers', () => {
  const L = THREE.ShaderLib.lambert, sh = { uniforms: {}, vertexShader: L.vertexShader, fragmentShader: L.fragmentShader }; facadeMaterial().onBeforeCompile(sh); const f = sh.fragmentShader;
  assert.ok(f.includes(AGE_GLSL) && f.indexOf(AGE_GLSL) < f.indexOf('wall = mix(wall, part, b.a)')); assert.equal(sh.uniforms.uMoss, MOSS_U); for (const v of [AGE.MOSS, AGE.SILVER.bare, AGE.SILVER.painted, AGE.STREAK, AGE.RUN, ...AGE.PATCHY, ...Object.values(AGE.BLOTCH)]) assert.ok(AGE_GLSL.includes(v.toFixed(3)), `${v}`);
  assert.ok(f.includes('uniform float uMoss;') && f.indexOf('vec3 skyThere(') < f.indexOf('vec3 mirrored(') && f.indexOf('vec3 mirrored(') < f.indexOf('void main'), 'the panes ask for the real sky');
});
