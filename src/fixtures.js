// What people fix to the walls of a house or lean against them: a satellite dish, a cooler for the heat, the electricity meter with its pipe from the
// eaves, a hose, a vent, a long ladder on its hooks, a bike; in winter skis and a snow shovel in its place.
// planFixtures is pure (tests/fixtures.accuracy.test.js) and goes by the house, its place and the ground alone, so everybody has the same ones: each finds
// a free piece of wall, clear of windows, doors, balconies, ivy and firewood. src/gardens.js builds them into the houses' own meshes, for close by only.
import { COAT, BAY } from './facade-paint.js';
import { lot } from './house-style.js';
import { kitOf } from './outside.js';
import { climberOf, holesOf } from './climbers.js';

// share: of the houses in a place that have one (other: in the rest of them); W: half its width, LOW, HIGH: m from its middle down and up; UP: where its middle may be, m over the ground there, or null: up under the eaves;
// OVER: windows may be behind it, OUT: m it reaches out from the wall
export const FIXTURES = {
  bike: { share: { other: 0.4 }, W: 0.88, LOW: 0, HIGH: 1.02, UP: [0, 0], OVER: true, OUT: 0.42, SNOW: false },
  skis: { share: { alps: 0.6, desert: 0.1, riviera: 0.15, other: 0.45 }, W: 0.55, LOW: 0, HIGH: 1.8, UP: [0, 0], OUT: 0.3, SNOW: true },
  dish: { share: { cape: 0.55, alps: 0.42, sauerland: 0.5, highlands: 0.5, riviera: 0.4, nordic: 0.3, japan: 0.35, other: 0.16 }, W: 0.42, LOW: 0.45, HIGH: 0.45, UP: null, OUT: 0.75 },
  cooler: { share: { cape: 0.3, riviera: 0.45, desert: 0.5, south: 0.45, japan: 0.8, other: 0.08, highlands: 0, alps: 0.04, nordic: 0.3 }, W: 0.46, LOW: 0.36, HIGH: 0.36, UP: [2.3, 3.2], OUT: 0.36 },
  meter: { share: { west: 0.8, east: 0.8, desert: 0.8, south: 0.75, other: 0 }, W: 0.2, LOW: 0.3, HIGH: 0.34, UP: [1.5, 1.6], OUT: 0.2, PIPE: true },
  box: { share: { alps: 0.45, sauerland: 0.5, riviera: 0.6, highlands: 0.4, nordic: 0.4, japan: 0.4, other: 0 }, W: 0.26, LOW: 0.34, HIGH: 0.34, UP: [0.85, 1.15], OUT: 0.07 },
  vent: { share: { other: 0.6 }, W: 0.17, LOW: 0.17, HIGH: 0.17, UP: [2.2, 2.6], OUT: 0.05 },
  hose: { share: { other: 0.3, desert: 0.45 }, W: 0.27, LOW: 0.34, HIGH: 0.36, UP: [0.85, 1], OUT: 0.14, SNOW: false },
  ladder: { share: { alps: 0.3, sauerland: 0.2, west: 0.14, highlands: 0.12, nordic: 0.45, other: 0.08 }, W: 1.75, LOW: 0.2, HIGH: 0.2, UP: [2.35, 2.75], OUT: 0.14 },
};
export const FIX = { GAP: 0.14, END: 0.55, TRIES: 24, EAVES: 0.75, PORCH: [1.35, 3.3], BENCH: 1.05, AREA: 30, MOST: 6, LEVEL: 0.17 };   // m between one thing and the next, from a wall's corner; places looked at for each; m under the eaves; what the little roof over the door takes, to each side and up; a bench's or the bins' room; m2 of the smallest house that has any; things to one; how steep the ground may be along the wall under one that stands (rise over run)
const share = (T, region) => T.share[region] ?? T.share.other;
// b: a built house. ctx: { region, ground(x, z) -> m or null, equator: the way to the noon sun [x, z], snow, free(x, z): does nothing stand there, by: what stands at its front wall (src/outside.js atWall) }
// -> [{ kind, wall, s: m along it, x, z, u: along the wall, n: out of it, y: its middle, foot: the ground there, top: the eaves there, tilt, id }], or undefined: the ground isn't there yet
export function planFixtures(b, { region, ground, equator = [0, 1], snow = false, free = () => true, by = [] }) {
  const S = b.style, r = b.ring, out = []; if (!S || !r || S.hut || b.church || b.base === undefined) return out; const n = r.length; let area = 0; for (let i = 0; i < n; i++) area += r[i][0] * r[(i + 1) % n][1] - r[(i + 1) % n][0] * r[i][1]; if (Math.abs(area) / 2 < FIX.AREA) return out;
  const shops = new Set((b.trades || []).map((t) => t.i)), ivy = climberOf(b, region), walls = [];
  for (let i = 0; i < n; i++) {
    const A = r[i], B = r[(i + 1) % n], L = Math.hypot(B[0] - A[0], B[1] - A[1]); if (L < 2 * FIX.END + 0.4 || shops.has(i)) continue; const u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], N = [-u[1], u[0]], E = b.ends ? b.ends[i] : [b.top, b.top];
    // what is there already, as [from, to, from, to]
    const full = holesOf(b, i).map(([a, c, lo, hi]) => ({ a, c, lo, hi, hole: true, way: lo === -Infinity })), add = (a, c, lo = -Infinity, hi = Infinity) => full.push({ a, c, lo, hi });
    if (i === b.face) { const w = full.find((h) => h.way); if (w) { const m = (w.a + w.c) / 2; add(m - FIX.PORCH[0], m + FIX.PORCH[0], -Infinity, b.base + (b.doorUp || 0) + FIX.PORCH[1]); } if (b.deck0) add(0, L, b.base + b.deck0 * S.floor - 0.4); for (const o of by) { const m = (o.x - A[0]) * u[0] + (o.z - A[1]) * u[1]; add(m - FIX.BENCH, m + FIX.BENCH, -Infinity, o.y + 1.2); } }
    if (S.wood && b.side && b.side[0] === A) add(0, L, -Infinity, b.base + 1.2); if (ivy && ivy.wall === i) { let lo = Infinity, hi = -Infinity; for (const p of ivy.at) { const s = (p[0] - A[0]) * u[0] + (p[2] - A[1]) * u[1]; lo = Math.min(lo, s); hi = Math.max(hi, s); } add(lo - 0.3, hi + 0.3); }
    walls.push({ i, A, L, u, N, full, head: (s) => E[0] + (E[1] - E[0]) * s / L - FIX.EAVES });
  }
  if (!walls.length) return out; let missing = false;
  Object.keys(FIXTURES).forEach((kind, k) => {
    const T = FIXTURES[kind], h = (j) => lot(b.id, 300 + k * 80 + j); if (h(0) >= share(T, region) || T.SNOW !== undefined && T.SNOW !== snow || out.length >= FIX.MOST) return;
    for (let t = 0; t < FIX.TRIES; t++) {
      const w = walls[Math.floor(h(1 + t * 3) * walls.length)], half = T.W + FIX.END; if (w.L < 2 * half) continue; if (kind === 'dish' && w.N[0] * equator[0] + w.N[1] * equator[1] < -0.3) continue;   // (it has to see the satellite)
      const s = half + (w.L - 2 * half) * h(2 + t * 3), P = (a, o) => [w.A[0] + w.u[0] * (s + a) + w.N[0] * o, w.A[1] + w.u[1] * (s + a) + w.N[1] * o], G = [-T.W, 0, T.W].map((a) => ground(...P(a, 0.3))); if (G.some((y) => y == null)) { missing = true; return; }
      const foot = Math.max(...G), stands = T.UP && !T.UP[1], head = w.head(s), y = T.UP ? foot + T.UP[0] + (T.UP[1] - T.UP[0]) * h(3 + t * 3) : head - T.HIGH - 0.5 * h(3 + t * 3), tilt = (G[2] - G[0]) / (2 * T.W); if (stands && (Math.abs(tilt) > FIX.LEVEL || Math.abs(G[0] + G[2] - 2 * G[1]) > 0.1)) continue;
      if (y + T.HIGH > head || !stands && y - T.LOW < foot + 0.3 || foot > b.base + 1.6) continue; const g = FIX.GAP, hits = (q) => s + T.W + g > q.a && s - T.W - g < q.c && y + T.HIGH + g > q.lo && (T.PIPE || y - T.LOW - g < q.hi) && !(T.OVER && q.hole && !q.way);
      if (w.full.some((q) => (T.PIPE ? s + T.W + g > q.a && s - T.W - g < q.c && (q.hi > y - T.LOW - g) : hits(q))) || ![-T.W, 0, T.W].every((a) => free(...P(a, T.OUT + 0.25)))) continue;
      const [x, z] = P(0, 0); w.full.push({ a: s - T.W, c: s + T.W, lo: y - T.LOW, hi: T.PIPE ? Infinity : y + T.HIGH }); out.push({ kind, wall: w.i, s, x, z, u: w.u, n: w.N, y: stands ? G[1] : y, foot: G[1], top: head + FIX.EAVES, tilt: stands ? tilt : 0, id: b.id + k * 7 }); return;
    }
  });
  return missing ? undefined : out;
}

