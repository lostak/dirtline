// The light that comes off the land onto what stands on it (src/landlight.js): how much, in which colour, how far it goes, and that flat ground and what
// is far off never pay for it.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import '../src/scene.js';
import { GLOW, GLOW_R } from '../src/lightfield.js';
import { NMAX, TREE_TEX } from '../src/treeshade.js';
import { LAND, LAND_G, LAND_GLSL, LAND_R, LandLight, cellLight, installLandLight, landAt, landField, spread } from '../src/landlight.js';

const run = (g) => { let r; do r = g.next(); while (!r.done); return r.value; }, near = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m || ''} ${a} vs ${b}`);
const GREEN = [96, 120, 60], RED = [190, 120, 80], sunIn = [1.6, 1.5, 1.3], skyIn = [1.7, 1.9, 2.1], ground = [0.24, 0.18, 0.12];
const layer = () => TREE_TEX.occ.image.data.subarray(NMAX * NMAX * 2 * GLOW.LAYER), lum = ([r, g, b]) => 0.21 * r + 0.72 * g + 0.07 * b;
const sunny = (color) => () => ({ color, sun: 1, sky: 1 });
const made = (at, more = {}, x = 0, z = 0) => { GLOW_R[3] = 0; const L = new LandLight(null), now = { sunDir: new THREE.Vector3(-0.45, 0.62, 0.64).normalize(), sunIn, skyIn, ground, snow: 0, news: 0, ...more }; let t = 0; const go = (n, a = x, b = z) => { for (let i = 0; i < n; i++) { t += 16; L.update(at, a, b, now, 0.016, t); } }; for (let i = 0; i < 4000 && !(L.builds && L.up === 1); i++) go(1); assert.equal(L.builds, 1); return { L, now, go }; };

test('land light: a cell gives back its colour\'s share of the sun and the sky that get to it, snow nearly all', () => {
  const [r, g] = cellLight(GREEN, 1, 1, 0, sunIn, skyIn); near(r, (96 / 255) ** 2.2 * 3.3, 1e-9); near(g, (120 / 255) ** 2.2 * 3.4, 1e-9);
  const shade = cellLight(GREEN, 0, 0.5, 0, sunIn, skyIn); near(shade[1] / g, 0.95 / 3.4, 1e-9, 'in the shade the sky alone'); near(cellLight(GREEN, 1, 1, 1, sunIn, skyIn)[1], 0.8 * 3.4, 1e-9); assert.ok(cellLight(null, 1, 1, 0, sunIn, skyIn)[0] > 0.2, 'land not known yet: some');
  assert.ok(cellLight([255, 255, 255], 1, 1, 1, sunIn, skyIn)[1] < LAND.FULL, 'and the brightest snow still fits in a byte');
});

test('land light: spreading keeps an even field even, right up to a house, and mixes over some 9 m, no farther', () => {
  const n = 32, A = new Float32Array(n * n * 2).fill(0.5), open = new Float32Array(n * n).fill(1); for (let j = 10; j < 14; j++) for (let i = 10; i < 14; i++) { open[j * n + i] = 0; A[(j * n + i) * 2] = 99; }
  const e = run(spread(A, open, n)); for (let k = 0; k < n * n; k++) if (open[k]) near(e[k * 2], 0.5, 1e-5);
  const B = new Float32Array(n * n * 2), all = new Float32Array(n * n).fill(1); for (let j = 0; j < n; j++) for (let i = 16; i < n; i++) B[(j * n + i) * 2] = 1; const s = run(spread(B, all, n)), at = (i) => s[(16 * n + i) * 2]; near(at(15) + at(16), 1, 1e-5, 'half and half on the line'); assert.ok(at(15) > 0.3 && at(14) > 0.05 && at(12) < 1e-6 && at(19) > 1 - 1e-6, [11, 12, 13, 14, 15, 16].map(at).join());
});

test('land light: a wall is lit by what lies before it: green by a meadow, red by rock, and by the sunny side more than by the shady one', () => {
  const { L } = made((x) => ({ color: x < 0 ? GREEN : RED, sun: x < 0 ? 1 : 0.1, sky: 1 })), px = layer(), W = landAt(px, LAND_R, LAND_G, [-12, 1, 0], [-1, 0, 0]), E = landAt(px, LAND_R, LAND_G, [12, 1, 0], [1, 0, 0]); L.off();
  assert.ok(W[1] > W[0] * 1.1, `green ${W}`); assert.ok(lum(W) > 0.05, 'more than the plain light'); const rock = made(sunny(RED)), R = landAt(px, LAND_R, LAND_G, [0, 1, 0], [0, 0, 1]); rock.L.off(); assert.ok(R[0] > R[1] * 1.8 && R[1] > R[2], `red ${R}`); assert.ok(lum(E) < lum(R) * 0.5, `in the shade less ${E}`);
  // as much as it should be, to a few in a hundred: half of what the land gives back, less half the plain light
  near(R[0], 0.5 * ((190 / 255) ** 2.2 * 3.3 - ground[0]), 0.03);
});

test('land light: what faces up gets none, what faces down twice what a wall does, and out of the field nothing changes', () => {
  const { L } = made(sunny(GREEN)), px = layer(), wall = landAt(px, LAND_R, LAND_G, [0, 1, 0], [1, 0, 0]), under = landAt(px, LAND_R, LAND_G, [0, 1, 0], [0, -1, 0]), half = LAND.N * LAND.CELL / 2; near(under[1], wall[1] * 2, 1e-3); assert.deepEqual(landAt(px, LAND_R, LAND_G, [0, 1, 0], [0, 1, 0]), [0, 0, 0]); assert.deepEqual(landAt(px, LAND_R, LAND_G, [half + 9, 1, 0], [1, 0, 0]), [0, 0, 0]);
  const edge = landAt(px, LAND_R, LAND_G, [half - 9, 1, 0], [1, 0, 0]); assert.ok(edge[1] > 0 && edge[1] < wall[1] * 0.3, 'fading at its rim'); L.off(); assert.equal(LAND_R[3], 0);
});

test('land light: made again when you have gone on, when the sun has turned or snow has come, not for nothing; a slice a frame; none after dark', () => {
  const { L, now, go } = made(sunny(GREEN)); go(400); assert.equal(L.builds, 1, 'standing still'); go(300, 20, 0); assert.equal(L.builds, 1); go(600, 80, 0); assert.equal(L.builds, 2, 'on the way'); assert.equal(L.up, 1, 'the old one stays until the new one is there');
  now.sunDir = new THREE.Vector3(0.7, 0.3, 0.1).normalize(); go(600, 80, 0); assert.equal(L.builds, 3); now.snow = 1; go(600, 80, 0); assert.equal(L.builds, 4); near(LAND_G[3], LAND.BLUE[1], 1e-6, 'snow is blue enough to be white'); now.news = 1; go(900, 80, 0); assert.equal(L.builds, 5);
  go(1, 4000, 0); assert.equal(LAND_R[3], 0, 'after a leap the old one is nobody\'s'); go(900, 4000, 0); assert.equal(LAND_R[3], 1); GLOW_R[3] = 1; go(1, 4000, 0); assert.equal(LAND_R[3], 0, 'the lamps need the layer'); GLOW_R[3] = 0;
  const slices = landField(sunny(GREEN), 0, 0); let k = 0, most = 0; for (;;) { const t = performance.now(), d = slices.next().done; most = Math.max(most, performance.now() - t); if (d) break; k++; } assert.ok(k > 200, `${k} slices`);
});

test('land light: it goes in beside the evening\'s light, in every lit material, with no picture more; the shader and the numbers here agree', () => {
  const C = THREE.ShaderChunk; assert.equal(installLandLight(), false, 'once'); assert.match(C.lights_fragment_begin, /irradiance \*= treeSS\.y;\s*if \( landR\.w > 0\.0 \) irradiance \+= landLight\([^;]*treeSS\.y \);\s*if \( glowR\.w > 0\.0 \)/); assert.ok(!/sampler/.test(LAND_GLSL));
  for (const k of ['lambert', 'phong', 'standard', 'physical']) { const u = THREE.UniformsUtils.clone(THREE.ShaderLib[k].uniforms); assert.equal(u.landR.value, LAND_R); assert.equal(u.landG.value, LAND_G); }
  assert.ok(LAND_GLSL.indexOf('return vec3(0.0)') < LAND_GLSL.indexOf('texture('), 'the ground itself looks nothing up'); assert.ok(LAND_GLSL.includes(`e *= e * ${LAND.FULL.toFixed(4)}`) && LAND_GLSL.includes(`* ${LAND.OUT.toFixed(4)} - landR.xy`) && LAND_GLSL.includes(`up > ${LAND.FLAT.toFixed(4)}`));
});
