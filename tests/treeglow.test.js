// Sunlight through leaves (world.js TREE_GLOW): backlit crowns glow at the rim, from the sun as it reaches them
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import '../src/terrainshade.js';   // installs the cloud + terrain shade hooks into the light loop, as the game does

const { TREE_GLOW, LEAF_THRU, treeGlow, glowLights, treeMaterial } = await import('../src/world.js');

test('tree glow: only looking toward the sun, strongest at the crown rim', () => {
  assert.equal(treeGlow(0, 0), 0); assert.equal(treeGlow(-0.8, 0), 0, 'sun behind the camera: none');
  assert.ok(Math.abs(treeGlow(1, 0) - TREE_GLOW.K) < 1e-12, 'rim, straight into the sun: K');
  assert.ok(Math.abs(treeGlow(1, 1) - TREE_GLOW.K * TREE_GLOW.EDGE) < 1e-12, 'face-on: only EDGE of it');
  assert.ok(treeGlow(0.5, 0) < treeGlow(0.9, 0) * 0.5, 'falls off fast away from the sun');
  for (let b = 0; b < 1; b += 0.1) assert.ok(treeGlow(b, 0.3) <= treeGlow(b + 0.1, 0.3) + 1e-12);
  assert.ok(TREE_GLOW.K <= 0.6 && TREE_GLOW.TINT[1] > TREE_GLOW.TINT[0] && TREE_GLOW.TINT[2] < 0.7, 'yellow-green, never a bright flat wash');
});

test('a spruce against a low sun is dark with a bright rim, never golden all over; leaves let the light through', () => {
  // the crown seen flat on, half round and at the rim; what a sunlit side throws back is 1 / pi of the sun
  const lit = 1 / Math.PI, at = (ndv, needle) => treeGlow(1, ndv, needle);
  assert.equal(at(1, true), 0); assert.ok(at(0.5, true) < 0.1 * lit, `half way round ${at(0.5, true)}`); assert.ok(at(0, true) > 0.6 * lit && at(0, true) < lit * 1.2, `rim ${at(0, true)}`);
  // over the whole round crown (as wide as its cosine): a tenth of a sunlit one at most, broad leaves several times that
  const mean = (needle) => { let s = 0, n = 2000; for (let i = 0; i < n; i++) s += at(Math.sqrt(1 - ((i + 0.5) / n) ** 2), needle) / n; return s; };
  assert.ok(mean(true) < 0.12 * lit, `spruce ${mean(true) / lit}`); assert.ok(mean(false) > 2.5 * mean(true), `leaves ${mean(false) / lit}`);
});

test('tree glow: taken from the sun inside the light loop, after every shade, once', () => {
  const chunk = THREE.ShaderChunk.lights_fragment_begin, out = glowLights(chunk);
  const line = `tTrans += directLight.color * tPow5(clamp(dot(-geometryViewDir, directLight.direction), 0.0, 1.0));`;
  assert.equal(out.split(line).length - 1, 1);
  const at = out.indexOf(line), dir = out.indexOf('directionalLights[ i ]');
  assert.ok(at > dir && at > out.indexOf('RE_Direct(', dir), 'after the sun is applied');
  assert.ok(out.lastIndexOf('terrainShade(', at) > dir && out.lastIndexOf('cloudShade(', at) > dir, 'mountain and cloud shade already in directLight.color');
  assert.equal(out.slice(dir, at).split('RE_Direct(').length - 1, 1, 'right after the sun\'s own RE_Direct, in the directional loop');
  // the material: hook, rim-weighted add with the same constants, its own program
  const m = treeMaterial(), sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
  m.onBeforeCompile(sh);
  assert.ok(sh.fragmentShader.includes(line) && !sh.fragmentShader.includes('tLeaf'));
  assert.ok(sh.fragmentShader.includes(`vec3(${TREE_GLOW.TINT.map((v) => v.toFixed(2)).join(', ')}) * ${TREE_GLOW.K.toFixed(2)} * leafy`));
  assert.ok(sh.fragmentShader.includes('float rimG = 1.0 - abs(dot(normal, geometryViewDir)); rimG *= rimG;') && sh.fragmentShader.includes(`(needly ? ${TREE_GLOW.NEEDLE.toFixed(2)} * rimG * rimG : ${TREE_GLOW.EDGE.toFixed(2)} + ${(1 - TREE_GLOW.EDGE).toFixed(2)} * rimG)`));
  assert.ok(TREE_GLOW.POW === 5 && sh.fragmentShader.includes('float w = v * v; return w * w * v;'), 'the shader\'s fifth power is the one treeGlow uses');
  assert.ok(sh.fragmentShader.indexOf('outgoingLight += tTrans') < sh.fragmentShader.indexOf('#include <opaque_fragment>'));
  assert.equal(m.customProgramCacheKey(), 'dirtline-tree32');
});