const PAINT = { BIKES: ['#b3332c', '#2f6aa8', '#2d6f55', '#d08a2a', '#3a3d42', '#d8d5cc', '#6c4a8c'], SKIS: ['#c23b34', '#2f6aa8', '#e3b23c', '#2c2f36', '#4b8f7a'], HOSE: ['#3f7d46', '#c9a233', '#3f7d46'], DARK: '#26292c' };
const pick = (id, k, L) => L[Math.floor(lot(id, k) * L.length)];
// one of them into M, as src/buildings.js piece takes it. equator: which way a dish looks
export function buildFixture(o, S, M, piece, equator = [0, 1]) {
  const { P, C, face, box, pole, wood, steel } = kitOf(o, o.y, S, M, piece), dark = C(PAINT.DARK), out = 0.015 + (S.coat === COAT.LOGS ? 0.06 : 0);   // [along, up, out of the wall]
  // a ring or a disc facing out of the wall: middle, radius, its width
  const disc = (a, h, w, r, look, n = 10) => { for (let i = 0; i < n; i += 2) { const at = (j) => { const q = j / n * Math.PI * 2; return P(a + Math.cos(q) * r, h + Math.sin(q) * r, w); }; face([0, 0, 1], [P(a, h, w), at(i), at(i + 1), at((i + 2) % n)], look, r, r); } };
  const hoop = (a, h, w, r, t, look, n = 12, both = false) => { for (let i = 0; i < n; i++) { const at = (j, R) => { const q = j / n * Math.PI * 2; return P(a + Math.cos(q) * R, h + Math.sin(q) * R, w); }; face([0, 0, 1], [at(i, r - t), at(i, r + t), at(i + 1, r + t), at(i + 1, r - t)], look, 0.1, 0.1, both); } };
  if (o.kind === 'dish') {
    // it looks at the noon sun's side and up, whichever way the wall does
    const c = [0, 0.05, 0.42], e = [equator[0] * o.u[0] + equator[1] * o.u[1], equator[0] * o.n[0] + equator[1] * o.n[1]], turn = Math.max(-1.25, Math.min(1.25, Math.atan2(e[0], e[1]))), up = 0.6, F = [Math.sin(turn) * Math.cos(up), Math.sin(up), Math.cos(turn) * Math.cos(up)], X = [Math.cos(turn), 0, -Math.sin(turn)], Y = [F[1] * X[2] - F[2] * X[1], F[2] * X[0] - F[0] * X[2], F[0] * X[1] - F[1] * X[0]];
    const at = (x, y, f) => P(...c.map((v, i) => v + X[i] * x + Y[i] * y + F[i] * f)), white = C(pick(o.id, 401, ['#d9dad8', '#c9cbca', '#8f9599', '#6a4a3f'])), n = 12, R = 0.36, D = 0.1;
    for (let i = 0; i < n; i++) { const q = (j, r, f) => { const g = j / n * Math.PI * 2; return at(Math.cos(g) * r, Math.sin(g) * r * 1.08, f); }; face(F, [q(i, R * 0.55, D * 0.3), q(i, R, D), q(i + 1, R, D), q(i + 1, R * 0.55, D * 0.3)], white, 0.2, 0.2, true); if (i % 2 === 0) face(F, [at(0, 0, 0), q(i, R * 0.55, D * 0.3), q(i + 1, R * 0.55, D * 0.3), q((i + 2) % n, R * 0.55, D * 0.3)], white, 0.2, 0.2, true); }
    const V = (x, y, f) => c.map((v, i) => v + X[i] * x + Y[i] * y + F[i] * f); pole([0, -0.2, out], [0, -0.2, 0.34], 0.022, steel); pole([0, -0.2, 0.34], V(0, 0, -0.01), 0.022, steel); pole(V(0, -R, D * 0.9), V(0, -0.06, 0.42), 0.012, steel); const l = V(0, -0.04, 0.42); box(l[0] - 0.035, l[0] + 0.035, l[1] - 0.04, l[1] + 0.05, l[2] - 0.05, l[2] + 0.05, C('#e4e4e0'), true, true); box(-0.07, 0.07, -0.29, -0.11, 0, out + 0.012, steel);
  } else if (o.kind === 'cooler') {
    const c = C(pick(o.id, 402, ['#d6d5cf', '#cfcfca', '#c4c2b8'])), w0 = 0.09, w1 = 0.35; box(-0.42, 0.42, -0.28, 0.3, w0, w1, c, true, true); disc(-0.1, 0.01, w1 + 0.004, 0.24, dark, 12); for (const r of [0.08, 0.16, 0.24]) hoop(-0.1, 0.01, w1 + 0.008, r, 0.008, c, 12); for (let i = 0; i < 4; i++) box(0.22, 0.38, -0.16 + i * 0.09, -0.14 + i * 0.09, w1, w1 + 0.006, dark);
    for (const a of [-0.32, 0.32]) { box(a - 0.02, a + 0.02, -0.32, -0.28, 0, w1 + 0.02, steel, true, true); box(a - 0.02, a + 0.02, -0.55, -0.3, 0, 0.03, steel); } box(0.44, 0.51, -0.1, 0.5, 0, 0.055, c); box(0.4, 0.5, -0.14, -0.08, 0.02, 0.2, c, true, true);
  } else if (o.kind === 'meter') {
    const g = C(pick(o.id, 403, ['#8d9294', '#9ca0a0', '#7c8183'])); box(-0.15, 0.15, -0.26, 0.24, 0, 0.11, g, true, true); disc(0, 0.06, 0.128, 0.098, C('#d9dcda'), 12); disc(0, 0.06, 0.133, 0.075, C('#39434a'), 12); box(-0.075, 0.075, -0.2, -0.1, 0.11, 0.118, C('#75797b')); box(-0.05, 0.05, 0.02, 0.05, 0.133, 0.138, C('#c9cfcc'));
    // the pipe up to the wires: it ends in a hood, tilted out so that no rain gets in
    const a = 0.06, t = o.top - o.y - 0.3; pole([a, 0.24, 0.05], [a, t, 0.05], 0.021, g); pole([a, t - 0.01, 0.05], [a, t + 0.06, 0.13], 0.03, g); box(a - 0.05, a + 0.05, t + 0.05, t + 0.075, 0.03, 0.2, g, true, true); for (let h = 0.8; h < o.top - o.y - 0.3; h += 1) box(a - 0.05, a + 0.05, h, h + 0.03, 0, 0.075, g, true, true); pole([-0.06, o.foot - o.y - 0.4, 0.05], [-0.06, -0.26, 0.05], 0.019, g);
  } else if (o.kind === 'box') {
    const c = C(pick(o.id, 404, ['#d3d1c8', '#b9bab6', '#c9c4b4', '#8f9493'])); box(-0.24, 0.24, -0.32, 0.32, 0, 0.05, c, true, true); box(-0.215, 0.215, -0.295, 0.295, 0.05, 0.058, C('#dedcd4')); box(0.15, 0.18, -0.05, 0.05, 0.058, 0.068, dark, true); for (const h of [-0.24, 0.18]) for (let i = 0; i < 3; i++) box(-0.12, 0.06, h + i * 0.025, h + i * 0.025 + 0.01, 0.058, 0.06, dark, false);
  } else if (o.kind === 'vent') {
    const c = C(pick(o.id, 405, ['#cfcdc5', '#8a8e8f', '#6a5647'])); box(-0.14, 0.14, -0.14, 0.14, 0, 0.02, C('#3a3d3f')); for (const a of [-0.15, 0.12]) box(a, a + 0.03, -0.15, 0.15, 0, 0.04, c); for (let i = 0; i < 5; i++) { const h = -0.12 + i * 0.054; face([0, 1, 1], [P(-0.13, h, 0.038), P(0.13, h, 0.038), P(0.13, h + 0.04, 0.02), P(-0.13, h + 0.04, 0.02)], c, 0.26, 0.05); }
  } else if (o.kind === 'hose') {
    const g = C(pick(o.id, 406, PAINT.HOSE)); box(-0.08, 0.08, 0.06, 0.24, 0, 0.09, C('#4a4d4f'), true, true); [[0.24, 0.05], [0.2, 0.075], [0.225, 0.1]].forEach(([r, w], i) => hoop(0, 0.005 * i, w, r, 0.014, g, 12, true)); box(0.25, 0.275, -0.62, 0.02, 0.05, 0.075, g); box(-0.02, 0.02, 0.3, 0.34, 0, 0.11, C('#b08d4a'), true, true); box(-0.045, 0.045, 0.34, 0.355, 0.05, 0.075, C('#a8413a'), true, true);
  } else if (o.kind === 'ladder') {
    const look = lot(o.id, 407) < 0.6 ? wood : C('#b9bdbf'), w = out + 0.045; for (const h of [-0.17, 0.17]) box(-1.75, 1.75, h - 0.03, h + 0.03, w, w + 0.028, look, true, true); for (let i = 0; i < 12; i++) { const a = -1.6 + i * 0.291; box(a - 0.014, a + 0.014, -0.14, 0.14, w + 0.002, w + 0.026, look, false); } for (const a of [-1.1, 1.1]) { box(a - 0.02, a + 0.02, 0.09, 0.14, 0, w + 0.05, dark, true, true); box(a - 0.02, a + 0.02, 0.14, 0.2, w + 0.034, w + 0.05, dark, true); }
  } else if (o.kind === 'bike') {
    // a mountain bike with its bar against the wall: leaning in by LEAN from the ground up
    const f = lot(o.id, 408) < 0.5 ? 1 : -1, K = 0.17, W = (h) => 0.3 - K * h, A = (a, h, w = 0) => [a * f, h, W(h) + w], c = C(pick(o.id, 409, PAINT.BIKES)), black = C('#1f2123'), R = 0.345, tube = (p, q, t, look) => pole(A(...p), A(...q), t, look);
    for (const a of [-0.56, 0.6]) { const n = 14, at = (j, r, w = 0) => { const q = j / n * Math.PI * 2; return P(...A(a + Math.cos(q) * r, R + Math.sin(q) * r, w)); }; for (let i = 0; i < n; i++) { for (const w of [-0.024, 0.024]) face([0, K, Math.sign(w)], [at(i, R - 0.055, w), at(i, R, w * 0.7), at(i + 1, R, w * 0.7), at(i + 1, R - 0.055, w)], black, 0.1, 0.06, false); const m = (i + 0.5) / n * Math.PI * 2; face([Math.cos(m) * f, Math.sin(m), 0], [at(i, R, -0.017), at(i, R, 0.017), at(i + 1, R, 0.017), at(i + 1, R, -0.017)], black, 0.1, 0.04); }
      for (let i = 0; i < 7; i++) { const q = i / 7 * Math.PI, d = 0.0035; face([0, K, 1], [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([l, e]) => P(...A(a + Math.cos(q) * (R - 0.05) * l - Math.sin(q) * d * e, R + Math.sin(q) * (R - 0.05) * l + Math.cos(q) * d * e))), steel, 0.6, 0.01, true); } }
    const bb = [-0.12, 0.33], seat = [-0.27, 0.72], head = [0.38, 0.78], neck = [0.42, 0.66], rear = [-0.56, R]; tube(bb, neck, 0.033, c); tube(seat, head, 0.026, c); tube(bb, seat, 0.024, c); tube(rear, bb, 0.016, c); tube(rear, [-0.24, 0.62], 0.015, c); tube(seat, [-0.33, 0.9], 0.013, black); tube([0.6, R], neck, 0.02, black); tube(neck, [0.35, 0.86], 0.022, black);
    const s0 = A(-0.35, 0.92); box(Math.min(s0[0] - 0.13, s0[0] + 0.13), s0[0] + 0.13, s0[1] - 0.015, s0[1] + 0.03, s0[2] - 0.06, s0[2] + 0.06, black, true, true); const g = A(0.35, 0.88); pole([g[0], g[1], 0.02], [g[0], g[1] + 0.02, g[2] * 2 + 0.24], 0.014, black); disc(A(-0.12, 0.33)[0], 0.33, W(0.33) + 0.035, 0.075, C('#3a3d40'), 10); tube([-0.12, 0.33, 0.05], [0.03, 0.27, 0.05], 0.012, black);
  } else if (o.kind === 'skis') {
    const pairs = lot(o.id, 410) < 0.6 ? 2 : 1; for (let i = 0; i < pairs; i++) { const a0 = -0.42 + i * 0.34, c = C(pick(o.id, 411 + i, PAINT.SKIS)), h = 1.62 + 0.14 * lot(o.id, 413 + i); for (const d of [0, 0.115]) { const a = a0 + d, W = (y) => 0.24 - 0.2 * y / h; face([0, 0.1, 1], [P(a - 0.045, -0.12, W(-0.12)), P(a + 0.045, -0.12, W(-0.12)), P(a + 0.042, h, W(h)), P(a - 0.042, h, W(h))], c, 0.1, 1.7, true); face([0, -0.5, 1], [P(a - 0.042, h, W(h)), P(a + 0.042, h, W(h)), P(a + 0.02, h + 0.12, W(h) + 0.05), P(a - 0.02, h + 0.12, W(h) + 0.05)], c, 0.1, 0.1, true); box(a - 0.035, a + 0.035, 0.62, 0.9, W(0.76), W(0.76) + 0.07, dark, true, true); } pole([a0 + 0.2, -0.1, 0.24], [a0 + 0.2, 1.18, 0.05], 0.009, steel); }
    // the shovel
    const c = C(pick(o.id, 415, ['#c23b34', '#2f6aa8', '#3a3d42'])); pole([0.42, 0.3, 0.17], [0.42, 1.35, 0.04], 0.015, wood); face([0, 0.2, 1], [P(0.24, -0.08, 0.24), P(0.6, -0.08, 0.24), P(0.6, 0.36, 0.17), P(0.24, 0.36, 0.17)], c, 0.4, 0.4, true); box(0.36, 0.48, 1.34, 1.37, 0.03, 0.06, wood, true, true);
  }
}
