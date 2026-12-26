// What the rider wears (src/body.js, src/cloth.js PRINT, the shirts in src/garage.js): shorts, knee pads, bare calves and socks,
// and a print that shows on every jersey
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { buildRider } from '../src/model.js';
import { BONES } from '../src/body.js';
import { PRINT, printed, ink, wearCloth, newCloth, CUT, PURE, yoke } from '../src/cloth.js';
import { GEAR } from '../src/progress.js';

const r = buildRider(), [jersey, pants, gear] = r.userData.skin.meshes.map((m) => m.geometry), bone = (n) => new THREE.Vector3().setFromMatrixPosition(r.userData.skin.skeleton.bones[BONES.indexOf(n)].matrixWorld);
const verts = (g) => { if (g.index) g = g.toNonIndexed(); const P = g.attributes.position, C = g.attributes.color; return Array.from({ length: P.count }, (_, i) => ({ p: new THREE.Vector3().fromBufferAttribute(P, i), c: [C.getX(i), C.getY(i), C.getZ(i)] })); };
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
});

test('the cut: a deeper yoke over the shoulders, clear of the stripes, the same on both sides; the lid of the pack keeps the pure colour', () => {
  const V = verts(jersey), torso = V.filter((v) => Math.abs(v.p.x) < 0.19 && v.c[2] < 1.5), over = (v) => yoke([v.p.x, v.p.y]) > 0;
  for (let x = 0; x < 0.5; x += 0.03) for (let y = 0.9; y < 1.5; y += 0.05) assert.equal(yoke([x, y]), yoke([-x, y]));
  const share = torso.filter(over).length / torso.length; assert.ok(share > 0.2 && share < 0.6, `yoke on ${share.toFixed(2)} of the back`);
  assert.ok(torso.filter((v) => printed([v.p.x, v.p.y, v.p.z])).every((v) => !over(v)), 'the stripes are under it');
  // friends know each other by the colour: the lid has all of it, and so does the back under the seam
  const lid = V.filter((v) => v.c[0] === PURE[0] && v.c[2] === PURE[2]); assert.ok(lid.length > 60 && lid.every((v) => Math.abs(v.p.x) < 0.12 && v.p.y > 1.1));
  assert.ok(CUT.DEEP > 0.2 && CUT.DEEP < 0.6 && CUT.GREYED < 0.25);
  const L = THREE.ShaderLib.standard, sh = { uniforms: {}, vertexShader: L.vertexShader, fragmentShader: L.fragmentShader }; wearCloth(new THREE.MeshStandardMaterial(), newCloth(), true).onBeforeCompile(sh);
  assert.ok(sh.fragmentShader.includes(`vCloth.y - (${CUT.TOP.toFixed(4)} - ${CUT.DIP.toFixed(4)} * max(0.0, 0.2 - abs(vCloth.x)))`) && sh.fragmentShader.includes('step(vColor.b, 1.5)'));
});

test('the print shows on every jersey there is', () => {
  for (const j of GEAR.jersey) { const c = lum(lin(j.color)), k = ink(lin(j.color)), ratio = (Math.max(c, k) + 0.05) / (Math.min(c, k) + 0.05); assert.ok(ratio > 1.7, `${j.name}: contrast ${ratio.toFixed(1)}`); }
  const L = THREE.ShaderLib.standard, make = (print) => { const m = wearCloth(new THREE.MeshStandardMaterial(), newCloth(), print), sh = { uniforms: {}, vertexShader: L.vertexShader, fragmentShader: L.fragmentShader }; m.onBeforeCompile(sh); return [m.customProgramCacheKey(), sh.fragmentShader]; };
  const [a, fa] = make(true), [b, fb] = make(false); assert.notEqual(a, b); assert.ok(fa.includes('dot(diffuse, vec3(0.3, 0.59, 0.11)) > '), 'one ink from the dye: by the shaded dot it flickered between black and white over the hem'); assert.ok(fa.includes('abs(vCloth.x) < 0.2') && !fb.includes('abs(vCloth.x) < 0.2'), 'jersey only');
  assert.ok(!fa.includes('#include <color_fragment>') && fa.includes(PRINT.PALE.toFixed(4)));
});

