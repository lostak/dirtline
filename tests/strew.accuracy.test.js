// The forest's floor (src/strew.js): sprigs, sticks and leaves under trees and nowhere else, off the tread, laid on the
// slope; and undergrowth drawn only where it can be seen, without anything in view going missing.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { STREW, SHARE, CHUNK, STICK, LEAVES, SPRIG, pieceAt, colourOf, strewChunk, strewGeometry, Strew } from '../src/strew.js';
import { Understory, UNDER, plantUnder, C } from '../src/understory.js';
import { shared, fernGeometry, shrubGeometry, sprigGeometry } from '../src/foliage.js';

const W = ({ canopy = () => 1, leafy = 0, n = { x: 0, y: 1, z: 0 }, blocked = () => false, trail = true, ground = () => 500 } = {}) => ({ canopyAt: canopy, leafyAt: () => leafy, has: () => true, ground, normal: () => n, normalY: () => n.y, blocked, trailEdge: (x, z) => (trail ? Math.abs(z) - 0.8 : Infinity) });
const all = (w, S = 0.85, m = 6) => { const at = [], sprigs = []; for (let ci = -m; ci < m; ci++) for (let cj = -m; cj < m; cj++) { const c = strewChunk(w, ci, cj, S); for (let i = 0; i < c.n; i++) at.push([...c.at.subarray(i * 4, i * 4 + 4), c.lie[i * 4 + 3]]); for (let i = 0; i < c.sprigs.length; i += 8) sprigs.push([...c.sprigs.subarray(i, i + 8)]); } return { at, sprigs, sites: (2 * m * CHUNK / S) ** 2 }; };

import { LYING } from '../src/groundcover.js';

test('under trees each kind has its share; in the open nothing; leaves only under broadleaf trees', () => {
  const share = (c, leafy) => { const n = [0, 0, 0]; for (let i = 0; i < 1000; i++) { const k = pieceAt((i + 0.5) / 1000, c, leafy); if (k >= 0) n[k] += 0.001; } return n; };
  let n = share(1, 0); assert.ok(Math.abs(n[STICK] - SHARE.STICK) < 0.002 && n[LEAVES] === 0 && Math.abs(n[SPRIG] - SHARE.SPRIG) < 0.002);
  n = share(1, 1); assert.ok(Math.abs(n[LEAVES] - SHARE.LEAVES) < 0.002 && n[SPRIG] < SHARE.SPRIG * 0.6); assert.deepEqual(share(SHARE.FROM, 0.5), [0, 0, 0]);
  const open = all(W({ canopy: () => 0.1 })); assert.equal(open.at.length + open.sprigs.length, 0);
});

test('a gap over a trail is still woods; well out in a meadow is not', () => {
  const near = all(W({ canopy: (x, z) => (Math.abs(z) < 4 ? 0 : 1), trail: false }), 0.85, 2), far = all(W({ canopy: (x) => (x > 30 ? 1 : 0), trail: false }), 0.85, 2);
  assert.ok(near.sprigs.filter((s) => Math.abs(s[2]) < 2).length > 5); assert.equal(far.sprigs.length + far.at.length, 0);
});

test('the tread stays clear: sticks by their whole reach, a few leaves over the edge and no farther; nothing in water or on cliffs', () => {
  const { at, sprigs } = all(W({ leafy: 0.6 })); assert.ok(at.length > 300 && sprigs.length > 300);
  for (const [, , z, s, k] of at) assert.ok(Math.abs(z) - 0.8 >= (k === STICK ? SHARE.SIDE + s * 0.5 : -SHARE.LEAF_IN) - 1e-4);
  assert.ok(at.some(([, , z, , k]) => k === LEAVES && Math.abs(z) < 0.8)); for (const s of sprigs) assert.ok(Math.abs(s[2]) > 0.8 + SHARE.SIDE);
  for (const w of [W({ blocked: () => true }), W({ n: { x: 0.9, y: 0.436, z: 0 } })]) { const r = all(w, 0.85, 2); assert.equal(r.at.length + r.sprigs.length, 0); }
});

test('the same floor every time, and no piece twice where squares meet', () => {
  const w = W(), a = strewChunk(w, 2, -3, 0.85), b = strewChunk(w, 2, -3, 0.85); assert.deepEqual(a, b);
  const seen = new Set(), { sprigs } = all(w, 0.85, 3); for (const s of sprigs) seen.add(`${s[0]},${s[2]}`); assert.equal(seen.size, sprigs.length);
});

test('colours: sticks and leaves are browns, every one duller than snow and lighter than coal', () => {
  for (const k of [STICK, LEAVES]) for (let t = 0; t <= 1; t += 0.1) { const [r, g, b] = colourOf(k, t); assert.ok(r > g && g > b && r < 0.35 && b > 0.02); }
});

test('a fallen leaf is as long as a leaf, and of the colours of the painted litter it lies on', () => {
  const p = strewGeometry().attributes.leaves; for (let i = 0; i < p.count; i += 4) { const l = Math.hypot(p.getX(i + 3) - p.getX(i), p.getZ(i + 3) - p.getZ(i)), w = Math.hypot(p.getX(i + 2) - p.getX(i + 1), p.getZ(i + 2) - p.getZ(i + 1)); assert.ok(l > 0.05 && l < 0.09 && w > l * 0.35 && w < l * 0.75, `${l} x ${w}`); }
  // no redder than the reddest leaf in the litter, nor yellower than its palest
  const red = ([r, g]) => r / g; for (let t = 0; t <= 1; t += 0.1) { const k = red(colourOf(LEAVES, t)); assert.ok(k > red(LYING.TAN) * 0.95 && k < red(LYING.RUST) * 1.05, `${t}: ${k}`); }
});

