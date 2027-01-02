// Ski lifts as they stand at a bike park: tapered towers with their crossarms and wheels, ropes that sag between them, a
// station at each end with the big wheel the rope turns round, and what hangs on the rope: chairs (some with riders),
// gondola cabins, a cable car's two big ones, or the bars of a drag lift. They go up one side, round the wheel and down the
// other. planLift is pure; Lifts draws all lifts' carriers with a handful of draw calls and moves only the ones in sight.
import * as THREE from '../vendor/three.module.min.js';
import { partOf } from './matter.js';
import { sent } from './sent.js';
import { wettenAs } from './rain.js';
import { GRAIN, isWood } from './woodgrain.js';
import { tarTexture } from './roads.js';
import { windowLight } from './scene.js';

const TINTS = ['#b3372e', '#2b5f8f', '#2f3338', '#3d7a4e', '#c98a2b', '#44525e'];
export const LIFT = {
  SETTLE: 800,   // ms after the last lift has come that the ropes are put together
  // H: rope over the ground at a tower; low: over the ground in the stations; hang: rope to the lowest part; gap: m between carriers;
  // half: rope to the middle of the line; clear: m kept under the lowest part between towers
  chair: { H: 9, low: 3.6, hang: 3.05, gap: 30, half: 2.7, clear: 2.5, v: 4.5 },
  cabin: { H: 12, low: 4.3, hang: 3.9, gap: 55, half: 2.8, clear: 3.5, v: 5 },
  car: { H: 20, low: 7.5, hang: 7, gap: 0, half: 4.2, clear: 6, v: 7 },
  drag: { H: 7, low: 3.6, hang: 3.1, gap: 18, half: 1.7, clear: 0.6, v: 3 },
  SPAN: [45, 95],     // m between towers
  SAG: 0.011,         // how deep the rope hangs, a share of the span (more on long ones)
  ROPE: 0.035,        // m, its radius
  NEAR: 85, FAR: 1400,   // m: carriers in full up to here, as a few faces up to there
  HALL: 700,          // m2: a mapped building up to this big at a lift's end is its station
  WHEELS: 130,        // m: a tower's wheels are drawn up to here
  STATION: 150,       // m: and what a station shows up close
  RIDERS: 0.45,       // share of the chairs going up that carry someone
  JOIN: 6,            // s: a friend who got on within that is caught up with, and you share their chair
  PAL: 0.6,           // share of the lift's pace that yours makes up or waits for, to stay on your friend's chair
  LOST: 40,           // m: a friend further than that from every carrier here gets one of their own
};
// with a rider on it a lift runs faster than for show: about 22 s to the top, the same in every rider's game
export const rideSpeed = (len) => Math.max(6, len / 22);
export const liftKind = (type) => (type === 'gondola' ? 'cabin' : type === 'cable_car' ? 'car' : /bar|platter|drag|rope_tow|magic/.test(type || '') ? 'drag' : 'chair');
const hash = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h ^= h >>> 15; return (h >>> 0) / 4294967296; };
const along = (pts, step) => {   // points about `step` apart, ends and mapped corners kept
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.z - a.z) / step)); for (let k = 1; k <= n; k++) out.push({ x: a.x + (b.x - a.x) * k / n, z: a.z + (b.z - a.z) * k / n }); }
  return out;
};

// One lift from its mapped line { id, type, pts, len } on ground(x, z) -> m: { kind, tint, towers: [{ x, z, g, y, dx, dz, end }],
// loop: the rope, closed: { p: [x, y, z ...], s: metres along at each point, len, up: metres of it that go up }, n carriers }.
// (dx, dz) points uphill; the rope goes up on its right-hand side.
export function planLift(l, ground) {
  const kind = liftKind(l.type), K = LIFT[kind];
  let pts = l.pts; if (ground(pts[0].x, pts[0].z) > ground(pts[pts.length - 1].x, pts[pts.length - 1].z)) pts = pts.slice().reverse();
  const at = along(pts, Math.max(LIFT.SPAN[0], Math.min(LIFT.SPAN[1], l.len / 12))), n = at.length;
  const towers = at.map((p, i) => {
    const a = at[Math.max(0, i - 1)], b = at[Math.min(n - 1, i + 1)], L = Math.hypot(b.x - a.x, b.z - a.z) || 1, g = ground(p.x, p.z), end = i === 0 || i === n - 1, dx = (b.x - a.x) / L, dz = (b.z - a.z) / L;
    // (a station on a slope stands high enough for its uphill side: all round the wheel)
    let top = g, foot = g; if (end) for (let k = 0; k < 8; k++) { const q = k * Math.PI / 4, c = Math.cos(q), s = Math.sin(q), r = K.half + 0.6, f = hall(kind) * 1.35 + 3; top = Math.max(top, ground(p.x + c * r, p.z + s * r)); foot = Math.min(foot, ground(p.x + c * f, p.z + s * f)); }
    return { x: p.x, z: p.z, g, foot, y: end ? top + K.low : g + K.H, dx, dz, end };
  });
  const sag = (d) => d * LIFT.SAG * (0.6 + d / 150);
  // a bump between two towers, under either side of the rope: they stand taller, the nearer one more, so what hangs there
  // clears it. (A station rises only 2 m, so a pass can leave a little: it goes over them again until nothing is short.)
  const most = towers.map((o) => (o.end ? o.y + 2 : o.g + K.H * 2.2));
  for (let pass = 0, short = true; pass < 8 && short; pass++) {
    short = false;
    for (let i = 1; i < n; i++) {
      const a = towers[i - 1], b = towers[i], d = Math.hypot(b.x - a.x, b.z - a.z); let ua = 0, ub = 0;
      for (let k = 1; k < 12; k++) {
        const t = k / 12, near = Math.min(1, Math.min(a.end ? t * d : 99, b.end ? (1 - t) * d : 99) / 30), y = a.y + (b.y - a.y) * t - sag(d) * 4 * t * (1 - t) - K.hang - K.clear * near; let miss = 0;
        for (const h of [K.half, -K.half]) miss = Math.max(miss, ground(a.x + (b.x - a.x) * t - b.dz * h, a.z + (b.z - a.z) * t + b.dx * h) - y);
        const w = miss / (t * t + (1 - t) * (1 - t)); ua = Math.max(ua, w * (1 - t)); ub = Math.max(ub, w * t);
      }
      for (const [o, u, m] of [[a, ua, most[i - 1]], [b, ub, most[i]]]) { const y = Math.min(o.y + u, m); if (y > o.y + 0.02) { o.y = y; short = true; } }
    }
  }
  towers.forEach((t, i) => { const a = towers[Math.max(0, i - 1)], b = towers[Math.min(n - 1, i + 1)]; t.tip = (b.y - a.y) / (Math.hypot(b.x - a.x, b.z - a.z) || 1); });   // the rope's slope there
  const p = [], side = (o, h) => [o.x - o.dz * h, o.y, o.z + o.dx * h];
  const rope = (T, h) => { for (let i = 0; i < T.length; i++) {
    const b = side(T[i], h); if (i) { const a = side(T[i - 1], h), d = Math.hypot(b[0] - a[0], b[2] - a[2]), m = 6; for (let k = 1; k < m; k++) { const t = k / m; p.push(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag(d) * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t); } }
    p.push(...b);
  } };
  const wheel = (o, dir) => { for (let k = 1; k < 8; k++) { const q = Math.PI * k / 8, c = Math.cos(q) * K.half * dir, s = Math.sin(q) * K.half * dir; p.push(o.x - o.dz * c + o.dx * s, o.y, o.z + o.dx * c + o.dz * s); } };
  rope(towers, K.half); const upPts = p.length / 3; wheel(towers[n - 1], 1); rope(towers.slice().reverse(), -K.half); wheel(towers[0], -1); p.push(p[0], p[1], p[2]);
  const s = [0]; for (let i = 3; i < p.length; i += 3) s.push(s[s.length - 1] + Math.hypot(p[i] - p[i - 3], p[i + 1] - p[i - 2], p[i + 2] - p[i - 1]));
  const len = s[s.length - 1];
  return { id: l.id, kind, tint: TINTS[Math.floor(hash(l.id) * TINTS.length)], towers, loop: { p, s, len, up: s[upPts - 1] }, n: K.gap ? Math.min(140, Math.max(2, Math.round(len / K.gap))) : 2 };
}
// the rope at d metres along: o = { x, y, z, dx, dz } (level direction of travel). from: a point index at or before it
export function ropeAt(loop, d, o, from = 0) {
  const { p, s } = loop; let i = from; while (i < s.length - 2 && s[i + 1] < d) i++;
  const t = (d - s[i]) / (s[i + 1] - s[i] || 1), k = i * 3, ax = p[k + 3] - p[k], az = p[k + 5] - p[k + 2], L = Math.hypot(ax, az) || 1;
  o.x = p[k] + ax * t; o.y = p[k + 1] + (p[k + 4] - p[k + 1]) * t; o.z = p[k + 2] + az * t; o.dx = ax / L; o.dz = az / L;
  return i;
}

