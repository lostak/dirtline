// The cars again, for the few you stop beside: bodies with wheel arches, windows set in black rubber between their posts, lamps that wrap
// round the corners, a grille, and wheels with rims. The same cars as in src/cars.js, to the centimetre, with three times the corners;
// src/street.js draws them only right round you. Pure (tested).
import { Shape, TINT } from './lifts.js';
import { CARS } from './cars.js';

const GLASS = '#1c242b', RUBBER = '#17181a', DARK = '#222527', TRIM = '#141517', TAIL = '#8f1512', LAMP = '#dfe3e2', PLATE = '#d9d8d0', RIM = '#a4a9ad', WELL = '#0c0d0e';
const mix = (a, b, t) => a + (b - a) * t;
export const BODY = {
  SOFT: 0.07,            // m along the car that its lines are rounded over
  ROUND: 0.5,            // m before its nose where it begins to narrow
  ARCH: 1.2, FLARE: 0.022, // a wheel arch's radius, over the wheel's; m it stands out
  LAMPS: { hatch: 0.34, wagon: 0.3, pickup: 0.24, van: 0.36 }, TAILS: { hatch: 0.2, wagon: 0.16, pickup: 0.1, van: 0.09 },   // m the lamps reach round the corner
  CLAD: { wagon: true, van: true },  // dark plastic along the sills
  TWIN: { hatch: 5, wagon: 6, pickup: 6, van: 8 },   // spokes
  LIMIT: 6500,           // triangles, at most
};
// How a car looks in the face and from behind: rows from the sill up, each [its height, of the way from the sill to the belt line (over 1: on to
// the roof), [where its columns are, of the way from the middle to the side]]; between two rows the cells' paint, a letter each: b body, d dark
// plastic, g an open grille, s slats, l headlight, t tail light, w window, c chrome. A capital stands DEEP m back.
const FACE = { b: TINT, d: DARK, g: TRIM, s: TRIM, l: LAMP, t: TAIL, w: GLASS, c: RIM };
const NOSES = {
  hatch: { bow: 0.09, plate: 0.48, rows: [[0, [0, 0.2, 0.56, 0.64, 0.84, 1]], 'ddddd', [0.1, [0, 0.2, 0.5, 0.62, 0.86, 1]], 'SSbGb', [0.36, [0, 0.2, 0.56, 0.68, 0.84, 1]], 'bbbbb', [0.62, [0, 0.2, 0.44, 0.56, 0.8, 1], 0.72], 'SSbll', [0.86, [0, 0.2, 0.46, 0.5, 0.8, 1], 0.93], 'bbbbb', [1, [0, 0.2, 0.46, 0.5, 0.8, 1]]], lens: [[0.66, 0.04], [0.83, 0.036]], brow: true },
  wagon: { bow: 0.085, plate: 0.39, rows: [[0, [0, 0.2, 0.52, 0.64, 0.86, 1]], 'ddddd', [0.12, [0, 0.2, 0.5, 0.64, 0.86, 1]], 'GGdGd', [0.32, [0, 0.2, 0.54, 0.66, 0.84, 1]], 'bbbbb', [0.46, [0, 0.2, 0.46, 0.56, 0.8, 1], 0.72], 'SSbbb', [0.62, [0, 0.2, 0.5, 0.58, 0.8, 1], 0.72], 'SSbll', [0.88, [0, 0.2, 0.52, 0.56, 0.8, 1], 0.93], 'bbbbb', [1, [0, 0.2, 0.5, 0.56, 0.8, 1]]], lens: [[0.67, 0.046], [0.83, 0.042]], brow: true },
  pickup: { bow: 0.07, plate: 0.34, rows: [[0, [0, 0.2, 0.56, 0.68, 0.86, 1]], 'dddbb', [0.14, [0, 0.2, 0.56, 0.68, 0.86, 1]], 'GGbGb', [0.3, [0, 0.2, 0.56, 0.68, 0.86, 1]], 'ccccc', [0.42, [0, 0.2, 0.6, 0.66, 0.84, 1]], 'SSbbb', [0.62, [0, 0.2, 0.62, 0.68, 0.84, 1], 0.72], 'SSbll', [0.92, [0, 0.2, 0.62, 0.68, 0.84, 1], 0.94], 'bbbbb', [1, [0, 0.2, 0.62, 0.68, 0.84, 1]]], lens: [[0.76, 0.056], [0.89, 0.04]] },
  van: { bow: 0.075, plate: 0.43, rows: [[0, [0, 0.2, 0.56, 0.64, 0.84, 1]], 'ddddd', [0.14, [0, 0.2, 0.54, 0.64, 0.86, 1]], 'GGdGd', [0.36, [0, 0.2, 0.56, 0.66, 0.84, 1]], 'bbbbb', [0.5, [0, 0.2, 0.44, 0.54, 0.78, 1], 0.72], 'SSbll', [0.9, [0, 0.2, 0.5, 0.56, 0.78, 1], 0.94], 'bbbbb', [1, [0, 0.2, 0.5, 0.56, 0.78, 1]]], lens: [[0.66, 0.055], [0.83, 0.045]] },
};
const TAILS = {
  hatch: { bow: 0.07, plate: 0.62, rows: [[0, [0, 0.3, 0.62, 0.84, 1]], 'dddd', [0.24, [0, 0.3, 0.62, 0.84, 1]], 'bbbb', [0.5, [0, 0.3, 0.62, 0.84, 1]], 'Dbbb', [0.74, [0, 0.3, 0.6, 0.84, 1], 0.72], 'bbtt', [0.83, [0, 0.3, 0.6, 0.84, 1], 0.84], 'tttt', [0.89, [0, 0.3, 0.64, 0.84, 1], 0.95], 'bbbb', [1, [0, 0.3, 0.64, 0.84, 1]]] },
  wagon: { bow: 0.05, plate: 0.55, rows: [[0, [0, 0.3, 0.62, 0.86, 1]], 'dddd', [0.26, [0, 0.3, 0.62, 0.86, 1]], 'bbbb', [0.44, [0, 0.3, 0.62, 0.86, 1]], 'Dbbb', [0.66, [0, 0.3, 0.6, 0.84, 1], 0.72], 'bbtt', [0.94, [0, 0.3, 0.66, 0.84, 1], 0.95], 'bbbb', [1, [0, 0.3, 0.66, 0.84, 1]]] },
  pickup: { bow: 0.03, plate: 0.19, seams: [[0.87, 3, 6]], rows: [[0, [0, 0.3, 0.6, 0.88, 1]], 'dddd', [0.1, [0, 0.3, 0.6, 0.88, 1]], 'Dccc', [0.28, [0, 0.3, 0.6, 0.88, 1]], 'dddd', [0.31, [0, 0.3, 0.6, 0.88, 1]], 'bbbb', [0.45, [0, 0.3, 0.6, 0.88, 1]], 'bbbt', [0.95, [0, 0.3, 0.6, 0.88, 1]], 'bbbb', [1, [0, 0.3, 0.6, 0.88, 1]]] },
  van: { bow: 0.04, plate: 0.585, seams: [[0, 1, 2], [0, 3, 7]], rows: [[0, [0, 0.3, 0.6, 0.88, 1]], 'dddd', [0.2, [0, 0.3, 0.6, 0.88, 1]], 'bbbb', [0.45, [0, 0.3, 0.6, 0.88, 1]], 'Dbbt', [0.72, [0, 0.3, 0.6, 0.88, 1]], 'bbbt', [1, [0, 0.3, 0.6, 0.88, 1]], 'bbbb', [1.16, [0, 0.12, 0.6, 0.8, 1]], 'dwwb', [1.68, [0, 0.12, 0.6, 0.78, 1]], 'bbbb', [1.97, [0, 0.12, 0.6, 0.78, 1]]] },
};
const DEEP = 0.045;
// r: the ring of corners it closes, s: 1 the nose, -1 the tail
function fascia(S, r, s, { bow, rows, lens = [], brow, plate, seams = [] }) {
  const z0 = r[0][2], y0 = r[0][1], yb = r[5][1], edge = r.slice(0, 9), high = r.slice(rows[rows.length - 1][0] > 1.5 ? 8 : 5), top = (f) => { const x = f * high[0][0]; for (let i = 1; i < high.length; i++) if (x >= high[i][0]) return mix(high[i][1], high[i - 1][1], (x - high[i][0]) / (high[i - 1][0] - high[i][0] || 1)); return high[high.length - 1][1]; };
  const wide = (y) => { for (let i = 1; i < edge.length; i++) if (y <= edge[i][1]) return mix(edge[i - 1][0], edge[i][0], (y - edge[i - 1][1]) / (edge[i][1] - edge[i - 1][1] || 1)); return edge[edge.length - 1][0]; };
  // the row's height there: it may climb towards the side; bumper out, bonnet's edge back
  const R = rows.filter((_, i) => i % 2 === 0), paint = rows.filter((_, i) => i % 2), last = R.length - 1;
  const P = (j, f, back = 0) => { const [t, , side = t] = R[j], u = Math.max(0, (f - 0.5) / 0.5), y = j === last ? top(f) : y0 + (yb - y0) * mix(t, side, u), x = f * (j === last ? high[0][0] : wide(y)), h = (y - y0) / (yb - y0), out = s > 0 ? 0.03 * Math.exp(-(((h - 0.36) / 0.2) ** 2)) - 0.05 * Math.max(0, h - 0.6) / 0.4 : h > 1 ? 0 : 0.03 * Math.exp(-(((h - 0.24) / 0.2) ** 2)); return [x, y, z0 + s * (bow * (1 - Math.abs(f) ** 2.8) + out * (1 - f ** 6) - back)]; };
  const both = (a, b, c, d, col) => { for (const m of [1, -1]) { const q = [a, b, c, d].map(([x, y, z]) => [x * m, y, z]); if (m * s > 0) S.quad(q[0], q[1], q[2], q[3], col); else S.quad(q[1], q[0], q[3], q[2], col); } };
  for (let j = 0; j < last; j++) [...paint[j]].forEach((c, i) => {
    const lo = R[j][1], hi = R[j + 1][1], back = c < 'a' ? DEEP : 0, col = FACE[c.toLowerCase()], n = Math.max(1, Math.ceil((hi[i + 1] - hi[i]) / 0.13)), F = (L, k) => mix(L[i], L[i + 1], k / n);
    for (let k = 0; k < n; k++) { const a = F(lo, k), b = F(lo, k + 1), d = F(hi, k), e = F(hi, k + 1); both(P(j, a, back), P(j, b, back), P(j + 1, e, back), P(j + 1, d, back), col);
      if (back) { both(P(j, a), P(j, b), P(j, b, back), P(j, a, back), WELL); both(P(j + 1, d, back), P(j + 1, e, back), P(j + 1, e), P(j + 1, d), WELL); }
      if (c === 'S') for (const h of [0.25, 0.5, 0.75]) { const g = 0.055, at = (f0, f1, v) => { const p = P(j, f0, DEEP * 0.45), q = P(j + 1, f1, DEEP * 0.45); return p.map((w, m) => mix(w, q[m], v)); }; both(at(a, d, h - g), at(b, e, h - g), at(b, e, h + g), at(a, d, h + g), '#3c4043'); } }
    if (back) for (const [q, out] of [[i, paint[j][i - 1]], [i + 1, paint[j][i + 1]]]) if (q && (!out || out > 'Z')) { const f = [P(j, lo[q]), P(j + 1, hi[q]), P(j + 1, hi[q], back), P(j, lo[q], back)]; if (q === i) both(f[0], f[3], f[2], f[1], WELL); else both(f[3], f[0], f[1], f[2], WELL); }
  });
  // the gaps round its doors
  for (const [f, j0, j1] of seams) for (let j = j0; j < j1; j++) { const A = P(j, f), B = P(j + 1, f), e = 0.005, w = ([x, y, z], d) => [x + d, y, z + s * 0.004]; both(w(A, f ? -e : 0), w(A, e), w(B, e), w(B, f ? -e : 0), WELL); }
  // up to the bonnet or the roof behind it, and under it
  for (let k = 0; k < 8; k++) { const a = k / 8, b = (k + 1) / 8, A = P(last, a), B = P(last, b); both(A, B, [B[0], B[1], z0], [A[0], A[1], z0], TINT); const C = P(0, a), D = P(0, b); both([C[0], C[1], z0], [D[0], D[1], z0], D, C, DARK); }
  // the plate, where the car is furthest out at its height or in its hollow
  { const y = mix(y0, yb, plate), j = R.findIndex((q, i) => i < last && plate >= q[0] && plate < R[i + 1][0]), t = (plate - R[j][0]) / (R[j + 1][0] - R[j][0]), z = mix(P(j, 0)[2], P(j + 1, 0)[2], t) - (paint[j][0] < 'a' ? s * DEEP * (s < 0 ? 0.75 : 0) : 0); S.box(0, y, z + s * 0.012, 0.26, 0.055, 0.008, PLATE); }
  // the lamps' lenses, and the bright line along their foot
  const l = paint.findIndex((q) => q.includes('l')); if (l < 0) return;
  for (const [f, q] of lens) { const a = P(l, f), b = P(l + 1, f), p = [mix(a[0], b[0], 0.5), mix(a[1], b[1], 0.54), mix(a[2], b[2], 0.5) + s * 0.012], g = Math.min(q, (b[1] - a[1]) * 0.36); for (const m of [1, -1]) for (const [e, dz, col] of [[1.28, 0, TRIM], [1, 0.004, '#ffffff']]) for (let k = 0; k < 10; k++) { const U = (i) => { const t = i / 10 * Math.PI * 2; return [p[0] * m + Math.cos(t) * g * e, p[1] + Math.sin(t) * g * e, p[2] + dz]; }; S.v([p[0] * m, p[1], p[2] + dz], col); S.v(U(k), col); S.v(U(k + 1), col); } }
  if (brow) for (let k = 0; k < 4; k++) { const f0 = R[l][1][3], a = mix(f0, 0.985, k / 4), b = mix(f0, 0.985, (k + 1) / 4), lift = (p, h) => [p[0], p[1] + h, p[2] + s * 0.006]; both(lift(P(l, a), 0.004), lift(P(l, b), 0.004), lift(P(l, b), 0.02), lift(P(l, a), 0.02), '#ffffff'); }
}

