// The rider's body: hands on the grips, feet on the pedals, limbs of a steady length, a skin that moves without jumps.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { buildRider, poseRider, disposeRider } from '../src/model.js';
import { BONES, ARM, THIGH, SHIN, ik, headParts } from '../src/body.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const bone = (r, name) => r.userData.skin.skeleton.bones[BONES.indexOf(name)].matrixWorld;
const at = (r, name) => V().setFromMatrixPosition(bone(r, name));
// skin a mesh on the CPU, as the graphics card does: positions in the body's frame
function skinned(r, k) {
  const m = r.userData.skin.meshes[k], g = m.geometry, sk = r.userData.skin.skeleton, P = g.attributes.position, I = g.attributes.skinIndex, W = g.attributes.skinWeight;
  const M = sk.bones.map((b, i) => new THREE.Matrix4().multiplyMatrices(b.matrixWorld, sk.boneInverses[i])), out = [];
  for (let i = 0; i < P.count; i++) {
    const p = V().fromBufferAttribute(P, i), q = V(0, 0, 0);
    for (let c = 0; c < 4; c++) { const w = W.getComponent(i, c); if (w) q.addScaledVector(p.clone().applyMatrix4(M[I.getComponent(i, c)]), w); }
    out.push(q);
  }
  return out;
}
const POSES = [];
for (const crank of [0, 0.8, 1.6, 2.4, 3.2, 4, 4.8, 5.6]) for (const crouch of [0, 0.5, 1]) for (const [stance, stand, lean, steerAngle] of [[0.4, 0, 0, 0], [1, 0, 0.6, 0.2], [0, 1, -0.6, -0.4]]) POSES.push({ crank, crouch, stance, stand, lean, steerAngle });

test('hands stay on the grips however the bars turn: the grip runs through the middle of each closed fist', () => {
  const r = buildRider(), u = r.userData;
  for (const p of POSES) {
    poseRider(r, p);
    const q = new THREE.Quaternion().setFromAxisAngle(u.STEER_AXIS, -(p.steerAngle)), gear = skinned(r, 2), I = u.skin.meshes[2].geometry.attributes.skinIndex, W = u.skin.meshes[2].geometry.attributes.skinWeight;
    for (const i of [0, 1]) {
      const s = i ? -1 : 1, c = V(0.34 * s, 1.03, -0.45).sub(u.HB0).applyQuaternion(q).add(u.HB0), bar = V(1, 0, 0).applyQuaternion(q);
      assert.ok(at(r, 'hand' + i).distanceTo(c) < 0.012, `hand ${i} is ${at(r, 'hand' + i).distanceTo(c)} m off the grip`);
      // the fingers: every glove point near the bar is outside the 17.5 mm grip and some reach round its far side
      const pts = gear.filter((_, k) => ['hand', 'fa', 'fb', 'fc'].some((n) => I.getX(k) === BONES.indexOf(n + i)) && W.getX(k) >= 0.5 && BONES[I.getY(k)] !== 'lo' + i).map((v) => v.clone().sub(c)).filter((v) => Math.abs(v.dot(bar)) < 0.045).map((v) => v.addScaledVector(bar, -v.dot(bar)));
      const near = pts.filter((v) => v.length() < 0.05);
      assert.ok(near.length > 60, 'a closed hand');
      assert.ok(near.every((v) => v.length() > 0.008), 'no finger through the bar');
      assert.ok(near.some((v) => v.z < -0.02) && near.some((v) => v.y < -0.012), 'fingers wrap over the front and under');
    }
  }
});

test('the soles stand on the pedals through the whole crank turn, level and never spinning', () => {
  const r = buildRider(), u = r.userData;
  for (const p of POSES) {
    poseRider(r, p);
    const gear = skinned(r, 2), I = u.skin.meshes[2].geometry.attributes.skinIndex;
    for (const i of [0, 1]) {
      // the pedal's axle in the bike's frame (the body moves with the bike)
      const a = p.crank + (i ? Math.PI : 0), ped = V(0.15 * (i ? -1 : 1), u.P.BB.y + Math.cos(a) * 0.17, u.P.BB.z - Math.sin(a) * 0.17);
      const foot = gear.filter((_, k) => I.getX(k) === BONES.indexOf('foot' + i)), under = foot.filter((v) => Math.abs(v.z - ped.z) < 0.035);
      const low = Math.min(...under.map((v) => v.y));
      assert.ok(Math.abs(low - ped.y - 0.01) < 0.014, `sole ${((low - ped.y) * 1000).toFixed(0)} mm from the axle, crank ${p.crank}`);
      assert.ok(Math.abs(under.reduce((s, v) => s + v.x, 0) / under.length - ped.x) < 0.03, 'over the pedal');
    }
  }
});

