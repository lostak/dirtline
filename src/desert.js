// What grows on the red ground of the American Southwest besides sagebrush and juniper: narrowleaf yucca (a ball of stiff blades over a
// skirt of dead ones, some with last year's stalk), prickly pear (pads growing out of pads, low and wide) and claret cup (a mound of
// ribbed stems, scarlet with flowers). Real geometry with its own colours, no textures: a pad is a pad from any side.
// Planted by the ground alone, so friends see the same ones. planted() is pure (tests/desert.accuracy.test.js).
import * as THREE from '../vendor/three.module.min.js';
import { sent } from './sent.js';
import { juniperShare } from './climate.js';
import { overShade } from './castshade.js';
import { leafLight } from './leaflight.js';
import { dampen } from './rain.js';
import { inView, viewOf, TURN } from './grass.js';
import { Understory, PLANT, DUCK_GLSL } from './understory.js';

export const DESERT = {
  R: { low: 32, medium: 46, high: 64 }, C: 16, S: 2.7,   // m: the ring they stand in, the squares they are planted by, one site per S x S
  BOX: [27, 41.5, -119, -102.5], TOP: [2100, 2500],      // where on Earth: [south, north, west, east]; m: fewer from the first height, none over the second
  GAP: 0.95,                                             // m past a trail's edge that stays clear: nobody wants one in the shin
  // [name, share of sites (in its drifts), size from, to, how far from its middle it reaches at size 1 (m), how high]
  KINDS: [['yucca', 0.1, 0.7, 1.25, 0.42, 0.45], ['pear', 0.13, 0.75, 1.35, 0.5, 0.35], ['claret', 0.028, 0.7, 1.2, 0.26, 0.2]],
  MAX: { low: [40, 50, 14], medium: [80, 100, 26], high: [150, 190, 46] },
  STALK: 0.3, BLOOM: [0, 0.35, 0.75],                    // the share with a stalk, and with flowers
};
const hash = (i, j, k) => { let h = (i * 374761393 + j * 668265263 + k * 2246822519) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
// how much of a desert of this kind it is there: 0 .. 1
export function southwest(lat, lon, y) {
  const [s, n, w, e] = DESERT.BOX, [a, b] = DESERT.TOP; return lat > s && lat < n && lon > w && lon < e ? 1 - clamp01((y - a) / (b - a)) : 0;
}
// they stand in drifts, each kind in its own: 0 .. 1.6 of its share at (x, z)
export const driftOf = (k, x, z) => 1.6 * clamp01(0.45 + 0.42 * Math.sin(x * 0.083 + k * 2.1 + 1.6 * Math.sin(z * 0.039 + k)) + 0.32 * Math.sin(z * 0.101 - k * 1.3 + 1.2 * Math.sin(x * 0.052)));

// Square (ci, cj): one list a kind of [x, y, z, size, yaw, draw], and whether some of it isn't known yet. w: as src/understory.js plantUnder takes
// it, and at(x, z, y) -> southwest
export function* planted(w, ci, cj) {
  const { C, S, KINDS } = DESERT, out = KINDS.map(() => []); let incomplete = false;
  const dry = juniperShare(w.dryAt((ci + 0.5) * C, (cj + 0.5) * C)); if (dry <= 0) return { out, incomplete };
  for (let j = Math.ceil(cj * C / S); j < Math.ceil((cj + 1) * C / S); j++) { for (let i = Math.ceil(ci * C / S); i < Math.ceil((ci + 1) * C / S); i++) {
    const x = (i + 0.1 + hash(i, j, 61) * 0.8) * S, z = (j + 0.1 + hash(i, j, 62) * 0.8) * S; let r = hash(i, j, 63), kind = -1;
    for (let k = 0; k < KINDS.length; k++) { const p = KINDS[k][1] * dry * driftOf(k, x, z); if (r < p) { kind = k; break; } r -= p; }
    if (kind < 0) continue; const c = w.canopyAt(x, z); if (c === undefined || !w.has(x, z)) { incomplete = true; continue; }
    if (hash(i, j, 64) < c) continue; const y = w.ground(x, z); if (hash(i, j, 65) >= w.at(x, z, y)) continue;
    const [, , lo, hi, wide] = KINDS[kind], h = hash(i, j, 66), size = lo + (hi - lo) * h * h; if (w.trailEdge(x, z) < DESERT.GAP + wide * size || w.normalY(x, z) < PLANT.FLAT + 0.1 || w.blocked(x, z)) continue;
    out[kind].push(x, y, z, size, hash(i, j, 67) * 6.283, hash(i, j, 68));
  } yield; }
  return { out: out.map((a) => new Float32Array(a)), incomplete };
}

// ---------- the plants ----------
// part: 0 the plant, 1 its stalk, 2 a flower; own: metres across and up a pad or round and up a stem (the spines sit by it), 0 where there are none
const kit = () => ({ pos: [], nor: [], col: [], part: [] });
const tri = (K, P, N, C, part = 0, own = [[0, 0], [0, 0], [0, 0]]) => { P.forEach((p, i) => { K.pos.push(...p); K.nor.push(...N[i]); K.col.push(...C[i]); K.part.push(part, ...own[i]); }); };
const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((q) => q / l); };
const made = (K) => { const g = new THREE.BufferGeometry(); for (const [k, a] of [['position', K.pos], ['normal', K.nor], ['color', K.col], ['part', K.part]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, 3)); g.computeBoundingSphere(); return g; };
const draws = (seed) => { let i = 0; return () => hash(seed, i++, 7); };

