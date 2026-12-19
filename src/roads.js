// Roads around the bike parks from OpenStreetMap (OpenFreeMap z14 `transportation` layer, loaded with the water
// and buildings): highways, village streets, service roads and parking aisles as ribbons draped on the ground,
// asphalt or gravel by their surface tag, with edge and centre lines on the bigger ones. Road bridges run straight
// between their ends instead of dipping into the valley; tunnels stay underground. Tracks and paths are trails,
// not roads. Riding on a road rolls fast and smooth (surface()). Built in 512 m chunks, a slice per frame;
// chunks past DRAW from the rider are hidden (beyond that the imagery shows roads well enough).
// The geometry helpers are pure (tested); Roads wires them to three.js.
import * as THREE from '../vendor/three.module.min.js';
import { wettenAs } from './rain.js';
import { pxToLat, pxToLon } from './geo.js';
import { clipLine } from './water.js';
import { flatNormals } from './bridges.js';

export const ROAD = {
  WIDTH: { motorway: 14, trunk: 11, primary: 9, secondary: 8, tertiary: 7, minor: 5.5, service: 3.5 },
  PARKING: 5.5,          // m: parking aisles (service=parking_aisle) are lanes between parked cars
  LIFT: 0.1,             // m above the ground
  STEP: 3,               // m between height samples along a road
  CHUNK: 512, DRAW: 1600,
  LINED: new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary']),
};
const ck = (cx, cz) => cx * 73856093 ^ cz * 19349663;

// One decoded tile -> [{ cls, w, paved, bridge, lined, pts: [[x, z]...] }] in the local frame.
export function roadsFromTile(layers, z, tx, ty, frame) {
  const L = layers.transportation, out = [];
  if (!L) return out;
  const E = L.extent, loc = (p) => { const l = frame.toLocal(pxToLat((ty + p[1] / E) * 256, z), pxToLon((tx + p[0] / E) * 256, z)); return [l.x, l.z]; };
  for (const f of L.features) {
    const t = f.tags, cls = t.class;
    if (f.type !== 2 || !ROAD.WIDTH[cls] || t.brunnel === 'tunnel' || t.indoor === 1) continue;
    const w = t.service === 'parking_aisle' ? ROAD.PARKING : t.ramp === 1 ? Math.min(ROAD.WIDTH[cls], 5) : ROAD.WIDTH[cls];
    const paved = t.surface !== 'unpaved';                          // most roads are paved; OMT says 'unpaved' when not
    for (const g of f.geom) for (const run of clipLine(g, E)) out.push({ cls, w, paved, bridge: t.brunnel === 'bridge', lined: ROAD.LINED.has(cls) && t.ramp !== 1, pts: run.map(loc) });
  }
  return out;
}

// Ribbon vertices for one road: per point the left/right edge (mitred at bends), the distance along it.
export function roadEdges(r) {
  const P = r.pts, n = P.length, hw = r.w / 2, out = [];
  let s = 0;
  for (let i = 0; i < n; i++) {
    if (i) s += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
    const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], c = P[i];
    // unit normals of the segments either side; mitre = their average, lengthened to keep the width (capped)
    const nrm = (p, q) => { const dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz) || 1; return [-dz / L, dx / L]; };
    const n1 = i ? nrm(a, c) : nrm(c, b), n2 = i < n - 1 ? nrm(c, b) : n1;
    let mx = n1[0] + n2[0], mz = n1[1] + n2[1]; const ml = Math.hypot(mx, mz) || 1; mx /= ml; mz /= ml;
    const k = Math.min(2, 1 / Math.max(0.5, mx * n1[0] + mz * n1[1]));
    out.push({ x: c[0], z: c[1], lx: c[0] + mx * hw * k, lz: c[1] + mz * hw * k, rx: c[0] - mx * hw * k, rz: c[1] - mz * hw * k, s });
  }
  return out;
}

