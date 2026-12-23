// Wooden trail bridges where trails cross mapped streams and rivers (OpenFreeMap waterway lines, the same
// tiles the water draws from). Each is a straight plank deck along the trail across the channel, sat on stone
// abutments, rising into a shallow arch when the creek needs more clearance than the banks give. Short stream
// bridges get low wheel guards, long ones and river bridges handrails on posts. The deck is part of the
// ground the bike rides (terrain.height asks at()), with short ramps up from the trail at each end.
// planBridges / deck geometry are pure (tested); Bridges wires them to three.js.
import * as THREE from '../vendor/three.module.min.js';
import { wettenAs } from './rain.js';

export const BRIDGE = {
  MIN_CREEK: 2,          // m: narrower waterways (ditches, drains) run through a culvert
  END: 1.2,              // m of deck past each bank
  MIN_LEN: 4, MAX_LEN: 30,
  CLEAR: 0.5, CLEAR_RIVER: 1.4,   // m from the creek bed to the deck's underside, at least
  DECK: 0.22,            // m: deck top above the trail at its ends (planks on stringers)
  RAMP: 1.4,             // m: approach ramps from the trail onto the deck
  RAIL_LEN: 6,           // m: bridges this long (and river bridges) get handrails
  PLANK: 0.16, GAP: 0.025,
  MERGE: 6,              // m: crossings this close (two trails on one line, a wiggling creek) share a bridge
  CELL: 16,
};
const SKIP = new Set(['run', 'aerialway', 'lift']);
const ck = (cx, cz) => cx * 73856093 ^ cz * 19349663;

// Trails x waterway lines -> [{ x0, z0, x1, z1, L, hw, cx, cz, creek, river, trail }].
export function planBridges(trails, lines) {
  const C = BRIDGE.CELL, grid = new Map(), segs = [];
  for (const l of lines || []) {
    if (!(l.w >= BRIDGE.MIN_CREEK)) continue;
    for (let i = 1; i < l.pts.length; i++) {
      const [ax, az] = l.pts[i - 1], [bx, bz] = l.pts[i], s = { ax, az, bx, bz, l };
      for (let cx = Math.floor(Math.min(ax, bx) / C); cx <= Math.floor(Math.max(ax, bx) / C); cx++)
        for (let cz = Math.floor(Math.min(az, bz) / C); cz <= Math.floor(Math.max(az, bz) / C); cz++) {
          const k = ck(cx, cz); let a = grid.get(k); if (!a) grid.set(k, (a = [])); a.push(segs.length);
        }
      segs.push(s);
    }
  }
  const out = [];
  if (!segs.length) return out;
  for (const t of trails || []) {
    if (SKIP.has(t.kind) || !t.pts || t.pts.length < 2) continue;
    for (let i = 1; i < t.pts.length; i++) {
      const a = t.pts[i - 1], b = t.pts[i], seen = new Set();
      for (let cx = Math.floor(Math.min(a.x, b.x) / C); cx <= Math.floor(Math.max(a.x, b.x) / C); cx++)
        for (let cz = Math.floor(Math.min(a.z, b.z) / C); cz <= Math.floor(Math.max(a.z, b.z) / C); cz++) {
          for (const j of grid.get(ck(cx, cz)) || []) {
            if (seen.has(j)) continue; seen.add(j);
            const s = segs[j], rx = b.x - a.x, rz = b.z - a.z, qx = s.bx - s.ax, qz = s.bz - s.az;
            const den = rx * qz - rz * qx;
            if (Math.abs(den) < 1e-9) continue;
            const wx = s.ax - a.x, wz = s.az - a.z, u = (wx * qz - wz * qx) / den, v = (wx * rz - wz * rx) / den;
            if (u < 0 || u > 1 || v < 0 || v > 1) continue;
            const X = a.x + rx * u, Z = a.z + rz * u;
            if (out.some((o) => Math.hypot(o.cx - X, o.cz - Z) < BRIDGE.MERGE)) continue;
            const rl = Math.hypot(rx, rz), ql = Math.hypot(qx, qz), dx = rx / rl, dz = rz / rl;
            const sin = Math.abs(den) / (rl * ql);                       // crossing obliquely: a longer span
            const L = Math.min(BRIDGE.MAX_LEN, Math.max(BRIDGE.MIN_LEN, s.l.w / Math.max(0.35, sin) + 2 * BRIDGE.END));
            out.push({ x0: X - dx * L / 2, z0: Z - dz * L / 2, x1: X + dx * L / 2, z1: Z + dz * L / 2, L, hw: (t.width || 1.3) / 2 + 0.35,
              cx: X, cz: Z, creek: s.l.w, river: s.l.cls === 'river' || s.l.w >= 5, trail: t.name || null });
          }
        }
    }
  }
  return out;
}

