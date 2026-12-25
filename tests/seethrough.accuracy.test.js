// Nothing parked hides you (src/seethrough.js): what is at the lens or between it and you melts, the car beside you does not.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { SEE, SEE_U, SEE_MAP, meltAt, lookThrough } from '../src/seethrough.js';
import { carMaterial } from '../src/street.js';

const cam = new THREE.PerspectiveCamera(60, 0.46, 0.1, 100), you = { x: 40, y: 7, z: -30 }, yaw = 0.7, f = { x: -Math.sin(yaw), z: -Math.cos(yaw) };
cam.position.set(you.x - f.x * 4.6, you.y + 2.3, you.z - f.z * 4.6); cam.lookAt(you.x + f.x * 4, you.y + 1, you.z + f.z * 4); cam.updateMatrixWorld();
const U = new Float32Array(3); lookThrough(cam, you, U);
const melt = (x, y, z) => { const p = new THREE.Vector3(x, y, z).applyMatrix4(cam.matrixWorldInverse); return meltAt(p.x, p.y, -p.z, U); }, by = (ahead, side, up) => melt(you.x + f.x * ahead - f.z * side, you.y + up, you.z + f.z * ahead + f.x * side);

test('it knows where you are in the picture', () => {
  const p = new THREE.Vector3(you.x, you.y + SEE.UP, you.z).applyMatrix4(cam.matrixWorldInverse); assert.ok(Math.abs(U[0] - p.x) < 1e-5 && Math.abs(U[1] - p.y) < 1e-5 && Math.abs(U[2] + p.z) < 1e-5); assert.ok(U[2] > 4 && U[2] < 6);
});
test('a roof between the camera and you is gone, as is all that touches the lens; beside, behind and under you all is whole', () => {
  assert.equal(by(-3.2, 0, 1.5), 1, 'a car right under the camera'); assert.equal(by(-3.2, 0.7, 1.6), 1, 'its edge too');
  for (const [a, up] of [[-1.6, 1.2], [-2, 1.4], [-1.3, 0.95]]) assert.ok(by(a, 0, up) > 0.98, `${a} m behind you, on the line to you`);
  for (const [a, s, up] of [[0, 1.2, 0.8], [0.5, 0, 0.8], [3, 0, 1], [0, -1.5, 1.4], [-0.3, 1, 0.6], [6, 2, 1]]) assert.equal(by(a, s, up), 0, `${a} ahead, ${s} beside`);
  let last = 0; for (let a = 0; a > -4.4; a -= 0.02) { const m = by(a, 0, 0.75 + -a * 0.33); assert.ok(Math.abs(m - last) < 0.12, 'no hard edge'); last = m; } assert.equal(last, 1);
});
test('no window in any other camera, and only cars drawn whole are asked', () => {
  const V = new Float32Array([1, 2, 5]); lookThrough(cam, null, V); assert.equal(V[2], 0); assert.equal(meltAt(0, 0, 1, V), 0);
  const back = cam.clone(); back.position.set(you.x + f.x * 9, you.y + 1, you.z + f.z * 9); back.lookAt(you.x + f.x * 20, you.y + 1, you.z + f.z * 20); back.updateMatrixWorld(); lookThrough(back, you, V); assert.equal(V[2], 0, 'behind the camera');
  const made = (near) => { const L = THREE.ShaderLib.lambert, sh = { uniforms: {}, vertexShader: L.vertexShader, fragmentShader: L.fragmentShader }, m = carMaterial(near); m.onBeforeCompile(sh); return { ...sh, key: m.customProgramCacheKey() }; }, a = made(true), b = made(false);
  assert.ok(a.fragmentShader.includes(SEE_MAP)); assert.equal(a.uniforms.seeU, SEE_U); assert.ok(!b.fragmentShader.includes('discard;') || !b.fragmentShader.includes('seeU')); assert.notEqual(a.key, b.key);
  for (const v of [...SEE.LENS, ...SEE.WIDE, ...SEE.SHORT, SEE.TALL]) assert.ok(SEE_MAP.includes(v.toFixed(3)));
});
