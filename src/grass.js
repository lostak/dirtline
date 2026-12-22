// Grass tufts around the rider: the satellite imagery is a blur up close, so a ring of instanced tufts
// (one draw call) gives the ground texture and movement. Tinted from the imagery's own open-ground
// colour per tile, and left out on trails, jumps, steep rock, desert and snow. Rebuilt as you move.
import * as THREE from '../vendor/three.module.min.js';
import { grassy } from './decode.js';
import { meadow, coverOf } from './groundcover.js';
import { wind } from './world.js';

// R: radius around the camera, S: grid spacing. Built in 16 m chunks that are cached, so moving only builds
// the new chunks at the leading edge (a few per frame, on a time budget); the fade-out happens on the GPU.
const QUALITY = { low: { R: 15, S: 0.66, wide: 1.5 }, medium: { R: 25, S: 0.52, wide: 1.15 }, high: { R: 32, S: 0.44, wide: 1 } };
const C = 16;
// under tree canopy (world.canopyAt, from the imagery) the floor is needles and shade, not meadow: tufts thin
// out to UNDER of their open-ground count at full canopy and turn toward the duff colour
export const UNDER = 0.15;
// how thick the grass stands on what the photo shows: full on green ground, thin on bare soil, a few blades among stones
export const STAND = { veg: 1, soil: 0.42, stone: 0.12, litter: 0.6 };
const STRAW = [1.3, 1.06, 0.55];      // dried grass, times the ground's own brightness
const DUFF = [0.06, 0.04, 0.018];     // linear: sRGB ~ (70, 56, 36), dry needles in shade
// Wildflowers: open meadows flower in patches, one species leading each patch and a few of another mixed in,
// as mountain meadows do (lupine, arnica, paintbrush, aster, fireweed). Shade (canopy), steep ground, trails
// and water get none; dry, yellowed grass has fewer. One more instanced mesh (one draw call), 20 triangles each (a clump of two).
export const FLOWERS = {
  PATCH: 7,            // m: the patch cells
  SHARE: 0.3,          // of lush meadow cells that are in flower (DRY of that where the grass is dry)
  DRY: 0.5,
  DENSE: 0.3,          // of the tufts in a flowering patch that carry a flower
  MIX: 0.2,            // flowers of a second species in a patch
  OPEN: 0.2,           // canopy over this: too shady
  FLAT: 0.85,          // normal.y under this: too steep
  // name, colour (sRGB), stem height (m)
  SPECIES: [['lupine', '#6a5cc8', 0.45], ['arnica', '#f0c02a', 0.3], ['paintbrush', '#d4402c', 0.32], ['aster', '#e9e4ef', 0.25], ['fireweed', '#cf4e93', 0.55]],
};
// lush: the imagery's open-ground tint is green rather than straw
const FLOWER_SWAY = '0.12';
export const lush = (tint) => !!tint && tint[1] > tint[0] * 1.02;

// A patch of sward: slender blades standing all over a disc (not a rosette from one root), so neighbouring patches run
// together; a few tall ones nod. One triangle a blade, lit from above on both sides. wide: blade width factor (screens
// without anti-aliasing need broader ones).
export const TUFT = { BLADES: 22, R: 0.34 };
export function tuftGeometry(wide = 1) {
  const pos = [], col = [];
  for (let i = 0; i < TUFT.BLADES; i++) {
    const a = i * 2.399 + 0.3, r = TUFT.R * Math.sqrt((i + 0.5) / TUFT.BLADES), q = i * 1.7 + a, h1 = ((i * 7) % 11) / 10, tall = i % 7 === 3;
    const h = tall ? 0.34 + 0.1 * h1 : 0.13 + 0.16 * h1, lean = h * (0.25 + 0.5 * ((i * 5) % 7) / 6), w = (tall ? 0.0075 : 0.0105) * wide;
    const x = Math.cos(a) * r, z = Math.sin(a) * r, px = -Math.sin(q) * w, pz = Math.cos(q) * w;
    pos.push(x - px, 0, z - pz, x + px, 0, z + pz, x + Math.cos(q) * lean, h, z + Math.sin(q) * lean);
    const dry = tall || i % 5 === 1, lo = dry ? [0.62, 0.52, 0.42] : [0.42, 0.48, 0.4], hi = dry ? [1.55, 1.25, 0.85] : [1.08, 1.3, 0.85];
    col.push(...lo, ...lo, ...hi);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length / 3).fill([0, 1, 0]).flat(), 3));
  return g;
}