// Jumps and berms are planned from the trail alone (src/trails.js), before the creeks are known, so now and then one lies
// across a creek or on top of a bridge: the deck stuck out of a dirt wall and the water ran into it. Nobody builds there.
// The built features to leave out: [f, ...]. index: a FeatureIndex, lines: the water's lines, list: planBridges'
export const CLEAR_STEP = 2;       // m between the spots looked at along a creek
export function inTheWay(index, list, lines, built) {
  const out = new Set(), look = (x, z) => { for (const f of index.at(x, z)) if (!out.has(f) && built(f, x, z) > 0.03) out.add(f); };
  for (const b of list) {
    const ux = (b.x1 - b.x0) / b.L, uz = (b.z1 - b.z0) / b.L, R = BRIDGE.RAMP;
    for (let a = -R, n = Math.ceil((b.L + 2 * R) / 0.8), i = 0; i <= n; i++) for (const s of [-b.hw, 0, b.hw]) { const d = a + ((b.L + 2 * R) * i) / n; look(b.x0 + ux * d - uz * s, b.z0 + uz * d + ux * s); }
  }
  for (const l of lines || []) if (l.w >= BRIDGE.MIN_CREEK) for (let i = 1; i < l.pts.length; i++) {
    const [ax, az] = l.pts[i - 1], [bx, bz] = l.pts[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / CLEAR_STEP));
    for (let k = 0; k <= n; k++) look(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n);
  }
  return [...out];
}

// The same for roads (src/roads.js RoadIndex), but not those on a bridge overhead: nobody builds a jump on the tarmac
export function onRoads(features, roads, built, step = 0.8) {
  const out = [];
  for (const f of features) {
    const R = f.len / 2 + f.halfW + 2;
    if (!roads.at(f.x, f.z, R)) continue;
    let hit = false;
    for (let x = f.x - R; x <= f.x + R && !hit; x += step) for (let z = f.z - R; z <= f.z + R; z += step) {
      if (!((x - f.x) ** 2 + (z - f.z) ** 2 <= R * R)) continue;
      const r = roads.at(x, z, 0.3); if (r && !r.bridge && built(f, x, z) > 0.03) { hit = true; break; }
    }
    if (hit) out.push(f);
  }
  return out;
}

// Deck heights for a bridge from the trail (base) at its ends and the creek bed (ground) under its middle;
// false while that ground isn't loaded. Sets b.ya, b.yb (deck top at the ends) and b.arch.
export function resolveBridge(b, base, ground) {
  const a = base(b.x0, b.z0), c = base(b.x1, b.z1), g = ground(b.cx, b.cz);
  if (a == null || c == null || g == null) return false;
  b.ya = a + BRIDGE.DECK; b.yb = c + BRIDGE.DECK;
  const need = g + (b.river ? BRIDGE.CLEAR_RIVER : BRIDGE.CLEAR) + BRIDGE.DECK;
  b.arch = Math.max(0, need - (b.ya + b.yb) / 2);
  return true;
}
// how steeply it rises there, metres a metre: planks, beams and rails lie along it (level ones made a staircase of a bridge
// down a slope, with the creek showing between the steps)
export const deckGrade = (b, t) => (b.yb - b.ya + b.arch * 4 * (1 - 2 * t)) / b.L;
// deck top at t (0..1 along the bridge)
export const deckY = (b, t) => b.ya + (b.yb - b.ya) * t + b.arch * 4 * t * (1 - t);

