// Light on leaves, worked out at each leaf card's corners instead of at every pixel. Which shadows reach a spot (the other
// trees', the mountains', the clouds') changes over metres and a card is 1 to 2 m across, so between the corners it is
// drawn as a straight run and looks the same. Looking it up for every pixel of every overlapping leaf was the costliest
// part of a forest on a phone. Bark keeps its tree shade per pixel: a trunk has few corners, and the sun flecks slide over it.
// Call inside onBeforeCompile, after wearFoliage (src/foliage.js) and after the lights chunk is in (or this puts it in).
// (centroid: worked out for the part of a dot that the shape covers. Without it a dot that a thin far card only brushes got the light of a spot beside the
// card, far past that of all its corners: white specks on far deer, twigs and plants. Nothing is brighter than all the light on it: src/speck.js)
import * as THREE from '../vendor/three.module.min.js';
import { CLOUD_GLSL } from './cloudshade.js';
import { TERRAIN_GLSL } from './terrainshade.js';
import { TREE_GLSL } from './treeshade.js';
import { LAMP } from './night.js';
import { HAZE_LIT_GLSL } from './look.js';

const swap = (s, a, b) => { if (!(a instanceof RegExp ? a.test(s) : s.includes(a))) throw new Error(`leaf light: ${a} is not in the shader any more`); return s.replace(a, b); };
export function leafLight(sh) {
  sh.vertexShader = swap(swap(sh.vertexShader, '#include <common>', `#include <common>
centroid varying vec3 vLeafL;   // tree shade on the sun, on the sky; cloud and mountain shade on the sun
${CLOUD_GLSL}${TERRAIN_GLSL}${TREE_GLSL}`), '#include <fog_vertex>', `#include <fog_vertex>
  { vec3 leafP = (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz + cameraPosition; vLeafL = vec3(treeShade(leafP), cloudShade(leafP) * terrainShade(leafP)); }`);
  let f = sh.fragmentShader.replace('#include <lights_fragment_begin>', () => THREE.ShaderChunk.lights_fragment_begin);
  f = swap(f, '#include <common>', '#include <common>\ncentroid varying vec3 vLeafL;');
  f = swap(f, /vec2 treeSS = (treeShade\([^;]*\));/, (m, call) => `vec2 treeSS = vLeafL.xy; if (vFol.z < -0.5) treeSS = ${call};`);
  f = swap(f, /directLight\.color \*= cloudShade\([^;]*;/, 'directLight.color *= vLeafL.z;');
  sh.fragmentShader = swap(f, /directLight\.color \*= terrainShade\([^;]*;/, '');
}

// For what is small on the screen and faces one way (a tree of the far forest): all of its light worked out at the
// corners, three's own sums (sky, sun, cloud and mountain shade) with nothing left to do for a pixel but multiply.
// (the shades' own code comes with three's lights_pars_begin: src/cloudshade.js, src/terrainshade.js)
// Lambert, no shadow maps. Needs objectNormal in the vertex shader; the pixels' own steps in between are taken out.
// near: what stands among the trees and in the reach of the rider's helmet lamp (src/night.js) has their shade and its light too
export function lightOnce(sh, near = false) {
  sh.vertexShader = swap(swap(sh.vertexShader, '#include <common>', `#include <common>
#include <lights_pars_begin>
centroid varying vec3 vLit;`), '#include <fog_vertex>', `#include <fog_vertex>
  {
    vec3 litP = (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz + cameraPosition, litN = normalize(transformedNormal); vLit = ambientLightColor;${near ? ' vec2 litT = treeShade(litP);' : ''}
    #if NUM_HEMI_LIGHTS > 0
      for (int i = 0; i < NUM_HEMI_LIGHTS; i++) vLit += getHemisphereLightIrradiance(hemisphereLights[i], litN);
    #endif
    ${near ? 'vLit *= litT.y;' : ''}
    #if NUM_DIR_LIGHTS > 0
      for (int i = 0; i < NUM_DIR_LIGHTS; i++) vLit += directionalLights[i].color * max(dot(litN, directionalLights[i].direction), 0.0) * (cloudShade(litP) * terrainShade(litP)${near ? ' * litT.x' : ''});
    #endif
    ${near ? `if (lampP.w > 0.0) {
      vec3 lampV = litP - lampP.xyz; float lampD2 = dot(lampV, lampV);
      float lampE = lampP.w * lampBeam(lampV, lampD2) * max(dot(litN, -normalize((viewMatrix * vec4(lampV, 0.0)).xyz)), 0.0);
      vLit += vec3(${LAMP.COLOR.map((v) => v.toFixed(5)).join(', ')}) * (lampE * lampEye(lampE));
    }` : ''}
    vLit *= RECIPROCAL_PI;
  }`);
  const a = sh.fragmentShader.indexOf('#include <normal_fragment_begin>'), end = '#include <lights_fragment_end>', b = sh.fragmentShader.indexOf(end);
  if (a < 0 || b < a) throw new Error('light once: the light steps are not in the shader any more');
  sh.fragmentShader = swap(sh.fragmentShader.slice(0, a) + 'reflectedLight.directDiffuse = clamp(diffuseColor.rgb, 0.0, 1.0) * vLit;' + sh.fragmentShader.slice(b + end.length), '#include <common>', '#include <common>\ncentroid varying vec3 vLit;');
}

// The same for the haze between it and the eye (src/scene.js): over a tree a few pixels wide it is one haze. The chunk's
// own lines, run at the corners from clear black, leave what the haze adds and how much of the tree still comes through.
// seen: the pixels need to know where they are seen from all the same (vFogV)
export function hazeOnce(sh, seen = false) {
  let run = THREE.ShaderChunk.fog_fragment.replace(/gl_FragColor\.rgb = mix\(gl_FragColor\.rgb, ([^,]*), (.*)\);/g, (m, c, k) => `vHaze = vec4(mix(vHaze.rgb, ${c}, ${k}), vHaze.a * (1.0 - dot(vec3(${k}), vec3(0.3333))));`);
  run = run.replace(/ *gl_FragColor\.rgb = haze(Lit|Shown)\(gl_FragColor\.rgb\);\n/g, '');
  if (run.includes('gl_FragColor') || !run.includes('vHaze')) throw new Error('haze once: the haze is worked out in another way now');
  sh.vertexShader = swap(swap(sh.vertexShader, '#include <fog_pars_vertex>', () => THREE.ShaderChunk.fog_pars_fragment.replace(seen ? /\bvarying (?!vec3 vFogV)/g : /\bvarying /g, '') + '\ncentroid varying vec4 vHaze;'), '#include <fog_vertex>', () => `#include <fog_vertex>\n  vHaze = vec4(0.0, 0.0, 0.0, 1.0);\n  {\n${run}\n  }`);
  sh.fragmentShader = swap(swap(sh.fragmentShader, '#include <fog_pars_fragment>', () => `centroid varying vec4 vHaze;${seen ? ' varying vec3 vFogV;' : ''}\nuniform vec4 hazeParams;${HAZE_LIT_GLSL}`), '#include <fog_fragment>', 'gl_FragColor.rgb = hazeShown(hazeLit(gl_FragColor.rgb) * vHaze.a + vHaze.rgb);');
}
