// The forest's undergrowth: sword ferns on the shaded floor and leafy shrubs (huckleberry, salal, alder) at the
// forest's edges and lining the trails, as on any real singletrack through a mountain forest. Without it the
// trees stood on bare ground (a park, not a forest) and the trail had nothing brushing past it.
// Planted from the imagery's canopy cover like the forest itself (src/forest.js): ferns need shade (and give
// out up high, where the forest turns subalpine), shrubs like the light gaps: forest edges and the strip either
// side of a trail. Kept off trails, jumps, water and steep ground. Cached 16 m chunks in a ring round the camera,
// two instanced draw calls, swaying in the wind and growing out of the ground at the ring's edge (no popping).
// On every quality, phones included (a smaller ring on Low). plantUnder is pure (tested).
import * as THREE from '../vendor/three.module.min.js';
import { wind, softNormals } from './world.js';

export const C = 16;
// R: ring radius (m), S: planting grid (m; one site per S x S, jittered)
export const UNDER = { low: { R: 30, S: 2.6 }, medium: { R: 46, S: 2.3 }, high: { R: 62, S: 2.1 } };
export const PLANT = {
  FERN_MIN: 0.25,        // canopy under this: too sunny for ferns
  FERN: 0.6,             // share of sites with a fern under full canopy
  FERN_TOP: [1500, 2000],   // m: ferns thin out from the first height, gone by the second
  SHRUB_EDGE: 0.32,      // share of sites with a shrub at a forest edge (canopy ~EDGE_AT)
  EDGE_AT: 0.45, EDGE_W: 0.3,
  SHRUB_IN: 0.04,        // ...under full canopy
  TRAILSIDE: 0.38,       // extra share in the strip beside a trail (TRAIL_STRIP m past its edge) where trees stand
  TRAIL_STRIP: 3.5,
  TRAIL_GAP: 0.65,       // m past a trail's edge kept clear (the tread and its shoulder)
  FLAT: 0.55,            // normal.y under this: too steep (scree, cliffs)
};
const hash = (i, j, k = 0) => { let h = (i * 374761393 + j * 668265263 + k * 2246822519) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

// odds of a fern / a shrub at a site: canopy c (0..1), height y (m), edgeDist (m past the nearest trail's edge,
// Infinity when none is near)
export function fernOdds(c, y) {
  if (!(c >= PLANT.FERN_MIN)) return 0;
  const shade = (c - PLANT.FERN_MIN) / (1 - PLANT.FERN_MIN), high = clamp01((y - PLANT.FERN_TOP[0]) / (PLANT.FERN_TOP[1] - PLANT.FERN_TOP[0]));
  return PLANT.FERN * shade * (1 - high);
}
export function shrubOdds(c, edgeDist) {
  if (!(c > 0.08)) return 0;
  const edge = PLANT.SHRUB_EDGE * Math.max(0, 1 - Math.abs(c - PLANT.EDGE_AT) / PLANT.EDGE_W);
  const side = edgeDist >= PLANT.TRAIL_GAP && edgeDist < PLANT.TRAIL_STRIP ? PLANT.TRAILSIDE * Math.min(1, c / 0.3) : 0;
  return Math.min(0.85, edge + PLANT.SHRUB_IN * c + side);
}

// Chunk (ci, cj): { ferns, shrubs } as [x, y, z, scale, yaw, tone, ...] and whether a site still lacked data.
// w: { canopyAt(x, z) -> 0..1 | undefined, has(x, z), ground(x, z), normalY(x, z), trailEdge(x, z) -> m past the
//      nearest trail's edge (negative on it, Infinity none near), blocked(x, z) -> jump, lift, water, building }
export function plantUnder(w, ci, cj, S, size = C) {
  const ferns = [], shrubs = [];
  let incomplete = false;
  const i0 = Math.ceil((ci * size) / S), i1 = Math.ceil(((ci + 1) * size) / S), j0 = Math.ceil((cj * size) / S), j1 = Math.ceil(((cj + 1) * size) / S);
  for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
    const x = (i + 0.1 + hash(i, j, 21) * 0.8) * S, z = (j + 0.1 + hash(i, j, 22) * 0.8) * S;
    const c = w.canopyAt(x, z);
    if (c === undefined || !w.has(x, z)) { incomplete = true; continue; }
    const r = hash(i, j, 23);
    const y = w.ground(x, z);
    const pf = fernOdds(c, y);
    let kind = -1, pe = null;
    if (r < pf) kind = 0;
    else {
      if (c > 0.08) pe = w.trailEdge(x, z);
      if (r < pf + shrubOdds(c, pe ?? Infinity)) kind = 1;
    }
    if (kind < 0) continue;
    if (pe === null) pe = w.trailEdge(x, z);
    if (pe < PLANT.TRAIL_GAP) continue;                     // the trail and its shoulder stay clear
    if (w.normalY(x, z) < PLANT.FLAT || w.blocked(x, z)) continue;
    const h = hash(i, j, 24), out = kind ? shrubs : ferns;
    out.push(x, y, z, kind ? 0.7 + h * 0.75 : 0.75 + h * 0.6, hash(i, j, 25) * 6.283, hash(i, j, 26));
  }
  return { ferns: new Float32Array(ferns), shrubs: new Float32Array(shrubs), incomplete };
}