// Triangles for one road into pos / rd (per vertex: metres from the centre line, metres along, half width,
// flags 1 = painted lines, 2 = gravel). ground(x, z) -> height or null; returns false if some ground isn't in.
export function roadMesh(r, ground, pos, rd) {
  const E = roadEdges(r), hw = r.w / 2, flags = (r.lined ? 1 : 0) | (r.paved ? 0 : 2), len = E[E.length - 1].s;
  // bridges: straight between the heights at their two ends
  let ya = null, yb = null;
  if (r.bridge) { ya = ground(E[0].x, E[0].z); yb = ground(E[E.length - 1].x, E[E.length - 1].z); if (ya == null || yb == null) return false; }
  const H = (x, z, s) => (r.bridge ? ya + (yb - ya) * (len ? s / len : 0) : ground(x, z));
  const out = [];
  for (let i = 1; i < E.length; i++) {
    const a = E[i - 1], b = E[i], m = Math.max(1, Math.ceil((b.s - a.s) / ROAD.STEP));
    for (let k = 0; k < m; k++) {
      const t0 = k / m, t1 = (k + 1) / m, q = (t) => ({
        lx: a.lx + (b.lx - a.lx) * t, lz: a.lz + (b.lz - a.lz) * t, rx: a.rx + (b.rx - a.rx) * t, rz: a.rz + (b.rz - a.rz) * t, s: a.s + (b.s - a.s) * t,
      });
      const p0 = q(t0), p1 = q(t1);
      const h = [H(p0.lx, p0.lz, p0.s), H(p0.rx, p0.rz, p0.s), H(p1.lx, p1.lz, p1.s), H(p1.rx, p1.rz, p1.s)];
      if (h.some((v) => v == null)) return false;
      out.push([p0, p1, h]);
    }
  }
  const lift = ROAD.LIFT + (r.bridge ? 0.3 : 0);
  for (const [p0, p1, h] of out) {
    const V = [[p0.lx, h[0], p0.lz, hw, p0.s], [p0.rx, h[1], p0.rz, -hw, p0.s], [p1.lx, h[2], p1.lz, hw, p1.s], [p1.rx, h[3], p1.rz, -hw, p1.s]];
    // two triangles, wound to face up
    for (const j of [0, 2, 1, 1, 2, 3]) { const v = V[j]; pos.push(v[0], v[1] + lift, v[2]); rd.push(v[3], v[4], hw, flags); }
  }
  // make sure they face the sky whichever way the road was drawn
  for (let k = pos.length - out.length * 18; k < pos.length; k += 9) {
    const ax = pos[k + 3] - pos[k], az = pos[k + 5] - pos[k + 2], bx = pos[k + 6] - pos[k], bz = pos[k + 8] - pos[k + 2];
    if (az * bx - ax * bz < 0) {            // normal y < 0: swap two vertices (and their attributes)
      for (let j = 0; j < 3; j++) { const t = pos[k + 3 + j]; pos[k + 3 + j] = pos[k + 6 + j]; pos[k + 6 + j] = t; }
      const o = (k / 3) * 4; for (let j = 0; j < 4; j++) { const t = rd[o + 4 + j]; rd[o + 4 + j] = rd[o + 8 + j]; rd[o + 8 + j] = t; }
    }
  }
  return true;
}

// Which road (if any) is under (x, z)? Grid of segments.
export class RoadIndex {
  constructor(roads, cell = 32) {
    this.cell = cell; this.map = new Map();
    for (const r of roads) for (let i = 1; i < r.pts.length; i++) {
      const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i], seg = { ax, az, bx, bz, r }, h = r.w / 2;
      for (let cx = Math.floor((Math.min(ax, bx) - h) / cell); cx <= Math.floor((Math.max(ax, bx) + h) / cell); cx++)
        for (let cz = Math.floor((Math.min(az, bz) - h) / cell); cz <= Math.floor((Math.max(az, bz) + h) / cell); cz++) {
          const k = ck(cx, cz); let a = this.map.get(k); if (!a) this.map.set(k, (a = [])); a.push(seg);
        }
    }
  }
  at(x, z, margin = 0) {
    const a = this.map.get(ck(Math.floor(x / this.cell), Math.floor(z / this.cell)));
    if (a) for (const s of a) {
      const dx = s.bx - s.ax, dz = s.bz - s.az, L2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / L2)), ex = x - s.ax - dx * t, ez = z - s.az - dz * t, h = s.r.w / 2 + margin;
      if (ex * ex + ez * ez <= h * h) return s.r;
    }
    return null;
  }
}

