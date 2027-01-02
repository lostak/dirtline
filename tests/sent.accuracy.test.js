import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { sent } from '../src/sent.js';
import { thinRun, thinning } from '../src/lod.js';
import { DetailIndex, rootsToStones } from '../src/detail.js';
import { facadeGeometry, facading, mesh, buildingMesh, Buildings } from '../src/buildings.js';
import { Bridges } from '../src/bridges.js';
import { Gardens } from '../src/gardens.js';
import { pxToLat, pxToLon, segD2 } from '../src/geo.js';
import { TreadIndex } from '../src/trails.js';
import { World } from '../src/world.js';

test('sent: just the items in use go to the graphics chip, and nothing at all when there are none', () => {
  const a = new THREE.InstancedBufferAttribute(new Float32Array(1600), 16), b = new THREE.InstancedBufferAttribute(new Float32Array(300), 3);
  sent(7, a, b); assert.deepEqual(a.updateRanges, [{ start: 0, count: 112 }]); assert.deepEqual(b.updateRanges, [{ start: 0, count: 21 }]); assert.equal(a.version, 1);
  sent(9, a); assert.deepEqual(a.updateRanges, [{ start: 0, count: 144 }], 'one range, however often it is laid out before it is drawn');
  sent(0, a); assert.equal(a.version, 2); assert.equal(a.updateRanges[0].count, 144, 'an empty range would be taken for everything');
});

test('built a step at a time, a trail and a house front come out just as in one go', () => {
  const pts = Array.from({ length: 200 }, (_, i) => ({ x: i * 1.5, z: Math.sin(i / 9) * 6 })), h = (x, z) => Math.sin(x / 7) + z * 0.1; let steps = 0, s; const job = thinning(pts, h, { side: 1 }); while (!(s = job.next()).done) steps++;
  assert.ok(steps > 100 && s.value.length > 20); assert.deepEqual(s.value, thinRun(pts, h, { side: 1 }));
  const M = mesh(); for (let i = 0; i < 60; i++) buildingMesh({ id: i, h: 7, holes: [], outer: [[i * 20, 0], [i * 20 + 11, 0], [i * 20 + 11, 9], [i * 20, 9]] }, 0, M); const g = facadeGeometry(M), it = facading(M); let n = 0, r; while (!(r = it.next()).done) n++;
  assert.ok(n > 1, `${n} steps`); for (const k of Object.keys(g.attributes)) assert.deepEqual(r.value.attributes[k].array, g.attributes[k].array, k); assert.deepEqual(r.value.index.array, g.index.array);
});

// a tile's trees go in over many frames
const wood = (n) => {
  const w = Object.create(World.prototype), t = { key: 'a', tx: 8000, ty: 6000, ring: 0, bounds: [-1000, 1000, -1000, 1000] }, asked = [], raw = new Float32Array(n * 3).map((_, i) => (i % 3 === 2 ? 1 : ((i * 7919) % 997) / 997));
  Object.assign(w, { frame: { lat0: pxToLat(6000.5 * 256, 14), lon0: pxToLon(8000.5 * 256, 14), kx: 81000, kz: 111000 }, tiles: new Map([['a', t]]), uploadQueue: [], root: new THREE.Group(), treeGrid: new Map(), stats: { trees: 0 }, q: { treeLod: 1, treeChunks: 2 }, focus: null, treeMat: new THREE.MeshBasicMaterial(), index: { nearest: () => null }, terrain: { ground: () => 100 },
    nearLift: () => false, buildings: { walled: () => false }, bridges: { on: () => false }, liftFoot: () => false, tableNear: () => false, dryAt: () => 0, leafyAt: () => 0.4, canopyAt: () => 0.5, roomAt: () => 5, wet: (x) => x < -500, gardens: { on: () => false, *surveyed(x, z) { asked.push([x, z]); yield; } }, pave: { *surveyed() { yield; } } });
  return { w, t, raw, asked };
};
test('trees are planted a few at a time: the old ones stand until the new ones are all there, and they are the same as in one go', () => {
  const { w, t, raw, asked } = wood(3000); w.plantSoon(t, raw); assert.equal(t.trees, undefined); let turns = 0;
  while (w.uploadQueue.length) { const from = performance.now(); w.nextUpload()(); turns++; if (w.uploadQueue.length) assert.equal(t.trees, undefined, 'nothing half done'); assert.ok(performance.now() - from < 60); }
  assert.ok(turns > 1, `${turns} turns`); assert.equal(asked.length, 3000); assert.equal(t.planting, null); const pts = [...t.treePts], old = t.trees; assert.equal(w.stats.trees, pts.length / 4); assert.ok(pts.length > 4000 && pts.every((v, i) => i % 4 || v >= -500), 'none in the wet');
  w.plantSoon(t, raw); w.nextUpload()(); assert.ok(t.trees === old && t.treePts, 'still there'); w.plantSoon(t, raw); while (w.uploadQueue.length) w.nextUpload()();   // (asked for again half way: only the last one counts)
  assert.notEqual(t.trees, old); assert.equal(w.root.children.length, 1); assert.deepEqual([...t.treePts], pts); assert.equal(w.stats.trees, pts.length / 4);
  const o = wood(3000); o.w.plantTrees(o.t, o.raw); assert.deepEqual([...o.t.treePts], pts); assert.equal(o.t.trees.children.length, t.trees.children.length);
  w.plantSoon(t, raw); w.tiles.delete('a'); while (w.uploadQueue.length) w.nextUpload()(); assert.deepEqual([...t.treePts], pts, 'a tile that has gone is left alone');
});

