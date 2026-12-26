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
  const sh = { uniforms: {}, vertexShader: '#include <begin_vertex>', fragmentShader: '' }; T.mesh.material.onBeforeCompile(sh); assert.ok(sh.vertexShader.includes(`vec3(${TRACK.map((v) => v.toFixed(3)).join(', ')}), 0.0)`)); assert.equal(T.life[1], 0);
});

test('the coarse land under the detailed tiles is cut out: nothing lost outside the hole, back again when it moves', async () => {
  const { cutHole } = await import('../src/lod.js');
  // a 20 x 20 grid of 10 m cells round the origin
  const N = 21, P = [], I = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) P.push((i - 10) * 10, 5, (j - 10) * 10);
  for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) { const a = j * N + i; I.push(a, a + N, a + 1, a + 1, a + N, a + N + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
  const key = (t) => [...t].join(), all = (n) => { const A = g.index.array, o = new Set(); for (let i = 0; i < n; i += 3) o.add(key(A.slice(i, i + 3))); return o; };
  const whole = all(I.length); assert.equal(whole.size, 800);
  for (const h of [[-35, -35, 35, 35], [-5, -95, 95, 5], [1, 1, -1, -1], [-1000, -1000, 1000, 1000]]) {
    const hole = new THREE.Vector4(...h), kept = cutHole(g, hole), drawn = all(g.drawRange.count);
    assert.equal(kept, drawn.size); assert.equal(g.drawRange.start, 0);
    assert.deepEqual(all(I.length), whole, 'every triangle still in the buffer, its corners in order');
    for (const t of whole) {
      const V = t.split(',').map((v) => [P[v * 3], P[v * 3 + 2]]);
      const inside = V.every(([x, z]) => x > h[0] && x < h[2] && z > h[1] && z < h[3]);
      assert.equal(drawn.has(t), !inside, `${t} with hole ${h}`);
    }
  }
});

test('riding ground has no discard (so hidden ground is never shaded); land with a hole keeps its own', async () => {
  const { groundMaterial } = await import('../src/world.js');
  const src = await readFile(new URL('../src/world.js', import.meta.url), 'utf8');
  assert.ok(/\(hole \? '\\nif \(vWorldP\.x > hole\.x[^']*discard;' : ''\)/.test(src));
  const plain = groundMaterial(null), cut = groundMaterial({ value: new THREE.Vector4() });
  assert.notEqual(plain.customProgramCacheKey(), cut.customProgramCacheKey(), 'two programs');
  assert.ok(DRAW.back > DRAW.ground && DRAW.back < 0.9, 'the coarse land after the riding ground, before the sky');
});

test('distant trees: phones step down to lighter trees sooner, in the same order, never beside the trail', async () => {
  const { QUALITY, treeGeo, treeGeometries } = await import('../src/world.js');
  const G = treeGeometries();
  for (const q of ['low', 'medium', 'high']) {
    const k = QUALITY[q].treeLod ?? 1;
    assert.equal(treeGeo(G, 0, 120, k), G.conifer, `${q}: full at 120 m`);
    assert.equal(treeGeo(G, 0, TREE_LOD.near * k + 1, k), G.coniferLo); assert.equal(treeGeo(G, 1, TREE_LOD.far * k + 1, k), G.broadFar);
  }
  assert.ok(QUALITY.low.treeLod < QUALITY.medium.treeLod && QUALITY.medium.treeLod < 1 && QUALITY.high.treeLod === undefined);
});

test('nothing dissolves past the reach the shader checks, wherever the rider is', async () => {
  const { seeHole, setSee, seeReach2, SEE_GLSL, SEE_NEAR2 } = await import('../src/foliage.js');
  let inside = 0;
  for (const s of [0.5, 2, 4.5, 12, 45]) for (const pitch of [0, -0.3, -1.2]) {
    setSee({ x: 0, y: 0, z: 0 }, { x: 0, y: s * Math.sin(pitch), z: -s * Math.cos(pitch) });
    const R = Math.sqrt(seeReach2());
    for (let a = 0; a < 6.28; a += 0.2) for (let b = -1.5; b < 1.5; b += 0.2) for (let f = 0.02; f < 3; f += 0.04) {
      const r = R * f, h = seeHole([r * Math.cos(b) * Math.sin(a), r * Math.sin(b), -r * Math.cos(b) * Math.cos(a)]);
      if (f >= 1) assert.equal(h, 0, `rider ${s} m off: a hole ${r.toFixed(1)} m away would be cut short`); else if (h > 0) inside++;
    }
  }
  assert.ok(inside > 200, 'and there are holes inside it');
  assert.ok(SEE_GLSL.includes(`2.0 * dot(uSee.xyz, uSee.xyz) + ${SEE_NEAR2.toFixed(2)}`), 'the shader uses the same reach');
  setSee({ x: 0, y: 0, z: 0 }, null);
});
