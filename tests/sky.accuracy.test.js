// The clear sky (src/atmosphere.js, src/sky.js): sunlight scattered by real air, and the short formula the sky and the haze are drawn with.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AIR, Air, SKYFIT, fitSky, fitting, plainSky, skyFitAt } from '../src/atmosphere.js';
import { AIRY, ATS, READY, SKY_F, Skies, hazeTint, inShade, means, skyClear, sunFor, sunlit } from '../src/sky.js';
import { LIGHTS } from '../src/scene.js';
import { BLOOM, bright } from '../src/bloom.js';

const air = new Air(AIRY.DUST), rad = Math.PI / 180, show = (c) => c.map((v) => v ** (1 / 2.2)), src = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
const look = (el, az, s) => { const l = Math.hypot(s[0], s[2]), x = s[0] / l, z = s[2] / l, c = Math.cos(az), q = Math.sin(az), e = Math.cos(el); return [(x * c - z * q) * e, Math.sin(el), (x * q + z * c) * e]; };

test('the air: blue overhead, pale at the horizon, the evening sun red, a darker sky from a mountain top', () => {
  const noon = sunFor([1, 0, 0], 45), up = air.sky([0, 1, 0], noon, 500), low = air.sky(look(2 * rad, Math.PI, noon), noon, 500);
  // air scatters blue about 5.7 times as much as red; with dust and further bounces a clear zenith is some 3 to 6 times as blue as red
  assert.ok(Math.abs(AIR.RAY[2] / AIR.RAY[0] - 5.7) < 0.1); assert.ok(up[2] / up[0] > 2.5 && up[2] / up[0] < 6.5, `${up[2] / up[0]}`);
  assert.ok(low[2] / low[0] < up[2] / up[0] * 0.65 && low[1] > up[1] * 2, 'paler and brighter low down');
  const at = (el) => air.sun(sunFor([1, 0, 0], el), 0), hi = at(80), lo = at(1);
  // a clear day lets about nine tenths of the red and seven tenths of the blue of a high sun through; at the horizon hardly any blue
  assert.ok(hi[0] > 0.8 && hi[2] > 0.5 && hi[2] < 0.8, `${hi}`); assert.ok(lo[0] / lo[2] > 15, `${lo}`); let last = 0; for (let e = 0; e <= 90; e += 5) { const v = at(e)[1]; assert.ok(v >= last); last = v; }
  const peak = air.sky([0, 1, 0], noon, 4000); assert.ok(peak[1] < up[1] * 0.8 && peak[2] / peak[0] > up[2] / up[0], 'deeper blue higher up');
  // against the exact sum down one straight ray: the air's thickness overhead
  const deep = AIR.RAY[2] * AIR.RAY_H + (AIR.MIE + AIR.MIE_A) * AIRY.DUST * AIR.MIE_H + AIR.OZONE[2] * AIR.OZONE_AT[1]; assert.ok(Math.abs(at(90)[2] / AIR.SUN[2] - Math.exp(-deep)) < 0.01);
});

