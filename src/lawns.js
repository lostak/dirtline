// Lawns. A satellite photo of a mountain town in the West shows dry ground, and so every house there stood on bare gravel; round real ones it
// is watered and mown. A garden's land (src/gardens.js planGarden) is laid with grass from the house to the fence, in the stripes a mower
// leaves, following the ground. It goes into the house's own mesh, so it costs no draw call. Pure (tests/lawns.accuracy.test.js).
import { COAT } from './facade-paint.js';
import { lot } from './house-style.js';

export const LAWNS = {
  SHARE: { west: 0.76, east: 0.88, south: 0.85, alps: 0.88, sauerland: 0.88, highlands: 0.85, nordic: 0.85, riviera: 0.3, japan: 0.3, cape: 0.6, desert: 0.1 },   // of the houses
  HOUSE: [45, 1800],                            // m2 of a house that has one
  ROOM: [7, 6],                                 // m of it round a house without a fence, and by how much that varies; the street and the neighbours end it sooner
  CELL: 2.8, IN: 0.3, UP: 0.02, STEEP: 0.5,      // m: a piece of it; how far inside the land it ends; over the ground (under a path: DOORWAY.LIFT); no steeper
  LEAST: 32, ASK: 3.5, LESS: [0, 1.5, 3, 4.5],  // m2 that are worth it; m between the places along its edge where the way must be free; m it may draw back all round for that
  GREENS: { west: ['#788d5a', '#829262', '#708855'], desert: ['#879262'], riviera: ['#7f905e'], other: ['#6d8850', '#768e56', '#66804c'] }, STRIPE: 1.1,
  // its rim: blades that hang over the edge, and longer ones the mower can't get at along walls and paths. EVERY: m from one to the next; WIDE: at its
  // foot (on average as much as EVERY: they hide the edge between them); HANG: how high it starts and how far out it falls; STAND: how high up the wall and how far from it
  RIM: { EVERY: 0.06, WIDE: 0.05, HANG: [0.04, 0.04, 0.15], STAND: [0.05, 0.15, 0.09], PATH: [0.05, 0.1, 0.05] },
};
// cut a shape [[x, z] ...] by n . p >= d
const cut = (S, nx, nz, d) => { const out = []; for (let i = 0; i < S.length; i++) { const a = S[i], b = S[(i + 1) % S.length], fa = a[0] * nx + a[1] * nz - d, fb = b[0] * nx + b[1] * nz - d; if (fa >= 0) out.push(a); if (fa * fb < 0) { const t = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } } return out; };
export const areaOf = (S) => S.reduce((s, p, i) => { const q = S[(i + 1) % S.length]; return s + (p[0] * q[1] - q[0] * p[1]) / 2; }, 0);
// the same shape, smaller by m all round (it bulges everywhere: a garden's land is cut by straight lines)
export function within(S, m) { const w = Math.sign(areaOf(S)); let out = S; for (let i = 0; i < S.length && out.length; i++) { const a = S[i], b = S[(i + 1) % S.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1e-6) continue; const nx = -(b[1] - a[1]) / L * w, nz = (b[0] - a[0]) / L * w; out = cut(out, nx, nz, a[0] * nx + a[1] * nz + m); } return out; }
export const inside = (S, x, z) => { const w = Math.sign(areaOf(S)); for (let i = 0; i < S.length; i++) { const a = S[i], b = S[(i + 1) % S.length]; if (((b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0])) * w < 0) return false; } return S.length > 2; };

