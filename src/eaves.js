// Winter on the houses: a thick edge of snow on the roofs, icicles under them, strings of lights along the eaves of hotels, cafés and
// some homes, smoke from the chimneys. Each edge of a roof is a strip of two triangles for each of these and the fragment shader draws
// what is on it, so all the houses near you are one draw call; the smoke is one more. Nothing of it is there without snow.
import * as THREE from '../vendor/three.module.min.js';
import { WET, WET_U } from './rain.js';
import { SNOW_WHITE } from './winter.js';
import { windowLight } from './scene.js';
import { lot } from './house-style.js';
import { DRESS, chimneyAt } from './house-dress.js';
import { coneOf } from './outline.js';
import { BUILDING, offsetRing } from './buildings.js';
import { ringArea } from './water.js';

export const EAVES = {
  ON: 0.3,                                             // this much snow and more
  R: { low: 130, medium: 190, high: 260 }, MOVE: 25,   // m: how near; made anew when you have come this far
  LIP: 0.34, ICE: 0.62, LIGHT: 0.2,                    // m: how high each strip is
  STEP: { ICE: 0.1, LIGHT: 0.3 }, BULB: 0.036,         // m: from one icicle or bulb to the next; a bulb's half width
  HOMES: 0.34, BURN: 0.5,                              // share of homes with lights, of chimneys that smoke
  SMOKE: { N: { low: 12, medium: 20, high: 32 }, R: { low: 220, medium: 300, high: 420 }, PUFFS: 14, LIFE: 10, UP: 9, DRIFT: [1.6, 4.4], SIZE: [0.24, 1.9], ALPHA: 0.8 },   // (LIFE goes into WET's 600 s a whole number of times)
};
export const KIND = { LIP: 0, ICE: 1, LIGHT: 2 };
const TINTS = [[1, 0.42, 0.09], [1, 0.42, 0.09], [1, 0.5, 0.15], [0.5, 0.68, 1]];   // warm, mostly; -1: every bulb its own colour

// the edges of a built house's roof: [{ A, B: its ends [x, y, z], n: the way out [x, z], level: water runs off it }]
export function roofEdges(b) {
  const S = b.style, out = []; if (!S) return out;
  if (b.wings) {
    const O = S.eave, gable = b.roof === 'gable';
    for (const { c, u, v, hl, hw, ridge } of b.wings) {
      const HL = hl + (gable ? O * 0.8 : O), HW = hw + O, y = b.top - O * S.pitch, at = (a, w, h) => [c[0] + u[0] * a + v[0] * w, h, c[1] + u[1] * a + v[1] * w];
      for (const s of [1, -1]) {
        out.push({ A: at(-HL, s * HW, y), B: at(HL, s * HW, y), n: [v[0] * s, v[1] * s], level: true });
        if (gable) for (const w of [1, -1]) out.push({ A: at(s * HL, w * HW, y), B: at(s * HL, 0, ridge), n: [u[0] * s, u[1] * s], level: false }); else out.push({ A: at(s * HL, -HW, y), B: at(s * HL, HW, y), n: [u[0] * s, u[1] * s], level: true });
      }
    }
  } else {
    const skirt = b.hotel && b.hotel.skirt, cone = b.roof === 'pyramid' || !!skirt, y = skirt ? skirt.eave : cone ? coneOf(b).eave : b.top + (S.hut ? 0.1 : BUILDING.PARAPET), r = skirt ? skirt.out : cone ? offsetRing(b.outer, S.eave) : b.outer, s = ringArea(r) > 0 ? 1 : -1;
    r.forEach(([x, z], i) => { const [p, q] = r[(i + 1) % r.length], L = Math.hypot(p - x, q - z); if (L > 0.3) out.push({ A: [x, y, z], B: [p, y, q], n: [s * (q - z) / L, -s * (p - x) / L], level: cone }); });
  }
  return out;
}
export const lit = (b) => !b.church && !(b.style && b.style.hut) && (b.trades ? lot(b.id, 61) < 0.92 : lot(b.id, 61) < EAVES.HOMES);
export const tintOf = (b) => (lot(b.id, 62) < 0.2 ? null : TINTS[Math.floor(lot(b.id, 63) * TINTS.length)]);