test('the shirts on the garage wall carry the same print, on the shirt', async () => {
  const { jerseyGeo, printGeo, inkOf } = await import('../src/garage.js'), S = jerseyGeo(), P = printGeo(); S.computeBoundingBox(); P.computeBoundingBox();
  assert.ok(S.boundingBox.min.x <= P.boundingBox.min.x && S.boundingBox.max.x >= P.boundingBox.max.x && S.boundingBox.min.y < P.boundingBox.min.y && P.boundingBox.max.z > S.boundingBox.max.z && P.boundingBox.min.z < S.boundingBox.max.z);
  const { yokeGeo, deepOf } = await import('../src/garage.js'), Y = yokeGeo(); Y.computeBoundingBox(); const y = Y.boundingBox, b = S.boundingBox;
  assert.ok(Math.abs(y.max.y - b.max.y) < 0.01 && y.min.y > P.boundingBox.min.y + 0.2 && y.max.x < b.max.x && y.max.z > b.max.z && y.max.z < b.max.z + 0.01, 'the yoke over the shoulders, just proud of the shirt'); lin(deepOf('#1f6feb')).forEach((v, i) => assert.ok(Math.abs(v - lin('#1f6feb')[i] * CUT.DEEP) < 0.01));
  assert.equal(lin(inkOf('#eeeeee'))[0] < 0.1, true); assert.ok(lin(inkOf('#1f6feb'))[0] > 0.6);
});

test('the lamp on each wall comes to the kit you look at, and lights all of it', async () => {
  const { lampOver, stationBox, layout, STATIONS, ROOM } = await import('../src/garage.js'), lay = layout(), seen = new Set();
  for (const st of STATIONS.filter((x) => x.wall)) {
    const box = stationBox(st.id, lay), { lamp, pos, at } = lampOver(box); seen.add(st.wall + lamp); assert.equal(lamp, ['back', 'right', 'left', 'front'].indexOf(st.wall));
    assert.ok(Math.abs(pos[0]) < ROOM.x && Math.abs(pos[2]) < ROOM.z && pos[1] < ROOM.h, `${st.id}: in the room`);
    // every corner of the rail within the lamp's cone (0.95 rad), measured from where it points
    const d = new THREE.Vector3(...at).sub(new THREE.Vector3(...pos)).normalize(); for (const x of [box.min[0], box.max[0]]) for (const y of [box.min[1], box.max[1]]) for (const z of [box.min[2], box.max[2]]) assert.ok(new THREE.Vector3(x, y, z).sub(new THREE.Vector3(...pos)).normalize().dot(d) > Math.cos(0.8), `${st.id}: lit to its corners`);
  }
  assert.equal(seen.size, 4, 'one lamp a wall');
});

test('the helmet: paint and openings are cut from distances, the same left and right; the face is open, crown and chin are not, and behind every opening there is a dark lining', async () => {
  const { headParts, wearShell } = await import('../src/body.js'), { shell, dark } = headParts(), P = shell.attributes.position, S = shell.attributes.shows; assert.equal(S.count, P.count);
  const at = (x, y, z) => { let best = 9, k = 0; for (let i = 0; i < P.count; i++) { const d = Math.hypot(P.getX(i) - x, P.getY(i) - y, P.getZ(i) - z); if (d < best) { best = d; k = i; } } return [S.getX(k), S.getY(k)]; };
  assert.ok(at(0, 0.01, -0.15)[1] > 0, 'the face'); assert.ok(at(0, 0.16, 0)[1] < 0, 'the crown'); assert.ok(at(0, -0.05, 0.16)[0] > 0, 'dark below at the back'); assert.ok(at(0.124, 0.03, 0)[0] < 0, 'white at the side');
  for (let i = 0; i < P.count; i += 7) { const [p, o] = at(-P.getX(i), P.getY(i), P.getZ(i)); if (Math.abs(P.getX(i)) > 0.02) { assert.ok(Math.abs(p - S.getX(i)) < 0.06 && Math.abs(o - S.getY(i)) < 0.06, `${i}`); } }
  const D = dark.attributes.position, near = (i) => { for (let k = 0; k < D.count; k++) if (Math.hypot(D.getX(k) - P.getX(i), D.getY(k) - P.getY(i), D.getZ(k) - P.getZ(i)) < 0.012) return true; return false; }; for (let i = 0; i < P.count; i++) if (S.getY(i) > 0) assert.ok(near(i));
  const L = THREE.ShaderLib.standard, sh = { uniforms: {}, vertexShader: L.vertexShader, fragmentShader: L.fragmentShader }; wearShell(new THREE.MeshStandardMaterial()).onBeforeCompile(sh); assert.ok(sh.vertexShader.includes('vShows = shows') && sh.fragmentShader.includes('if (vShows.y > 0.0) discard'));
});

test('a sock goes on into its shoe: no gap over the heel, however the foot is turned', () => {
  const V = verts(gear), ankle = bone('foot0'), low = V.filter((v) => v.c[1] > 0.58 && v.c[1] < 0.64 && v.p.distanceTo(ankle) < 0.09).map((v) => v.p.y), top = Math.max(...V.filter((v) => v.c[0] < 0.03 && v.p.distanceTo(ankle) < 0.1 && v.p.z > ankle.z).map((v) => v.p.y)); assert.ok(low.length > 6 && Math.min(...low) < top - 0.015, `${Math.min(...low)} under ${top}`);
});