export function yuccaGeometry() {
  const K = kit(), r = draws(3), N = 46;
  for (let i = 0; i < N; i++) {
    // from the dead ones lying on the ground to the young ones standing in the middle
    const t = i / (N - 1), a = i * 2.39996 + r() * 0.3, up = -0.12 + 1.5 * t ** 0.85 + (r() - 0.5) * 0.16, L = (t < 0.2 ? 0.34 : 0.46) + r() * 0.1 - t * 0.06, d = [Math.cos(a) * Math.cos(up), Math.sin(up), Math.sin(a) * Math.cos(up)], s = [-Math.sin(a), 0, Math.cos(a)], w = 0.012 + r() * 0.004;
    const base = [d[0] * 0.03, 0.09 + 0.03 * t + d[1] * 0.02, d[2] * 0.03], at = (l, o, y = 0) => [base[0] + d[0] * l + s[0] * o, Math.max(-0.02, base[1] + d[1] * l + y), base[2] + d[2] * l + s[2] * o];
    const old = t < 0.2, g = 0.85 + r() * 0.35, c0 = old ? [0.2, 0.155, 0.095] : [0.13 * g, 0.175 * g, 0.085 * g], c1 = old ? [0.27, 0.215, 0.135] : [0.155 * g, 0.215 * g, 0.11 * g], n = unit([d[0] * -d[1], 1.2 - 0.4 * t, d[2] * -d[1]]);
    const A = at(0, -w), B = at(0, w), C = at(L * 0.55, -w * 0.9, old ? -0.02 : 0), D = at(L * 0.55, w * 0.9, old ? -0.02 : 0), T = at(L, 0, old ? -0.05 : -0.015 * (1 - t));
    const nl = unit([n[0] - s[0] * 0.5, n[1], n[2] - s[2] * 0.5]), nr = unit([n[0] + s[0] * 0.5, n[1], n[2] + s[2] * 0.5]);
    tri(K, [A, D, B], [nl, nr, nr], [c0, c1, c0]); tri(K, [A, C, D], [nl, nl, nr], [c0, c1, c1]); tri(K, [C, T, D], [nl, n, nr], [c1, [c1[0] * 1.5, c1[1] * 1.15, c1[2]], c1]);
  }
  // last year's stalk with its open pods
  const stem = (y0, y1, w, c) => { for (let k = 0; k < 3; k++) { const a = k * 2.094, b = a + 2.094, p = (q, y) => [Math.cos(q) * w + y * 0.05, y, Math.sin(q) * w], n = (q) => [Math.cos(q), 0, Math.sin(q)]; tri(K, [p(a, y0), p(b, y1), p(b, y0)], [n(a), n(b), n(b)], [c, c, c], 1); tri(K, [p(a, y0), p(a, y1), p(b, y1)], [n(a), n(a), n(b)], [c, c, c], 1); } };
  stem(0.1, 1.15, 0.008, [0.24, 0.17, 0.1]);
  for (let k = 0; k < 9; k++) { const y = 0.72 + k * 0.05, a = k * 2.4, o = [Math.cos(a) * 0.035 + y * 0.05, y, Math.sin(a) * 0.035], c = [0.2, 0.14, 0.085], n = unit([Math.cos(a), 0.2, Math.sin(a)]), s = [-Math.sin(a) * 0.017, 0, Math.cos(a) * 0.017]; tri(K, [[o[0] - s[0], y - 0.02, o[2] - s[2]], [o[0] + Math.cos(a) * 0.012, y + 0.045, o[2] + Math.sin(a) * 0.012], [o[0] + s[0], y - 0.02, o[2] + s[2]]], [n, n, n], [c, [0.3, 0.23, 0.15], c], 1); }
  return made(K);
}

