// Roads around the bike parks from OpenStreetMap (OpenFreeMap z14 `transportation` layer, loaded with the water
// and buildings): highways, village streets, service roads and parking aisles as ribbons draped on the ground,
// asphalt or gravel by their surface tag, with edge and centre lines on the bigger ones. Road bridges run straight
// between their ends instead of dipping into the valley; tunnels stay underground. Tracks and paths are trails,
// not roads. Riding on a road rolls fast and smooth (surface()). Built in 512 m chunks, a slice per frame;
// chunks past DRAW from the rider are hidden (beyond that the imagery shows roads well enough).
// The geometry helpers are pure (tested); Roads wires them to three.js.
import { SLENDER, slender } from './slender.js';
import { partOf } from './matter.js';
import * as THREE from '../vendor/three.module.min.js';
import { wettenAs, PUDDLE_PARS, ROAD_POOL_GLSL, POOL_NORMAL, POOL_MIRROR, ROAD_POOL, roadPool } from './rain.js';
import { FLUID_U, FLUID_PARS } from './stir.js';
import { pxToLat, pxToLon } from './geo.js';
import { clipLine } from './water.js';
import { SOIL_U, ofSoil } from './soil.js';
import { TAR } from './tarpaint.js';
import { SNOW, SNOW_ROAD, SNOW_WHITE } from './winter.js';

export const ROAD = {
  WIDTH: { motorway: 14, trunk: 11, primary: 9, secondary: 8, tertiary: 7, minor: 5.5, service: 3.5 },
  AISLE: 5.5, BAY: 4.9, STALL: 2.55,   // m: a parking aisle's lane (service=parking_aisle), and on both sides of it the bays, so deep and so wide
  LIFT: 0.1,             // m above the ground
  STEP: 3,               // m between height samples along a road
  SELF: 6,               // a road this much more than its width further along is another road to itself
  VERGE: 0.5,            // m of loose stones beyond the tarmac, thinning into the ground
  RANK: 0.004,           // m a metre of width: where roads cross, the wider lies on top
  JOIN: 1, TURN: 1.4,    // m apart and radians of turn at which two ends are still one road going on
  CUT: 2.6,              // how far back a hard corner is cut
  PIECE: 260,            // m: long roads are built in pieces about this long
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
    const lot = t.service === 'parking_aisle', w = lot ? ROAD.AISLE + 2 * ROAD.BAY : t.ramp === 1 ? Math.min(ROAD.WIDTH[cls], 5) : ROAD.WIDTH[cls];
    const paved = t.surface !== 'unpaved';                          // most roads are paved; OMT says 'unpaved' when not
    for (const g of f.geom) for (const run of clipLine(g, E)) out.push({ cls, w, lot, paved, bridge: t.brunnel === 'bridge', lined: ROAD.LINED.has(cls) && t.ramp !== 1, pts: run.map(loc) });
  }
  return out;
}

