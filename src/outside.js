// What people keep outside: trampolines, swings, garden tables, beds of vegetables, sheds, washing on the line.
// planOutside is pure (tested) and asks the map alone, so everybody has the same things in the same places: behind the house or beside it,
// off the roads, trails, hedges and neighbours. src/gardens.js knows where they stand (they are solid) and builds them into the houses' own meshes.
import { COAT, BAY } from './facade-paint.js';
import { lot } from './house-style.js';

// R: m of ground it takes, HIT: how wide it is to run into, H: how high (one can jump over it), ON: nothing grows there, DARK: its shadow, half its width and how high what throws it is, name: what one has hit
export const OUTSIDE = {
  trampoline: { R: 1.9, HIT: 1.55, H: 0.95, DARK: [1.45, 0.88], name: 'a trampoline' }, swing: { R: 1.7, HIT: 1.2, H: 2.1, DARK: [0.3, 0.4], name: 'a swing' }, table: { R: 1.5, HIT: 0.95, H: 0.8, ON: true, DARK: [0.95, 0.9], name: 'a garden table' },
  beds: { R: 1.5, HIT: 1.1, H: 0.45, ON: true, DARK: [1.1, 0.35], name: 'a vegetable bed' }, shed: { R: 1.8, HIT: 1.35, H: 2.1, ON: true, DARK: [1.15, 2.1], name: 'a shed' }, washing: { R: 1.6, HIT: 0.3, H: 1.9, DARK: [0.85, 1.4], name: 'a washing line' },
};
export const KEEP = {
  AREA: [45, 420], MOST: 3, TRIES: 12, FAR: 5,   // m2 of a house that has any; things a house; places looked at for each; m past the path round the house
  WALL: 2.25, HEDGE: 0.35, APART: 0.6,           // m free along the house's walls (the way round it: src/doorway.js), to a hedge, between two things
  STEEP: 0.3, DEEP: 0.5,                         // rise over run it can stand on; m its feet go down
};
const KINDS = {   // shares
  alps: [[3, 'table'], [2, 'beds'], [2, 'swing'], [2, 'trampoline'], [2, 'shed'], [2, 'washing']], desert: [[4, 'table'], [1, 'shed'], [1, 'trampoline']], highlands: [[2, 'shed'], [3, 'washing'], [2, 'beds'], [2, 'trampoline'], [1, 'swing']],
  riviera: [[4, 'table'], [4, 'washing'], [3, 'beds'], [1, 'shed']], other: [[3, 'trampoline'], [3, 'table'], [2, 'swing'], [2, 'shed'], [1, 'beds'], [1, 'washing']],
};
export const kindAt = (region, h) => { const K = KINDS[region] || KINDS.other; let n = h * K.reduce((s, k) => s + k[0], 0); for (const [k, name] of K) if ((n -= k) < 0) return name; return K[0][1]; };
// m from (x, z) to the box R (rectOf): below 0 inside
export const toBox = (R, x, z) => { const X = x - R.c[0], Z = z - R.c[1], a = Math.abs(X * R.u[0] + Z * R.u[1]) - R.hl, b = Math.abs(X * R.v[0] + Z * R.v[1]) - R.hw; return a > 0 && b > 0 ? Math.hypot(a, b) : Math.max(a, b); };
const toLine = (p, q, x, z) => { const dx = q[0] - p[0], dz = q[1] - p[1], t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - p[0] - dx * t, z - p[1] - dz * t); };
// the things of house b (R: its box) -> [{ kind, x, z, u: [x, z] which way it is turned, id }]. at: { region, street: [x, z] towards its road or null, houses: [boxes of its neighbours],
// hedges: [{ run: [[x, z] ...], W }], free(x, z): nothing of the map's there }
export function planOutside(b, R, at) {
  const a = 4 * R.hl * R.hw, out = []; if (b.trades && b.trades.length || b.church || a < KEEP.AREA[0] || a > KEEP.AREA[1]) return out;
  const n = Math.floor(lot(b.id, 81) * (KEEP.MOST + 1)), sides = [[R.u, R.hl, R.v, R.hw], [R.u.map((v) => -v), R.hl, R.v, R.hw], [R.v, R.hw, R.u, R.hl], [R.v.map((v) => -v), R.hw, R.u, R.hl]].filter(([w]) => !at.street || w[0] * at.street[0] + w[1] * at.street[1] < 0.45);
  for (let i = 0; i < n && sides.length; i++) {
    const kind = kindAt(at.region, lot(b.id, 82 + i)), T = OUTSIDE[kind]; if (out.some((o) => o.kind === kind)) continue;
    for (let k = 0; k < KEEP.TRIES; k++) {
      const h = (j) => lot(b.id, 90 + i * 40 + k * 3 + j), [w, half, l, wide] = sides[Math.floor(h(0) * sides.length)], off = half + KEEP.WALL + T.R + h(1) * KEEP.FAR, s = (h(2) * 2 - 1) * (wide + 1.5), x = R.c[0] + w[0] * off + l[0] * s, z = R.c[1] + w[1] * off + l[1] * s, own = toBox(R, x, z);
      if (at.houses.some((q) => { const d = toBox(q, x, z); return d < T.R + 1 || d < own + T.R; }) || at.hedges.some(({ run, W }) => run.some((p, j) => j && toLine(run[j - 1], p, x, z) < T.R + W / 2 + KEEP.HEDGE)) || out.some((o) => Math.hypot(o.x - x, o.z - z) < OUTSIDE[o.kind].R + T.R + KEEP.APART)) continue;
      if (![[0, 0], [T.R, 0], [-T.R, 0], [0, T.R], [0, -T.R]].every(([p, q]) => at.free(x + p, z + q))) continue;
      const turn = (lot(b.id, 85 + i) - 0.5) * 0.5, c = Math.cos(turn), d = Math.sin(turn); out.push({ kind, x, z, u: [R.u[0] * c - R.u[1] * d, R.u[1] * c + R.u[0] * d], id: b.id + i }); break;
    }
  }
  return out;
}
// how high the ground is where a thing stands, or null: not known yet, or too steep for it
export function footing(o, ground) {
  const r = OUTSIDE[o.kind].HIT, y = ground(o.x, o.z); if (y == null) return null; let lo = y, hi = y; for (const [p, q] of [[r, 0], [-r, 0], [0, r], [0, -r]]) { const g = ground(o.x + p, o.z + q); if (g == null) return null; lo = Math.min(lo, g); hi = Math.max(hi, g); } return hi - lo > KEEP.STEEP * 2 * r ? null : (y + hi) / 2;
}
// at the wall with the door: a bench beside it, and the bins at the corner, for a built house. door: { x, z, nx, nz } on that wall (src/buildings.js doorOf)
// -> [{ kind, x, z, u, id, y }], each on the ground there; none where the ground is well over the floor or falls away, or in front of a garage
export const ATWALL = { BENCH: { alps: 0.6, highlands: 0.5, other: 0.35 }, BINS: 0.45, GROUND: [-0.9, 0.25], WIDE: { bench: 0.75, bins: 0.63 } };
export function atWall(b, door, region, ground) {
  const S = b.style, out = []; if (!door || S.hut || S.hall || b.church || b.trades && b.trades.length || S.ground === BAY.GARAGE) return out; const [A, B] = b.front, L = Math.hypot(B[0] - A[0], B[1] - A[1]); if (L < 5) return out;
  const u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], s = (door.x - A[0]) * u[0] + (door.z - A[1]) * u[1], sd = L - s > s ? 1 : -1, room = sd > 0 ? L - s : s, id = b.id;
  const set = (kind, m) => { const x = A[0] + u[0] * m, z = A[1] + u[1] * m, w = ATWALL.WIDE[kind], Y = [-w, 0, w].map((a) => ground(x + u[0] * a + door.nx * 0.4, z + u[1] * a + door.nz * 0.4)); if (Y.some((y) => y == null || y - b.base - (b.doorUp || 0) < ATWALL.GROUND[0] || y - b.base - (b.doorUp || 0) > ATWALL.GROUND[1]) || Math.abs(Y[2] - Y[0]) > 0.35 * w) return; out.push({ kind, x, z, u, id, y: Math.max(...Y) }); };
  if (room > 3.2 && lot(id, 44) < (ATWALL.BENCH[region] || ATWALL.BENCH.other)) set('bench', s + sd * Math.min(room - 1, 1.9 + 0.5 * lot(id, 45)));
  if (lot(id, 47) < ATWALL.BINS) { const m = sd > 0 ? 0.95 : L - 0.95; if (Math.abs(m - s) > 0.95 + ATWALL.WIDE.bins) set('bins', m); }
  return out;
}
const pick = (id, k, L) => L[Math.floor(lot(id, k) * L.length)];
// what the things people own are put together of: flat pieces, boxes and poles of something that stands at o (x, z, u: which way it is turned; tilt: rise over run along u) on y. [along, up, across]
export function kitOf(o, y, S, M, piece) {
  const [ux, uz] = o.u, P = (a, h, w) => [o.x + ux * a - uz * w, y + h + (o.tilt || 0) * a, o.z + uz * a + ux * w], C = (colour, coat = COAT.PLASTER) => ({ colour, coat }), D = -KEEP.DEEP;
  // a flat piece with four corners, seen from the side `way` points to [along, up, across]; both: from the other too
  const face = (way, Q, look, s = 1, t = 1, both = false) => {
    const [A, B, , E] = Q, e = [0, 1, 2].map((i) => B[i] - A[i]), f = [0, 1, 2].map((i) => E[i] - A[i]), W = [ux * way[0] - uz * way[2], way[1], uz * way[0] + ux * way[2]], d = (e[1] * f[2] - e[2] * f[1]) * W[0] + (e[2] * f[0] - e[0] * f[2]) * W[1] + (e[0] * f[1] - e[1] * f[0]) * W[2];
    const put = ([a, b, c, g]) => piece(M, S, [a, b, c, a, c, g], [[0, 0], [s, 0], [s, t], [0, 0], [s, t], [0, t]], look), back = [Q[1], Q[0], Q[3], Q[2]]; put(d < 0 ? back : Q); if (both) put(d < 0 ? Q : back);
  };
  // a box from corner to corner
  const box = (a0, a1, h0, h1, w0, w1, look, lid = true, floor = false) => {
    const L = a1 - a0, H = h1 - h0, W = w1 - w0; for (const [w, k] of [[w0, -1], [w1, 1]]) face([0, 0, k], [P(a0, h0, w), P(a1, h0, w), P(a1, h1, w), P(a0, h1, w)], look, L, H); for (const [a, k] of [[a0, -1], [a1, 1]]) face([k, 0, 0], [P(a, h0, w0), P(a, h0, w1), P(a, h1, w1), P(a, h1, w0)], look, W, H);
    if (lid) face([0, 1, 0], [P(a0, h1, w0), P(a1, h1, w0), P(a1, h1, w1), P(a0, h1, w1)], look, L, W); if (floor) face([0, -1, 0], [P(a0, h0, w0), P(a1, h0, w0), P(a1, h0, w1), P(a0, h0, w1)], look, L, W);
  };
  // a pole from one point to another, leaning along or across: [along, up, across] at both ends
  const pole = (p, q, r, look) => { const flat = Math.abs(p[1] - q[1]) < 0.01, long = flat && Math.abs(p[0] - q[0]) > Math.abs(p[2] - q[2]), X = flat ? (long ? [[0, r, 0], [0, 0, r]] : [[0, r, 0], [r, 0, 0]]) : [[r, 0, 0], [0, 0, r]], at = (c, i, j) => P(...c.map((v, k) => v + X[0][k] * i + X[1][k] * j)), L = Math.hypot(...p.map((v, k) => q[k] - v)); for (const k of [1, -1]) { face(X[0].map((v) => v * k), [at(p, k, -1), at(p, k, 1), at(q, k, 1), at(q, k, -1)], look, 2 * r, L); face(X[1].map((v) => v * k), [at(p, -1, k), at(p, 1, k), at(q, 1, k), at(q, -1, k)], look, 2 * r, L); } };
  const round = (n, r, h, turn = 0) => Array.from({ length: n }, (_, i) => { const a = (i + turn) / n * Math.PI * 2; return [Math.cos(a) * r, h, Math.sin(a) * r]; });
  const wood = C(pick(o.id, 1, ['#8a6d4d', '#7a624a', '#94795a', '#6d5a48']), COAT.BOARDS), steel = C('#8f9599');
  return { P, C, D, face, box, pole, round, wood, steel };
}
// where one sits at it, as Shape.seat has them (src/walkers.js: who does); y: what it stands on
export function seatsOf(o, y) {
  const [ux, uz] = o.u, at = (kind, k, a, h, w, f) => ({ kind, id: o.id, k, x: o.x + ux * a - uz * w, y: y + h, z: o.z + uz * a + ux * w, fx: -uz * f, fz: ux * f });
  if (o.kind === 'table') return [[-0.42, -0.66], [0.42, -0.66], [-0.42, 0.66], [0.42, 0.66]].map(([a, w], k) => at('garden', k, a, 0.46, w, -Math.sign(w))); if (o.kind === 'bench') return [-0.36, 0.36].map((a, k) => at('porch', k, a, 0.46, 0.27, 1)); return [];
}
// one of them into M, as src/buildings.js piece takes it, standing on y; snow: nobody hangs out the washing then, and the parasol is indoors
export function buildThing(o, y, S, M, piece, snow = false) {
  const { P, C, D, face, box, pole, round, wood, steel } = kitOf(o, y, S, M, piece);
  if (o.kind === 'trampoline') {
    const pad = C(pick(o.id, 2, ['#2f5f9e', '#3f7d46', '#2f5f9e', '#a8413a'])), n = 10, h = 0.88, A = round(n, 1.55, h), B = round(n, 1.27, h + 0.02);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, m = [A[i][0] + A[j][0], 0, A[i][2] + A[j][2]]; face([0, 1, 0], [A[i], A[j], B[j], B[i]].map((p) => P(...p)), pad, 0.9, 0.28); face(m, [[A[i][0], h - 0.12, A[i][2]], [A[j][0], h - 0.12, A[j][2]], A[j], A[i]].map((p) => P(...p)), pad, 0.9, 0.12);
      if (i % 2 === 0) { face([0, 1, 0], [[0, h - 0.02, 0], B[i], B[j], B[(i + 2) % n]].map((p) => P(...p)), C('#23262a'), 1, 1); pole([A[i][0], D, A[i][2]], [A[i][0], 2.35, A[i][2]], 0.022, steel); }
    }
    const T = round(n, 1.55, 2.33); for (let i = 0; i < n; i += 2) face([T[i][0], 0, T[i][2]], [T[i], T[(i + 2) % n], [T[(i + 2) % n][0], 2.28, T[(i + 2) % n][2]], [T[i][0], 2.28, T[i][2]]].map((p) => P(...p)), pad, 1.8, 0.05, true);
  } else if (o.kind === 'swing') {
    const bar = lot(o.id, 3) < 0.6 ? wood : C('#b8473c'), seat = C(pick(o.id, 4, ['#2f5f9e', '#c9a233', '#a8413a'])); pole([-1.45, 2.1, 0], [1.45, 2.1, 0], 0.045, bar);
    for (const a of [-1.4, 1.4]) for (const w of [-0.85, 0.85]) pole([a, D, w * 1.2], [a, 2.1, 0], 0.045, bar);
    for (const a of [-0.62, 0.62]) { box(a - 0.22, a + 0.22, 0.45, 0.49, -0.1, 0.1, seat, true, true); for (const s of [-0.21, 0.21]) pole([a + s, 0.48, 0], [a + s, 2.1, 0], 0.009, C('#5c5f62')); }
  } else if (o.kind === 'table') {
    // a table with its benches in one, and a parasol through it
    for (const w of [-0.24, 0, 0.24]) box(-0.85, 0.85, 0.7, 0.745, w - 0.11, w + 0.11, wood, true, true); for (const w of [-0.68, 0.68]) box(-0.85, 0.85, 0.42, 0.46, w - 0.13, w + 0.13, wood, true, true);
    for (const a of [-0.6, 0.6]) { box(a - 0.03, a + 0.03, 0.34, 0.42, -0.78, 0.78, wood); for (const w of [-1, 1]) pole([a, D, w * 0.6], [a, 0.7, w * 0.2], 0.035, wood); }
    if (!snow && lot(o.id, 5) < 0.7) {
      const cloth = C(pick(o.id, 6, ['#d9cfb4', '#b0483f', '#4d7351', '#e2ddcd', '#c98a3a'])), n = 8, E = round(n, 1.45, 2.1, 0.5), top = [0, 2.5, 0]; pole([0, 0.74, 0], [0, 2.5, 0], 0.02, steel);
      for (let i = 0; i < n; i++) { const p = E[i], q = E[(i + 1) % n], m = [(p[0] + q[0]) / 2, 0, (p[2] + q[2]) / 2]; face([m[0] * 0.3, 1, m[2] * 0.3], [p, q, top, top].map((v) => P(...v)), cloth, 1.1, 1.4, true); face(m, [[p[0], 1.96, p[2]], [q[0], 1.96, q[2]], q, p].map((v) => P(...v)), cloth, 1.1, 0.14, true); }
    }
  } else if (o.kind === 'beds') {
    for (const [w, k] of [[-0.62, 7], [0.62, 8]]) { box(-1.05, 1.05, D, 0.34, w - 0.42, w + 0.42, wood, false); face([0, 1, 0], [P(-1.05, 0.29, w - 0.42), P(1.05, 0.29, w - 0.42), P(1.05, 0.29, w + 0.42), P(-1.05, 0.29, w + 0.42)], C('#4a3a2b'), 2.1, 0.84); if (!snow) for (let i = 0; i < 3; i++) { const a = -0.7 + i * 0.7, h = 0.42 + 0.3 * lot(o.id + i, k), r = 0.2 + 0.1 * lot(o.id + i, k + 2); box(a - r, a + r, 0.28, h, w - 0.32, w + 0.32, C(pick(o.id + i, k + 4, ['#4f7a35', '#6c8f3e', '#3f6a3a', '#7a8a3c']), COAT.LEAVES)); } }
  } else if (o.kind === 'shed') {
    const wall = C(pick(o.id, 9, ['#7a624a', '#8d7a63', '#5f6f63', '#6e4a3a']), COAT.BOARDS), roof = C('#5a5650', COAT.SEAM), a = 1.15, w = 0.9, e = 1.85, r = 2.35, O = 0.18; box(-a, a, D, e, -w, w, wall, false);
    for (const k of [-1, 1]) { piece(M, S, k > 0 ? [P(a, e, -w), P(a, r, 0), P(a, e, w)] : [P(-a, e, w), P(-a, r, 0), P(-a, e, -w)], [[0, 0], [w, r - e], [2 * w, 0]], wall); const low = e - O * (r - e) / w, R = [P(-a - O, low, k * (w + O)), P(a + O, low, k * (w + O)), P(a + O, r, 0), P(-a - O, r, 0)]; face([0, 1, k], R, roof, 2 * a, 1.2, true); }
    face([0, 0, 1], [P(-0.4, 0.04, w + 0.015), P(0.4, 0.04, w + 0.015), P(0.4, 1.75, w + 0.015), P(-0.4, 1.75, w + 0.015)], C('#4a3c30', COAT.BOARDS), 0.8, 1.7);
  } else if (o.kind === 'bench') {
    box(-0.75, 0.75, 0.41, 0.46, 0.08, 0.5, wood, true, true); box(-0.75, 0.75, 0.56, 0.86, 0.04, 0.08, wood); for (const a of [-0.62, 0.56]) box(a, a + 0.06, D, 0.41, 0.08, 0.46, wood, false);
  } else if (o.kind === 'bins') {
    const n = lot(o.id, 48) < 0.6 ? 2 : 1; for (let i = 0; i < n; i++) { const a = -0.6 + i * 0.64, c = pick(o.id, 49 + i, ['#3d4a3f', '#2f3337', '#2f5f9e', '#5d4633']); box(a, a + 0.55, D, 0.92, 0.12, 0.72, C(c), false); box(a - 0.02, a + 0.57, 0.92, 0.99, 0.08, 0.78, C(i ? '#c9a233' : c), true, true); }
  } else if (o.kind === 'washing') {
    pole([0, D, 0], [0, 1.95, 0], 0.025, steel); const E = [[1.35, 0], [0, 1.35], [-1.35, 0], [0, -1.35]].map(([p, q]) => [p, 1.9, q]); for (let i = 0; i < 4; i++) { const p = E[i], q = E[(i + 1) % 4]; pole([0, 1.5, 0], p, 0.013, steel); face([0, 1, 0], [p, q, [q[0] * 0.985, 1.9, q[2] * 0.985], [p[0] * 0.985, 1.9, p[2] * 0.985]].map((v) => P(...v)), steel, 1.9, 0.02, true); }
    if (!snow) for (let i = 0; i < 3; i++) for (let k = 0, t = 0.08; k < 4; k++) {
      const w = 0.16 + 0.3 * lot(o.id + i * 7 + k, 11), h = 0.4 + 0.75 * lot(o.id + i * 7 + k, 12); if (t + w > 0.94) break; const p = E[i], q = E[i + 1], at = (f, y0) => P(p[0] + (q[0] - p[0]) * f, y0, p[2] + (q[2] - p[2]) * f); face([p[0] + q[0], 0, p[2] + q[2]], [at(t, 1.9 - h), at(t + w, 1.9 - h), at(t + w, 1.9), at(t, 1.9)], C(pick(o.id + i * 7 + k, 13, ['#e8e6de', '#e8e6de', '#7f9cc0', '#b9574c', '#d9b765', '#8fa98a', '#3f4a5c'])), w * 1.9, h, true); t += w + 0.05;
    }
  }
}
