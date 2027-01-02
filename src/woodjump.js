// Wooden jumps. A bike park mixes them in with its dirt ones: a kicker of planks between two logs, on posts, with the
// soil shovelled up against its sides; some are planked from end to end, others only on the take-off, with a dirt landing.
// The way over is the dirt tabletop's own (src/trails.js featureProfile, woodKind: which are wood); this says where the
// planks lie, and puts them together from the same timber as the bridges.
import * as THREE from '../vendor/three.module.min.js';
import { featureProfile } from './trails.js';
import { edgeOf, runAt } from './drops.js';
import { pole, KIND, THICK } from './bridges.js';
import { planks } from './wallride.js';

export const LADDER = {
  FOOT: 0.12,                // m: the planks come out of the trail where the ramp is this high
  UP: 0.06,                  // m the planks lie above where the dirt would be drawn (0.04 up): the tyres' own height, near enough
  SUNK: 0.14,                // m the dirt is drawn lower under them
  LOG: 0.075, POST: 0.085, EVERY: 1.7,   // m thick; m between posts
  STAND: 0.45,               // m high from where it has posts
};
// the m along it (0: its middle, + the way the trail was mapped) from a ramp's foot to where it is h high
const foot = (f, h) => f.len / 2 - f.ramp * Math.sqrt(Math.min(1, h / f.h));
// where its planks lie: [from, to] in m along it. drop: how much lower the land is at its far end than at its near one:
// riders come down the hill, so that says which ramp they take off from
export function planked(f, drop = 0) {
  if (!f.wood) return null;
  if (f.kind === 'drop') return [runAt(f, LADDER.FOOT), edgeOf(f)];   // (src/drops.js: the run-up, to its edge)
  const a = foot(f, LADDER.FOOT), lip = f.len / 2 - f.ramp;
  return f.wood === 1 ? [-a, a] : drop >= 0 ? [-a, -lip] : [lip, a];
}
export const dropOf = (f, base) => base(f.x - f.dx * f.len / 2, f.z - f.dz * f.len / 2) - base(f.x + f.dx * f.len / 2, f.z + f.dz * f.len / 2);
// are the tyres on its planks at (x, z)?
export function onPlanks(f, x, z, base) {
  if (!f.wood) return false;
  const rx = x - f.x, rz = z - f.z, a = rx * f.dx + rz * f.dz, b = rz * f.dx - rx * f.dz;
  if (Math.abs(b) > f.halfW || Math.abs(a) > f.len / 2) return false;
  const [p, q] = planked(f, f.wood === 2 ? dropOf(f, base) : 0); return a >= p && a <= q;
}
// how far the dirt is drawn below its own height at (a along, l across in half widths) under the planks
export const sunkAt = (span, a, l, hgt) => (span && Math.abs(l) < 1.001 && a > span[0] - 0.01 && a < span[1] + 0.01 ? Math.min(LADDER.SUNK, Math.max(0, hgt - 0.05)) : 0);

// A drop has one by either corner of its edge. A gap jump (src/trails.js GAP) is told from a tabletop by its stakes: one by either corner of both lips, its top dipped in orange paint.
// OUT: m beside what is ridden, HIGH: m over the lip, PAINT: m of it painted, R: m thick, LEAN: m off plumb
export const STAKE = { OUT: 0.22, HIGH: 0.75, PAINT: 0.3, R: 0.028, LEAN: 0.07, COLOR: '#e8590c' };
const ORANGE = new THREE.Color(STAKE.COLOR), RAW = new THREE.Color('#b39a76');
export const stakesOf = (f) => (f.kind === 'drop' ? [-1, 1].map((s) => [edgeOf(f) - 0.1, s * (f.halfW + STAKE.OUT)]) : f.gap ? [-1, 1].flatMap((e) => [-1, 1].map((s) => [e * (f.len / 2 - f.ramp), s * (f.halfW + STAKE.OUT)])) : []);
export function gapStakes(g, f, base, rise) {
  stakesOf(f).forEach(([a, b], i) => {
    const x = f.x + f.dx * a - f.dz * b, z = f.z + f.dz * a + f.dx * b, y = base(x, z) + rise(x, z), top = STAKE.HIGH * (0.9 + 0.2 * rnd(i + f.x)), at = (h) => [x + STAKE.LEAN * h * (rnd(i + f.z) - 0.5) * 2, y + h, z + STAKE.LEAN * h * (rnd(i * 3 + f.x) - 0.5) * 2];
    pole(g, RAW, at(-0.35), at(top - STAKE.PAINT), STAKE.R, 1, false); pole(g, ORANGE, at(top - STAKE.PAINT), at(top), STAKE.R * 1.08, 1);
  });
  return g;
}