// a cup of petals on p, opening along n
const flower = (K, p, n, R, c, heart) => {
  const u = unit(Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [n[2], 0, -n[0]]), v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]], rim = (a) => p.map((q, i) => q + n[i] * R * 0.75 + (u[i] * Math.cos(a) + v[i] * Math.sin(a)) * R);
  for (let k = 0; k < 7; k++) { const a = k * 0.8976, m = a + 0.4488, b = a + 0.8976, q = rim(m).map((x, i) => x + n[i] * R * 0.25), at = (z) => unit([0, 1, 2].map((i) => n[i] - (u[i] * Math.cos(z) + v[i] * Math.sin(z)) * 0.6)); tri(K, [p, q, rim(a)], [n, at(m), at(a)], [heart, c, c], 2); tri(K, [p, rim(b), q], [n, at(b), at(m)], [heart, c, c], 2); }
};
export function pearGeometry() {
  const K = kit(), r = draws(11), pads = [];
  // foot, which way it grows, which way it faces, half height and width
  const add = (o, up, face, h) => { pads.push({ o, up, face, h, w: h * (0.78 + r() * 0.14) }); };
  for (let i = 0; i < 6; i++) { const a = i * 1.047 + r() * 0.5, d = i ? 0.1 + r() * 0.2 : 0, lean = i ? 0.35 + r() * 0.5 : 0.1, f = a + 1.2 + r() * 1.2; add([Math.cos(a) * d, -0.015, Math.sin(a) * d], unit([Math.cos(a) * lean, 1, Math.sin(a) * lean]), [Math.cos(f), 0, Math.sin(f)], 0.085 + r() * 0.025); }
  for (let i = 0; i < 6; i++) for (let k = 0, n = i % 3 === 0 ? 2 : 1; k < n; k++) { const p = pads[i], s = unit([p.up[1] * p.face[2] - p.up[2] * p.face[1], p.up[2] * p.face[0] - p.up[0] * p.face[2], p.up[0] * p.face[1] - p.up[1] * p.face[0]]), a = (n > 1 ? (k ? 0.65 : -0.65) : (r() - 0.5) * 1.1), dir = unit(p.up.map((v, j) => v * Math.cos(a) + s[j] * Math.sin(a) + (r() - 0.5) * 0.3)), f = r() * 6.28; add(p.o.map((v, j) => v + p.up[j] * p.h * (1 + Math.cos(a) * 0.94) + s[j] * p.w * Math.sin(a) * 0.94), dir, [Math.cos(f), 0, Math.sin(f)], 0.07 + r() * 0.022); }
  for (const p of pads) {
    const dot = p.face[0] * p.up[0] + p.face[2] * p.up[2], F = unit(p.face.map((v, j) => v - p.up[j] * dot)), s = [p.up[1] * F[2] - p.up[2] * F[1], p.up[2] * F[0] - p.up[0] * F[2], p.up[0] * F[1] - p.up[1] * F[0]], M = p.o.map((v, j) => v + p.up[j] * p.h), T = p.h * 0.17, N = 9, tone = 0.85 + r() * 0.3;
    // an egg on its thin end, thickest in the middle
    const rim = (a) => { const y = Math.sin(a), x = Math.cos(a) * (1 + 0.16 * y); return [M.map((v, j) => v + s[j] * p.w * x + p.up[j] * p.h * y), unit([0, 1, 2].map((j) => s[j] * x + p.up[j] * y)), [x * p.w, y * p.h]]; };
    for (const e of [1, -1]) for (let k = 0; k < N; k++) {
      const a = -Math.PI / 2 + k * 2 * Math.PI / N, b = a + 2 * Math.PI / N, [A, na, ua] = rim(a), [B, nb, ub] = rim(b), G = (y) => { const l = tone * (0.86 + 0.2 * y); return [0.125 * l, 0.172 * l, 0.088 * l]; }, mid = M.map((v, j) => v + F[j] * T * e), n = (q) => unit([0, 1, 2].map((j) => q[j] * 0.8 + F[j] * e * 0.6)), O = [G(0), G(ua[1] / p.h), G(ub[1] / p.h)];
      const P = [mid, A, B], Q = [F.map((v) => v * e), n(na), n(nb)], U = [[1e-4, 1e-4], ua, ub]; if (e > 0) tri(K, P, Q, O, 0, U); else tri(K, [P[0], P[2], P[1]], [Q[0], Q[2], Q[1]], [O[0], O[2], O[1]], 0, [U[0], U[2], U[1]]);
    }
  }
  for (const i of [6, 8, 9, 11, 12]) { const p = pads[i]; if (p) flower(K, p.o.map((v, j) => v + p.up[j] * p.h * 1.97), p.up, 0.034, i % 2 ? [0.72, 0.52, 0.05] : [0.75, 0.42, 0.06], [0.5, 0.33, 0.03]); }
  return made(K);
}
export function claretGeometry() {
  const K = kit(), r = draws(23), N = 8;
  for (let i = 0; i < 13; i++) {
    const d = 0.058 * Math.sqrt(i) * 1.04, a = i * 2.39996, x = Math.cos(a) * d, z = Math.sin(a) * d, H = (0.165 - d * 0.42) * (0.88 + r() * 0.2), R = 0.036 + r() * 0.006, lean = [Math.cos(a) * d * 0.9, Math.sin(a) * d * 0.9], tone = 0.85 + r() * 0.3;
    // foot, shoulder, top
    const ring = [[0.86, -0.02], [1, H * 0.62], [0.72, H * 0.9]], at = (k, q) => { const [w, y] = ring[k]; return [x + lean[0] * y * 3 + Math.cos(q) * R * w, y, z + lean[1] * y * 3 + Math.sin(q) * R * w]; }, c = (k) => [0.12, 0.16, 0.08].map((v) => v * tone * [0.6, 1, 1.15][k]), top = [x + lean[0] * H * 3, H, z + lean[1] * H * 3];
    for (let q = 0; q < N; q++) {
      const a0 = q / N * 6.2832, a1 = (q + 1) / N * 6.2832, n = (z0, u) => unit([Math.cos(z0), u, Math.sin(z0)]), o = (z0, k) => [z0 / 6.2832 * 0.24 + 1e-4, ring[k][1] + 0.1];
      for (let k = 0; k < 2; k++) { const u = k * 0.35; tri(K, [at(k, a0), at(k + 1, a1), at(k, a1)], [n(a0, u), n(a1, u + 0.45), n(a1, u)], [c(k), c(k + 1), c(k)], 0, [o(a0, k), o(a1, k + 1), o(a1, k)]); tri(K, [at(k, a0), at(k + 1, a0), at(k + 1, a1)], [n(a0, u), n(a0, u + 0.45), n(a1, u + 0.45)], [c(k), c(k + 1), c(k + 1)], 0, [o(a0, k), o(a0, k + 1), o(a1, k + 1)]); }
      tri(K, [at(2, a0), top, at(2, a1)], [n(a0, 1), [0, 1, 0], n(a1, 1)], [c(2), c(2), c(2)], 0, [o(a0, 2), [(a0 + a1) / 12.566 * 0.24, H + 0.1], o(a1, 2)]);
    }
    if (i % 3 !== 1) { const b = a + r(), n = unit([Math.cos(b) * 0.7, 1, Math.sin(b) * 0.7]); flower(K, [top[0] + Math.cos(b) * R * 0.5, H * 0.95, top[2] + Math.sin(b) * R * 0.5], n, 0.03, [0.62, 0.028, 0.02], [0.3, 0.05, 0.02]); }
  }
  return made(K);
}

