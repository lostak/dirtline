// The picture's look (src/look.js): one grade and one tone curve for every quality, and the short way Low takes for its sky.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../vendor/three.module.min.js';
import { LOOK, ONE, POW22, SKY_SHOWN_GLSL, TONE, grade, shownOnLow, skyShown } from '../src/look.js';
import { ACES_IN, ACES_OUT, aces, linearToSrgb } from '../src/phototrue.js';
import { HAZE_P, LIGHTS, SKY_HELD, setHazePost } from '../src/scene.js';
import { plainSky, skyFitAt } from '../src/atmosphere.js';
import { READY } from '../src/sky.js';

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255), src = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
const mul = (M, v) => [0, 1, 2].map((r) => M[0][r] * v[0] + M[1][r] * v[1] + M[2][r] * v[2]);
// what the shader does, step by step
function short(c, e) {
  c = c.map((v) => { v = Math.min(1.4, Math.max(0, v)); return v * v * (POW22[0] + v * (POW22[1] + v * POW22[2])) * LOOK.SKY; });
  c = mul(ACES_IN, grade(c).map((v) => v * e / 0.6)).map((v) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081));
  return mul(ACES_OUT, c).map((v) => { v = Math.min(1, Math.max(0, v)); const a = Math.sqrt(v), b = Math.sqrt(a), d = Math.sqrt(b); return Math.max(0, 0.662003 * a + 0.684122 * b - 0.323584 * d - 0.022541 * v); });
}

test('the sky on Low: the powers worked out by hand land on the same colour, by every light, from the horizon to overhead', () => {
  let worst = 0;
  for (const [name, L] of Object.entries(LIGHTS)) for (const eye of [1, 1.5, 1.95]) for (let h = 0; h <= 1; h += 0.05) { for (const F of [plainSky(hex(L.hor), hex(L.zen), L.mid), READY[name]]) if (F) { const c = skyFitAt(F, [Math.sqrt(1 - h * h), h, 0], [1, 0, 0]), a = short(c, L.exp * eye), b = skyShown(c, L.exp * eye); a.forEach((v, i) => { const d = Math.abs(v - b[i]) * 255; worst = Math.max(worst, d); assert.ok(d < (L.night ? 6 : 4), `${name} ${h.toFixed(2)}: ${d}`); }); } }
  assert.ok(worst > 0); let last = 0; for (let v = 0; v <= 3; v += 0.02) { const y = short([v, v, v], 1.05)[1]; assert.ok(y >= last - 1e-3, 'a brighter cloud is never drawn darker'); last = y; } assert.ok(last > 0.94, 'white at the sun');
  for (const v of POW22) assert.ok(SKY_SHOWN_GLSL.includes(v.toFixed(4)));
});

test('the grade: greys stay grey but for a cool shade and a warm light, colours come up a little, nothing goes negative', () => {
  const dark = grade([0.02, 0.02, 0.02]), light = grade([0.7, 0.7, 0.7]); assert.ok(dark[2] > dark[0] && light[0] > light[2]); assert.ok(Math.max(...dark) / Math.min(...dark) < 1.12);
  const g = grade([0.1, 0.3, 0.1]); assert.ok(g[1] / g[0] > 3); for (const v of grade([1, 0, 0])) assert.ok(v >= 0);
  let last = -1; for (let v = 0; v <= 4; v += 0.05) { const y = grade([v, v, v])[1]; assert.ok(y > last); last = y; }
});