test('shapes: a stick a metre long at size 1 and thin, leaves flat on the ground, a sprig ankle high', () => {
  const g = strewGeometry(), box = (a) => new THREE.Box3().setFromBufferAttribute(a), s = box(g.attributes.position), l = box(g.attributes.leaves);
  assert.ok(Math.abs(s.max.x - s.min.x - 1) < 0.05 && s.max.y < 0.2); assert.ok(l.max.y < 0.07 && l.min.y > 0); const p = sprigGeometry(); p.computeBoundingBox(); assert.ok(p.boundingBox.max.y > 0.2 && p.boundingBox.max.y < 0.4, String(p.boundingBox.max.y));
});

test('shared corners draw the very same triangles', () => {
  for (const f of [fernGeometry, shrubGeometry]) {
    const a = f(), b = shared(f()); assert.equal(b.index.count, a.attributes.position.count); assert.ok(b.attributes.position.count <= a.attributes.position.count * 0.67);
    for (const k of Object.keys(a.attributes)) for (let i = 0; i < b.index.count; i++) for (let c = 0; c < a.attributes[k].itemSize; c++) assert.equal(b.attributes[k].array[b.index.array[i] * a.attributes[k].itemSize + c], a.attributes[k].array[i * a.attributes[k].itemSize + c]);
  }
});

// a world for the real classes, and a phone's camera at the origin turned by yaw
const world = { canopyAt: () => 0.8, leafyAt: () => 0.3, dryAt: () => 0, terrain: { has: () => true }, ground: () => 0, normal: () => ({ x: 0, y: 1, z: 0 }), index: { nearest: () => null }, features: null, wet: () => false, nearLift: () => false };
const camera = (yaw) => { const c = new THREE.PerspectiveCamera(65, 412 / 890, 0.1, 5000); c.position.set(0, 2.2, 0); c.rotation.set(-0.25, yaw, 0, 'YXZ'); c.updateMatrixWorld(); c.updateProjectionMatrix(); return c; };
const drawn = (im) => { const s = new Set(), e = im.instanceMatrix.array; for (let i = 0; i < im.count; i++) s.add(`${e[i * 16 + 12].toFixed(2)},${e[i * 16 + 14].toFixed(2)}`); return s; };
const seen = (cam, x, z) => { const p = new THREE.Vector3(x, 0.2, z).project(cam); return p.z < 1 && p.z > -1 && Math.abs(p.x) < 1 && Math.abs(p.y) < 1; };

test('undergrowth: all that is in view is drawn, whichever way you turn, and most of what is behind you is not', () => {
  const U = new Understory(new THREE.Scene()), T = new Strew(new THREE.Scene()), S = UNDER.low.S, R = UNDER.low.R; U.setQuality('low'); T.setQuality('low');
  const plants = [], sprigs = []; for (let i = -4; i < 4; i++) for (let j = -4; j < 4; j++) { const v = Understory.view(world), a = plantUnder(v, i, j, S).ferns; for (let k = 0; k < a.length; k += 6) if (Math.hypot(a[k], a[k + 2]) < R) plants.push([a[k], a[k + 2]]); }
  for (let i = -5; i < 5; i++) for (let j = -5; j < 5; j++) { const a = strewChunk(Strew.view(world), i, j, STREW.low.S).sprigs; for (let k = 0; k < a.length; k += 8) if (Math.hypot(a[k], a[k + 2]) < STREW.low.R) sprigs.push([a[k], a[k + 2]]); }
  for (const yaw of [0, 0.05, 0.5, 2, -2.6]) {
    const cam = camera(yaw); for (let k = 0; k < 3; k++) { U.update(world, 0, 0, 1e4, cam); T.update(world, 0, 0, 1e4, cam); }
    for (const [im, list] of [[U.meshes[0], plants], [T.sprigs, sprigs]]) { const d = drawn(im), must = list.filter(([x, z]) => seen(cam, x, z)); assert.ok(must.length > 10); for (const [x, z] of must) assert.ok(d.has(`${x.toFixed(2)},${z.toFixed(2)}`), `${im.name} at ${x.toFixed(1)}, ${z.toFixed(1)} missing at ${yaw}`); assert.ok(d.size < list.length * 0.55, `${im.name}: ${d.size} of ${list.length} drawn`); }
  }
  const { count } = T.sprigs, n = T.mesh.geometry.instanceCount; assert.ok(count > 50 && count <= STREW.low.SPRIGS && n > 5 && n <= STREW.low.MAX, `${count} sprigs, ${n} pieces`);
  // low and wide, no two alike: a carpet, not a row of balls
  const e = T.sprigs.instanceMatrix.array, len = (i, c) => Math.hypot(...e.subarray(i * 16 + c * 4, i * 16 + c * 4 + 3)), low = [], wide = []; for (let i = 0; i < count; i++) { const [x, y, z] = [len(i, 0), len(i, 1), len(i, 2)]; low.push(y / Math.sqrt(x * z)); wide.push(Math.max(x, z) / Math.min(x, z)); }
  const mean = (a) => a.reduce((p, v) => p + v) / a.length; assert.ok(Math.max(...low) < 1.06 && mean(low) < 0.62, `as high as ${mean(low).toFixed(2)} of their width`); assert.ok(mean(wide) > 1.2, 'longer one way'); assert.ok(new Set(low.map((v) => v.toFixed(3))).size > count * 0.5);
  T.update({ ...world, dryAt: () => 1 }, 0, 0, 1e4, camera(0)); assert.equal(T.sprigs.count, 0, 'none in the desert');
});

test('cheap enough for phones: a full wood on Low stays under 9,000 triangles', () => {
  const tri = sprigGeometry().index.count / 3; assert.ok(tri <= 6); assert.ok(STREW.low.SPRIGS * tri + STREW.low.MAX * 16 < 9000);
});
