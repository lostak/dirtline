// A rider's bike as one skin over its joints (src/onebike.js): every corner where the part it belongs to is, in the right coat, far from the
// map's middle too; fewer triangles from further off and for the shadow, and the outline still the same.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { buildRider, poseRider, poseFallen, jointsOf, disposeRider } from '../src/model.js';
import { bikeParts } from '../src/bikeparts.js';
import { COATS, LESS, fewer, coatMaterial } from '../src/onebike.js';

const pose = (r, at = [0, 0, 0]) => { r.position.set(...at); r.rotation.set(0.1, 2, 0.2, 'YXZ'); poseRider(r, { suspF: 0.08, suspR: 0.05, crank: 1.1, wheel: 3, steerAngle: 0.4 }); r.updateMatrixWorld(true); r.userData.whole.skeleton.update(); return r; };
const V = () => new THREE.Vector3();

test('each corner goes with its own part, also kilometres out on the map', () => {
  for (const at of [[0, 0, 0], [4321.7, 1870.3, -3987.1]]) {
    const r = pose(buildRider(), at), W = r.userData.whole, g = W.geometry, P = g.attributes.position, J = g.attributes.skinIndex, M = W.skeleton.boneMatrices, m = new THREE.Matrix4(), seen = new Set();
    for (let i = 0; i < P.count; i += 7) { const j = J.getX(i); seen.add(j); const want = V().fromBufferAttribute(P, i).applyMatrix4(W.skeleton.bones[j].matrixWorld), got = V().fromBufferAttribute(P, i).applyMatrix4(m.fromArray(M, j * 16)).applyMatrix4(W.matrixWorld); assert.ok(want.distanceTo(got) < 1e-4, `${want.distanceTo(got)}`); assert.equal(g.attributes.skinWeight.getX(i), 1); }
    assert.equal(seen.size, W.skeleton.bones.length); assert.equal(seen.size, 14);   // (the fourteenth: the saddle on its post)
    // nothing is culled that shows
    const s = W.boundingSphere; for (let i = 0; i < P.count; i += 11) assert.ok(V().fromBufferAttribute(P, i).applyMatrix4(m.fromArray(M, J.getX(i) * 16)).distanceTo(s.center) < s.radius);
  }
});

test('all the triangles of its parts, each in its coat; the wheels turn with the wheels, the bar with the fork', () => {
  const r = pose(buildRider()), g = r.userData.whole.geometry, B = bikeParts(), walk = (o) => (o.isBufferGeometry ? o.index.count : Object.values(o).reduce((a, q) => a + walk(q), 0)); assert.equal(g.userData.full, walk(B) + B.stay.index.count + B.arm.index.count + B.pedal.index.count, 'two stays, arms and pedals');
  const n = [0, 0, 0]; for (let i = 0; i < g.attributes.coat.count; i++) n[g.attributes.coat.getX(i)]++; const count = (k) => { let c = 0; const go = (o) => { for (const [q, v] of Object.entries(o)) if (!v.isBufferGeometry) go(v); else if (q === k) c += v.attributes.position.count; }; go(B); return c; }; assert.equal(n[COATS.rim], count('rim')); assert.equal(n[COATS.frame], count('frame') + 2 * B.stay.attributes.position.count);
  const [rear, front] = r.userData.wheels, S = r.userData.whole.skeleton, before = [...S.boneMatrices], turn = (w) => S.bones.indexOf(w) * 16; poseRider(r, { suspF: 0.08, suspR: 0.05, crank: 1.1, wheel: 4, steerAngle: 0.4 }); r.updateMatrixWorld(true); S.update(); for (const w of [rear, front]) assert.ok(Math.abs(S.boneMatrices[turn(w) + 5] - before[turn(w) + 5]) > 0.05); assert.ok(Math.abs(S.boneMatrices[5] - before[5]) < 1e-6, 'the frame does not');
});

test('fewer triangles far off and in the shadow, over the same outline; the full list is back afterwards', () => {
  const r = pose(buildRider()), W = r.userData.whole, g = W.geometry, { full, less } = g.userData; assert.ok(less < full * 0.7, `${less / 3} of ${full / 3}`); assert.equal(g.index.count, full + less);
  const box = (a, b) => { const o = new THREE.Box3(), p = V(), m = new THREE.Matrix4(); for (let i = a; i < b; i++) { const k = g.index.array[i]; o.expandByPoint(p.fromBufferAttribute(g.attributes.position, k).applyMatrix4(m.fromArray(W.skeleton.boneMatrices, g.attributes.skinIndex.getX(k) * 16))); } return o; }, A = box(0, full), C = box(full, full + less); for (const k of ['min', 'max']) assert.ok(A[k].distanceTo(C[k]) < 0.02, `${A[k].distanceTo(C[k])}`);
  const cam = new THREE.PerspectiveCamera(75, 0.5, 0.1, 100), look = (d) => { cam.position.set(0, 1, d); cam.updateMatrixWorld(true); W.onBeforeRender(null, null, cam, g); return g.drawRange.count; }; assert.equal(look(5), full); assert.equal(look(40), less); assert.equal(g.drawRange.start, full); assert.equal(look(5), full); assert.equal(g.drawRange.start, 0);
  W.onBeforeShadow(null, W, cam, cam, g); assert.equal(g.drawRange.count, less); W.onAfterShadow(null, W, cam, cam, g); assert.equal(g.drawRange.count, full);
  assert.deepEqual(fewer([0, 0, 0, 1, 0, 0, 0, 1, 0, 1.001, 0, 0], [0, 1, 2, 0, 3, 2, 1, 3, 2], LESS.GRAIN), [0, 1, 2], 'one of two that are the same, none of what collapses');
});

test('its paint, black parts and rims in one material, each as shiny as it was; a ghost see-through; a fall keeps it whole', () => {
  const m = coatMaterial({ parts: { color: '#ffffff', roughness: 0.55, metalness: 0.3 }, frame: { color: '#ff0000', roughness: 0.2, metalness: 0.8 }, rim: { color: '#0000ff', roughness: 0.3, metalness: 0.7 } }), sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader }; m.onBeforeCompile(sh);
  assert.equal(sh.uniforms.uCoat.value[COATS.frame].getHexString(), 'ff0000'); assert.deepEqual(sh.uniforms.uShine.value[COATS.frame].toArray(), [0.2, 0.8]); assert.match(sh.fragmentShader, /roughnessFactor = vShine\.x/); assert.match(sh.fragmentShader, /metalnessFactor = vShine\.y/); assert.match(sh.fragmentShader, /diffuseColor\.rgb \*= vCoat/);
  const ghost = buildRider({ ghost: true }).userData.whole.material; assert.ok(ghost.transparent && ghost.opacity < 0.6 && !ghost.depthWrite);
  const r = pose(buildRider()), u = r.userData, p = jointsOf(r); for (let i = 39; i < p.length; i += 3) p[i] += 6; poseFallen(r, p, [0, 0, 0], 0.5); r.updateMatrixWorld(true); u.whole.skeleton.update(); const hub = V().setFromMatrixPosition(u.wheels[0].matrixWorld), s = u.whole.boundingSphere.clone().applyMatrix4(u.whole.matrixWorld); assert.ok(s.containsPoint(hub), 'the bike lies metres away, and is still drawn');
  let gone = 0; u.whole.geometry.addEventListener('dispose', () => gone++); u.whole.material.addEventListener('dispose', () => gone += 10); disposeRider(r); assert.equal(gone, 10);
});
