// The far forest (src/spires.js, src/farforest.js): trees where the photo shows canopy, in its colours, facing you.
import test from 'node:test';
import assert from 'node:assert/strict';
import { findSpires, FARF } from '../src/spires.js';
import { spireGeometry, spireHeight, SHAPES, spireMaterial } from '../src/farforest.js';
import { QUALITY, DRAW, leafyShare } from '../src/world.js';
import { FOREST } from '../src/forest.js';

const W = 512, photo = (paint) => { const px = new Uint8ClampedArray(W * W * 4); for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) px.set([...paint(x, y), 255], (y * W + x) * 4); return px; };
const WOOD = [38, 58, 34], MEADOW = [140, 160, 96], ROCK = [150, 146, 140];

test('one tree a cell under canopy, none on meadow or rock, each with the canopy\'s own colour', () => {
  const px = photo((x, y) => (x < W / 2 ? WOOD : y < W / 2 ? MEADOW : ROCK)), n = 60, s = findSpires(px, W, W, n, 7);
  const trees = s.length / 6; assert.ok(Math.abs(trees - n * n / 2) < n * 1.5, `${trees} trees for ${n * n / 2} wooded cells`);
  for (let i = 0; i < trees; i++) { assert.ok(s[i * 6] / 65535 < 0.51, 'only on the wooded side'); if (s[i * 6] / 65535 < 0.49) assert.deepEqual(Array.from(s.slice(i * 6 + 3, i * 6 + 6)), WOOD); }
  // spread evenly: every eighth of the wood holds its share
  for (let q = 0; q < 8; q++) { let c = 0; for (let i = 0; i < trees; i++) if (Math.floor(s[i * 6 + 1] / 65536 * 8) === q) c++; assert.ok(Math.abs(c / trees - 1 / 8) < 0.03, `strip ${q}: ${c}`); }
  assert.deepEqual(findSpires(px, W, W, n, 7), s, 'the same tile grows the same forest'); assert.notDeepEqual(findSpires(px, W, W, n, 8), s);
});

test('each tree stands on its spot: spruce one triangle, leafy four, none where it may not stand, bounds hold them all', () => {
  const px = photo(() => WOOD), s = findSpires(px, W, W, 20, 3), o = [1000, 50, -2000];
  const g = spireGeometry(s, (u, v, i) => (u < 0.25 ? null : [1000 + u * 800, 50 + v * 90, -2000 + v * 800, i % 2 === 0]), o);
  const P = g.attributes.position, F = g.attributes.form, T = g.attributes.tint; let k = 0;
  for (let i = 0; i < s.length / 6; i++) {
    const u = s[i * 6] / 65535, v = s[i * 6 + 1] / 65535; if (u < 0.25) continue;
    const shape = i % 2 === 0 ? SHAPES.leafy : SHAPES.spruce;
    for (const c of shape) { assert.ok(Math.abs(P.getX(k) - u * 800) < 1e-3 && Math.abs(P.getY(k) - v * 90) < 1e-3 && Math.abs(P.getZ(k) - v * 800) < 1e-3); assert.ok(Math.abs(F.getX(k) / 80 - c[0]) < 0.01 && Math.abs(F.getY(k) / 80 - c[1]) < 0.01); assert.equal(Math.round(T.getX(k) * 255), WOOD[0]); k++; }
  }
  assert.equal(P.count, k);
  const b = g.boundingSphere; for (let i = 0; i < P.count; i++) assert.ok(Math.hypot(P.getX(i) - b.center.x, P.getY(i) + FARF.H[1] - b.center.y, P.getZ(i) - b.center.z) < b.radius + 1e-3);
  assert.equal(spireHeight(0), FARF.H[0]); assert.equal(spireHeight(1), FARF.H[1]);
  assert.equal(spireGeometry(new Uint16Array(0), () => null, o).attributes.position.count, 0, 'a bare tile is fine');
});

test('it takes over past the planted forest, before the ground, on every quality, within a phone\'s triangle budget', () => {
  for (const q of ['low', 'medium', 'high']) {
    const S = QUALITY[q].spires; assert.ok(S.NEAR > FOREST[q].R * 1.5, `${q}: starts beyond the planted ring`);
    const tiles = (2 * QUALITY[q].radius + 1) ** 2; assert.ok(tiles * S.N * S.N * 2.5 < { low: 170e3, medium: 330e3, high: 910e3 }[q], `${q}: at most ${tiles * S.N * S.N * 2.5} triangles if everything were wooded`);
  }
  assert.ok(DRAW.spires < DRAW.ground && DRAW.spires > DRAW.trees(1e9));
  assert.equal(leafyShare(1500), 0); assert.equal(leafyShare(200), 0.5); assert.ok(Math.abs(leafyShare(1000) - 0.5) < 0.01);
});

test('the shader patches land in the current three.js chunks', async () => {
  const THREE = await import('../vendor/three.module.min.js'), L = THREE.ShaderLib.lambert, sh = { uniforms: {}, vertexShader: L.vertexShader, fragmentShader: L.fragmentShader };
  spireMaterial({ value: new Float32Array([200, 90]) }).onBeforeCompile(sh);
  for (const s of ['attribute vec2 form', 'smoothstep(farfNear.x', 'photoTrue(pow(tint.rgb', 'vSpire = leaf']) assert.ok(sh.vertexShader.includes(s), s);
  assert.ok(sh.fragmentShader.includes('diffuseColor.rgb = vSpire;') && !sh.fragmentShader.includes('#include <normal_fragment_begin>') && sh.fragmentShader.includes('float faceDirection = 1.0;'));
});