// The mapped lines as they are drawn: pieces cut at the map tiles' edges joined up again, corners between straight bits
// turned into bends, and long roads cut into lengths (PIECE) so they can be hidden by the piece. Pieces of one road share
// `id`; pre / post are the points beyond their ends, s0 the metres before them.
const turnOf = (a, b, c) => { const ux = b[0] - a[0], uz = b[1] - a[1], vx = c[0] - b[0], vz = c[1] - b[1]; return Math.abs(Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz)); };
const same = (r) => [r.cls, r.w, r.paved, r.bridge, r.lined].join();
export function joinRoads(list) {
  const out = list.map((r) => ({ ...r, pts: r.pts.slice() })), G = 2, ends = new Map(), dead = new Set();
  const key = (p) => Math.floor(p[0] / G) * 73856093 ^ Math.floor(p[1] / G) * 19349663;
  const put = (r, e) => { const p = e ? r.pts[r.pts.length - 1] : r.pts[0], k = key(p); let a = ends.get(k); if (!a) ends.set(k, (a = [])); a.push([r, e, p]); };
  for (const r of out) { put(r, 0); put(r, 1); }
  const at = (p) => { const o = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const x of ends.get(key([p[0] + i * G, p[1] + j * G])) || []) if (Math.hypot(x[2][0] - p[0], x[2][1] - p[1]) < ROAD.JOIN && !o.includes(x)) o.push(x); return o; };
  // going out of r by its end e into another: how hard the turn is, and the one that goes straightest on
  const two = (r, e) => (e ? r.pts.slice(-2) : [r.pts[1], r.pts[0]]);
  const on = (x) => {
    let best = null, t = ROAD.TURN; const [a, b] = two(x[0], x[1]);
    for (const y of at(x[2])) { if (dead.has(y[0]) || y[0] === x[0] || same(y[0]) !== same(x[0])) continue; const v = turnOf(a, b, two(y[0], y[1])[0].map((c, i) => c - y[2][i] + b[i])); if (v < t) { t = v; best = y; } }
    return best;
  };
  const take = (x) => { const a = ends.get(key(x[2])); a.splice(a.indexOf(x), 1); };
  for (const r of out) for (let go = true; go && !dead.has(r);) {
    go = false;
    for (const e of [1, 0]) {
      const p = e ? r.pts[r.pts.length - 1] : r.pts[0], me = at(p).find((x) => x[0] === r && x[1] === e), y = me && on(me);
      if (!y || on(y) !== me) continue;   // each has to be the other's way on: a side road isn't
      const [o, oe] = y, more = oe === e ? o.pts.slice().reverse() : o.pts, [A, B] = e ? [r.pts, more] : [more, r.pts], j = A[A.length - 1], k = B[0];
      take(me); take(y); dead.add(o);
      r.pts = [...A.slice(0, -1), [(j[0] + k[0]) / 2, (j[1] + k[1]) / 2], ...B.slice(1)];
      // the other's far end is this road's end now
      const far = at(e ? r.pts[r.pts.length - 1] : r.pts[0]).find((x) => x[0] === o); if (far) { far[0] = r; far[1] = e; }
      go = true;
    }
  }
  return out.filter((r) => !dead.has(r));
}
export function bendRoad(pts) {
  let P = [pts[0]]; for (const p of pts) if (Math.hypot(p[0] - P[P.length - 1][0], p[1] - P[P.length - 1][1]) > 0.05) P.push(p);
  if (P.length < 3) return P;
  const d = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]), Q = [P[0]];
  // a hard corner is cut first, a little way back on both sides
  for (let i = 1; i < P.length - 1; i++) {
    const [a, b, c] = [P[i - 1], P[i], P[i + 1]], t = turnOf(a, b, c);
    if (t < 0.3) { Q.push(b); continue; }
    const la = d(a, b), lc = d(b, c), k = Math.min(la * 0.45, lc * 0.45, ROAD.CUT / Math.sin(t / 2));
    Q.push([b[0] + (a[0] - b[0]) * k / la, b[1] + (a[1] - b[1]) * k / la], [b[0] + (c[0] - b[0]) * k / lc, b[1] + (c[1] - b[1]) * k / lc]);
  }
  Q.push(P[P.length - 1]); P = Q;
  // then a smooth curve through every point, straight where the road is
  const n = P.length, T = P.map((p, i) => {
    const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], la = i ? d(a, p) : 1, lb = i < n - 1 ? d(p, b) : 1;
    const x = (i ? (p[0] - a[0]) / la : 0) + (i < n - 1 ? (b[0] - p[0]) / lb : 0), z = (i ? (p[1] - a[1]) / la : 0) + (i < n - 1 ? (b[1] - p[1]) / lb : 0), L = Math.hypot(x, z) || 1;
    return [x / L, z / L];
  });
  const out = [P[0]];
  for (let i = 1; i < n; i++) {
    const a = P[i - 1], b = P[i], l = d(a, b), ha = Math.min(l, i > 1 ? d(P[i - 2], a) : l) / 3, hb = Math.min(l, i < n - 1 ? d(b, P[i + 1]) : l) / 3;
    const ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, off = Math.acos(Math.min(1, T[i - 1][0] * ux + T[i - 1][1] * uz)) + Math.acos(Math.min(1, T[i][0] * ux + T[i][1] * uz));
    const m = Math.max(1, Math.min(Math.ceil(l / 1.5), Math.ceil(off / 0.1)));
    for (let k = 1; k < m; k++) {
      const t = k / m, w = 1 - t, c0 = w * w * w, c1 = 3 * w * w * t, c2 = 3 * w * t * t, c3 = t * t * t;
      out.push([0, 1].map((c) => c0 * a[c] + c1 * (a[c] + T[i - 1][c] * ha) + c2 * (b[c] - T[i][c] * hb) + c3 * b[c]));
    }
    out.push(b);
  }
  return out;
}
export function cutRoad(r, id) {
  const out = [], P = r.pts; let s = 0, s0 = 0, cur = [P[0]], len = 0, pre;
  for (let i = 1; i < P.length; i++) len += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
  const n = Math.max(1, Math.round(len / ROAD.PIECE)), L = len / n;
  for (let i = 1; i < P.length; i++) {
    let a = P[i - 1]; const b = P[i];
    for (;;) {
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]), left = s0 + L - s;
      if (out.length === n - 1 || d < left + 0.5) { cur.push(b); s += d; break; }
      const m = [a[0] + (b[0] - a[0]) * left / d, a[1] + (b[1] - a[1]) * left / d]; cur.push(m); s += left;
      out.push({ ...r, id, pts: cur, s0, pre, post: b }); s0 = s; cur = [m]; pre = P[i - 1]; a = m;
    }
  }
  out.push({ ...r, id, pts: cur, s0, pre });
  return out;
}
// how old each road's tarmac looks, 0 fresh .. 1 grey, always the same for the same road; big roads are kept better
const ageOf = (r) => { const v = Math.sin(Math.round(r.pts[0][0]) * 12.9898 + Math.round(r.pts[0][1]) * 78.233) * 43758.5453, h = v - Math.floor(v); return r.lined ? 0.1 + 0.6 * h : 0.25 + 0.75 * h; };
export const layRoads = (list) => joinRoads(list).filter((r) => r.pts.some((p) => Math.hypot(p[0] - r.pts[0][0], p[1] - r.pts[0][1]) > 0.5)).flatMap((r, id) => cutRoad({ ...r, age: ageOf(r), pts: bendRoad(r.pts) }, id));