test('done once: by the pass after the scene on Medium and High, and on Low by each material, in the one curve', () => {
  const C = THREE.ShaderChunk.tonemapping_pars_fragment; assert.ok(/#ifdef GRADED\s+vec3 CustomToneMapping\( vec3 color \) \{ return ACESFilmicToneMapping\( color \); \}\s+#else/.test(C)); assert.equal(TONE, THREE.CustomToneMapping); assert.ok(!C.includes('gradeOf')); for (const v of ONE.FIT) assert.ok(C.includes(v.toFixed(6)));
  const post = src('post.js'); assert.ok(post.includes('defines: { GRADED: 1 }')); assert.equal(post.split('gradeOf(').length, 2); assert.ok(post.includes('${GRADE_GLSL}')); assert.ok(src('scene.js').includes('renderer.toneMapping = TONE;'));
});

test('the one curve of Low: the land in the colours Medium has, in light and shade, and never darker for more light', () => {
  let sum = 0, bare = 0, n = 0; const on = (c) => c.map((v) => 255 * linearToSrgb(Math.min(1, Math.max(0, v))));
  for (const e of [1.05, 1.5, 2.1]) for (const l of [0.004, 0.02, 0.06, 0.15, 0.35, 0.8]) for (const h of [[1, 1, 1], [1.3, 0.95, 0.6], [0.8, 1.1, 0.5], [0.7, 1.1, 0.9], [0.6, 1, 1.6], [1.8, 0.7, 0.3]]) {
    const c = h.map((v) => v * l), want = on(aces(grade(c), e)), is = on(shownOnLow(c, e)), was = on(aces(c, e)); want.forEach((v, i) => { sum += (is[i] - v) ** 2; bare += (was[i] - v) ** 2; n++; assert.ok(Math.abs(is[i] - v) < 6, `${c} at ${e}: ${is} for ${want}`); });
  }
  assert.ok(Math.sqrt(sum / n) < 1.6 && sum < bare * 0.2, `${Math.sqrt(sum / n).toFixed(2)} of 255, ${Math.sqrt(bare / n).toFixed(2)} without the grade`);
  let last = 0; for (let v = 0; v < 40; v += 0.02) { const y = shownOnLow([v, v, v], 1.05)[1]; assert.ok(y >= last - 1e-6, `${v}`); last = y; } assert.ok(last > 0.97);
});

test('haze on Low is as thick as on the others: light added up as light, though the frame is in screen colours by then', () => {
  const shown = (x, e) => aces(grade(x), e).map(linearToSrgb), light = (c) => c / (LOOK.LIT - Math.min(1, c)), back = (v) => LOOK.LIT * v / (1 + v); let sum = 0, plain = 0, n = 0;
  for (const e of [1.05, 1.6, 2]) for (const land of [0.01, 0.05, 0.15, 0.4]) for (const sky of [0.35, 0.6, 0.8, 0.95]) for (const k of [0.05, 0.1, 0.2, 0.4, 0.7]) {
    const L = sky ** 2.2 * LOOK.SKY, grey = (v) => shown([v, v, v], e)[1], want = grey(land * (1 - k) + L * k), a = grey(land), b = grey(L), is = back(light(a) * (1 - k) + light(b) * k);
    sum += Math.abs(is - want) * 255; plain += Math.abs(a * (1 - k) + b * k - want) * 255; n++; assert.ok(Math.abs(is - want) * 255 < 20, `${land} ${sky} ${k}: ${is} for ${want}`);
  }
  assert.ok(sum / n < 3.5 && sum < plain * 0.2, `${(sum / n).toFixed(1)} of 255 off, ${(plain / n).toFixed(1)} mixed as they were`);
  for (const c of [0, 0.3, 0.9, 1]) assert.ok(Math.abs(back(light(c)) - c) < 1e-9);
});

test('in the shade the sky comes up with the land only in part, on every quality alike', () => {
  setHazePost(true, 1.05 * 1.8, 1.8); const a = -HAZE_P[3]; setHazePost(false, 1.05 * 1.8, 1.8); const b = HAZE_P[3]; assert.ok(Math.abs(b - 1.05 * 1.8 * a) < 1e-6); assert.ok(Math.abs(a - 1.8 ** -SKY_HELD) < 1e-6);
  const gold = LIGHTS.golden, full = skyShown(hex(gold.hor), gold.exp * 1.8), held = skyShown(hex(gold.hor), gold.exp * 1.8 * a), sat = (c) => 1 - Math.min(...c) / Math.max(...c); assert.ok(sat(held) > sat(full) * 1.2, 'an evening keeps its gold'); setHazePost(false, 1.05);
});

test('an evening sky is shown in its own colours: gold and rose, not cream', () => {
  const warm = (c) => (c[0] - c[2]) * 255;
  for (const n of ['golden', 'dusk']) {
    const L = LIGHTS[n], c = hex(L.hor), as = skyShown(c, L.exp * L.sky), was = skyShown(c, L.exp);
    assert.ok(Math.max(...as.map((v, i) => Math.abs(v - c[i]))) * 255 < 24, `${n}: ${as.map((v) => Math.round(v * 255))} for ${c.map((v) => Math.round(v * 255))}`); assert.ok(warm(as) > warm(was) * 1.15, `${n}: warmer than without`);
  }
});
