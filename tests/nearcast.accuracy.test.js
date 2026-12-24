// What of the jumps, timber and bridges goes into the sun's shadow map (src/nearcast.js): everything that can reach it, little else.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { ballOf, castNear, castRange } from '../src/nearcast.js';
import { FEAT_NEAR, QUALITY, detailParts } from '../src/world.js';
import { Bridges, BRIDGE, planBridges } from '../src/bridges.js';

const trail = (pts) => ({ name: 'T', kind: 'mtb', width: 1.3, pts: pts.map(([x, z]) => ({ x, z })) });
// the sun's shadow camera as src/scene.js sets it up, over the rider at p
const sunAt = (p, dir) => {
  const c = new THREE.OrthographicCamera(-14, 14, 14, -14, 1, 200), d = new THREE.Vector3(...dir).normalize();
  c.position.set(...p).addScaledVector(d, 80); c.lookAt(...p); c.updateMatrixWorld(); return c;
};

test('the ball holds every corner, and is no bigger than it must be', () => {
  const pos = [9, 9, 9, 0, 0, 0, 4, 0, 0, 0, 2, 0, 50, 50, 50], b = ballOf(pos, 1, 4);
  for (let i = 1; i < 4; i++) assert.ok(Math.hypot(pos[i * 3] - b.x, pos[i * 3 + 1] - b.y, pos[i * 3 + 2] - b.z) <= b.r);
  assert.ok(b.r < 2.5);
});

test('no triangle that reaches the shadow map is left out, from any sun, and most of a long row of jumps is', () => {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, v = new THREE.Vector3();
  const parts = [], pos = []; for (let j = 0; j < 60; j++) { const start = pos.length / 3; for (let k = 0; k < 90; k++) pos.push(j * 12 + rnd() * 6, 100 - j * 2 + rnd() * 2, rnd() * 5); parts.push({ start, count: 90, ...ballOf(pos, start, start + 90) }); }
  for (const dir of [[0.4, 0.8, 0.3], [0.9, 0.15, 0.1], [-0.2, 0.1, -0.9], [0, 1, 0.001]]) for (const j of [0, 23, 59]) {
    const c = sunAt([j * 12, 100 - j * 2, 2], dir), [a, n] = castRange(parts, c.matrixWorldInverse.elements, c); let inside = 0;
    for (let i = 0; i < pos.length / 3; i++) { v.fromArray(pos, i * 3).project(c); if (Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)) <= 1) { inside++; assert.ok(i >= a && i < a + n, `corner ${i} throws a shadow, drawn ${a}..${a + n}`); } }
    assert.ok(inside > 50); assert.ok(n < pos.length / 3 * 0.45, `${n} of ${pos.length / 3}`);
  }
  assert.deepEqual(castRange(parts, sunAt([0, 100, 500], [0.4, 0.8, 0.3]).matrixWorldInverse.elements, sunAt([0, 100, 500], [0.4, 0.8, 0.3])), [0, 0], 'nothing near: nothing drawn');
});

test('only the shadow pass draws less: the picture itself has the whole mesh', () => {
  const g = new THREE.BufferGeometry(), m = castNear(new THREE.Mesh(g)), c = sunAt([0, 0, 0], [0.3, 0.9, 0.2]);
  g.userData.parts = [{ start: 0, count: 30, x: 0, y: 0, z: 0, r: 2 }, { start: 30, count: 60, x: 90, y: 0, z: 0, r: 2 }];
  m.onBeforeShadow(null, m, null, c, g); assert.deepEqual([g.drawRange.start, g.drawRange.count], [0, 30]);
  m.onAfterShadow(null, m, null, c, g); assert.deepEqual([g.drawRange.start, g.drawRange.count], [0, Infinity]);
});

test('bridges: a mesh for each square of the map, every bridge in one of them, and only a changed square is joined anew', () => {
  const root = new THREE.Group(), br = new Bridges(root), T = []; for (let i = 0; i < 12; i++) T.push(trail([[i * 150, -20], [i * 150, 40]]));
  br.set(planBridges(T, [{ cls: 'stream', w: 2.2, pts: [[-30, 10], [2000, 10]] }])); assert.equal(br.list.length, 12);
  br.build(() => 100, () => 100); const meshes = [...br.meshes.values()];
  assert.equal(meshes.length, Math.ceil(1650 / BRIDGE.JOIN)); assert.equal(root.children.length, meshes.length);
  assert.equal(meshes.reduce((s, m) => s + m.geometry.attributes.position.count, 0), br.list.reduce((s, b) => s + b.geo.pos.length / 3, 0));
  for (const m of meshes) { assert.ok(m.geometry.boundingSphere.radius < BRIDGE.JOIN * 0.75); assert.equal(m.geometry.userData.parts.reduce((s, p) => s + p.count, 0), m.geometry.attributes.position.count); }
  br.redo([[-5, 5, -50, 50]]); br.build(() => 101, () => 101); const now = [...br.meshes.values()]; assert.equal(now.length, meshes.length);
  assert.equal(now.filter((m) => meshes.includes(m)).length, meshes.length - 1, 'the others stand as they were');
  br.set([]); assert.equal(root.children.length, 0);
});

test('a mesh of jumps: those near in full, the rest rough, its parts always where the index has them, nothing uploaded while nothing changes', () => {
  const g = new THREE.BufferGeometry(), parts = []; let n = 0;
  for (let j = 0; j < 40; j++) { const fine = Uint32Array.from({ length: 60 }, (_, i) => j * 100 + i), rough = Uint32Array.from({ length: 12 }, (_, i) => j * 100 + i * 5); parts.push({ start: n, count: 60, x: j * 20, y: 0, z: 0, r: 5, fine, rough, off: false }); n += 60; }
  g.setIndex(new THREE.BufferAttribute(Uint32Array.from(parts.flatMap((p) => [...p.fine])), 1)); g.userData.parts = parts;
  const near = FEAT_NEAR.high, check = (x) => {
    let at = 0; for (const p of parts) { const a = p.off ? p.rough : p.fine; assert.equal(p.start, at); assert.equal(p.count, a.length); assert.deepEqual(Array.from(g.index.array.slice(at, at + a.length)), Array.from(a)); at += a.length; const d = Math.abs(p.x - x) - p.r; if (d < near) assert.ok(!p.off, `${d} m`); if (d > near * 1.06) assert.ok(p.off, `${d} m`); }
    assert.equal(g.drawRange.count, at);
  };
  assert.equal(detailParts(g, 0, 0, near), true); check(0); assert.ok(g.drawRange.count < n * 0.5);
  const v = g.index.version; assert.equal(detailParts(g, 1, 0, near), false); assert.equal(g.index.version, v);
  for (const x of [200, 420, 800, 90]) { detailParts(g, x, 0, near); check(x); }
  // what it leaves out is under a pixel on each setting's finest screen
  for (const [q, px] of [['low', 923], ['medium', 1384], ['high', 1846]]) { const d = QUALITY[q].featNear; assert.equal(d, FEAT_NEAR[q]); assert.ok(0.08 / (2 * d * Math.tan(28 * Math.PI / 180)) * px < 0.9, q); }
});