// Ribbon points for one road: per point the left/right edge (mitred at bends), the distance along it.
export function roadEdges(r) {
  const P = r.pts, n = P.length, hw = r.w / 2, out = [];
  let s = r.s0 || 0;
  for (let i = 0; i < n; i++) {
    if (i) s += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
    const a = i ? P[i - 1] : r.pre, b = i < n - 1 ? P[i + 1] : r.post, c = P[i];
    // unit normals of the segments either side; mitre = their average, lengthened to keep the width (capped)
    const nrm = (p, q) => { const dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz) || 1; return [-dz / L, dx / L]; };
    const n1 = a ? nrm(a, c) : nrm(c, b), n2 = b ? nrm(c, b) : n1;
    let mx = n1[0] + n2[0], mz = n1[1] + n2[1]; const ml = Math.hypot(mx, mz) || 1; mx /= ml; mz /= ml;
    const k = Math.min(2, 1 / Math.max(0.5, mx * n1[0] + mz * n1[1]));
    out.push({ x: c[0], z: c[1], lx: c[0] + mx * hw * k, lz: c[1] + mz * hw * k, rx: c[0] - mx * hw * k, rz: c[1] - mz * hw * k, s });
  }
  return out;
}

// One road's strip into g { pos, nor, rd, look, idx }, reaching VERGE past the tarmac on both sides, with a round end where
// the road ends. Per vertex rd = metres from the centre line, metres along, half width, flags (1 = painted lines, 2 = gravel);
// look = 0..255: how far inside another road (no edge or verge there), dirt off a trail, age.
// ground(x, z) -> height or null; near = { open(x, z, r, s), dirt(x, z) } -> 0..1. Returns false (nothing added) if some ground
// isn't in.
// side: from the middle of the strip to that edge (src/slender.js), and 1. Elsewhere 0, 0, 0 and the metres off the centre line
// again, signed: round an end rd says the same all along the rim, and the tarmac's grain would be smeared and mirrored there
export const roadGeo = () => ({ pos: [], nor: [], rd: [], look: [], side: [], idx: [] });
export function roadMesh(r, ground, g, near = null) {
  const E = roadEdges(r), hw = r.w / 2, V = ROAD.VERGE, k = (hw + V) / hw, flags = (r.lined ? 1 : 0) | (r.paved ? 0 : 2), s0 = E[0].s, len = E[E.length - 1].s - s0;
  // bridges: straight between the heights at their two ends
  let ya = null, yb = null;
  if (r.bridge) { ya = ground(E[0].x, E[0].z); yb = ground(E[E.length - 1].x, E[E.length - 1].z); if (ya == null || yb == null) return false; }
  const H = (x, z, s) => (r.bridge ? ya + (yb - ya) * (len ? (s - s0) / len : 0) : ground(x, z));
  // the wider road lies a hair over the narrower where they cross
  const lift = ROAD.LIFT + (r.bridge ? 0.3 : 0) + (r.rank || 0), S = [];
  const across = (e) => ({ s: e.s, x: e.x, z: e.z, lx: e.x + (e.lx - e.x) * k, lz: e.z + (e.lz - e.z) * k, rx: e.x + (e.rx - e.x) * k, rz: e.z + (e.rz - e.z) * k });
  let a = across(E[0]); S.push(a);
  for (let i = 1; i < E.length; i++) {
    const b = across(E[i]), m = Math.max(1, Math.ceil((b.s - a.s) / ROAD.STEP));
    for (let j = 1; j <= m; j++) { const t = j / m, o = {}; for (const q in a) o[q] = a[q] + (b[q] - a[q]) * t; S.push(o); }
    a = b;
  }
  for (const p of S) { p.l = H(p.lx, p.lz, p.s); p.r = H(p.rx, p.rz, p.s); if (p.l == null || p.r == null) return false; }
  const age = Math.round((r.age || 0) * 255), byte = (v) => Math.round(Math.min(1, Math.max(0, v)) * 255), n0 = g.pos.length / 3;
  const put = (x, y, z, lat, s, n, f, h = null, off = lat) => {
    if (h) g.side.push(...h, 1); else g.side.push(0, 0, 0, off);
    g.pos.push(x, y + lift, z); g.nor.push(...n); g.rd.push(lat, s, hw, f);
    // the edge asks a step inside its own tarmac, so two roads side by side don't lose theirs
    g.look.push(near && !r.bridge ? byte(near.open(x, z, r, s)) : 0, near && r.paved && !r.bridge ? byte(near.dirt(x, z)) : 0, age, r.lot && r.paved ? 255 : 0);
  };
  const N = S.map((p, i) => {   // the lie of the strip there: along it x across it
    const u = S[Math.max(0, i - 1)], v = S[Math.min(S.length - 1, i + 1)], ax = v.x - u.x, az = v.z - u.z, ay = (v.l + v.r - u.l - u.r) / 2, bx = p.lx - p.rx, bz = p.lz - p.rz, by = p.l - p.r;
    let x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx; const L = (Math.hypot(x, y, z) || 1) * (y < 0 ? -1 : 1); return [x / L, y / L, z / L];
  });
  const mid = r.lot ? [0.5, 0, -0.5] : [];   // (a car park is wide: it follows the ground across too)
  S.forEach((p, i) => {
    const h = [(p.lx - p.rx) / 2, (p.l - p.r) / 2, (p.lz - p.rz) / 2];
    put(p.lx, p.l, p.lz, hw + V, p.s, N[i], flags, h);
    for (const q of mid) { const x = p.x + (p.lx - p.x) * q, z = p.z + (p.lz - p.z) * q, y = ground(x, z); put(x, y == null ? (p.l + p.r) / 2 : y, z, (hw + V) * q, p.s, N[i], flags); }
    put(p.rx, p.r, p.rz, -hw - V, p.s, N[i], flags, h.map((v) => -v));
    if (i) for (let c = 0, m = mid.length + 2; c < m - 1; c++) { const o = n0 + i * m + c; g.idx.push(o - m, o, o - m + 1, o - m + 1, o, o + 1); }
  });
  // round ends (they also close the gap where two roads meet at an angle)
  for (const e of [0, 1]) {
    if (r.bridge || (e ? r.post : r.pre)) continue;
    const p = S[e ? S.length - 1 : 0], n = N[e ? S.length - 1 : 0], q = S[e ? S.length - 2 : 1], L = Math.hypot(p.x - q.x, p.z - q.z) || 1, ux = (p.x - q.x) / L, uz = (p.z - q.z) / L, R = hw + V, o = g.pos.length / 3, K = 6;
    const y = (x, z) => (p.l + p.r) / 2 - (n[0] * (x - p.x) + n[2] * (z - p.z)) / n[1];
    put(p.x, y(p.x, p.z), p.z, 0, p.s, n, flags & 2);
    for (let j = 0; j <= K; j++) {
      const t = (j / K) * Math.PI, c = Math.cos(t) * R, d = Math.sin(t) * R, x = p.x - uz * c + ux * d, z = p.z + ux * c + uz * d, h = ground(x, z);
      put(x, h == null ? y(x, z) : h, z, R, p.s + (e ? d : -d), n, flags & 2, null, e ? c : -c);
      if (j) g.idx.push(o, o + j, o + j + 1);
    }
  }
  return true;
}

