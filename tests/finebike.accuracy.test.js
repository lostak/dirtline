// Your own bike and rider in the finer cut (src/bikeparts.js FINE, src/body.js FINE): the same bike and the same body, rounder and with
// a chain of links; solid, clear of the tyres, and no more for the shadow or a friend than before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { bikeParts, chain, FINE, TYRES, HB0, PIVOT, HUB } from '../src/bikeparts.js';
import { between, BONES } from '../src/body.js';
import { buildRider, disposeRider, recut, setFirstPerson } from '../src/model.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), KINDS = ['trail', 'dh', 'jump'];
const verts = (g, o = V(0, 0, 0)) => Array.from({ length: g.attributes.position.count }, (_, i) => V().fromBufferAttribute(g.attributes.position, i).add(o));
const each = (o, f, name = '') => { if (o && o.isBufferGeometry) f(o, name); else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) each(v, f, `${name}.${k}`); };
const tris = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
const volume = (g) => { const P = g.attributes.position, I = g.index; let v = 0; const a = V(), b = V(), c = V(); for (let i = 0; i < I.count; i += 3) { a.fromBufferAttribute(P, I.getX(i)); b.fromBufferAttribute(P, I.getX(i + 1)); c.fromBufferAttribute(P, I.getX(i + 2)); v += a.dot(b.cross(c)) / 6; } return v; };

test('the finer bike is the same bike: every part is there, as big as it was, whole and facing outwards', () => {
  for (const kind of KINDS) {
    const A = {}, B = {}; each(bikeParts(kind), (g, n) => (A[n] = g)); each(bikeParts(kind, 2), (g, n) => (B[n] = g)); assert.deepEqual(Object.keys(B).sort(), Object.keys(A).sort());
    for (const [n, g] of Object.entries(B)) {
      const N = g.attributes.normal; for (let i = 0; i < N.count; i++) { const l = Math.hypot(N.getX(i), N.getY(i), N.getZ(i)); assert.ok(Math.abs(l - 1) < 0.02, `${kind}${n} normal ${l}`); }
      assert.ok(volume(g) > 0, `${kind}${n} faces outwards`);
      const a = new THREE.Box3().setFromBufferAttribute(A[n].attributes.position), b = new THREE.Box3().setFromBufferAttribute(g.attributes.position), chained = n === '.rear.parts' ? 0.045 : 0.006;
      if (n === '.bike.parts') a.union(new THREE.Box3(V(0.075, 0.33 - 0.0923, 0.1 - 0.0923), V(0.085, 0.33 + 0.0923, 0.1)));   // the chain round the ring in front is new
      for (const k of ['min', 'max']) assert.ok(a[k].distanceTo(b[k]) < chained, `${kind}${n} ${k} ${a[k].toArray()} ${b[k].toArray()}`);
    }
  }
});

test('a rim lit as it is shaped: its light turns evenly round the wheel, its faces look the way their triangles do', () => {
  const g = bikeParts('trail', 2).wheels[1].rim, P = g.attributes.position, N = g.attributes.normal, a = V(), b = V(), c = V(), n = V(); let seen = 0;
  for (let i = 0; i < FINE.ROUND * 6 * 2; i++) { const [p, q, r] = [0, 1, 2].map((k) => g.index.getX(i * 3 + k)); a.fromBufferAttribute(P, p); b.fromBufferAttribute(P, q).sub(a); c.fromBufferAttribute(P, r).sub(a); n.crossVectors(b, c); if (n.length() < 1e-9) continue; n.normalize(); assert.ok(n.dot(V().fromBufferAttribute(N, p)) > 0.99); seen++; }
  assert.equal(seen, FINE.ROUND * 6 * 2);
});

test('nothing touches a tyre, the chain neither; the knobs stand as high as the wheel the ride rolls on', () => {
  for (const kind of KINDS) {
    const B = bikeParts(kind, 2), T = TYRES[kind], hits = (p, hub) => Math.hypot(Math.hypot(p.y - hub.y, p.z - hub.z) - T.R, p.x) < T.r + T.KNOB;
    const all = [[B.bike, V(0, 0, 0)], [B.front, HB0], [B.lowers, HB0], [B.rear, PIVOT]].flatMap(([set, o]) => Object.values(set).flatMap((g) => verts(g, o)));
    for (const p of all) for (const k of ['rear', 'front']) assert.ok(!hits(p, HUB[k]), `${kind}: ${k} tyre meets ${p.toArray().map((v) => v.toFixed(3))}`);
    for (const w of B.wheels) assert.ok(Math.abs(Math.max(...verts(w.parts).map((p) => Math.hypot(p.y, p.z))) - (T.R + T.r + T.KNOB)) < 0.002, kind);
  }
});

test('a chain is links of half an inch, end to end along its way, wide and narrow in turn', () => {
  const path = [[0.08, 0, 0], [0.08, 0, FINE.LINK * 20], [0.08, FINE.LINK * 10, FINE.LINK * 20]], C = chain(path); assert.equal(C.length, 30 * 3);
  const mid = (g) => { g.computeBoundingBox(); return g.boundingBox.getCenter(V()); }, wide = (i) => mid(C[i * 3 + 1]).x - mid(C[i * 3]).x;
  for (let i = 0; i < 30; i++) {
    const m = mid(C[i * 3]).add(mid(C[i * 3 + 1])).multiplyScalar(0.5), d = (i + 0.5) * FINE.LINK, want = d < 20 * FINE.LINK ? V(0.08, 0, d) : V(0.08, d - 20 * FINE.LINK, 20 * FINE.LINK); assert.ok(m.distanceTo(want) < 1e-6, `link ${i}`);
    assert.ok(Math.abs(wide(i) - (i % 2 ? 0.0044 : 0.0066)) < 1e-6);
  }
  // on the bike it lies on the ring in front and on a sprocket behind
  for (const kind of KINDS) { const B = bikeParts(kind, 2), on = (set, o, x, y, z, r) => { const p = Object.values(set).flatMap((g) => verts(g, o)); for (let i = 1; i < 6; i++) { const a = i / 6 * Math.PI * (z > 0.3 ? 1 : -1) * 0.8, at = V(x, y + Math.cos(a) * r, z + Math.sin(a) * r); assert.ok(p.some((q) => q.distanceTo(at) < 0.011), `${kind} ${z} ${i}`); } }; on(B.bike, V(0, 0, 0), 0.08, 0.33, 0.1, 0.088); if (kind === 'jump') on(B.rear, PIVOT, 0.08, 0.37, 0.59, 0.0405); }
});

