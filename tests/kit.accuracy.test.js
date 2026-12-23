// What the rider wears (src/body.js, src/cloth.js PRINT, the shirts in src/garage.js): shorts, knee pads, bare calves and socks,
// and a print that shows on every jersey
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { buildRider } from '../src/model.js';
import { BONES } from '../src/body.js';
import { PRINT, printed, ink, wearCloth, newCloth } from '../src/cloth.js';
import { GEAR } from '../src/progress.js';

const r = buildRider(), [jersey, pants, gear] = r.userData.skin.meshes.map((m) => m.geometry), bone = (n) => new THREE.Vector3().setFromMatrixPosition(r.userData.skin.skeleton.bones[BONES.indexOf(n)].matrixWorld);
const verts = (g) => { const P = g.attributes.position, C = g.attributes.color; return Array.from({ length: P.count }, (_, i) => ({ p: new THREE.Vector3().fromBufferAttribute(P, i), c: [C.getX(i), C.getY(i), C.getZ(i)] })); };
const lum = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11, lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };

test('legs, from the top: shorts to the knee, a dark pad over it, bare calf, light sock into the shoe', () => {
  for (const i of [0, 1]) {
    const knee = bone('shin' + i), ankle = bone('foot' + i), axis = ankle.clone().sub(knee), L = axis.length(); axis.normalize();
    const down = (v) => v.p.clone().sub(knee).dot(axis), off = (v) => v.p.clone().sub(knee).addScaledVector(axis, -down(v)).length();
    const shin = verts(gear).filter((v) => off(v) < 0.09 && down(v) > -0.02 && down(v) < L - 0.07);
    const at = (a, b) => shin.filter((v) => down(v) > a && down(v) < b), warm = (v) => v.c[0] > v.c[2] * 2;
    assert.ok(at(0, 0.09).length > 10 && at(0, 0.09).every((v) => lum(v.c) < 0.12), 'pad'); assert.ok(at(0.13, 0.2).length > 10 && at(0.13, 0.2).every(warm), 'skin');
    const sock = at(0.29, L - 0.07); assert.ok(sock.length > 10 && sock.every((v) => lum(v.c) > 0.5 && !warm(v)), 'sock');
    const hip = bone('thigh' + i), T = knee.clone().sub(hip), len = T.length(); T.normalize();
    const far = Math.max(...verts(pants).filter((v) => v.p.x * (i ? -1 : 1) > 0.05).map((v) => v.p.clone().sub(hip).dot(T))); assert.ok(far > len * 0.8 && far < len + 0.02, `shorts reach ${(far / len).toFixed(2)} of the way to the knee`);
  }
});

test('the print: two stripes across the small of the back, the same on both sides, clear of the hem and the pack', () => {
  const back = verts(jersey).filter((v) => Math.abs(v.p.x) < 0.2), on = (x, s) => printed([x, PRINT.HIP[0] + PRINT.SPINE[0] * s, PRINT.HIP[1] + PRINT.SPINE[1] * s]);
  assert.ok(Math.abs(Math.hypot(...PRINT.SPINE) - 1) < 0.002); const spine = bone('chest').sub(bone('pelvis')).normalize(); assert.ok(Math.abs(spine.y - PRINT.SPINE[0]) < 0.12 && Math.abs(spine.z - PRINT.SPINE[1]) < 0.12, 'along the rider\'s own back');
  for (const x of [0, 0.05, 0.1, 0.15]) { let runs = 0, was = false, first = null, last = 0; for (let s = -0.05; s < 0.5; s += 0.002) { const now = on(x, s); assert.equal(now, on(-x, s)); if (now && !was) runs++; if (now) { first ??= s; last = s; } was = now; } assert.equal(runs, 2, `${x}`); assert.ok(first > 0.02 && last < 0.21, `${first} to ${last}`); }
  assert.ok(back.some((v) => printed([v.p.x, v.p.y, v.p.z])), 'on the cloth');
  assert.ok(verts(jersey).filter((v) => v.c[0] > 1.5).length > 50, 'and hoops round the sleeves');
});

test('the print shows on every jersey there is', () => {
  for (const j of GEAR.jersey) { const c = lum(lin(j.color)), k = ink(lin(j.color)), ratio = (Math.max(c, k) + 0.05) / (Math.min(c, k) + 0.05); assert.ok(ratio > 1.7, `${j.name}: contrast ${ratio.toFixed(1)}`); }
  const L = THREE.ShaderLib.standard, make = (print) => { const m = wearCloth(new THREE.MeshStandardMaterial(), newCloth(), print), sh = { uniforms: {}, vertexShader: L.vertexShader, fragmentShader: L.fragmentShader }; m.onBeforeCompile(sh); return [m.customProgramCacheKey(), sh.fragmentShader]; };
  const [a, fa] = make(true), [b, fb] = make(false); assert.notEqual(a, b); assert.ok(fa.includes('abs(vCloth.x) < 0.2') && !fb.includes('abs(vCloth.x) < 0.2'), 'jersey only');
  assert.ok(!fa.includes('#include <color_fragment>') && fa.includes(PRINT.PALE.toFixed(4)));
});

test('the shirts on the garage wall carry the same print, on the shirt', async () => {
  const { jerseyGeo, printGeo, inkOf } = await import('../src/garage.js'), S = jerseyGeo(), P = printGeo(); S.computeBoundingBox(); P.computeBoundingBox();
  assert.ok(S.boundingBox.min.x <= P.boundingBox.min.x && S.boundingBox.max.x >= P.boundingBox.max.x && S.boundingBox.min.y < P.boundingBox.min.y && P.boundingBox.max.z > S.boundingBox.max.z && P.boundingBox.min.z < S.boundingBox.max.z);
  assert.equal(lin(inkOf('#eeeeee'))[0] < 0.1, true); assert.ok(lin(inkOf('#1f6feb'))[0] > 0.6);
});
