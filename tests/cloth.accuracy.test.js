// The rider's clothes (src/cloth.js): the wind in them follows the speed, each rider's own, and nothing jumps
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from '../vendor/three.module.min.js';
import { CLOTH, flapAt, wearCloth, blowCloth, newCloth } from '../src/cloth.js';
import { buildRider, poseRider } from '../src/model.js';

test('still air, still cloth; it ripples more the faster you go, up to a limit', () => {
  assert.equal(flapAt(0), 0); assert.equal(flapAt(CLOTH.WIND[0]), 0); assert.equal(flapAt(CLOTH.WIND[1]), 1); assert.equal(flapAt(60), 1);
  for (let v = 0; v < 30; v += 0.5) assert.ok(flapAt(v + 0.5) >= flapAt(v) && flapAt(v + 0.5) - flapAt(v) < 0.1, `smooth at ${v} m/s`);
});

test('the ripple flows, never flickers: under a third of a wave from one frame to the next, even flat out on a 30 fps phone', () => {
  const step = (v, fps) => v / fps * CLOTH.DRIFT / CLOTH.WAVE;
  assert.ok(step(12, 60) < 0.2 && step(20, 60) < 0.33, `${step(20, 60).toFixed(2)} waves a frame`);
  assert.ok(step(12, 30) < 0.34, `${step(12, 30).toFixed(2)} waves a frame at 30 fps`);
  assert.ok(10 * CLOTH.DRIFT / CLOTH.WAVE > 5, 'and lively: more than 5 a second at 10 m/s');
  // starting the count again after a long ride does not show: a whole number of both waves
  const c = newCloth(), W = CLOTH.WAVE * 1000; blowCloth(c, (W - 0.001) / CLOTH.DRIFT, 10); const a = c.value[0]; blowCloth(c, (W + 0.001) / CLOTH.DRIFT, 10); const b = c.value[0];
  const wave = (x) => { const s = x * Math.PI * 2 / CLOTH.WAVE; return Math.sin(s + 1) * (0.65 + 0.35 * Math.sin(s * 0.37 + 2)); };
  assert.ok(a > W * 0.99 && b < 0.01 && Math.abs(wave(a) - wave(b)) < 0.15, `${wave(a)} then ${wave(b)}`);
});

test('every rider has their own wind: yours at speed does not blow a friend who has stopped', () => {
  const a = buildRider(), b = buildRider();
  poseRider(a, { wheel: 30, wind: 14 }); poseRider(b, { wheel: 0, wind: 0 });
  assert.ok(a.userData.cloth.value[1] > 0.9); assert.equal(b.userData.cloth.value[1], 0);
  assert.ok(Math.abs(a.userData.cloth.value[0] - 30 * 0.37 * CLOTH.DRIFT) < 1e-5, 'by the metres the wheel has rolled');
  poseRider(a, { wheel: 30 }); assert.equal(a.userData.cloth.value[1], 0, 'no speed given: still');
  // you, friends and replays all say how fast
  const src = (f) => fs.readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
  assert.equal(src('main.js').match(/poseRider\(rider,[^\n]*wind: (bike|f)\.speed/g).length, 2); assert.ok(/poseRider\(m,[^\n]*wind: s\.speed/.test(src('together.js')));
});

test('the cloth is on the jersey and trousers only, in the shader, and moves a few millimetres at most', () => {
  const r = buildRider(), worn = new Set(); r.traverse((o) => { if (o.material && o.material.customProgramCacheKey && o.material.customProgramCacheKey().startsWith('dirtline-cloth')) worn.add(o.material); });
  assert.equal(worn.size, 2);
  const L = THREE.ShaderLib.standard, sh = { uniforms: {}, vertexShader: L.vertexShader, fragmentShader: L.fragmentShader }, c = newCloth(), m = wearCloth(new THREE.MeshStandardMaterial(), c); m.onBeforeCompile(sh);
  assert.equal(sh.uniforms.clothW, c, 'by reference');
  assert.ok(sh.vertexShader.includes('transformed += normal * (clothRipple(position)') && sh.vertexShader.indexOf('transformed += normal') < sh.vertexShader.indexOf('#include <skinning_vertex>'), 'before the bones, so it stays on the body');
  assert.ok(sh.fragmentShader.includes('clFold = 1.0 - max(c1, c2)') && sh.fragmentShader.includes('outgoingLight *= 0.53'));
  assert.ok(CLOTH.FLAP <= 0.008 && CLOTH.FOLD <= 0.02);
});
