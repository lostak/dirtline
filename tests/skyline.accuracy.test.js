// What stands round a lake, for its mirror (src/skyline.js), and the colours water takes (src/water.js skyThere).
import test from 'node:test';
import assert from 'node:assert/strict';
import { SKYLINE, waterside, ringOf, skylineAt, Skyline, SKYLINE_GLSL, AFTER_PARS, SKY_THERE_GLSL, SKY_GLOW, skyLevel } from '../src/skyline.js';
import { waterMaterial, SEA_LOOK } from '../src/water.js';
import { SUN_GLOW } from '../src/scene.js';
import { SKYFIT } from '../src/atmosphere.js';

const box = (x0, x1, z0, z1, o = {}) => ({ flat: true, level: 300, cls: 'lake', box: [x0, x1, z0, z1], outer: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], ...o });
const run = (at, ground) => { const out = new Float32Array(SKYLINE.N * 2); for (const _ of ringOf(at, ground, out)); return out; };

test('the lake it looks from: big and near beats small and nearer; no pools, none whose level is not known, none too far off', () => {
  const big = box(800, 3800, -1500, 1500), pond = box(200, 230, 0, 30, { level: 350 }), g = () => 310;
  assert.deepEqual(waterside([pond, big], 0, 0, g), { x: 800, z: 0, y: 300, d: 800 }); assert.equal(waterside([pond, box(9000, 12000, 0, 3000)], 0, 0, g).y, 350);
  assert.equal(waterside([box(1, 90, 1, 90, { level: null })], 0, 0, g), null); assert.equal(waterside([box(1, 90, 1, 90)], 0, 0, g, () => true), null); assert.equal(waterside([], 0, 0, g), null);
  assert.equal(waterside([{ ...big, flat: false, level: null }], 0, 0, g).y, 310, 'a river lies as high as its bank'); assert.equal(waterside([{ ...big, flat: false }], 0, 0, () => null), null, 'land not in yet');
});

test('a mountain stands where it is, as high as it is, and nowhere else', () => {
  // a wall 500 m over the lake, 5 km to the east (x), as wide as 40 degrees; flat land elsewhere, a little under the water
  const land = (x, z) => (Math.abs(Math.atan2(z, x)) < 0.35 && Math.hypot(x, z) > 5000 && Math.hypot(x, z) < 5600 ? 800 : 299), at = { x: 0, y: 300, z: 0 }, R = run(at, land);
  assert.ok(Math.abs(R[0] - 0.1) < 0.012, `${R[0]}`); assert.ok(Math.abs(1 / R[1] - 5200) < 420, `${1 / R[1]}`); const west = SKYLINE.N; assert.equal(R[west], 0); assert.equal(R[SKYLINE.N / 2], 0);
  const up = (x, y, z, dx, dz) => skylineAt(R, at, x, y, z, dx, dz); assert.ok(Math.abs(up(0, 300, 0, 1, 0) - 0.0955) < 0.012); assert.equal(up(0, 300, 0, -1, 0), 0); assert.equal(up(0, 300, 0, 0, 1), 0);
  // half way over, it stands twice as high; seen from higher water it is lower; past it, it does not grow for ever
  assert.ok(Math.abs(Math.tan(Math.asin(up(2600, 300, 0, 1, 0))) / 0.1 - 2) < 0.3); assert.ok(up(0, 400, 0, 1, 0) < up(0, 300, 0, 1, 0)); assert.ok(up(9000, 300, 0, 1, 0) < 0.6);
  assert.ok(run(at, () => null).every((v, i) => i % 2 || v === 0), 'land not in yet: open sky');
  for (const s of [`min(${SKYLINE.NIGH.toFixed(2)}`, `${(0.5 / SKYLINE.N).toFixed(6)}`]) assert.ok(SKYLINE_GLSL.includes(s), 'the shader has the same numbers');
});

test('it is worked out a little at a time, only when something changed, and the new ring slides in', () => {
  const S = new Skyline(), lake = [box(-500, 500, 100, 900)], hill = (x) => (x > 2000 ? 900 : 290); let calls = 0; const g = (x, z) => { calls++; return hill(x, z); }, C = S.uniforms.ringC.value;
  let now = 1e4, frames = 0; S.update(0.016, 0, 0, lake, g, 1, undefined, now); while (S.job && frames < 5000) { S.update(0.016, 0, 0, lake, g, 1, undefined, now += 16); frames++; } assert.equal(C.w, 1); assert.equal(C.y, 300); assert.ok(S.ring[0] > 0.1); const was = calls;
  for (let i = 0; i < 300; i++) S.update(0.016, 10, 0, lake, g, 1, undefined, now += 16); assert.equal(calls, was, 'nothing changed: nothing looked up');
  const old = S.ring[0]; const g2 = () => 290; S.update(0.016, 200, 0, lake, g2, 1, undefined, now += 16); for (let i = 0; S.job && i < 5000; i++) S.update(0.016, 200, 0, lake, g2, 1, undefined, now += 16); assert.equal(S.ring[0], old, 'not at once'); S.update(SKYLINE.EASE / 2, 200, 0, lake, g2, 1, undefined, now += 16); assert.ok(S.ring[0] > 0 && S.ring[0] < old); for (let i = 0; i < 5; i++) S.update(SKYLINE.EASE / 2, 200, 0, lake, g2, 1, undefined, now += 16); assert.equal(S.ring[0], 0);
  now += SKYLINE.WAIT; S.update(0.016, 900, 0, [], g, 1, undefined, now); assert.equal(C.w, 0, 'no water: off'); S.dispose();
});

test('water mirrors the sky as it is drawn: the same formula, the same glow, after the parts that hold them', () => {
  assert.equal(SKY_GLOW.replace('s3 * s3 * s3 * s3', 'pow(s, 12.0)').replace('s3 *', 'pow(s, 3.0) *'), SUN_GLOW); const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <worldpos_vertex>', fragmentShader: `#include <common>\n#include <fog_pars_fragment>\n${AFTER_PARS}\n#include <normal_fragment_maps>\n#include <opaque_fragment>` }; waterMaterial({ value: 0 }).onBeforeCompile(sh); const f = sh.fragmentShader;
  assert.ok(f.indexOf('vec3 skyThere(') > f.indexOf(AFTER_PARS) && f.includes(SKY_THERE_GLSL)); assert.ok(f.includes('skyRise(d.xz, u)') && f.includes('skyThere(Rf, uHorizon, uZenith)')); assert.ok(sh.uniforms.ringT && sh.uniforms.ringC);
});

test('the cheaper sums say what the full ones do: the tone within 8 % over the colours a sky has, the sky at a fixed height the same as anywhere', () => {
  const [, a, b] = /c \* c \* \((\d\.\d+) \+ (\d\.\d+) \* c\)/.exec(SKY_THERE_GLSL).map(Number);
  for (let c = 0.2; c <= 1.1; c += 0.05) { const k = c * c * (a + b * c) / c ** 2.2; assert.ok(Math.abs(k - 1) < 0.08, `${c.toFixed(2)}: ${k.toFixed(3)}`); }
  for (const y of [SEA_LOOK.RIM, SEA_LOOK.UPPER]) {
    const [, h, up, h2, u] = /away\.x \* ([\d.]+), ([\d.]+), away\.z \* ([\d.]+)\), ([\d.]+),/.exec(skyLevel('away', y)).map(Number);
    assert.ok(h === h2 && Math.abs(h * h + up * up - 1) < 1e-4, 'a way is 1 long'); assert.ok(Math.abs(u - up ** SKYFIT.UP) < 1e-4);
  }
});