// (x, z) in the bridge's frame: t along (0..1 on the deck), s across (m)
const local = (b, x, z) => {
  const ux = (b.x1 - b.x0) / b.L, uz = (b.z1 - b.z0) / b.L, dx = x - b.x0, dz = z - b.z0;
  return { t: (dx * ux + dz * uz) / b.L, s: dz * ux - dx * uz };
};

export class Bridges {
  constructor(root) { this.root = root; this.list = []; this.grid = new Map(); this.mesh = null; this.dirty = false; this.pending = 0; }
  set(list) {
    this.drop(); this.list = list; this.grid = new Map(); this.dirty = list.length > 0; this.pending = list.length;
    const C = BRIDGE.CELL, R = BRIDGE.RAMP + 1;
    for (const b of list) {
      for (let cx = Math.floor((Math.min(b.x0, b.x1) - R) / C); cx <= Math.floor((Math.max(b.x0, b.x1) + R) / C); cx++)
        for (let cz = Math.floor((Math.min(b.z0, b.z1) - R) / C); cz <= Math.floor((Math.max(b.z0, b.z1) + R) / C); cz++) {
          const k = ck(cx, cz); let a = this.grid.get(k); if (!a) this.grid.set(k, (a = [])); a.push(b);
        }
    }
  }
  // the deck (or its ramps) under (x, z): height, or null. base: the trail/ground height at (x, z).
  at(x, z, base) {
    const a = this.grid.get(ck(Math.floor(x / BRIDGE.CELL), Math.floor(z / BRIDGE.CELL)));
    if (!a) return null;
    let best = null;
    for (const b of a) {
      if (b.ya == null) continue;
      const { t, s } = local(b, x, z);
      if (Math.abs(s) > b.hw) continue;
      let y;
      if (t >= 0 && t <= 1) y = deckY(b, t);
      else {
        const d = (t < 0 ? -t : t - 1) * b.L;
        if (d > BRIDGE.RAMP) continue;
        const e = t < 0 ? b.ya : b.yb, k = d / BRIDGE.RAMP;
        y = e + (base - e) * k * k * (3 - 2 * k);                   // smooth ramp down to the trail
      }
      y = Math.max(y, base);
      if (best == null || y > best) best = y;
    }
    return best;
  }
  // on a deck (not its ramps), with a little margin: trail ribbons and rocks stay off
  on(x, z, margin = 0.5) {
    const a = this.grid.get(ck(Math.floor(x / BRIDGE.CELL), Math.floor(z / BRIDGE.CELL)));
    if (a) for (const b of a) { const { t, s } = local(b, x, z); if (Math.abs(s) <= b.hw + margin && t >= -margin / b.L && t <= 1 + margin / b.L) return true; }
    return false;
  }
  // resolve what can be and build what's new, up to budget ms (resumes next call); base/ground return null
  // where not loaded. Each bridge's triangles are kept, so the one mesh is only re-joined, never re-made.
  build(base, ground, budget = Infinity) {
    if (!this.dirty) return;
    const t0 = performance.now();
    let pending = 0, added = false, out = false;
    for (const b of this.list) {
      if (b.geo) continue;
      if (out || (b.ya == null && !resolveBridge(b, base, ground))) { pending++; continue; }
      const pos = [], col = []; bridgeMesh(b, ground, pos, col, base); b.geo = { pos, col, nrm: flatNormals(pos) }; added = true;
      if (performance.now() - t0 > budget) out = true;
    }
    if (added) this.joinLater = true;
    if (!out && this.joinLater) { this.joinLater = false; this.join(); }   // join once this pass is all done
    this.pending = pending; this.dirty = out;                      // out of time: carry on next call; else wait for touch()
  }
  // more ground came in: try the waiting bridges again
  touch() { if (this.pending > 0) this.dirty = true; }
  join() {
    let n = 0; for (const b of this.list) if (b.geo) n += b.geo.pos.length;
    const P = new Float32Array(n), C = new Float32Array(n), N = new Float32Array(n);
    let o = 0; for (const b of this.list) if (b.geo) { P.set(b.geo.pos, o); C.set(b.geo.col, o); N.set(b.geo.nrm, o); o += b.geo.pos.length; }
    this.drop();
    if (!n) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(C, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    geo.computeBoundingSphere();
    this.mesh = new THREE.Mesh(geo, this.mat ||= wettenAs(new THREE.MeshLambertMaterial({ vertexColors: true }), 'wood'));
    this.mesh.name = 'bridges'; this.mesh.castShadow = true; this.mesh.receiveShadow = true;
    this.root.add(this.mesh);
  }
  drop() { if (this.mesh) { this.root.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh = null; } }
  dispose() { this.drop(); if (this.mat) this.mat.dispose(); }
}

// per-vertex normals of flat triangles (each triangle's own face normal)
export function flatNormals(pos) {
  const n = new Float32Array(pos.length);
  for (let k = 0; k < pos.length; k += 9) {
    const ax = pos[k + 3] - pos[k], ay = pos[k + 4] - pos[k + 1], az = pos[k + 5] - pos[k + 2];
    const bx = pos[k + 6] - pos[k], by = pos[k + 7] - pos[k + 1], bz = pos[k + 8] - pos[k + 2];
    let x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx; const L = Math.hypot(x, y, z) || 1; x /= L; y /= L; z /= L;
    for (let j = 0; j < 9; j += 3) { n[k + j] = x; n[k + j + 1] = y; n[k + j + 2] = z; }
  }
  return n;
}

// A box: centre (x, y, z), u = unit direction along (x, z), half sizes along u, across, up. Outward faces;
// faces: bit mask of which to keep (1 bottom, 2 top, 4 back, 8 front, 16 and 32 the sides).
export const TOP_EDGES = 2 | 4 | 8;      // planks: the top and the two edges you see riding up to them
export function box(pos, col, c, x, y, z, ux, uz, hl, hw, hh, shade = 1, faces = 63, grade = 0) {
  const vx = -uz, vz = ux, P = [];
  for (const sy of [-1, 1]) for (const sv of [-1, 1]) for (const su of [-1, 1]) P.push([x + ux * hl * su + vx * hw * sv, y + hh * sy + hl * su * grade, z + uz * hl * su + vz * hw * sv]);
  // corners: index = (sy>0)*4 + (sv>0)*2 + (su>0); faces wound counter-clockwise from outside
  const F = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]];
  const L = [0.55, 1, 0.8, 0.8, 0.7, 0.9];
  F.forEach((q, i) => {
    if (!(faces >> i & 1)) return;
    for (const k of [q[0], q[1], q[2], q[0], q[2], q[3]]) pos.push(...P[k]);
    for (let j = 0; j < 6; j++) col.push(c.r * shade * L[i], c.g * shade * L[i], c.b * shade * L[i]);
  });
}

