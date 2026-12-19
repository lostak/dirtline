// Sunlight through leaves (world.js TREE_GLOW): backlit crowns glow at the rim, from the sun as it reaches them
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import '../src/terrainshade.js';   // installs the cloud + terrain shade hooks into the light loop, as the game does

const { TREE_GLOW, treeGlow, glowLights, treeMaterial } = await import('../src/world.js');

test('tree glow: only looking toward the sun, strongest at the crown rim', () => {
  assert.equal(treeGlow(0, 0), 0); assert.equal(treeGlow(-0.8, 0), 0, 'sun behind the camera: none');
  assert.ok(Math.abs(treeGlow(1, 0) - TREE_GLOW.K) < 1e-12, 'rim, straight into the sun: K');
  assert.ok(Math.abs(treeGlow(1, 1) - TREE_GLOW.K * TREE_GLOW.EDGE) < 1e-12, 'face-on: only EDGE of it');
  assert.ok(treeGlow(0.5, 0) < treeGlow(0.9, 0) * 0.5, 'falls off fast away from the sun');
  for (let b = 0; b < 1; b += 0.1) assert.ok(treeGlow(b, 0.3) <= treeGlow(b + 0.1, 0.3) + 1e-12);
  assert.ok(TREE_GLOW.K <= 0.6 && TREE_GLOW.TINT[1] > TREE_GLOW.TINT[0] && TREE_GLOW.TINT[2] < 0.7, 'yellow-green, never a bright flat wash');
});

test('tree glow: taken from the sun inside the light loop, after every shade, once', () => {
  const chunk = THREE.ShaderChunk.lights_fragment_begin, out = glowLights(chunk);
  const line = `tTrans += directLight.color * pow(clamp(dot(-geometryViewDir, directLight.direction), 0.0, 1.0), ${TREE_GLOW.POW.toFixed(1)});`;
  assert.equal(out.split(line).length - 1, 1);
  const at = out.indexOf(line), dir = out.indexOf('directionalLights[ i ]');
  assert.ok(at > dir && at > out.indexOf('RE_Direct(', dir), 'after the sun is applied');
  assert.ok(out.lastIndexOf('terrainShade(', at) > dir && out.lastIndexOf('cloudShade(', at) > dir, 'mountain and cloud shade already in directLight.color');
  assert.equal(out.slice(dir, at).split('RE_Direct(').length - 1, 1, 'right after the sun\'s own RE_Direct, in the directional loop');
  // the material: hook, rim-weighted add with the same constants, its own program
  const m = treeMaterial(), sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
  m.onBeforeCompile(sh);
  assert.ok(sh.fragmentShader.includes(line) && sh.fragmentShader.includes('tLeaf = leafy;'));
  assert.ok(sh.fragmentShader.includes(`vec3(${TREE_GLOW.TINT.map((v) => v.toFixed(2)).join(', ')}) * ${TREE_GLOW.K.toFixed(2)} * tLeaf`));
  assert.ok(sh.fragmentShader.includes(`(${TREE_GLOW.EDGE.toFixed(2)} + ${(1 - TREE_GLOW.EDGE).toFixed(2)} * pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.0))`));
  assert.ok(sh.fragmentShader.indexOf('outgoingLight += tTrans') < sh.fragmentShader.indexOf('#include <opaque_fragment>'));
  assert.equal(m.customProgramCacheKey(), 'dirtline-tree3');
});
