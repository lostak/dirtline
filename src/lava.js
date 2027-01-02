// A lake of lava in a crater (the map says where: src/funmaps.js `lava`): dark plates of crust that drift, with the glow in the cracks between them, hottest along
// the shore. Ride in and you are back on the edge. Loaded only on a map that has one. When your wheels are in it: src/ash.js. One disc, one look-up of
// noise made in the shader, so it costs next to nothing.
import * as THREE from '../vendor/three.module.min.js';
import { WET_U } from './rain.js';
import { windowLight } from './scene.js';
import { LAVA, LAVA_U, lavaShine } from './ash.js';

function material() {
  const m = new THREE.MeshBasicMaterial({});
  m.onBeforeCompile = (sh) => {
    sh.uniforms.wetP = WET_U; sh.uniforms.dark = windowLight;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vL;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvL = position.xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform vec4 wetP; uniform float dark; varying vec2 vL;
      float lh(ivec2 p) { uint n = uint(p.x & 1023) * 1597u + uint(p.y & 1023) * 51749u; n = (n << 13u) ^ n; n = n * (n * n * 15731u + 789221u) + 1376312589u; return float(n & 65535u) / 65535.0; }
      float ln(vec2 p) { vec2 i = floor(p), q = p - i; q = q * q * (3.0 - 2.0 * q); ivec2 k = ivec2(i); return mix(mix(lh(k), lh(k + ivec2(1, 0)), q.x), mix(lh(k + ivec2(0, 1)), lh(k + ivec2(1, 1)), q.x), q.y); }
      // how far it is to the nearest edge between two plates, and the plate's own number
      vec2 plates(vec2 p) { ivec2 c = ivec2(floor(p)); vec2 q = fract(p); float a = 9.0, b = 9.0, id = 0.0; for (int j = -1; j < 2; j++) for (int i = -1; i < 2; i++) { ivec2 k = c + ivec2(i, j); vec2 o = vec2(float(i), float(j)) + 0.15 + 0.7 * vec2(lh(k), lh(k + 311)) - q; float d = dot(o, o); if (d < a) { b = a; a = d; id = lh(k + 77); } else if (d < b) b = d; } return vec2(sqrt(b) - sqrt(a), id); }`)
      .replace('#include <opaque_fragment>', `
      highp float t = mod(wetP.z, 4096.0); float R = length(vL), px = length(fwidth(vL));
      vec2 w = vL + vec2(ln(vL * 0.16 + t * 0.02), ln(vL * 0.16 + 9.0 - t * 0.017)) * 5.0 + vec2(ln(vL * 0.9), ln(vL * 0.9 + 40.0)) * 0.9;
      vec2 big = plates(w * 0.13 + vec2(t * 0.006, 0.0)), small = plates(w * 0.45 + 7.0);
      float pulse = 0.55 + 0.75 * ln(vL * 0.08 + vec2(t * 0.11, -t * 0.07)), wide = 0.01 + px * 0.1;
      float crack = 1.0 - smoothstep(0.0, 0.035 + 0.05 * ln(vL * 0.21 + 60.0) + wide, big.x), fine = (1.0 - smoothstep(0.0, 0.07 + wide, small.x)) * smoothstep(0.35, 0.8, ln(vL * 0.11 + 3.0 + t * 0.02)) * 0.4;
      float hot = max(max(crack, fine), smoothstep(${f1(0.9)}, 1.06, R / RIM + (ln(vL * 0.35) - 0.5) * 0.16) * 0.75) * pulse + smoothstep(0.74, 0.92, ln(vL * 0.07 - t * 0.012)) * 0.4;   // (open pools, where it wells up)
      vec3 crust = vec3(0.022, 0.018, 0.017) * (0.5 + ln(vL * 3.1) + 0.6 * big.y);
      vec3 glow = mix(vec3(0.5, 0.03, 0.002), mix(vec3(2.6, 0.5, 0.04), vec3(4.2, 1.7, 0.28), smoothstep(0.75, 1.25, hot)), smoothstep(0.1, 0.8, hot)) * smoothstep(0.02, 0.5, hot);
      outgoingLight = crust + glow * mix(0.85, 0.5, dark);
      #include <opaque_fragment>`).replaceAll('RIM', 'rim').replace('varying vec2 vL;', 'uniform float rim; varying vec2 vL;');
    sh.uniforms.rim = m.userData.rim;
  };
  m.userData.rim = { value: 30 }; m.customProgramCacheKey = () => 'dl-lava-1'; return m;
}
const f1 = (v) => v.toFixed(2);

export class Lava {
  // at: { x, z, r, y }
  constructor(root, at) {
    this.root = root; this.at = at; const g = new THREE.CircleGeometry(at.r * LAVA.OVER, 40); g.rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(g, material()); this.mesh.material.userData.rim.value = at.r; this.mesh.name = 'lava'; this.mesh.position.set(at.x, at.y, at.z); this.mesh.matrixAutoUpdate = false; this.mesh.updateMatrix(); this.mesh.renderOrder = 0.4; root.add(this.mesh);
  }
  update(x, z) { const a = this.at, on = Math.hypot(x - a.x, z - a.z) < 2500; this.mesh.visible = on; LAVA_U.value[0] = a.x; LAVA_U.value[1] = a.y; LAVA_U.value[2] = a.z; LAVA_U.value[3] = on ? lavaShine(windowLight.value) : 0; }
  dispose() { this.root.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.material.dispose(); LAVA_U.value[3] = 0; }
}
