// How bright the land is drawn (src/scene.js LIGHTS up, src/eye.js Meter): as a camera on the trail would have it, not as an aerial photo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LIGHTS } from '../src/scene.js';
import { METER, Meter, landNeed } from '../src/eye.js';
import { DAY, aces, linearToSrgb, photoAlbedo, flatIrradiance, srgbToLinear } from '../src/phototrue.js';
import { SNOW } from '../src/winter.js';
import { blendLights } from '../src/live.js';

const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ''} ${a} vs ${b}`);
// what is on the screen (0..255) of flat open ground with this colour in the photo, and how light the photo has it
const shown = (rgb, k = 1) => { const a = photoAlbedo(rgb.map((v) => srgbToLinear(v / 255))), e = flatIrradiance(DAY); return aces(a.map((v) => v * e * k), DAY.exp).map((v) => 255 * linearToSrgb(v)); };
const lightness = (rgb) => lum(rgb.map((v) => srgbToLinear(v / 255))), upFor = (rgb) => 1 + (LIGHTS.day.up - 1) * landNeed(lightness(rgb));

test('meadow and forest floor come up to what a camera shows, pale rock hardly, and nothing is burnt out', () => {
  for (const [name, rgb, lo, hi] of [['forest', [44, 61, 34], 1.25, 1.6], ['meadow', [92, 104, 62], 1.2, 1.5], ['dirt', [120, 98, 74], 1.12, 1.4], ['sandstone', [186, 150, 118], 1, 1.12], ['salt', [225, 222, 215], 1, 1.001]]) {
    const was = lum(shown(rgb)), is = lum(shown(rgb, upFor(rgb))); assert.ok(is / was >= lo - 1e-9 && is / was <= hi, `${name}: ${was.toFixed(0)} to ${is.toFixed(0)}`); assert.ok(Math.max(...shown(rgb, upFor(rgb))) < 246, `${name} burnt out`);
  }
  // lighter ground stays lighter ground: the order of tones is kept
  let last = 0; for (let v = 10; v <= 250; v += 5) { const y = lum(shown([v, v, v], upFor([v, v, v]))); assert.ok(y > last - 0.6, `${v}: ${y} after ${last}`); last = y; }
});

test('snow is as it was; every light has its own share, night none, and Live goes smoothly from one to the next', () => {
  assert.equal(landNeed(lum(SNOW.WHITE) + 0.05), 0); assert.equal(landNeed(0.03), 1);
  for (const [k, L] of Object.entries(LIGHTS)) assert.ok(L.up >= 1 && L.up <= 1.8, k); assert.equal(LIGHTS.night.up, 1);
  assert.ok(LIGHTS.golden.up < LIGHTS.day.up && LIGHTS.dusk.up < LIGHTS.golden.up, 'evening is darker than day');
  near(blendLights([[LIGHTS.day, 0.5], [LIGHTS.night, 0.5]]).up, (LIGHTS.day.up + 1) / 2, 1e-9);
  // brighter by day than under cloud, under cloud than in rain, and all of them than at dusk
  const e = (k) => flatIrradiance(LIGHTS[k]) * LIGHTS[k].up * LIGHTS[k].exp; assert.ok(e('day') > e('overcast') && e('overcast') > e('rain') && e('rain') > e('dusk') && e('dusk') > e('night'), ['day', 'overcast', 'rain', 'dusk', 'night'].map(e).join());
});

test('the meter: right at once where a ride begins, slow after that, and not to be fooled by one pale rock or a photo that is late', () => {
  const m = new Meter(), forest = () => 0.03, desert = () => 0.5; let k = m.update(0.016, forest, 0, 0); assert.equal(k, 1);
  let most = 0, t = 0; for (; t < 60 && k > 0.02; t += 0.016) { const was = k; k = m.update(0.016, desert, 0, 0); most = Math.max(most, Math.abs(k - was)); } assert.ok(most < 0.016 / METER.T * 1.05, 'no jump'); assert.ok(t > METER.T && t < METER.T * 6, `${t} s`);
  const n = new Meter(); assert.equal(n.update(0.016, desert, 0, 0), 0, 'a ride that begins in the desert');
  const one = new Meter(); one.update(0.016, (x, z) => (Math.hypot(x, z) < 3 ? 0.9 : 0.04), 0, 0); assert.ok(one.k > 0.75, `${one.k} by one rock`);
  const late = new Meter(); assert.equal(late.update(0.016, () => undefined, 0, 0), 1); assert.equal(late.update(0.016, desert, 0, 0), 0, 'still at once when the photo comes'); late.update(0.016, () => undefined, 5000, 0); assert.equal(late.k, 0, 'keeps what it knew');
  const around = []; const w = new Meter(); w.update(0.016, (x, z) => { around.push([x - 100, z - 50]); return 0.1; }, 100, 50); assert.equal(around.length, METER.N); assert.ok(around.every(([x, z]) => Math.hypot(x, z) <= METER.R + 1e-9)); assert.ok(Math.abs(around.reduce((s, p) => s + p[0], 0)) / METER.N < 8, 'all round');
  let looked = 0; w.update(0.016, () => { looked++; return 0.1; }, 100, 50); assert.equal(looked, 1, 'one place a frame');
});
