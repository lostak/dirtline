// Grass tufts around the rider: the satellite imagery is a blur up close, so a ring of instanced tufts
// (one draw call) gives the ground texture and movement. Tinted from the imagery's own open-ground
// colour per tile, and left out on trails, jumps, steep rock, desert and snow. Rebuilt as you move.
import * as THREE from '../vendor/three.module.min.js';
import { grassy } from './decode.js';
import { wind } from './world.js';

const QUALITY = { low: null, medium: { R: 16, S: 0.6 }, high: { R: 22, S: 0.5 } };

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

function grassMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = wind;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWind;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float ph = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.53;
          float k = transformed.y * transformed.y * 0.9;
          transformed.x += sin(uWind * 2.2 + ph) * k;
          transformed.z += cos(uWind * 1.7 + ph * 1.3) * k * 0.6;
        #endif`);
  };
  m.customProgramCacheKey = () => 'dirtline-grass';
  return m;
}

const hash = (i, j) => { let h = (i * 374761393 + j * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

export class Grass {
  constructor(scene) {
    this.scene = scene; this.mesh = null; this.q = null; this.cx = Infinity; this.cz = Infinity; this.geo = tuftGeometry(); this.mat = grassMaterial();
  }
  setQuality(name) {
    const q = QUALITY[name] || null;
    if (q === this.q) return;
    this.q = q; this.clear();
    if (!q) return;
    const max = Math.ceil(Math.PI * (q.R / q.S) ** 2 * 1.1);
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, max);
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.castShadow = false; this.mesh.receiveShadow = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    this.scene.add(this.mesh);
  }
  clear() { if (this.mesh) { this.scene.remove(this.mesh); this.mesh.dispose(); this.mesh = null; } this.cx = this.cz = Infinity; }
  reset() { this.cx = this.cz = Infinity; if (this.mesh) this.mesh.count = 0; }
  // world: needs ground, normal, tintAt, index, features. (x, z): where the camera looks from.
  update(world, x, z) {
    if (!this.mesh || !world) return;
    const now = performance.now();
    // rebuild every ~3 m, and again shortly after if some ground's imagery hadn't loaded yet
    if ((x - this.cx) ** 2 + (z - this.cz) ** 2 < 9 && !(this.missing && now - this.at > 1200)) return;
    this.cx = x; this.cz = z; this.at = now; this.missing = false;
    const { R, S } = this.q, im = this.mesh, m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    const p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color(), tints = new Map();
    const i0 = Math.floor((x - R) / S), i1 = Math.ceil((x + R) / S), j0 = Math.floor((z - R) / S), j1 = Math.ceil((z + R) / S);
    let n = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const h1 = hash(i, j), h2 = hash(j + 7, i - 3);
      if (h1 > 0.78 || hash(Math.floor(i / 9), Math.floor(j / 9)) > 0.8) continue;   // patchy, with bare clearings
      const gx = (i + h2) * S, gz = (j + hash(i - 11, j + 5)) * S, d2 = (gx - x) ** 2 + (gz - z) ** 2;
      if (d2 > R * R) continue;
      const tk = `${Math.floor(gx / 400)},${Math.floor(gz / 400)}`;    // tint lookups are per tile; cache coarse cells
      let tint = tints.get(tk);
      if (tint === undefined) { tint = world.tintAt(gx, gz); if (tint === undefined) this.missing = true; tint = grassy(tint) ? tint : null; tints.set(tk, tint); }
      if (!tint) continue;
      const nr = world.normal(gx, gz); if (nr.y < 0.78) continue;     // steep ground is rock and scree
      const tr = world.index.nearest(gx, gz, 3.5, (t) => t.kind !== 'run');
      if (tr && tr.dist < tr.trail.width / 2 + 0.35) continue;         // the trail itself stays bare
      if (world.features && world.features.height(gx, gz) > 0.02) continue;
      const fade = Math.min(1, (R - Math.sqrt(d2)) / 5);               // shrink into the distance: no hard edge
      const sc = (0.75 + h1 * 0.6) * fade;
      q.setFromAxisAngle(up, h2 * 6.283);
      s.set(sc, sc * (0.8 + h2 * 0.6), sc); p.set(gx, world.ground(gx, gz) - 0.03, gz);
      m.compose(p, q, s); im.setMatrixAt(n, m);
      const v = 0.85 + h2 * 0.3;
      c.setRGB(tint[0] / 255, tint[1] / 255, tint[2] / 255, THREE.SRGBColorSpace).multiplyScalar(v * 0.95);
      im.setColorAt(n, c);
      if (++n >= im.instanceMatrix.count) break;
    }
    im.count = n;
    im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
  }
}