test('arms and legs keep their length in every riding pose, and the skin at rest is exactly the shape it was cut to', () => {
  const r = buildRider(), len = (a, b) => at(r, a).distanceTo(at(r, b));
  for (const p of POSES) {
    poseRider(r, p);
    for (const i of [0, 1]) {
      for (const [a, b, L] of [['up' + i, 'lo' + i, ARM], ['lo' + i, 'hand' + i, ARM], ['thigh' + i, 'shin' + i, THIGH], ['shin' + i, 'foot' + i, SHIN]])
        assert.ok(Math.abs(len(a, b) / L - 1) < 0.1, `${a} is ${(len(a, b) / L).toFixed(2)} of its length at ${JSON.stringify(p)}`);
    }
  }
  const fresh = buildRider();   // unposed = the bind pose
  for (const k of [0, 1, 2]) { const P = fresh.userData.skin.meshes[k].geometry.attributes.position; skinned(fresh, k).forEach((v, i) => assert.ok(v.distanceTo(V().fromBufferAttribute(P, i)) < 1e-5)); }
});

test('nothing on the body jumps: a small change of pose moves no point of the skin by more than a few centimetres', () => {
  const r = buildRider(); let prev = null;
  for (let k = 0; k <= 126; k++) {
    const t = k / 126; poseRider(r, { crank: t * Math.PI * 2, crouch: t, lean: Math.sin(t * 6) * 0.7, steerAngle: Math.sin(t * 9) * 0.4, stance: 0.5 + 0.5 * Math.sin(t * 7), stand: t, look: t });
    const now = [0, 1, 2].flatMap((i) => skinned(r, i));
    if (prev) { let far = 0; for (let i = 0; i < now.length; i++) far = Math.max(far, now[i].distanceTo(prev[i])); assert.ok(far < 0.035, `a point moved ${far.toFixed(3)} m at step ${k}`); }
    prev = now;
  }
});

test('the clothes are closed, face outward and have whole weights', () => {
  const r = buildRider();
  const volume = (g) => { const P = g.attributes.position, X = g.index.array, a = V(), b = V(), c = V(); let v = 0; for (let k = 0; k < X.length; k += 3) { a.fromBufferAttribute(P, X[k]); b.fromBufferAttribute(P, X[k + 1]); c.fromBufferAttribute(P, X[k + 2]); v += a.dot(b.cross(c)) / 6; } return v; };
  const [jersey, pants] = r.userData.skin.meshes.map((m) => volume(m.geometry));
  assert.ok(jersey > 0.03 && jersey < 0.08, `torso and arms ${jersey} m3`); assert.ok(pants > 0.02 && pants < 0.07, `hips and legs ${pants} m3`);
  for (const m of r.userData.skin.meshes) { const W = m.geometry.attributes.skinWeight; for (let i = 0; i < W.count; i++) assert.ok(Math.abs(W.getX(i) + W.getY(i) + W.getZ(i) + W.getW(i) - 1) < 1e-5); }
  // the helmet's shell faces away from its middle
  const g = headParts().shell, P = g.attributes.position, N = g.attributes.normal; let out = 0, n = 0;
  for (let i = 0; i < 26 * 48; i++) { const p = V().fromBufferAttribute(P, i), q = V().fromBufferAttribute(N, i); if (q.lengthSq() < 0.5) continue; n++; if (p.dot(q) > 0) out++; }
  assert.ok(out / n > 0.97, `${out} of ${n}`);
});