// ---------- shapes ----------
// Collects coloured faces. TINT: the lift's own colour (an instance's, or the one given to `geometry`).
export const TINT = 'tint';
// a colour with this before it shines when the windows do: a lamp's, or what the lamps behind a pane light up
export const LIT = '*';
const STRIPE = '#f2f2ee', STEEL = '#8f969c', DARK = '#33383d', PALE = '#c9cdd0', GLASS = '#31414d', CONCRETE = '#9a978f';
// a tower's ladder: one flat piece OUT m off the steel, its rails and rungs cut out of it in the shader (bodyMaterial), which knows it and the way across it by
// these two colours. As a dark strip it stuck in the tapered column and came out of it in two black wedges. WIDE, EVERY, RUNG: m; SEEN: m a pixel up to which you look through it
export const LADDER = { OUT: 0.11, WIDE: 0.42, EVERY: 0.3, RUNG: 0.035, RAIL: 0.045, SEEN: 0.03, LEFT: '#0000ff', RIGHT: '#00ffff', COLOUR: [0.3, 0.33, 0.36] };
// how thick a tower H m high is, y m up it (its radius, m)
const column = (H, big, y) => (0.46 + (0.27 - 0.46) * (y + 0.5) / (H + 1.05)) * big;
// a box's six faces: [across which axis, its corners]
const FACES = [[0, [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]]], [0, [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]]], [1, [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]]], [1, [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]]], [2, [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]], [2, [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]]]];
// a ball of 80 triangles: an octahedron would do for a pebble, this has room for a stone's own faces
const BALL = (() => { const g = new THREE.IcosahedronGeometry(1, 1).attributes.position.array, o = []; for (let i = 0; i < g.length; i += 9) o.push([0, 3, 6].map((k) => [g[i + k], g[i + k + 1], g[i + k + 2]])); return o; })();
export class Shape {
  constructor(grains = false) { this.pos = []; this.col = []; this.m = null; this.nor = []; this.gra = []; this.grains = grains; }
  // everything added next stands at (x, y, z), its +z turned to (dx, dz)
  at(x, y, z, dx = 0, dz = 1) { this.m = [x, y, z, dx, dz]; return this; }
  v(p, c) { const m = this.m; if (m) this.pos.push(m[0] + p[0] * m[4] + p[2] * m[3], m[1] + p[1], m[2] - p[0] * m[3] + p[2] * m[4]); else this.pos.push(...p); this.col.push(c); }
  // a place to sit at (x, z), its top y high, looking to (fx, fz) (src/walkers.js: who sits there)
  seat(kind, x, y, z, fx, fz) { const [X, Y, Z, dx, dz] = this.m || [0, 0, 0, 0, 1], L = Math.hypot(fx, fz); (this.seats ||= []).push({ kind, x: X + x * dz + z * dx, y: Y + y, z: Z - x * dx + z * dz, fx: (fx * dz + fz * dx) / L, fz: (fz * dz - fx * dx) / L }); return this; }
  quad(a, b, c, d, col) { for (const p of [a, b, c, a, c, d]) this.v(p, col); return this; }
  // a box round (x, y, z), half sizes; tip: radians its top leans back (towards -z)
  box(x, y, z, hx, hy, hz, col, tip = 0) {
    const c = Math.cos(tip), s = Math.sin(tip), P = (i, j, k) => [x + i * hx, y + j * hy * c + k * hz * s, z - j * hy * s + k * hz * c];
    // (its grain runs the way it is longest; what is cut across shows the rings)
    const wood = this.grains && isWood(col), H = [hx, hy, hz], l = H.indexOf(Math.max(hx, hy, hz)), id = wood ? this.piece(x, y, z) : 0;
    for (const [n, q] of FACES) {
      this.quad(P(...q[0]), P(...q[1]), P(...q[2]), P(...q[3]), col); if (!wood) continue; const w = 3 - l - n, e = [0, 1, 2].filter((i) => i !== l), at = this.pos.length / 3 - 6;
      [0, 1, 2, 0, 2, 3].forEach((i, k) => { const o = q[i]; if (n === l) this.gra.push(at + k, o[e[0]] * H[e[0]] + 0.02, o[e[1]] * H[e[1]] + 0.05, id, GRAIN.END); else this.gra.push(at + k, o[l] * H[l], o[w] * H[w] + n * 0.31, id, GRAIN.WOOD); });
    }
    return this;
  }
  // a number of its own for each piece, by where it stands: the same whenever it is built again
  piece(x, y, z) { const m = this.m || [0, 0, 0], v = (m[0] + x) * 0.137 + (m[1] + y) * 0.713 + (m[2] + z) * 0.271; return (Math.floor((v - Math.floor(v)) * 996) + 0.5) / 997; }
  // the way out at the corner added as number i, where the surface is round and not as flat as its triangles
  out(i, x, y, z) { const m = this.m, l = Math.hypot(x, y, z) || 1; if (m) this.nor.push(i, (x * m[4] + z * m[3]) / l, y / l, (z * m[4] - x * m[3]) / l); else this.nor.push(i, x / l, y / l, z / l); }
  // a tube from a to b; round however few sides it has. how: GRAIN.BARK for a log that still wears its own
  tube(a, b, r0, r1, n, col, cap = false, how = GRAIN.WOOD) {
    const d = [0, 1, 2].map((i) => b[i] - a[i]), L = Math.hypot(...d) || 1, w = d.map((v) => v / L), h = Math.abs(w[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let u = [h[1] * w[2] - h[2] * w[1], h[2] * w[0] - h[0] * w[2], h[0] * w[1] - h[1] * w[0]]; const ul = Math.hypot(...u); u = u.map((v) => v / ul); const v = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
    const way = (k) => { const q = (k / n) * Math.PI * 2, c = Math.cos(q), s = Math.sin(q); return [0, 1, 2].map((i) => u[i] * c + v[i] * s); }, ring = (o, r, g) => [0, 1, 2].map((i) => o[i] + g[i] * r), lean = (r0 - r1) / L, wood = this.grains && isWood(col), id = wood ? this.piece(...a) : 0, R = Math.max(r0, r1);
    for (let k = 0; k < n; k++) {
      const g0 = way(k), g1 = way(k + 1), p = ring(a, r0, g0), q = ring(a, r0, g1), e = ring(b, r1, g0), f = ring(b, r1, g1), at = this.pos.length / 3; this.quad(p, q, f, e, col);
      [g0, g1, g1, g0, g1, g0].forEach((g, i) => { this.out(at + i, g[0] + w[0] * lean, g[1] + w[1] * lean, g[2] + w[2] * lean); if (wood) this.gra.push(at + i, i === 2 || i > 3 ? L : 0, (k + (i === 1 || i === 2 || i === 4 ? 1 : 0)) / n * Math.PI * 2 * R, id, how); });
      if (cap) { for (const x of [b, e, f]) this.v(x, col); for (const x of [a, q, p]) this.v(x, col); if (wood) for (const [i, g, r] of [[6, null, 0], [7, k, r1], [8, k + 1, r1], [9, null, 0], [10, k + 1, r0], [11, k, r0]]) { const t = g === null ? 0 : (g / n) * Math.PI * 2; this.gra.push(at + i, Math.cos(t) * r, Math.sin(t) * r, id, GRAIN.END); } }
    }
    return this;
  }
  // a stone of these half sizes, no two alike: some faces flat, the edges between them worn round
  stone(x, y, z, hx, hy, hz, col, seed = 0) {
    const at = (p) => { const n = Math.sin(p[0] * 2.7 + seed * 41) * Math.sin(p[1] * 3.1 + seed * 17) + 0.6 * Math.sin(p[2] * 4.3 + p[0] * 2.2 + seed * 29), k = 0.86 + 0.13 * n, c = (v) => Math.sign(v) * Math.min(0.8, Math.abs(v)) / 0.8; return [x + c(p[0]) * k * hx, y + c(p[1]) * k * hy, z + c(p[2]) * k * hz]; };
    const id = this.piece(x, y, z); for (const T of BALL) { const P = T.map(at), i = this.pos.length / 3; for (const p of P) this.v(p, col); const a = P[1].map((v, j) => v - P[0][j]), b = P[2].map((v, j) => v - P[0][j]), f = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], fl = Math.hypot(...f) || 1; T.forEach((p, k) => { this.out(i + k, f[0] / fl * 0.5 + p[0] / hx * hy, f[1] / fl * 0.5 + p[1], f[2] / fl * 0.5 + p[2] / hz * hy); if (this.grains) this.gra.push(i + k, P[k][0] * 0.8 + P[k][2] * 0.6, P[k][1] + P[k][2] * 0.5, id, GRAIN.STONE); }); }
    return this;
  }
  // rounded rectangles hx by hz on top of each other: rings = [[y, scale, colour of the walls below, colour of the corners]]
  loft(hx, hz, r, rings) {
    const R = (s, y) => { const o = []; for (const [sx, sz, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (const e of [0, 1]) { const q = (a0 + e) * Math.PI / 2; o.push([(sx * (hx - r) + Math.cos(q) * r) * s, y, (sz * (hz - r) + Math.sin(q) * r) * s]); } return o; };
    const P = rings.map(([y, s]) => R(s, y));
    for (let i = 1; i < P.length; i++) for (let k = 0; k < 8; k++) { const j = (k + 1) % 8, [, , c, edge = c] = rings[i - 1]; this.quad(P[i][k], P[i - 1][k], P[i - 1][j], P[i][j], k % 2 ? c : edge); }
    const T = P[0], B = P[P.length - 1]; for (let k = 1; k < 7; k++) { for (const x of [T[0], T[k + 1], T[k]]) this.v(x, rings[0][2]); for (const x of [B[0], B[k], B[k + 1]]) this.v(x, rings[rings.length - 2][2]); }
    return this;
  }
  // tint given: painted with it. Without: those corners are white and marked in `tinted`, for the instance's colour (halfway: LIT)
  geometry(tint = null) {
    const g = new THREE.BufferGeometry(), n = this.col.length, c = new Float32Array(n * 3), k = new Uint8Array(n), C = new Map(), rgb = (s) => { let v = C.get(s); if (!v) C.set(s, (v = new THREE.Color(s).toArray())); return v; };     // (a handful of colours, thousands of corners)
    for (let i = 0; i < n; i++) { const own = this.col[i] === TINT, lit = this.col[i][0] === LIT; c.set(rgb(own ? tint || '#ffffff' : lit ? this.col[i].slice(1) : this.col[i]), i * 3); k[i] = own ? 255 : lit ? 128 : 0; }
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    if (!tint) g.setAttribute('tinted', new THREE.BufferAttribute(k, 1, true));
    g.computeVertexNormals(); const N = g.attributes.normal.array; for (let i = 0; i < this.nor.length; i += 4) N.set([this.nor[i + 1], this.nor[i + 2], this.nor[i + 3]], this.nor[i] * 3);
    if (this.grains) { const G = new Float32Array(n * 4); for (let i = 0; i < this.gra.length; i += 5) G.set([this.gra[i + 1], this.gra[i + 2], this.gra[i + 3], this.gra[i + 4]], this.gra[i] * 4); g.setAttribute('grain', new THREE.BufferAttribute(G, 4)); }
    g.computeBoundingSphere(); return g;
  }
}
// what hangs on the rope, its grip at the origin, going towards +z. far: a few faces, seen from both sides
export function carrier(kind, far = false) {
  const S = new Shape(), q = (x0, x1, y0, y1, z0, z1, c) => S.quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z1], [x0, y1, z1], c);
  if (kind === 'chair') {
    if (far) { q(-1.15, 1.15, -2.95, -2.3, -0.2, -0.38, TINT); q(-1.15, 1.15, -2.95, -2.9, -0.2, 0.32, DARK); return q(-0.07, 0.07, -2.3, 0, -0.35, 0, STEEL); }
    S.box(0, -0.04, 0, 0.07, 0.12, 0.22, DARK).tube([0, 0, 0], [0, -0.35, -0.3], 0.045, 0.045, 5, STEEL).tube([0, -0.35, -0.3], [0, -1.75, -0.42], 0.045, 0.045, 5, STEEL).tube([-1.12, -1.75, -0.42], [1.12, -1.75, -0.42], 0.04, 0.04, 5, STEEL);
    for (const x of [-1.16, 1.16]) S.tube([x, -1.72, -0.42], [x, -2.98, -0.28], 0.035, 0.035, 5, STEEL).tube([x, -2.98, -0.28], [x, -2.98, 0.3], 0.03, 0.03, 4, STEEL).tube([x, -2.62, -0.34], [x, -2.6, 0.2], 0.03, 0.03, 4, DARK);
    for (const x of [-0.84, -0.28, 0.28, 0.84]) S.box(x, -2.9, 0.05, 0.255, 0.045, 0.26, TINT).box(x, -2.52, -0.31, 0.255, 0.27, 0.035, TINT, 0.16);
    // the bar, swung up behind the heads
    for (const x of [-1.05, 1.05]) S.tube([x, -2.45, -0.36], [x, -1.62, 0.18], 0.022, 0.022, 4, STEEL);
    return S.tube([-1.05, -1.62, 0.18], [1.05, -1.62, 0.18], 0.028, 0.028, 5, STEEL);
  }
  if (kind === 'drag') { if (far) return q(-0.03, 0.03, -2.9, 0, 0, -0.5, DARK); return S.tube([0, 0, 0], [0, -0.9, -0.15], 0.07, 0.07, 6, DARK, true).tube([0, -0.9, -0.15], [0, -2.95, -0.55], 0.014, 0.014, 4, STEEL).tube([-0.42, -2.98, -0.56], [0.42, -2.98, -0.56], 0.035, 0.035, 5, TINT, true); }
  const k = kind === 'car' ? 1.75 : 1, hz = 1.12 * k, hx = 0.95 * k, y = (v) => (kind === 'car' ? -7 + (v + 3.9) * 1.55 : v);
  if (far) { S.loft(hx, hz, 0.2 * k, [[y(-1.75), 0.92, GLASS], [y(-2.85), 1, TINT], [y(-3.88), 0.9, DARK]]); return q(-0.08, 0.08, y(-1.75), 0, 0, 0, STEEL); }
  S.box(0, -0.05, 0, 0.09, 0.14, 0.4 * k, DARK).tube([0, 0, 0], [0.32, -0.4, 0], 0.06 * k, 0.06 * k, 6, STEEL).tube([0.32, -0.4, 0], [0.32, y(-1.6) + 0.15, 0], 0.06 * k, 0.06 * k, 6, STEEL).tube([0.32, y(-1.6) + 0.15, 0], [0, y(-1.6), 0], 0.06 * k, 0.06 * k, 6, STEEL);
  S.loft(hx, hz, 0.24 * k, [[y(-1.58), 0.7, PALE], [y(-1.7), 0.94, PALE], [y(-1.86), 1, TINT], [y(-1.98), 1.01, GLASS, TINT], [y(-2.95), 1.02, TINT], [y(-3.6), 0.99, TINT], [y(-3.8), 0.9, DARK], [y(-3.88), 0.86, DARK]]);
  // door seams and the rack outside
  for (const s of [-1, 1]) S.box(s * hx * 1.02, y(-2.75), 0, 0.012, 0.92 * (kind === 'car' ? 1.55 : 1), 0.02, DARK).box(0, y(-2.45), s * hz * 1.01, 0.022, 0.48 * (kind === 'car' ? 1.55 : 1), 0.012, TINT);
  if (kind === 'cabin') for (const x of [-0.5, -0.17, 0.17, 0.5]) S.tube([x, -3.55, -hz], [x, -3.0, -hz - 0.3], 0.018, 0.018, 4, STEEL);
  return S;
}
// Looking round on the way up: drag the view and it swings round the chair; let go and after a moment it swings back.
export const LOOK = { PER: 0.006, UP: 0.9, DOWN: -0.35, REST: 2.5, BACK: 1.6, RIDE: [0.5, 6], STICK: 0.35, TURN: 10 };   // radians a pixel; how far up and down; s before it goes back; how fast then
export class LookRound {
  constructor() { this.yaw = 0; this.pitch = 0; this.held = false; this.rest = 0; }
  drag(dx, dy) { this.yaw = Math.atan2(Math.sin(this.yaw - dx * LOOK.PER), Math.cos(this.yaw - dx * LOOK.PER)); this.pitch = Math.max(LOOK.DOWN, Math.min(LOOK.UP, this.pitch + dy * LOOK.PER)); this.rest = LOOK.REST; }
  // riding: back sooner, and quicker (the trail is ahead)
  tick(dt, riding = false) { if (this.held) return; if (riding) this.rest = Math.min(this.rest, LOOK.RIDE[0]); this.rest -= dt; if (this.rest > 0) return; const k = Math.exp(-(riding ? LOOK.RIDE[1] : LOOK.BACK) * dt); this.yaw *= k; this.pitch *= k; if (Math.abs(this.yaw) + Math.abs(this.pitch) < 1e-4) this.yaw = this.pitch = 0; }
  // a stick: where it points, you look, and back behind you when it is pulled towards you. side: 1 or -1, which way round this camera turns
  aim(x, y, dt, side = 1) { const m = Math.hypot(x, y); if (m < LOOK.STICK) return; const to = side * Math.atan2(x, -y), d = Math.atan2(Math.sin(to - this.yaw), Math.cos(to - this.yaw)); this.yaw += d * (1 - Math.exp(-LOOK.TURN * dt)); this.yaw = Math.atan2(Math.sin(this.yaw), Math.cos(this.yaw)); this.rest = 0.05; }
  reset() { this.yaw = this.pitch = this.rest = 0; }
}
// someone sitting on a chair (the jacket takes the instance's colour)
export function sitter(far = false) {
  const S = new Shape(), PANTS = '#2b2f36', SKIN = '#b98a6c';
  if (far) return S.box(0, -2.5, -0.12, 0.2, 0.33, 0.12, TINT).box(0, -2.05, -0.12, 0.12, 0.13, 0.14, PALE).box(0, -2.98, 0.32, 0.16, 0.28, 0.08, PANTS);
  S.loft(0.21, 0.13, 0.08, [[-2.18, 0.72, TINT], [-2.26, 1, TINT], [-2.33, 0.985, STRIPE], [-2.37, 0.975, TINT], [-2.42, 0.965, STRIPE], [-2.46, 0.955, TINT], [-2.6, 0.92, TINT], [-2.84, 0.85, PANTS]]);
  S.box(0, -2.09, 0.02, 0.06, 0.07, 0.06, SKIN).loft(0.135, 0.16, 0.07, [[-1.88, 0.6, PALE], [-1.94, 0.95, PALE], [-2.04, 1, PALE], [-2.1, 0.9, DARK]]);
  for (const s of [-1, 1]) S.tube([s * 0.1, -2.78, 0], [s * 0.13, -2.74, 0.42], 0.085, 0.065, 6, PANTS).tube([s * 0.13, -2.74, 0.42], [s * 0.13, -3.2, 0.47], 0.06, 0.045, 6, PANTS).box(s * 0.13, -3.24, 0.53, 0.045, 0.04, 0.13, DARK).tube([s * 0.24, -2.3, 0], [s * 0.27, -2.58, 0.1], 0.055, 0.045, 5, TINT).tube([s * 0.27, -2.58, 0.1], [s * 0.12, -2.66, 0.32], 0.045, 0.035, 5, TINT);
  return S;
}
// A lift's station is often mapped as a building too, and then the two stand inside each other and the chairs come through
// its roof. Is the building with this outline [[x, z] ...] a lift's station (and not a big hall or a hotel over it)?
export function isStation(lifts, outer) {
  let area = 0, cx = 0, cz = 0; for (let i = 0; i < outer.length; i++) { const [ax, az] = outer[i], [bx, bz] = outer[(i + 1) % outer.length]; area += (ax * bz - bx * az) / 2; cx += ax / outer.length; cz += az / outer.length; }
  area = Math.abs(area); if (area > LIFT.HALL) return false;
  const inside = (x, z) => { let c = false; for (let i = 0, j = outer.length - 1; i < outer.length; j = i++) { const [ax, az] = outer[i], [bx, bz] = outer[j]; if (az > z !== bz > z && x < (bx - ax) * (z - az) / (bz - az) + ax) c = !c; } return c; };
  for (const l of lifts) {
    const n = l.pts.length, kind = liftKind(l.type), long = hall(kind);
    for (const [a, b] of [[l.pts[0], l.pts[1]], [l.pts[n - 1], l.pts[n - 2]]]) {
      if (Math.abs(a.x - cx) > 60 || Math.abs(a.z - cz) > 60) continue;
      const L = Math.hypot(b.x - a.x, b.z - a.z) || 1, dx = (b.x - a.x) / L, dz = (b.z - a.z) / L, u = (cx - a.x) * dx + (cz - a.z) * dz, v = Math.abs((cz - a.z) * dx - (cx - a.x) * dz);
      if (v < LIFT[kind].half + 1 && u > -long && u < long * 1.4) return true;   // its middle is in ours
      for (const t of [-0.5, 0, 0.5, 1]) for (const h of kind === 'drag' ? [0] : [-1, 0, 1]) if (inside(a.x + dx * long * t - dz * h * LIFT[kind].half, a.z + dz * long * t + dx * h * LIFT[kind].half)) return true;
    }
  }
  return false;
}
export const hall = (kind) => (kind === 'car' ? 5 : kind === 'cabin' ? 6 : kind === 'drag' ? 1.6 : 4.2);   // m: half a station's length, about
const size = (kind) => (kind === 'car' ? 1.6 : kind === 'drag' ? 0.6 : 1);
// the wheels the rope runs over at a tower, both sides, the rope at the origin
export function wheels(kind) {
  const S = new Shape(), big = size(kind);
  for (const x of [-LIFT[kind].half, LIFT[kind].half]) { S.box(x, 0.14, 0, 0.05, 0.07, 1.25 * big, DARK); for (const z of [-1, -0.34, 0.34, 1]) S.tube([x - 0.05, -0.09, z * big], [x + 0.05, -0.09, z * big], 0.13, 0.13, 7, '#1d2023', true); }
  return S;
}
// What a station shows up close, drawn only near you. above: round the rope (at the origin): the wheel's spokes, the row of tyres that takes the
// carriers off the rope and hands them back, the beams, the hood's ribs and window bars. z runs into the line from its end, as in liftBody
export function above(kind) {
  const S = new Shape(), h = LIFT[kind].half, big = size(kind), d = hall(kind);
  for (let k = 0; k < 6; k++) { const a = k * Math.PI / 6, c = Math.cos(a), s = Math.sin(a); S.quad([c * h - s * 0.1, -0.12, s * h + c * 0.1], [c * h + s * 0.1, -0.12, s * h - c * 0.1], [-c * h + s * 0.1, -0.12, -s * h - c * 0.1], [-c * h - s * 0.1, -0.12, -s * h + c * 0.1], STEEL); }
  S.tube([0, -0.5 * big, 0], [0, 0.4, 0], 0.32 * big, 0.32 * big, 8, DARK, true);
  if (kind === 'drag') return S;
  const hx = h + 1.1, tall = 1.5 * big, y0 = 0.35, mid = d * 0.35, hz = d + 1.6;
  for (const x of [-h, h]) {
    S.box(x, 0.3, mid + 0.6, 0.09, 0.12, hz - 1.2, STEEL);
    for (let z = 0.4; z < mid + hz - 1; z += 0.62) S.tube([x - 0.07, 0.16, z], [x + 0.07, 0.16, z], 0.2, 0.2, 7, '#1d2023', true);
  }
  for (const z of [-hz * 0.62, 0, hz * 0.62]) S.box(0, y0 - 0.02, mid + z, hx * 0.9, 0.11, 0.09, '#596067');
  // the lamps: two rows of tubes under the beams
  for (const x of [-hx * 0.5, hx * 0.5]) for (const z of [-hz * 0.42, hz * 0.2, hz * 0.8]) S.box(x, y0 - 0.17, mid + z, 0.09, 0.04, 0.62, LIT + '#e9e4d6');
  // ribs over the hood, bars between its panes, the edge the rain runs off
  const skin = [[0, 0.97], [tall * 0.3, 1], [tall * 0.66, 1], [tall * 0.86, 0.95], [tall, 0.86]], n = Math.round(hz * 2 / 1.5);
  for (let i = 0; i <= n; i++) {
    const t = (i / n * 2 - 1) * (hz - 0.95); for (const s of [-1, 1]) for (let k = 1; k < skin.length; k++) { const [a, p] = skin[k - 1], [b, q] = skin[k], P = (y, f, e) => [s * (hx * f + 0.018), y0 + y, mid + t * f + e * s], c = k === 2 ? DARK : '#aeb3b6'; S.quad(P(a, p, 0.03), P(a, p, -0.03), P(b, q, -0.03), P(b, q, 0.03), c); }
  }
  for (const s of [-1, 1]) for (const x of [-hx * 0.5, 0, hx * 0.5]) S.quad([x - 0.03 * s, y0 + tall * 0.3, mid - s * -(hz + 0.018)], [x + 0.03 * s, y0 + tall * 0.3, mid - s * -(hz + 0.018)], [x + 0.03 * s, y0 + tall * 0.66, mid - s * -(hz + 0.018)], [x - 0.03 * s, y0 + tall * 0.66, mid - s * -(hz + 0.018)], DARK);
  for (const x of [-hx - 0.04, hx + 0.04]) S.box(x, y0 + tall * 0.29, mid, 0.05, 0.05, hz - 0.8, PALE);
  return S;
}
// floor: on the ground (at the origin): the mat and the lines on it, the stop button, and the operator's cabin of boards; where you get on (not
// top) lanes to queue in and a board. All of it clear of where the carriers swing round the wheel: `h` + 1.2 m from the middle
export function floor(kind, top = false) {
  const S = new Shape(), h = LIFT[kind].half, d = hall(kind); if (kind === 'drag') return S;
  const hx = h + 1.1, RAIL = '#b9bec2', YELLOW = '#d9a21f', y = 0.16, x0 = -hx - 0.7 * size(kind), post = hx + (kind === 'car' ? 0.95 : 0.35);
  // you come in from the side; the rope goes up at -h at the bottom, and comes in at h at the top
  if (!top) {
    for (const z of [-0.5, 0.65, 1.8]) { for (let k = 0; k < 4; k++) S.tube([x0 - k * 1.25, -0.9, z], [x0 - k * 1.25, 1.1, z], 0.03, 0.03, 5, RAIL); for (const q of [0.6, 1.08]) S.tube([x0 - 3.75, q, z], [x0, q, z], 0.028, 0.028, 5, RAIL); }
    S.box(x0 - 0.3, 0.8, -1.3, 0.04, 1.7, 0.04, STEEL).box(x0 - 0.3, 2.1, -1.3, 0.5, 0.36, 0.03, TINT).box(x0 - 0.3, 2.1, -1.34, 0.4, 0.05, 0.012, STRIPE).box(x0 - 0.3, 1.95, -1.34, 0.28, 0.035, 0.012, STRIPE);
  }
  const m = top ? h : -h; S.box(m, y, 0.2, 1.05, 0.012, 0.06, YELLOW).box(m, y, 1.5, 1.05, 0.012, 0.06, '#b8352c').box(m, y - 0.004, 0.85, 1.05, 0.012, 0.58, '#3a3d40');
  // stripes on the leg, the control post
  for (const q of [0.45, 0.85, 1.25]) S.box(0, q, -0.6, 0.352, 0.1, 0.512, q === 0.85 ? '#2a2d30' : YELLOW);
  S.box(post, 0.75, 1.9, 0.07, 0.62, 0.07, STEEL).box(post, 1.42, 1.9, 0.2, 0.16, 0.12, YELLOW).tube([post - 0.22, 1.42, 1.9], [post - 0.16, 1.42, 1.9], 0.07, 0.07, 8, '#b8352c', true);
  // the cabin: boards, corner posts, window frames, a door, eaves, a step, a lamp
  const cx = hx + 2.6, cz = 1.5, W = 1.3, D = 1.6, BOARD = '#7d6247', TRIM = '#e4e1d8', f = 0.02;
  for (const s of [-1, 1]) {
    for (let k = 0; k < 11; k++) { const q = 0.12 + k * 0.23; S.box(cx + s * (W + f), q, cz, 0.022, 0.108, D, k % 2 ? BOARD : '#765b41'); S.box(cx, q, cz + s * (D + f), W, 0.108, 0.022, k % 2 ? BOARD : '#765b41'); }
    for (const e of [-1, 1]) S.box(cx + s * W, 1.3, cz + e * D, 0.07, 1.3, 0.07, TRIM);
    S.box(cx + s * (W + 0.045), 1.7, cz, 0.02, 0.5, 1.22, TRIM).box(cx + s * (W + 0.055), 1.7, cz, 0.02, 0.42, 1.12, LIT + GLASS).box(cx + s * (W + 0.062), 1.7, cz, 0.02, 0.42, 0.03, TRIM);
  }
  S.box(cx, 1.7, cz + D + 0.045, 0.8, 0.5, 0.02, TRIM).box(cx, 1.7, cz + D + 0.055, 0.72, 0.42, 0.02, LIT + GLASS);
  S.box(cx - 0.35, 1.08, cz - D - 0.045, 0.48, 1.04, 0.02, TRIM).box(cx - 0.35, 1.05, cz - D - 0.06, 0.41, 0.98, 0.02, TINT).box(cx - 0.35, 1.5, cz - D - 0.07, 0.24, 0.32, 0.02, LIT + GLASS).box(cx - 0.35, 0.05, cz - D - 0.4, 0.6, 0.06, 0.35, CONCRETE).box(cx + 0.4, 2.05, cz - D - 0.1, 0.07, 0.1, 0.07, LIT + '#b9b4a6');
  S.quad([cx - 1.75, 2.62, cz - 2.05], [cx - 1.75, 2.62, cz + 2.05], [cx, 3.25, cz + 2.05], [cx, 3.25, cz - 2.05], '#4b5052').quad([cx + 1.75, 2.62, cz + 2.05], [cx + 1.75, 2.62, cz - 2.05], [cx, 3.25, cz - 2.05], [cx, 3.25, cz + 2.05], '#4b5052');
  for (const s of [-1, 1]) { const z = cz + s * 1.62, P = [[cx - 1.3, 2.6, z], [cx + 1.3, 2.6, z], [cx, 3.2, z]]; for (const p of s > 0 ? P : [P[1], P[0], P[2]]) S.v(p, BOARD); }
  return S;
}
// everything of a lift that stands still
export function liftBody(P) {
  const S = new Shape(), K = LIFT[P.kind], h = K.half, big = size(P.kind);
  P.towers.forEach((t, i) => {
    const H = t.y - t.g; S.at(t.x, t.g, t.z, t.dx, t.dz);
    if (!t.end) {
      // (its wheels are drawn only near you: `wheels`. A park has hundreds of towers)
      S.box(0, -0.5, 0, 0.75 * big, 0.8, 0.75 * big, CONCRETE).tube([0, -0.5, 0], [0, H + 0.55, 0], 0.46 * big, 0.27 * big, 8, STEEL);
      S.box(0, H + 0.42, 0, h + 0.35, 0.16 * big, 0.17 * big, STEEL);
      const y0 = Math.max(1.6, H * 0.12), y1 = H + 0.3, L = LADDER, w = L.WIDE / 2, c = (y, z) => [column(H, big, y) + L.OUT, y, z]; for (const [p, q, a, b] of [[-w, w, L.LEFT, L.RIGHT], [w, -w, L.RIGHT, L.LEFT]]) for (const [y, z, k] of [[y0, p, a], [y1, p, a], [y1, q, b], [y0, p, a], [y1, q, b], [y0, q, b]]) S.v(c(y, z), k);
      return;
    }
    // a station: the wheel, the house over it on two legs, a pad, the hut of whoever runs it. z runs into the line from its end
    const s = i ? -1 : 1, d = hall(P.kind);
    S.at(t.x, t.g, t.z, t.dx * s, t.dz * s);
    S.tube([0, H - 0.09, 0], [0, H + 0.09, 0], h, h, 20, '#5b6268', true);
    if (P.kind === 'drag') { S.tube([0, -0.5, -0.4], [0, H + 0.3, -0.2], 0.3, 0.24, 8, STEEL).box(0, H + 0.45, -0.1, 0.7, 0.32, 1, TINT); }
    else {
      const hx = h + 1.1, tall = 1.5 * big, y0 = H + 0.35;
      const deep = t.g - t.foot + 0.6;   // (down to the lowest ground round it)
      S.box(0, 0.075 - deep / 2, d * 0.35, hx + 0.6, 0.075 + deep / 2, d + 2.4, CONCRETE);
      for (const z of [-0.6, d * 0.95]) S.box(0, H * 0.5, z, 0.34, H * 0.5 + 0.35, 0.5, PALE);
      const f = S.m; S.m = [t.x + t.dx * s * d * 0.35, t.g, t.z + t.dz * s * d * 0.35, f[3], f[4]];
      S.loft(hx, d + 1.6, 0.8, [[y0 + tall, 0.86, PALE], [y0 + tall * 0.86, 0.95, PALE], [y0 + tall * 0.66, 1, GLASS, TINT], [y0 + tall * 0.3, 1, TINT], [y0, 0.97, DARK]]);
      S.m = f;
      S.box(hx + 2.6, 1.3 - deep / 2, 1.5, 1.3, 1.3 + deep / 2, 1.6, '#66503a').box(hx + 2.6, 2.7, 1.5, 1.6, 0.1, 1.9, '#4b5052');
    }
  });
  return S.geometry(P.tint);
}
// the rope: a strip that always faces you, never thinner than a pixel and a bit (it fades instead of breaking into dashes)
export function ropeGeometry(loop) {
  const n = loop.p.length / 3, pos = new Float32Array(n * 6), dir = new Float32Array(n * 6), side = new Float32Array(n * 2), idx = [];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1) * 3, b = Math.min(n - 1, i + 1) * 3;
    for (let k = 0; k < 2; k++) { for (let c = 0; c < 3; c++) { pos[(i * 2 + k) * 3 + c] = loop.p[i * 3 + c]; dir[(i * 2 + k) * 3 + c] = loop.p[b + c] - loop.p[a + c]; } side[i * 2 + k] = k ? 1 : -1; }
    if (i) { const o = i * 2; idx.push(o - 2, o - 1, o, o - 1, o + 1, o); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('dir', new THREE.BufferAttribute(dir, 3)); g.setAttribute('side', new THREE.BufferAttribute(side, 1)); g.setIndex(idx); g.computeBoundingSphere();
  return g;
}
export function ropeMaterial(high) {
  const m = new THREE.MeshBasicMaterial({ color: '#25282b', side: THREE.DoubleSide, transparent: true, depthWrite: false });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.high = high;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 dir; attribute float side; uniform float high; varying float vThin;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec3 rd = (modelViewMatrix * vec4(dir, 0.0)).xyz, ax = normalize(cross(rd, mvPosition.xyz) + vec3(0.0, 1e-5, 0.0));
        float px = -mvPosition.z * 2.0 / (projectionMatrix[1][1] * high), wide = max(${LIFT.ROPE.toFixed(3)}, 0.6 * px);
        vThin = ${LIFT.ROPE.toFixed(3)} / wide; mvPosition.xyz += ax * side * wide; gl_Position = projectionMatrix * mvPosition;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vThin;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= max(0.35, sqrt(vThin));');
  };
  m.customProgramCacheKey = () => 'dl-rope-1';
  return m;
}
// what stands still: concrete with the marks of its boards, runs of rust and rain down it, and paint gone dull in the weather
export function bodyMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.tarMap = { value: tarTexture() }; sh.uniforms.uLit = windowLight;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt; varying vec3 vUp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = (modelMatrix * vec4(position, 1.0)).xyz; vUp = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt; varying vec3 vUp; uniform sampler2D tarMap; uniform float uLit;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      // (the lamps in a station shine through the panes round its hood, a pane at a time)
      if (uLit > 0.0) totalEmissiveRadiance += vec3(${LAMPLIGHT.map((v) => v.toFixed(3)).join(', ')}) * (${STATION.PANE.toFixed(2)} * uLit * (1.0 - smoothstep(0.015, 0.04, distance(vColor.rgb, vec3(${new THREE.Color(GLASS).toArray().map((v) => v.toFixed(4)).join()})))));`).replace('#include <color_fragment>', `#include <color_fragment>
      {
        float flat1 = step(0.7, abs(vUp.y)), along = abs(vUp.x) > abs(vUp.z) ? vAt.z : vAt.x, conc = 1.0 - smoothstep(0.02, 0.06, distance(vColor.rgb, vec3(${new THREE.Color(CONCRETE).toArray().map((v) => v.toFixed(4)).join()})));
        vec2 q = mix(vec2(along, vAt.y), vAt.xz, flat1); vec4 a = texture2D(tarMap, q * 0.31), b = texture2D(tarMap, q * 0.047 + 0.3), run = texture2D(tarMap, vec2(along * 0.9, vAt.y * 0.035));
        float fw = max(fwidth(vAt.y), 1e-3), board = (1.0 - flat1) * (1.0 - smoothstep(0.012, 0.012 + fw, abs(fract(vAt.y * 2.0) - 0.5) * 0.5)) * clamp(0.03 / fw, 0.0, 1.0);
        float k = 1.0 + (a.r - 0.5) * 0.55 * conc + (b.b - 0.5) * (0.35 + 0.4 * conc); k *= 1.0 - (1.0 - flat1) * smoothstep(0.52, 0.8, run.b) * (0.16 + 0.2 * conc); k *= 1.0 - conc * (0.35 * board + 0.4 * a.g * flat1);
        diffuseColor.rgb *= k * mix(vec3(1.0), vec3(1.02, 1.0, 0.95), conc); matRock = conc;
        if (vColor.b - vColor.r > 0.5) {
          float side = abs(vColor.g - 0.5) * ${LADDER.WIDE.toFixed(2)}, rung = abs(fract(vAt.y / ${LADDER.EVERY.toFixed(2)}) - 0.5) * ${LADDER.EVERY.toFixed(2)}; bool seen = fw < ${LADDER.SEEN.toFixed(3)};
          if (seen && side < ${(LADDER.WIDE / 2 - LADDER.RAIL).toFixed(4)} && rung > ${(LADDER.RUNG / 2).toFixed(4)}) discard;
          diffuseColor.rgb = vec3(${LADDER.COLOUR.map((v) => v.toFixed(2)).join(', ')}) * (seen ? 0.75 : 0.9) * k;   // (far off the steel shows through between the rungs)
        }
      }`);
  };
  m.customProgramCacheKey = () => 'dl-liftbody-5'; return wettenAs(m, 'roof', undefined, 'paint', partOf('wall', 'matRock'));
}
// vertex colours, and the instance's colour only where a shape is TINT
// How a station is lit when the windows are. PANE, LAMP: how bright what shines is; AT: m into the line from the wheel its lamps are counted at
export const STATION = { PANE: 0.4, LAMP: 1.5, AT: [0.2, 1.1] }, LAMPLIGHT = [1, 0.74, 0.42];
export function carrierMaterial(far) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: far ? THREE.DoubleSide : THREE.FrontSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uLit = windowLight;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float tinted; varying float vShine; uniform float uLit;')
      .replace('#include <color_vertex>', 'vColor = vec4(mix(color, instanceColor.rgb, step(0.75, tinted)), 1.0); vShine = tinted > 0.25 && tinted < 0.75 ? uLit : 0.0;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vShine;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(${LAMPLIGHT.map((v) => v.toFixed(3)).join(', ')}) * (${STATION.LAMP.toFixed(2)} * vShine);`);
  };
  m.customProgramCacheKey = () => 'dl-carrier-2';
  return m;
}