const PLANK = new THREE.Color('#a98c69'), LOG = new THREE.Color('#7d6049'), POST = new THREE.Color('#5d4632');
const rnd = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
// Its timber, added to g (bridges.js parts). cols: the m along it that its own mesh has columns at (src/lod.js featureGrid),
// so planks and dirt bend at the same places. base(x, z): the trail under it, rise(x, z): how high the jump
// is over that (featureHeight). far: only the planks
export function woodJump(g, f, cols, base, rise, far = false) {
  const span = planked(f, dropOf(f, base)); if (!span) return g;
  const [p, q] = span, A = [p, ...cols.filter((a) => a > p + 0.05 && a < q - 0.05), q], S = [-1, 1], w = f.halfW;
  // (beside it, as high as its edge)
  const spot = (a, s) => [f.x + f.dx * a - f.dz * s * w, f.z + f.dz * a + f.dx * s * w], at = (a, s, up = 0) => { const [x, z] = spot(a, s), [u, v] = spot(a, Math.max(-0.9999, Math.min(0.9999, s))); return [x, base(u, v) + rise(u, v) + up, z]; };
  const put = (P, W, shade) => {
    const [a, b, c] = P, u = [0, 1, 2].map((i) => b[i] - a[i]), v = [0, 1, 2].map((i) => c[i] - a[i]);
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const L = Math.hypot(...n) || 1; n = n.map((k) => k / L);
    for (const i of [0, 1, 2, 0, 2, 3]) { g.pos.push(...P[i]); g.nrm.push(...n); g.col.push(PLANK.r * shade, PLANK.g * shade, PLANK.b * shade); g.wood.push(...W[i], KIND.DECK); }
  };
  for (let i = 0; i + 1 < A.length; i++) for (let j = 0; j + 1 < S.length; j++) {
    const [a, b] = [A[i], A[i + 1]], [s, t] = [S[j], S[j + 1]];
    put([at(a, s, LADDER.UP), at(a, t, LADDER.UP), at(b, t, LADDER.UP), at(b, s, LADDER.UP)], [[a, s], [a, t], [b, t], [b, s]], 1);
  }
  // the sawn ends of the planks, down to the dirt they stand on
  for (const s of [-1, 1]) for (let i = 0; i + 1 < A.length; i++) {
    const [a, b] = s > 0 ? [A[i + 1], A[i]] : [A[i], A[i + 1]], D = LADDER.UP - LADDER.SUNK;
    put([at(b, s, LADDER.UP), at(b, s, D), at(a, s, D), at(a, s, LADDER.UP)], [[b, s], [b, s], [a, s], [a, s]], 0.6);
  }
  // over the edge of a drop you look at them from below: a board across their ends
  if (f.kind === 'drop') { const D = LADDER.UP - LADDER.SUNK - 0.04; put([at(q, 1, LADDER.UP), at(q, 1, D), at(q, -1, D), at(q, -1, LADDER.UP)], [[q, 1], [q, 1], [q, -1], [q, -1]], 0.55); }
  if (far) return g;
  // a log along either edge, and posts under them where it stands high
  for (const s of [-1, 1]) {
    const e = s * (1 + LADDER.LOG * 0.6 / w), up = LADDER.UP - THICK * 0.2;
    for (let i = 0; i + 1 < A.length; i++) pole(g, LOG, at(A[i], e, up), at(A[i + 1], e, up), LADDER.LOG, 0.9 + 0.25 * rnd(f.x + s), i === 0 || i + 2 === A.length);
    const n = Math.max(1, Math.round((q - p) / LADDER.EVERY)), o = s * (1 + (LADDER.LOG + LADDER.POST) * 1.1 / w);
    for (let i = 0; i <= n; i++) {
      const a = p + (q - p) * i / n, foot = at(a, o); if (featureProfile(f, a) < LADDER.STAND) continue;
      foot[1] = Math.min(foot[1], base(foot[0], foot[2])) - 0.3; pole(g, POST, foot, at(a, o, 0.1 + 0.07 * rnd(i + s + f.z)), LADDER.POST, 0.9 + 0.4 * rnd(i * 3 + s + f.x));
    }
  }
  return g;
}

