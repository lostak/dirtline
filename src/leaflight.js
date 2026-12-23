// Light on leaves, worked out at each leaf card's corners instead of at every pixel. Which shadows reach a spot (the other
// trees', the mountains', the clouds') changes over metres and a card is 1 to 2 m across, so between the corners it is
// drawn as a straight run and looks the same. Looking it up for every pixel of every overlapping leaf was the costliest
// part of a forest on a phone. Bark keeps its tree shade per pixel: a trunk has few corners, and the sun flecks slide over it.
// Call inside onBeforeCompile, after wearFoliage (src/foliage.js) and after the lights chunk is in (or this puts it in).
import * as THREE from '../vendor/three.module.min.js';
import { CLOUD_GLSL } from './cloudshade.js';
import { TERRAIN_GLSL } from './terrainshade.js';
import { TREE_GLSL } from './treeshade.js';

const swap = (s, a, b) => { if (!(a instanceof RegExp ? a.test(s) : s.includes(a))) throw new Error(`leaf light: ${a} is not in the shader any more`); return s.replace(a, b); };
// trees: false where the trees' shade doesn't reach (the far forest): nothing is looked up for it at all
export function leafLight(sh, { trees = true } = {}) {
  sh.vertexShader = swap(swap(sh.vertexShader, '#include <common>', `#include <common>
varying vec3 vLeafL;   // tree shade on the sun, on the sky; cloud and mountain shade on the sun
${CLOUD_GLSL}${TERRAIN_GLSL}${trees ? TREE_GLSL : ''}`), '#include <fog_vertex>', `#include <fog_vertex>
  { vec3 leafP = (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz + cameraPosition; vLeafL = vec3(${trees ? 'treeShade(leafP)' : '1.0, 1.0'}, cloudShade(leafP) * terrainShade(leafP)); }`);
  let f = sh.fragmentShader.replace('#include <lights_fragment_begin>', () => THREE.ShaderChunk.lights_fragment_begin);
  f = swap(f, '#include <common>', '#include <common>\nvarying vec3 vLeafL;');
  f = swap(f, /vec2 treeSS = (treeShade\([^;]*\));/, (m, call) => (trees ? `vec2 treeSS = vLeafL.xy; if (vFol.z < -0.5) treeSS = ${call};` : 'vec2 treeSS = vec2(1.0);'));
  f = swap(f, /directLight\.color \*= cloudShade\([^;]*;/, 'directLight.color *= vLeafL.z;');
  sh.fragmentShader = swap(f, /directLight\.color \*= terrainShade\([^;]*;/, '');
}
