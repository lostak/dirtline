// Cars as they stand at a bike park: hatchbacks, wagons with bikes on the hitch, pickups with bikes over the tailgate, vans to sleep in.
// Shapes only, pure (tested): each a skin over a few cross sections with soft edges, windows, wheels, lamps; `far`: a few faces. src/street.js
// parks them. z: forwards, y: up from the ground, x: to the side; m
import * as THREE from '../vendor/three.module.min.js';
import { Shape, TINT } from './lifts.js';

const GLASS = '#1c242b', RUBBER = '#17181a', DARK = '#222527', CHROME = '#a9aeb2', TAIL = '#8f1512', LAMP = '#dfe3e2', PLATE = '#d9d8d0';
// from the tail to the nose: [z, half width, sill, belt line, roof or bonnet there, its half width]; pillars: between which of them the side is painted
export const CARS = {
  hatch: { L: 4.2, W: 1.8, H: 1.48, wheel: 0.32, axles: [-1.28, 1.3], pillars: [4, 6], at: [[-2.1, 0.8, 0.28, 0.88, 0.92, 0.62], [-2.02, 0.85, 0.3, 0.92, 1.0, 0.62], [-1.55, 0.89, 0.22, 0.95, 1.4, 0.58], [-1.05, 0.9, 0.2, 0.95, 1.47, 0.6], [-0.92, 0.9, 0.2, 0.95, 1.48, 0.61], [-0.02, 0.9, 0.2, 0.94, 1.48, 0.62], [0.09, 0.9, 0.2, 0.93, 1.47, 0.62], [0.42, 0.9, 0.2, 0.93, 1.43, 0.61], [1.18, 0.89, 0.2, 0.92, 0.98, 0.68], [1.8, 0.87, 0.2, 0.85, 0.9, 0.66], [2.1, 0.77, 0.24, 0.74, 0.78, 0.56]] },
  wagon: { L: 4.7, W: 1.88, H: 1.7, wheel: 0.36, axles: [-1.38, 1.42], pillars: [3, 5, 7], rack: true, bikes: true, at: [[-2.35, 0.86, 0.34, 1.02, 1.07, 0.68], [-2.28, 0.9, 0.34, 1.06, 1.14, 0.68], [-2.0, 0.93, 0.28, 1.08, 1.62, 0.64], [-1.32, 0.94, 0.26, 1.08, 1.69, 0.67], [-1.2, 0.94, 0.26, 1.08, 1.7, 0.67], [-0.28, 0.94, 0.26, 1.07, 1.7, 0.68], [-0.16, 0.94, 0.26, 1.07, 1.7, 0.68], [0.4, 0.94, 0.26, 1.05, 1.64, 0.67], [1.05, 0.93, 0.26, 1.03, 1.1, 0.74], [2.02, 0.92, 0.27, 0.98, 1.03, 0.74], [2.35, 0.83, 0.3, 0.89, 0.94, 0.64]] },
  pickup: { L: 5.4, W: 1.98, H: 1.84, wheel: 0.4, axles: [-1.62, 1.72], pillars: [4, 6], bed: [-2.6, -0.72], bikes: true, at: [[-2.7, 0.94, 0.5, 1.1, 1.13, 0.9], [-2.66, 0.97, 0.44, 1.14, 1.17, 0.92], [-0.7, 0.98, 0.34, 1.14, 1.17, 0.92], [-0.62, 0.98, 0.34, 1.14, 1.76, 0.7], [-0.45, 0.98, 0.34, 1.14, 1.82, 0.71], [0.22, 0.98, 0.34, 1.13, 1.84, 0.72], [0.34, 0.98, 0.34, 1.13, 1.83, 0.72], [0.72, 0.98, 0.34, 1.13, 1.77, 0.71], [1.32, 0.98, 0.34, 1.12, 1.19, 0.82], [2.42, 0.97, 0.36, 1.1, 1.16, 0.84], [2.7, 0.92, 0.4, 1.03, 1.09, 0.76]] },
  van: { L: 5.9, W: 2.02, H: 2.6, wheel: 0.35, axles: [-1.75, 1.85], pillars: [3], rack: true, at: [[-2.95, 0.94, 0.42, 1.2, 2.42, 0.78], [-2.9, 0.98, 0.34, 1.22, 2.54, 0.82], [-1.0, 1.0, 0.28, 1.22, 2.6, 0.84], [0.55, 1.0, 0.28, 1.22, 2.58, 0.84], [0.95, 1.0, 0.28, 1.21, 2.52, 0.82], [1.18, 1.0, 0.28, 1.2, 2.42, 0.8], [2.2, 0.98, 0.3, 1.14, 1.24, 0.82], [2.68, 0.96, 0.32, 1.02, 1.08, 0.8], [2.95, 0.88, 0.34, 0.9, 0.95, 0.7]] },
};
export const KINDS = Object.keys(CARS);
// one cross section, from the sill up to the middle of the roof
const ring = ([z, w, y0, yb, yt, r]) => [[w * 0.92, y0, z], [w, y0 + (yb - y0) * 0.4, z], [w * 0.985, yb - 0.07, z], [w * 0.94, yb, z], [r + 0.03, yt - Math.min(0.07, (yt - yb) * 0.6), z], [r * 0.82, yt, z], [0, yt + 0.02, z]];
export function carShape(kind, far = false) {
  const C = CARS[kind], S = new Shape(), at = far ? C.at.filter((_, i) => i === 0 || i === C.at.length - 1 || !C.pillars.includes(i) || kind === 'van') : C.at, R = at.map(ring), body = [];
  const face = (a, b, c, d, col) => { for (const s of [1, -1]) { const q = [a, b, c, d].map(([x, y, z]) => [x * s, y, z]); if (s < 0) S.quad(q[3], q[2], q[1], q[0], col); else S.quad(...q, col); } };
  for (let i = 1; i < R.length; i++) {
    const p = at[i - 1], q = at[i], slope = Math.abs(q[4] - p[4]) > 0.26 && Math.max(p[4] - p[3], q[4] - q[3]) > 0.25, house = Math.min(p[4] - p[3], q[4] - q[3]) > 0.25, pillar = kind === 'van' ? q[0] < 0.6 : !far && C.pillars.includes(i - 1);
    const bed = C.bed && q[0] <= C.bed[1] + 0.03 && p[0] < C.bed[1];
    for (let k = 1; k < 7; k++) {
      if (far && (k === 1 || k === 5)) continue; const lo = far && k === 2 ? 0 : far && k === 6 ? 4 : k - 1;
      let col = TINT; if (k === 4 && (house || slope) && !pillar && !bed) col = GLASS; if (k > 4 && slope && !bed) col = GLASS; if (bed && k > 4) col = DARK;
      face(R[i - 1][lo], R[i - 1][k], R[i][k], R[i][lo], col);
    }
    S.quad([-R[i - 1][0][0], R[i - 1][0][1], p[0]], [R[i - 1][0][0], R[i - 1][0][1], p[0]], [R[i][0][0], R[i][0][1], q[0]], [-R[i][0][0], R[i][0][1], q[0]], RUBBER);
  }
  // nose and tail
  for (const [r, s] of [[R[0], -1], [R[R.length - 1], 1]]) for (let k = 1; k < 7; k++) { const a = r[k - 1], b = r[k], A = [-a[0], a[1], a[2]], B = [-b[0], b[1], b[2]]; if (s > 0) S.quad(A, a, b, B, k === 4 && kind === 'van' && s < 0 ? GLASS : TINT); else S.quad(a, A, B, b, k === 4 && kind === 'van' ? GLASS : TINT); }
  const skin = S.pos.length / 3, end = at[0], nose = at[at.length - 1], T = end[0], N = nose[0], w = C.wheel;
  if (far) { for (const z of C.axles) for (const s of [-1, 1]) S.box(s * (C.W / 2 - 0.1), w * 0.9, z, 0.12, w * 0.9, w * 0.85, RUBBER); S.box(0, end[3] - 0.12, T - 0.01, end[1] * 0.95, 0.07, 0.02, TAIL);
    // (what makes a car of it from across a car park: lamps with the grille between them, dark bumpers, a plate)
    S.box(0, nose[3] - 0.06, N - 0.02, nose[1] * 0.93, 0.065, 0.04, LAMP).box(0, nose[2] + 0.05, N - 0.02, nose[1] * 0.98, 0.1, 0.06, DARK).box(0, end[2] + 0.07, T - 0.02, end[1] * 0.97, 0.1, 0.06, DARK); const flat = (x, y, h, z, col) => (z > 0 ? S.quad([-x, y - h, z], [x, y - h, z], [x, y + h, z], [-x, y + h, z], col) : S.quad([x, y - h, z], [-x, y - h, z], [-x, y + h, z], [x, y + h, z], col));
    flat(nose[1] * 0.56, nose[3] - 0.07, 0.075, N + 0.03, DARK); flat(0.25, nose[2] + 0.06, 0.055, N + 0.05, PLATE); flat(0.25, end[2] + 0.26, 0.055, T - 0.03, PLATE); return { S, skin }; }
  for (const z of C.axles) for (const s of [-1, 1]) {
    const x = s * (C.W / 2 + 0.004), disc = (X, r, n, col) => { for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, b = (i + 1) / n * Math.PI * 2, P = [[X, w, z], [X, w + Math.cos(a) * r, z + Math.sin(a) * r * s], [X, w + Math.cos(b) * r, z + Math.sin(b) * r * s]]; for (const p of P) S.v(p, col); } };
    disc(x, w * 1.2, 12, '#0d0e0f'); S.tube([x - s * 0.24, w, z], [x + s * 0.02, w, z], w, w, 14, RUBBER, true); disc(x + s * 0.024, w * 0.66, 10, '#868b8f'); for (let k = 0; k < 5; k++) { const a = k * 1.2566 + 0.3, c = Math.cos(a), q = Math.sin(a) * s, X = x + s * 0.027, h = w * 0.55, e = w * 0.12; S.v([X, w + c * h - q * e * s, z + q * h + c * e * s], RUBBER); S.v([X, w + c * h + q * e * s, z + q * h - c * e * s], RUBBER); S.v([X, w + c * w * 0.2, z + q * w * 0.2], RUBBER); }
  }
  // lamps, plates, grille, bumpers, door seams, handles, mirrors
  for (const s of [-1, 1]) {
    S.box(s * end[1] * 0.84, end[3] - 0.16, T - 0.005, 0.1, 0.1, 0.03, TAIL).box(s * nose[1] * 0.78, nose[3] - 0.05, N - 0.03, 0.13, 0.065, 0.05, LAMP);
    const m = at.findIndex((q, i) => i > 3 && q[4] - q[3] < 0.2 && q[0] > 0), M = at[m]; S.box(s * (M[1] + 0.1), M[3] + 0.06, M[0] - 0.22, 0.1, 0.075, 0.05, TINT).box(s * (M[1] + 0.1), M[3] + 0.06, M[0] - 0.275, 0.085, 0.06, 0.008, GLASS);
    for (const i of C.pillars) { const q = at[i]; S.box(s * q[1] * 0.993, (q[2] + q[3]) / 2 + 0.03, q[0], 0.008, (q[3] - q[2]) / 2 - 0.06, 0.008, DARK).box(s * q[1] * 0.99, q[3] - 0.13, q[0] + 0.14, 0.02, 0.016, 0.08, kind === 'hatch' ? TINT : DARK); }
  }
  S.box(0, end[2] + 0.08, T - 0.02, end[1] * 0.97, 0.09, 0.07, DARK).box(0, nose[2] + 0.04, N - 0.02, nose[1] * 0.98, 0.09, 0.07, DARK).box(0, nose[3] - 0.08, N + 0.005, nose[1] * 0.5, 0.06, 0.015, DARK).box(0, end[2] + 0.24, T - 0.04, 0.25, 0.06, 0.01, PLATE).box(0, nose[2] + 0.05, N + 0.055, 0.25, 0.055, 0.008, PLATE);
  if (C.rack) { const y = C.H + 0.05; for (const s of [-1, 1]) S.box(s * 0.58, y, -0.7, 0.02, 0.02, kind === 'van' ? 1.5 : 0.95, DARK); for (const z of [-1.3, -0.1]) S.box(0, y + 0.03, z, 0.62, 0.02, 0.03, DARK); if (kind === 'van') S.box(0, y + 0.12, -1.6, 0.4, 0.09, 0.5, '#8f9498'); }
  return { S, skin };
}
// from further off: a body and a cabin, 20 faces
export function carBlock(kind) {
  const { at, bed, H } = CARS[kind], S = new Shape(), T = at[0], N = at[at.length - 1], w = at[4][1] * 0.97, y = at[4][3], roof = at.filter((q) => q[4] > H - 0.12), a = kind === 'van' ? T[0] : bed ? bed[1] : roof[0][0] - 0.35, b = roof[roof.length - 1][0] + 0.55, r = at[4][5], C = kind === 'van' ? TINT : GLASS;
  const box = (x0, x1, z0, z1, z2, z3, y0, y1, side, top) => { S.quad([x0, y0, z1], [x0, y0, z0], [x1, y1, z2], [x1, y1, z3], side).quad([-x0, y0, z0], [-x0, y0, z1], [-x1, y1, z3], [-x1, y1, z2], side).quad([-x0, y0, z1], [x0, y0, z1], [x1, y1, z3], [-x1, y1, z3], side === C ? GLASS : side).quad([x0, y0, z0], [-x0, y0, z0], [-x1, y1, z2], [x1, y1, z2], side).quad([-x1, y1, z3], [x1, y1, z3], [x1, y1, z2], [-x1, y1, z2], top); };
  box(w, w, T[0], N[0], T[0], N[0] - 0.25, 0.3, y, TINT, bed ? DARK : TINT); box(w * 0.95, r, a, b, kind === 'van' ? T[0] : a + (bed ? 0.05 : 0.35), b - 0.55, y, H, C, TINT); return { S, skin: 0 };
}
// a bike's wheel round (x, y, z), standing along x or, along: 2, along z: a tyre without a gap, the rim in it, spokes.
// fine false: from further off, a tyre alone, with fewer corners
export function bikeWheel(S, x, y, z, along = 0, fine = true) {
  const r = 0.35, n = fine ? 20 : 12, m = fine ? 5 : 3;
  const P = (a, q, off) => { const t = a / n * Math.PI * 2, c = Math.cos(t) * q, s = Math.sin(t) * q; return along ? [x + off, y + s, z + c] : [x + c, y + s, z - off]; };
  const T = Array.from({ length: m }, (_, k) => { const t = k / m * Math.PI * 2; return [r + Math.cos(t) * 0.027, Math.sin(t) * 0.027]; });
  for (let i = 0; i < n; i++) { T.forEach((p, k) => { const q = T[(k + 1) % m]; S.quad(P(i, ...p), P(i, ...q), P(i + 1, ...q), P(i + 1, ...p), RUBBER); }); if (fine) for (const s of [1, -1]) { const a = P(i, r - 0.05, s * 0.014), b = P(i + 1, r - 0.05, s * 0.014), c = P(i + 1, r - 0.018, s * 0.018), d = P(i, r - 0.018, s * 0.018); if (s > 0) S.quad(b, c, d, a, CHROME); else S.quad(a, d, c, b, CHROME); } }
  for (let k = 0; fine && k < 10; k++) S.tube(P(k * n / 10, 0.02, k & 1 ? 0.02 : -0.02), P(k * n / 10 + 0.4, r - 0.05, 0), 0.003, 0.003, 3, CHROME);
  if (along) S.box(x, y, z, 0.05, 0.03, 0.03, CHROME); else S.box(x, y, z, 0.03, 0.03, 0.05, CHROME);
}
// two bikes on the back of it, drawn only near and only on some; the second colour is theirs
// a bike seen from the side: along x (d: 1 or -1, its front), its axles at (y, z)
export function bikeOn(S, x0, y, z0, d, col, fine = true) {
  const P = (x, h) => [x0 + x * d, y + h, z0];
  for (const e of [-0.6, 0.6]) bikeWheel(S, x0 + e * d, y, z0, 0, fine); for (const [a, b, r] of [[P(-0.6, 0), P(-0.1, -0.02), 0.018], [P(-0.1, -0.02), P(0.32, 0.36), 0.032], [P(-0.22, 0.36), P(0.33, 0.44), 0.026], [P(-0.1, -0.02), P(-0.24, 0.5), 0.022], [P(-0.6, 0), P(-0.2, 0.3), 0.018]]) S.tube(a, b, r, r, 5, col); S.tube(P(0.6, 0), P(0.31, 0.55), 0.024, 0.024, 5, DARK).tube([x0 + 0.31 * d, y + 0.6, z0 - 0.2], [x0 + 0.31 * d, y + 0.6, z0 + 0.2], 0.014, 0.014, 4, DARK).box(x0 - 0.26 * d, y + 0.56, z0, 0.12, 0.025, 0.05, DARK);
}
export function bikesShape(kind, fine = true) {
  const C = CARS[kind], S = new Shape();
  if (kind === 'pickup') { // over the tailgate: the front wheels hang outside
    for (const [x, col] of [[-0.45, TINT], [0.12, '#d8d5cc'], [0.6, '#2c6e8f']]) { const z0 = C.at[0][0], P = (z, y) => [x, y, z]; bikeWheel(S, x, 0.9, z0 - 0.28, 2, fine); bikeWheel(S, x, 1.12, z0 + 0.9, 2, fine); S.tube(P(z0 - 0.28, 0.9), P(z0 + 0.08, 1.42), 0.026, 0.026, 5, DARK).tube(P(z0 + 0.08, 1.36), P(z0 + 0.42, 1.08), 0.03, 0.03, 5, col).tube(P(z0 + 0.08, 1.4), P(z0 + 0.6, 1.4), 0.026, 0.026, 5, col).tube(P(z0 + 0.42, 1.08), P(z0 + 0.62, 1.56), 0.022, 0.022, 5, col).tube(P(z0 + 0.9, 1.12), P(z0 + 0.42, 1.08), 0.018, 0.018, 5, col).tube([x - 0.32, 1.5, z0 + 0.06], [x + 0.32, 1.5, z0 + 0.06], 0.014, 0.014, 4, DARK); }
    S.box(0, 1.12, C.at[0][0] - 0.03, 0.85, 0.16, 0.035, '#26292b'); return { S, skin: 0 };
  }
  const z = C.at[0][0]; S.box(0, 0.45, z - 0.35, 0.04, 0.04, 0.4, DARK); for (const q of [-0.26, -0.56]) S.box(0, 0.52, z + q, 0.75, 0.025, 0.05, DARK); bikeOn(S, 0, 0.9, z - 0.26, 1, TINT, fine); bikeOn(S, 0, 0.92, z - 0.56, -1, '#c9c4b8', fine); return { S, skin: 0 };
}
// Shape -> geometry with soft edges: corners share a normal with the faces round them that turn less than `crease`
export function softGeometry({ S, skin = Infinity }, crease = 0.8) {
  const g = S.geometry(), P = S.pos, n = P.length / 3, N = g.attributes.normal.array, at = new Map(), lim = Math.cos(crease), key = (i) => `${Math.round(P[i * 3] * 500)},${Math.round(P[i * 3 + 1] * 500)},${Math.round(P[i * 3 + 2] * 500)}`, out = new Float32Array(N);
  const m = Math.min(n, skin); for (let i = 0; i < m; i++) { const k = key(i); let a = at.get(k); if (!a) at.set(k, (a = [])); a.push(i); }
  for (let i = 0; i < m; i++) { let x = 0, y = 0, z = 0; const o = i * 3; for (const j of at.get(key(i))) { const q = j * 3; if (N[o] * N[q] + N[o + 1] * N[q + 1] + N[o + 2] * N[q + 2] > lim) { x += N[q]; y += N[q + 1]; z += N[q + 2]; } } const L = Math.hypot(x, y, z) || 1; out[o] = x / L; out[o + 1] = y / L; out[o + 2] = z / L; }
  N.set(out); return g;
}
