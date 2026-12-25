// The cars again, for the few you stop beside: bodies with wheel arches, windows set in black rubber between their posts, lamps that wrap
// round the corners, a grille, and wheels with rims. The same cars as in src/cars.js, to the centimetre, with three times the corners;
// src/street.js draws them only right round you. Pure (tested).
import { Shape, TINT } from './lifts.js';
import { CARS } from './cars.js';

const GLASS = '#1c242b', RUBBER = '#17181a', DARK = '#222527', TRIM = '#141517', TAIL = '#8f1512', LAMP = '#dfe3e2', PLATE = '#d9d8d0', RIM = '#a4a9ad', WELL = '#0c0d0e', AMBER = '#b5651d';
export const BODY = {
  SOFT: 0.07,            // m along the car that its lines are rounded over
  ARCH: 1.2, FLARE: 0.022, // a wheel arch's radius, over the wheel's; m it stands out
  LAMPS: { hatch: 0.34, wagon: 0.3, pickup: 0.24, van: 0.36 }, TAILS: { hatch: 0.2, wagon: 0.16, pickup: 0.1, van: 0.09 },   // m the lamps reach round the corner
  CLAD: { wagon: true, van: true },  // dark plastic along the sills
  TWIN: { hatch: 5, wagon: 6, pickup: 6, van: 8 },   // spokes
  LIMIT: 3400,           // triangles, at most
};
const mix = (a, b, t) => a + (b - a) * t;
export function carBody(kind) {
  const C = CARS[kind], S = new Shape(), at = C.at, T = at[0][0], N = at[at.length - 1][0], W = C.wheel, R = W * BODY.ARCH;
  const seg = (z) => { let i = 1; while (i < at.length - 1 && at[i][0] < z) i++; return i; }, raw = (z) => { const i = seg(z), p = at[i - 1], q = at[i], t = Math.min(1, Math.max(0, (z - p[0]) / (q[0] - p[0] || 1))); return p.map((v, k) => mix(v, q[k], t)); };
  // the car's lines at z, a little rounded: [half width, sill, belt, top, its half width]
  const line = (z) => { const a = raw(z - BODY.SOFT), b = raw(z), c = raw(z + BODY.SOFT); return [1, 2, 3, 4, 5].map((k) => (a[k] + 2 * b[k] + c[k]) / 4); };
  // what is at z along the car: a front or back window, a house (roof), the posts, a pickup's bed
  const what = (z) => { const i = seg(z), p = at[i - 1], q = at[i], slope = Math.abs(q[4] - p[4]) > 0.26 && Math.max(p[4] - p[3], q[4] - q[3]) > 0.25; return { slope, house: Math.min(p[4] - p[3], q[4] - q[3]) > 0.25, post: kind === 'van' ? q[0] < 0.6 : C.pillars.includes(i - 1), bed: C.bed && q[0] <= C.bed[1] + 0.03 && p[0] < C.bed[1] }; };
  // where it is cut: at its own sections, round the arches, and so that no piece is long
  const Z = new Set([T, N]), arches = C.axles; for (const q of at) Z.add(q[0]);
  for (const a of arches) for (let k = 0; k <= 8; k++) Z.add(a - Math.cos(k / 8 * Math.PI) * R);
  for (const e of [0.05, 0.13, 0.24]) { Z.add(T + e); Z.add(N - e); } Z.add(N - BODY.LAMPS[kind]); Z.add(T + BODY.TAILS[kind]);
  let zs = [...Z].sort((a, b) => a - b).filter((z, i, L) => z >= T && z <= N && (i === 0 || i === L.length - 1 || z - L[i - 1] > 0.02));
  for (let i = 1; i < zs.length; i++) if (zs[i] - zs[i - 1] > 0.55) { zs.splice(i, 0, (zs[i] + zs[i - 1]) / 2); i--; }
  const arch = (z) => { for (const a of arches) { const d = Math.abs(z - a); if (d < R - 1e-6) return W + Math.sqrt(R * R - d * d); } return 0; };
  // half a cross section, from the sill to the middle of the roof
  const ring = (z, up = arch(z)) => {
    const [w, y0, yb, yt, r] = line(z), lo = Math.max(y0, up), h = yb - y0, y = (t) => Math.max(lo + (yb - lo) * t * 0.35, y0 + h * t), house = Math.min(1, Math.max(0, (yt - yb) / 0.3)), out = up ? BODY.FLARE : 0, g = Math.min(0.1, (yt - yb) * 0.3), e = r + 0.035 * house;
    const x = (Y) => { const t = (Y - y0) / h; return w * (0.94 + 0.06 * Math.min(1, t * 3.2) - 0.018 * Math.max(0, t - 0.6) / 0.4); }, side = (t) => mix(w * 0.945, e, t ** 1.15);
    return [[x(lo) + out, lo], [x(Math.max(lo, y(0.2))) + out * 0.6, Math.max(lo + 0.015, y(0.2))], [x(y(0.45)), y(0.45)], [x(y(0.72)) + 0.004, y(0.72)], [w * 0.98, yb - 0.035], [w * 0.945, yb],
      [side(0.06), yb + (yt - g - yb) * 0.06], [side(0.55), yb + (yt - g - yb) * 0.55], [e, yt - g], [r - 0.055, yt - g * 0.12], [r * 0.6, yt + 0.008], [0, yt + 0.02]].map(([X, Y]) => [X, Y, z]);
  };
  const face = (a, b, c, d, col) => { for (const s of [1, -1]) { const q = [a, b, c, d].map(([x, y, z]) => [x * s, y, z]); if (s < 0) S.quad(q[3], q[2], q[1], q[0], col); else S.quad(...q, col); } };
  const K = 11, lampAt = (z, k) => (z > N - BODY.LAMPS[kind] && (k === 4 || k === 5 && kind !== 'pickup') ? LAMP : z < T + BODY.TAILS[kind] && (k === 4 || k === 5 || kind === 'van' && k === 3) ? TAIL : null);
  for (let i = 1; i < zs.length; i++) {
    const a = zs[i - 1], b = zs[i], m = (a + b) / 2, on = arch(m) > 0, A = ring(a, on ? Math.max(arch(a), W) : 0), B = ring(b, on ? Math.max(arch(b), W) : 0), { slope, house, post, bed } = what(m), tall = (q) => q[9][1] - q[5][1] > 0.16;
    for (let k = 1; k <= K; k++) {
      let col = lampAt(m, k) || (k === 1 && BODY.CLAD[kind] ? DARK : TINT); const open = tall(A) && tall(B) && !bed && (house || slope);
      if (open && k >= 6 && k <= 8 && (!post || slope)) col = k === 6 ? TRIM : GLASS; if (open && k >= 6 && k <= 8 && post && !slope) col = kind === 'van' ? TINT : TRIM;
      if (slope && !bed && k >= 10) col = GLASS; if (bed && k > 8) col = DARK;
      face(A[k - 1], A[k], B[k], B[k - 1], col);
    }
    // the floor, and the dark over each wheel
    const la = [A[0][0], A[0][1], a], lb = [B[0][0], B[0][1], b]; if (on) face([la[0] - 0.3, la[1], a], la, lb, [lb[0] - 0.3, lb[1], b], WELL); else S.quad([-la[0], la[1], a], [la[0], la[1], a], [lb[0], lb[1], b], [-lb[0], lb[1], b], RUBBER);
  }
  // nose and tail: a little round, lamps at the corners, the grille and the plate between them
  const X = [-1, -0.62, -0.28, 0.28, 0.62, 1];
  for (const [z, s] of [[T, -1], [N, 1]]) {
    const r = ring(z, 0), P = (k, f) => [r[k][0] * f, r[k][1], z + s * (1 - f * f) * 0.05]; for (let k = 1; k <= K; k++) for (let j = 1; j < X.length; j++) {
      const edge = j === 1 || j === X.length - 1; let col = k < 2 ? DARK : TINT; if (edge && (k === 4 || k === 5 && (s < 0 || kind !== 'pickup') || s < 0 && kind === 'van' && k === 3)) col = s > 0 ? LAMP : TAIL; if (s > 0 && !edge && (k === 4 || k === 3 && kind !== 'hatch')) col = TRIM; if (s < 0 && kind === 'van' && k >= 6 && k <= 8 && !(j === 3)) col = GLASS;
      const a = P(k - 1, X[j - 1]), b = P(k - 1, X[j]), c = P(k, X[j]), d = P(k, X[j - 1]); if (s > 0) S.quad(a, b, c, d, col); else S.quad(b, a, d, c, col);
    }
  }
  const skin = S.pos.length / 3;
  // bumpers, plates, mirrors, door seams, handles, wipers
  const end = line(T), nose = line(N), bar = (l, z, s) => { const y = l[1] + 0.1; for (const [x0, x1, b0, b1] of [[-0.96, -0.6, -0.055, 0.035], [-0.6, 0.6, 0.035, 0.035], [0.6, 0.96, 0.035, -0.055]]) { const q = [x0, x1].map((f) => l[0] * f), e = [b0, b1].map((b) => z + s * (0.05 + b)), f = (i, Y) => [q[i], Y, e[i]], g = (i, Y) => [q[i], Y, e[i] - s * 0.09]; const L = [f(0, y - 0.09), f(1, y - 0.09), f(1, y + 0.09), f(0, y + 0.09)], U = [f(0, y + 0.09), f(1, y + 0.09), g(1, y + 0.1), g(0, y + 0.1)]; for (const h of [L, U]) S.quad(...(s > 0 ? h : [h[1], h[0], h[3], h[2]]), DARK); } };
  bar(end, T, -1); bar(nose, N, 1); S.box(0, nose[1] + 0.1, N + 0.09, 0.26, 0.055, 0.006, PLATE).box(0, end[1] + (kind === 'pickup' ? 0.1 : 0.27), T - (kind === 'pickup' ? 0.09 : 0.055), 0.26, 0.055, 0.006, PLATE);
  const fr = at.findIndex((q, i) => i > 3 && q[4] - q[3] < 0.2 && q[0] > 0), M = at[fr], zm = M[0] - 0.3;
  for (const s of [-1, 1]) {
    S.tube([s * (M[1] * 0.95), M[3] + 0.02, zm + 0.02], [s * (M[1] + 0.06), M[3] + 0.05, zm], 0.022, 0.018, 5, DARK);
    const x = s * (M[1] + 0.13), y = M[3] + 0.09; S.tube([x - s * 0.09, y, zm + 0.01], [x + s * 0.02, y, zm + 0.01], 0.075, 0.085, 8, TINT, true).tube([x + s * 0.02, y, zm + 0.01], [x + s * 0.07, y, zm + 0.01], 0.085, 0.045, 8, TINT, true).box(x - s * 0.02, y, zm - 0.074, 0.075, 0.055, 0.006, GLASS);
    for (const i of C.pillars) { const z = at[i][0], r = ring(z, 0); for (let k = 2; k <= 5; k++) { const [a, b] = [r[k - 1], r[k]]; S.quad(...(s > 0 ? [[a[0] + 0.004, a[1], z + 0.007], [a[0] + 0.004, a[1], z - 0.007], [b[0] + 0.004, b[1], z - 0.007], [b[0] + 0.004, b[1], z + 0.007]] : [[-a[0] - 0.004, a[1], z - 0.007], [-a[0] - 0.004, a[1], z + 0.007], [-b[0] - 0.004, b[1], z + 0.007], [-b[0] - 0.004, b[1], z - 0.007]]), TRIM); } S.box(s * (r[4][0] + 0.012), r[4][1] - 0.075, z + 0.15, 0.014, 0.014, 0.085, kind === 'hatch' || kind === 'pickup' ? TINT : DARK); }
    S.box(s * nose[0] * 0.99, nose[1] + 0.2, N - 0.2, 0.012, 0.022, 0.05, AMBER);
  }
  if (C.rack) { const y = C.H + 0.06; for (const s of [-1, 1]) { S.tube([s * 0.58, y, kind === 'van' ? -2.2 : -1.65], [s * 0.58, y, kind === 'van' ? 0.8 : 0.25], 0.019, 0.019, 6, DARK, true); for (const z of [-1.4, 0]) S.box(s * 0.58, y - 0.035, z, 0.02, 0.03, 0.05, DARK); } for (const z of [-1.3, -0.1]) S.box(0, y + 0.03, z, 0.64, 0.014, 0.035, RIM); if (kind === 'van') S.box(0, y + 0.1, -1.6, 0.36, 0.07, 0.42, '#8f9498').box(0, y + 0.18, -1.6, 0.3, 0.02, 0.36, '#c9cdd0'); }
  // (behind each wheel it is dark, not the street on the other side)
  for (const z of C.axles) for (const s of [-1, 1]) for (let k = 0; k < 10; k++) { const x = s * (C.W / 2 - 0.27), P = (i) => { const a = i / 10 * Math.PI * 2; return [x, Math.max(line(z)[1], W + Math.cos(a) * R * 1.04), z + Math.sin(a) * R * 1.02 * s]; }; for (const p of [[x, W, z], P(k), P(k + 1)]) S.v(p, WELL); }
  for (const z of C.axles) for (const s of [-1, 1]) wheel(S, s * (C.W / 2 - 0.012), W, z, s, BODY.TWIN[kind]);
  return { S, skin };
}
// a wheel standing on the ground, its outer face at x, looking to side s: tread, shoulder, wall, the rim's lip, its dish, spokes and hub
function wheel(S, x, r, z, s, spokes, n = 18) {
  const P = (X, q, a) => [X, r + Math.cos(a) * r * q, z + Math.sin(a) * r * q * s], band = (x0, q0, x1, q1, col) => { for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, b = (i + 1) / n * Math.PI * 2; S.quad(P(x0, q0, a), P(x1, q1, a), P(x1, q1, b), P(x0, q0, b), col); } };
  band(x - s * 0.028, 0.985, x - s * 0.21, 0.985, RUBBER); band(x, 0.9, x - s * 0.028, 0.985, RUBBER); band(x - s * 0.004, 0.67, x, 0.9, '#1d1e20'); band(x - s * 0.022, 0.6, x - s * 0.004, 0.67, RIM); band(x - s * 0.075, 0.2, x - s * 0.065, 0.62, '#2a2d30');
  for (let k = 0; k < spokes; k++) { const a = k / spokes * Math.PI * 2 + 0.2; for (const e of [1]) S.quad(P(x - s * 0.03, 0.13, a - 0.75 * e), P(x - s * 0.026, 0.62, a - 0.16), P(x - s * 0.026, 0.62, a + 0.16), P(x - s * 0.03, 0.13, a + 0.75 * e), RIM); }
  for (let i = 0; i < 8; i++) for (const p of [[x - s * 0.018, r, z], P(x - s * 0.022, 0.17, i / 8 * Math.PI * 2), P(x - s * 0.022, 0.17, (i + 1) / 8 * Math.PI * 2)]) S.v(p, '#6d7276');
}
