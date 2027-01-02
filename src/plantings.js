// What people plant along the foot of their walls: a strip of dug earth with bushes in a row, many of them the ones that flower where you are
// (src/kin.js). Not before a door, a way out to the garden, a garage or a shop; low under the windows, taller between them and at the
// corners. planBeds is pure (tests/plantings.accuracy.test.js) and goes by the house and the map alone, so everybody has the same ones.
// The bushes are drawn with the wild ones (src/understory.js), in the same call; the earth goes into the houses' own mesh.
import { COAT } from './facade-paint.js';
import { lot } from './house-style.js';
import { holesOf } from './climbers.js';
import { bloomAt } from './kin.js';

export const BEDS = {
  FRONT: { east: 0.8, south: 0.7, sauerland: 0.65, riviera: 0.6, alps: 0.4, west: 0.5, highlands: 0.45, nordic: 0.35, japan: 0.45, cape: 0.65, desert: 0 },   // the share of the front walls that have one; the other walls: SIDE of it
  SIDE: 0.45, STEP: [0.72, 0.3], OUT: 0.62, WIDE: 1.15,   // m between two bushes: this and up to so much more; from the wall to their middle; how wide the earth is
  LEAST: 1.5, MOST: 26,                                   // m: a shorter piece of wall is left; bushes to one house
  DOOR: 0.55, SILL: 0.12, LOW: 0.42, HIGH: 1.25,          // m kept clear beside a door; below a window's sill; bushes are never lower or higher
  TALL: 0.92,                                             // m a bush of size 1 is high
  STEEP: 0.5, BLOOM: 0.55, SOIL: ['#43342a', '#4b3a2c', '#3b2e26'],
};
const pick = (id, k, L) => L[Math.floor(lot(id, k) * L.length)];
// b: a built house. ctx: { region, ground(x, z) -> m or null, free(x, z) -> may something be planted there }
// -> { runs: [[[x, z, y, nx, nz] ...]]: the middle of each strip of earth, at: [x, y, z, size, yaw, tone, high ...] of the bushes, colour } or null; undefined: the ground isn't there yet
export function planBeds(b, { region, ground, free }) {
  const S = b.style, r = b.ring, share = BEDS.FRONT[region] ?? 0.5; if (!S || !r || !share || S.hut || S.hall || b.church || (b.trades && b.trades.length) || b.base === undefined) return null;
  const n = r.length, runs = [], at = []; let missing = false;
  for (let i = 0; i < n; i++) {
    const A = r[i], B = r[(i + 1) % n], L = Math.hypot(B[0] - A[0], B[1] - A[1]); if (L < 2.6 || lot(b.id, 160 + i) >= share * (i === b.face ? 1 : BEDS.SIDE)) continue;
    const u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], N = [-u[1], u[0]], holes = holesOf(b, i), P = (s, o) => [A[0] + u[0] * s + N[0] * o, A[1] + u[1] * s + N[1] * o];
    // ground under the bed s along the wall, or null where nothing can grow: before a door, too far below the wall's foot, on somebody's way
    const bed = (s) => {
      const [x, z] = P(s, BEDS.OUT), y = ground(x, z), w = ground(...P(s, 0.1)); if (y == null || w == null) { missing = true; return null; }
      if (Math.abs(y - w) > BEDS.STEEP * BEDS.OUT || !free(x, z)) return null; if (holes.some(([a, c, lo, hi]) => s > a - BEDS.DOOR && s < c + BEDS.DOOR && lo < y + 0.35 && hi > y)) return null; return y;
    };
    const Q = 0.4, m = Math.floor((L - 0.3) / Q), ys = Array.from({ length: m + 1 }, (_, k) => bed(0.15 + k * Q));
    for (let k = 0; k <= m;) {
      if (ys[k] == null) { k++; continue; } let e = k; while (e < m && ys[e + 1] != null && Math.abs(ys[e + 1] - ys[e]) < BEDS.STEEP * Q) e++; const s0 = 0.15 + k * Q, s1 = 0.15 + e * Q;
      if (s1 - s0 >= BEDS.LEAST) {
        runs.push(Array.from({ length: e - k + 1 }, (_, j) => [...P(s0 + j * Q, BEDS.OUT), ys[k + j], N[0], N[1]]));
        // one kind of bush or two by turns, nearly evenly spaced
        const h = (q, j) => lot(b.id * 31 + i * 977 + k * 131 + q * 7919, j), two = h(0, 1) < 0.5, kin = [h(0, 2), h(0, 3)], blooms = [h(0, 4) < BEDS.BLOOM, h(0, 5) < BEDS.BLOOM]; let s = s0 + 0.35;
        for (let q = 0; s < s1 - 0.2 && at.length < BEDS.MOST * 7; q++) {
          const o = BEDS.OUT + (h(q, 6) - 0.5) * 0.2, y = ys[Math.min(e, k + Math.round((s - s0) / Q))], sill = holes.reduce((v, [a, c, lo, hi]) => (s > a - 0.35 && s < c + 0.35 && hi > y ? Math.min(v, lo - y - BEDS.SILL) : v), BEDS.HIGH), v = two ? q % 2 : 0;
          const high = Math.max(BEDS.LOW, Math.min(sill, (0.6 + 0.5 * kin[v]) * (0.85 + 0.3 * h(q, 7)))), size = Math.max(0.78, Math.min(1.2, 0.72 + high * 0.42)) * (0.92 + 0.16 * h(q, 8));
          // which bushes flower goes by the spot they stand on: a few centimetres this way or that, and it is as planted
          let [x, z] = P(s, o); for (let t = 0; t < 12; t++) { const [X, Z] = P(s + ((t % 4) - 1.5) * 0.045, o + (Math.floor(t / 4) - 1) * 0.045); if ((bloomAt(X, Z) >= 0) === blooms[v]) { x = X; z = Z; break; } }
          at.push(x, y, z, size, h(q, 9) * 6.283, 0.15 + 0.6 * kin[v] + 0.2 * h(q, 10), high); s += BEDS.STEP[0] + BEDS.STEP[1] * h(q, 11);
        }
      }
      k = e + 1;
    }
  }
  if (missing) return undefined; return at.length ? { runs, at: new Float32Array(at), colour: pick(b.id, 159, BEDS.SOIL) } : null;
}
// the dug earth into M, as src/buildings.js piece takes it: a low mound along each run, its edges in the ground
export function buildBeds(g, S, M, piece) {
  const w = BEDS.WIDE / 2, look = { colour: g.colour, coat: COAT.PLASTER }; let n = 0;
  for (const R of g.runs) for (let i = 1; i < R.length; i++) for (const [o0, y0, o1, y1] of [[-w, -0.02, 0, 0.07], [0, 0.07, w, -0.04]]) {
    const at = ([x, z, y, nx, nz], o, up) => [x + nx * o, y + up, z + nz * o], a = R[i - 1], b = R[i], A = at(a, o0, y0), B = at(b, o0, y0), C = at(b, o1, y1), D = at(a, o1, y1), up = (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]) > 0;
    const P = up ? [A, B, C, A, C, D] : [B, A, D, B, D, C]; piece(M, S, P, P.map((p) => [p[0], p[2]]), look); n += 2;
  }
  return n;
}
