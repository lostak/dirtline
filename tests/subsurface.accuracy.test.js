// Light that goes into skin and snow and comes out again beside it (src/subsurface.js): the same light in all, warm at an arm's edge, blue at a drift's, and only where there is skin or snow.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../vendor/three.module.min.js';
import { SUBS, bent, installSubsurface, setSnowLight } from '../src/subsurface.js';
import { SKY_L } from '../src/skylight.js';
import { setSnow, WET } from '../src/rain.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('a ball gives back as much light as before, for every colour of both', () => {
  for (const w of [...SUBS.SKIN, ...SUBS.SNOW, 0]) { let s = 0; const N = 20000; for (let i = 0; i < N; i++) s += bent(-1 + 2 * (i + 0.5) / N, w) * 2 / N; assert.ok(Math.abs(s - 0.5) < 1e-4, `${w}: ${s}, of a plain cosine 0.5`); }
  assert.equal(bent(-0.2, 0), 0); assert.ok(Math.abs(bent(0.7, 0) - 0.7) < 1e-12); assert.ok([...SUBS.SKIN, ...SUBS.SNOW].every((w) => Math.abs(bent(1, w) - 1) < 1e-12), 'facing the sun it is as light as it was');
});

test('light goes over into shade: red gets farthest in skin, blue in snow, and neither reaches the far side', () => {
  const at = (w, c) => w.map((k) => bent(c, k)), skin = at(SUBS.SKIN, 0), snow = at(SUBS.SNOW, 0);
  assert.ok(skin[0] > skin[1] * 1.5 && skin[1] >= skin[2] && skin[0] > 0.04, `${skin}`); assert.ok(snow[2] > snow[1] && snow[1] > snow[0] && snow[2] > 0.03, `${snow}`);
  for (const w of [SUBS.SKIN, SUBS.SNOW]) { assert.deepEqual(at(w, -0.5), [0, 0, 0]); let was = at(w, -1); for (let c = -0.98; c <= 1; c += 0.02) { const v = at(w, c); v.forEach((x, i) => assert.ok(x >= was[i] - 1e-12, 'never darker toward the sun')); was = v; } }
});

test('every lit material knows it once; the light it bends is the one shadows have already been taken from', () => {
  const T = { ShaderChunk: { ...THREE.ShaderChunk } }; assert.equal(installSubsurface(T), true); assert.equal(installSubsurface(T), false, 'not twice');
  const L = T.ShaderChunk.lights_fragment_begin, at = L.indexOf('bentLight('), sun = L.indexOf('directionalLight = directionalLights[ i ];'), shadow = L.indexOf('getShadow( directionalShadowMap', sun), direct = L.indexOf('RE_Direct( directLight', sun);
  assert.ok(sun < shadow && shadow < at && at < direct); assert.equal((L.match(/#ifdef SKIN/g) || []).length, 1);
  assert.throws(() => installSubsurface({ ShaderChunk: { lights_pars_begin: '', lights_fragment_begin: 'something else' } }));
});

test('snow only glows while it lies, and skin is only what is skin', () => {
  const was = WET[3]; setSnow(0.7); assert.ok(Math.abs(SKY_L[22] - 0.7) < 1e-6); setSnow(0); assert.equal(SKY_L[22], 0); setSnowLight(1); assert.equal(SKY_L[22], 1); setSnowLight(0); setSnow(was);
  const body = read('src/body.js'); assert.match(body, /SKIN/); assert.match(body, /skinK/); assert.equal((read('src/scene.js').match(/installSubsurface\(\)/g) || []).length, 1);
  assert.ok(SUBS.WHITE[0] > 0.3, 'grass and rock (under 0.3) never count as snow');
});
