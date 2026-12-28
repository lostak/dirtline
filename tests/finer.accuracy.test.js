// High-poly shapes made from the plain ones (src/finer.js): no gaps, flat where it was flat, round only toward the edges, as tall as before, and only near you
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import '../src/scene.js';
import { FINER, finer, outward, uneven } from '../src/finer.js';
import { CLOSE, TrailDetailView, cutBelow, rockGeometry, seatY } from '../src/rocks.js';
import { CRAGS, Crags, cragGeometry } from '../src/crags.js';
import { treeGeometries } from '../src/world.js';
import { DEBRIS, FOREST, Forest } from '../src/forest.js';

const tri = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
function edges(P, near = 5e-4) { const id = new Map(), at = (i) => { const c = [0, 1, 2].map((k) => Math.round(P[i * 3 + k] / near)); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let d = -1; d < 2; d++) { const q = id.get(`${c[0] + a},${c[1] + b},${c[2] + d}`); if (q !== undefined) return q; } id.set(c.join(), id.size); return id.size - 1; }; const E = new Map(); for (let t = 0; t < P.length / 3; t += 3) { const v = [at(t), at(t + 1), at(t + 2)]; for (let k = 0; k < 3; k++) { const a = v[k], b = v[(k + 1) % 3]; if (a !== b) E.set(`${a}>${b}`, (E.get(`${a}>${b}`) || 0) + 1); } } let open = 0; for (const [e, n] of E) { const [a, b] = e.split('>'); if ((E.get(`${b}>${a}`) || 0) !== n) open++; } return open; }
const volume = (P) => { let v = 0; for (let i = 0; i < P.length; i += 9) v += (P[i] * (P[i + 4] * P[i + 8] - P[i + 5] * P[i + 7]) - P[i + 1] * (P[i + 3] * P[i + 8] - P[i + 5] * P[i + 6]) + P[i + 2] * (P[i + 3] * P[i + 7] - P[i + 4] * P[i + 6])) / 6; return v; };
const plain = (g) => { for (const n of ['normal', 'uv']) g.deleteAttribute(n); return g; };

test('a ball of 20 faces becomes nearly a ball; a flat thing stays flat; nothing tears open', () => {
  const ico = plain(new THREE.IcosahedronGeometry(1, 0)), off = (g) => { const P = g.attributes.position.array; let w = 0; for (let i = 0; i < P.length; i += 9) w = Math.max(w, Math.abs(1 - Math.hypot((P[i] + P[i + 3] + P[i + 6]) / 3, (P[i + 1] + P[i + 4] + P[i + 7]) / 3, (P[i + 2] + P[i + 5] + P[i + 8]) / 3))); return w; }, fine = finer(ico, 4, { round: 1, rough: 0 });
  assert.equal(tri(fine), 20 * 16); assert.ok(off(ico) > 0.2 && off(fine) < 0.1, `${off(ico)} -> ${off(fine)}`); assert.equal(edges(fine.attributes.position.array), 0);
  const pane = new THREE.BufferGeometry(); pane.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], 3)); const P = finer(pane, 3, { rough: 0 }).attributes.position.array; for (let i = 2; i < P.length; i += 3) assert.equal(P[i], 0); let area = 0; for (let i = 0; i < P.length; i += 9) area += Math.abs((P[i + 3] - P[i]) * (P[i + 7] - P[i + 1]) - (P[i + 6] - P[i]) * (P[i + 4] - P[i + 1])) / 2; assert.ok(Math.abs(area - 1) < 1e-6);
  const N = outward(ico.attributes.position.array); for (let i = 0; i < 60; i++) assert.ok(Math.abs(N[i * 3] * ico.attributes.position.array[i * 3] + N[i * 3 + 1] * ico.attributes.position.array[i * 3 + 1] + N[i * 3 + 2] * ico.attributes.position.array[i * 3 + 2] - 1) < 1e-5);
  for (let i = 0; i < 500; i++) assert.ok(Math.abs(uneven(i * 0.31, i * 0.17, -i * 0.23)) <= 1);
});

