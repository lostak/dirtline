// Swimming pools (src/pools.js): water inside its rim and nowhere else, a wall down to the ground on a slope, faces that look the right
// way; and a lake's shallows (src/basin.js) that don't run down the hill beside it.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { POOL, isPool, onRim, poolSkin, poolMesh, widen } from '../src/pools.js';
import { SHORE, reachOf, spillOf } from '../src/basin.js';
import { Water } from '../src/water.js';

const L = [[0, 0], [12, 0], [12, 5], [7, 5], [7, 9], [0, 9]], slope = (x) => 100 - x * 0.25, corner = (o, i) => [o.pos[i * 3], o.pos[i * 3 + 1], o.pos[i * 3 + 2]];
const inside = (x, z) => x > -1e-6 && x < 12 + 1e-6 && z > -1e-6 && z < 9 + 1e-6 && !(x > 7 + 1e-6 && z > 5 + 1e-6);
for (const [name, outer] of [['one way round', L], ['the other', [...L].reverse()]]) test(`a pool drawn ${name}: its water stays in it, its rim and walls face you`, () => {
  const p = { cls: 'swimming_pool', outer, level: 98, box: [0, 12, 0, 9] }, o = poolSkin(p, slope); let water = 0, wall = 0, top = 0;
  for (let i = 0; i < o.pool.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3(...corner(o, i + k))), n = b.clone().sub(a).cross(c.clone().sub(a)), A = n.length() / 2, m = a.clone().add(b).add(c).divideScalar(3); if (A < 1e-9) continue; n.normalize();
    if (o.pool[i] === 1) { water += A; assert.ok(n.y > 0.99); for (const q of [a, b, c]) { assert.ok(inside(q.x, q.z)); assert.ok(Math.abs(q.y - 98 - POOL.WATER) < 1e-9); } }
    else if (o.pool[i] === 0 && Math.abs(n.y) > 0.5) { top += A; assert.ok(n.y > 0.99, 'the stone looks up'); assert.ok(!inside(m.x, m.z) && onRim(p, m.x, m.z)); }
    else { const out = inside(m.x + n.x * 0.3, m.z + n.z * 0.3); assert.equal(out, o.pool[i] === 0, 'the tiles face the water, the wall the garden'); if (o.pool[i] === -1) wall += A; }
  }
  assert.ok(Math.abs(water - 88) < 1e-6, `${water} m2`); assert.ok(top > 20 && top < 25, `${top} m2 of stone`); assert.ok(wall > 40);
  // the wall reaches the ground at every corner, up to its limit
  widen(outer, POOL.RIM).forEach(([x, z]) => { const ys = []; for (let i = 0; i < o.pool.length; i++) { const q = corner(o, i); if (o.pool[i] === -1 && Math.hypot(q[0] - x, q[2] - z) < 1e-9) ys.push(q[1]); } assert.ok(Math.min(...ys) <= Math.min(slope(x), 98 + POOL.UP) - POOL.DOWN[0] + 1e-9); });
});
test('corners stay whole however sharp; a tub is none; a missing ground does not matter', () => {
  for (const [x, z] of widen([[0, 0], [10, 0], [10, 0.5]], 0.5)) assert.ok(Math.hypot(x - 5, z) < 8);
  assert.equal(poolSkin({ outer: [[0, 0], [1, 0], [1, 1], [0, 1]], level: 5 }, () => 5).pos.length, 0); assert.ok(poolSkin({ outer: L, level: 5 }, () => null).pos.every(Number.isFinite));
});
test('in the world: a pool is one mesh of its own, not a lake; nothing grows on its rim, and the street below is dry', () => {
  const root = new THREE.Group(), W = new Water(root), lake = { cls: 'lake', flat: true, outer: [[100, 100], [160, 100], [160, 160], [100, 160]], holes: [] };
  W.set({ polys: [{ cls: 'swimming_pool', flat: true, outer: L, holes: [] }, { cls: 'swimming_pool', flat: true, outer: L.map(([x, z]) => [x + 40, z]), holes: [] }, lake], lines: [] });
  assert.equal(W.build((x) => slope(x)).length, 3); assert.equal(root.children.filter((m) => m.name === 'pools').length, 1);
  const P = W.mesh.geometry.attributes.position; for (let i = 0; i < P.count; i++) assert.ok(P.getX(i) > 99, 'the lakes\' own mesh has only the lake');
  assert.ok(W.wet(-0.3, 4) && W.wet(5, 5) && !W.wet(-0.8, 4)); assert.ok(!W.drowned(14, 3, slope(14)), 'land beside and below it is no shore'); assert.ok(isPool(W.polys[0]) && !isPool(W.polys[2]));
  W.dispose(); assert.equal(root.children.filter((m) => m.name === 'pools' || m.name === 'water').length, 0); assert.equal(poolMesh([], slope, null), null);
});
test('a lake on a slope: the hollow beside it fills, the hillside below it does not', () => {
  const w = 24, h = 16, cover = new Uint8Array(w * h), at = (i, j) => j * w + i; for (let j = 5; j < 11; j++) for (let i = 8; i < 16; i++) cover[at(i, j)] = i === 8 || i === 15 || j === 5 || j === 10 ? 5 : 9;
  const near = reachOf(cover, w, h), hollow = (i, j) => (i === 6 || i === 7) && (j === 7 || j === 8), hill = (i) => i > 15, out = spillOf({ w, h, cover }, near, (i, j) => cover[at(i, j)] > 0 || hollow(i, j) && i === 7 || hill(i));
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = at(i, j), v = out[k];
    if (near[k] > SHORE.OUT) assert.equal(v, 0); else if (cover[k] === 9) assert.equal(v, 0, 'open water stays'); else if (!cover[k]) assert.equal(!!v, hill(i), `${i},${j}`); else if (i === 15 && j > 5 && j < 10) assert.equal(v, 2, 'the shore over the drop goes by the map'); else if (i === 8) assert.equal(v, 0, 'the shore by the hollow goes by the land'); }
  assert.ok(spillOf({ w, h, cover }, near, (i, j) => cover[at(i, j)] > 0).every((v) => v === 0), 'a lake with banks all round is as it was');
});
