// Grass tufts around the rider: the satellite imagery is a blur up close, so a ring of instanced tufts
// (one draw call) gives the ground texture and movement. Tinted from the imagery's own open-ground
// colour per tile, and left out on trails, jumps, steep rock, desert and snow. Rebuilt as you move.
import * as THREE from '../vendor/three.module.min.js';
import { grassy } from './decode.js';
import { wind } from './world.js';

// R: radius around the camera, S: grid spacing. Built in 16 m chunks that are cached, so moving only builds
// the new chunks at the leading edge (a few per frame, on a time budget); the fade-out happens on the GPU.
const QUALITY = { low: { R: 13, S: 0.8 }, medium: { R: 24, S: 0.55 }, high: { R: 32, S: 0.46 } };
const C = 16;
// under tree canopy (world.canopyAt, from the imagery) the floor is needles and shade, not meadow: tufts thin
// out to UNDER of their open-ground count at full canopy and turn toward the duff colour
export const UNDER = 0.15;
const DUFF = [0.06, 0.04, 0.018];     // linear: sRGB ~ (70, 56, 36), dry needles in shade

function tuftGeometry() {
  // seven thin blades leaning out from a common base; colour ramps from the root to a sunlit tip.
  // Each blade is two-sided by geometry (both windings), so lighting never flips dark on the back.
  const pos = [], col = [];
  const base = [0.5, 0.55, 0.42], tip = [0.92, 0.95, 0.8];
  for (let i = 0; i < 7; i++) {
    const a = i * 2.399 + 0.3, lean = 0.06 + (i % 3) * 0.05, h = 0.2 + (i % 4) * 0.05, w = 0.018;
    const cx = Math.cos(a), cz = Math.sin(a), px = -cz * w, pz = cx * w, ox = cx * 0.06 * (i % 2 ? 1 : 0.4), oz = cz * 0.06 * (i % 2 ? 1 : 0.4);
    const A = [ox - px, 0, oz - pz], B = [ox + px, 0, oz + pz], C = [ox + cx * lean, h, oz + cz * lean];
    pos.push(...A, ...B, ...C, ...B, ...A, ...C);
    col.push(...base, ...base, ...tip, ...base, ...base, ...tip);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length / 3).fill([0, 1, 0]).flat(), 3));
  return g;
}

function grassMaterial(radius) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = wind; sh.uniforms.uR = radius;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWind;\nuniform float uR;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float ph = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.53;
          float k = transformed.y * transformed.y * 0.9;
          transformed.x += sin(uWind * 2.2 + ph) * k;
          transformed.z += cos(uWind * 1.7 + ph * 1.3) * k * 0.6;
          // shrink into the distance so the ring never shows an edge
          float gd = distance(instanceMatrix[3].xz, cameraPosition.xz);
          transformed *= clamp((uR - gd) / 6.0, 0.0, 1.0);
        #endif`);
  };
  m.customProgramCacheKey = () => 'dirtline-grass';
  return m;
}