test('a stone and a crag close to you: closed, about as big, nowhere far from the plain one, and every triangle keeps its texture\'s side', () => {
  for (const [near, far, most] of [[rockGeometry(3), rockGeometry(1), 0.07], [cragGeometry(1, 3), cragGeometry(1), 0.13], [rockGeometry(2), rockGeometry(1), 0.07]]) for (const n of near.attributes.alt ? ['position', 'alt'] : ['position']) {
    const A = near.attributes[n].array, B = far.attributes[n].array, a = new THREE.Box3().setFromArray(A), b = new THREE.Box3().setFromArray(B); assert.ok(A.length === B.length * 9 || A.length === B.length * 4);
    assert.equal(edges(A), 0, `${n}: no gap`); const v = volume(A) / volume(B); assert.ok(v > 1 && v < 1.22, `${v.toFixed(3)} of its volume`);
    for (const k of ['x', 'y', 'z']) { assert.ok(Math.abs(a.min[k] - b.min[k]) < most && Math.abs(a.max[k] - b.max[k]) < most, `${n} ${k}: ${a.min[k].toFixed(3)} ${b.min[k].toFixed(3)} ${a.max[k].toFixed(3)} ${b.max[k].toFixed(3)}`); }
    const W = near.attributes[n === 'alt' ? 'altWay' : 'way'].array; for (let i = 0; i < W.length; i += 3) assert.ok(W[i] === W[i + 1] && W[i] === W[i + 2] && [0, 1, 2].includes(W[i]));
  }
  for (const n of ['position', 'alt']) { const A = rockGeometry(3).attributes[n].array; let top = -1; for (let i = 1; i < A.length; i += 3) top = Math.max(top, A[i]); assert.ok(Math.abs(top - 1) < 1e-6, 'as tall as the bump the tires feel'); }
});

test('its light rolls over the edges: from one triangle to the next the way out turns far less than on the plain one', () => {
  const turn = (g) => { const N = g.attributes.normal.array; let s = 0; for (let i = 0; i < N.length; i += 9) for (const [a, b] of [[0, 3], [3, 6], [6, 0]]) s = Math.max(s, Math.acos(Math.min(1, N[i + a] * N[i + b] + N[i + a + 1] * N[i + b + 1] + N[i + a + 2] * N[i + b + 2]))); return s; };
  const mean = (g) => { const N = g.attributes.normal.array, P = g.attributes.position.array, by = new Map(); for (let i = 0; i < N.length; i += 3) { const k = [0, 1, 2].map((j) => P[i + j].toFixed(3)).join(); (by.get(k) || by.set(k, []).get(k)).push([N[i], N[i + 1], N[i + 2]]); } let s = 0, n = 0; for (const L of by.values()) for (const a of L) { s += Math.acos(Math.min(1, a[0] * L[0][0] + a[1] * L[0][1] + a[2] * L[0][2])); n++; } return s / n; };
  assert.ok(mean(rockGeometry(3)) < mean(rockGeometry(1)) / 3 && mean(cragGeometry(1, 3)) < mean(cragGeometry(1)) / 2); assert.ok(turn(rockGeometry(3)) < 1);
});

