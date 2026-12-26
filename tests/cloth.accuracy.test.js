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
  assert.ok(/poseRider\(rider,[^\n]*wind: bike\.speed/.test(src('main.js')) && /poseRider\(model,[^\n]*wind: f\.speed/.test(src('main.js'))); assert.ok(/poseRider\(m,[^\n]*wind: s\.speed/.test(src('together.js')));
});

test('the cloth is on the jersey and trousers only, in the shader, and moves a few millimetres at most', () => {
  const r = buildRider(), worn = new Set(); r.traverse((o) => { if (o.material && o.material.customProgramCacheKey && o.material.customProgramCacheKey().startsWith('dirtline-cloth')) worn.add(o.material); });
  assert.equal(worn.size, 2);
  const L = THREE.ShaderLib.standard, sh = { uniforms: {}, vertexShader: L.vertexShader, fragmentShader: L.fragmentShader }, c = newCloth(), m = wearCloth(new THREE.MeshStandardMaterial(), c); m.onBeforeCompile(sh);
  assert.equal(sh.uniforms.clothW, c, 'by reference');
  assert.ok(sh.vertexShader.includes('transformed += normal * (clothRipple(position)') && sh.vertexShader.indexOf('transformed += normal') < sh.vertexShader.indexOf('#include <skinning_vertex>'), 'before the bones, so it stays on the body');
  assert.ok(sh.fragmentShader.includes('clFolds(vDrape.xyz)') && sh.fragmentShader.includes('outgoingLight *= 0.32'));
  assert.ok(CLOTH.FLAP <= 0.008 && CLOTH.FLAP * 2 < 0.02);
});

test('where on the cloth a spot is: every corner of jersey and trousers has it, creases close up inside a bent elbow, loose at the joints and the small of the back, taut over the shoulder blades', async () => {
  const { fan } = await import('../src/body.js'), { TRIM } = await import('../src/cloth.js'), [J, P] = buildRider().userData.skin.meshes.map((m) => m.geometry);
  for (const g of [J, P]) { const D = g.attributes.drape, S = g.attributes.seam; assert.equal(D.count, g.attributes.position.count); assert.equal(S.count, D.count);
    for (let i = 0; i < D.count; i++) { assert.ok(D.getW(i) >= 0 && D.getW(i) <= 1); if (S.getY(i) >= 0) assert.ok(Math.abs(Math.hypot(S.getZ(i), S.getW(i)) - 1) < 1e-5); } }
  // along a limb the creases never run backwards, and inside the bend there are more of them than outside
  const R = 0.055, slope = (z) => (fan(0.01, z, R) - fan(-0.01, z, R)) / 0.02; for (const z of [-R, 0, R]) for (let d = -0.3; d < 0.3; d += 0.004) assert.ok(fan(d + 0.004, z, R) > fan(d, z, R), `${d} ${z}`);
  assert.ok(slope(-R) > 3 * slope(R)); for (const d of [-0.28, 0.28]) assert.ok(Math.abs(fan(d, 0.02, R) - d) < 0.001);
  const of = (g, f) => { const a = []; for (let i = 0; i < g.attributes.seam.count; i++) { const [s, k, y] = [0, 1, 2].map((c) => g.attributes.seam.array[i * 4 + c]); if (f(s, k, y)) a.push(g.attributes.drape.array[i * 4 + 3]); } assert.ok(a.length > 4); return a.reduce((p, v) => p + v, 0) / a.length; };
  assert.ok(of(J, (s, k) => k === 1 && Math.abs(s - 0.31) < 0.03) > of(J, (s, k) => k === 1 && Math.abs(s - 0.17) < 0.03) + 0.3, 'the elbow'); assert.ok(of(J, (s, k, y) => k === 0 && y > 0.7 && Math.abs(s - 0.2) < 0.06) > of(J, (s, k, y) => k === 0 && y > 0.7 && Math.abs(s - 0.8) < 0.06) + 0.5, 'the back');
  // the hoop is on the sleeve, over the elbow, and the shorts' hem is at their end
  const most = (g) => Math.max(...Array.from({ length: g.attributes.seam.count }, (_, i) => (g.attributes.seam.getY(i) === 1 ? g.attributes.seam.getX(i) : 0))); assert.ok(TRIM.HOOP[1] < 0.31 && TRIM.HOOP[1] > TRIM.HOOP[0] && TRIM.ARM < most(J) && TRIM.HEM < most(P) && most(P) - TRIM.HEM < 0.03);
});

test('folds: the noise is whole at the edges of its cells (a corner is numbered in whole numbers), and its slope is the one worked out', () => {
  const L = THREE.ShaderLib.standard, sh = { uniforms: {}, vertexShader: L.vertexShader, fragmentShader: L.fragmentShader }; wearCloth(new THREE.MeshStandardMaterial(), newCloth(), true).onBeforeCompile(sh); const src = sh.fragmentShader;
  const [a, b, c] = /dot\(i, vec3\(([\d.]+), ([\d.]+), ([\d.]+)\)\)/.exec(src).slice(1).map(Number), A = /a = clH\(n \+ vec4\(([^)]*)\)/.exec(src)[1].split(',').map(Number), B = /b = clH\(n \+ vec4\(([^)]*)\)/.exec(src)[1].split(',').map(Number);
  assert.deepEqual(A, [0, a, b, a + b]); assert.deepEqual(B, [c, a + c, b + c, a + b + c]); for (const v of [a, b, c]) assert.equal(v, Math.round(v));
  // the same sums here: slope against a small step
  const h = (n) => { const v = Math.sin(n) * 43758.5453; return v - Math.floor(v); }, mix = (p, q, t) => p + (q - p) * t, noise = (p) => { const i = p.map(Math.floor), q = p.map((v, k) => v - i[k]), u = q.map((v) => v * v * (3 - 2 * v)), d = q.map((v) => 6 * v * (1 - v)), n = i[0] * a + i[1] * b + i[2] * c, x = A.map((v) => h(n + v)), y = B.map((v) => h(n + v)), m = x.map((v, k) => mix(v, y[k], u[2])), D = x.map((v, k) => y[k] - v), e = [mix(m[0], m[1], u[0]), mix(m[2], m[3], u[0])], g = [mix(D[0], D[1], u[0]), mix(D[2], D[3], u[0])]; return [mix(e[0], e[1], u[1]), mix(m[1] - m[0], m[3] - m[2], u[1]) * d[0], (e[1] - e[0]) * d[1], mix(g[0], g[1], u[1]) * d[2]]; };
  for (let t = 0; t < 60; t++) { const p = [t * 0.37 - 9, t * 0.83 + 4, t * 0.59 - 20], n = noise(p); for (let k = 0; k < 3; k++) { const q = p.slice(), r = p.slice(); q[k] += 1e-4; r[k] -= 1e-4; assert.ok(Math.abs((noise(q)[0] - noise(r)[0]) / 2e-4 - n[k + 1]) < 0.02); } }
});
