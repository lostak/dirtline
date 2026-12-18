// Buildings around the trails from OpenStreetMap footprints (OpenFreeMap z14 `building` layer, with its
// render_height / render_min_height): base lodges, lift stations, maintenance sheds, village houses. Each is
// an extruded footprint sitting on the lowest ground under it (walls run a little into the slope), with a hip
// roof on small, house-sized buildings and a flat roof on big or tall ones. One draw call, vertex colours.
// The geometry helpers are pure (tested); Buildings wires them to the world and three.js.
import * as THREE from '../vendor/three.module.min.js';
import { pxToLat, pxToLon } from './geo.js';
import { ringArea, triangulate, WaterIndex, faceUp } from './water.js';

export const BUILDING = {
  MIN_AREA: 12,          // m²: smaller footprints are sheds the imagery already shows
  DEFAULT_H: 6,          // m: footprints without a height (most of them in the mountains): two storeys
  HIP_MAX_AREA: 260,     // m²: house-sized footprints get a pitched roof
  HIP_MAX_H: 10,
  PITCH: 0.55,           // roof rise per metre of the footprint's half-width
  SINK: 0.4,             // walls start this far below the lowest ground under the footprint
};
const WALLS = ['#d8cfc0', '#c4ae94', '#a88a6d', '#b9b4ab', '#e2dbcd', '#8f6f55', '#c8ccd0', '#cfc4b2', '#9a7b61', '#b0a89c'];
const ROOFS = ['#4a4a4f', '#5a3f33', '#3f4a52', '#6b5a4c', '#545a5e'];
const hash = (n) => { let h = (n * 2654435761) >>> 0; h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; return (h ^ (h >>> 13)) >>> 0; };

// One decoded tile -> [{ outer: [[x, z]...], holes: [], h, h0, id }] in the local frame. A building drawn in two
// tiles' buffers is kept by the tile holding its first vertex only.
export function buildingsFromTile(layers, z, tx, ty, frame) {
  const L = layers.building, out = [];
  if (!L) return out;
  const E = L.extent, loc = (p) => { const l = frame.toLocal(pxToLat((ty + p[1] / E) * 256, z), pxToLon((tx + p[0] / E) * 256, z)); return [l.x, l.z]; };
  for (const f of L.features) {
    if (f.type !== 3) continue;
    for (const ring of f.geom) {
      if (ringArea(ring) <= 0) continue;                              // holes (courtyards): roofed over
      const [x0, y0] = ring[0];
      if (x0 < 0 || y0 < 0 || x0 >= E || y0 >= E) continue;
      const r = ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1] ? ring.slice(0, -1) : ring;
      const outer = r.map(loc);
      if (Math.abs(ringArea(outer)) < BUILDING.MIN_AREA) continue;
      const h = Number(f.tags.render_height) || BUILDING.DEFAULT_H, h0 = Number(f.tags.render_min_height) || 0;
      if (h0 > 0) continue;                                           // bridges, overhangs: parts in the air
      out.push({ outer, holes: [], h: Math.max(2.5, h), id: tx * 4096 * 4096 + ty * 4096 + Math.round(x0) * 64 + Math.round(y0) });
    }
  }
  return out;
}

// Triangles for one building: walls from (base - SINK) to base + h, then the roof. Pushes into pos/col
// (flat [x, y, z] / [r, g, b]); base: lowest ground under the footprint.
export function buildingMesh(b, base, pos, col, c = new THREE.Color()) {
  // walls wind counter-clockwise seen from outside: ring clockwise in (x, z) (negative shoelace here)
  const r = ringArea(b.outer) > 0 ? [...b.outer].reverse() : b.outer, n = r.length, area = Math.abs(ringArea(r)), top = base + b.h, bot = base - BUILDING.SINK;
  const k = hash(b.id), wall = c.set(WALLS[k % WALLS.length]).clone(), roof = new THREE.Color(ROOFS[(k >>> 8) % ROOFS.length]);
  const shade = (s) => [wall.r * s, wall.g * s, wall.b * s];
  for (let i = 0; i < n; i++) {
    const [ax, az] = r[i], [bx, bz] = r[(i + 1) % n];
    // walls lit a little by which way they face (the sun is high in the south-west)
    const L = Math.hypot(bx - ax, bz - az) || 1, s = 0.82 + 0.18 * ((az - bz) / L * 0.6 + (bx - ax) / L * 0.4 + 1) / 2;
    pos.push(ax, bot, az, bx, bot, bz, bx, top, bz, ax, bot, az, bx, top, bz, ax, top, az);
    const w = shade(s); for (let j = 0; j < 6; j++) col.push(w[0], w[1], w[2]);
  }
  const hip = area <= BUILDING.HIP_MAX_AREA && b.h <= BUILDING.HIP_MAX_H, rp = [];
  if (hip) {
    // hip roof: every eave edge rises to a ridge point over the centroid
    let cx = 0, cz = 0; for (const [x, z] of r) { cx += x; cz += z; } cx /= n; cz /= n;
    let half = Infinity; for (const [x, z] of r) half = Math.min(half, Math.hypot(x - cx, z - cz));
    const apex = top + Math.max(1.2, half * BUILDING.PITCH);
    for (let i = 0; i < n; i++) {
      const [ax, az] = r[i], [bx, bz] = r[(i + 1) % n];
      rp.push(ax, top, az, bx, top, bz, cx, apex, cz);
      const s = 0.85 + 0.15 * (i % 2); for (let j = 0; j < 3; j++) col.push(roof.r * s, roof.g * s, roof.b * s);
    }
  } else {
    const t = triangulate(b);
    for (let j = 0; j < t.length; j += 2) { rp.push(t[j], top, t[j + 1]); col.push(roof.r, roof.g, roof.b); }
  }
  faceUp(rp);                                   // roof faces look at the sky
  for (const v of rp) pos.push(v);
  return hip;
}

// Builds and holds the buildings of an area; each waits until all the ground under it is in.
export class Buildings {
  constructor(root) {
    this.root = root; this.list = []; this.mesh = null; this.dirty = false; this.count = 0; this.pending = 0; this.index = null;
    this.mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  }
  set(list) {
    const seen = new Set();
    this.list = list.filter((b) => !seen.has(b.id) && seen.add(b.id));
    this.index = new WaterIndex(this.list, 16);
    this.dirty = true;
  }
  // is (x, z) inside a building's footprint? Trees and grass stay out.
  inside(x, z) { return !!this.index && this.index.wet(x, z); }
  build(ground) {
    if (!this.dirty) return;
    const pos = [], col = [], c = new THREE.Color();
    let pending = 0, count = 0;
    for (const b of this.list) {
      let base = Infinity;
      for (const [x, z] of b.outer) { const h = ground(x, z); if (h == null) { base = null; break; } if (h < base) base = h; }
      if (base == null) { pending++; continue; }
      buildingMesh(b, base, pos, col, c); count++;
    }
    if (this.mesh) { this.root.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh = null; }
    if (pos.length) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      geo.computeVertexNormals();
      this.mesh = new THREE.Mesh(geo, this.mat); this.mesh.name = 'buildings'; this.mesh.castShadow = true; this.mesh.receiveShadow = true;
      this.root.add(this.mesh);
    }
    this.count = count; this.pending = pending; this.dirty = pending > 0;
  }
  dispose() { if (this.mesh) { this.root.remove(this.mesh); this.mesh.geometry.dispose(); } this.mat.dispose(); this.mesh = null; }
}