test('only those by you, only as many as there is room for, none on Low; what it costs at most', () => {
  assert.equal(FINER.FINE.low, 1); const items = Array.from({ length: 300 }, (_, i) => ({ kind: 'rock', x: (i % 20) * 3 - 30, z: Math.floor(i / 20) * 4 - 30, yaw: i, r: i % 7 ? 0.2 : 0.05, h: 0.1, tone: 0.4 })), index = { near: () => items };
  const run = (fine) => { const V = new TrailDetailView(new THREE.Group(), 60, fine); V.setIndex(index); V.update(0, 0, () => 0, () => null); return V; }, V = run(3), m = new THREE.Matrix4(), p = new THREE.Vector3(); assert.equal(run(1).close, null);
  const want = items.filter((q) => q.r > CLOSE.LEAST && Math.hypot(q.x, q.z) < CLOSE.R).length; assert.ok(want > 10 && V.close.count === Math.min(want, CLOSE.MOST)); assert.equal(V.close.count + V.rocks.count, 300); for (let i = 0; i < V.close.count; i++) { V.close.getMatrixAt(i, m); p.setFromMatrixPosition(m); assert.ok(Math.hypot(p.x, p.z) < CLOSE.R); }
  const w = { has: () => true, clear: () => true, open: () => true, ground: (x) => x * 1.7 }, C = new Crags(new THREE.Group(), w, { R: 300, fine: 3 }); for (let i = 0; i < 300; i++) C.update(0, 0, 50); assert.ok(C.close.count > 0 && C.close.count <= CRAGS.CLOSE.MOST); for (let i = 0; i < C.close.count; i++) { C.close.getMatrixAt(i, m); p.setFromMatrixPosition(m); assert.ok(Math.hypot(p.x, p.z) < CRAGS.CLOSE.R + CRAGS.MAX); }
  const most = CLOSE.MOST * tri(cutBelow(rockGeometry(3), seatY)) + CRAGS.CLOSE.MOST * tri(cragGeometry(1, 3)); assert.ok(most < 150000, `${most} triangles`);
});

test('trunks near you are round: ten sides or more, and the far ones as they were', () => {
  const round = (g) => { const P = g.attributes.position.array, F = g.attributes.aFol.array, a = new Set(); for (let i = 0; i < P.length / 3; i++) if (F[i * 3 + 2] < -0.5 && P[i * 3 + 1] < 0.6 && P[i * 3 + 1] > 0.5) a.add(Math.round(Math.atan2(P[i * 3 + 2], P[i * 3]) * 50)); return a.size; };
  for (const pines of [false, true]) { const G = treeGeometries(pines, false, 'maple'); assert.ok(round(G.coniferHero) >= 10 && round(G.broadHero) >= 10, `${round(G.coniferHero)} ${round(G.broadHero)}`); assert.ok(tri(G.conifer) < tri(G.coniferHero)); }
});

test('boulders in the woods: the ones by you are the finer ones, the same stones in the same places, and none is drawn twice or lost', () => {
  const box = new THREE.BoxGeometry(1, 1, 1), geos = { conifer: box, broad: box, coniferLo: box, broadLo: box, log: box, boulder: rockGeometry() }, w = { canopyAt: () => 0, has: () => true, clear: () => true, ground: (x) => 1000 + 0.9 * x };
  const run = (more) => { const f = new Forest(new THREE.Group(), w, { ...FOREST.medium, R: 90, L: 90, S: 4 }, { ...geos, ...more }, () => new THREE.MeshLambertMaterial()); for (let i = 0; i < 400; i++) f.update(0, 0, 50); f.look(null); return f; };
  const at = (im) => Array.from({ length: im.count }, (_, i) => Array.from(im.instanceMatrix.array.slice(i * 16, i * 16 + 16), (v) => v.toFixed(3)).join()), away = (r) => { const m = r.split(','); return Math.hypot(+m[12], +m[14]); };
  const plain = run({}), fine = run({ boulderClose: rockGeometry(3) }), all = at(plain.debris[1]), near = at(fine.close), far = at(fine.debris[1]); assert.equal(plain.close, null, 'Low has none');
  assert.ok(near.length > 5 && near.length <= DEBRIS.CLOSE.MOST && far.length > 20, `${near.length} near, ${far.length} far`); assert.deepEqual([...near, ...far].sort(), all.sort()); assert.equal(fine.boulders, plain.boulders);
  for (const r of near) assert.ok(away(r) < DEBRIS.CLOSE.R + 1); if (near.length < DEBRIS.CLOSE.MOST) for (const r of far) assert.ok(away(r) > DEBRIS.CLOSE.R - 1);
  assert.equal(fine.close.material, fine.debris[1].material, 'one look, one program'); const P = fine.close.geometry.attributes.position; for (let i = 0; i < P.count; i++) assert.ok(P.getY(i) >= DEBRIS.SUNK - 0.04 - 1e-6);
  assert.ok(P.count / 3 * DEBRIS.CLOSE.MOST < 130000, `${P.count / 3} triangles each`);
});