test('the formula: within a step or two of the worked-out sky everywhere but in the sun\'s own glare, and the same however it is built', () => {
  for (const [n, el] of Object.entries(ATS)) {
    const s = sunFor(LIGHTS[n].dir, el), { F, k } = fitSky(air, s, AIRY.AT, LIGHTS[n].air[1]); let sum = 0, N = 0;
    for (let e = 1; e < 90; e += 4) for (let a = 0; a < 6.28; a += 0.3) {
      const d = look(e * rad, a, s); if (d[0] * s[0] + d[1] * s[1] + d[2] * s[2] > SKYFIT.NEAR_SUN) continue; const w = show(air.sky(d, s, AIRY.AT).map((v) => v * k)); if (Math.max(...w) > SKYFIT.TOP / 2) continue;
      skyFitAt(F, d, s).forEach((v, c) => { sum += Math.abs(v - w[c]); N++; });
    }
    assert.ok(N > 300 && sum / N < 0.014, `${n}: ${sum / N}`);
    [...F, ...sunlit(air.sun(s, AIRY.AT))].forEach((v, i) => assert.ok(Math.abs(v - READY[n][i]) < 2e-3, `${n}: READY is this model's (${i}: ${v} against ${READY[n][i]})`)); assert.equal(READY[n].length, 39);
    assert.ok(Math.abs(skyFitAt(F, [0, 1, 0], s)[1] - LIGHTS[n].air[1]) < 0.03, `${n}: as bright overhead as asked`);
    // bit by bit is the same as at once, in short steps
    const g = fitting(air, s, AIRY.AT, LIGHTS[n].air[1]); let r, steps = 0; while (!(r = g.next()).done) steps++; assert.deepEqual(r.value.F, F); assert.ok(steps >= SKYFIT.DIRS[0]);
  }
  const p = plainSky([0.8, 0.7, 0.6], [0.1, 0.2, 0.5], [0.05, 0, 0]), at = (h) => skyFitAt(p, [Math.sqrt(1 - h * h), h, 0], [1, 0, 0]);
  at(0).forEach((v, c) => assert.ok(Math.abs(v - [0.8, 0.7, 0.6][c]) < 1e-9)); at(1).forEach((v, c) => assert.ok(Math.abs(v - [0.1, 0.2, 0.5][c]) < 1e-9)); assert.ok(Math.abs(at(0.5 ** (1 / SKYFIT.UP))[0] - 0.5) < 1e-9);
});

test('the sky over a ride: right at once, worked out for your height in small steps, and it goes over without a jump', () => {
  const S = new Skies(), hor = [0.8, 0.8, 0.8], zen = [0.2, 0.3, 0.6]; S.set(LIGHTS.day, hor, zen, [0, 0, 0]); for (let i = 0; i < 36; i++) assert.ok(Math.abs(SKY_F[i] - READY.day[i]) < 1e-5);
  let t = 0, most = 0, frames = 0, was = [...SKY_F]; const now = () => (t += 0.3);   // every step takes 0.3 ms here
  while (frames++ < 4000) { const a = t; S.tick(1 / 60, 3100, now); most = Math.max(most, t - a); for (let i = 0; i < 36; i++) assert.ok(Math.abs(SKY_F[i] - was[i]) < 0.03, 'no jump'); was = [...SKY_F]; if (S.done && !S.job && !S.tick(1 / 60, 3100, now)) break; }
  assert.ok(frames < 4000, 'it arrives'); assert.ok(most < AIRY.SLICE + 1, `${most} ms a frame`); assert.equal(S.up, 3000);
  const top = fitSky(air, sunFor(LIGHTS.day.dir, 38), 3000, LIGHTS.day.air[1]).F; for (let i = 0; i < 36; i++) assert.ok(Math.abs(SKY_F[i] - top[i]) < 5e-3, `${i}: ${SKY_F[i]} ${top[i]}`);
  // lights with no clear sky keep the three colours they were given; half clear lies between
  S.set(LIGHTS.rain, hor, zen, [0, 0, 0]); skyClear([1, 0, 0]).forEach((v, c) => assert.ok(Math.abs(v - hor[c]) < 1e-6)); skyClear([0, 1, 0]).forEach((v, c) => assert.ok(Math.abs(v - zen[c]) < 1e-6)); assert.equal(SKY_F[38], 0);
  const mid = means(plainSky(hor, zen, [0.01, 0.02, 0.03])); mid.mid.forEach((v, c) => assert.ok(Math.abs(v - [0.01, 0.02, 0.03][c]) < 1e-6));
});

test('haze: blue goes first and red last; mist in a valley has the sky\'s colour once the sun is down, the sunset\'s before', () => {
  const T = hazeTint(LIGHTS.day.fog); assert.ok(T[0] < 1 && Math.abs(T[1] - 1) < 1e-9 && T[2] > 1); const thick = hazeTint(LIGHTS.rain.fog); assert.ok(thick[2] < T[2], 'thick damp air is grey');
  assert.ok(inShade(0.5) > 0.75 && inShade(4) > 0.2 && inShade(4) < 0.7 && inShade(38) === 0); assert.ok(src('scene.js').includes('skyF[12].z > 0.0 ? mix(skyLow(hzD) + hzGlow, skyClear('));
});

