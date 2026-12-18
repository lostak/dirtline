// Photo-true ground (src/phototrue.js): the inverse tone curve must undo three.js's ACES exactly, and the
// calibration must follow the day light in src/scene.js. The browser test (tests/browser/phototrue.smoke.mjs)
// renders the real material and reads the pixels back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { aces, acesInverse, photoAlbedo, flatIrradiance, DAY, MAX_Y, srgbToLinear, linearToSrgb, photoGlsl } from '../src/phototrue.js';

test('acesInverse undoes three.js ACES exactly for every ground colour up to sRGB 204', () => {
  // aerial photos of ground are muted and mid-bright: every colour with channels up to linear 0.6 (sRGB 204)
  // and none below a seventh of the brightest round-trips exactly. Brighter (snow, pale rock) compresses.
  let worst = 0, n = 0;
  for (let r = 0.005; r <= 0.6; r += 0.02) for (let g = 0.005; g <= 0.6; g += 0.02) for (let b = 0.005; b <= 0.6; b += 0.02) {
    const c = [r, g, b];
    if (Math.min(...c) < Math.max(...c) * 0.15) continue;
    const back = aces(acesInverse(c, 1.05), 1.05);
    worst = Math.max(worst, ...back.map((v, i) => Math.abs(v - c[i]))); n++;
  }
  assert.ok(n > 15000);
  assert.ok(worst < 1e-9, `worst round trip ${worst}`);
  // greys are exact
  for (const v of [0.01, 0.1, 0.3, 0.6, 0.85]) assert.ok(Math.abs(aces(acesInverse([v, v, v], 1.05), 1.05)[0] - v) < 1e-6);
});

test('the calibration matches the day light in scene.js', () => {
  const src = readFileSync(new URL('../src/scene.js', import.meta.url), 'utf8');
  const m = /day: \{ dir: \[([^\]]+)\], sun: '([^']+)', si: ([\d.]+),.*? hs: '([^']+)', hg: '[^']+', hi: ([\d.]+), exp: ([\d.]+)/.exec(src);
  assert.ok(m, 'day preset found in scene.js');
  assert.deepEqual(m[1].split(',').map(Number), DAY.dir);
  assert.deepEqual([m[2], Number(m[3]), m[4], Number(m[5]), Number(m[6])], [DAY.sun, DAY.si, DAY.hs, DAY.hi, DAY.exp]);
  // a white floor in the day light reflects about 0.59 (sun 1.55 at 38° up + sky 1.25, over π): measured 0.61 in WebGL
  assert.ok(Math.abs(flatIrradiance(DAY) - 0.594) < 0.005, String(flatIrradiance(DAY)));
});

test('photoAlbedo: lit flat in day light and tone-mapped, the albedo lands on the photo', () => {
  for (const hex of ['#2c3d22', '#7f9154', '#b4b48a', '#8a7458', '#b0603c']) {
    const photo = [1, 3, 5].map((i) => srgbToLinear(parseInt(hex.slice(i, i + 2), 16) / 255));
    const albedo = photoAlbedo(photo);
    const shown = aces(albedo.map((v) => v * flatIrradiance(DAY)), DAY.exp).map(linearToSrgb).map((v) => Math.round(v * 255));
    const want = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    shown.forEach((v, i) => assert.ok(Math.abs(v - want[i]) <= 1, `${hex}: ${shown} vs ${want}`));
  }
});

test('the GLSL twin carries the same clamp and gain', () => {
  const g = photoGlsl();
  assert.ok(g.includes(MAX_Y.toFixed(6)));
  assert.ok(g.includes((0.6 / DAY.exp / flatIrradiance(DAY)).toFixed(6)));
  assert.equal((g.match(/mat3\(/g) || []).length, 2);
});