test('gardens: planned house by house, on() then answers the same as when it plans them itself', () => {
  const make = () => { const houses = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, h: 6, base: 100, top: 106, holes: [], style: {}, outer: [[(i % 4) * 26, Math.floor(i / 4) * 30], [(i % 4) * 26 + 11, Math.floor(i / 4) * 30], [(i % 4) * 26 + 11, Math.floor(i / 4) * 30 + 9], [(i % 4) * 26, Math.floor(i / 4) * 30 + 9]] }));
    const road = { pts: [[-20, 22], [110, 22]], w: 5, cls: 'residential', id: 1 }; const G = new Gardens({ region: 'alps', roads: () => ({ near: () => [road], at: () => null }), free: () => true, ground: () => 100, town: () => 0, door: () => null }); G.set(houses); return G; };
  const a = make(), b = make(); let steps = 0, on = 0; for (let x = -10; x < 110; x += 1.5) for (let z = -10; z < 90; z += 1.5) { for (const _ of a.surveyed(x, z)) steps++; const had = a.plans.size + a.kept.size, q = a.on(x, z, 0.9); assert.equal(a.plans.size + a.kept.size, had, 'nothing left to plan'); assert.equal(q, b.on(x, z, 0.9)); if (q) on++; }
  assert.ok(steps >= 24 && on > 0, `${steps} steps, ${on} spots taken`);
});

test('bridges: joined a square a call when time is short, and all of them at last', () => {
  const root = new THREE.Group(), B = new Bridges(root); B.list = [0, 1, 2].map((i) => ({ x0: i * 900, x1: i * 900 + 8, z0: 0, z1: 0, geo: { pos: new Float32Array(9).map((_, k) => k % 4), col: new Float32Array(9), nrm: new Float32Array(9), wood: new Float32Array(9) } }));
  B.dirty = true; B.joinLater = true; let calls = 0; while (B.dirty && calls < 20) { B.build(() => 0, () => 0, 0); calls++; } assert.equal(root.children.length, 3); assert.equal(calls, 3); const m = [...root.children];
  B.list[1].geo = { ...B.list[1].geo }; B.joinLater = B.dirty = true; while (B.dirty) B.build(() => 0, () => 0, 0); assert.deepEqual(m.map((q) => root.children.includes(q)), [true, false, true], 'only the square that changed');
});