export function carBody(kind) {
  const C = CARS[kind], S = new Shape(), at = C.at, T = at[0][0], N = at[at.length - 1][0], W = C.wheel, R = W * BODY.ARCH;
  const seg = (z) => { let i = 1; while (i < at.length - 1 && at[i][0] < z) i++; return i; }, raw = (z) => { const i = seg(z), p = at[i - 1], q = at[i], t = Math.min(1, Math.max(0, (z - p[0]) / (q[0] - p[0] || 1))); return p.map((v, k) => mix(v, q[k], t)); };
  // the car's lines at z, a little rounded: [half width, sill, belt, top, its half width]
  const line = (z) => { const a = raw(z - BODY.SOFT), b = raw(z), c = raw(z + BODY.SOFT); return [1, 2, 3, 4, 5].map((k) => (a[k] + 2 * b[k] + c[k]) / 4); };
  // (a front that is round seen from above: narrower the nearer its end)
  const round = (z) => { const u = Math.max(0, (z - N) / BODY.ROUND + 1), v = Math.max(0, (T - z) / BODY.ROUND * 1.6 + 1); return 1 - 0.075 * u * u * u - 0.035 * v * v * v; };
  // what is at z along the car: a front or back window, a house (roof), the posts, a pickup's bed
  const what = (z) => { const i = seg(z), p = at[i - 1], q = at[i], slope = Math.abs(q[4] - p[4]) > 0.26 && Math.max(p[4] - p[3], q[4] - q[3]) > 0.25; return { slope, house: Math.min(p[4] - p[3], q[4] - q[3]) > 0.25, post: kind === 'van' ? q[0] < 0.6 : C.pillars.includes(i - 1), bed: C.bed && q[0] <= C.bed[1] + 0.03 && p[0] < C.bed[1] }; };
  // where it is cut: at its own sections, round the arches, and so that no piece is long
  const Z = new Set([T, N]), arches = C.axles; for (const q of at) Z.add(q[0]);
  for (const a of arches) for (let k = 0; k <= 8; k++) Z.add(a - Math.cos(k / 8 * Math.PI) * R);
  for (const e of [0.04, 0.1, 0.18, 0.28]) { Z.add(T + e); Z.add(N - e); } Z.add(N - BODY.LAMPS[kind]); Z.add(T + BODY.TAILS[kind]);
  let zs = [...Z].sort((a, b) => a - b).filter((z, i, L) => z >= T && z <= N && (i === 0 || i === L.length - 1 || z - L[i - 1] > 0.02));
  for (let i = 1; i < zs.length; i++) if (zs[i] - zs[i - 1] > 0.55) { zs.splice(i, 0, (zs[i] + zs[i - 1]) / 2); i--; }
  const arch = (z) => { for (const a of arches) { const d = Math.abs(z - a); if (d < R - 1e-6) return W + Math.sqrt(R * R - d * d); } return 0; };
  // half a cross section, from the sill to the middle of the roof
  const ring = (z, up = arch(z)) => {
    const [w0, y0, yb, yt, r0] = line(z), w = w0 * round(z), r = r0 * round(z), lo = Math.max(y0, up), h = yb - y0, y = (t) => Math.max(lo + (yb - lo) * t * 0.35, y0 + h * t), house = Math.min(1, Math.max(0, (yt - yb) / 0.3)), out = up ? BODY.FLARE : 0, g = Math.min(0.1, (yt - yb) * 0.3), e = r + 0.035 * house;
    const x = (Y) => { const t = (Y - y0) / h; return w * (0.94 + 0.06 * Math.min(1, t * 3.2) - 0.018 * Math.max(0, t - 0.6) / 0.4); }, side = (t) => mix(w * 0.945, e, t ** 1.15);
    return [[x(lo) + out, lo], [x(Math.max(lo, y(0.2))) + out * 0.6, Math.max(lo + 0.015, y(0.2))], [x(y(0.45)), y(0.45)], [x(y(0.72)) + 0.004, y(0.72)], [w * 0.98, yb - 0.035], [w * 0.945, yb],
      [side(0.06), yb + (yt - g - yb) * 0.06], [side(0.55), yb + (yt - g - yb) * 0.55], [e, yt - g], [r - 0.055, yt - g * 0.12], [r * 0.6, yt + 0.008], [0, yt + 0.02]].map(([X, Y]) => [X, Y, z]);
  };
  const face = (a, b, c, d, col) => { for (const s of [1, -1]) { const q = [a, b, c, d].map(([x, y, z]) => [x * s, y, z]); if (s < 0) S.quad(q[3], q[2], q[1], q[0], col); else S.quad(...q, col); } };
  const K = 11, lampAt = (z, k) => (z > N - BODY.LAMPS[kind] && k === 4 ? LAMP : z < T + BODY.TAILS[kind] && (k === 4 || k === 3 && (kind === 'van' || kind === 'pickup')) ? TAIL : null);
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
  // nose and tail: each a net of rows and columns, bowed forwards, its cells painted or set back
  for (const s of [-1, 1]) fascia(S, ring(s > 0 ? N : T, 0), s, (s > 0 ? NOSES : TAILS)[kind]);
  const fr = at.findIndex((q, i) => i > 3 && q[4] - q[3] < 0.2 && q[0] > 0), M = at[fr], zm = M[0] - 0.3;
  // its mirrors: an arm, a round back, the glass
  for (const s of [-1, 1]) {
    S.tube([s * (M[1] * 0.95), M[3] + 0.02, zm + 0.02], [s * (M[1] + 0.06), M[3] + 0.05, zm], 0.022, 0.018, 5, DARK);
    const x = s * (M[1] + 0.115), y = M[3] + 0.09, U = (i, q) => { const t = i / 12 * Math.PI * 2, c = Math.cos(t), v = Math.sin(t), e = Math.max(Math.abs(c), Math.abs(v)) ** 0.55; return [x + s * c / e * 0.105 * q[0], y + v / e * 0.07 * q[0], zm + q[1]]; }, rows = [[0.96, -0.07], [1, -0.03], [0.9, 0.035], [0.6, 0.075], [0, 0.09]];
    for (let j = 1; j < rows.length; j++) for (let i = 0; i < 12; i++) { const q = [U(i, rows[j - 1]), U(i + 1, rows[j - 1]), U(i + 1, rows[j]), U(i, rows[j])]; S.quad(...(s > 0 ? q : [q[1], q[0], q[3], q[2]]), j === 1 ? DARK : TINT); }
    for (let i = 0; i < 12; i++) { const q = [[x, y, zm - 0.066], U(i + 1, [0.92, -0.066]), U(i, [0.92, -0.066])]; for (const p of s > 0 ? q : [q[0], q[2], q[1]]) S.v(p, GLASS); }
  }
  const skin = S.pos.length / 3;
  // door seams, handles, a rack
  for (const s of [-1, 1]) {
    for (const i of C.pillars) { const z = at[i][0], r = ring(z, 0); for (let k = 2; k <= 5; k++) { const [a, b] = [r[k - 1], r[k]]; S.quad(...(s > 0 ? [[a[0] + 0.004, a[1], z + 0.007], [a[0] + 0.004, a[1], z - 0.007], [b[0] + 0.004, b[1], z - 0.007], [b[0] + 0.004, b[1], z + 0.007]] : [[-a[0] - 0.004, a[1], z - 0.007], [-a[0] - 0.004, a[1], z + 0.007], [-b[0] - 0.004, b[1], z + 0.007], [-b[0] - 0.004, b[1], z - 0.007]]), TRIM); } S.box(s * (r[4][0] + 0.012), r[4][1] - 0.075, z + 0.15, 0.014, 0.014, 0.085, kind === 'hatch' || kind === 'pickup' ? TINT : DARK); }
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
  for (let i = 0; i < 10; i++) for (const p of [[x - s * 0.21, r, z], P(x - s * 0.21, 0.985, (i + 1) / 10 * Math.PI * 2), P(x - s * 0.21, 0.985, i / 10 * Math.PI * 2)]) S.v(p, WELL);   // (its inner side)
  for (let i = 0; i < 8; i++) for (const p of [[x - s * 0.018, r, z], P(x - s * 0.022, 0.17, i / 8 * Math.PI * 2), P(x - s * 0.022, 0.17, (i + 1) / 8 * Math.PI * 2)]) S.v(p, '#6d7276');
}
