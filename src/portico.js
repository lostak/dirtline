// The way into a big hotel (src/hotel.js): a gable roof on two stone pillars with timber posts on them, reaching out from its door so far that a
// car stops under it, with a truss of beams in its front, and a lobby of glass behind it. Where it fits is told from the house and the land round it; no
// post of it stands on a road or a trail. Pure (tests/portico.accuracy.test.js); src/house-dress.js puts it among the house's other things from close by.
import { BAY, COAT } from './facade-paint.js';
import { PLAN } from './facade-plan.js';

export const PORTICO = {
  DEEP: [5.4, 3.4], HALF: [3.7, 2.1], EDGE: 0.45,          // m: how far out it reaches, the first that fits; half as wide as its posts stand, at most and at least; how far its roof goes on past them
  CLEAR: 2.75, PITCH: 0.5, THICK: 0.2,                    // m: under its beams; its roof's pitch; the roof's edge
  PIER: [0.36, 1.15], POST: 0.15, BEAM: [0.11, 0.3],      // m: half a pillar's side and how high it is; half a post's side; a beam, half as wide and as high
  LOBBY: [1.5, 1.05, 2.6],                                 // m: half as wide, how far out, how high
  STEP: [0.17, 0.32, 9], WAY: 1.3,                         // m: a step's height and depth, the most of them; half as wide as they are
  FALL: 1.6, ASIDE: 0.8,                                   // m: no further down to the ground at its posts than this; it may stand so far aside of the door
};
// where on a wall L long with its door s m along it: { s: the middle, half: half as wide as there is room for } or null. (Its lobby stands before the door, so it may move a little)
export function roomFor(s, L) {
  const E = PORTICO.EDGE, half = Math.min(PORTICO.HALF[0], L / 2 - E); if (half < PORTICO.HALF[1]) return null;
  for (const h of [half, (half + PORTICO.HALF[1]) / 2, PORTICO.HALF[1]]) { const m = Math.min(L - h - E, Math.max(h + E, s)); if (Math.abs(m - s) <= PORTICO.ASIDE) return { s: m, half: h }; } return null;
}
// how high its roof's ridge is over its sill
export const ridgeOver = (half) => PORTICO.CLEAR + PORTICO.BEAM[1] + (half + 0.05) * PORTICO.PITCH;
// is this balcony (s0 .. s1 m along the door's wall, its floor at y) in the way of its roof? Then the hotel does without it: those windows look out over the roof
export const inItsWay = (q, s0, s1, y) => s1 > q.s - q.half - PORTICO.EDGE && s0 < q.s + q.half + PORTICO.EDGE && y - 0.2 < q.yd + ridgeOver(q.half);
// { s, yd, half, deep, foot: how low its pillars go, steps: so many down to the ground } or null. door: { s: m along the front wall, yd: its sill } ; free, ground: as in src/house-dress.js porchOf
export function porticoOf(b, { s: door, yd }, { free, ground }) {
  if (!b.hotel || !b.hotel.runs.some(Boolean) || !b.front || b.trades) return null; const [A, B] = b.front, L = Math.hypot(B[0] - A[0], B[1] - A[1]), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], room = roomFor(door, L); if (!room) return null; const { s, half } = room;
  const at = (a, o) => [A[0] + u[0] * (s + a) - u[1] * o, A[1] + u[1] * (s + a) + u[0] * o];
  next: for (const deep of PORTICO.DEEP) {
    let foot = yd - 0.4; for (const a of [-half, 0, half]) for (const o of [0.5, deep / 2, deep + 0.4]) { const p = at(a, o); if (!free(...p)) continue next; const y = ground(...p); if (y == null) continue; if (y < yd - PORTICO.FALL || y > yd + 0.35) continue next; foot = Math.min(foot, y); }
    const low = ground(...at(0, deep)); return { s, yd, half, deep, foot: foot - 0.2, steps: low == null ? 0 : Math.min(PORTICO.STEP[2], Math.max(0, Math.ceil((yd + 0.05 - low) / PORTICO.STEP[0]) - 1)) };
  }
  return null;
}
// along(s, o): the point s m along the wall and o m out of it; box, quad, facing: the tools of src/house-dress.js; u, out: along the wall and out of it
export function buildPortico(b, q, { along, plank, box, quad, facing, u, out }, { wood, boards }) {
  const { s, yd, half: H, deep: D, foot } = q, S = b.style, P = PORTICO, E = P.EDGE, p = P.PITCH, T = P.THICK, [bw, bh] = P.BEAM, y0 = yd + P.CLEAR, y1 = y0 + bh, W = H + E, F = D + E, eave = y1 - (E - 0.05) * p, ridge = yd + ridgeOver(H), up = W * Math.hypot(1, p);
  const at = (a, o, y) => { const c = along(s + a, o); return [c[0], y, c[1]]; }, R = { colour: S.roofColour, coat: S.roof }, stone = { colour: S.base[0] === COAT.STONE ? S.base[1] : '#857d70', coat: COAT.STONE }, cap = { colour: '#a29b8e', coat: COAT.PLASTER };
  // its roof: two slopes from the wall out, boards under them, thick edges
  for (const e of [1, -1]) {
    facing([0, 1, 0], at(e * W, 0, eave), at(e * W, F, eave), at(0, F, ridge), at(0, 0, ridge), R, F, up); facing([0, -1, 0], at(e * W, 0, eave - T), at(e * W, F, eave - T), at(0, F, ridge - T), at(0, 0, ridge - T), boards, F, up);
    facing([u[0] * e, 0, u[1] * e], at(e * W, 0, eave - T), at(e * W, F, eave - T), at(e * W, F, eave), at(e * W, 0, eave), wood, F, T); facing([out[0], 0, out[1]], at(e * W, F, eave - T), at(0, F, ridge - T), at(0, F, ridge), at(e * W, F, eave), wood, up, T);
  }
  // pillars and posts, the beams on them and, back to the wall, over their sides
  for (const e of [1, -1]) {
    const a = e * (H - P.PIER[0] * 0.4), o = D - P.PIER[0], r = P.PIER[0], y = yd + P.PIER[1], t = P.POST; box(plank(s + a - r, s + a + r, o - r, o + r), foot, y, stone, false); box(plank(s + a - r - 0.05, s + a + r + 0.05, o - r - 0.05, o + r + 0.05), y, y + 0.09, cap, true, true);
    box(plank(s + a - t, s + a + t, o - t, o + t), y + 0.09, y0, wood, false); box(plank(s + a - bw, s + a + bw, 0, o - t), y0, y1, wood, false, true);
    // a brace from the post up to the beam before it
    const i = -e, v = (x, h) => at(a + i * x, o, h), z = bw * 0.7, back = (x, h) => at(a + i * x, o - 2 * z, h); for (const [f, way] of [[v, 1], [back, -1]]) facing([out[0] * way, 0, out[1] * way], f(t, y0 - 0.85), f(t, y0 - 0.65), f(0.85, y0), f(1.05, y0), wood, 0.2, 1); facing([u[0] * i, -1, u[1] * i], v(t, y0 - 0.85), back(t, y0 - 0.85), back(1.05, y0), v(1.05, y0), wood, 2 * z, 1.2);
  }
  // the front: the beam across, over it a post in the middle and two struts, and boards behind them
  const o = D - P.PIER[0], top = ridge - T - 0.02; box(plank(s - W + 0.1, s + W - 0.1, o - P.POST, o + P.POST), y0, y1, wood, true, true); box(plank(s - bw, s + bw, o - bw, o + bw), y1, top, wood, false);
  for (const e of [1, -1]) { const a = W * 0.52, h = y1 + (ridge - T - y1) * 0.42; for (const [d, way] of [[bw, 1], [-bw, -1]]) facing([out[0] * way, 0, out[1] * way], at(0, o + d, y1), at(0, o + d, y1 + 0.2), at(e * a, o + d, h + 0.02), at(e * a, o + d, h - 0.16), wood, 0.2, a); }
  const g = o - bw - 0.03, w0 = Math.max(0.1, (ridge - T - y1) / p); for (const way of [1, -1]) facing([out[0] * way, 0, out[1] * way], at(-w0, g, y1), at(w0, g, y1), at(0.01, g, y1 + w0 * p), at(-0.01, g, y1 + w0 * p), boards, 2 * w0, w0 * p);
  // the ground under it, paved, and the lobby: glass all round, a flat roof
  box(plank(s - H + 0.2, s + H - 0.2, 0, D - 2 * P.PIER[0] - 0.05), foot, yd + 0.05, { colour: '#9a9387', coat: COAT.STONE });
  for (let i = 1; i <= q.steps; i++) { const o0 = D - 2 * P.PIER[0] - 0.06, y = yd + 0.05 - i * P.STEP[0]; box(plank(s - P.WAY, s + P.WAY, o0 + (i - 1) * P.STEP[1], o0 + i * P.STEP[1]), foot, y, { colour: '#a8a196', coat: COAT.STONE }); }
  const [lw, ld, lh] = P.LOBBY, glass = (n) => ({ colour: S.base[1], coat: S.base[0], n, k: 0, floor: lh, storeys: 1, door: 255, plan: PLAN.NONE, ground: BAY.ENTRY }), ring = plank(s - lw, s + lw, 0, ld), y = yd + 0.05;
  for (const i of [0, 1, 3]) { const A = ring[i], B = ring[(i + 1) % 4], l = Math.hypot(B[0] - A[0], B[1] - A[1]), n = i ? 1 : 2; quad([A[0], y, A[1]], [B[0], y, B[1]], [B[0], y + lh, B[1]], [A[0], y + lh, A[1]], { ...glass(n), k: n / l }, l, lh, -l / 2); }
  box(plank(s - lw - 0.12, s + lw + 0.12, 0, ld + 0.12), y + lh, y + lh + 0.16, wood, true, true);
  return { eave, ridge };
}
