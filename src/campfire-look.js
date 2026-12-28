// What a burning campfire looks like: tongues of flame with sparks over them, drawn on one upright sheet each that turns to the camera, a
// glow round it after dark, a thread of smoke, and for the ones riders light themselves the ring of stones and the logs round it. All fires
// are one draw call. Fetched when the first one burns (src/campfire.js). Its light on the ground is src/lightfield.js.
import * as THREE from '../vendor/three.module.min.js';
import { FIRE } from './campfire.js';
import { CAMP_DRAW } from './camp.js';
import { Shape } from './lifts.js';
import { WET_U, wettenAs } from './rain.js';
import { grained } from './woodgrain.js';
import { windowLight } from './scene.js';

export const LOOK = { WIDE: 0.95, HIGH: 2.3, GLOW: 2.6, SMOKE: [0.22, 1.15, 8.5] };   // m: half the sheet's width, its height (the flames fill the lower half, sparks the rest), the glow round it, and its smoke: half as wide as this down and up, and how high (one sheet: puffs over one another took a tenth of a frame)
const f = (v) => v.toFixed(3);
export function flameMaterial() {
  const m = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false, fog: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.wetP = WET_U; sh.uniforms.dark = windowLight;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 fire; attribute float seed; varying vec3 vF; varying float vK;')
      .replace('#include <begin_vertex>', `
      // the glow is a sheet of its own (z 1), behind the flames, and so is the smoke (z 2), which goes with the wind
      vec2 look = cameraPosition.xz - fire.xz; look /= max(length(look), 0.01); float glow = position.z == 1.0 ? 1.0 : 0.0;
      vec3 transformed = fire.xyz + vec3(look.y, 0.0, -look.x) * position.x * mix(${f(LOOK.WIDE)}, ${f(LOOK.GLOW)}, glow) + vec3(0.0, glow > 0.5 ? 0.45 + (position.y * 2.0 - 1.0) * ${f(LOOK.GLOW)} : position.y * ${f(LOOK.HIGH)}, 0.0) + vec3(look.x, 0.0, look.y) * (0.12 - 0.3 * glow);
      if (position.z > 1.5) transformed = fire.xyz + vec3(look.y, 0.0, -look.x) * position.x * mix(${f(LOOK.SMOKE[0])}, ${f(LOOK.SMOKE[1])}, position.y) + vec3(0.48, 0.0, 0.877) * 1.7 * position.y + vec3(0.0, 0.6 + position.y * ${f(LOOK.SMOKE[2])}, 0.0);
      vF = vec3(position.xy, position.z > 1.5 ? 2.0 + seed : glow > 0.5 ? -1.0 - seed : seed); vK = fire.w;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform vec4 wetP; uniform float dark; varying vec3 vF; varying float vK;
      float fh(ivec2 p) { uint n = uint(p.x & 1023) * 1597u + uint(p.y & 1023) * 51749u; n = (n << 13u) ^ n; n = n * (n * n * 15731u + 789221u) + 1376312589u; return float(n & 65535u) / 65535.0; }
      float fn(vec2 p) { vec2 i = floor(p), q = p - i; q = q * q * (3.0 - 2.0 * q); ivec2 k = ivec2(i); return mix(mix(fh(k), fh(k + ivec2(1, 0)), q.x), mix(fh(k + ivec2(0, 1)), fh(k + ivec2(1, 1)), q.x), q.y); }`)
      .replace('#include <opaque_fragment>', `
      highp float t = mod(wetP.z, 512.0); vec3 c; float a;
      if (vF.z >= 2.0) {
        float y = vF.y, s = vF.z * 13.0, x = vF.x + (fn(vec2(s, y * 3.0 - t * 0.55)) - 0.5) * 0.9 * y; x *= 1.15;
        float n = fn(vec2(x * 1.6 + s, y * 7.0 - t * 0.9)) * 0.6 + fn(vec2(x * 3.7 - s, y * 15.0 - t * 1.5)) * 0.4;
        a = 0.3 * vK * max(0.0, 1.0 - x * x) * smoothstep(0.0, 0.1, y) * (1.0 - y) * smoothstep(0.2, 0.75, n); c = mix(vec3(0.78, 0.8, 0.83), vec3(0.16, 0.17, 0.2), smoothstep(0.1, 0.8, dark)) * a;
        c += vec3(1.0, 0.4, 0.12) * a * 0.5 * (1.0 - smoothstep(0.0, 0.22, y)) * dark;
      } else if (vF.z < 0.0) {
        float flick = 0.82 + 0.3 * fn(vec2(t * 5.0, -vF.z * 9.0)), r = length(vec2(vF.x, vF.y * 2.0 - 1.0)), k = max(0.0, 1.0 - r); c = vec3(1.0, 0.42, 0.12) * (k * k * k * 0.2 * flick * vK * smoothstep(0.1, 0.7, dark)); a = 0.0;
      } else {
        float s = vF.z * 37.0, x = vF.x * 1.3, y = vF.y * ${f(LOOK.HIGH)}, up = y / (1.05 * (0.35 + 0.65 * vK));
        // it leans and licks: the noise runs upward, faster and wider the higher it gets
        float lean = (fn(vec2(s, t * 0.9)) - 0.5) * 0.7 + (fn(vec2(s + 9.0, y * 1.6 - t * 2.6)) - 0.5) * 1.1; x += lean * y * 0.34;
        float n = fn(vec2(x * 4.2 + s, y * 2.6 - t * 3.6)) * 0.62 + fn(vec2(x * 9.5 - s, y * 5.6 - t * 6.4)) * 0.38;
        // three tongues, the middle one the tallest
        float w = 0.0; for (int i = 0; i < 3; i++) { float o = float(i) - 1.0, h = (i == 1 ? 1.0 : 0.62) * (0.72 + 0.5 * fn(vec2(t * 1.7 + float(i) * 5.0, s))), e = clamp(up / h, 0.0, 1.0); w = max(w, (0.36 - 0.1 * abs(o)) * pow(1.0 - e, 0.8) * smoothstep(-0.08, 0.14, up) - abs(x - o * 0.13 * (1.0 - 0.6 * e))); }
        float body = w * 4.2 + (n - 0.5) * (0.5 + 0.8 * min(up, 1.0)) - 1.6 * max(0.0, up - 0.85); float edge = fwidth(body) + 0.05, on = smoothstep(0.0, edge + 0.1, body) * smoothstep(0.0, 0.12, vK), hot = clamp(body * 1.35 + 0.18 - up * 0.28, 0.0, 1.0);
        c = mix(vec3(0.85, 0.09, 0.012), vec3(1.0, 0.36, 0.05), smoothstep(0.0, 0.42, hot)); c = mix(c, vec3(1.0, 0.74, 0.3), smoothstep(0.36, 0.95, hot)); c *= on * (0.8 + 0.75 * hot); a = on * mix(0.45, 0.8, hot);
        // the glowing bed under it, and sparks on their way up
        float bed = max(0.0, 1.0 - length(vec2(vF.x * 2.3, (y - 0.1) * 6.0))); c += vec3(1.0, 0.22, 0.03) * bed * bed * smoothstep(0.0, 0.1, vK) * (0.6 + 0.6 * n);
        for (int i = 0; i < 5; i++) { float q = float(i), p = t * (0.34 + 0.07 * q) + q * 0.37 + s, at = fract(p), g = floor(p); vec2 w2 = vec2((fn(vec2(g + q * 7.0, s)) - 0.5) * 0.7 + (fn(vec2(at * 5.0 + g, q + s)) - 0.5) * 0.9 * at, 0.3 + at * 1.85); float d = length((vec2(vF.x * ${f(LOOK.WIDE)}, y) - w2) * vec2(1.0, 0.75)); c += vec3(1.0, 0.45, 0.1) * smoothstep(0.02, 0.006, d) * (1.0 - at) * 1.6 * vK; }
      }
      gl_FragColor = vec4(c, a);`);
  };
  m.customProgramCacheKey = () => 'dl-flame-2'; return m;
}
const quad = (z) => [-1, 0, z, 1, 0, z, 1, 1, z, -1, 1, z];