test('neck, collar, cuffs and hem overlap: no gaps between head, clothes and gloves', () => {
  const r = buildRider(), u = r.userData;
  for (const p of POSES) {
    poseRider(r, p); u.head.updateMatrix();
    const jersey = skinned(r, 0), gear = skinned(r, 2), pants = skinned(r, 1);
    const neck = V(0, -0.2, 0.06).applyMatrix4(u.head.matrix), near = (pts, c) => Math.min(...pts.map((v) => v.distanceTo(c)));
    assert.ok(near(jersey, neck) < 0.09, `neck ends ${near(jersey, neck)} m from the collar`);
    for (const i of [0, 1]) { const cuff = at(r, 'hand' + i).addScaledVector(V().subVectors(at(r, 'lo' + i), at(r, 'hand' + i)).normalize(), 0.1); assert.ok(near(jersey, cuff) < 0.05 && near(gear, cuff) < 0.05, 'cuff over glove'); }
    assert.ok(near(pants, at(r, 'pelvis')) < 0.16);
  }
});

test('riders share their shapes but not their colours, and giving one back leaves the others whole', () => {
  const a = buildRider({ jersey: '#ff0000' }), b = buildRider({ jersey: '#00ff00' });
  const [ma, mb] = [a, b].map((r) => r.userData.skin.meshes[0]);
  assert.equal(ma.geometry, mb.geometry); assert.notEqual(ma.material, mb.material); assert.equal(mb.material.color.getHexString(), '00ff00');
  let gone = 0; ma.geometry.addEventListener('dispose', () => gone++); ma.material.addEventListener('dispose', () => gone += 10);
  disposeRider(a); assert.equal(gone, 10, 'its own material goes, the shared shape stays');
  let n = 0, tris = 0; b.traverseVisible((o) => { if (o.isMesh) { n++; tris += o.geometry.userData.full ? o.geometry.userData.full / 3 : o.geometry.index ? o.geometry.index.count / 3 : o.geometry.attributes.position.count / 3; } });
  assert.ok(n <= 26, `${n} meshes`); assert.ok(tris < 28500, `${tris} triangles`);
});

test('two-bone reach: the joint is exactly the right distance from both ends, on the side it should bend to', () => {
  const { joint } = ik(V(0, 0, 0), V(0, 0.5, 0), 0.3, 0.35, V(0, 0, -1));
  assert.ok(Math.abs(joint.length() - 0.3) < 1e-9 && Math.abs(joint.distanceTo(V(0, 0.5, 0)) - 0.35) < 1e-9 && joint.z < 0);
});

test('from the helmet you see your own gloves and bars, not your own back, and your shadow stays whole', async () => {
  const { setFirstPerson } = await import('../src/model.js'), { HELM, helmLens } = await import('../src/camrig.js'), { baseFov } = await import('../src/scene.js');
  const r = buildRider(), u = r.userData;
  setFirstPerson(r, true);
  for (const [w, h] of [[923, 412], [412, 923], [360, 800], [390, 844], [430, 932], [600, 960], [820, 1180], [1280, 800]]) for (const p of POSES.filter((q) => q.crouch < 0.9 && !q.lean)) {
    poseRider(r, { ...p, steerAngle: 0 }); r.updateMatrixWorld(true);
    const L = helmLens(w / h, baseFov(w / h)); if (w > h) assert.deepEqual([L.back, L.up, L.down], [HELM.BACK, HELM.UP, HELM.DOWN]);
    const cam = new THREE.PerspectiveCamera(L.fov, w / h, 0.3, 1000);
    cam.position.copy(u.head.position).add(V(0, L.up, L.back)); cam.rotation.set(-L.down, 0, 0); cam.updateMatrixWorld(true);
    const bar = V(0, 1.03, -0.45).project(cam), glove = at(r, 'hand0').project(cam);
    assert.ok(bar.y > -1 && bar.y < -0.35, `bars low in the picture (${bar.y.toFixed(2)}) on ${w}x${h}, ${JSON.stringify(p)}`);
    for (const hand of ['hand0', 'hand1']) { const g = at(r, hand).project(cam); if (w < h) assert.ok(Math.abs(g.x) < 0.9 && g.y > -0.8 && g.y < -0.2, `${hand} in the picture of a phone held upright, ${w}x${h}: ${g.x.toFixed(2)} ${g.y.toFixed(2)}`); }
    if (w > h) assert.ok(Math.abs(glove.x) < 1 && glove.y > -1.1, `glove in the picture ${glove.x.toFixed(2)} ${glove.y.toFixed(2)}`);
    // nothing drawn is cut open by the near plane
    const inv = cam.matrixWorldInverse;
    for (const k of [0, 2]) { const pts = skinned(r, k); for (const i of new Set(u.skin.meshes[k].geometry.index.array)) { const v = pts[i].clone().applyMatrix4(inv), s = v.clone().applyMatrix4(cam.projectionMatrix); if (Math.abs(s.x) < 1 && Math.abs(s.y) < 1) assert.ok(v.z < -0.3, `a point ${(-v.z).toFixed(2)} m from the lens`); } }
  }
  // what is left out still casts: the full torso and the head draw nothing but keep castShadow
  for (const m of u.skin.unseen) assert.ok(m.visible && m.castShadow && !m.material.colorWrite && !m.material.depthWrite);
  assert.ok(u.head.visible && u.head.children.every((m) => !m.material.colorWrite));
  setFirstPerson(r, false);
  assert.ok(u.skin.unseen.every((m) => !m.visible) && u.head.children.every((m) => m.material.colorWrite) && u.skin.meshes[0].geometry.index.count > 5000);
});

