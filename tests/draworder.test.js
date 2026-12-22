// What a pixel costs (src/world.js DRAW, src/scene.js): trees nearest first, the ground after them, the sky and the
// far mountains last, so nothing is shaded behind something that hides it; and haze too thin to see is skipped.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from '../vendor/three.module.min.js';
import { DRAW, TREE_LOD } from '../src/world.js';
import { HAZE_SEEN, hazeAt } from '../src/scene.js';

test('draw order: forest, trees by distance, everything else, ground, then sky', async () => {
  let last = DRAW.forest;
  for (const d of [0, 50, TREE_LOD.near, TREE_LOD.far, 1900]) { assert.ok(DRAW.trees(d) > last, `${d} m`); last = DRAW.trees(d); }
  assert.ok(DRAW.trees(1e6) < 0 && DRAW.ground > 0);
  const scene = await readFile(new URL('../src/scene.js', import.meta.url), 'utf8');
  const LAST = Number(/const LAST = ([\d.]+)/.exec(scene)[1]), SPLIT = Number(/SPLIT = ([\d.]+)/.exec(scene)[1]);
  assert.ok(LAST > DRAW.ground && LAST < 1, 'the sky after the ground, before the see-through layers (1 and up)');
  assert.ok(SPLIT > 0.9 && SPLIT < 1);
  // the depth range is put back after every frame, or the garage and the post pass would draw into a slice of it
  assert.ok(/renderer\.render\(scene, camera\);\n\s+gl\.depthRange\(0, 1\);/.test(scene));
  assert.ok(scene.includes('gl.depthRange(SPLIT, 1); renderer.render(farScene, farCam); gl.depthRange(0, SPLIT);'));
});

test('depth: the near scene still tells 10 cm apart at 50 m and 40 m at 1 km; the far view 40 m at 100 km', () => {
  const step = (z, near, far, share) => (z * z * (far - near)) / (far * near) / (2 ** 24 * share);
  assert.ok(step(50, 0.3, 60000, 0.95) < 0.1); assert.ok(step(1000, 0.3, 60000, 0.95) < 1);
  assert.ok(step(100000, 1000, 250000, 0.05) < 40);
});

test('haze: what is skipped would not have changed the picture by one step', () => {
  assert.ok(THREE.ShaderChunk.fog_fragment.includes(`max(fogFactor, mistK) > ${HAZE_SEEN}`));
  // mixing this share of a bright haze (display 1.0, linear 1.0) into mid grey: under one 8-bit step
  const s = (v) => 255 * Math.pow(v, 1 / 2.2), g = 0.18;
  assert.ok(s(g * (1 - HAZE_SEEN) + HAZE_SEEN) - s(g) < 0.5);
  assert.ok(hazeAt(5, 0, 0.000045) < HAZE_SEEN && hazeAt(400, 0, 0.000045) > HAZE_SEEN, 'near ground skipped, hills not');
});

test('tyre tracks: lit like the ground, darker than every trail surface, facing up', async () => {
  const { Tracks, TRACK } = await import('../src/fx.js');
  const { JUMP } = await import('../src/world.js');
  const T = new Tracks(new THREE.Scene(), 8), N = T.mesh.geometry.attributes.normal, trail = new THREE.Color('#5c4633');
  assert.ok(T.mesh.material.isMeshLambertMaterial);
  for (let i = 0; i < N.count; i++) assert.deepEqual([N.getX(i), N.getY(i), N.getZ(i)], [0, 1, 0]);
  TRACK.forEach((v, k) => assert.ok(v < JUMP.COLOR[k] && v < [trail.r, trail.g, trail.b][k]));
  T.lay(0, 0, () => 0, 0); T.lay(1, 0, () => 0, 0); T.update(1);
  TRACK.forEach((v, k) => assert.ok(Math.abs(T.mesh.geometry.attributes.color.array[k] - v) < 1e-6));
});
