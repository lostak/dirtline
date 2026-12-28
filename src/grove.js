// Olive groves and vineyards beside the trails, where the map has them. Over Finale half the hillside is terraces ("fasce"): low walls of dry
// stone, each level from end to end, one above the other up the slope, with rows of olive trees between them. In the game they were pine woods.
// The trees are the forest's own (src/forest.js, src/world.js: a broadleaf's crown, small and silvery), so they cast their shade, stand in the way
// and are drawn like the others; the walls and the vines are one mesh of the houses' stuff round the rider (stone, leaves, posts).
// Everything up to Groves is pure (tests/grove.accuracy.test.js): it goes by the map and the ground alone, so everybody has the same.
import * as THREE from '../vendor/three.module.min.js';
import { unpackLine } from './geo.js';
import { COAT } from './facade-paint.js';
import { facadeGeometry, mesh, piece } from './buildings.js';
import { lot } from './house-style.js';

export const GROVE = {
  ROW: 6.2, STAGGER: 0.7, IN: 1.6, GAPS: 0.07,   // m: from tree to tree, how far out of its row one stands, from the edge; the share that is missing
  SIZE: [0.4, 0.58],                             // of a broadleaf tree of the woods
  STEP: 2.4, WALL: [0.34, 0.42], WIDE: 0.42, DEEP: 1.5, CELL: 4, STEEP: 0.09, ROOM: 0.75,   // m: from wall to wall up the slope, how high its top stands (from, and up to so much more), how wide, how far into the ground; the squares it is followed through; no terraces where it is flatter, how far from a trail's edge a wall ends
  STEEPER: 0.5,                                  // rise per metre: from here on only every other terrace has its wall
  STONE: ['#9d9280', '#938878', '#a3967f'],
  VINE: { ROW: 2.5, LUMPS: 5, LONG: 2.6, FROM: 0.62, TOP: 1.65, WIDE: 0.5, IN: 1.2, GREEN: ['#3c5225', '#445a29', '#364b22'], FALL: ['#a8842a', '#96562a', '#7e3b26'], POST: '#8a7a64' },   // m: from row to row, in how many bushes a piece near you is, a piece of one between two posts, the leaves' foot and top, how wide
  R: { low: 85, medium: 130, high: 190 }, MOVE: 22, NEAR: 60, CELLS: 24,
};
const G = GROVE, V = G.VINE;
const inside = (rings, x, z) => { let on = false; for (const P of rings) for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[j][1] > z) !== (P[i][1] > z) && x < (P[i][0] - P[j][0]) * (z - P[j][1]) / (P[i][1] - P[j][1]) + P[j][0]) on = !on; return on; };
// how far in from its edge (x, z) lies, m; below 0: outside
export function depthIn(g, x, z) {
  let d = Infinity; for (const P of g.rings) for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [ax, az] = P[j], dx = P[i][0] - ax, dz = P[i][1] - az, l = dx * dx + dz * dz, t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)) : 0; d = Math.min(d, Math.hypot(ax + dx * t - x, az + dz * t - z)); } return inside(g.rings, x, z) ? d : -d;
}
// ---------- from the file ----------
export function readGroves(raw, frame) {
  const line = (t) => unpackLine(t).map((p) => { const q = frame.toLocal(p.lat, p.lon); return [q.x, q.z]; }), out = [];
  for (const kind of ['olives', 'vines']) for (const [i, L] of (raw[kind] || []).entries()) {
    const rings = L.map(line), box = [Infinity, Infinity, -Infinity, -Infinity]; for (const [x, z] of rings[0]) { box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], z); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], z); }
    // its rows run along its longest side
    let best = 0, u = [1, 0]; const P = rings[0]; for (let k = 0, j = P.length - 1; k < P.length; j = k++) { const dx = P[k][0] - P[j][0], dz = P[k][1] - P[j][1], l = Math.hypot(dx, dz); if (l > best) { best = l; u = [dx / l, dz / l]; } }
    out.push({ id: (kind === 'vines' ? 70000 : 0) + i, vines: kind === 'vines', rings, box, u });
  }
  return out;
}
// ---------- the trees ----------
// the olive trees of a grove in the box: fn(x, z, size)
export function olives(g, x0, x1, z0, z1, fn) {
  x0 = Math.max(x0, g.box[0]); z0 = Math.max(z0, g.box[1]); x1 = Math.min(x1, g.box[2]); z1 = Math.min(z1, g.box[3]); if (g.vines || x0 >= x1 || z0 >= z1) return; const [ux, uz] = g.u, S = G.ROW, C = [[x0, z0], [x1, z0], [x0, z1], [x1, z1]], A = C.map(([x, z]) => (x * ux + z * uz) / S), B = C.map(([x, z]) => (-x * uz + z * ux) / S);
  for (let j = Math.floor(Math.min(...B)) - 1; j <= Math.max(...B) + 1; j++) for (let i = Math.floor(Math.min(...A)) - 1; i <= Math.max(...A) + 1; i++) {
    const n = (i * 7349 + j * 9151) | 0; if (lot(n, 211) < G.GAPS) continue; const a = (i + 0.5 * (j & 1)) * S + (lot(n, 212) - 0.5) * 2 * G.STAGGER, b = j * S + (lot(n, 213) - 0.5) * 2 * G.STAGGER, x = a * ux - b * uz, z = a * uz + b * ux;
    if (x < x0 || x >= x1 || z < z0 || z >= z1 || depthIn(g, x, z) < G.IN) continue; fn(x, z, G.SIZE[0] + (G.SIZE[1] - G.SIZE[0]) * lot(n, 214));
  }
}
// does a tree at height y, on ground that rises `slope` m a metre, stand in one of the walls?
export const inWall = (y, slope, m = 0.75) => { if (slope < G.STEEP) return false; const f = y / G.STEP; return Math.abs(f - Math.round(f)) * G.STEP < m * slope; };
// ---------- the walls ----------
// how high the top of the wall stands over the ground at (x, z): old ones have come down here and there. Smooth, so that its pieces meet
export function wallTop(x, z) {
  const S = 7, X = x / S, Z = z / S, i = Math.floor(X), j = Math.floor(Z), s = (t) => t * t * (3 - 2 * t), a = s(X - i), b = s(Z - j), h = (p, q) => lot(p * 7349 + q * 9151, 215); return G.WALL[0] + G.WALL[1] * ((h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b);
}
// the terraces' edges through one square of CELL m, its corner at (x, z), y: the ground at its corners [x z, x+ z, x z+, x+ z+]: [[ax, az, bx, bz, level] ...].
// Each square is cut in two, so what leaves one enters the next at the same spot
export function levels(x, z, y, out = []) {
  const C = G.CELL, slope = Math.hypot(y[1] + y[3] - y[0] - y[2], y[2] + y[3] - y[0] - y[1]) / 2 / C; if (slope < G.STEEP) return out;
  const P = [[x, z, y[0]], [x + C, z, y[1]], [x, z + C, y[2]], [x + C, z + C, y[3]]], lo = Math.min(...y), hi = Math.max(...y);
  for (let k = Math.ceil(lo / G.STEP); k * G.STEP < hi; k++) { const L = k * G.STEP; if (slope > G.STEEPER && k & 1) continue; for (const T of [[P[0], P[1], P[2]], [P[1], P[3], P[2]]]) {
    const cut = []; for (let i = 0; i < 3; i++) { const a = T[i], b = T[(i + 1) % 3]; if (a[2] < L !== b[2] < L) { const [p, q] = a[2] < b[2] ? [a, b] : [b, a], t = (L - p[2]) / (q[2] - p[2]); cut.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } } if (cut.length < 2) continue;
    const [a, b] = cut; if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.02) out.push([a[0], a[1], b[0], b[1], L]);
  } }
  return out;
}
const LOOK = (id) => ({ colour: G.STONE[id % G.STONE.length], coat: COAT.STONE }), S0 = { accent: '#888888', frame: 0, door: 0, upper: 0, other: 0, ground: 0, seed: 0, band: 0 };
// one piece of wall: its two faces, its top, and its ends where it stops (1: at a, 2: at b)
export function buildWall(M, [ax, az, bx, bz, L], look, ends = 3, put = piece) {
  const l = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / l * G.WIDE / 2, nz = (bx - ax) / l * G.WIDE / 2, ya = L + wallTop(ax, az), yb = L + wallTop(bx, bz), y0 = L - G.DEEP, s = Math.abs(nx) > Math.abs(nz) ? az : ax, e = Math.abs(nx) > Math.abs(nz) ? bz : bx, k = s < e ? s : -s;
  const A = [ax + nx, az + nz], B = [bx + nx, bz + nz], C = [bx - nx, bz - nz], D = [ax - nx, az - nz], at = ([x, z], y) => [x, y, z], quad = (P, Q, yp, yq, u0) => put(M, S0, [at(P, y0), at(Q, y0), at(Q, yq), at(P, y0), at(Q, yq), at(P, yp)], [[u0, 0], [u0 + l, 0], [u0 + l, yq - y0], [u0, 0], [u0 + l, yq - y0], [u0, yp - y0]], look);
  quad(A, B, ya, yb, k); quad(C, D, yb, ya, k + 0.7); for (const [on, P, Q, y] of [[ends & 1, D, A, ya], [ends & 2, B, C, yb]]) if (on) put(M, S0, [at(P, y0), at(Q, y0), at(Q, y), at(P, y0), at(Q, y), at(P, y)], [[0, 0], [G.WIDE, 0], [G.WIDE, y - y0], [0, 0], [G.WIDE, y - y0], [0, y - y0]], look); put(M, S0, [at(A, ya), at(B, yb), at(C, yb), at(A, ya), at(C, yb), at(D, ya)], [[k, 0], [k + l, 0], [k + l, G.WIDE], [k, 0], [k + l, G.WIDE], [k, G.WIDE]], look);
}
// ---------- the vines ----------
// the pieces of a vineyard's rows within r of (x, z): fn(ax, az, bx, bz, n)
export function vineRows(g, x, z, r, fn) {
  if (!g.vines) return; const [ux, uz] = g.u, a0 = x * ux + z * uz, b0 = -x * uz + z * ux;
  for (let j = Math.ceil((b0 - r) / V.ROW); j * V.ROW <= b0 + r; j++) for (let i = Math.floor((a0 - r) / V.LONG); i * V.LONG <= a0 + r; i++) { const p = i * V.LONG, q = j * V.ROW, A = [p * ux - q * uz, p * uz + q * ux], B = [A[0] + V.LONG * ux, A[1] + V.LONG * uz]; if (depthIn(g, ...A) > V.IN && depthIn(g, ...B) > V.IN && Math.hypot((A[0] + B[0]) / 2 - x, (A[1] + B[1]) / 2 - z) < r) fn(...A, ...B, (i * 7349 + j * 9151) | 0); }
}
// (season: 'fall', their leaves turned; 'winter', none. near: in LUMPS pieces, each bush with its own shoots standing out of it; from afar one)
export function buildVine(M, [ax, az, bx, bz, n], ground, near = true, season = '', put = piece) {
  const ya = ground(ax, az), yb = ground(bx, bz); if (ya == null || yb == null) return false; const l = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / l, nz = (bx - ax) / l, look = { colour: V[season === 'fall' ? 'FALL' : 'GREEN'][Math.floor(lot(n, 221) * 3)], coat: COAT.LEAVES }, u0 = lot(n, 223) * 2, N = near ? V.LUMPS : 1;
  // its section f of the way along: thin and low at the post, full between; jagged, but the same for both pieces that meet there
  const cut = (i) => { const f = i / N, e = !near ? 0.6 : i === 0 || i === N ? 0.25 : 0.55 + 0.9 * lot(n * 8 + i, 224), h = V.TOP - 0.22 + 0.34 * e, w = V.WIDE / 2 * (0.62 + 0.55 * e), y = ya + (yb - ya) * f, lo = V.FROM + 0.2 * (0.8 - e), at = (o, up) => [ax + (bx - ax) * f + nx * o, y + up, az + (bz - az) * f + nz * o]; return [at(-w * 0.55, lo), at(-w, (lo + h) / 2), at(-w * 0.4, h), at(w * 0.4, h), at(w, (lo + h) / 2), at(w * 0.55, lo)]; };
  const wide = V.WIDE, V5 = [0, 0.55, 1.1, 1.1 + wide * 0.4, 1.65 + wide * 0.4, 2.2 + wide * 0.4]; let A = cut(0);
  if (season !== 'winter') for (let k = 0; k < N; k++) { const B = cut(k + 1), p = u0 + l * k / N, q = u0 + l * (k + 1) / N; for (let i = 1; i < 6; i++) put(M, S0, [A[i], B[i - 1], A[i - 1], A[i], B[i], B[i - 1]], [[p, V5[i]], [q, V5[i - 1]], [p, V5[i - 1]], [p, V5[i]], [q, V5[i]], [q, V5[i - 1]]], look); A = B; }
  const o = { colour: V.POST, coat: COAT.PLASTER }, t = 0.035; for (const [cx, cz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]].map((c, i, a) => [c, a[(i + 1) % 4]])) { const p = [ax + cx[0] * t, az + cx[1] * t], q = [ax + cz[0] * t, az + cz[1] * t], y0 = ya - 0.3, y1 = ya + V.TOP + 0.2; put(M, S0, [[q[0], y0, q[1]], [p[0], y0, p[1]], [p[0], y1, p[1]], [q[0], y0, q[1]], [p[0], y1, p[1]], [q[0], y1, q[1]]], [[0.07, 0], [0, 0], [0, 2], [0.07, 0], [0, 2], [0.07, 2]], o); }
  return true;
}
// ---------- in the world ----------
export class Groves {
  // o: { ground(x, z) -> m or null, free(x, z, r) -> no trail, road, house or water there, season() -> '', 'fall' or 'winter', mat: what houses wear }
  constructor(root, o) { this.root = root; this.o = o; this.fields = []; this.cells = new Map(); this.mesh = this.work = this.here = null; this.q = 'low'; this.wait = 0; this.stones = new Map(); }
  setQuality(name) { const q = G.R[name] ? name : 'low'; if (q !== this.q) { this.q = q; this.here = null; } }
  set(fields) { if (fields) this.fields = fields; this.cells.clear(); this.here = this.work = null; this.wait = 0; }
  // the groves that touch the square (x, z) lies in
  by(x, z) { const C = G.CELLS, i = Math.floor(x / C), j = Math.floor(z / C), k = i * 65536 + j; let a = this.cells.get(k); if (!a) { a = this.fields.filter((g) => i * C < g.box[2] && (i + 1) * C > g.box[0] && j * C < g.box[3] && (j + 1) * C > g.box[1]); if (this.cells.size > 20000) this.cells.clear(); this.cells.set(k, a); } return a; }
  // the one (x, z) lies in, or null
  at(x, z) { for (const g of this.by(x, z)) if (x > g.box[0] && x < g.box[2] && z > g.box[1] && z < g.box[3] && inside(g.rings, x, z)) return g; return null; }
  on(x, z) { return !!this.fields.length && !!this.at(x, z); }
  trees(x0, x1, z0, z1, fn) { for (const g of this.fields) olives(g, x0, x1, z0, z1, fn); }
  update(x, z) { if (!this.fields.length || this.work || this.here && Math.hypot(x - this.here[0], z - this.here[1]) < G.MOVE && this.season === this.o.season() && !(this.wait && performance.now() > this.wait)) return; this.here = [x, z]; this.wait = 0; this.work = this.make(x, z); }
  tick() { if (this.work && this.work.next().done) this.work = null; }
  *make(x, z) {
    const season = this.season = this.o.season(), R = G.R[this.q], C = G.CELL, M = mesh(), Y = new Map(), stones = new Map(), { ground, free } = this.o; let all = true, t0 = performance.now(); const over = () => { if (performance.now() - t0 < 0.6) return false; return true; };
    const h = (i, j) => { const k = i * 65536 + j; let v = Y.get(k); if (v === undefined) Y.set(k, (v = ground(i * C, j * C))); return v; };
    for (const g of this.fields) {
      if (Math.hypot(Math.max(g.box[0] - x, 0, x - g.box[2]), Math.max(g.box[1] - z, 0, z - g.box[3])) > R) continue;
      if (g.vines) { const L = []; vineRows(g, x, z, Math.min(R, 110), (...a) => L.push(a)); for (const p of L) { if (over()) { yield; t0 = performance.now(); } if (!free((p[0] + p[2]) / 2, (p[1] + p[3]) / 2, V.LONG / 2 + 0.5)) continue; if (!buildVine(M, p, ground, Math.hypot(p[0] - x, p[1] - z) < G.NEAR, season)) all = false; else keep(stones, p, V.WIDE / 2, 'the vines', V.TOP); } continue; }
      const look = LOOK(g.id), W = [], meet = new Map(), spot = (px, pz) => `${Math.round(px * 50)} ${Math.round(pz * 50)}`;
      for (let j = Math.floor(Math.max(g.box[1], z - R) / C); j * C < Math.min(g.box[3], z + R); j++) for (let i = Math.floor(Math.max(g.box[0], x - R) / C); i * C < Math.min(g.box[2], x + R); i++) {
        if (over()) { yield; t0 = performance.now(); } const cx = (i + 0.5) * C, cz = (j + 0.5) * C; if ((cx - x) ** 2 + (cz - z) ** 2 > R * R || !inside(g.rings, cx, cz)) continue;
        const y = [h(i, j), h(i + 1, j), h(i, j + 1), h(i + 1, j + 1)]; if (y.some((v) => v == null)) { all = false; continue; }
        for (const s of levels(i * C, j * C, y)) if (free((s[0] + s[2]) / 2, (s[1] + s[3]) / 2, Math.hypot(s[2] - s[0], s[3] - s[1]) / 2 + G.ROOM)) { W.push(s); for (const e of [spot(s[0], s[1]), spot(s[2], s[3])]) meet.set(e, (meet.get(e) || 0) + 1); }
      }
      for (const s of W) { if (over()) { yield; t0 = performance.now(); } buildWall(M, s, look, (meet.get(spot(s[0], s[1])) < 2 ? 1 : 0) + (meet.get(spot(s[2], s[3])) < 2 ? 2 : 0)); keep(stones, s, G.WIDE / 2, 'a dry stone wall', G.WALL[0] + G.WALL[1] / 2); }
    }
    yield; const old = this.mesh; this.mesh = null; this.stones = stones;
    if (M.pos.length) { const geo = facadeGeometry(M); yield; const m = this.mesh = new THREE.Mesh(geo, this.o.mat); m.name = 'groves'; m.matrixAutoUpdate = false; m.receiveShadow = m.castShadow = true; this.root.add(m); }
    if (old) { this.root.remove(old); old.geometry.dispose(); } if (!all) this.wait = performance.now() + 1500;   // (ground still coming in)
  }
  // what a rider at (x, y, z) has run into
  hit(x, y, z) { return struck(this.stones, this.o.ground, x, y, z); }
  dispose() { if (this.mesh) { this.root.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh = null; } this.fields = []; this.work = null; this.stones.clear(); this.cells.clear(); }
}
// what stands at (x, y, z) of all that was noted with keep()
export function struck(cells, ground, x, y, z) { for (const [ax, az, bx, bz, w, what, up] of cells.get(Math.floor(x / 4) * 65536 + Math.floor(z / 4)) || []) { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))), px = ax + dx * t, pz = az + dz * t; if (Math.hypot(px - x, pz - z) < w + 0.15) { const g = ground(px, pz); if (g != null && y < g + up) return what; } } return null; }
// noted in every square of 4 m it may be met in
export function keep(cells, [ax, az, bx, bz], w, what, up) { const s = [ax, az, bx, bz, w, what, up], m = w + 0.2; for (let i = Math.floor((Math.min(ax, bx) - m) / 4); i * 4 <= Math.max(ax, bx) + m; i++) for (let j = Math.floor((Math.min(az, bz) - m) / 4); j * 4 <= Math.max(az, bz) + m; j++) { const k = i * 65536 + j; let a = cells.get(k); if (!a) cells.set(k, (a = [])); a.push(s); } }