// may house b have one at all? (not a shop, a church, a shed or a hall)
export const lawnFor = (b, R, region) => { const a = 4 * R.hl * R.hw; return !(b.trades && b.trades.length) && !b.church && a >= LAWNS.HOUSE[0] && a <= LAWNS.HOUSE[1] && lot(b.id, 101) < (LAWNS.SHARE[region] ?? LAWNS.SHARE.west); };
// the lawn of house b on its land, or null: { shape, colour, light, turned: the mower went across the house }. R: the house (rectOf); free(x, z): nothing of the map or the trails there
export function planLawn(b, land, R, { region, free }) {
  if (!land || !lawnFor(b, R, region)) return null;
  // (where a trail, a lift or water crosses the land the lawn ends before it: smaller all round, until its edge is free)
  const clear = (S) => { for (let i = 0; i < S.length; i++) { const a = S[i], c = S[(i + 1) % S.length], n = Math.max(1, Math.ceil(Math.hypot(c[0] - a[0], c[1] - a[1]) / LAWNS.ASK)); for (let k = 0; k < n; k++) if (!free(a[0] + (c[0] - a[0]) * k / n, a[1] + (c[1] - a[1]) * k / n)) return false; } return true; };
  let shape = null; for (const m of LAWNS.LESS) { const S = within(land, LAWNS.IN + m); if (S.length < 3 || Math.abs(areaOf(S)) - 4 * R.hl * R.hw < LAWNS.LEAST) return null; if (clear(S)) { shape = S; break; } }
  if (!shape) return null;
  const G = LAWNS.GREENS[region] || LAWNS.GREENS.other; return { shape, house: b.outer, colour: G[Math.floor(lot(b.id, 102) * G.length)], turned: lot(b.id, 103) < 0.4 };
}
const inWalls = (P, x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > z) !== (P[j][1] > z) && x < (P[j][0] - P[i][0]) * (z - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
const lighter = (hex, k) => '#' + [1, 3, 5].map((i) => Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * k)).toString(16).padStart(2, '0')).join('');
// it, into M as src/buildings.js piece takes it. Returns its pieces; ground(x, z) -> m or null
export function buildLawn(g, R, S, M, piece, ground) {
  const [u, v] = g.turned ? [R.v, R.u] : [R.u, R.v], [hu, hv] = g.turned ? [R.hw, R.hl] : [R.hl, R.hw], C = LAWNS.CELL, A = g.shape.map((p) => (p[0] - R.c[0]) * u[0] + (p[1] - R.c[1]) * u[1]), B = g.shape.map((p) => (p[0] - R.c[0]) * v[0] + (p[1] - R.c[1]) * v[1]);
  const local = g.shape.map((p, i) => [A[i], B[i]]), way = Math.sign(areaOf(local)), look = { colour: g.colour, coat: COAT.LAWN, accent: lighter(g.colour, LAWNS.STRIPE) }, hand = u[0] * v[1] - u[1] * v[0]; let count = 0;
  const seen = new Map(), at = (a, b) => { const k = Math.round(a * 50) * 1e5 + Math.round(b * 50); let p = seen.get(k); if (!p) { const x = R.c[0] + u[0] * a + v[0] * b, z = R.c[1] + u[1] * a + v[1] * b, y = ground(x, z); seen.set(k, (p = [x, y == null ? null : y + LAWNS.UP, z])); } return p; };
  for (let i = Math.floor(Math.min(...A) / C); i * C < Math.max(...A); i++) for (let j = Math.floor(Math.min(...B) / C); j * C < Math.max(...B); j++) {
    const a0 = i * C, a1 = a0 + C, b0 = j * C, b1 = b0 + C; if (a0 > -hu && a1 < hu && b0 > -hv && b1 < hv && [[a0, b0], [a1, b0], [a1, b1], [a0, b1], [a0 + C / 2, b0 + C / 2]].every(([p, q]) => inWalls(g.house, R.c[0] + u[0] * p + v[0] * q, R.c[1] + u[1] * p + v[1] * q))) continue;   // (under the house)
    let P = [[a0, b0], [a1, b0], [a1, b1], [a0, b1]]; for (let k = 0; k < local.length && P.length > 2; k++) { const p = local[k], q = local[(k + 1) % local.length], nx = -(q[1] - p[1]) * way, nz = (q[0] - p[0]) * way; P = cut(P, nx, nz, p[0] * nx + p[1] * nz); }
    if (P.length < 3) continue; const Q = P.map((p) => at(p[0], p[1])); if (Q.some((p) => p[1] == null)) continue; const ys = Q.map((p) => p[1]); if (Math.max(...ys) - Math.min(...ys) > LAWNS.STEEP * C * 1.2) continue;
    // (P goes round towards v from u; seen from above that is the way three.js wants it when hand < 0)
    for (let k = 1; k < P.length - 1; k++) { const T = hand < 0 ? [0, k, k + 1] : [0, k + 1, k]; piece(M, S, T.map((t) => Q[t]), T.map((t) => P[t]), look); count++; }
  }
  return count;
}