const SEATS = [-0.28, 0.28, -0.84, 0.84], SEAT = SEATS[0];   // m from the middle: where you sit, then who sits with you
const slotAt = (P, slot) => (P.off + slot * P.loop.len / P.n) % P.loop.len;   // m along the rope: where a carrier hangs
// The bike hangs beside the carrier by its front wheel, and whoever sits there (drawn above) isn't on it. u: the rider
// model's parts; the first seat's bike hangs outside, the next one's on the tower side, then behind those.
const HUNG = { chair: [1.5, 0.75, -0.2], cabin: [0.3, 0.35, 1.45], car: [0.3, 0.2, 2.4] };
export const HANG = 3.35;   // m from the rope down to where the rider model stands
export function hang(u, kind, seat = 0) {
  const [x, y, z] = HUNG[kind] || HUNG.chair, back = seat > 1 ? 0.5 : 0; u.body.visible = false; u.bike.rotation.set(Math.PI / 2, 0, 0);
  u.bike.position.set(seat % 2 ? (kind === 'chair' ? -x : x - 0.6) : x, y, z + back);
}
const JACKETS = ['#c2452f', '#2f6fb0', '#e0a52e', '#3f8f5c', '#7a4fa0', '#d8d8d2', '#262a30'].map((c) => new THREE.Color(c));
export class Lifts {
  constructor(root) {
    this.root = root; this.lines = new Map(); this.high = { value: 800 }; this.ropeMat = null; this.sets = new Map(); this.me = null; this.guests = new Map();
    this.bodyMat = null; this.o = { x: 0, y: 0, z: 0, dx: 0, dz: 1 };
  }
  has(id) { return this.lines.has(id); }
  line(id) { return this.lines.get(id) || null; }
  add(l, ground) {
    const P = planLift(l, ground), body = new THREE.Mesh(liftBody(P), this.bodyMat ||= bodyMaterial()), rope = new THREE.Mesh(ropeGeometry(P.loop), this.ropeMat ||= ropeMaterial(this.high));
    body.name = 'lift'; rope.name = 'rope'; rope.renderOrder = 1.5;
    rope.onBeforeRender = (r) => { const t = r.getRenderTarget(); this.high.value = t ? t.height : r.getDrawingBufferSize(this.size ||= new THREE.Vector2()).y; };
    this.root.add(body, rope); this.ropeAt = performance.now(); P.meshes = [body, rope]; P.color = new THREE.Color(P.tint); P.long = l.len; P.seed = hash(P.id); P.off = P.seed * P.loop.len / P.n; P.v = LIFT[P.kind].v;
    const c = body.geometry.boundingSphere; P.c = [c.center.x, c.center.z, c.radius];
    this.lines.set(l.id, P); return P;
  }
  // room for n more of a shape in its instanced mesh, made or grown as needed
  set(name) {
    let s = this.sets.get(name); if (s) return s;
    const far = name.endsWith('far'), kind = name.split(' ')[0], geo = (kind === 'rider' ? sitter(far) : name.endsWith('wheels') ? wheels(kind) : name.endsWith('above') ? above(kind) : name.endsWith('floor') ? floor(kind) : name.endsWith('landing') ? floor(kind, true) : carrier(kind, far)).geometry();
    s = { geo, mat: this[far ? 'farMat' : 'nearMat'] ||= carrierMaterial(far), im: null, cap: 0, n: 0 }; this.sets.set(name, s); this.grow(s, far ? 256 : 24); return s;
  }
  grow(s, cap) {
    const old = s.im, im = new THREE.InstancedMesh(s.geo, s.mat, cap); im.frustumCulled = false; im.name = 'carriers'; im.count = 0;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3); im.instanceColor.setUsage(THREE.DynamicDrawUsage);
    if (old) { im.instanceMatrix.array.set(old.instanceMatrix.array); im.instanceColor.array.set(old.instanceColor.array); this.root.remove(old); old.dispose(); }
    s.im = im; s.cap = cap; this.root.add(im);
  }
  // tip: how steeply it leans up along its way
  put(name, x, y, z, dx, dz, c, tip = 0) {
    const s = this.set(name); if (s.n >= s.cap) this.grow(s, s.cap * 2);
    const a = s.im.instanceMatrix.array, k = s.n * 16; a[k] = dz; a[k + 1] = 0; a[k + 2] = -dx; a[k + 3] = 0; a[k + 4] = 0; a[k + 5] = 1; a[k + 6] = 0; a[k + 7] = 0; a[k + 8] = dx; a[k + 9] = tip; a[k + 10] = dz; a[k + 11] = 0; a[k + 12] = x; a[k + 13] = y; a[k + 14] = z; a[k + 15] = 1;
    const q = s.im.instanceColor.array; q[s.n * 3] = c.r; q[s.n * 3 + 1] = c.g; q[s.n * 3 + 2] = c.b; s.n++;
  }
  // you get on: the carrier nearest the station's way out is yours from here to the top, and the whole lift goes at v
  // (.eyes: seen through your own eyes, so you aren't drawn)
  // A friend who has only just left the station (or `friend`, wherever they are) shares their carrier with you.
  board(id, v, jacket, friend = this.near(id)) {
    const P = this.lines.get(id); if (!P) return null;
    if (friend && friend.P === P && friend.slot >= 0) { P.v = v; this.me = { P, slot: friend.slot, d: slotAt(P, friend.slot), jacket: new THREE.Color(jacket), friend: friend.id }; return this.me; }
    const gap = P.loop.len / P.n, start = 5; let slot = 0, best = Infinity;
    for (let i = 0; i < P.n; i++) { const d = Math.abs((P.off + i * gap) % P.loop.len - start); if (d < best) { best = d; slot = i; } }
    P.off = (start - slot * gap + P.loop.len) % P.loop.len; P.v = v; this.me = { P, slot, d: start, jacket: new THREE.Color(jacket) }; return this.me;
  }
  // you ride on by dt -> where your carrier hangs: { x, y, z, dx, dz, d }, null once it is at the top
  ride(dt) {
    const m = this.me; if (!m) return null;
    // (on a friend's chair you keep to them: a phone that stutters goes up slower than one that does not, and soon they sat on two chairs)
    const pal = m.friend && this.guests.get(m.friend), e = pal && pal.P === m.P ? pal.at - m.d : 0, top = m.P.v * LIFT.PAL;
    m.by = m.P.v * dt + Math.max(-top, Math.min(top, e)) * Math.min(1, dt); m.P.off = (m.P.off + m.by) % m.P.loop.len; m.d += m.by; if (m.d >= m.P.loop.up - 2) return null;
    const o = { d: m.d, kind: m.P.kind }; ropeAt(m.P.loop, m.d, o); return o;
  }
  // a friend's seat close enough to the bottom to catch up with
  near(id) { let best = null; for (const g of this.guests.values()) if (g.P.id === id && g.slot >= 0 && g.o) { const d = slotAt(g.P, g.slot); if (d < LIFT.JOIN * rideSpeed(g.P.long) && (!best || d < slotAt(best.P, best.slot))) best = g; } return best; }
  // A friend is on a lift, last heard of at (x, z): they sit on a carrier here too. Call it every frame while they ride.
  // -> { P, slot, seat, o: where it hangs, once drawn }, null when no lift stands there. jacket: gives its colour; late: s,
  // how long ago that was (a lift goes a long way in that time).
  hail(id, x, z, jacket, late = 0) {
    let g = this.guests.get(id), best = 12, P = null, at = 0;
    for (const L of g ? [g.P] : this.lines.values()) {
      if (Math.hypot(L.c[0] - x, L.c[1] - z) > L.c[2] + best) continue;
      const { p, s, up } = L.loop;
      for (let i = 0; i < s.length - 1 && s[i] < up; i++) {
        const k = i * 3, ax = p[k], az = p[k + 2], bx = p[k + 3] - ax, bz = p[k + 5] - az, t = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1))), d = Math.hypot(ax + bx * t - x, az + bz * t - z);
        if (d < best) { best = d; P = L; at = s[i] + (s[i + 1] - s[i]) * t; }
      }
    }
    if (!P) { this.guests.delete(id); return null; }
    if (!g) this.guests.set(id, g = { id, P, slot: null, seat: 0, o: null, jacket: new THREE.Color(jacket()) });
    g.at = Math.min(P.loop.up - 1, at + late * rideSpeed(P.long)); g.here = true; return g;
  }
  // Which carrier each friend sits on. Every game's chairs hang somewhere else, so with nobody but friends on it the lift
  // eases along until the first one's chair hangs where they are; the others (and all of them while you ride) take the nearest.
  seat(P, dt) {
    const on = []; for (const g of this.guests.values()) if (g.P === P) { if (g.here) { g.here = false; on.push(g); } else this.guests.delete(g.id); }
    const mine = !!this.me && this.me.P === P; if (!mine && (on.length || P.led)) { P.v = on.length ? rideSpeed(P.long) : LIFT[P.kind].v; P.led = on.length > 0; }
    if (!mine) P.off = (P.off + P.v * dt) % P.loop.len;   // (yours moves in ride)
    const len = P.loop.len, gap = len / P.n, miss = (g, s) => { const e = (((g.at - P.off - s * gap) % len) + len) % len; return e > len / 2 ? e - len : e; };
    on.forEach((g, i) => {
      if (g.slot == null || g.slot < 0 || Math.abs(miss(g, g.slot)) > gap * 0.75) { g.slot = Math.round((g.at - P.off) / gap); g.slot = ((g.slot % P.n) + P.n) % P.n; }
      const e = miss(g, g.slot);
      if (i === 0 && !mine) P.off = (P.off + e * (Math.abs(e) > LIFT.LOST ? 1 : Math.min(1, dt * 2)) + len) % len;
      else if (Math.abs(e) > LIFT.LOST) g.slot = -1;
    });
    for (const g of on) { g.seat = mine && this.me.slot === g.slot ? 1 : 0; for (const h of on) { if (h === g) break; if (h.slot === g.slot && g.slot >= 0) g.seat++; } }
    return on;
  }
  // all the ropes in one draw, once no more lifts are coming: a park has two dozen, each a few hundred corners
  bundle(now = performance.now()) {
    if (!this.ropeAt || now - this.ropeAt < LIFT.SETTLE) return; this.ropeAt = 0; const all = [...this.lines.values()]; if (all.length < 2) return;
    if (this.ropes) { this.root.remove(this.ropes); this.ropes.geometry.dispose(); }
    const G = all.map((P) => P.meshes[1].geometry), g = new THREE.BufferGeometry(), idx = []; let n = 0; for (const a of G) { for (const i of a.index.array) idx.push(i + n); n += a.attributes.position.count; }
    for (const k of ['position', 'dir', 'side']) { const size = G[0].attributes[k].itemSize, out = new Float32Array(n * size); let o = 0; for (const a of G) { out.set(a.attributes[k].array, o); o += a.attributes[k].array.length; } g.setAttribute(k, new THREE.BufferAttribute(out, size)); }
    g.setIndex(idx); g.computeBoundingSphere(); const m = this.ropes = new THREE.Mesh(g, this.ropeMat); m.name = 'rope'; m.renderOrder = 1.5; m.onBeforeRender = all[0].meshes[1].onBeforeRender; this.root.add(m); for (const P of all) P.meshes[1].visible = false;
  }
  // where its stations' lamps hang over the ground (src/lightfield.js): [{ x, z }]
  *lamps() { for (const P of this.lines.values()) if (P.kind !== 'drag') for (const i of [0, P.towers.length - 1]) { const t = P.towers[i], s = i ? -1 : 1; for (const k of STATION.AT) { const u = k * hall(P.kind) * s; yield { x: t.x + t.dx * u, z: t.z + t.dz * u }; } } }
  leave() { if (this.me) this.me.P.v = LIFT[this.me.P.kind].v; this.me = null; }
  // moves everything on by dt; (x, z): where you are
  update(dt, x, z) {
    this.bundle(); for (const s of this.sets.values()) s.n = 0;
    const o = this.o;
    for (const P of this.lines.values()) {
      const mine = this.me && this.me.P === P ? this.me.slot : -1, on = this.seat(P, dt);
      if (Math.hypot(P.c[0] - x, P.c[1] - z) - P.c[2] > LIFT.FAR) continue;
      for (const i of [0, P.towers.length - 1]) { const t = P.towers[i], s = i ? -1 : 1; if (Math.hypot(t.x - x, t.z - z) < LIFT.STATION) { this.put(`${P.kind} above`, t.x, t.y, t.z, t.dx * s, t.dz * s, P.color); this.put(`${P.kind} ${i ? 'landing' : 'floor'}`, t.x, t.g, t.z, t.dx * s, t.dz * s, P.color); } }
      for (let i = 1; i < P.towers.length - 1; i++) { const t = P.towers[i]; if (Math.hypot(t.x - x, t.z - z) < LIFT.WHEELS) this.put(`${P.kind} wheels`, t.x, t.y, t.z, t.dx, t.dz, P.color, t.tip); }
      const L = P.loop, gap = L.len / P.n, off = P.off, first = Math.floor(off / gap); let from = 0;
      for (let i = 0; i < P.n; i++) {
        const d = off - first * gap + i * gap; from = ropeAt(L, d, o, from);
        const which = (((i - first) % P.n) + P.n) % P.n; let taken = false;
        for (const g of on) if (g.slot === which) { taken = true; this.sit(g, o, x, z); }
        const r = Math.hypot(o.x - x, o.z - z); if (r > LIFT.FAR) continue;
        const far = r > LIFT.NEAR, h = (which * 0.61803 + P.seed) % 1;
        this.put(far ? P.kind + ' far' : P.kind, o.x, o.y, o.z, o.dx, o.dz, P.color);
        if (which === mine) { if (P.kind === 'chair' && !this.me.eyes) this.put('rider', o.x + o.dz * SEAT, o.y, o.z - o.dx * SEAT, o.dx, o.dz, this.me.jacket); }
        else if (!taken && P.kind === 'chair' && d < L.up && h < LIFT.RIDERS) for (let k = 0; k < (h < LIFT.RIDERS * 0.4 ? 2 : 1); k++) { const w = (h * 7 + k) % 1 < 0.5 ? -0.56 + k * 1.12 : 0.28 - k * 1.12; this.put(far ? 'rider far' : 'rider', o.x + o.dz * w, o.y, o.z - o.dx * w, o.dx, o.dz, JACKETS[(which * 3 + k * 2) % JACKETS.length]); }
      }
      for (const g of on) if (g.slot < 0) { ropeAt(L, g.at, o); this.put(P.kind, o.x, o.y, o.z, o.dx, o.dz, P.color); this.sit(g, o, x, z); }
    }
    for (const s of this.sets.values()) { s.im.count = s.n; s.im.visible = s.n > 0; sent(s.n, s.im.instanceMatrix, s.im.instanceColor); }
  }
  // friend g on the carrier at o, on a seat of their own
  sit(g, o, x, z) {
    g.o = Object.assign(g.o || {}, o); if (g.P.kind !== 'chair') return;
    const w = SEATS[g.seat % 4]; this.put(Math.hypot(o.x - x, o.z - z) > LIFT.NEAR ? 'rider far' : 'rider', o.x + o.dz * w, o.y, o.z - o.dx * w, o.dx, o.dz, g.jacket);
  }
  clear() {
    for (const P of this.lines.values()) for (const m of P.meshes) { this.root.remove(m); m.geometry.dispose(); }
    if (this.ropes) { this.root.remove(this.ropes); this.ropes.geometry.dispose(); this.ropes = null; } this.ropeAt = 0;
    this.lines.clear(); this.guests.clear(); this.me = null; for (const s of this.sets.values()) { s.n = 0; s.im.count = 0; }
  }
  dispose() { this.clear(); for (const s of this.sets.values()) { this.root.remove(s.im); s.im.dispose(); s.geo.dispose(); } this.sets.clear(); for (const m of ['ropeMat', 'bodyMat', 'farMat', 'nearMat']) if (this[m]) this[m].dispose(); }
}
