// Leaves in the air in fall: as many as the trees round you would drop, at a leaf's own pace, and nothing at all in summer.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { LEAFFALL, LeafFall, dropping, leafPath } from '../src/leaffall.js';
import { FALLS, setFall } from '../src/autumn.js';

test('they come down under leafy crowns, not among spruces or out in the open', () => {
  assert.equal(dropping(0, 0, () => 0.9, () => 1), 1); assert.equal(dropping(0, 0, () => 0, () => 1), 0); assert.equal(dropping(0, 0, () => 0.9, () => 0), 0);
  const edge = dropping(0, 0, (x) => (x > 5 ? 0.9 : 0), () => 1); assert.ok(edge > 0.2 && edge < 0.5, `${edge}`);
  assert.ok(dropping(0, 0, () => 0.9, () => 0.3) < 0.6);
});

test('a leaf falls about a metre a second, rocking half a metre to either side, and never jumps', () => {
  let s = 99; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 60; k++) {
    const seed = [rnd(), rnd(), rnd(), rnd()], T = 40, a = leafPath(seed, 0, 16), b = leafPath(seed, T, 16), v = (a[1] - b[1]) / T; assert.ok(v > 0.6 && v < 1.35, `${v} m/s`);
    let was = a; for (let t = 1 / 60; t < 6; t += 1 / 60) { const p = leafPath(seed, t, 16), d = Math.hypot(...p.map((q, i) => q - was[i])) * 60; assert.ok(d < 3, `${d} m/s`); const off = Math.hypot(p[0] - seed[0] * 16 - LEAFFALL.WIND[0] * t, p[2] - seed[2] * 16 - LEAFFALL.WIND[1] * t); assert.ok(off <= LEAFFALL.ROCK + 1e-9); was = p; }
  }
});

test('drawn only in fall, in one draw call, fading in with the woods, and still while time stands still', () => {
  const scene = new THREE.Scene(), L = new LeafFall(scene), p = new THREE.Vector3(5, 2, 5), look = new THREE.Vector3(0, 0, -1), world = { canopyAt: () => 0.9, leafyAt: () => 1, ground: () => 0 };
  setFall(null); L.update(0.016, p, look, world, 'low'); assert.equal(L.mesh.visible, false);
  setFall(FALLS.find((f) => f.id === 'new-england')); L.update(0.016, p, look, world, 'low'); assert.ok(L.many < 0.05, 'not all at once');
  for (let i = 0; i < 600; i++) L.update(1 / 60, p, look, world, 'low'); assert.ok(L.mesh.visible && L.many > 0.98); assert.equal(L.mesh.geometry.instanceCount, LEAFFALL.N.low); assert.equal(scene.children.length, 1);
  const t = L.U.lfT.value; L.update(0, p, look, world, 'low'); assert.equal(L.U.lfT.value, t);
  for (let i = 0; i < 900; i++) L.update(1 / 60, p, look, { ...world, canopyAt: () => undefined }, 'low'); assert.equal(L.mesh.visible, false);
  assert.ok(LEAFFALL.N.low < LEAFFALL.N.medium && LEAFFALL.N.medium < LEAFFALL.N.high && LEAFFALL.N.high <= L.n);
  setFall(null); L.update(0.016, p, look, world, 'low'); assert.equal(L.mesh.visible, false);
});
