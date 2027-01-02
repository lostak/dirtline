// Sagebrush out to the horizon in dry country. The shrubs round the rider (src/understory.js) end after a few dozen metres,
// and past them a desert was bare, smooth ground: seen edge-on from the saddle a photo is one flat colour, and what makes a
// steppe is the shrubs dotting it as far as you can see. The same shrubs stand here, on the same spots, as small leafy
// outlines turned to the camera: each comes up as the full one goes down. One draw call; light and haze at the corners.
import { FALL, turnedAt, turnLeaf } from './autumn.js';
import { sent } from './sent.js';
import * as THREE from '../vendor/three.module.min.js';
import { Understory, UNDER, plantUnder, sageColor, shrubColor, brushColor, BRUSHY, habitOf } from './understory.js';
import { inView, viewOf, TURN } from './grass.js';
import { bloomAt, BLOOM } from './kin.js';
import { juniperShare } from './climate.js';
import { overShade } from './castshade.js';
import { lightOnce, hazeOnce } from './leaflight.js';
import { dampen } from './rain.js';
import { SNOW, SNOW_WHITE, v3, EVER_U } from './winter.js';

// R: how far they stand (m), MAX: how many are drawn at most
// FAR: how far some of them do, one in THIN, and grown to BIG times their size by then: thickets, where one shrub is a pixel or two
export const SCRUB = { low: { R: 170, FAR: 380, MAX: 2000 }, medium: { R: 190, FAR: 420, MAX: 3800 }, high: { R: 260, FAR: 520, MAX: 7000 } };
export const THIN = 4, BIG = 1.6;
export const CHUNK = 32, FADE = 25, CLOSE = 160;   // m: planted in squares of; they shrink into the ground over the last of the way
export const SNOWED = { SIZE: 0.68, CAP: [0.3, 0.62], EVER: [0.12, 0.95, 0.72], FLECK: 7 };   // under snow: how much of its height sticks out, and from where to where up it the snow on it begins; on evergreen brush it lies in flecks on the sprays instead, from here to here ever more, at most so much; flecks across it
// a shrub's outline, unit size: [across, up, how light], from the foot on one side over the top to the other, round a dark
// heart. Leafy, so no two edges line up; a mirrored one looks like another shrub.
const RIM = [[-0.26, 0.0, 0.5], [-0.46, 0.1, 0.72], [-0.44, 0.24, 0.78], [-0.56, 0.34, 1.0], [-0.47, 0.5, 0.98], [-0.42, 0.64, 1.2], [-0.24, 0.66, 1.1], [-0.13, 0.8, 1.32], [0.05, 0.73, 1.18], [0.2, 0.84, 1.36], [0.3, 0.66, 1.14], [0.47, 0.62, 1.2], [0.45, 0.45, 0.96], [0.57, 0.3, 0.98], [0.44, 0.18, 0.76], [0.47, 0.07, 0.66], [0.26, 0.0, 0.5]];
export function scrubGeometry() {
  const pos = [], shade = [], idx = []; pos.push(0.03, 0.36, 0); shade.push(0.8);
  for (const [x, y, s] of RIM) { pos.push(x, y, 0); shade.push(s); }
  for (let i = 1; i <= RIM.length; i++) idx.push(0, i % RIM.length + 1, i);
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('shade', new THREE.Float32BufferAttribute(shade, 1));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length / 3).fill([0, 1, 0]).flat(), 3)); g.setIndex(idx); return g;
}
export function scrubMaterial(U) {
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.scrubR = U; sh.uniforms.uEver = EVER_U;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 at, look; attribute float shade; uniform vec3 scrubR; uniform vec4 wetP; uniform float uEver; varying vec3 vScrub; varying vec3 vFleck;`)
      .replace('#include <beginnormal_vertex>', `
        vec2 toCam = cameraPosition.xz - at.xz; float camD = max(length(toCam), 0.1); toCam /= camD; vec3 across = vec3(toCam.y, 0.0, -toCam.x);
        vec3 objectNormal = normalize(vec3(0.0, 0.9, 0.0) + across * position.x * look.a * 0.9 + vec3(toCam.x, 0.0, toCam.y) * 0.45);`)
      .replace('#include <begin_vertex>', `
        // (at.w under 0: one of those that stand on past the others)
        float size = abs(at.w) * clamp((camD - scrubR.x + 8.0) / 8.0, 0.0, 1.0) * clamp(((at.w < 0.0 ? scrubR.z : scrubR.y) - camD) / ${FADE.toFixed(1)}, 0.0, 1.0);
        if (at.w < 0.0) size *= 1.0 + ${(BIG - 1).toFixed(2)} * smoothstep(scrubR.y * 0.6, scrubR.y * 1.3, camD);
        // (in winter they are half snowed in, white over the top and bare twigs under it)
        size *= 1.0 - ${(1 - SNOWED.SIZE).toFixed(2)} * wetP.w;
        vec3 transformed = at.xyz + (across * position.x * look.a + vec3(0.0, position.y, 0.0)) * size;
        vScrub = look.rgb * shade;
        vFleck = vec3((position.xy + vec2(fract(at.x * 0.37), fract(at.z * 0.53))) * ${SNOWED.FLECK.toFixed(1)}, wetP.w * uEver * ${SNOWED.EVER[2].toFixed(2)} * smoothstep(${SNOWED.EVER[0].toFixed(2)}, ${SNOWED.EVER[1].toFixed(2)}, position.y));
        if (wetP.w > 0.0 && uEver < 0.5) vScrub = mix(vScrub, mix(mix(${v3(SNOW.TWIG)} * (1.0 + shade), vScrub, uEver), ${SNOW_WHITE} * (0.7 + 0.3 * min(shade, 1.0)), smoothstep(${SNOWED.CAP[0].toFixed(2)}, ${SNOWED.CAP[1].toFixed(2)}, position.y + 0.12 * sin(at.x * 7.0 + position.x * 9.0))), wetP.w);`);
    dampen(sh); lightOnce(sh, true); hazeOnce(sh);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vScrub; varying vec3 vFleck;').replace('#include <color_fragment>', `diffuseColor.rgb = vScrub;
        if (vFleck.z > 0.0) { vec2 fk = vFleck.xy; float fn = 0.5 + 0.25 * (sin(fk.x * 2.9 + 1.7 * sin(fk.y * 2.1)) + sin(fk.y * 3.3 + 1.9 * sin(fk.x * 1.7))), fw = clamp(fwidth(fk.x) + fwidth(fk.y), 0.0, 1.0); diffuseColor.rgb = mix(diffuseColor.rgb, ${SNOW_WHITE} * 0.86, mix(smoothstep(1.0 - vFleck.z, 1.18 - vFleck.z, fn), vFleck.z * 0.8, fw)); }`);
  };
  m.customProgramCacheKey = () => 'dirtline-scrub8';
  return m;
}
// how the full shrub's leaves come out on the whole (linear), before its own tint
export const LEAVES = [0.105, 0.142, 0.061];

// One square's shrubs, from the undergrowth's own planting, the `far` that stand on furthest first: at [x, y, z, size (less than 0: one of those)], look [r, g, b, 1 or -1 (mirrored)]
export function scrubChunk(w, ci, cj, S) {
  const { shrubs, incomplete } = plantUnder(w, ci, cj, S, CHUNK, true), n = shrubs.length / 6, at = new Float32Array(n * 4), look = new Float32Array(n * 4), c = [0, 0, 0], far = Math.ceil(n / THIN);
  // (every THIN-th, which are spread over the square as the planting goes through it row by row)
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => (a % THIN ? 1 : 0) - (b % THIN ? 1 : 0) || a - b);
  for (let i = 0; i < n; i++) {
    const j = order[i], [x, y, z, sc, yaw, t] = shrubs.subarray(j * 6, j * 6 + 6); if (t >= 2) brushColor(t % 1, c); else if (t >= 1) sageColor(t % 1, c); else shrubColor(t, c);
    // (its own shape and flowers, as the full one has them)
    const [, wide, high] = t >= 2 ? BRUSHY : t >= 1 ? [0, 1, 1] : habitOf(yaw, x, z), size = sc * high, b = t >= 1 ? -1 : bloomAt(x, z), B = b < 0 ? null : (b ? BLOOM.B : BLOOM.A).value, k = B ? BLOOM.FAR : 0, leaf = turnLeaf(LEAVES.map((v, j) => v * c[j]), t >= 1 || high > wide * FALL.UPRIGHT ? null : turnedAt(x, z, true)), own = (v, j) => leaf[j] * (1 - k) + v * 0.6 * k;
    at.set([x, y - 0.08, z, i < far ? -size : size], i * 4); look.set([own(B ? B[0] : 0, 0), own(B ? B[1] : 0, 1), own(B ? B[2] : 0, 2), (yaw > Math.PI ? 1 : -1) * wide / high], i * 4);
  }
  return { at, look, n, far, incomplete, mx: (ci + 0.5) * CHUNK, mz: (cj + 0.5) * CHUNK };
}

export class Scrub {
  constructor(scene) { this.scene = scene; this.q = null; this.S = 0; this.U = { value: new THREE.Vector3() }; this.mesh = null; this.chunks = new Map(); this.reset(); }
  reset() { this.chunks.clear(); this.cx = this.cz = this.wx = this.wz = Infinity; this.want = []; this.close = 0; this.dirty = false; this.view = null; if (this.mesh) { this.mesh.geometry.instanceCount = 0; this.mesh.visible = false; } }
  setQuality(name) {
    const q = SCRUB[name] || null; if (q === this.q) return; this.clear(); this.q = q; if (!q) return;
    this.S = UNDER[name].S; this.U.value.set(UNDER[name].R, q.R, q.FAR);
  }
  // made on the first dry ground: most rides never need it
  build() {
    const g = scrubGeometry(); for (const k of ['at', 'look']) { const a = new THREE.InstancedBufferAttribute(new Float32Array(this.q.MAX * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); }
    this.mesh = new THREE.Mesh(g, scrubMaterial(this.U)); this.mesh.name = 'scrub'; overShade(this.mesh); this.mesh.frustumCulled = false; this.mesh.visible = false; g.instanceCount = 0; this.scene.add(this.mesh);
  }
  clear() { if (this.mesh) { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.mesh = null; } this.reset(); }
  update(world, x, z, budgetMs = 1, camera = null) {
    if (!this.q || !world || !world.index || !world.dryAt) return;
    if (!this.mesh) this.build();
    const t0 = performance.now(), R = this.q.R, FAR = this.q.FAR, reach = FAR + CHUNK * 0.75, near = this.U.value.x - 8, K = CHUNK;
    // the squares within reach, nearest first: looked for again after a quarter of one, not every frame
    if (!((x - this.wx) ** 2 + (z - this.wz) ** 2 < 64)) { const want = this.want = []; this.wx = x; this.wz = z;
    for (let cj = Math.floor((z - reach) / K); cj <= Math.floor((z + reach) / K); cj++) for (let ci = Math.floor((x - reach) / K); ci <= Math.floor((x + reach) / K); ci++) {
      const d = Math.hypot(ci * K + K / 2 - x, cj * K + K / 2 - z); if (d < reach) want.push([d, ci, cj]);
    }
    want.sort((a, b) => a[0] - b[0]); }
    const want = this.want; let w = null;
    let begun = false;
    for (const [d, ci, cj] of want) {
      const key = ci * 100003 + cj, ch = this.chunks.get(key); if (ch && !(ch.incomplete && t0 - ch.t > 1500)) continue;
      if (begun && performance.now() - t0 > budgetMs) break; begun = true;   // (something every frame, however slow the phone)
      w ||= Understory.view(world); this.chunks.set(key, { ...scrubChunk(w, ci, cj, this.S), t: performance.now() }); this.dirty = true; if (d < CLOSE) this.close++;
    }
    const view = camera && viewOf(camera), was = this.view, turned = !view !== !was || (view && (view.fx * was.fx + view.fz * was.fz < Math.cos(TURN) || view.tan > was.tan * 1.02));
    if (!this.dirty && !turned && (x - this.cx) ** 2 + (z - this.cz) ** 2 < 9) return;
    this.cx = x; this.cz = z; this.dirty = false; this.view = view;
    const g = this.mesh.geometry, A = g.attributes.at, L = g.attributes.look; let n = 0;
    for (const [off, ci, cj] of want) {
      const ch = this.chunks.get(ci * 100003 + cj); if (!ch || (view && !inView(ci * K + K / 2 - x, cj * K + K / 2 - z, K * 0.71 + 3, view))) continue;
      for (let i = 0, N = off > R + K ? ch.far : ch.n; i < N && n < this.q.MAX; i++) {
        const dx = ch.at[i * 4] - x, dz = ch.at[i * 4 + 2] - z, d = Math.hypot(dx, dz); if (d < near - 3 || d > (i < ch.far ? FAR : R) + 3 || (view && !inView(dx, dz, 4, view))) continue;
        A.array.set(ch.at.subarray(i * 4, i * 4 + 4), n * 4); L.array.set(ch.look.subarray(i * 4, i * 4 + 4), n * 4); n++;
      }
    }
    g.instanceCount = n; this.mesh.visible = n > 0; sent(n, A, L);
    if (this.chunks.size > want.length * 3) for (const key of this.chunks.keys()) { const ci = Math.round(key / 100003), cj = key - ci * 100003; if (Math.hypot(ci * K - x, cj * K - z) > reach * 2) this.chunks.delete(key); }
  }
}