// Which road (if any) is under (x, z)? Grid of segments.
export class RoadIndex {
  constructor(roads, cell = 32) {
    this.cell = cell; this.map = new Map();
    for (const r of roads) this.add(r);
  }
  add(r) {
    const { cell } = this; for (let i = 1, s = r.s0 || 0; i < r.pts.length; i++) {
      const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i], l = Math.hypot(bx - ax, bz - az), seg = { ax, az, bx, bz, r, s, l }, h = r.w / 2; s += l;
      for (let cx = Math.floor((Math.min(ax, bx) - h) / cell); cx <= Math.floor((Math.max(ax, bx) + h) / cell); cx++)
        for (let cz = Math.floor((Math.min(az, bz) - h) / cell); cz <= Math.floor((Math.max(az, bz) + h) / cell); cz++) {
          const k = ck(cx, cz); let a = this.map.get(k); if (!a) this.map.set(k, (a = [])); a.push(seg);
        }
    }
  }
  // every road within margin m of (x, z)
  near(x, z, margin) {
    const out = new Set(), C = this.cell; for (let i = Math.floor((x - margin) / C); i <= Math.floor((x + margin) / C); i++) for (let j = Math.floor((z - margin) / C); j <= Math.floor((z + margin) / C); j++) for (const s of this.map.get(ck(i, j)) || []) {
      if (out.has(s.r)) continue; const dx = s.bx - s.ax, dz = s.bz - s.az, t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / (dx * dx + dz * dz || 1))), ex = x - s.ax - dx * t, ez = z - s.az - dz * t, h = s.r.w / 2 + margin; if (ex * ex + ez * ez <= h * h) out.add(s.r);
    } return [...out];
  }
  // where on a road (x, z) is: { r, s: m along it, lat: m to the left of its middle }, the widest (it lies on top) if there are more; or null
  place(x, z) {
    let best = null; for (const s of this.map.get(ck(Math.floor(x / this.cell), Math.floor(z / this.cell))) || []) {
      if (best && s.r.w < best.r.w) continue; const dx = s.bx - s.ax, dz = s.bz - s.az, L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / L2)), ex = x - s.ax - dx * t, ez = z - s.az - dz * t, d = Math.hypot(ex, ez);
      if (d <= s.r.w / 2 && !(best && s.r.w === best.r.w && d >= best.d)) best = { r: s.r, s: s.s + s.l * t, lat: (ez * dx - ex * dz) >= 0 ? d : -d, d };
    } return best;
  }
  // (skip: a road's own id, to ask about the others)
  // lane: only where one drives (not a car park's bays, not a lift's yard). s: how far along itself the road that asks is there; then it
  // meets itself too, where it comes back round: a road goes into a roundabout and out again as one line on the map
  at(x, z, margin = 0, skip = -1, lane = false, s0 = null) {
    const a = this.map.get(ck(Math.floor(x / this.cell), Math.floor(z / this.cell)));
    if (a) for (const s of a) {
      if (s.r.id === skip && s0 === null || lane && s.r.yard) continue;
      const dx = s.bx - s.ax, dz = s.bz - s.az, L2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / L2)); if (s.r.id === skip && Math.abs(s.s + s.l * t - s0) < s.r.w + ROAD.SELF) continue;
      const ex = x - s.ax - dx * t, ez = z - s.az - dz * t, h = (lane && s.r.lot ? ROAD.AISLE : s.r.w) / 2 + margin;
      if (ex * ex + ez * ez <= h * h) return s.r;
    }
    return null;
  }
}