export function desertMaterial(radius) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    leafLight(sh); dampen(sh, 0.55); sh.uniforms.uR = radius; const f = (v, d = 3) => v.toFixed(d);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute vec3 part; uniform float uR; varying vec3 vPart; varying float vTone;${DUCK_GLSL}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vPart = part; vTone = 0.0;
        #ifdef USE_INSTANCING
          // draw: this plant's own (instanceColor carries it): has it a stalk, is it in flower?
          float draw = instanceColor.r, on = part.x < 0.5 ? 1.0 : part.x < 1.5 ? step(draw, ${f(DESERT.STALK)}) : step(fract(draw * 7.31), instanceColor.g); vTone = fract(draw * 3.7);
          transformed *= on * clamp((uR - distance(instanceMatrix[3].xz, cameraPosition.xz)) / 8.0, 0.0, 1.0) * standing(instanceMatrix[3].xyz - cameraPosition, length(instanceMatrix[0].xyz));
        #endif`)
      .replace('#include <color_vertex>', 'vColor = vec4(color, 1.0);');   // (the instance's colour is not a colour)
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPart; varying float vTone; const vec3 vFol = vec3(0.0);')
      .replace('#include <color_fragment>', `#include <color_fragment>
        // bluer or yellower, plant by plant; spines: pale tufts in slanting rows, from close by
        if (vPart.x < 0.5) diffuseColor.rgb *= mix(vec3(0.9, 0.95, 1.2), vec3(1.15, 1.03, 0.85), vTone);
        if (vPart.x < 0.5 && vPart.y != 0.0) {
          vec2 q = vPart.yz / 0.030; q = vec2(q.x + q.y * 0.5, q.y); vec2 w = max(fwidth(q), vec2(1e-3)), c = fract(q) - 0.5; float near = 1.0 - smoothstep(0.25, 0.7, max(w.x, w.y)), d = length(c);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.27, 0.18), near * 0.6 * (1.0 - smoothstep(0.10, 0.10 + max(w.x, w.y), d)));
          diffuseColor.rgb *= 1.0 - 0.25 * near * (1.0 - smoothstep(0.1, 0.32, d)) * step(0.1, d);
        }`);
  };
  m.customProgramCacheKey = () => 'dirtline-desert1'; return m;
}