test('light through the crown: the sun with every shade on it, never the helmet lamp, and no more than a leaf lets through', () => {
  const line = 'tThru += directLight.color * max(-dot(geometryNormal, directLight.direction), 0.0);', out = glowLights(THREE.ShaderChunk.lights_fragment_begin);
  assert.equal(out.split(line).length - 1, 1);
  const at = out.indexOf(line), dir = out.indexOf('directionalLights[ i ]');
  assert.ok(at > out.indexOf('RE_Direct(', dir) && at < out.indexOf('#pragma unroll_loop_end', dir), 'inside the sun\'s own loop: the lamp, which reuses directLight later, is not in it');
  assert.ok(out.lastIndexOf('terrainShade(', at) > dir && out.lastIndexOf('cloudShade(', at) > dir, 'mountain and cloud shade on it');
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }; treeMaterial().onBeforeCompile(sh);
  const add = sh.fragmentShader.match(/outgoingLight \+= tThru[^;]*;/g); assert.equal(add.length, 1);
  assert.ok(/RECIPROCAL_PI \* leafy \*/.test(add[0]) && add[0].includes(`? ${LEAF_THRU.NEEDLE.toFixed(2)} : 1.0`) && LEAF_THRU.NEEDLE < 0.5, 'leaves only, not bark, needles much less, and as a matt surface gives light off');
  assert.ok(/skyColor \* treeSS\.y/.test(sh.fragmentShader), 'less sky under other trees');
  // a leaf throws back and lets through about the same; through is yellower. Never more than it was given over all colours
  const lum = LEAF_THRU.TINT[0] * 0.2126 + LEAF_THRU.TINT[1] * 0.7152 + LEAF_THRU.TINT[2] * 0.0722;
  // one leaf lets through about what it throws back (the sky's light, from all round); the sun reaches the far side through the leaves before it
  for (const [k, lo, hi] of [['SUN', 0.3, 0.6], ['SKY', 0.7, 1.3]]) assert.ok(LEAF_THRU[k] * lum > lo && LEAF_THRU[k] * lum <= hi, `${k}: ${(LEAF_THRU[k] * lum).toFixed(2)} of what it throws back`);
  assert.ok(LEAF_THRU.TINT[2] < 0.6 && LEAF_THRU.TINT[1] > 1);
});

test('a dying tree has red needles and brown bark: told by its tint, which nothing alive comes near', async () => {
  const { HUE } = await import('../src/forest.js'), { JUNIPER } = await import('../src/foliage.js'), { OLIVE } = await import('../src/grove-at.js'), { REGIONS } = await import('../src/woods.js');
  const red = (t) => t[0] / t[2], most = (1 + HUE.WARM) / (1 - HUE.WARM) / 0.9; assert.ok(red(HUE.RUST) > HUE.KNOWN * 1.2);
  for (const t of [[1, 1, 1], JUNIPER.TINT, OLIVE.TINT, ...REGIONS.map((w) => w.tint).filter(Boolean)]) assert.ok(red(t) * most < HUE.KNOWN * 0.8, `${t}`);
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }; treeMaterial().onBeforeCompile(sh);
  const line = sh.vertexShader.split('\n').find((l) => l.includes(`instanceColor.r > ${HUE.KNOWN.toFixed(2)} * instanceColor.b`)); assert.ok(line && line.includes('aFol.z < -0.5'), 'the bark alone');
  const back = line.match(/vec3\(([^)]*)\)/)[1].split(',').map(Number); back.forEach((v, i) => assert.ok(Math.abs(v * HUE.RUST[i] - HUE.BARK) < 0.002)); // its own colour again, a little darker
  assert.ok(sh.vertexShader.indexOf('#include <color_vertex>') < sh.vertexShader.indexOf('instanceColor.r >'), 'after the tint has been put on');
});