export const strips = () => ({ pos: [], nor: [], at: [], tint: [], ix: [] });
// adds one house's strips to G. at: [m along, 0 (foot) .. 1 (head), what, the house's number]
export function hang(b, G) {
  const T = DRESS.THICK, on = lit(b), c = on && tintOf(b), seed = Math.floor(lot(b.id, 64) * 200); let from = 0;
  const strip = (e, k, lo, hi, off, tint) => {
    const o = G.pos.length / 3, L = Math.hypot(e.B[0] - e.A[0], e.B[1] - e.A[1], e.B[2] - e.A[2]);
    for (const [P, a, v] of [[e.A, 0, 0], [e.B, L, 0], [e.B, L, 1], [e.A, 0, 1]]) { G.pos.push(P[0] + e.n[0] * off, P[1] + (v ? hi : lo), P[2] + e.n[1] * off); G.nor.push(e.n[0], 0.7, e.n[1]); G.at.push(from + a, v, k, seed); G.tint.push(...(tint || [-1, -1, -1])); }
    G.ix.push(o, o + 1, o + 2, o, o + 2, o + 3); return L;
  };
  for (const e of roofEdges(b)) {
    const L = strip(e, KIND.LIP, -0.03, EAVES.LIP, 0.03, [0, 0, 0]); if (b.wings || b.roof === 'pyramid' || b.hotel && b.hotel.skirt) { if (e.level) strip(e, KIND.ICE, -T - EAVES.ICE, -T + 0.01, -0.02, [0, 0, 0]); }
    if (on) strip(e, KIND.LIGHT, -T - EAVES.LIGHT + 0.04, -T + 0.04, 0.045, c); from += Math.ceil(L) + 1;
  }
  return G;
}
export function hangingGeometry(G) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(G.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(G.nor, 3)); g.setAttribute('at', new THREE.Float32BufferAttribute(G.at, 4)); g.setAttribute('tint', new THREE.Float32BufferAttribute(G.tint, 3)); g.setIndex(G.ix); g.computeBoundingSphere(); return g;
}
export function hangingMaterial() {
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), f = (v) => v.toFixed(3);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uLit = windowLight; sh.uniforms.wetP = WET_U;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 at; attribute vec3 tint; varying vec2 vAt; flat out vec2 vWhat; varying vec3 vTint;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = at.xy; vWhat = at.zw; vTint = tint;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vAt; flat in vec2 vWhat; varying vec3 vTint; uniform float uLit; uniform vec4 wetP; vec3 bulb = vec3(0.0);
      float one(float n) { vec3 p = fract(vec3(n, n * 0.37, n) * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }   // (whole numbers in: no sin(), it breaks up on phones)
      float wave(float x) { float i = floor(x), t = x - i; return mix(one(i + vWhat.y), one(i + 1.0 + vWhat.y), t * t * (3.0 - 2.0 * t)); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      float px = max(fwidth(vAt.x), fwidth(vAt.y)); if (wetP.w < ${f(EAVES.ON)}) discard;
      if (vWhat.x < 0.5) {   // the snow: a soft uneven top, bluer underneath
        float top = 0.42 + 0.42 * wave(vAt.x * 0.55) + 0.16 * wave(vAt.x * 2.3 + 40.0); if (vAt.y > top * smoothstep(${f(EAVES.ON)}, 0.9, wetP.w)) discard; diffuseColor.rgb = ${SNOW_WHITE} * mix(vec3(0.72, 0.8, 0.94), vec3(1.0), smoothstep(0.0, 0.5, vAt.y / top));
      } else if (vWhat.x < 1.5) {   // icicles: in groups, each its own length, a point at its foot
        float x = vAt.x / ${f(EAVES.STEP.ICE)}, i = floor(x), r = one(i + vWhat.y * 7.0), group = smoothstep(0.45, 0.85, wave(vAt.x * 0.45 + 90.0)), len = group * (0.25 + 0.75 * r * r), d = 1.0 - vAt.y;
        float wide = 0.42 * (1.0 - d / max(len, 0.01)); if (d > len || abs(fract(x) - 0.5) > wide || fwidth(vAt.x) > ${f(EAVES.STEP.ICE * 0.7)}) discard; diffuseColor.rgb = vec3(0.5, 0.62, 0.74) * (0.75 + 0.6 * (fract(x) - 0.2));
      } else {   // a wire that sags from bulb to bulb; far away it is one thin bright line
        float x = vAt.x / ${f(EAVES.STEP.LIGHT)}, i = floor(x), g = fract(x) - 0.5, near = 1.0 - smoothstep(0.25, 0.5, px / ${f(EAVES.STEP.LIGHT)});
        vec2 p = vec2(g * ${f(EAVES.STEP.LIGHT)}, (vAt.y - 0.5) * ${f(EAVES.LIGHT)}); float size = max(${f(EAVES.BULB)}, 0.75 * fwidth(vAt.x)), r = length(p * vec2(1.25, 0.85));
        vec3 hue = vTint.r < 0.0 ? (one(i + 3.0) < 0.34 ? vec3(1.0, 0.09, 0.05) : one(i + 3.0) < 0.62 ? vec3(0.08, 0.75, 0.18) : one(i + 3.0) < 0.82 ? vec3(0.12, 0.3, 1.0) : vec3(1.0, 0.55, 0.08)) : vTint;
        float wire = step(abs(p.y - 0.045 + 0.03 * cos(g * 6.283)), max(0.006, 0.35 * fwidth(vAt.y) * ${f(EAVES.LIGHT)})) * near;
        if (near > 0.5 ? r > size && wire < 0.5 : abs(p.y) > max(0.02, 0.6 * fwidth(vAt.y) * ${f(EAVES.LIGHT)})) discard;
        if (near > 0.5 && r > size) diffuseColor.rgb = vec3(0.02); else { diffuseColor.rgb = hue * 0.5 + 0.06; float k = near > 0.5 ? ${f(EAVES.BULB)} / size * (1.3 - 0.5 * r / size) : clamp(${f(2 * EAVES.BULB)} / max(px, 0.02), 0.12, 0.45); bulb = (hue + 0.03) * k * (0.12 + 2.1 * uLit); }
      }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += bulb;')
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
  };
  m.customProgramCacheKey = () => 'dl-eaves-1'; return m;
}