test('the trails\' grid: a cell knows every stretch that reaches it, is only filled when asked about, and keeps nothing for open ground', () => {
  let s = 11; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, T = Array.from({ length: 14 }, (_, id) => { let x = (r() - 0.5) * 900, z = (r() - 0.5) * 900, a = r() * 6; const pts = [{ x, z }]; for (let i = 0; i < 60; i++) { a += r() - 0.5; const d = 2 + r() * 30; x += Math.cos(a) * d; z += Math.sin(a) * d; pts.push({ x, z }); } return { id, kind: 'mtb', width: 1 + r() * 2, pts }; });
  const I = new TreadIndex(T); assert.equal(I.map.size, 0); let hits = 0;
  for (let k = 0; k < 6000; k++) {
    const x = (r() - 0.5) * 1500, z = (r() - 0.5) * 1500, got = I.at(Math.floor(x / 8), Math.floor(z / 8)), want = I.of.map((_, i) => [I.seg(i), i]).filter(([q]) => segD2(x, z, q.ax, q.az, q.ax + q.ux * q.L, q.az + q.uz * q.L) < q.R ** 2).map(([, i]) => i);
    assert.ok(want.every((i) => got.includes(i)), `(${x}, ${z}): ${want} of ${got}`); hits += want.length; assert.ok(got.every((v, i) => !i || v > got[i - 1]), 'in order');
  }
  assert.ok(hits > 100); const n = I.map.size; I.at(90000 / 8, 3); I.height(() => 5, 80000, 80000); assert.equal(I.map.size, n);
  // height: the same wherever one asks from, however often
  const g = (x, z) => 100 + x * 0.1 + Math.sin(z / 20); const J = new TreadIndex(T); for (let k = 0; k < 500; k++) { const p = T[k % 14].pts[k % 60]; assert.equal(I.height(g, p.x + 1, p.z), J.height(g, p.x + 1, p.z)); }
});

test('roots turned to stones square by square: the same ones as in one go, once a tile, and none forgotten', () => {
  let s = 5; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, items = Array.from({ length: 4000 }, () => ({ kind: r() < 0.7 ? 'root' : 'rock', x: (r() - 0.5) * 2600, z: (r() - 0.5) * 2600, dx: 1, dz: 0, len: 1, th: 0.05, r: 0.2, tone: r() }));
  const make = () => { const w = Object.create(World.prototype), t = { key: 'a', tx: 8000, ty: 6000, ring: 0 }; Object.assign(w, { frame: { lat0: pxToLat(6000.5 * 256, 14), lon0: pxToLon(8000.5 * 256, 14), kx: 81000, kz: 111000 }, trails: [], detail: new DetailIndex(items.map((o) => ({ ...o }))), tiles: new Map([['a', t]]), uploadQueue: [], dryAt: () => 0, canopyAt: (x, z) => (Math.sin(x / 90) + Math.cos(z / 70) > 0 ? 0.9 : 0.1), rocks: null }); return { w, t }; };
  const a = make(), b = make(), list = (w) => w.detail.items.map((o) => [o.kind, o.x.toFixed(3), o.z.toFixed(3)].join()).sort(); a.w.rootsHere(a.t); b.w.rootsSoon(b.t); assert.equal(b.w.detail.items.length, 4000); while (b.w.uploadQueue.length) b.w.nextUpload()();
  assert.deepEqual(list(b.w), list(a.w)); const [x0, x1, z0, z1] = a.w.tileRect(a.t), was = items.filter((o) => o.x >= x0 && o.x < x1 && o.z >= z0 && o.z < z1), [gone, stones] = rootsToStones(was, a.w.canopyAt);
  assert.ok(gone.length > 200 && stones.length > 50); assert.equal(a.w.detail.items.length, 4000 - gone.length + stones.length);
});

test('houses set down again: only the squares that hold one in a box', () => {
  const B = new Buildings(new THREE.Group()), h = (id, x, z) => ({ id, h: 5, holes: [], outer: [[x, z], [x + 8, z], [x + 8, z + 8], [x, z + 8]] }); B.set([h(1, 10, 10), h(2, 500, 700), h(3, 3000, 10), h(4, 3000, 900)]); B.build(() => 0); assert.equal(B.queue.length, 0); const n = B.chunks.size; assert.ok(n > 1);
  B.redo([[200, 300, 200, 300]]); assert.equal(B.queue.length, 0, 'between two houses'); B.redo([[2990, 3010, 0, 20], [200, 210, 0, 5]]); assert.equal(B.queue.length, 1); assert.ok(B.queue[0].bs.some((b) => b.id === 3)); B.redo([[-1e4, 1e4, -1e4, 1e4]]); assert.equal(B.queue.length, n);
});

test('a phone that draws few frames still gets things built: a share of its time, not a few ms a frame', () => {
  const w = Object.create(World.prototype), at = (ms) => { w.frameMs = ms; return w.slice(3); }; assert.equal(at(16), 3); assert.equal(at(30), 3); assert.ok(at(100) >= 8 && at(100) <= 15); assert.ok(at(1000) >= 50 && at(1000) <= 80);
  // 60 stretches of trail of 0.3 s each, one frame a second: seconds for each, where 3 ms a frame would take minutes
  assert.ok(300 / at(1000) < 8);
});