const odd = (i, k) => { let h = (Math.imul(i + 11, 374761393) + Math.imul(k + 1, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export const fromLine = (P, x, z) => { let d = Infinity; for (let i = 1; i < P.length; i++) { const [ax, az] = P[i - 1], dx = P[i][0] - ax, dz = P[i][1] - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); d = Math.min(d, Math.hypot(x - ax - dx * t, z - az - dz * t)); } return d; };
// the rim of lawn g, a blade a triangle, into a mesh drawn from near by only. path: { run: [[x, z] ...], half: m } across it, or null. Returns how many
export function buildRim(g, R, S, M, piece, ground, path = null) {
  const T = LAWNS.RIM, way = Math.sign(areaOf(g.shape)), look = { colour: g.colour, coat: COAT.LAWN, accent: lighter(g.colour, LAWNS.STRIPE) }, [u, v] = g.turned ? [R.v, R.u] : [R.u, R.v]; let count = 0;
  const on = (x, z) => path && fromLine(path.run, x, z) < path.half + 0.12, own = (x, z) => [(x - R.c[0]) * u[0] + (z - R.c[1]) * u[1], (x - R.c[0]) * v[0] + (z - R.c[1]) * v[1]];
  // one blade: its foot [x, z] and the way along the edge e, the way it falls or leans n; y0, y1 over the ground, `out` along n from foot to tip
  const blade = (x, z, e, n, y0, y1, out, k) => {
    const h = ground(x, z), tx = x + n[0] * out + e[0] * (odd(k, 3) - 0.5) * 0.16, tz = z + n[1] * out + e[1] * (odd(k, 3) - 0.5) * 0.16, ht = ground(tx, tz); if (h == null || ht == null || Math.abs(h - ht) > 0.25) return;
    const w = T.WIDE / 2 * (0.6 + 0.8 * odd(k, 4)), A = [x - e[0] * w, h + y0, z - e[1] * w], B = [x + e[0] * w, h + y0, z + e[1] * w], C = [tx, ht + y1, tz], P = (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]) > 0 ? [A, B, C] : [B, A, C]; piece(M, S, P, P.map((p) => own(p[0], p[2])), look); count++;
  };
  const along = (a, b, fn) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.2) return; const e = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n = Math.round(L / T.EVERY); for (let i = 0; i < n; i++) { const t = (i + 0.5) * L / n; fn(a[0] + e[0] * t, a[1] + e[1] * t, e, i); } };
  g.shape.forEach((a, i) => { const b = g.shape[(i + 1) % g.shape.length]; along(a, b, (x, z, e, k) => { const q = k + i * 911; if (!on(x, z) && !inWalls(g.house, x, z)) { const n = [e[1] * way, -e[0] * way], back = 0.05 * odd(q, 5); blade(x - n[0] * back, z - n[1] * back, e, n, T.HANG[0] * (0.6 + 0.8 * odd(q, 6)), -0.02, T.HANG[1] + (T.HANG[2] - T.HANG[1]) * odd(q, 1) ** 2 + back, q); } }); });
  // against the walls (a way out of the house is the way the grass is), and the edges of the path
  const H = g.house, hw = Math.sign(areaOf(H)), stand = ([lo, hi, off], x, z, e, n, q) => { const X = x + n[0] * off, Z = z + n[1] * off; if (inside(g.shape, X, Z)) blade(X, Z, e, [-n[0], -n[1]], 0, lo + (hi - lo) * odd(q, 2) ** 1.5, off * 0.8, q); };
  H.forEach((a, i) => { const b = H[(i + 1) % H.length]; along(a, b, (x, z, e, k) => { const n = [e[1] * hw, -e[0] * hw]; if (!on(x + n[0] * 0.2, z + n[1] * 0.2)) stand(T.STAND, x, z, e, n, k + i * 577 + 30000); }); });
  if (path) for (let i = 1; i < path.run.length; i++) for (const sd of [1, -1]) { const [a, b] = [path.run[i - 1], path.run[i]], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = [-(b[1] - a[1]) / L * sd, (b[0] - a[0]) / L * sd], o = (p) => [p[0] + n[0] * path.half, p[1] + n[1] * path.half]; along(o(a), o(b), (x, z, e, k) => { if (!inWalls(H, x, z)) stand(T.PATH, x, z, e, n, k + i * 211 + (sd > 0 ? 60000 : 70000)); }); }
  return count;
}
