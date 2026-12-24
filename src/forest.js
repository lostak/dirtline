// The forest around the rider at real density. Each terrain tile plants trees from its imagery, but thinned to
// a budget (a few thousand over ~2 km²), so a trail through a real forest rode past scattered trees over a
// photo of canopy. Here the canopy cover the imagery shows (decode.js canopyGrid) is planted at a real stand
// density in a ring around the rider, in cached 32 m chunks: two instanced draw calls, a time budget per
// frame, solid like every other tree, and growing out of the ground at the ring's edge so it never pops.
// Full-detail trees near the rider, the light versions past half the ring.
// plantChunk is pure (tested); Forest wires it to the world and three.js.
import * as THREE from '../vendor/three.module.min.js';
import { wettenAs } from './rain.js';
import { stoneLook, lie } from './rocks.js';
import { stoneColor } from './cliff.js';
import { juniperShare } from './climate.js';
import { JUNIPER } from './foliage.js';
import { leafyShare } from './woods.js';
import { TREE_FERNS } from './kin.js';
import { openness, isYoung, seedling, youngSize, fitted, letDown } from './stature.js';

export const CHUNK = 32;
// a tree fern's shadow, and the room its trunk takes, are a broadleaf tree's of this size
export const FERN_SIZE = 0.5;
// R: ring radius (m) around the rider, S: planting grid (m; one site per S x S, jittered).
// A full-canopy cell gets one tree per site: S 3.5 m = ~800 stems/ha, a dense conifer stand.
export const FOREST = { low: { R: 55, S: 4.4 }, medium: { R: 85, S: 3.9 }, high: { R: 115, S: 3.5 } };