// ---------- smoke ----------
// which chimneys burn: the nearest to (x, z), the same ones for everybody
export const burns = (b) => b.style && b.style.chimney && (b.wings || b.roof === 'pyramid') && !b.church && lot(b.id, 65) < (b.trades ? 0.8 : EAVES.BURN);
// one puff, t: 0 .. 1 of its life -> [m up, m down the wind, half its size, how thick]
export function puff(t) { const K = EAVES.SMOKE; return [K.UP * (1 - (1 - t) ** 1.6), K.DRIFT[0] * t + K.DRIFT[1] * t * t, K.SIZE[0] + (K.SIZE[1] - K.SIZE[0]) * Math.sqrt(t), K.ALPHA * Math.min(1, t * 9) * (1 - t) ** 1.25]; }
export function smokeMaterial() {
  const K = EAVES.SMOKE, f = (v) => v.toFixed(3), m = new THREE.MeshLambertMaterial({ color: '#eceef2', transparent: true, depthWrite: false });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.wetP = WET_U;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 from; attribute vec2 when; uniform vec4 wetP; varying vec3 vP; varying float vA;')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
      .replace('#include <begin_vertex>', `float t = fract(wetP.z * ${(1 / K.LIFE).toFixed(6)} + when.x), size = ${f(K.SIZE[0])} + ${f(K.SIZE[1] - K.SIZE[0])} * sqrt(t), away = ${f(K.DRIFT[0])} * t + ${f(K.DRIFT[1])} * t * t;
      vec3 transformed = from + vec3(0.48 * away, ${f(K.UP)} * (1.0 - pow(1.0 - t, 1.6)), 0.877 * away) + vec3(sin(when.y * 6.28 + t * 5.0), 0.0, cos(when.y * 6.28 + t * 4.0)) * 0.22 * t;
      vP = vec3(position.xy, when.y * 7.0 + floor(wetP.z * ${(1 / K.LIFE).toFixed(6)} + when.x)); vA = ${f(K.ALPHA)} * min(1.0, t * 9.0) * pow(1.0 - t, 1.25) * smoothstep(${f(EAVES.ON)}, 0.8, wetP.w);`)
      .replace('#include <project_vertex>', 'vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0); mvPosition.xy += position.xy * size; gl_Position = projectionMatrix * mvPosition;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vP; varying float vA; float dot2(vec2 c, float r) { vec2 d = vP.xy - c; return smoothstep(r, r * 0.15, length(d)); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      // four soft balls, placed anew for every puff
      float k = vP.z; vec2 a = 0.36 * vec2(sin(k * 2.1), cos(k * 1.7)), b = 0.4 * vec2(cos(k * 3.3), sin(k * 2.9)); float thick = 0.55 * dot2(vec2(0.0), 0.95) + 0.4 * dot2(a, 0.6) + 0.35 * dot2(b, 0.55) + 0.3 * dot2(-a - b * 0.6, 0.5); if (thick < 0.02) discard;
      diffuseColor.a = vA * min(thick, 1.0); diffuseColor.rgb *= 0.74 + 0.34 * vP.y;`)
      // light comes through it from all round, so it has some of the air's own colour
      .replace('#include <opaque_fragment>', `
      #ifdef USE_FOG
        outgoingLight = mix(outgoingLight, fogColor * (1.12 + 0.3 * vP.y), 0.6);
        // (a red sun tints it, it doesn't set it on fire)
        float grey = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722)), most = 1.3 * dot(fogColor, vec3(0.2126, 0.7152, 0.0722)) + 0.05; outgoingLight = mix(outgoingLight, vec3(grey), 0.6) * min(1.0, most / max(grey, 1e-3));
      #endif
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'dl-smoke-2'; return m;
}
export function smokeGeometry(list) {
  const n = EAVES.SMOKE.PUFFS, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const from = new Float32Array(list.length * n * 3), when = new Float32Array(list.length * n * 2); let k = 0; for (const b of list) { const [x, y, z] = chimneyAt(b).top, s = lot(b.id, 66); for (let i = 0; i < n; i++, k++) { from.set([x, y, z], k * 3); when.set([(i + s) / n, lot(b.id, 67 + i)], k * 2); } }
  g.setAttribute('from', new THREE.InstancedBufferAttribute(from, 3)); g.setAttribute('when', new THREE.InstancedBufferAttribute(when, 2)); g.instanceCount = k; return g;
}