test('the finer clothes fit the same body and the same joints', () => {
  const R = [1, 2].map((detail) => buildRider({ detail })), box = (g) => new THREE.Box3().setFromBufferAttribute(g.attributes.position);
  for (let k = 0; k < 3; k++) {
    const [a, b] = R.map((r) => r.userData.skin.meshes[k].geometry), A = box(a), C = box(b); for (const m of ['min', 'max']) assert.ok(A[m].distanceTo(C[m]) < 0.012, `${k} ${m} ${A[m].distanceTo(C[m])}`); assert.ok(tris(b) > tris(a) * 2);
    const W = b.attributes.skinWeight, J = b.attributes.skinIndex; for (let i = 0; i < W.count; i++) { assert.ok(Math.abs(W.getX(i) + W.getY(i) + W.getZ(i) + W.getW(i) - 1) < 1e-5); assert.ok(J.getX(i) < BONES.length); }
    assert.ok(volume(b) > 0 && Math.abs(volume(b) / volume(a) - 1) < 0.06, `${k}: as much of it`);
  }
  // from your own eyes: only the sleeves from the elbow on, in both
  const own = R.map((r) => { const s = r.userData.skin; s.own(true); const g = s.meshes[0].geometry, P = g.attributes.position, b = new THREE.Box3(); for (let i = 0; i < g.index.count; i++) b.expandByPoint(V().fromBufferAttribute(P, g.index.getX(i))); s.own(false); return b; });
  for (const m of ['min', 'max']) assert.ok(own[0][m].distanceTo(own[1][m]) < 0.03, `sleeves ${m} ${own[0][m].toArray()} ${own[1][m].toArray()}`);
  R.forEach(disposeRider);
});

test('rows between rows: through every one that was given, no further out than they go', () => {
  const rows = [[0, 1], [1, 3], [2, 2], [4, 2]], out = between(rows, 2); assert.equal(out.length, 7); rows.forEach((r, i) => assert.deepEqual(out[i * 2], r)); for (const [, v] of out) assert.ok(v > 0.8 && v < 3.3); assert.equal(between(rows, 1), rows);
});

test('only the one that is seen from close by pays for it: a friend is as light as before, the shadow and the far view of yours nearly so', () => {
  const [friend, you] = [buildRider(), buildRider({ detail: 2 })], u = (r) => r.userData.whole.geometry.userData; assert.ok(u(friend).full / 3 < 14500); assert.ok(u(you).full > u(friend).full * 2.5); assert.ok(u(you).less / 3 < 12500, `${u(you).less / 3}`);
  let n = 0; you.traverse((o) => { if (o.isMesh && o.visible) n += o.geometry.userData.full ? o.geometry.userData.full / 3 : tris(o.geometry); }); assert.ok(n < 85000, `${n} triangles, you and your bike`);
  // over the same outline
  const g = you.userData.whole.geometry, b = (from, to) => { const o = new THREE.Box3(); for (let i = from; i < to; i++) if (g.attributes.skinIndex.getX(g.index.getX(i)) === 0) o.expandByPoint(V().fromBufferAttribute(g.attributes.position, g.index.getX(i))); return o; }, A = b(0, u(you).full), C = b(u(you).full, u(you).full + u(you).less); for (const k of ['min', 'max']) assert.ok(A[k].distanceTo(C[k]) < 0.05);
  assert.notEqual(buildRider({ detail: 2, bike: 'dh' }).userData.whole.geometry, g); assert.equal(buildRider({ detail: 2 }).userData.whole.geometry, g, 'shared');
});

test('changing the setting while you ride changes the shapes and nothing else: no material is made anew, your own eyes stay your own', () => {
  const r = buildRider({ bike: 'dh' }), u = r.userData, fine = buildRider({ bike: 'dh', detail: 2 }).userData, plain = buildRider({ bike: 'dh' }).userData, mats = () => { const m = []; r.traverse((o) => { if (o.isMesh) m.push(o.material); }); return m; }, was = mats(), bones = u.whole.skeleton;
  const same = (o) => { assert.equal(u.whole.geometry, o.whole.geometry); u.skin.meshes.forEach((m, i) => assert.equal(m.geometry, o.skin.meshes[i].geometry)); u.skin.unseen.forEach((m, i) => assert.equal(m.geometry, o.skin.unseen[i].geometry)); };
  recut(r, 2); same(fine); assert.deepEqual(mats(), was); assert.equal(u.whole.skeleton, bones);
  setFirstPerson(r, true); setFirstPerson(fine.whole.parent.parent, true); same(fine); recut(r, 1); setFirstPerson(plain.whole.parent.parent, true); same(plain); setFirstPerson(r, false); setFirstPerson(plain.whole.parent.parent, false); same(plain); recut(r, 1); same(plain); assert.equal(u.detail, 1);
});