export class Desert {
  constructor(scene) { this.scene = scene; this.radius = { value: 40 }; this.meshes = null; this.q = null; this.chunks = new Map(); this.reset(); }
  setQuality(name) { const q = DESERT.R[name] ? name : null; if (q === this.q) return; this.drop(); this.q = q; if (q) this.radius.value = DESERT.R[q]; }
  drop() { if (this.meshes) for (const im of this.meshes) { this.scene.remove(im); im.dispose(); } this.meshes = null; this.reset(); }
  reset() { this.chunks.clear(); this.job = null; this.cx = this.cz = Infinity; this.dirty = false; this.view = null; this.turn = (this.turn || 0) + 1; this.lying = []; if (this.meshes) for (const im of this.meshes) im.visible = false; }
  // made on the first dry ground: most rides never need them
  build() {
    this.geos ||= [yuccaGeometry(), pearGeometry(), claretGeometry()]; this.mat ||= desertMaterial(this.radius);
    this.meshes = this.geos.map((g, k) => { const im = overShade(new THREE.InstancedMesh(g, this.mat, DESERT.MAX[this.q][k])); im.name = DESERT.KINDS[k][0]; im.count = 0; im.visible = false; im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.setColorAt(0, new THREE.Color()); im.instanceColor.setUsage(THREE.DynamicDrawUsage); this.scene.add(im); return im; });
  }
  static view(world) { const w = Understory.view(world), F = world.frame; w.at = (x, z, y) => southwest(F.lat0 - z / F.kz, F.lon0 + x / F.kx, y); return w; }
  update(world, x, z, budgetMs = 0.7, camera = null) {
    if (!this.q || !world || !world.index || !world.dryAt) return; const { C } = DESERT, R = DESERT.R[this.q], F = world.frame;
    if (!world.fun && !southwest(F.lat0 - z / F.kz, F.lon0 + x / F.kx, 0) || !juniperShare(world.dryAt(x, z))) { if (this.meshes && this.lying.length) this.reset(); return; }
    const t0 = performance.now(), reach = R + C * 0.75, want = []; for (let cj = Math.floor((z - reach) / C); cj <= Math.floor((z + reach) / C); cj++) for (let ci = Math.floor((x - reach) / C); ci <= Math.floor((x + reach) / C); ci++) { const d = Math.hypot(ci * C + C / 2 - x, cj * C + C / 2 - z); if (d < reach) want.push([d, ci, cj]); } want.sort((a, b) => a[0] - b[0]);
    for (const [, ci, cj] of want) {
      const key = ci * 100003 + cj, had = this.chunks.get(key); if (this.job ? this.job.key !== key : had && !(had.incomplete && t0 - had.at > 1500)) continue;
      this.job ||= { key, it: planted(this.w && this.of === world ? this.w : (this.of = world, this.w = Desert.view(world)), ci, cj) }; let s; do s = this.job.it.next(); while (!s.done && performance.now() - t0 < budgetMs); if (!s.done) break;
      this.job = null; this.chunks.set(key, { ...s.value, at: performance.now() }); if (s.value.out.some((a) => a.length)) this.dirty = true; if (performance.now() - t0 > budgetMs) break;
    }
    if (this.job && !want.some(([, ci, cj]) => ci * 100003 + cj === this.job.key)) this.job = null;   // (ridden away from it)
    const view = camera && viewOf(camera), was = this.view, turned = !view !== !was || (view && (view.fx * was.fx + view.fz * was.fz < Math.cos(TURN) || view.tan > was.tan * 1.02));
    if (!this.dirty && !turned && (x - this.cx) ** 2 + (z - this.cz) ** 2 < 16) return; const fresh = this.dirty || (x - this.cx) ** 2 + (z - this.cz) ** 2 >= 16; this.cx = x; this.cz = z; this.dirty = false; this.view = view; if (!this.meshes) this.build();
    const n = DESERT.KINDS.map(() => 0), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), s = new THREE.Vector3(), L = fresh ? [] : null, g = (a, b) => world.ground(a, b);
    for (const [, ci, cj] of want) {
      const ch = this.chunks.get(ci * 100003 + cj); if (!ch) continue;
      ch.out.forEach((a, k) => { for (let i = 0; i < a.length; i += 6) {
        const [px, y, pz, size, yaw, draw] = a.subarray(i, i + 6), d2 = (px - x) ** 2 + (pz - z) ** 2; if (d2 > (R + 5) ** 2) continue;
        if (L && d2 < 36 ** 2) L.push(this.shade(ch, k, i, a, g));
        if (n[k] >= this.meshes[k].instanceMatrix.count || (view && !inView(px - x, pz - z, 5, view))) continue;
        m.compose(p.set(px, y - 0.01, pz), q.setFromAxisAngle(up, yaw), s.setScalar(size)); const im = this.meshes[k]; im.setMatrixAt(n[k], m); im.instanceColor.setXYZ(n[k]++, draw, DESERT.BLOOM[k], 0);
      } });
    }
    this.meshes.forEach((im, k) => { im.count = n[k]; im.visible = n[k] > 0; sent(n[k], im.instanceMatrix, im.instanceColor); }); if (L) { this.lying = L; this.turn++; }
    if (this.chunks.size > want.length * 3) for (const key of this.chunks.keys()) { const ci = Math.round(key / 100003), cj = key - ci * 100003; if (Math.hypot(ci * C - x, cj * C - z) > reach * 2) this.chunks.delete(key); }
  }
  // its shadow on the ground, as src/groundshade.js takes it
  shade(ch, k, i, a, g) { const at = (ch.lie ||= new Map()), id = k * 1e4 + i; let o = at.get(id); if (!o) { const [x, y, z, size] = a.subarray(i, i + 4), [, , , , wide, high] = DESERT.KINDS[k]; at.set(id, (o = { x, y, z, r: wide * size * 0.8, h: high * size * 0.8, fx: (y - g(x + 0.6, z)) / 0.6, fz: (y - g(x, z + 0.6)) / 0.6 })); } return o; }
}