// ---------- geometry (unit size; instances scale it) ----------
const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const FERN = { FRONDS: 7, SEG: 3, LEN: 0.95, RISE: 0.42, WIDTH: 0.13 };
// A sword fern: fronds arching up and out from a crown and drooping at the tips, each a tapered blade with a
// saw-toothed edge (the pinnae). Drawn two-sided by the material.
export function fernGeometry() {
  const pos = [], col = [], nrm = [];
  const base = lin('#1f3a17'), mid = lin('#2f5a22'), tip = lin('#5c8a36');
  for (let f = 0; f < FERN.FRONDS; f++) {
    const a = f * 2.399 + 0.4, ca = Math.cos(a), sa = Math.sin(a);
    const len = FERN.LEN * (0.78 + ((f * 5) % 7) * 0.05), rise = FERN.RISE * (0.8 + ((f * 3) % 5) * 0.1);
    // centreline: out along a, up in an arch, the tip sagging
    const P = [], W = [];
    for (let k = 0; k <= FERN.SEG; k++) {
      const t = k / FERN.SEG;
      P.push([ca * len * t, rise * Math.sin(Math.PI * 0.62 * t) * (1.15 - 0.4 * t), sa * len * t]);
      W.push(FERN.WIDTH * Math.sin(Math.PI * Math.min(1, 0.15 + t)) * (k % 2 ? 1.25 : 0.8));   // toothed: wide, narrow, wide
    }
    const sx = -sa, sz = ca;   // across the frond (horizontal)
    for (let k = 0; k < FERN.SEG; k++) {
      const t0 = k / FERN.SEG, t1 = (k + 1) / FERN.SEG;
      const p0 = P[k], p1 = P[k + 1], w0 = W[k], w1 = k + 1 === FERN.SEG ? 0 : W[k + 1];
      const L0 = [p0[0] + sx * w0, p0[1] - 0.02, p0[2] + sz * w0], R0 = [p0[0] - sx * w0, p0[1] - 0.02, p0[2] - sz * w0];
      const L1 = [p1[0] + sx * w1, p1[1] - 0.02, p1[2] + sz * w1], R1 = [p1[0] - sx * w1, p1[1] - 0.02, p1[2] - sz * w1];
      const c0 = mixc(mixc(base, mid, Math.min(1, t0 * 2)), tip, Math.max(0, t0 - 0.4)), c1 = mixc(mixc(base, mid, Math.min(1, t1 * 2)), tip, Math.max(0, t1 - 0.4));
      // the blade folds a little along its rib (a shallow V): normals lean out to each side
      for (const [tri, side] of [[[p0, L0, p1], 1], [[p1, L0, L1], 1], [[p0, p1, R0], -1], [[p1, R1, R0], -1]]) {
        for (const v of tri) {
          pos.push(...v);
          const cc = v === p0 || v === L0 || v === R0 ? c0 : c1; col.push(...cc);
          const nx = sx * side * 0.35, nz = sz * side * 0.35; const l = Math.hypot(nx, 1, nz); nrm.push(nx / l, 1 / l, nz / l);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.computeBoundingSphere();
  return g;
}
// A shrub: a few leafy masses (huckleberry, salal) round a shaded core, wider than tall, ~1 m at scale 1.
export const SHRUB = { BLOBS: [[0, 0.42, 0, 0.5], [0.38, 0.32, 0.12, 0.36], [-0.3, 0.3, -0.22, 0.38], [0.05, 0.3, 0.4, 0.33]] };
export function shrubGeometry() {
  const dark = lin('#1c3316'), leaf = lin('#355d24'), lit = lin('#6c9440');
  const parts = SHRUB.BLOBS.map(([x, y, z, r], i) => {
    const g = new THREE.IcosahedronGeometry(r, 0), P = g.attributes.position;
    for (let k = 0; k < P.count; k++) { const j = 1 + 0.14 * Math.sin(P.getX(k) * 9.1 + i) * Math.cos(P.getZ(k) * 7.3 - i); P.setXYZ(k, P.getX(k) * j, P.getY(k) * j * 0.8, P.getZ(k) * j); }
    g.translate(x, y, z); g.computeVertexNormals();
    const col = new Float32Array(P.count * 3);
    for (let k = 0; k < P.count; k++) { const up = (P.getY(k) - 0.1) / 0.7, out = Math.hypot(P.getX(k), P.getZ(k)) / 0.7; const c = mixc(mixc(dark, leaf, clamp01(0.3 + up * 0.7)), lit, clamp01(up * 0.4 + out * 0.15)); col.set(c, k * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    // lit as one soft mass, not as facets
    return softNormals(g, (px, py, pz) => [px, (py - 0.3) / 0.7, pz], 0.75);
  });
  const pos = [], col = [], nrm = [];
  for (const g of parts) { pos.push(...g.attributes.position.array); col.push(...g.attributes.color.array); nrm.push(...g.attributes.normal.array); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.computeBoundingSphere();
  return g;
}

function plantMaterial(radius, fern) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: fern ? THREE.DoubleSide : THREE.FrontSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = wind; sh.uniforms.uR = radius;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWind;\nuniform float uR;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float ph = instanceMatrix[3].x * 0.61 + instanceMatrix[3].z * 0.47;
          // fronds bob at their tips, shrubs stir: sway grows with the height (and reach) of the vertex
          float k = (transformed.y * transformed.y + ${fern ? '0.25 * dot(transformed.xz, transformed.xz)' : '0.0'}) * ${fern ? '0.09' : '0.05'};
          transformed.x += sin(uWind * 1.9 + ph) * k;
          transformed.z += cos(uWind * 1.4 + ph * 1.2) * k * 0.7;
          // grow out of the ground toward the ring's edge, so the ring never shows
          float gd = distance(instanceMatrix[3].xz, cameraPosition.xz);
          transformed *= clamp((uR - gd) / 8.0, 0.0, 1.0);
        #endif`);
  };
  m.customProgramCacheKey = () => (fern ? 'dirtline-fern' : 'dirtline-shrub');
  return m;
}

export class Understory {
  constructor(scene) {
    this.scene = scene; this.q = null; this.radius = { value: 30 };
    this.geos = [fernGeometry(), shrubGeometry()];
    this.mats = [plantMaterial(this.radius, true), plantMaterial(this.radius, false)];
    this.meshes = []; this.chunks = new Map(); this.cx = this.cz = Infinity; this.dirty = false; this.counts = [0, 0];
  }
  setQuality(name) {
    const q = UNDER[name] || null;
    if (q === this.q) return;
    this.clear(); this.q = q;
    if (!q) return;
    this.radius.value = q.R;
    const sites = Math.PI * ((q.R + C) / q.S) ** 2;
    this.meshes = [0.45, 0.3].map((share, k) => {
      const im = new THREE.InstancedMesh(this.geos[k], this.mats[k], Math.ceil(sites * share) + 32);
      im.name = k ? 'shrubs' : 'ferns';
      im.count = 0; im.frustumCulled = false; im.castShadow = false; im.receiveShadow = false;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.setColorAt(0, new THREE.Color(1, 1, 1)); im.instanceColor.setUsage(THREE.DynamicDrawUsage);
      this.scene.add(im);
      return im;
    });
  }
  clear() { for (const im of this.meshes) { this.scene.remove(im); im.dispose(); } this.meshes = []; this.reset(); }
  reset() { this.chunks.clear(); this.cx = this.cz = Infinity; for (const im of this.meshes) im.count = 0; this.counts = [0, 0]; }
  // the planting interface over the world
  static view(world) {
    return {
      canopyAt: (x, z) => world.canopyAt(x, z),
      has: (x, z) => world.terrain.has(x, z),
      ground: (x, z) => world.ground(x, z),
      normalY: (x, z) => world.normal(x, z).y,
      trailEdge: (x, z) => { const n = world.index.nearest(x, z, PLANT.TRAIL_STRIP + 4, (t) => t.kind !== 'run'); return n ? n.dist - n.trail.width / 2 : Infinity; },
      blocked: (x, z) => (world.features && world.features.height(x, z) > 0.01) || world.wet(x, z) || world.nearLift(x, z, 6),
    };
  }
  update(world, x, z, budgetMs = 1.5) {
    if (!this.q || !world || !world.index) return;
    const t0 = performance.now(), { R, S } = this.q, reach = R + C * 0.75;
    const ci0 = Math.floor((x - reach) / C), ci1 = Math.floor((x + reach) / C), cj0 = Math.floor((z - reach) / C), cj1 = Math.floor((z + reach) / C);
    const want = [];
    for (let cj = cj0; cj <= cj1; cj++) for (let ci = ci0; ci <= ci1; ci++) {
      const d = Math.hypot(ci * C + C / 2 - x, cj * C + C / 2 - z);
      if (d < reach) want.push([d, ci, cj]);
    }
    want.sort((a, b) => a[0] - b[0]);
    let w = null;
    for (const [, ci, cj] of want) {
      const key = ci * 100003 + cj, ch = this.chunks.get(key);
      if (ch && !(ch.incomplete && t0 - ch.at > 1500)) continue;
      if (performance.now() - t0 > budgetMs) break;
      w = w || Understory.view(world);
      this.chunks.set(key, { ...plantUnder(w, ci, cj, S), at: performance.now() }); this.dirty = true;
    }
    if (!this.dirty && (x - this.cx) ** 2 + (z - this.cz) ** 2 < 36) return;
    this.cx = x; this.cz = z; this.dirty = false;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), s = new THREE.Vector3(), col = new THREE.Color();
    const n = [0, 0], R2 = (R + 2) * (R + 2);
    for (const [, ci, cj] of want) {
      const ch = this.chunks.get(ci * 100003 + cj); if (!ch) continue;
      for (let k = 0; k < 2; k++) {
        const a = k ? ch.shrubs : ch.ferns, im = this.meshes[k], cap = im.instanceMatrix.count;
        for (let i = 0; i < a.length && n[k] < cap; i += 6) {
          const px = a[i], pz = a[i + 2]; if ((px - x) ** 2 + (pz - z) ** 2 > R2) continue;
          const sc = a[i + 3], tone = a[i + 5];
          q.setFromAxisAngle(up, a[i + 4]);
          s.set(sc, sc * (k ? 0.75 + tone * 0.5 : 0.85 + tone * 0.3), sc); p.set(px, a[i + 1] - (k ? 0.08 : 0.02), pz);
          m.compose(p, q, s); im.setMatrixAt(n[k], m);
          // ferns: lusher or a little yellowed; shrubs: a range of greens (salal dark, huckleberry and alder light)
          if (k) col.setRGB(0.8 + tone * 0.4, 0.85 + tone * 0.3, 0.75 + (1 - tone) * 0.3); else col.setRGB(0.88 + tone * 0.25, 0.9 + tone * 0.2, 0.8 + (1 - tone) * 0.15);
          im.setColorAt(n[k], col);
          n[k]++;
        }
      }
    }
    this.meshes.forEach((im, k) => { im.count = n[k]; im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; });
    this.counts = n;
    if (this.chunks.size > want.length * 3) for (const [key] of this.chunks) {
      const ci = Math.round(key / 100003), cj = key - ci * 100003;
      if (Math.hypot(ci * C - x, cj * C - z) > reach * 2) this.chunks.delete(key);
    }
  }
}
