// Light from the sky (src/skylight.js), soft shadows (src/softshade.js) and ambient occlusion (src/ao.js): the numbers behind them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../vendor/three.module.min.js';
import { LIGHTS, SPLIT } from '../src/scene.js';
import { READY, SKY_F } from '../src/sky.js';
import { SKYLIGHT, SKY_L, aim, fitLight, indoors, lightAt, lightOn, skyLit } from '../src/skylight.js';
import { DISC, SOFT, edgeOf, wayFrom } from '../src/softshade.js';
import { CAST, wayPast } from '../src/castshade.js';
import { AO, LINES, Occlusion, lineShade, turnOf } from '../src/ao.js';
import { FOL } from '../src/foliage.js';

const src = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8'), rgb = (c) => { const k = new THREE.Color(c); return [k.r, k.g, k.b]; };
const across = (q, y) => Math.sqrt(Math.max(0, 1 - q * q - y * y));

test('light from the sky: six numbers a colour give what the whole sky gives, and flat ground keeps the light it had', () => {
  for (const n of Object.keys(READY)) {
    const L = LIGHTS[n], F = [...READY[n].slice(0, 36), 1, 0], hs = rgb(L.hs), hg = rgb(L.hg), out = fitLight(F, hs, hg, L.cloud, 1, new Float32Array(24)), lit = skyLit(F, L.cloud), land = hg.map((g, k) => SKYLIGHT.LAND * g / hs[k]);
    lightAt(out, 0, 1).forEach((v) => assert.ok(Math.abs(v - 1) < 0.01, `${n}: flat ground ${v}`));
    for (let y = -0.2; y <= 1; y += 0.15) for (let q = -1; q <= 1; q += 0.2) {
      if (q * q + y * y > 1) continue; const want = lightOn(lit, land, [q, y, across(q, y)]), up = (1 + y) / 2, got = lightAt(out, q, y);
      for (let k = 0; k < 3; k++) { const w = Math.min(SKYLIGHT.MOST, want[k] / (land[k] * (1 - up) + up)); assert.ok(Math.abs(got[k] - w) < 0.09, `${n} ${q.toFixed(1)},${y.toFixed(1)} ${k}: ${got[k]} for ${w}`); }
    }
    const to = lightAt(out, 1, 0), away = lightAt(out, -1, 0); assert.ok(to[0] > away[0], `${n}: a wall toward the sun gets more`); if (L.air[0] < 5) assert.ok(to[0] / to[2] > 1.2 && away[0] / away[2] > 1.1, `${n}: the low sky's light is warm, what comes from overhead is not`);
  }
  // a sky that is the same all over: a wall sees half of it, as three's plain light has it
  const even = new Array(38).fill(0); even[0] = even[1] = even[2] = 0.5; even[36] = 1; const out = fitLight(even, [1, 1, 1], [0.2, 0.2, 0.2], 0, 1, new Float32Array(24)); for (const [q, y] of [[1, 0], [0, 0], [0.6, 0.5], [0, 1]]) lightAt(out, q, y).forEach((v) => assert.ok(Math.abs(v - 1) < 0.03, `${q},${y}: ${v}`));
  // under a closed sky nothing changes
  fitLight(even, [1, 1, 1], [0, 0, 0], 1, 0, out); assert.ok(out.slice(0, 18).every((v) => v === 0));
});

test('light from the sky: every lit material has it by reference, the shader is the same sum, and the garage has none of it', () => {
  const C = THREE.ShaderChunk; assert.ok(C.lights_pars_begin.includes('irradiance *= max( 1.0 + skyL[ 0 ] + dotNL * ( skyL[ 1 ] + dotNL * skyL[ 3 ] ) + toSun * ( skyL[ 2 ] + dotNL * skyL[ 4 ] + toSun * skyL[ 5 ] ), 0.0 );'));
  for (const k of ['lambert', 'phong', 'standard']) assert.equal(THREE.UniformsUtils.clone(THREE.ShaderLib[k].uniforms).skyL.value, SKY_L);
  assert.ok(C.lights_fragment_maps.indexOf('skyMirror(') < C.lights_fragment_maps.indexOf('getIBLRadiance(') && C.lights_fragment_maps.includes('!defined(USE_ENVMAP)'));
  // the sun's side as a camera sees it: straight ahead of one that looks that way
  SKY_F[36] = 0.6; SKY_F[37] = -0.8; const cam = new THREE.PerspectiveCamera(); cam.position.set(5, 3, 2); cam.lookAt(5.6, 3, 1.2); cam.updateMatrixWorld(); aim(cam.matrixWorldInverse.elements); assert.ok(Math.abs(SKY_L[18]) < 1e-6 && Math.abs(SKY_L[19]) < 1e-6 && Math.abs(SKY_L[20] + 1) < 1e-6);
  const was = [...SKY_L], room = {}; SKY_L[3] = was[3] = 0.5; indoors(room); room.onBeforeRender(); assert.ok(SKY_L.every((v) => v === 0)); room.onAfterRender(); assert.deepEqual([...SKY_L], was);
});