test('bloom: only what is brighter than its surroundings spreads, softly, and a day in the sun pays nothing for it', () => {
  const [C, N] = BLOOM.CUT, K = BLOOM.KNEE; assert.equal(bright(C - K), 0); assert.ok(Math.abs(bright(C + K) - K) < 1e-9 && Math.abs(bright(3) - (3 - C)) < 1e-9); assert.equal(bright(50), BLOOM.MOST - C, 'a lamp straight in the eye is held');
  let last = 0; for (let v = 0; v < 8; v += 0.01) { const y = bright(v); assert.ok(y >= last && y - last < 0.0101 && y <= v); last = y; } assert.ok(N < C && bright(0.9, N) > bright(0.9), 'at night a lit window is enough');
  const share = (lit) => Math.min(1, Math.max(0, (lit - BLOOM.FROM[0]) / (BLOOM.FROM[1] - BLOOM.FROM[0]))); assert.equal(share(LIGHTS.day.lit), 0); assert.equal(share(LIGHTS.overcast.lit), 0); assert.equal(share(LIGHTS.night.lit), 1); assert.equal(share(LIGHTS.dusk.lit), 1); assert.ok(share(LIGHTS.golden.lit) > 0);
  const post = src('post.js'); assert.ok(post.includes('if (glow > 0) this.bloom.render(') && post.includes('if (bloom > 0.0) c += texture2D(tBloom, vUv).rgb * bloom;'));
  // (all its pictures together: how many of the frame's pixels are filled)
  let fill = 0; for (let i = 0; i < BLOOM.LEVELS; i++) fill += 1 / (BLOOM.FIRST * 2 ** i) ** 2 * (i < BLOOM.LEVELS - 1 ? 2 : 1); assert.ok(fill < 0.17, `${fill}`);
});

test('the weather may close in while the air is still being worked out, and open again: no harm, and the colours come', () => {
  const S = new Skies(), clear = { ...LIGHTS.day, dir: [0.4, 0.7, 0.5] }, grey = { ...LIGHTS.overcast, dir: [0.4, 0.7, 0.5] }, c = [0.5, 0.6, 0.7]; assert.ok(clear.air && !grey.air); let t = 0; const now = () => (t += 1);
  S.set(clear, c, c, c); S.tick(0.016, 0, now); assert.ok(S.job, 'at work'); S.set(grey, c, c, c); for (let i = 0; i < 20000 && S.job; i++) S.tick(0.016, 0, now); assert.equal(S.job, null); assert.equal(S.fit, null, 'a grey sky keeps its own colours');
  S.set(clear, c, c, c); for (let i = 0; i < 20000 && S.done !== S.key(); i++) S.tick(0.016, 0, now); assert.equal(S.done, S.key()); assert.ok(S.fit && S.fit.every(Number.isFinite));
});
test('the same sun on the mountain\'s other side is the same sky, turned round: nothing is worked out again', () => {
  const S = new Skies(), west = LIGHTS.golden, east = { ...west, dir: [-west.dir[0], west.dir[1], west.dir[2]] }, c = [0.5, 0.6, 0.7]; let t = 0; const now = () => (t += 0.05); S.set(west, c, c, c); for (let i = 0; i < 20000 && S.done !== S.key(); i++) S.tick(0.016, 900, now); assert.equal(S.done, S.key());
  const fit = S.fit, d = [0.3, 0.4, 0.86], m = [-0.3, 0.4, 0.86]; S.set(west, c, c, c); const a = skyClear(d); S.set(east, c, c, c); assert.equal(S.fit, fit, 'kept'); assert.equal(S.job, null); const b = skyClear(m); for (let k = 0; k < 3; k++) assert.ok(Math.abs(a[k] - b[k]) < 1e-6); assert.ok(Math.abs(SKY_F[36] - 0.7926) < 1e-3);
  S.set(LIGHTS.day, c, c, c); assert.notEqual(S.fit, fit, 'another height is another sky');
});
