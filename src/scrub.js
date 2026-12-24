// Sagebrush out to the horizon in dry country. The shrubs round the rider (src/understory.js) end after a few dozen metres,
// and past them a desert was bare, smooth ground: seen edge-on from the saddle a photo is one flat colour, and what makes a
// steppe is the shrubs dotting it as far as you can see. The same shrubs stand here, on the same spots, as small leafy
// outlines turned to the camera: each comes up as the full one goes down. One draw call; light and haze at the corners.
import * as THREE from '../vendor/three.module.min.js';
import { Understory, UNDER, plantUnder, sageColor, shrubColor } from './understory.js';
import { inView, viewOf, TURN } from './grass.js';
import { juniperShare } from './climate.js';
import { overShade } from './castshade.js';
import { lightOnce, hazeOnce } from './leaflight.js';

// R: how far they stand (m), MAX: how many are drawn at most
export const SCRUB = { low: { R: 170, MAX: 1400 }, medium: { R: 190, MAX: 3000 }, high: { R: 260, MAX: 6000 } };
export const CHUNK = 32, FADE = 25;   // m: planted in squares of; they shrink into the ground over the last of the way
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
    sh.uniforms.scrubR = U;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 at, look; attribute float shade; uniform vec2 scrubR; varying vec3 vScrub;`)
      .replace('#include <beginnormal_vertex>', `
        vec2 toCam = cameraPosition.xz - at.xz; float camD = max(length(toCam), 0.1); toCam /= camD; vec3 across = vec3(toCam.y, 0.0, -toCam.x);
        vec3 objectNormal = normalize(vec3(0.0, 0.9, 0.0) + across * position.x * look.a * 0.9 + vec3(toCam.x, 0.0, toCam.y) * 0.45);`)
      .replace('#include <begin_vertex>', `
        float size = at.w * clamp((camD - scrubR.x + 8.0) / 8.0, 0.0, 1.0) * clamp((scrubR.y - camD) / ${FADE.toFixed(1)}, 0.0, 1.0);
        vec3 transformed = at.xyz + (across * position.x * look.a + vec3(0.0, position.y, 0.0)) * size;
        vScrub = look.rgb * shade;`);
    lightOnce(sh, true); hazeOnce(sh);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vScrub;').replace('#include <color_fragment>', 'diffuseColor.rgb = vScrub;');
  };
  m.customProgramCacheKey = () => 'dirtline-scrub2';
  return m;
}
// how the full shrub's leaves come out on the whole (linear), before its own tint
export const LEAVES = [0.105, 0.142, 0.061];

// One square's shrubs, from the undergrowth's own planting: at [x, y, z, size], look [r, g, b, 1 or -1 (mirrored)]
export function scrubChunk(w, ci, cj, S) {
  const { shrubs, incomplete } = plantUnder(w, ci, cj, S, CHUNK, true), n = shrubs.length / 6, at = new Float32Array(n * 4), look = new Float32Array(n * 4), c = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const [x, y, z, sc, yaw, t] = shrubs.subarray(i * 6, i * 6 + 6); if (t >= 1) sageColor(t % 1, c); else shrubColor(t, c);
    at.set([x, y - 0.08, z, sc], i * 4); look.set([LEAVES[0] * c[0], LEAVES[1] * c[1], LEAVES[2] * c[2], yaw > Math.PI ? 1 : -1], i * 4);
  }
  return { at, look, n, incomplete };
}

export class Scrub {
  constructor(scene) { this.scene = scene; this.q = null; this.S = 0; this.U = { value: new THREE.Vector2() }; this.mesh = null; this.chunks = new Map(); this.reset(); }
  reset() { this.chunks.clear(); this.cx = this.cz = Infinity; this.dirty = false; this.view = null; if (this.mesh) { this.mesh.geometry.instanceCount = 0; this.mesh.visible = false; } }
  setQuality(name) {
    const q = SCRUB[name] || null; if (q === this.q) return; this.clear(); this.q = q; if (!q) return;
    this.S = UNDER[name].S; this.U.value.set(UNDER[name].R, q.R);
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
    const t0 = performance.now(), R = this.q.R, reach = R + CHUNK * 0.75, near = this.U.value.x - 8, want = [], K = CHUNK;
    for (let cj = Math.floor((z - reach) / K); cj <= Math.floor((z + reach) / K); cj++) for (let ci = Math.floor((x - reach) / K); ci <= Math.floor((x + reach) / K); ci++) {
      const d = Math.hypot(ci * K + K / 2 - x, cj * K + K / 2 - z); if (d < reach) want.push([d, ci, cj]);
    }
    want.sort((a, b) => a[0] - b[0]); let w = null;
    for (const [, ci, cj] of want) {
      const key = ci * 100003 + cj, ch = this.chunks.get(key); if (ch && !(ch.incomplete && t0 - ch.t > 1500)) continue;
      if (performance.now() - t0 > budgetMs) break;
      w ||= Understory.view(world); this.chunks.set(key, { ...scrubChunk(w, ci, cj, this.S), t: performance.now() }); this.dirty = true;
    }
    const view = camera && viewOf(camera), was = this.view, turned = !view !== !was || (view && (view.fx * was.fx + view.fz * was.fz < Math.cos(TURN) || view.tan > was.tan * 1.02));
    if (!this.dirty && !turned && (x - this.cx) ** 2 + (z - this.cz) ** 2 < 9) return;
    this.cx = x; this.cz = z; this.dirty = false; this.view = view;
    const g = this.mesh.geometry, A = g.attributes.at, L = g.attributes.look; let n = 0;
    for (const [, ci, cj] of want) {
      const ch = this.chunks.get(ci * 100003 + cj); if (!ch || (view && !inView(ci * K + K / 2 - x, cj * K + K / 2 - z, K * 0.71 + 3, view))) continue;
      for (let i = 0; i < ch.n && n < this.q.MAX; i++) {
        const dx = ch.at[i * 4] - x, dz = ch.at[i * 4 + 2] - z, d = Math.hypot(dx, dz); if (d < near - 3 || d > R + 3 || (view && !inView(dx, dz, 4, view))) continue;
        A.array.set(ch.at.subarray(i * 4, i * 4 + 4), n * 4); L.array.set(ch.look.subarray(i * 4, i * 4 + 4), n * 4); n++;
      }
    }
    g.instanceCount = n; this.mesh.visible = n > 0; A.needsUpdate = L.needsUpdate = true;
    if (this.chunks.size > want.length * 3) for (const key of this.chunks.keys()) { const ci = Math.round(key / 100003), cj = key - ci * 100003; if (Math.hypot(ci * K - x, cj * K - z) > reach * 2) this.chunks.delete(key); }
  }
}