// The painted tarmac (src/tarpaint.js), plain until the tile worker has painted it, once there is a road to put it on.
let tar = null, asked = false;
export function tarTexture() {
  if (tar) return tar;
  const N = TAR.SIZE, plain = new Uint8Array(N * N * 4); for (let i = 0; i < plain.length; i += 4) plain[i] = plain[i + 2] = 128;
  tar = new THREE.DataTexture(plain, N, N);
  tar.wrapS = tar.wrapT = THREE.RepeatWrapping; tar.magFilter = THREE.LinearFilter; tar.minFilter = THREE.LinearMipmapLinearFilter;
  tar.generateMipmaps = true; tar.anisotropy = 4; tar.colorSpace = THREE.NoColorSpace; tar.needsUpdate = true;
  return tar;
}
export function growTar(loader) {
  if (asked) return; asked = true;   // (urgent: it goes to the worker at once instead of after every photo, 10 s into a ride through a village)
  loader.request({ kind: 'tar', urgent: true }).then((r) => { if (r.ok) { const t = tarTexture(); t.image.data = r.px; t.needsUpdate = true; } else asked = false; });
}
// Centre lines are yellow all over the Americas and white nearly everywhere else.
export const yellowLines = (lon) => lon < -30 && lon > -170;

// Lambert with painted asphalt or gravel. Asphalt: stone chips, cracks, patches and wear, each road its own age, white edge
// lines and a dashed centre line on bigger roads (yellow in the Americas, double on the widest), dirt dragged across it
// where a trail comes over. Gravel: two packed wheel tracks and grass up the middle. Both end in a ragged verge of loose
// stones that thins into the ground. (No discard: with one, a phone shades the road behind every tree too. So it writes no
// depth either, and Roads draws the narrow roads first and the bridges last.)
export const ROAD_U = { yellow: { value: 0 } };
export function roadMaterial() {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.tarMap = { value: tarTexture() }; sh.uniforms.yellowK = ROAD_U.yellow; sh.uniforms.soilK = SOIL_U;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 rd;\nattribute vec4 look;\nvarying vec4 vRd;\nvarying vec4 vLook;\nvarying vec2 vTar;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRd = rd; vLook = look; vTar = vec2(rd.y, dot(side.xyz, side.xyz) > 0.0 ? rd.x : side.w);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vRd; varying vec4 vLook; varying vec2 vTar; uniform sampler2D tarMap; uniform float yellowK; uniform vec3 soilK;\nfloat tPud = 0.0;' + PUDDLE_PARS)
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        float lat = vRd.x, s = vRd.y, hw = vRd.z, fl = floor(vRd.w + 0.5), fw = max(fwidth(lat), 1e-3);   // (flags arrive interpolated: round them)
        // far off, where a pixel is about as wide as the road, all of it is road: whether it lands on the verge is luck, and dashes
        float thin = smoothstep(hw * 0.35, hw * 0.8, fw), a = mix(abs(lat), min(abs(lat), hw * 0.5), thin);
        float gravel = step(2.0, fl), lined = mod(fl, 2.0), open = vLook.x, age = vLook.z;
        vec4 t = texture2D(tarMap, vTar * (gravel > 0.5 ? ${(1 / TAR.GRAVEL).toFixed(4)} : ${(1 / TAR.M).toFixed(4)})), w = texture2D(tarMap, (vTar + vec2(0.0, age * 97.0)) * ${(1 / (TAR.M * TAR.FAR)).toFixed(4)});
        float chip = t.r - 0.5, wear = w.b - 0.5;
        // where the tarmac ends: a crumbled line, straighter on the big roads
        float past = a - hw + (0.1 + wear * 0.9 + chip * 0.35) * (1.0 - 0.75 * lined) + gravel * 0.12;
        float old = smoothstep(0.15, 0.6, age);
        vec3 c = mix(vec3(0.085, 0.086, 0.092), vec3(0.24, 0.235, 0.225), clamp(age + wear * 0.5, 0.0, 1.0));
        c = mix(c, vec3(0.095, 0.095, 0.1), w.a * old * 0.7);
        // tyres polish two bands in each lane, oil drips between them
        float lane = hw > 2.4 ? abs(a - hw * 0.5) : a, band = 1.0 - smoothstep(0.25, 0.6, abs(lane - 0.75));
        matWorn = band; c *= (1.0 + chip * 0.8) * (1.0 + 0.13 * band - 0.13 * (1.0 - smoothstep(0.1, 0.5, lane))) * (1.0 + 0.16 * (w.r - 0.5) * (0.4 + old));
        c = mix(c, vec3(0.27, 0.235, 0.19) * (1.0 + chip), 0.42 * smoothstep(-0.75, -0.05, past + wear * 0.5) * (1.0 - open));   // blotched with age, and dusty where no wheel sweeps it
        c *= 1.0 - 0.36 * mix(smoothstep(${TAR.CRACK[0]}, ${TAR.CRACK[1]}, w.g + chip * 0.1), w.g * w.g * 0.9, smoothstep(0.015, 0.06, fw)) * old;   // (close up a crack is a thin line, not a smudge)
        // paint, chipped where the road is worn
        if (lined > 0.5) {
          float two = yellowK * step(3.9, hw), mid = abs(a - 0.13 * two), cover = clamp(0.15 / (fw * 2.5), 0.0, 1.0);   // far away a 15 cm line is under a pixel: fade it to its coverage instead of sparkling
          float edge = smoothstep(hw - 0.42 - fw, hw - 0.42, a) * (1.0 - smoothstep(hw - 0.27, hw - 0.27 + fw, a));
          float dash = max(two, step(fract(s / 12.0), 0.45)) * (1.0 - smoothstep(0.06, 0.06 + fw, mid));
          float worn = 0.92 - 0.75 * smoothstep(0.42, 0.75, t.r + wear * 0.6 * age + age * 0.12);
          c = mix(c, mix(vec3(0.74, 0.73, 0.69), vec3(0.72, 0.42, 0.045), yellowK * step(a, hw * 0.5)), max(edge, dash) * cover * worn * (1.0 - open));
        }
        // a car park: the lines between its bays
        if (vLook.w > 0.5) {
          float q = abs(fract(s * ${(1 / ROAD.STALL).toFixed(5)}) - 0.5) * ${ROAD.STALL.toFixed(2)}, fs = max(fwidth(s), 1e-3), line = smoothstep(${(ROAD.STALL / 2 - 0.05).toFixed(3)} - fs, ${(ROAD.STALL / 2 - 0.05).toFixed(3)}, q) * clamp(0.1 / (fs * 1.5), 0.0, 1.0);
          line *= smoothstep(${(ROAD.AISLE / 2).toFixed(2)}, ${(ROAD.AISLE / 2).toFixed(2)} + fw, a) * (1.0 - smoothstep(hw - 0.15, hw - 0.15 + fw, a));
          c = mix(c, vec3(0.72, 0.71, 0.67), line * (0.85 - 0.7 * smoothstep(0.42, 0.75, t.r + wear * 0.6 * age + age * 0.12)) * (1.0 - open));
        }
        // loose stones, a little of the ground's own colour in them
        vec3 soil = ${ofSoil(0.152, 0.85)};
        vec3 stone = mix(vec3(0.27, 0.245, 0.205), ${ofSoil(0.202, 0.55)}, 0.45) * (1.0 + chip * 1.7) * (0.92 + wear * 0.6);
        // a gravel road: packed pale where wheels go, grass and weeds up the middle of the narrow ones
        float rut = 1.0 - smoothstep(0.25, 0.7, abs(a - 0.8));
        vec3 grav = stone * (1.35 + 0.25 * rut);
        grav = mix(grav, vec3(0.13, 0.16, 0.055) * (1.0 + chip * 2.0), (1.0 - smoothstep(0.1, 0.5, a - chip * 0.5)) * step(hw, 2.0) * smoothstep(-0.25, 0.1, wear) * 0.7);
        // mud and stones dragged over from a trail
        float mud = smoothstep(0.5, 0.95, vLook.y + (wear + chip * 0.5) * 0.7) * 0.8;
        c = mix(c, soil * (1.0 + chip), mud);
        c = mix(c, grav, gravel);
        float verge = smoothstep(-0.05 - fw, 0.05 + fw, past) * (1.0 - open);
        diffuseColor.rgb = mix(c, mix(stone, soil * (1.0 + chip), smoothstep(0.55, 0.9, vLook.y)), verge);
        diffuseColor.a *= 1.0 - smoothstep(0.08, 0.42, past + chip * 0.5);
        diffuseColor.a *= 1.0 - thin * smoothstep(0.55, 1.2, abs(lat) / (hw + ${ROAD.VERGE.toFixed(2)}));   // a soft edge, or a thin line is a staircase${ROAD_POOL_GLSL}${SNOW_ROAD(ROAD.AISLE)}
      }`)
      // the plough keeps to the tarmac: on gravel the snow lies, packed hard, with bare patches where wheels go
      .replace('#include <alphamap_fragment>', `#include <alphamap_fragment>
      if (wetP.w > 0.0 && vRd.w > 1.5) {
        float lie = texture2D(tarMap, vTar * 0.043).b, grit = texture2D(tarMap, vTar * 0.4).r, wheels = 1.0 - smoothstep(0.3, 0.8, abs(abs(vRd.x) - 0.8));
        diffuseColor.rgb = mix(diffuseColor.rgb, ${SNOW_WHITE} * ${SNOW.PACKED.toFixed(3)} * (0.8 + 0.3 * grit), wetP.w * smoothstep(0.24, 0.5, lie + (grit - 0.5) * 0.3 - 0.16 * wheels) * 0.94);
      }`);
    Object.assign(sh.uniforms, FLUID_U);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>' + FLUID_PARS).replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>' + POOL_NORMAL('vTar', true)).replace('#include <opaque_fragment>', POOL_MIRROR('0.45') + '\n  #include <opaque_fragment>');
    slender(sh, SLENDER.ROAD);
  };
  m.customProgramCacheKey = () => 'dl-road-13';
  return wettenAs(m, 'asphalt', 0, 'asphalt', `if (vRd.w > 1.5) ${partOf('soil', '1.0')} matR -= 0.14 * matWorn;`);   // rain: wet asphalt darkens and mirrors the sky
}

export class Roads {
  constructor(root) {
    this.dirtAt = null;   // (x, z) -> 0..1: a trail's dirt there (set by the world)
    this.root = root; this.list = []; this.yards = new Map(); this.chunks = new Map(); this.queue = []; this.index = null; this.count = 0; this.pending = 0;
    this.mat = roadMaterial();
  }
  // list: roadsFromTile's
  set(mapped) {
    this.clear();
    const list = layRoads(mapped); for (const r of list) r.rank = r.w * ROAD.RANK;
    this.list = list; this.index = new RoadIndex(list);
    for (const r of list) this.lay(r); for (const c of this.chunks.values()) this.again(c);
    this.pending = list.length; for (const y of this.yards.values()) this.yard(null, y);
  }
  lay(r) {
    const m = r.pts[Math.floor(r.pts.length / 2)], k = Math.floor(m[0] / ROAD.CHUNK) + ',' + Math.floor(m[1] / ROAD.CHUNK);
    let c = this.chunks.get(k); if (!c) this.chunks.set(k, (c = { rs: [], mesh: null, built: 0, pending: 0, queued: false, x: (Math.floor(m[0] / ROAD.CHUNK) + 0.5) * ROAD.CHUNK, z: (Math.floor(m[1] / ROAD.CHUNK) + 0.5) * ROAD.CHUNK }));
    c.rs.push(r); return c;
  }
  again(c) { c.work = null; c.rs.sort((a, b) => a.bridge - b.bridge || !!b.yard - !!a.yard || a.w - b.w); if (!c.queued) { c.queued = true; this.queue.push(c); } }
  // gravel that is not on the map (src/base.js: the yard at the foot of a lift), under every road that is. Kept when the map comes again
  yard(id, roads) {
    if (id != null) { if (this.yards.has(id)) return; this.yards.set(id, roads); }
    const list = layRoads(roads); let n = this.list.reduce((a, r) => Math.max(a, r.id), -1); this.index ||= new RoadIndex([]);
    for (const r of list) { r.id = ++n; r.rank = 0; r.yard = true; this.list.push(r); this.index.add(r); this.again(this.lay(r)); } this.pending += list.length;
  }
  get dirty() { return this.queue.length > 0; }
  on(x, z, margin = 0) { return !!this.index && !!this.index.at(x, z, margin); }
  // on a road of the map's own (the yards come and go with what has been laid out)
  mapped(x, z, margin = 0) { const r = this.index && this.index.at(x, z, margin); return r && !r.yard ? r : null; }
  at(x, z) { return this.index ? this.index.at(x, z) : null; }
  // water standing on the tarmac at (x, z), 0 .. 1, where the shader draws it (its wear read out of the painted tarmac). ny: how level it lies
  pool(x, z, ny = 1) {
    const p = this.index && this.index.place(x, z); if (!p || !p.r.paved || p.r.bridge) return 0; const T = tarTexture().image, N = T.width, k = 1 / (TAR.M * TAR.FAR), age = Math.round((p.r.age || 0) * 255) / 255;
    const u = p.s * k, v = (p.lat + age * 97) * k, i = Math.floor((u - Math.floor(u)) * N) % N, j = Math.floor((v - Math.floor(v)) * N) % N;
    return Math.min(1, Math.max(0, (roadPool(T.data[(j * N + i) * 4 + 2] / 255 - 0.5, 0, Math.abs(p.lat), p.r.w / 2, ny) - ROAD_POOL.SHORE) / 0.12));
  }
  // the trails changed: their dirt lies elsewhere now
  redo() { for (const c of this.chunks.values()) if ((c.work = null, !c.queued)) { c.queued = true; this.queue.push(c); } }
  touch() { for (const c of this.chunks.values()) if (c.pending > 0 && !c.queued) { c.queued = true; this.queue.push(c); } }
  // a slice of the building, `budget` ms of it (it goes on road by road where it stopped; a chunk's old mesh stands until then); ground(x, z) -> height or null
  build(ground, budget = Infinity) {
    const t0 = performance.now(), near = { open: (x, z, r, s) => (this.index.at(x, z, 0.1, r.id, false, s) ? 1 : 0), dirt: (x, z) => (this.dirtAt ? this.dirtAt(x, z) : 0) };
    while (this.queue.length) {
      const c = this.queue[0], w = c.work ||= { i: 0, g: roadGeo(), built: 0, pending: 0 }, { g } = w;
      while (w.i < c.rs.length) { if (roadMesh(c.rs[w.i++], ground, g, near)) w.built++; else w.pending++; if (performance.now() - t0 > budget) return; }
      this.queue.shift(); c.queued = false; c.work = null;
      if (c.mesh) { this.root.remove(c.mesh); c.mesh.geometry.dispose(); c.mesh = null; }
      if (g.idx.length) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(g.pos, 3));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(g.nor, 3));   // lit like the slope under it
        geo.setAttribute('rd', new THREE.Float32BufferAttribute(g.rd, 4));
        geo.setAttribute('side', new THREE.Float32BufferAttribute(g.side, 4));
        geo.setAttribute('look', new THREE.BufferAttribute(new Uint8Array(g.look), 4, true));
        geo.setIndex(g.idx);
        geo.computeBoundingSphere();
        c.mesh = new THREE.Mesh(geo, this.mat); c.mesh.name = 'roads'; c.mesh.receiveShadow = true; c.mesh.renderOrder = 1.1;   // over the trails (1): tarmac covers the dirt
        this.root.add(c.mesh);
      }
      c.built = w.built; c.pending = w.pending;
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