// a flower clump: two-sided stems (unit height, scaled per instance), each with a small double-pyramid head. petal:
// 1 on the head (takes the instance's colour), 0 on the stem (stays green)
export function flowerGeometry() {
  // two stems (flowers grow in clumps), each with its head
  const pos = [], col = [], petal = [], nrm = [];
  const stem = [0.2, 0.34, 0.12], w = 0.006, r = 0.045, hh = 0.16;
  for (const [ox, oz, top] of [[0, 0, 1], [0.07, 0.04, 0.82]]) {
    const S = [[ox - w, 0, oz], [ox + w, 0, oz], [ox, top, oz]];
    for (const t of [[0, 1, 2], [1, 0, 2]]) for (const k of t) { pos.push(...S[k]); col.push(...stem); petal.push(0); nrm.push(0, 1, 0); }
    const ring = [0, 1, 2, 3].map((i) => [ox + Math.cos(i * Math.PI / 2 + 0.4) * r, top, oz + Math.sin(i * Math.PI / 2 + 0.4) * r]);
    const up = [ox, top + hh * 0.6, oz], dn = [ox, top - hh * 0.4, oz];
    for (let i = 0; i < 4; i++) {
      const a = ring[i], b = ring[(i + 1) % 4];
      for (const [p, n] of [[[a, up, b], [0, 1, 0]], [[b, dn, a], [0, -0.3, 0]]]) for (const v of p) { pos.push(...v); col.push(1, 1, 1); petal.push(1); nrm.push(...n); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('petal', new THREE.Float32BufferAttribute(petal, 1));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  return g;
}

function grassMaterial(radius, flower = false) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    // a blade is lit from above whichever side you see
    if (!flower) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
    sh.uniforms.uWind = wind; sh.uniforms.uR = radius;
    if (flower) {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float petal;')
        .replace('#include <color_vertex>', THREE.ShaderChunk.color_vertex.replace('vColor.rgb *= instanceColor.rgb;', 'vColor.rgb *= mix(vec3(1.0), instanceColor.rgb, petal);'));
    }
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
    // a flower's geometry is unit height (the instance scales it), so its sway is set for a ~12 cm nod at the head
    if (flower) sh.vertexShader = sh.vertexShader.replace('transformed.y * transformed.y * 0.9', `transformed.y * transformed.y * ${FLOWER_SWAY}`);
  };
  m.customProgramCacheKey = () => (flower ? 'dirtline-flower' : 'dirtline-grass');
  return m;
}

const hash = (i, j) => { let h = (i * 374761393 + j * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

export class Grass {
  constructor(scene) {
    this.scene = scene; this.mesh = null; this.q = null; this.geos = {}; this.geo = null; this.radius = { value: 20 }; this.mat = grassMaterial(this.radius);
    this.fgeo = flowerGeometry(); this.fmat = grassMaterial(this.radius, true); this.flowers = null;
    this.chunks = new Map(); this.cx = Infinity; this.cz = Infinity; this.dirty = false;
  }
  setQuality(name) {
    const q = QUALITY[name] || null;
    if (q === this.q) return;
    this.q = q; this.clear();
    if (!q) return;
    this.radius.value = q.R; this.geo = this.geos[name] || (this.geos[name] = tuftGeometry(q.wide));
    const max = Math.ceil(Math.PI * ((q.R + C) / q.S) ** 2 * 0.72);
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, max);
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.castShadow = false; this.mesh.receiveShadow = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(this.mesh);
    const fm = (this.flowers = new THREE.InstancedMesh(this.fgeo, this.fmat, Math.ceil(max * FLOWERS.SHARE * FLOWERS.DENSE * 1.5) + 64));
    fm.name = 'flowers'; fm.count = 0; fm.frustumCulled = false; fm.castShadow = false; fm.receiveShadow = false;
    fm.instanceMatrix.setUsage(THREE.DynamicDrawUsage); fm.setColorAt(0, new THREE.Color(1, 1, 1)); fm.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(fm);
  }
  clear() {
    if (this.mesh) { this.scene.remove(this.mesh); this.mesh.dispose(); this.mesh = null; }
    if (this.flowers) { this.scene.remove(this.flowers); this.flowers.dispose(); this.flowers = null; }
    this.reset();
  }
  reset() { this.chunks.clear(); this.cx = this.cz = Infinity; if (this.mesh) this.mesh.count = 0; if (this.flowers) this.flowers.count = 0; }
  // one 16 m chunk: the tufts' matrices and colours, independent of where the camera is
  buildChunk(world, ci, cj) {
    const { S } = this.q, m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    const p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
    const i0 = Math.ceil((ci * C) / S), i1 = Math.ceil(((ci + 1) * C) / S), j0 = Math.ceil((cj * C) / S), j1 = Math.ceil(((cj + 1) * C) / S);
    const mat = [], col = [], fmat = [], fcol = [], fc = new THREE.Color(), fq = new THREE.Quaternion();
    let incomplete = false, tint = world.tintAt(ci * C + C / 2, cj * C + C / 2);
    if (tint === undefined) { incomplete = true; tint = null; }
    if (!grassy(tint)) return { mat: new Float32Array(0), col: new Float32Array(0), n: 0, fmat: new Float32Array(0), fcol: new Float32Array(0), fn: 0, incomplete, at: performance.now() };
    const share = FLOWERS.SHARE * (lush(tint) ? 1 : FLOWERS.DRY), SP = FLOWERS.SPECIES;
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
      // the ground's own colour here: how thick the grass is, and what colour
      const own = world.coverAt && world.coverAt(gx, gz); let dry = 0;
      c.setRGB(...(own || tint).map((v) => v / 255), THREE.SRGBColorSpace);
      if (own) { const w = coverOf(c.r, c.g, c.b); if (hash(i - 47, j + 83) > w.veg * STAND.veg + w.soil * STAND.soil + w.stone * STAND.stone + w.litter * STAND.litter) continue; dry = (1 - w.veg) * 0.8; }
      const sc = 0.75 + h1 * 0.6;
      q.setFromAxisAngle(up, h2 * 6.283);
      s.set(sc, sc * (0.8 + h2 * 0.6), sc); p.set(gx, world.ground(gx, gz) - 0.03, gz);
      m.compose(p, q, s); mat.push(...m.elements);
      const v = 0.85 + h2 * 0.3;
      c.setRGB(...meadow([c.r, c.g, c.b])); const l = c.r * 0.3 + c.g * 0.59 + c.b * 0.11;
      c.setRGB(...[c.r, c.g, c.b].map((u, k) => u + (l * STRAW[k] - u) * dry)).multiplyScalar(v * 1.1);
      if (cv > 0) { const k = cv * 0.6; c.setRGB(c.r + (DUFF[0] - c.r) * k, c.g + (DUFF[1] - c.g) * k, c.b + (DUFF[2] - c.b) * k); }
      col.push(c.r, c.g, c.b);
      // a flower beside this tuft, in a flowering patch on open, gentle ground
      if (cv <= FLOWERS.OPEN && nr.y >= FLOWERS.FLAT) {
        const px = Math.floor(gx / FLOWERS.PATCH), pz = Math.floor(gz / FLOWERS.PATCH);
        if (hash(px + 101, pz - 77) < share && hash(i + 53, j + 29) < FLOWERS.DENSE) {
          let k = Math.floor(hash(px - 5, pz + 9) * SP.length);
          if (hash(i - 71, j + 3) < FLOWERS.MIX) k = Math.floor(hash(i + 13, j - 41) * SP.length);
          const sp = SP[k], h3 = hash(i - 29, j + 61), fx = gx + (h3 - 0.5) * 0.25, fz = gz + (h2 - 0.5) * 0.25;
          fq.setFromAxisAngle(up, h3 * 6.283);
          s.set(1, sp[2] * (0.8 + h3 * 0.4), 1); p.set(fx, world.ground(fx, fz) - 0.02, fz);
          m.compose(p, fq, s); fmat.push(...m.elements);
          fc.set(sp[1]).multiplyScalar(0.9 + h1 * 0.2); fcol.push(fc.r, fc.g, fc.b, k);
        }
      }
    }
    return { mat: new Float32Array(mat), col: new Float32Array(col), n: col.length / 3, fmat: new Float32Array(fmat), fcol: new Float32Array(fcol), fn: fcol.length / 4, incomplete, at: performance.now() };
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
    // flowers (fcol carries the species index as a 4th value, for tests; the GPU takes rgb)
    const fm = this.flowers;
    if (fm) {
      const FM = fm.instanceMatrix.array, FK = fm.instanceColor.array, fmax = fm.instanceMatrix.count;
      let f = 0;
      for (const [, ci, cj] of want) {
        const ch = this.chunks.get(ci * 100003 + cj);
        if (!ch || !ch.fn) continue;
        const take = Math.min(ch.fn, fmax - f); if (take <= 0) break;
        FM.set(ch.fmat.subarray(0, take * 16), f * 16);
        for (let k = 0; k < take; k++) { FK[(f + k) * 3] = ch.fcol[k * 4]; FK[(f + k) * 3 + 1] = ch.fcol[k * 4 + 1]; FK[(f + k) * 3 + 2] = ch.fcol[k * 4 + 2]; }
        f += take;
      }
      fm.count = f; fm.instanceMatrix.needsUpdate = true; fm.instanceColor.needsUpdate = true;
    }
    // forget chunks well behind us
    if (this.chunks.size > want.length * 3) for (const [key] of this.chunks) {
      const ci = Math.round(key / 100003), cj = key - ci * 100003;
      if (Math.hypot(ci * C - x, cj * C - z) > reach * 2) this.chunks.delete(key);
    }
  }
}
