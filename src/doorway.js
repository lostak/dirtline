// The way in: which way a house's road is, where its door stands in the wall, and the path from there to the road.
// Pure (tested); src/buildings.js puts the door towards the road, src/gardens.js lays the path into the houses' own meshes.
import { COAT } from './facade-paint.js';
import { lot } from './house-style.js';

export const DOORWAY = {
  LOOK: 45,                    // m within which a road is the house's own
  FACE: 4, FREE: [0.3, 0.9],   // how much a wall towards the road is wanted, against m of ground before it (3 a metre); no more where the ground stands this high at the wall
  W: 1.25, LIFT: 0.05, SINK: 0.01, STEP: 1.1,      // m: of a path, over the ground, its edges into it (no more: the land is drawn a little further off than it is), between two of its corners
  LONGEST: 26, STEEP: 0.5, ROUND: 1.5,             // m; rise over run; m it keeps from a corner it goes round
};
const KINDS = {   // [share of ten, coat, colours]
  alps: [[6, COAT.STONE, ['#9a958a', '#8b867c']], [4, COAT.GRAVEL, ['#a39b8b']]], highlands: [[5, COAT.STONE, ['#85827b']], [5, COAT.GRAVEL, ['#8f887b']]], desert: [[4, COAT.STONE, ['#b08a6c']], [6, COAT.GRAVEL, ['#b79273']]],
  other: [[5, COAT.STONE, ['#a09c93', '#938e84']], [5, COAT.GRAVEL, ['#a19a8d']]],
};
const clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v), away = new Set(['motorway', 'trunk']);
// the nearest point of these roads to (x, z): { x, z, d: m to its edge, r } or null
export function nearestRoad(roads, x, z) {
  let best = null; for (const r of roads) { if (r.yard || r.bridge || away.has(r.cls)) continue; for (let i = 1; i < r.pts.length; i++) { const [ax, az] = r.pts[i - 1], dx = r.pts[i][0] - ax, dz = r.pts[i][1] - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)), px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz) - r.w / 2; if (!best || d < best.d) best = { x: px, z: pz, d, r }; } }
  return best;
}
// which way its road is from a house: [x, z] of length 1, or null
export function streetOf(b, near) {
  let x = 0, z = 0; for (const p of b.outer) { x += p[0] / b.outer.length; z += p[1] / b.outer.length; } const q = nearestRoad(near(x, z, DOORWAY.LOOK), x, z); if (!q) return null; const L = Math.hypot(q.x - x, q.z - z); return L < 0.5 ? null : [(q.x - x) / L, (q.z - z) / L];
}
// how much the wall from a to b (as src/buildings.js winds them) is one for the door, for looking at the road; up: m the ground stands at it
export function faces(street, a, b, up) {
  if (!street) return 0; const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, F = DOORWAY.FREE; return DOORWAY.FACE * (street[0] * -(b[1] - a[1]) + street[1] * (b[0] - a[0])) / L * (1 - clamp((up - F[0]) / (F[1] - F[0])));
}
// the path of house b, from its door to its road: [[x, z] ...] or null. at: { door: [x, z, nx, nz] on the wall, looking out; corners: of the house, m round it;
// gate: [x, z] or null; roads: near it; free(x, z): nothing of the map there; inside(x, z): in this house }
export function planPath(at) {
  const [dx, dz, nx, nz] = at.door, from = [dx + nx * 0.9, dz + nz * 0.9], via = at.gate, q = nearestRoad(at.roads, ...(via || from)); if (!q || q.d < 0.3 && !via) return null;
  const to = via || (() => { const L = Math.hypot(q.x - from[0], q.z - from[1]) || 1, k = q.d / L; return [from[0] + (q.x - from[0]) * k, from[1] + (q.z - from[1]) * k]; })();
  const open = (a, b) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / 0.6)); for (let i = 0; i <= n; i++) if (at.inside(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n)) return false; return true; };
  const long = (P) => P.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1]) : 0), 0), C = at.corners; let best = null, L = Infinity;
  const look = (P) => { const l = long(P); if (l < L && P.every((p, i) => !i || open(P[i - 1], p))) { L = l; best = P; } };
  look([from, to]); if (!best) for (let i = 0; i < C.length; i++) { look([from, C[i], to]); for (const j of [i + 1, i + C.length - 1]) look([from, C[i], C[j % C.length], to]); }
  if (!best) return null; const end = [q.x, q.z], P = [[dx + nx * 0.1, dz + nz * 0.1], ...best]; if (via && q.d > 0.2) { const E = Math.hypot(end[0] - via[0], end[1] - via[1]) || 1, k = Math.min(1, q.d / E); P.push([via[0] + (end[0] - via[0]) * k, via[1] + (end[1] - via[1]) * k]); }
  if (long(P) > DOORWAY.LONGEST) return null;
  // corners cut, then a point every STEP
  const R = [P[0]]; for (let i = 1; i < P.length - 1; i++) for (const [o, w] of [[P[i - 1], 0], [P[i + 1], 1]]) { const l = Math.hypot(o[0] - P[i][0], o[1] - P[i][1]) || 1, k = Math.min(0.8, l * 0.45) / l; R.push([P[i][0] + (o[0] - P[i][0]) * k, P[i][1] + (o[1] - P[i][1]) * k]); } R.push(P[P.length - 1]);
  const out = [R[0]]; for (let i = 1; i < R.length; i++) { const [a, b] = [R[i - 1], R[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 0.05) continue; const n = Math.max(1, Math.round(l / DOORWAY.STEP)); for (let k = 1; k <= n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); }
  return out.length > 1 && out.slice(2, -1).every((p) => at.free(p[0], p[1])) ? out : null;
}
// what it is made of
export function pathLook(id, region) { let n = lot(id, 71) * 10; for (const [k, coat, colours] of KINDS[region] || KINDS.other) if ((n -= k) < 0) return { coat, colour: colours[Math.floor(lot(id, 72) * colours.length)] }; return { coat: COAT.GRAVEL, colour: '#a19a8d' }; }
// a path into M, as src/buildings.js piece takes it. Returns its metres; none where the ground is not there yet or too steep
export function buildPath(run, look, S, M, piece, ground) {
  const n = run.length, h = DOORWAY.W / 2, X = run.map((p, i) => { const a = run[Math.max(0, i - 1)], b = run[Math.min(n - 1, i + 1)], x = -(b[1] - a[1]), z = b[0] - a[0], l = Math.hypot(x, z) || 1, side = (k) => { const q = [p[0] + x / l * h * k, p[1] + z / l * h * k]; return [q[0], ground(q[0], q[1]), q[1]]; }; return [side(1), side(-1)]; });
  for (let i = 0; i < n; i++) { if (X[i][0][1] == null || X[i][1][1] == null) return 0; if (i > 0) { const d = Math.hypot(run[i][0] - run[i - 1][0], run[i][1] - run[i - 1][1]); if (Math.abs(X[i][0][1] + X[i][1][1] - X[i - 1][0][1] - X[i - 1][1][1]) / 2 > DOORWAY.STEEP * d + 0.05) return 0; } }
  const up = (p, y) => [p[0], p[1] + y, p[2]], quad = (A, B, C, D, s0, s1, v0, v1) => piece(M, S, [A, B, C, A, C, D], [[s0, v0], [s1, v0], [s1, v1], [s0, v0], [s1, v1], [s0, v1]], look), T = DOORWAY.LIFT, B = -DOORWAY.SINK; let s = 0;
  for (let i = 1; i < n; i++) { const [a, b] = X[i - 1], [c, d] = X[i], e = s + Math.hypot(run[i][0] - run[i - 1][0], run[i][1] - run[i - 1][1]); quad(up(a, T), up(c, T), up(d, T), up(b, T), s, e, 0, 2 * h); quad(up(a, B), up(c, B), up(c, T), up(a, T), s, e, -0.2, 0); quad(up(d, B), up(b, B), up(b, T), up(d, T), e, s, -0.2, 0); s = e; }
  return s;
}