const WOOD = new THREE.Color('#8a6a4a'), BEAM = new THREE.Color('#4f3a28'), RAIL = new THREE.Color('#7a5a3e'), STONE = new THREE.Color('#8c8a84');
// beams and rails follow the deck in 1 m pieces when it arches, in one piece when it's straight
export const pieces = (b) => (b.arch > 0.01 ? Math.max(2, Math.ceil(b.L / 1)) : 1);
const rnd = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
export function bridgeMesh(b, ground, pos, col, base = ground) {
  const ux = (b.x1 - b.x0) / b.L, uz = (b.z1 - b.z0) / b.L, vx = -uz, vz = ux;
  const P = (t, s) => [b.x0 + ux * t * b.L + vx * s, b.z0 + uz * t * b.L + vz * s];
  // planks across the deck, each its own shade, gaps between them
  const step = BRIDGE.PLANK + BRIDGE.GAP, n = Math.max(1, Math.floor(b.L / step));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, [x, z] = P(t, 0);
    box(pos, col, WOOD, x, deckY(b, t) - 0.025, z, ux, uz, BRIDGE.PLANK / 2, b.hw, 0.025, 0.8 + 0.35 * rnd(i + b.cx), TOP_EDGES, deckGrade(b, t));
  }
  // approach ramps: boards from the trail up to the deck, the same curve the wheels follow (Bridges.at)
  for (const end of [0, 1]) {
    const e = end ? b.yb : b.ya, r = Math.max(2, Math.round(BRIDGE.RAMP / step));
    for (let i = 0; i < r; i++) {
      const d = (i + 0.5) / r * BRIDGE.RAMP, t = end ? 1 + d / b.L : -d / b.L, [x, z] = P(t, 0);
      const at = (d) => { const [x, z] = P(end ? 1 + d / b.L : -d / b.L, 0), g = base(x, z) ?? e - BRIDGE.DECK, k = d / BRIDGE.RAMP; return Math.max(g, e + (g - e) * k * k * (3 - 2 * k)); };
      const y = at(d), up = (at(d + 0.05) - at(d - 0.05)) / 0.1 * (end ? 1 : -1);
      box(pos, col, WOOD, x, y - 0.025, z, ux, uz, BRIDGE.RAMP / r / 2 - BRIDGE.GAP / 2, b.hw - 0.1, 0.025, 0.7 + 0.3 * rnd(i * 7 + end + b.cx), TOP_EDGES, up);
    }
  }
  // stringers under the planks, following the deck (and its arch)
  const m = pieces(b);
  for (let i = 0; i < m; i++) {
    const t = (i + 0.5) / m;
    for (const s of [-(b.hw - 0.25), b.hw - 0.25]) { const [x, z] = P(t, s); box(pos, col, BEAM, x, deckY(b, t) - 0.05 - 0.14, z, ux, uz, b.L / m / 2 + 0.01, 0.08, 0.14, 1, 63, deckGrade(b, t)); }
  }
  // stone abutments at the banks, down into the ground
  for (const t of [0.04, 0.96]) {
    const [x, z] = P(t, 0), g = ground(x, z) ?? deckY(b, t) - 0.6, top = deckY(b, t) - 0.33, bot = Math.min(g, top) - 0.4;
    box(pos, col, STONE, x, (top + bot) / 2, z, ux, uz, 0.35, b.hw + 0.12, Math.max(0.05, (top - bot) / 2), 0.9 + 0.2 * rnd(b.cz + t));
  }
  if (b.L >= BRIDGE.RAIL_LEN || b.river) {
    // handrails: posts every ~1.5 m, a top rail and a mid rail, both sides
    const k = Math.max(2, Math.round(b.L / 1.5));
    for (const s of [-b.hw + 0.05, b.hw - 0.05]) {
      for (let i = 0; i <= k; i++) { const t = i / k, [x, z] = P(t, s); box(pos, col, BEAM, x, deckY(b, t) + 0.5, z, ux, uz, 0.05, 0.05, 0.5); }
      for (let i = 0; i < m; i++) {
        const t = (i + 0.5) / m, [x, z] = P(t, s);
        for (const hgt of [0.97, 0.5]) box(pos, col, RAIL, x, deckY(b, t) + hgt, z, ux, uz, b.L / m / 2 + 0.01, 0.04, 0.035, 1, 63, deckGrade(b, t));
      }
    }
  } else {
    // wheel guards: a low log along each edge
    for (let i = 0; i < m; i++) {
      const t = (i + 0.5) / m;
      for (const s of [-b.hw + 0.07, b.hw - 0.07]) { const [x, z] = P(t, s); box(pos, col, RAIL, x, deckY(b, t) + 0.06, z, ux, uz, b.L / m / 2 + 0.01, 0.07, 0.06, 1, 63, deckGrade(b, t)); }
    }
  }
}