// Lambert with painted asphalt or gravel: grain, a darker wheel-worn band in each lane, white edge lines and a
// dashed centre line on bigger roads, soft gravel shoulders. Fades to its average where it would shimmer.
export function roadMaterial() {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 rd;\nvarying vec4 vRd;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRd = rd;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
      varying vec4 vRd;
      float rh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(rh(i), rh(i + vec2(1, 0)), f.x), mix(rh(i + vec2(0, 1)), rh(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        float lat = vRd.x, s = vRd.y, hw = vRd.z, fl = floor(vRd.w + 0.5), a = abs(lat);   // (flags arrive interpolated: round them)
        bool gravel = mod(fl, 4.0) >= 2.0, lined = mod(fl, 2.0) >= 1.0;
        float fw = max(fwidth(lat), 1e-3), aa = clamp(1.5 - fw * 6.0, 0.0, 1.0);
        // patchy wear at 2 m, aggregate at 0.25 m (fine grain fades out with distance)
        float fine = clamp(1.5 - fw * 12.0, 0.0, 1.0);
        float grain = (vn(vec2(s, lat) * 0.5) - 0.5) * 0.6 + (vn(vec2(s, lat) * 4.0) - 0.5) * 0.4 * fine;
        vec3 asphalt = vec3(0.19, 0.19, 0.2) * (1.0 + grain * 0.22);
        // tyre-polished bands in each lane
        float lane = hw > 3.0 ? abs(a - hw * 0.5) : a;
        asphalt *= 1.0 - 0.08 * (1.0 - smoothstep(0.3, 0.9, abs(lane - 0.9)));
        vec3 grav = vec3(0.47, 0.42, 0.36) * (1.0 + grain * 0.4 + (rh(floor(vec2(s, lat) * 8.0)) - 0.5) * 0.25 * fine);
        vec3 c = gravel ? grav : asphalt;
        if (lined) {
          float edge = smoothstep(hw - 0.42 - fw, hw - 0.42, a) * (1.0 - smoothstep(hw - 0.27, hw - 0.27 + fw, a));
          float dash = step(fract(s / 12.0), 0.45);
          float mid = (1.0 - smoothstep(0.06, 0.06 + fw, a)) * dash;
          // far away a 15 cm line is under a pixel: fade it to its coverage instead of sparkling
          float cover = clamp(0.15 / (fw * 2.5), 0.0, 1.0);
          c = mix(c, vec3(0.86, 0.85, 0.8), max(edge, mid) * cover * 0.9);
        }
        // shoulders: the last 0.35 m turn to dusty gravel, so the edge sits in the ground
        c = mix(c, vec3(0.42, 0.39, 0.33), smoothstep(hw - 0.35, hw, a) * (gravel ? 0.3 : 0.75));
        diffuseColor.rgb = c;
      }`);
  };
  m.customProgramCacheKey = () => 'dl-road-1';
  return wettenAs(m, 'asphalt');   // rain: wet asphalt darkens and mirrors the sky
}

export class Roads {
  constructor(root) {
    this.root = root; this.list = []; this.chunks = new Map(); this.queue = []; this.index = null; this.count = 0; this.pending = 0;
    this.mat = roadMaterial();
  }
  set(list) {
    this.clear();
    this.list = list; this.index = new RoadIndex(list);
    for (const r of list) {
      const m = r.pts[Math.floor(r.pts.length / 2)], k = Math.floor(m[0] / ROAD.CHUNK) + ',' + Math.floor(m[1] / ROAD.CHUNK);
      let c = this.chunks.get(k); if (!c) this.chunks.set(k, (c = { rs: [], mesh: null, built: 0, pending: 0, queued: false, x: (Math.floor(m[0] / ROAD.CHUNK) + 0.5) * ROAD.CHUNK, z: (Math.floor(m[1] / ROAD.CHUNK) + 0.5) * ROAD.CHUNK }));
      c.rs.push(r);
    }
    for (const c of this.chunks.values()) if (!c.queued) { c.queued = true; this.queue.push(c); }
    this.pending = list.length;
  }
  get dirty() { return this.queue.length > 0; }
  on(x, z, margin = 0) { return !!this.index && !!this.index.at(x, z, margin); }
  at(x, z) { return this.index ? this.index.at(x, z) : null; }
  touch() { for (const c of this.chunks.values()) if (c.pending > 0 && !c.queued) { c.queued = true; this.queue.push(c); } }
  // a slice of chunk builds within budget ms; ground(x, z) -> height or null
  build(ground, budget = Infinity) {
    const t0 = performance.now();
    while (this.queue.length) {
      const c = this.queue.shift(); c.queued = false;
      const pos = [], rd = [];
      let built = 0, pending = 0;
      for (const r of c.rs) { const p = pos.length, q = rd.length; if (roadMesh(r, ground, pos, rd)) built++; else { pending++; pos.length = p; rd.length = q; } }
      if (c.mesh) { this.root.remove(c.mesh); c.mesh.geometry.dispose(); c.mesh = null; }
      if (pos.length) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('normal', new THREE.BufferAttribute(flatNormals(pos), 3));   // lit like the slope under it
        geo.setAttribute('rd', new THREE.Float32BufferAttribute(rd, 4));
        geo.computeBoundingSphere();
        c.mesh = new THREE.Mesh(geo, this.mat); c.mesh.name = 'roads'; c.mesh.receiveShadow = true; c.mesh.renderOrder = 1;
        this.root.add(c.mesh);
      }
      c.built = built; c.pending = pending;
      if (performance.now() - t0 > budget) break;
    }
    let b = 0, p = 0; for (const c of this.chunks.values()) { b += c.built; p += c.built + c.pending ? c.pending : c.rs.length; }
    this.count = b; this.pending = p;
  }
  // hide chunks far from the rider
  update(x, z) {
    const D = ROAD.DRAW + ROAD.CHUNK * 0.71;
    for (const c of this.chunks.values()) if (c.mesh) c.mesh.visible = Math.hypot(c.x - x, c.z - z) < D;
  }
  clear() { for (const c of this.chunks.values()) if (c.mesh) { this.root.remove(c.mesh); c.mesh.geometry.dispose(); } this.chunks = new Map(); this.queue = []; this.index = null; }
  dispose() { this.clear(); this.mat.dispose(); }
}