const hash = (i, j) => { let h = (i * 374761393 + j * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

export class Grass {
  constructor(scene) {
    this.scene = scene; this.mesh = null; this.q = null; this.geo = tuftGeometry(); this.radius = { value: 20 }; this.mat = grassMaterial(this.radius);
    this.chunks = new Map(); this.cx = Infinity; this.cz = Infinity; this.dirty = false;
  }
  setQuality(name) {
    const q = QUALITY[name] || null;
    if (q === this.q) return;
    this.q = q; this.clear();
    if (!q) return;
    this.radius.value = q.R;
    const max = Math.ceil(Math.PI * ((q.R + C) / q.S) ** 2 * 0.72);
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, max);
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.castShadow = false; this.mesh.receiveShadow = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(this.mesh);
  }
  clear() { if (this.mesh) { this.scene.remove(this.mesh); this.mesh.dispose(); this.mesh = null; } this.reset(); }
  reset() { this.chunks.clear(); this.cx = this.cz = Infinity; if (this.mesh) this.mesh.count = 0; }
  // one 16 m chunk: the tufts' matrices and colours, independent of where the camera is
  buildChunk(world, ci, cj) {
    const { S } = this.q, m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    const p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
    const i0 = Math.ceil((ci * C) / S), i1 = Math.ceil(((ci + 1) * C) / S), j0 = Math.ceil((cj * C) / S), j1 = Math.ceil(((cj + 1) * C) / S);
    const mat = [], col = [];
    let incomplete = false, tint = world.tintAt(ci * C + C / 2, cj * C + C / 2);
    if (tint === undefined) { incomplete = true; tint = null; }
    if (!grassy(tint)) return { mat: new Float32Array(0), col: new Float32Array(0), n: 0, incomplete, at: performance.now() };
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
      const h1 = hash(i, j), h2 = hash(j + 7, i - 3);
      if (h1 > 0.78 || hash(Math.floor(i / 9), Math.floor(j / 9)) > 0.8) continue;   // patchy, with bare clearings
      const gx = (i + h2) * S, gz = (j + hash(i - 11, j + 5)) * S;
      if (!world.terrain.has(gx, gz)) { incomplete = true; continue; }
      const nr = world.normal(gx, gz); if (nr.y < 0.78) continue;     // steep ground is rock and scree
      const tr = world.index.nearest(gx, gz, 3.5, (t) => t.kind !== 'run');
      if (tr && tr.dist < tr.trail.width / 2 + 0.35) continue;         // the trail itself stays bare
      if (world.features && world.features.height(gx, gz) > 0.02) continue;
      if (world.wet && world.wet(gx, gz)) continue;                     // no meadow on a lake
      const cv = (world.canopyAt && world.canopyAt(gx, gz)) || 0;
      if (cv > 0 && hash(i + 31, j - 17) < cv * (1 - UNDER)) continue;
      const sc = 0.75 + h1 * 0.6;
      q.setFromAxisAngle(up, h2 * 6.283);
      s.set(sc, sc * (0.8 + h2 * 0.6), sc); p.set(gx, world.ground(gx, gz) - 0.03, gz);
      m.compose(p, q, s); mat.push(...m.elements);
      const v = 0.85 + h2 * 0.3;
      c.setRGB(tint[0] / 255, tint[1] / 255, tint[2] / 255, THREE.SRGBColorSpace).multiplyScalar(v * 0.95);
      if (cv > 0) { const k = cv * 0.6; c.setRGB(c.r + (DUFF[0] - c.r) * k, c.g + (DUFF[1] - c.g) * k, c.b + (DUFF[2] - c.b) * k); }
      col.push(c.r, c.g, c.b);
    }
    return { mat: new Float32Array(mat), col: new Float32Array(col), n: col.length / 3, incomplete, at: performance.now() };
  }
  // world: needs ground, normal, tintAt, terrain.has, index, features. (x, z): where the camera is.
  update(world, x, z, budgetMs = 2.5) {
    if (!this.mesh || !world) return;
    const t0 = performance.now(), { R } = this.q, reach = R + C * 0.75;
    const ci0 = Math.floor((x - reach) / C), ci1 = Math.floor((x + reach) / C), cj0 = Math.floor((z - reach) / C), cj1 = Math.floor((z + reach) / C);
    const want = [];
    for (let cj = cj0; cj <= cj1; cj++) for (let ci = ci0; ci <= ci1; ci++) {
      const d = Math.hypot(ci * C + C / 2 - x, cj * C + C / 2 - z);
      if (d < reach) want.push([d, ci, cj]);
    }
    want.sort((a, b) => a[0] - b[0]);
    for (const [, ci, cj] of want) {
      const key = ci * 100003 + cj;
      const ch = this.chunks.get(key);
      if (ch && !(ch.incomplete && t0 - ch.at > 1500)) continue;
      if (performance.now() - t0 > budgetMs) break;                     // the rest next frame
      this.chunks.set(key, this.buildChunk(world, ci, cj)); this.dirty = true;
    }
    if (!this.dirty && (x - this.cx) ** 2 + (z - this.cz) ** 2 < 4) return;
    this.cx = x; this.cz = z; this.dirty = false;
    const im = this.mesh, M = im.instanceMatrix.array, K = im.instanceColor.array, max = im.instanceMatrix.count;
    let n = 0;
    for (const [, ci, cj] of want) {
      const ch = this.chunks.get(ci * 100003 + cj);
      if (!ch || !ch.n) continue;
      const take = Math.min(ch.n, max - n); if (take <= 0) break;
      M.set(take === ch.n ? ch.mat : ch.mat.subarray(0, take * 16), n * 16); K.set(take === ch.n ? ch.col : ch.col.subarray(0, take * 3), n * 3);
      n += take;
    }
    im.count = n;
    im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true;
    // forget chunks well behind us
    if (this.chunks.size > want.length * 3) for (const [key] of this.chunks) {
      const ci = Math.round(key / 100003), cj = key - ci * 100003;
      if (Math.hypot(ci * C - x, cj * C - z) > reach * 2) this.chunks.delete(key);
    }
  }
}