const hash = (i, j, k = 0) => { let h = (i * 374761393 + j * 668265263 + k * 2246822519) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
// broadleaf trees mix in lower down (valleys), conifers own the high slopes (same rule as the tile trees)
// a stand of mostly broadleaf trees: this share fewer of them, this much bigger. Mixed woods (half or less) are as they were
export const HARDWOOD = { FEWER: 0.36, WIDER: 1.14, FROM: [0.5, 0.8] };
export const hardwood = (leafy) => Math.min(1, Math.max(0, (leafy - HARDWOOD.FROM[0]) / (HARDWOOD.FROM[1] - HARDWOOD.FROM[0])));
export const broadShare = (y) => leafyShare(y);   // (where nothing better is known: src/woods.js)

// Forest-floor debris on the same sites: fallen logs under canopy (LOG per site at full cover, lying where the
// ground is clear end to end) and boulders, scattered everywhere but piling up on steep ground (scree slopes
// and outcrops, where the slope passes STEEP).
export const DEBRIS = { LOG: 0.05, LOG_MIN_CANOPY: 0.4, BOULDER: 0.012, BOULDER_STEEP: 0.2, STEEP: 0.5 };
// ground slope (rise per metre) at (x, z)
const slopeAt = (w, x, z) => Math.hypot(w.ground(x + 1, z) - w.ground(x - 1, z), w.ground(x, z + 1) - w.ground(x, z - 1)) / 2;
// forest-floor moss on boulders (linear)
const MOSS = new THREE.Color().setRGB(0.3, 0.36, 0.19, THREE.SRGBColorSpace);
export const boulderOdds = (slope) => DEBRIS.BOULDER + DEBRIS.BOULDER_STEEP * Math.max(0, Math.min(1, (slope - DEBRIS.STEEP) / 0.5));

// Trees for chunk (ci, cj): [x, y, z, scale, kind, ...] (kind 0 conifer, 1 broadleaf, 2 juniper: y is then under the
// ground, src/foliage.js JUNIPER, 3 tree fern), and whether any site
// still lacked data (canopy or ground not loaded yet: build again later).
// (y is lower than the ground for a tree with branches down to it: src/stature.js)
// w: { canopyAt(x, z) -> 0..1 | undefined, room(x, z) -> m to the nearest trail's edge (optional), pine() -> are the conifers pines, clear(x, z) -> bool (no trail / lift / jump there),
//      has(x, z) -> ground loaded, ground(x, z), dryAt(x, z) -> 0..1 (src/climate.js; optional) }
export function plantChunk(w, ci, cj, S, C = CHUNK) {
  const out = [], debris = [];
  let incomplete = false;
  const dry = w.dryAt ? juniperShare(w.dryAt((ci + 0.5) * C, (cj + 0.5) * C)) : 0;
  const i0 = Math.ceil((ci * C) / S), i1 = Math.ceil(((ci + 1) * C) / S), j0 = Math.ceil((cj * C) / S), j1 = Math.ceil(((cj + 1) * C) / S);
  for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
    const x = (i + 0.1 + hash(i, j, 1) * 0.8) * S, z = (j + 0.1 + hash(i, j, 2) * 0.8) * S;
    const c = w.canopyAt(x, z);
    if (c === undefined || !w.has(x, z)) { incomplete = true; continue; }
    debrisAt(w, i, j, x, z, c, debris, dry);
    // canopy share decides how many sites carry a tree; under ~30% cover it's open ground with a few
    const empty = hash(i, j, 3) >= (c < 0.3 ? c * 0.5 : c), open = dry < 1 ? openness(w.canopyAt, x, z) : 0;
    if (empty && !seedling(open, hash(i, j, 14))) continue;
    if (!w.clear(x, z)) continue;
    const y = w.ground(x, z), h = hash(i, j, 4);
    if (empty && dry > 0) continue;
    if (hash(i, j, 12) < dry) { const s = (0.8 + h * 0.55) * JUNIPER.SIZE; out.push(x, y - JUNIPER.SINK * s, z, s, 2); continue; }
    if (w.fernAt && !empty && c >= TREE_FERNS.WOODS && hash(i, j, 17) < w.fernAt(x, z, y)) { out.push(x, y, z, 0.6 + h * 0.65, 3); continue; }
    const leafy = w.leafyAt ? w.leafyAt(x, z, y) : broadShare(y), broad = hash(i, j, 5) < leafy, grown = broad && !w.slim ? hardwood(leafy) : 0;
    // hardwoods stand further apart than spruces, under wider crowns (but not aspens: slim)
    if (hash(i, j, 13) < HARDWOOD.FEWER * grown) continue;
    const young = empty || isYoung(open, hash(i, j, 15)), sort = broad ? 2 : w.pine && w.pine() ? 1 : 0, room = w.room ? w.room(x, z) : Infinity; let s = (0.8 + h * 0.55) * (1 + (HARDWOOD.WIDER - 1) * grown) * (young ? youngSize(hash(i, j, 16)) : 1);
    if (!sort) s = fitted(open, s, room);
    out.push(x, y - letDown(sort, young, open, s, room), z, s, broad ? 1 : 0);
  }
  return { trees: new Float32Array(out), debris: new Float32Array(debris), incomplete };
}
// debris on site (i, j): pushes [x, y, z, kind (0 log, 1 boulder), size (log radius / boulder radius), yaw,
// pitch (logs: along their length; boulders: 0), length (logs; boulders 0)]
function debrisAt(w, i, j, x, z, c, out, dry = 0) {
  const r = hash(i, j, 6), h = hash(i, j, 7);
  if (c >= DEBRIS.LOG_MIN_CANOPY && r < DEBRIS.LOG * c * (1 - dry)) {
    const L = 3 + h * 7, yaw = hash(i, j, 8) * Math.PI, ux = Math.cos(yaw) * L / 2, uz = -Math.sin(yaw) * L / 2;
    // clear end to end (every 1.5 m: a trail's clear margin is wider than half of that, so none slips between)
    const n = Math.ceil(L / 1.5);
    for (let k = 0; k <= n; k++) { const f = (2 * k) / n - 1; if (!w.clear(x + ux * f, z + uz * f)) return; }
    const y0 = w.ground(x - ux, z - uz), y1 = w.ground(x + ux, z + uz);
    out.push(x, (y0 + y1) / 2, z, 0, 0.16 + hash(i, j, 9) * 0.18, yaw, Math.atan2(y1 - y0, L), L);
    return;
  }
  // a separate draw keeps boulders independent of logs
  if (hash(i, j, 10) < boulderOdds(slopeAt(w, x, z))) {
    if (!w.clear(x, z)) return;
    out.push(x, w.ground(x, z), z, 1, 0.35 + h * h * 1.4, hash(i, j, 11) * 6.283, 0, 0);
  }
}

