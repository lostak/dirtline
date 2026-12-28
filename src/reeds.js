// Reeds along the shores of lakes and ponds: they stand in the shallows in belts some tens of metres long, tall and thick low down in the
// country, short sedge up on an alp; where a belt ends the shore is open. Without them every lake met the grass in one clean line.
// Green in summer, straw from the first frosts until spring. One draw call; which spots have some goes by the map alone, so
// every game has the same. planReeds is pure (tested). Fetched once a map turns out to have a lake (src/world.js).
import * as THREE from '../vendor/three.module.min.js';
import { boxOf } from './water.js';
import { isPool } from './pools.js';
import { wind } from './world.js';
import { lightOnce, hazeOnce } from './leaflight.js';
import { sent } from './sent.js';
import { WET_U } from './rain.js';
import { FALL_U } from './autumn.js';

export const REEDS = {
  R: { low: 90, medium: 150, high: 220 }, MAX: { low: 360, medium: 900, high: 1600 },   // m round you; how many clumps at most
  MOVE: 14, FADE: 14,                  // m you ride before they are gathered anew; m over which they shrink away
  STEP: 1.15, ROWS: [-3.3, -2.4, -1.5, -0.6, 0.3, 1.2, 2.1],   // m between two clumps along the shore, and how far out from the map's shore line their rows are: the water itself ends where the land comes out of it
  BELT: 26, FROM: [0.5, 0.62],         // m: how long belts and gaps are; where in the noise one begins .. is as tall as they get
  DEEP: 0.75, LEAST: 0.02,             // m of water they stand in: at most, and at least
  TALL: [0.75, 1.75], VARY: 0.3,       // m: sedge up high .. reeds down where broadleaf trees grow; how much one differs from the next
  HEADS: 1.25,                         // m: from this height on they carry brown heads
  NEAR: { low: 22, medium: 36, high: 60 }, BLADES: [20, 8], STALKS: [3, 1],   // m: beyond this a clump has fewer blades, and wider ones
};
const hash = (i, j) => { let h = (i * 374761393 + j * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
// belts and gaps: smooth noise over the map, 0 .. 1
export function beltAt(x, z) {
  const u = x / REEDS.BELT, v = z / REEDS.BELT, i = Math.floor(u), j = Math.floor(v), s = (t) => t * t * (3 - 2 * t), a = s(u - i), b = s(v - j), n = (p, q) => hash(i + p + 911, j + q - 377);
  return (n(0, 0) * (1 - a) + n(1, 0) * a) * (1 - b) + (n(0, 1) * (1 - a) + n(1, 1) * a) * b;
}
export const hasReeds = (p) => p.flat && !isPool(p) && p.cls !== 'ocean' && p.cls !== 'swimming_pool';
// The clumps of lake p within R m of (x, z): [x, y of the foot, z, height, turn, tone] each, a few metres of shore at a time.
// o: { ground(x, z) -> m or null, wet(x, z): water of any kind, free(x, z): clear of trails, roads and the like, leafy(x, z, y) -> 0 .. 1 }
export function* planReeds(p, x, z, R, o, out) {
  let n = 0, all = true;
  for (const ring of [p.outer, ...p.holes]) for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz); if ((++n & 255) === 0) yield; if (L < 0.4) continue;
    const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (L * L))); if (Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z) > R) continue;
    // the way out into the water, if there is any on just one side: where the map's tiles cut a lake there is no shore
    const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2; let nx = -dz / L, nz = dx / L; const l = o.wet(mx + nx * 0.5, mz + nz * 0.5), r = o.wet(mx - nx * 0.5, mz - nz * 0.5); if (l === r) continue; if (r) { nx = -nx; nz = -nz; }
    const S = REEDS.STEP, id = Math.round(a[0] * 7) * 31 + Math.round(a[1] * 7), many = Math.max(1, Math.round(L / S));
    for (let k = 0; k < many; k++) {
      if ((++n & 15) === 0) yield; const s = (k + 0.5) / many, sx = a[0] + dx * s, sz = a[1] + dz * s; if (Math.hypot(sx - x, sz - z) > R) continue;
      const belt = Math.min(1, Math.max(0, (beltAt(sx, sz) - REEDS.FROM[0]) / (REEDS.FROM[1] - REEDS.FROM[0]))); if (belt <= 0) continue;
      for (let q = 0; q < REEDS.ROWS.length; q++) {
        const h = hash(id + k * 5, q + 17), g = hash(id - k * 3, q + 53); if (h > 0.45 + 0.5 * belt) continue;   // (thinner towards its ends)
        const off = REEDS.ROWS[q] + (g - 0.5) * 0.8, along = (hash(id + k, q - 29) - 0.5) * S, px = sx + nx * off + dx / L * along, pz = sz + nz * off + dz / L * along, y = o.ground(px, pz); if (y == null) { all = false; continue; }
        if (y < p.level - REEDS.DEEP || y > p.level - REEDS.LEAST || !o.free(px, pz)) continue;
        const tall = (REEDS.TALL[0] + (REEDS.TALL[1] - REEDS.TALL[0]) * Math.min(1, 2 * o.leafy(px, pz, p.level))) * (0.6 + 0.4 * belt) * (1 + REEDS.VARY * (2 * h - 1)) * (0.88 + 0.12 * Math.min(1, (p.level - y) * 4));
        out.push([px, y - 0.05, pz, tall + Math.max(0, p.level - y), g * 6.283, hash(id + k * 11, q)]);
      }
    }
  }
  return all;
}
// One clump, a metre high: blades that bow over near their tips, and three stalks with brown heads. wide: which way (and how far) a corner lies from its blade's middle
export function reedGeometry(far = 0) {
  const pos = [], wide = [], col = [], head = [], idx = [], put = (p, w, c, h = 0) => { pos.push(...p); wide.push(...w); col.push(...c); head.push(h); return pos.length / 3 - 1; };
  const FOOT = [0.07, 0.085, 0.03], MID = [0.14, 0.2, 0.06], TIP = [0.27, 0.3, 0.11], N = REEDS.BLADES[far], thick = Math.sqrt(REEDS.BLADES[0] / N) * (far ? 1.25 : 1);
  for (let i = 0; i < N; i++) {
    const a = i * 2.39996, r = 0.42 * Math.sqrt((i + 0.4) / N), q = a * 1.7 + 0.6, h = 0.62 + 0.38 * (((i * 7) % 11) / 10), bow = 0.05 + 0.2 * (((i * 5) % 7) / 6), w = (0.011 + 0.005 * ((i * 3) % 4) / 3) * thick, c = Math.cos(q), s = Math.sin(q), x = Math.cos(a) * r, z = Math.sin(a) * r, W = [-s * w, c * w], v = 0.85 + 0.3 * (((i * 4) % 9) / 8), K = (u) => u.map((k) => k * v);
    const A = put([x, 0, z], [-W[0], -W[1]], K(FOOT)), B = put([x, 0, z], W, K(FOOT)), C = put([x + c * bow * 0.3, h * 0.62, z + s * bow * 0.3], [-W[0], -W[1]], K(MID)), D = put([x + c * bow * 0.3, h * 0.62, z + s * bow * 0.3], W, K(MID)), E = put([x + c * bow * 1.5, h, z + s * bow * 1.5], [0, 0], K(TIP));
    idx.push(A, B, C, C, B, D, C, D, E);
  }
  for (let i = 0; i < REEDS.STALKS[far]; i++) {
    const a = i * 2.1 + 0.4, x = Math.cos(a) * 0.2, z = Math.sin(a) * 0.2, h = 0.98 - i * 0.07, BROWN = [0.095, 0.042, 0.018], STALK = [0.16, 0.19, 0.07];
    const S = [put([x, 0, z], [-0.004, 0], STALK, 1), put([x, 0, z], [0.004, 0], STALK, 1), put([x, h + 0.07, z], [0, 0], STALK, 1)]; idx.push(...S);
    for (const [ux, uz] of [[1, 0], [0, 1]]) { const w = 0.014, P = [put([x, h - 0.12, z], [-ux * w, -uz * w], BROWN, 1), put([x, h - 0.12, z], [ux * w, uz * w], BROWN, 1), put([x, h, z], [-ux * w, -uz * w], BROWN, 1), put([x, h, z], [ux * w, uz * w], BROWN, 1)]; idx.push(P[0], P[1], P[2], P[2], P[1], P[3]); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('wide', new THREE.Float32BufferAttribute(wide, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('head', new THREE.Float32BufferAttribute(head, 1));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length / 3).fill([0, 1, 0]).flat(), 3)); g.setIndex(idx); return g;
}
export const STRAW = [0.36, 0.27, 0.13];
// U.reach: m to where they end
export function reedMaterial(U) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = wind; sh.uniforms.reach = U; sh.uniforms.wetP = WET_U; sh.uniforms.fallOn = FALL_U.ON;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 wide; attribute float head; uniform float uWind, reach; uniform vec4 wetP; uniform float fallOn[2];')
      .replace('#include <begin_vertex>', `vec3 transformed = position;
        #ifdef USE_INSTANCING
          vec3 foot = instanceMatrix[3].xyz; float gd = distance(foot.xz, cameraPosition.xz), tall = length(instanceMatrix[1].xyz), ph = foot.x * 0.35 + foot.z * 0.27, bend = position.y * position.y * (0.07 + 0.05 * sin(uWind * 0.6 + ph * 0.4));
          transformed.xz += wide * (1.0 + gd * 0.035);   // (never thinner than a pixel or so: they would flicker)
          transformed.x += sin(uWind * 1.5 + ph) * bend; transformed.z += cos(uWind * 1.2 + ph * 1.3) * bend * 0.6;
          if (head > 0.5 && tall < ${REEDS.HEADS.toFixed(2)}) transformed = vec3(0.0);
          transformed *= clamp((reach - gd) / ${REEDS.FADE.toFixed(1)}, 0.0, 1.0);
        #endif`)
      .replace('#include <color_vertex>', `#include <color_vertex>
        { float dry = max(wetP.w, fallOn[0] * 0.75) * (1.0 - 0.8 * head); vColor.rgb = mix(vColor.rgb, vec3(${STRAW.map((v) => v.toFixed(3)).join(', ')}) * (0.45 + 0.75 * position.y), dry); }`);
    lightOnce(sh, true); hazeOnce(sh);
  };
  m.customProgramCacheKey = () => 'dirtline-reeds1'; return m;
}
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), SC = new THREE.Vector3(), C = new THREE.Color();
export class Reeds {
  // o: planReeds' and lakes() -> the water's polygons
  constructor(root, o) { this.root = root; this.o = o; this.U = { value: 0 }; this.ims = null; this.here = this.work = null; this.q = null; this.wait = 0; }
  setQuality(name) { const q = REEDS.R[name] ? name : null; if (q === this.q) return; this.clear(); this.q = q; this.U.value = REEDS.R[q] || 0; }
  reset() { this.here = this.work = null; this.wait = 0; }
  update(x, z) {
    if (!this.q || this.work || this.here && Math.hypot(x - this.here[0], z - this.here[1]) < REEDS.MOVE && !(this.wait && performance.now() > this.wait)) return; this.here = [x, z]; this.wait = 0; this.work = this.make(x, z);
  }
  tick(ms = 0.4) { if (!this.work) return; const t0 = performance.now(); while (performance.now() - t0 < ms) if (this.work.next().done) { this.work = null; return; } }
  *make(x, z) {
    const R = REEDS.R[this.q] + REEDS.MOVE, out = []; let all = true;
    for (const p of this.o.lakes()) {
      if (!hasReeds(p)) continue; const b = p.box || boxOf(p); if (Math.hypot(Math.max(b[0] - x, 0, x - b[1]), Math.max(b[2] - z, 0, z - b[3])) > R) continue; if (p.level == null) { all = false; continue; }
      if (!(yield* planReeds(p, x, z, R, this.o, out))) all = false;
    }
    if (!all) this.wait = performance.now() + 1500;   // (a lake's level or some ground is still coming in)
    if (!out.length) { for (const im of this.ims || []) { im.count = 0; im.visible = false; } return; }
    const far = (p) => (p[0] - x) ** 2 + (p[2] - z) ** 2, max = REEDS.MAX[this.q]; if (out.length > max) { out.sort((a, b) => far(a) - far(b)); out.length = max; } yield;
    if (!this.ims) { const mat = reedMaterial(this.U); this.ims = [0, 1].map((k) => { const im = new THREE.InstancedMesh(reedGeometry(k), mat, max); im.name = 'reeds'; im.frustumCulled = false; im.count = 0; im.visible = false; im.setColorAt(0, C.setRGB(1, 1, 1)); this.root.add(im); return im; }); yield; }
    const n = [0, 0], wide = (t) => 0.85 + 0.5 * t; for (const p of out) { const k = +(far(p) > REEDS.NEAR[this.q] ** 2), im = this.ims[k], i = n[k]++; im.setMatrixAt(i, M.compose(P.set(p[0], p[1], p[2]), Q.setFromAxisAngle(UP, p[4]), SC.set(wide(p[5]), p[3], wide(p[5])))); const v = 0.8 + 0.4 * p[5]; im.setColorAt(i, C.setRGB(v * (0.92 + 0.2 * ((p[5] * 7.3) % 1)), v, v * 0.95)); }
    this.ims.forEach((im, k) => { im.count = n[k]; im.visible = n[k] > 0; sent(n[k], im.instanceMatrix, im.instanceColor); });
  }
  clear() { for (const im of this.ims || []) { this.root.remove(im); im.geometry.dispose(); im.material.dispose(); im.dispose(); } this.ims = null; this.reset(); }
  dispose() { this.clear(); }
}
