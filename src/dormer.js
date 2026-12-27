// The dormers in a house's roof: a window with cheeks and a roof of its own, that has a thickness, boards along its edges, stands out over the
// window and has lead round its foot, where it comes through the tiles. Two sorts: one with a little gable, and one whose roof runs on
// flatter than the big one until that catches up with it (the sort most farmhouses have). Pure (tests/dormer.accuracy.test.js); built by src/house-dress.js.
import { COAT, BAY } from './facade-paint.js';

export const DORMER = {
  W: 1.9, H: 1.55, ROOF: 0.62, EVERY: 5.2,       // m: how wide, how high to its eaves, how steep its roof, from one to the next
  SHED: { SHARE: 0.42, W: 2.5, H: 1.3, FLAT: 0.32 },   // the share of houses with the other sort; m; how steep its roof is, of the big one's
  AT: [0.62, 0.86], UNDER: 0.12,                 // where its window stands, from the ridge out to the wall (it moves down where the roof is low); m its ridge stays under the big one's
  OUT: 0.24, SIDE: 0.2, THICK: 0.12,             // m: how far its roof stands out over the window and to the sides, and how thick it is
  LEAD: { WIDE: 0.13, UP: 0.018, HUE: '#7f8487' },
};
// where it stands on the slope and where its lines run: m out from the ridge (foot: its front, back: where its eaves run into the big roof, deep: where its
// ridge does) and up (y0: its foot, y1: its eaves, top: its ridge). hw, p, ridge: the big roof's half width, pitch and top
export function dormerOf({ hw, p, ridge }, shed) {
  // (on a low roof further down, and lower itself: its own ridge stays UNDER the big one's)
  const D = DORMER, s = D.SHED, flat = p * s.FLAT, rise = D.ROOF * D.W / 2 + D.THICK, H0 = shed ? s.H : D.H, need = (h) => (shed ? 0.15 + h / (p - flat) : (h + rise + D.UNDER) / p), foot = Math.min(hw * D.AT[1], Math.max(hw * D.AT[0], need(H0))), y0 = ridge - foot * p;
  if (shed) { const H = Math.min(H0, (foot - 0.15) * (p - flat)), back = foot - H / (p - flat), top = y0 + (foot - back) * p; return { shed, d: s.W / 2, foot, y0, y1: y0 + H, top, back, deep: back, slope: flat }; }
  const H = Math.min(H0, foot * p - rise - D.UNDER), y1 = y0 + H, top = y1 + D.ROOF * D.W / 2; return { shed: false, d: D.W / 2, foot, y0, y1, top, back: foot - H / p, deep: foot - (top - y0) / p };
}
// q(o, w, y): a spot o m along the slope from its middle, w m out from the ridge, y up. across, out: the ways those two go. put(P, F, look): a flat piece of triangles.
// look: { wall, cheek, roof, edge }: { colour, coat }; tiles: it is a clay roof, and has round tiles on its ridge
export function buildDormer(g, q, { across, out }, look, put, tiles = false) {
  const { d, foot, y0, y1, top, back, deep, shed } = g, D = DORMER, o = D.OUT, e = D.SIDE, T = D.THICK, UP = [0, 1, 0], neg = (v) => v.map((x) => -x), sub = (A, B) => A.map((x, i) => x - B[i]), dist = (A, B) => Math.hypot(...sub(A, B));
  // a triangle, or a quad as two, wound so that it looks along `way`
  const face = (way, P, F, l) => { const a = sub(P[1], P[0]), b = sub(P[2], P[0]), n = (a[1] * b[2] - a[2] * b[1]) * way[0] + (a[2] * b[0] - a[0] * b[2]) * way[1] + (a[0] * b[1] - a[1] * b[0]) * way[2], I = P.length === 3 ? (n < 0 ? [0, 2, 1] : [0, 1, 2]) : n < 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]; put(I.map((i) => P[i]), I.map((i) => F[i]), l); };
  const strip = (way, A, B, C, E, l, w = dist(A, B), h = dist(B, C)) => face(way, [A, B, C, E], [[0, 0], [w, 0], [w, h], [0, h]], l), S = [1, -1];
  // the window's wall, and the cheeks
  const cut = shed ? [0.52, 2.16] : [0.28, 2.3]; face(out, [q(-d, foot, y0), q(d, foot, y0), q(d, foot, y1), q(-d, foot, y1)], [[-1.5, cut[0]], [1.5, cut[0]], [1.5, cut[1]], [-1.5, cut[1]]], { ...look.wall, k: 1 / 3, n: 1, floor: 2.5, storeys: 1, ground: BAY.PICTURE });
  for (const s of S) { const P = [q(s * d, foot, y0), q(s * d, foot, y1), q(s * d, back, shed ? top : y1)]; face(s > 0 ? across : neg(across), P, P.map((v, i) => [i < 2 ? 0 : foot - back, v[1] - y0]), look.cheek); }
  // lead round its foot, on the tiles
  const L = D.LEAD, p = (y1 - y0) / Math.max(1e-6, foot - back), lead = { colour: L.HUE, coat: COAT.PLASTER }, rise = shed ? (top - y0) / (foot - back) : p, on = (a, w) => q(a, w, y0 + (foot - w) * rise + L.UP); strip(UP, on(-d - L.WIDE, foot + L.WIDE * 1.4), on(d + L.WIDE, foot + L.WIDE * 1.4), on(d + L.WIDE, foot), on(-d - L.WIDE, foot), lead);
  for (const s of S) strip(UP, on(s * d, foot), on(s * (d + L.WIDE), foot), on(s * (d + L.WIDE), back), on(s * d, back), lead);
  if (shed) {
    // one slope, up to where the big roof meets it
    const w0 = foot + o, a = d + e, k = g.slope, low = y1 - k * o, A = [q(-a, w0, low + T), q(a, w0, low + T), q(a, back - 0.02, top + T * 0.4), q(-a, back - 0.02, top + T * 0.4)], run = Math.hypot(w0 - back, top - low); face(UP, A, [[-a, 0], [a, 0], [a, run], [-a, run]], look.roof);
    strip(out, q(-a, w0, low), q(a, w0, low), A[1], A[0], look.edge); strip([0, -1, 0], q(-a, w0, low), q(a, w0, low), q(a, foot, y1), q(-a, foot, y1), look.edge);
    for (const s of S) { strip(s > 0 ? across : neg(across), q(s * a, w0, low), q(s * a, back, top), q(s * a, back, top + T * 0.4), q(s * a, w0, low + T), look.edge); strip([0, -1, 0], q(s * a, w0, low), q(s * d, w0, low), q(s * d, back, top), q(s * a, back, top), look.edge); }
    return;
  }
  face(out, [q(-d, foot, y1), q(d, foot, y1), q(0, foot, top)], [[-d, 0], [d, 0], [0, top - y1]], look.wall);
  const r = D.ROOF, a = d + e, low = y1 - e * r, w0 = foot + o, run = Math.hypot(a, top - low);
  for (const s of S) {
    // tiles in courses along its eaves; the slope ends where it meets the big roof
    const A = [q(s * a, w0, low + T), q(0, w0, top + T), q(0, Math.max(0, deep - T / p), top + T), q(s * a, Math.max(0.02, back + (e * r - T) / p), low + T)]; face([across[0] * s * r, 1, across[2] * s * r], A, [[0, 0], [0, run], [A[1][0] === A[2][0] && A[1][2] === A[2][2] ? 0 : dist(A[1], A[2]), run], [dist(A[0], A[3]), 0]], look.roof);
    strip(out, q(s * a, w0, low), q(0, w0, top), A[1], A[0], look.edge); strip([-across[0] * s * r, -1, -across[2] * s * r], q(s * a, w0, low), q(0, w0, top), q(0, foot, top), q(s * a, foot, low), look.edge);
    const side = s > 0 ? across : neg(across); strip(side, q(s * a, w0, low), q(s * a, back + e * r / p, low), A[3], A[0], look.edge); strip([0, -1, 0], q(s * a, w0, low), q(s * d, w0, y1), q(s * d, back, y1), q(s * a, back + e * r / p, low), look.edge);
    if (tiles) { const h = 0.12, B = [q(0, w0 + 0.02, top + T + 0.07), q(s * h, w0 + 0.02, top + T + 0.02 - h * r), q(s * h, Math.max(0, deep - T / p), top + T + 0.02 - h * r), q(0, Math.max(0, deep - T / p), top + T + 0.07)], l = dist(B[0], B[3]); face([across[0] * s * r, 1, across[2] * s * r], B, [[COAT.M / 18, 0], [0, 0], [0, l], [COAT.M / 18, l]], look.roof); }
  }
}