export class FireLook {
  constructor(scene) {
    this.scene = scene; const g = this.geo = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...quad(2), ...quad(1), ...quad(0)], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(36).fill(0), 3)); g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7, 8, 9, 10, 8, 10, 11]);
    this.fire = new THREE.InstancedBufferAttribute(new Float32Array(FIRE.N * 4), 4); this.seed = new THREE.InstancedBufferAttribute(new Float32Array(FIRE.N), 1); g.setAttribute('fire', this.fire); g.setAttribute('seed', this.seed); g.instanceCount = 0;
    this.flames = new THREE.Mesh(g, flameMaterial()); this.flames.name = 'campfire'; this.flames.frustumCulled = false; this.flames.renderOrder = 3; this.flames.matrixAutoUpdate = false; this.flames.visible = false; scene.add(this.flames);
    this.stones = this.mat = null; this.st = '';
  }
  // up: Campfires.up; own: every fire a rider lit, burning or out; ground(x, z) -> m or null
  show(up, own, ground) {
    let n = 0; for (const q of up) { const y = ground(q.x, q.z); if (y == null || !(q.k > 0.01)) continue; this.fire.setXYZW(n, q.x, y + 0.03, q.z, q.k); this.seed.setX(n, (q.id % 997) / 997); n++; }
    this.geo.instanceCount = n; this.flames.visible = n > 0; this.fire.needsUpdate = this.seed.needsUpdate = true;
    // the stones of the ones riders made (a camp's ring stands already)
    const made = own.filter((q) => !q.ring), hs = made.map((q) => ground(q.x, q.z)), sk = made.map((q, i) => (hs[i] == null ? '' : `${q.key}:${hs[i].toFixed(1)}`)).join(); if (sk !== this.st) {
      this.st = sk; this.off('stones'); const S = new Shape(true); made.forEach((q, i) => { if (hs[i] == null) return; const e = 1.4, a = [ground(q.x + e, q.z), ground(q.x - e, q.z), ground(q.x, q.z + e), ground(q.x, q.z - e)], from = S.pos.length; S.at(q.x, hs[i], q.z); CAMP_DRAW.fire(S, { id: q.key * 7919 });
        if (a.every((v) => v != null)) for (let j = from; j < S.pos.length; j += 3) S.pos[j + 1] += (S.pos[j] - q.x) * (a[0] - a[1]) / (2 * e) + (S.pos[j + 2] - q.z) * (a[2] - a[3]) / (2 * e); });   // (it lies as the ground does)
      if (S.pos.length) { const m = this.stones = new THREE.Mesh(S.geometry('#ffffff'), this.mat ||= wettenAs(grained(new THREE.MeshLambertMaterial({ vertexColors: true })), 'roof', 0.4, 'rock')); m.name = 'firering'; m.matrixAutoUpdate = false; m.castShadow = m.receiveShadow = true; this.scene.add(m); }
    }
  }
  off(k) { if (this[k]) { this.scene.remove(this[k]); this[k].geometry.dispose(); this[k] = null; } }
  clear() { this.off('stones'); this.st = ''; this.geo.instanceCount = 0; this.flames.visible = false; }
}