test('shaded corners: under the arms, behind the pack, inside the legs and at the neck less light gets in; the open back and the crown get all of it', async () => {
  const { openAt, bodyBars, wearHollows, HOLLOW } = await import('../src/body.js');
  // a wall of a bar before a spot shades it, one behind it does not, and one twice as far off shades a quarter as much
  const bar = (z) => [[new THREE.Vector3(-0.3, 0, z), new THREE.Vector3(0.3, 0, z), 0.05]], o = new THREE.Vector3(), f = new THREE.Vector3(0, 0, 1), dark = (z) => 1 - openAt(o, f, bar(z));
  assert.ok(dark(0.1) > 0.2 && dark(-0.1) === 0); assert.ok(Math.abs(dark(0.1) / dark(0.2) - 4) < 1e-6); assert.equal(openAt(o, f, []), 1);
  const many = Array.from({ length: 9 }, () => bar(0.06)[0]); assert.equal(openAt(o, f, many), HOLLOW.LEAST);
  // the rider's own: every corner of every piece that wears it has its number
  const r = buildRider(), [jersey, pants, gear] = r.userData.skin.meshes, H = headParts();
  for (const g of [jersey.geometry, pants.geometry, gear.geometry, H.shell, H.dark]) { const a = g.attributes.hollow.array; assert.equal(a.length, g.attributes.position.count); assert.ok(a.every((v) => v >= HOLLOW.LEAST - 1e-6 && v <= 1)); }
  const mean = (g, when) => { const P = g.attributes.position, N = g.attributes.normal, p = new THREE.Vector3(), n = new THREE.Vector3(); let s = 0, k = 0; for (let i = 0; i < P.count; i++) if (when(p.fromBufferAttribute(P, i), n.fromBufferAttribute(N, i))) { s += g.attributes.hollow.getX(i); k++; } assert.ok(k > 5, `${k} corners`); return s / k; };
  const legs = (out) => mean(pants.geometry, (p, n) => Math.abs(p.x) > 0.03 && p.y < 0.85 && n.x * Math.sign(p.x) * out > 0.7); assert.ok(legs(1) > 0.97 && legs(-1) < legs(1) - 0.05, `outside ${legs(1).toFixed(2)}, inside ${legs(-1).toFixed(2)}`);
  assert.ok(mean(H.shell, (p, n) => n.y > 0.9) > 0.97, 'the crown'); assert.ok(mean(H.dark, (p) => p.y < -0.06 && p.y > -0.12 && Math.hypot(p.x, p.z) < 0.09) < 0.9, 'the neck');
  // all of the materials that read it are on shapes that have it (one without would be drawn black)
  r.traverse((m) => { if (m.isMesh && m.material.customProgramCacheKey && m.material.customProgramCacheKey().includes('-hollow')) assert.ok(m.geometry.attributes.hollow, 'has the numbers'); });
  const L = THREE.ShaderLib.standard, sh = { uniforms: {}, vertexShader: L.vertexShader, fragmentShader: L.fragmentShader }, m = wearHollows(new THREE.MeshStandardMaterial()); m.onBeforeCompile(sh);
  assert.ok(sh.vertexShader.includes('vHollow = hollow') && sh.fragmentShader.includes('indirectDiffuse *= vHollow')); assert.ok(bodyBars && HOLLOW.SUN < 1);
});