export class Forest {
  // w: as plantChunk, plus treeGeos { conifer, broad, coniferLo, broadLo } and an edge-fading tree material maker
  constructor(root, w, quality, geos, makeMaterial) {
    this.root = root; this.w = w; this.q = quality;
    this.chunks = new Map(); this.grid = new Map(); this.dirty = false; this.cx = Infinity; this.cz = Infinity;
    this.edge = { value: new THREE.Vector2(quality.R, 14), center: { value: new THREE.Vector2() } };
    const mat = makeMaterial(this.edge);
    const max = Math.ceil((Math.PI * (quality.R + CHUNK) ** 2) / (quality.S * quality.S));
    // full-detail trees within NEAR of the rider, the light versions (a third of the triangles) beyond
    this.near = quality.R * 0.5;
    this.meshes = [geos.coniferHero, geos.broadHero, geos.conifer, geos.broad].map((g, k) => {
      const kind = k & 1, near = k < 2, share = (near ? 0.3 : 0.8) * (kind && !w.leafyAt ? 0.55 : 1);
      const im = new THREE.InstancedMesh(g, mat, Math.ceil(max * share));
      im.count = 0; im.frustumCulled = false; im.castShadow = false; im.receiveShadow = false;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.setColorAt(0, new THREE.Color(1, 1, 1)); im.instanceColor.setUsage(THREE.DynamicDrawUsage);
      im.renderOrder = -0.9 + k * 0.01;   // first of all, the nearest ones ahead (src/world.js DRAW)
      root.add(im);
      return im;
    });
    // tree ferns, where they grow
    if (w.fernAt) { const im = new THREE.InstancedMesh(geos.treeFern, mat, Math.ceil(max * TREE_FERNS.SHARE)); im.count = 0; im.frustumCulled = im.castShadow = im.receiveShadow = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.setColorAt(0, new THREE.Color(1, 1, 1)); im.renderOrder = -0.86; root.add(im); this.meshes.push(im); }
    // forest-floor debris: logs (bark-brown cylinders) and boulders (the trail rocks' shape, grey)
    const dmat = stoneLook(wettenAs(new THREE.MeshLambertMaterial({ vertexColors: true }), 'rock'), 3);
    const logMat = wettenAs(new THREE.MeshLambertMaterial(), 'wood');
    const sites = max;
    this.debris = [[geos.log, logMat, Math.ceil(sites * DEBRIS.LOG * 0.6) + 16], [geos.boulder, dmat, Math.ceil(sites * (DEBRIS.BOULDER + DEBRIS.BOULDER_STEEP) * 0.5) + 16]].map(([g, m, cap]) => {
      const im = new THREE.InstancedMesh(g, m, cap);
      im.count = 0; im.frustumCulled = false; im.castShadow = false; im.receiveShadow = false;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.setColorAt(0, new THREE.Color(1, 1, 1)); im.instanceColor.setUsage(THREE.DynamicDrawUsage);
      root.add(im);
      return im;
    });
    this.count = 0; this.logs = 0; this.boulders = 0;
  }
  // Call every frame with the rider's position. Builds a few chunks within budgetMs.
  update(x, z, budgetMs = 2) {
    const t0 = performance.now(), { R, S } = this.q, reach = R + CHUNK * 0.75;
    this.edge.center.value.set(x, z);
    const ci0 = Math.floor((x - reach) / CHUNK), ci1 = Math.floor((x + reach) / CHUNK), cj0 = Math.floor((z - reach) / CHUNK), cj1 = Math.floor((z + reach) / CHUNK);
    const want = [];
    for (let cj = cj0; cj <= cj1; cj++) for (let ci = ci0; ci <= ci1; ci++) {
      const d = Math.hypot(ci * CHUNK + CHUNK / 2 - x, cj * CHUNK + CHUNK / 2 - z);
      if (d < reach) want.push([d, ci, cj]);
    }
    want.sort((a, b) => a[0] - b[0]);
    for (const [, ci, cj] of want) {
      const key = ci * 100003 + cj, ch = this.chunks.get(key);
      if (ch && !(ch.incomplete && t0 - ch.at > 1500)) continue;
      if (performance.now() - t0 > budgetMs) break;
      const p = plantChunk(this.w, ci, cj, S);
      this.chunks.set(key, { ...p, at: performance.now() }); this.dirty = true;
    }
    if (!this.dirty && (x - this.cx) ** 2 + (z - this.cz) ** 2 < 64) return;
    this.cx = x; this.cz = z; this.dirty = false;
    this.rebuild(want);
    if (this.chunks.size > want.length * 3) for (const [key] of this.chunks) {
      const ci = Math.round(key / 100003), cj = key - ci * 100003;
      if (Math.hypot(ci * CHUNK - x, cj * CHUNK - z) > reach * 2) this.chunks.delete(key);
    }
  }
  rebuild(want) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), s = new THREE.Vector3(), col = new THREE.Color();
    const n = [0, 0, 0, 0, 0], drawn = [], gum = this.w.tint, bare = this.w.dryAt ? juniperShare(this.w.dryAt(this.cx, this.cz)) : 0;
    this.grid.clear();
    for (const [, ci, cj] of want) {
      const ch = this.chunks.get(ci * 100003 + cj); if (!ch) continue;
      const a = ch.trees;
      for (let k = 0; k < a.length; k += 5) {
        const x = a[k], y = a[k + 1], z = a[k + 2], sc = a[k + 3], h = (x * 12.9898 + z * 78.233) % 1;
        const jun = a[k + 4] === 2, fern = a[k + 4] === 3, sort = a[k + 4] ? 1 : 0;
        const near = this.near * Math.min(1, 0.3 + sc), kind = fern ? 4 : sort + ((x - this.cx) ** 2 + (z - this.cz) ** 2 > near * near ? 2 : 0)   /* (a small tree's detail is lost sooner) */, im = this.meshes[kind];
        if (n[kind] >= im.instanceMatrix.count) continue;
        q.setFromAxisAngle(up, (x * 2.399 + z * 1.13) % 6.283);
        s.set(sc, sc * (0.9 + Math.abs(h) * 0.25), sc); p.set(x, y - (fern ? 0.05 : 0.3), z);
        m.compose(p, q, s); im.setMatrixAt(n[kind], m);
        const v = 0.82 + Math.abs(h) * 0.26;
        col.setRGB(v, v * 0.98, v * (kind & 1 ? 0.9 : 1)); if (jun) col.setRGB(v * JUNIPER.TINT[0], v * JUNIPER.TINT[1], v * JUNIPER.TINT[2]); else if (sort && gum && !fern) col.setRGB(col.r * gum[0], col.g * gum[1], col.b * gum[2]);
        im.setColorAt(n[kind], col);
        const size = fern ? sc * FERN_SIZE : sc; n[kind]++; drawn.push(x, y, z, size, sort);
        const gk = Math.floor(x / 8) * 73856093 ^ Math.floor(z / 8) * 19349663;
        let arr = this.grid.get(gk); if (!arr) this.grid.set(gk, (arr = [])); arr.push(x, z, y, size);
      }
    }
    this.meshes.forEach((im, kind) => { im.count = n[kind]; im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; });
    this.drawn = new Float32Array(drawn);
    // debris: logs half sunk along their slope, boulders two-fifths buried; both fade out by the ring's edge
    const e = new THREE.Euler(0, 0, 0, 'YXZ'), tip = new THREE.Quaternion(), nd = [0, 0], R2 = this.q.R * this.q.R;
    for (const [, ci, cj] of want) {
      const ch = this.chunks.get(ci * 100003 + cj); if (!ch || !ch.debris) continue;
      const a = ch.debris;
      for (let k = 0; k < a.length; k += 8) {
        const x = a[k], y = a[k + 1], z = a[k + 2], kind = a[k + 3], size = a[k + 4], im = this.debris[kind];
        if (nd[kind] >= im.instanceMatrix.count || (x - this.cx) ** 2 + (z - this.cz) ** 2 > R2) continue;
        const tone = (x * 3.71 + z * 1.93) % 1, t = tone < 0 ? -tone : tone;
        if (kind === 0) {
          e.set(0, a[k + 5], a[k + 6]); q.setFromEuler(e);
          s.set(a[k + 7], size, size); p.set(x, y - size * 0.35, z);
          col.setRGB(0.3 + t * 0.08, 0.22 + t * 0.05, 0.15 + t * 0.03, THREE.SRGBColorSpace);   // weathered bark
        } else {
          e.set(0, a[k + 5], 0); q.setFromEuler(e); q.premultiply(lie(tip, y - this.w.ground(x + size * 0.7, z), y - this.w.ground(x, z + size * 0.7), size * 0.7));
          s.set(size * 1.1, size * (0.55 + t * 0.35), size * (0.65 + t * 0.4)); p.set(x, y - size * 0.4, z);
          // the local stone like the trail rocks, some of it mossy on the forest floor
          col.setRGB(...stoneColor(this.w.stone ? this.w.stone(x, z) : null, t));
          const moss = ((x * 7.13 + z * 3.31) % 1 + 1) % 1; if (moss < 0.4 * (1 - bare)) col.lerp(MOSS, 0.45 * (1 - moss / 0.4));   // none in dry country
        }
        m.compose(p, q, s); im.setMatrixAt(nd[kind], m); im.setColorAt(nd[kind], col); nd[kind]++;
      }
    }
    this.debris.forEach((im, kind) => { im.count = nd[kind]; im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; });
    this.logs = nd[0]; this.boulders = nd[1];
    this.count = n[0] + n[1] + n[2] + n[3]; this.nearCount = n[0] + n[1];
  }
  // every drawn tree in the box: fn(x, y, z, scale, kind) (for the tree shadows)
  eachTree(x0, x1, z0, z1, fn) {
    const a = this.drawn; if (!a) return;
    for (let k = 0; k < a.length; k += 5) { const x = a[k], z = a[k + 2]; if (x >= x0 && x <= x1 && z >= z0 && z <= z1) fn(x, a[k + 1], z, a[k + 3], a[k + 4]); }
  }
  // trees in the 8 m cell holding (x, z): [x, z, y, scale, ...] or undefined (same layout as World.treeGrid)
  cell(cx, cz) { return this.grid.get(cx * 73856093 ^ cz * 19349663); }
  reset() { this.chunks.clear(); this.grid.clear(); this.drawn = null; this.cx = this.cz = Infinity; for (const im of [...this.meshes, ...this.debris]) im.count = 0; this.count = this.logs = this.boulders = 0; }
  dispose() {
    for (const im of [...this.meshes, ...this.debris]) { this.root.remove(im); im.dispose(); }
    this.meshes[0].material.dispose(); for (const im of this.debris) im.material.dispose();
    this.reset();
  }
}