test('soft shadows: sharp where a thing stands, wider the farther it is, on the map and under the rider', () => {
  assert.equal(edgeOf(0), SOFT.SHARPEST); let last = 0; for (let w = 0; w < 30; w += 0.5) { const e = edgeOf(w); assert.ok(e >= last && e <= SOFT.MOST); last = e; } assert.equal(last, SOFT.MOST);
  // the sun is 0.53 degrees wide: the edge is wider than its own, but by less than three times
  const own = Math.tan(0.53 / 2 * Math.PI / 180); assert.ok(SOFT.WIDE > own && SOFT.WIDE < own * 3);
  // what the map's answers are taken for: between the steps they come from
  const [A, B, C] = SOFT.STEPS; assert.ok(wayFrom(0, 0, 0) < A && wayFrom(1, 0, 0) > A && wayFrom(1, 0, 0) < B && wayFrom(1, 1, 0) > B && wayFrom(1, 1, 0) < C && wayFrom(1, 1, 1) > C);
  // the box they are measured in is the scene's
  const s = src('scene.js'), at = (k) => +new RegExp(`sc\\.${k} = (-?\\d+)`).exec(s)[1]; assert.equal(at('right') - at('left'), SOFT.BOX); assert.equal(at('far') - at('near'), SOFT.DEEP); assert.ok(s.includes('sun.shadow.radius = 2;') && THREE.ShaderChunk.lights_fragment_begin.includes('softOr( directionalShadowMap[ i ]'));
  assert.equal(DISC.length, SOFT.TAPS); const mean = DISC.reduce((m, p) => [m[0] + p[0] / DISC.length, m[1] + p[1] / DISC.length], [0, 0]); assert.ok(Math.hypot(...mean) < 0.12 && DISC.every((p) => Math.hypot(...p) <= 1), 'the shadow stays where it was');
  // under a rider: a part h m over the wheels throws its shadow h / sin(sun) of way off
  for (const el of [0.25, 0.5, 0.75]) { const c = Math.sqrt(1 - el * el); for (const h of [0, 0.4, 1, 1.8]) { const w = -(CAST.MID * el + h * c / el * c); assert.ok(Math.abs(wayPast(w, el) - h / el) < 1e-9, `${el} ${h}`); } }
  assert.ok(wayPast(-3, 0.99) < 12 && wayPast(1, 0.5) === 0);
});

test('ambient occlusion: nothing on any flat surface however it leans, dark in a corner, and not round what stands in front', () => {
  // a camera's depth, as the frame holds it: near scene in 0..SPLIT. Rays x (up and down the picture) against surfaces
  const n = 0.3, depth = (z) => SPLIT * (1 - n / z), k = (z) => z * z / n / SPLIT, shade = (z, x, px) => LINES.map(([, , l]) => { const o = px * l; return lineShade(depth(z(x)), depth(z(x + o)), depth(z(x - o)), k(z(x)), o * z(x)); });
  for (const lean of [-3, -0.5, 0, 1, 6]) for (const far of [2, 9, 30]) { const flat = (x) => far / (1 + lean * x); for (const v of shade(flat, 0.02, AO.R / far)) assert.ok(v < 1e-6, `leaning ${lean} at ${far} m: ${v}`); }
  // the floor (4 m under the eye) meets a wall 6 m off: dark at the corner, clear half a metre out; a wall's outer edge gets nothing
  const room = (x) => Math.min(x < 0 ? 4 / -x : 1e9, 6), foot = -4 / 6, sum = (v) => v.reduce((a, b) => a + b); assert.ok(sum(shade(room, foot, AO.R / 6)) > 0.2, `${shade(room, foot, AO.R / 6)}`); assert.ok(sum(shade(room, -4 / 5.2, AO.R / 5.2)) < 0.01); assert.ok(sum(shade(room, 0.1, AO.R / 6)) < 0.01);
  const edge = (x) => 6 + Math.abs(x) * 6; assert.ok(sum(shade(edge, 0, AO.R / 6)) === 0, 'an outer edge');
  // a leg two metres in front of the ground behind it throws no shade there
  const leg = (x) => (x > 0.03 ? 3 : 5); assert.ok(sum(shade(leg, 0, AO.R / 5)) < 1e-9);
  assert.deepEqual([[0, 0], [0, 1], [1, 0], [1, 1]].map((p) => turnOf(...p)), [0, 0.25, 0.5, 0.75]);
  const o = new Occlusion(null, SPLIT), said = []; o.render((m, t) => said.push([m, t]), 801, 1200, new THREE.PerspectiveCamera(60, 0.7, 0.3, 100)); assert.deepEqual([o.rt.width, o.rt.height, said.length], [401, 600, 1]); assert.ok(Math.abs(o.mat.uniforms.size.value.x - 300 / Math.tan(Math.PI / 6)) < 1e-6);
  // High alone pays for the depth it reads
  assert.ok(src('post.js').includes('this.rt.resolveDepthBuffer = false;') && src('world.js').split(' ao: true').length === 2 && src('main.js').includes('{ ao: !!Q.ao, samples: Q.samples ?? 4 }'));
});

test('haze once a corner on near trees keeps the way to the eye their pixels ask for', () => {
  assert.ok(src('world.js').includes('hazeOnce(sh, true)') && src('understory.js').includes('hazeOnce(sh, true)') && src('foliage.js').includes('vFogV') && FOL);
  assert.ok(src('leaflight.js').includes("seen ? ' varying vec3 vFogV;' : ''"));
});
