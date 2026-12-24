// The evening light (src/scene.js LIGHTS.golden): gold sun against neutral shade, and a sky that is never mauve.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LIGHTS, lightLevelOf } from '../src/scene.js';
import { blendLights, liveLight } from '../src/live.js';

const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255);
const lin = (s) => hex(s).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
// the sky shader's gradient, in display colour, at a height above the horizon (sine)
const skyAt = (L, h) => { const a = hex(L.hor), b = hex(L.zen), m = L.mid || [0, 0, 0], u = h ** 0.55; return a.map((v, i) => v + (b[i] - v) * u + m[i] * 4 * u * (1 - u)); };

// purples are the colours with less green than either red or blue: by how much
const mauve = ([r, g, b]) => Math.min(r, b) - g;

test('golden hour: the sun is gold, the shade is not, and there is contrast between them', () => {
  const G = LIGHTS.golden, sun = lin(G.sun), sky = lin(G.hs);
  assert.ok(sun[0] > sun[1] && sun[1] > sun[2] && sun[0] / sun[2] > 4, `a gold sun: ${sun}`);
  assert.ok(Math.max(...sky) / Math.min(...sky) < 1.15, `the shade is neutral, neither rust (as it was) nor mint: ${sky}`);
  // a slope square to the sun against the same one in the shade, as three lights them
  const up = G.hi, lit = sun.map((v, i) => v * G.si + sky[i] * up), shade = sky.map((v) => v * up);
  const lum = (c) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722, k = lum(lit) / lum(shade);
  assert.ok(k > 2 && k < 4.5, `sunlit ground ${k.toFixed(2)} times the shade`);
  assert.ok(lit[0] / lit[2] > 1.6 * (shade[0] / shade[2]), 'and clearly warmer');
  assert.ok(lightLevelOf(G) > lightLevelOf(LIGHTS.dusk) && lightLevelOf(G) < 1.6, `level ${lightLevelOf(G)}`);
});

test('golden hour: from the horizon to overhead the sky is never mauve, and its ends are the haze and the zenith', () => {
  const G = LIGHTS.golden;
  for (let h = 0; h <= 1.0001; h += 0.02) {
    const [r, g, b] = skyAt(G, Math.min(1, h));
    assert.ok(mauve([r, g, b]) < 0, `h ${h.toFixed(2)}: ${[r, g, b].map((v) => v.toFixed(2))}`);
    assert.ok(Math.max(r, g, b) <= 1, 'nothing clipped');
  }
  assert.deepEqual(skyAt(G, 0), hex(G.hor)); skyAt(G, 1).forEach((v, i) => assert.ok(Math.abs(v - hex(G.zen)[i]) < 1e-9));
  assert.ok(mauve(skyAt({ hor: '#eaa276', zen: '#405683' }, 0.4)) > 0.03, 'the old one was');
});

test('Live light: the tint comes and goes with the sun, half of it half way, none by day', () => {
  blendLights([[LIGHTS.day, 0.5], [LIGHTS.golden, 0.5]]).mid.forEach((v, i) => assert.ok(Math.abs(v - LIGHTS.golden.mid[i] / 2) < 1e-9));
  assert.equal(blendLights([[LIGHTS.day, 1]]).mid, undefined);
  let last = null;
  for (let m = 0; m < 24 * 60; m += 2) {
    const L = liveLight(LIGHTS, 44, -121, Date.UTC(2026, 5, 20, 0, m)).L, v = (L.mid || [0, 0, 0])[1];
    if (last != null) assert.ok(Math.abs(v - last) < 0.02, `no jump at minute ${m}`);
    last = v;
  }
});
