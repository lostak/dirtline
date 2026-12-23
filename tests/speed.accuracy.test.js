// What is left out or worked out more cheaply so that phones keep up, and that nothing you could see goes with it
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import '../src/terrainshade.js';
import { TERRAIN_GLSL } from '../src/terrainshade.js';
import { TREE_GLSL } from '../src/treeshade.js';
import { CLOUD_GLSL } from '../src/cloudshade.js';
import { leafLight, hazeOnce } from '../src/leaflight.js';
import { spireMaterial } from '../src/farforest.js';
import { FARF } from '../src/spires.js';
import { DRESS } from '../src/lod.js';
const { QUALITY, DRESS_FAR, TREE_LOD, dressNear, dressShown, treesShown, treeMaterial, World } = await import('../src/world.js');

const lambert = () => ({ uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader });
const calls = (s, name) => (s.match(new RegExp(`\\b${name}\\(`, 'g')) || []).length;

test('light on leaves: every shadow is looked up at the corners, once, and still reaches the sun and the sky', () => {
  const sh = lambert(); treeMaterial().onBeforeCompile(sh);
  const vs = sh.vertexShader, fs = sh.fragmentShader;
  for (const g of [CLOUD_GLSL, TERRAIN_GLSL, TREE_GLSL]) assert.ok(vs.split(g).length === 2, 'the corner has each function once');
  assert.ok(vs.includes('vLeafL = vec3(treeShade(leafP), cloudShade(leafP) * terrainShade(leafP));'));
  assert.ok(vs.indexOf('vLeafL = ') > vs.indexOf('#include <project_vertex>'), 'after the corner has its place');
  // (what is left to include is three's own text; the light loop is written out in full)
  assert.ok(!/\bcloudShade\(|terrainShade\(/.test(fs), 'no cloud or mountain lookups at the pixel');
  assert.equal(calls(fs, 'treeShade'), 1); assert.ok(/if \(vFol\.z < -0\.5\) treeSS = treeShade\(/.test(fs), 'only bark asks at the pixel, for its sun flecks');
  const dir = fs.indexOf('directionalLights[ i ]'), on = fs.indexOf('directLight.color *= vLeafL.z;'), sun = fs.indexOf('directLight.color *= treeSS.x;');
  assert.ok(on > dir && sun > dir && Math.max(on, sun) < fs.indexOf('RE_Direct(', dir), 'on the sun before it lights the leaf');
  assert.ok(fs.indexOf('vec2 treeSS = vLeafL.xy;') < dir && fs.includes('treeSS.y'), 'and the shade of the sky is still used');
});

test('light on the far forest: worked out at the corners, clouds and mountains in it, nothing per pixel but the card', () => {
  const sh = lambert(); spireMaterial({ value: new Float32Array([210, 90]) }).onBeforeCompile(sh);
  assert.ok(sh.vertexShader.includes('(cloudShade(litP) * terrainShade(litP))') && sh.vertexShader.includes('getHemisphereLightIrradiance(hemisphereLights[i], litN)') && !sh.vertexShader.includes('tTreeOcc'));
  assert.ok(sh.fragmentShader.includes('reflectedLight.directDiffuse = diffuseColor.rgb * vLit;') && !/lights_fragment_begin|normal_fragment_begin|treeShade\(|cloudShade\(|terrainShade\(|hazeSun/.test(sh.fragmentShader));
  assert.equal(sh.fragmentShader.split('texture2D(').length - 1, 1, 'one look-up');
});

test('haze on the far forest: run at the corners from clear black, it leaves what the pixels need to match the haze everywhere else', () => {
  const sh = lambert(); hazeOnce(sh); const steps = [...sh.vertexShader.matchAll(/vHaze = vec4\(mix\(vHaze\.rgb, ([^,]*), (.*)\), vHaze\.a \* \(1\.0 - \((.*)\)\)\);/g)];
  assert.ok(steps.length >= 2); for (const [, , k, k2] of steps) assert.equal(k, k2);
  assert.ok(!sh.vertexShader.includes('gl_FragColor') && sh.fragmentShader.includes('gl_FragColor.rgb = gl_FragColor.rgb * vHaze.a + vHaze.rgb;'));
  // the same sums: haze, then mist, over a colour, against the two numbers applied to it afterwards
  const mix = (a, b, k) => a + (b - a) * k; for (const [c, h, f, g, m] of [[0.2, 0.7, 0.3, 0.9, 0.1], [0.9, 0.1, 0.8, 0.4, 0.6]]) assert.ok(Math.abs(mix(mix(c, h, f), g, m) - (c * (1 - f) * (1 - m) + mix(mix(0, h, f), g, m))) < 1e-12);
  const gone = lambert(); gone.vertexShader = ''; assert.throws(() => hazeOnce(gone), /not in the shader/);
});

test('light on leaves: a shader it does not know stops the game in testing, never a silent loss of shadow', () => {
  for (const [k, gone] of [['vertexShader', '#include <fog_vertex>'], ['vertexShader', '#include <common>'], ['fragmentShader', '#include <common>'], ['fragmentShader', '#include <lights_fragment_begin>']]) {
    const sh = lambert(); sh[k] = sh[k].replace(gone, ''); assert.throws(() => leafLight(sh), /leaf light/, gone);
  }
});

test('far trails and jumps: left out only once they are about a pixel, and no flicker at the line', () => {
  // the widest and coarsest screens each setting is meant for: pixels down, half angle of the view
  for (const [q, px] of [['low', 923], ['medium', 1384], ['high', 1846]]) {
    const F = QUALITY[q].dressFar, one = (m, d) => m / (2 * d * Math.tan(28 * Math.PI / 180)) * px; assert.equal(F, DRESS_FAR[q]);
    // a ribbon lies on the ground, seen at a slant of 1 in 4 or less from the saddle; a jump is 1.5 m of dirt on dirt
    assert.ok(one(2 / 4, F.rib) < 0.5, `${q}: ribbon ${one(2 / 4, F.rib).toFixed(2)} px`); assert.ok(one(1.5, F.feat) < 1.6, `${q}: jump ${one(1.5, F.feat).toFixed(2)} px`);
    assert.ok(F.feat > DRESS.near * 2 && F.rib > F.feat, 'nothing you ride goes');
  }
  // where the light version of a trail takes over, what it leaves out is under a pixel; medium and high as they were
  for (const [q, px] of [['low', 923], ['medium', 1384], ['high', 1846]]) { const d = dressNear(QUALITY[q]), off = DRESS.ribbonFar.maxRise / (2 * d * Math.tan(28 * Math.PI / 180)) * px; assert.ok(off < 0.9, `${q}: ${off.toFixed(2)} px at ${d} m`); assert.equal(d, q === 'low' ? 150 : DRESS.near); }
  const F = DRESS_FAR.low, ch = { lod: 1, geo: [null, { rib: {}, feat: {} }], rib: {}, feat: {} }, see = (d) => { dressShown(ch, d, F); return [ch.rib.visible, ch.feat.visible]; };
  assert.deepEqual(see(100), [true, true]); assert.deepEqual(see(F.feat + 1), [true, false]); assert.deepEqual(see(F.rib + 1), [false, false]);
  assert.deepEqual(see(F.rib * 0.97), [false, false], 'slack: a step back does not bring it back'); assert.deepEqual(see(F.rib * 0.94), [true, false]); assert.deepEqual(see(F.feat * 0.94), [true, true]);
  // what was never built, or has nothing in it, stays off
  const bare = { lod: -1, geo: [], rib: {}, feat: {} }; dressShown(bare, 10, F); assert.equal(bare.rib.visible, false);
  const noJump = { lod: 0, geo: [{ rib: {}, feat: null }], rib: {}, feat: {} }; dressShown(noJump, 10, F); assert.deepEqual([noJump.rib.visible, noJump.feat.visible], [true, false]);
});

test('far trails and jumps: not built until they are wanted, and all there again as you ride up', () => {
  const built = [], mk = (x) => ({ b: [x, x + 100, 0, 100], lod: -1, geo: [], built: [] });
  const w = { q: { dressFar: DRESS_FAR.low }, dressBudget: 1e9, tiles: new Map([['a', { dress: [mk(50), mk(1000), mk(3000)] }]]),
    setDressLod(ch, lod) { built.push(ch.b[0]); ch.lod = lod; ch.built[lod] = true; ch.geo[lod] = { rib: {}, feat: {} }; ch.rib ||= {}; ch.feat ||= {}; for (const k of ['rib', 'feat']) ch[k].visible = !(ch.hid && ch.hid[k]); } };
  const go = (x) => World.prototype.lodDress.call(w, x, 50);
  go(0); assert.deepEqual(built, [50, 1000]);
  const [, mid, far] = w.tiles.get('a').dress;
  assert.deepEqual([mid.rib.visible, mid.feat.visible, far.lod], [true, false, -1], 'a trail at 1 km, its jumps not yet, 3 km not at all');
  go(2900); assert.ok(built.includes(3000) && far.rib.visible && far.feat.visible && far.lod === 0, 'there, in full, when you arrive');
});

test('distant trees: a tile hands over to the far forest in pieces, never before that stands at full height', () => {
  for (const q of ['low', 'medium', 'high']) {
    const S = FARF[q], Q = QUALITY[q], full = S.NEAR + S.FADE; assert.equal(Q.spires, S);
    assert.ok(treesShown(full - 1, true, S) && !treesShown(full, true, S), q);
    assert.ok(treesShown(5000, false, S) && treesShown(5000, null, S), 'no far forest there yet: the trees stay');
    // a z14 tile is about 1.6 km at Whistler: the pieces must be small beside the tile round the rider, or hardly any tree is
    // ever left out (the far forest starts close by, so that hillsides aren't bald; a piece may reach twice as far)
    assert.ok(1600 / Q.treeChunks <= full * 2.05 && 1600 / Q.treeChunks <= 330, `${q}: pieces of ${(1600 / Q.treeChunks).toFixed(0)} m`);
    assert.ok(Q.treeChunks ** 2 <= 25, 'but not so small that each costs a draw call for a few trees');
  }
  assert.ok(TREE_LOD.near > 0);
});

test('the dry trail skips the puddles, the wet one has them', async () => {
  const { trailMaterial } = await import('../src/world.js'); const sh = lambert(); trailMaterial().onBeforeCompile(sh);
  const f = sh.fragmentShader, i = f.indexOf('if (wetP.x > 0.0) {'), j = f.indexOf('tPud = wetP.x *'), k = f.indexOf('}', i);
  assert.ok(i > 0 && j > i && j < k, 'worked out only in the wet'); assert.ok(/float[^;]*tPud = 0\.0/.test(f), 'and none otherwise');
});
