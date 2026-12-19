// Valley mist: a layer pooled in the lowest ground, thinning with height (src/mist.js, scene.js fog_fragment)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from '../vendor/three.module.min.js';

const M = await import('../src/mist.js');
const { MIST, MIST_P, mistAvg, mistDepth, mistShare, valleyFloor, easeFloor, setMist, setMistFloor, tickMist } = M;
const { LIGHTS } = await import('../src/scene.js');
const src = (f) => readFile(new URL('../src/' + f, import.meta.url), 'utf8');

// density (share of DENSE) at u thicknesses over the floor, and its mean along a line by brute force
const dens = (u) => (u > 0 ? Math.exp(-u) : 1);
const brute = (a, b, n = 20000) => { let s = 0; for (let i = 0; i < n; i++) s += dens(a + ((b - a) * (i + 0.5)) / n); return s / n; };

test('the mean density along a sight line is the exact integral, above, below and across the floor', () => {
  for (const [a, b] of [[10, 0], [0, 10], [5, 3], [3, -2], [-1, -4], [12, -1], [0.4, 0.4002], [2, 2], [-3, -3]]) {
    assert.ok(Math.abs(mistAvg(a, b) - brute(a, b)) < 1e-4, `${a} -> ${b}: ${mistAvg(a, b)} vs ${brute(a, b)}`);
  }
  // continuous as the line goes level
  assert.ok(Math.abs(mistAvg(1, 1 + 2e-3) - mistAvg(1, 1)) < 3e-3);
});

test('rain mist: ~1 km visibility in it, valley floors fade from a ridge, the view along the ridge stays clear', () => {
  const [dense, H] = LIGHTS.rain.mist, floor = 700;
  assert.ok(Math.abs(mistShare(mistDepth(floor, floor, 1000, floor, dense, H)) - 0.95) < 0.01, 'inside it: 95% gone at 1 km');
  // from a ridge 1.4 km above the floor, the valley floor 5 km away is mostly mist; a ridge at eye height is not
  const eye = floor + 1400;
  assert.ok(mistShare(mistDepth(eye, floor, 5200, floor, dense, H)) > 0.5);
  assert.ok(mistShare(mistDepth(eye, eye, 5000, floor, dense, H)) < 0.01);
  // hills rising out of it: a slope 300 m over the floor is clearer than the floor, at the same range
  assert.ok(mistDepth(eye, floor + 300, 5200, floor, dense, H) < mistDepth(eye, floor, 5200, floor, dense, H) * 0.5);
  assert.equal(mistDepth(eye, floor, 5000, floor, 0, H), 0, 'no mist on a clear day');
});

test('presets: none on a clear day; more under cloud than at golden hour; most in rain', () => {
  assert.equal(LIGHTS.day.mist, undefined);
  const d = (k) => LIGHTS[k].mist[0];
  assert.ok(d('golden') < d('overcast') && d('overcast') < d('rain'));
  assert.ok(d('dusk') > 0);
  for (const k of ['golden', 'overcast', 'rain', 'dusk']) assert.ok(LIGHTS[k].mist[1] >= 60 && LIGHTS[k].mist[1] <= 200, k);
});

test('the floor: a low percentile of the ground round the rider (not one pit), lifted; none until enough is known', () => {
  // a valley running north-south: ground 600 m at x = 0, rising 0.2 m per m either side; one 200 m pit
  const v = (x, z) => (Math.abs(x - 3000) < 10 && Math.abs(z) < 10 ? 200 : 600 + Math.abs(x) * 0.2);
  const f = valleyFloor(v, 0, 0);
  assert.ok(f >= 600 + MIST.LIFT && f < 600 + MIST.LIFT + 0.2 * 1000, `floor ${f}`);
  assert.ok(f > 200 + MIST.LIFT + 100, 'the pit is ignored');
  assert.equal(valleyFloor((x) => (x < -8500 ? 500 : null), 0, 0), null, 'too few samples known');
  assert.ok(Math.abs(valleyFloor(() => 1234, 50, 50) - 1234 - MIST.LIFT) < 1e-9);
});

test('the floor and the density ease in (no jump when the far view loads or the light changes)', () => {
  assert.equal(easeFloor(null, 800, 0.1), 800);
  assert.equal(easeFloor(800, null, 0.1), 800);
  let f = 800; for (let t = 0; t < MIST.EASE; t += 0.05) f = easeFloor(f, 1000, 0.05);
  assert.ok(Math.abs(f - (1000 - 200 * Math.exp(-1))) < 2, `one time constant: ${f}`);
  setMist(0.002, 120); MIST_P[1] = 0;
  for (let t = 0; t < MIST.EASE * 6; t += 0.05) tickMist(0.05, true);
  assert.ok(Math.abs(MIST_P[1] - 0.002) < 1e-5 && MIST_P[2] === 120);
  for (let t = 0; t < MIST.EASE * 8; t += 0.05) tickMist(0.05, false);
  assert.equal(MIST_P[1], 0, 'no floor known: no mist');
  setMistFloor(777); assert.equal(MIST_P[0], 777);
  setMist(0, 100);
});

test('the shader layer: same formula as the JS, in every built-in material, by reference', async () => {
  const s = await src('mist.js');
  assert.match(s, /return \(abs\(exp\(-max\(a, 0\.0\)\) - exp\(-max\(b, 0\.0\)\)\) \+ abs\(min\(a, 0\.0\) - min\(b, 0\.0\)\)\) \/ abs\(k\);/);
  assert.ok(THREE.ShaderChunk.fog_fragment.includes('mistDepth(cameraPosition, vFogV)'));
  assert.ok(THREE.ShaderChunk.fog_pars_fragment.includes('float mistDepth(vec3 eye, vec3 v)'));
  for (const k of ['lambert', 'standard', 'basic']) assert.equal(THREE.ShaderLib[k].uniforms.mistP.value, MIST_P, k);
  // a material's clone keeps the same array (a number would be copied and never change)
  assert.equal(THREE.UniformsUtils.clone(THREE.ShaderLib.lambert.uniforms).mistP.value, MIST_P);
  const m = await src('main.js');
  assert.match(m, /tickMist\(dt, mistFloor != null\)/);
  assert.match(m, /valleyFloor\(\(x, z\) => world\.shadeHeight\(x, z\)/);
});