// The planks of a wall ride (src/wallride.js), on its mesh's own rows and columns (gr: src/lod.js featureGrid) so that they bend where the soil does:
// boards that stand up across the bend, a log along their top, and posts behind it that come up out of the bank. far: only the planks
export function woodWall(g, f, gr, base, far = false) {
  const { na, nb } = gr, B = [], C = [], b = (j) => gr.ls[j * na] * f.w, a = (i) => gr.as[i];
  for (let j = 0; j < nb; j++) if (planks(f, 0, b(j)) && (!B.length || b(j) > b(B[B.length - 1]) + 1e-6)) B.push(j);
  for (let i = 0; i < na; i++) if (planks(f, a(i), f.w)) C.push(i);
  if (B.length < 2 || C.length < 2) return g;
  const at = (i, j, up = 0) => { const k = j * na + i; return [gr.xs[k], base(gr.xs[k], gr.zs[k]) + gr.hs[k] + up, gr.zs[k]]; }, U = LADDER.UP, row = (j) => j - B[0];
  // (its faces look up and into the bend)
  const N = new Map(), nrm = (i, j) => {
    let n = N.get(j * na + i); if (n) return n; const i0 = Math.max(C[0], i - 1), i1 = Math.min(C[C.length - 1], i + 1), j0 = Math.max(B[0], j - 1), j1 = Math.min(B[B.length - 1], j + 1), [p, q, s, t] = [at(i0, j), at(i1, j), at(i, j0), at(i, j1)];
    const u = [0, 1, 2].map((k) => q[k] - p[k]), v = [0, 1, 2].map((k) => t[k] - s[k]); n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const L = Math.hypot(...n) * (n[1] < 0 ? -1 : 1) || 1; n = n.map((k) => k / L); N.set(j * na + i, n); return n;
  };
  const put = (P, nn, W, shade) => { for (const i of [0, 1, 2, 0, 2, 3]) { g.pos.push(...P[i]); g.nrm.push(...nn[i]); g.col.push(PLANK.r * shade, PLANK.g * shade, PLANK.b * shade); g.wood.push(...W[i], KIND.DECK); } };
  const across = (j) => -1 + 2 * row(j) / (B[B.length - 1] - B[0]);
  for (let c = 0; c + 1 < C.length; c++) for (let r = 0; r + 1 < B.length; r++) {
    const [i, k] = [C[c], C[c + 1]], [j, l] = [B[r], B[r + 1]], Q = [[i, j], [k, j], [k, l], [i, l]];
    put(Q.map(([x, y]) => at(x, y, U)), Q.map(([x, y]) => nrm(x, y)), Q.map(([x, y]) => [a(x), across(y)]), 1);
  }
  // the sawn ends of the boards: along the top, seen from behind, and at either end of the wall
  const edge = (p, q, n) => put([at(...p, U), at(...q, U), at(...q, -LADDER.SUNK), at(...p, -LADDER.SUNK)], [n, n, n, n], [[a(p[0]), 1], [a(q[0]), 1], [a(q[0]), 1], [a(p[0]), 1]], 0.6), top = B[B.length - 1], E = [C[0], C[C.length - 1]];
  const away = (i) => { const k = top * na + i, x = gr.xs[k] - f.cx, z = gr.zs[k] - f.cz, L = Math.hypot(x, z); return [x / L, 0, z / L]; };
  for (let c = 0; c + 1 < C.length; c++) edge([C[c], top], [C[c + 1], top], away(C[c]));
  E.forEach((i, e) => { const o = away(i), s = e ? 1 : -1, n = [-o[2] * s, 0, o[0] * s]; for (let r = 0; r + 1 < B.length; r++) { const [p, q] = e ? [B[r + 1], B[r]] : [B[r], B[r + 1]]; edge([i, p], [i, q], n); } });
  if (far) return g;
  const out = (i, m, up) => { const o = away(i), p = at(i, top, up); return [p[0] + o[0] * m, p[1], p[2] + o[2] * m]; };
  for (let c = 0; c + 1 < C.length; c++) pole(g, LOG, out(C[c], LADDER.LOG * 0.7, U - 0.01), out(C[c + 1], LADDER.LOG * 0.7, U - 0.01), LADDER.LOG, 0.9 + 0.2 * rnd(f.x), c === 0 || c + 2 === C.length);
  let last = -Infinity; for (const i of C) {
    if (a(i) - last < LADDER.EVERY * 0.9 || gr.hs[top * na + i] < LADDER.STAND) continue; last = a(i); const o = LADDER.LOG * 1.4 + LADDER.POST, p = out(i, o, 0.16 + 0.1 * rnd(i + f.z)), q = out(i, o + 0.1, 0); q[1] = Math.min(q[1], base(q[0], q[2])) - 0.3;
    pole(g, POST, q, p, LADDER.POST, 0.9 + 0.4 * rnd(i * 3 + f.x));
  }
  return g;
}