export class Eaves {
  // ready(b): has the house the edge of its roof up, for things to hang on?
  constructor(root, ready = () => true) { this.root = root; this.ready = ready; this.list = []; this.mesh = this.smoke = this.mat = this.fumes = null; this.work = null; this.here = null; this.setQuality('low'); }
  setQuality(name) { const q = EAVES.R[name] ? name : 'low'; if (q !== this.q) { this.q = q; this.here = null; } }
  set(list) { this.drop(); this.list = list; }
  // the rider is at (x, z). n: how much has been built (more: look again)
  update(x, z, n = 0) {
    if (WET[3] < EAVES.ON || !this.list.length) { if (this.mesh || this.smoke || this.work) this.drop(); return; }
    if (this.work || this.here && Math.hypot(x - this.here[0], z - this.here[1]) < EAVES.MOVE && n === this.here[2]) return;
    this.here = [x, z, n]; const R = EAVES.R[this.q], F = EAVES.SMOKE.R[this.q], near = [], fires = [];
    for (const b of this.list) { const d = Math.hypot(b.outer[0][0] - x, b.outer[0][1] - z); if (d < F && b.style) { if (d < R && this.ready(b)) near.push(b); if (burns(b)) fires.push([d, b]); } }
    fires.sort((p, q) => p[0] - q[0]); this.work = this.make(near, fires.slice(0, EAVES.SMOKE.N[this.q]).map((f) => f[1]));
  }
  // a few houses a frame
  tick() { if (this.work && this.work.next().done) this.work = null; }
  *make(near, fires) {
    const G = strips(); let t0 = performance.now(); for (const b of near) { hang(b, G); if (performance.now() - t0 > 0.7) { yield; t0 = performance.now(); } } yield;
    this.off('mesh'); if (G.ix.length) { this.mesh = new THREE.Mesh(hangingGeometry(G), this.mat ||= hangingMaterial()); this.mesh.name = 'eaves'; this.root.add(this.mesh); } yield;
    this.off('smoke'); if (fires.length) { this.smoke = new THREE.Mesh(smokeGeometry(fires), this.fumes ||= smokeMaterial()); this.smoke.name = 'smoke'; this.smoke.frustumCulled = false; this.smoke.renderOrder = 3; this.root.add(this.smoke); }
  }
  off(k) { if (this[k]) { this.root.remove(this[k]); this[k].geometry.dispose(); this[k] = null; } }
  drop() { this.off('mesh'); this.off('smoke'); this.work = null; this.here = null; }
  clear() { this.drop(); this.list = []; }
  dispose() { this.clear(); if (this.mat) this.mat.dispose(); if (this.fumes) this.fumes.dispose(); }
}
