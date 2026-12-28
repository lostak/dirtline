// What a house has besides walls and a roof, for the houses near you: the roof's own thickness and the boards under it, chimneys, balconies,
// dormers, a step and a little roof at the door. In squares of CELL metres, one mesh each, wearing the houses' own
// paint (src/buildings.js); a square is built a few houses a frame as you come near and let go when you are well past.
// dress(b, M) is pure (tested): it adds one built house's things to M, the smallest to N, which is drawn from NEAR m only, and its
// balconies' railings to rails (src/railing.js).
import * as THREE from '../vendor/three.module.min.js';
import { COAT, BAY, ENDS } from './facade-paint.js';
import { lot } from './house-style.js';
import { offsetRing, coneOf } from './outline.js';
import { ringArea } from './water.js';
import { onRoof } from './rooftop.js';
import { BOARD, awningOf, boardSpot, firstDeck } from './shopfront.js';
import { trim, flowers, dormered, gables } from './house-trim.js';
import { RAILING, railingOf, fence, fences, railingGeometry, railingMaterial } from './railing.js';
import { DORMER, dormerOf, buildDormer } from './dormer.js';
import { roofsOf, shelvesOf } from './eaveshade.js';
import { HOTEL, balconiesOf, dressSkirt } from './hotel.js';
import { buildPortico, inItsWay, porticoOf } from './portico.js';

export const DRESS = {
  CELL: 80, R: { low: 170, medium: 260, high: 360 }, KEEP: 1.35,   // m: how near; let go this many times as far off
  THICK: 0.24,                                   // m: a roof's edge
  CAP: { HALF: 0.13, UP: 0.075, LIFT: 0.03 },     // m: the row of round tiles along a clay roof's ridge: half as wide, how high its middle and its edges stand over the roof
  GENOISE: 0.45,                                 // the share of clay roofs in the south without a gutter: two rows of tile ends to be seen under the edge
  CHIMNEY: [0.62, 0.95], OVER: 0.9,              // m: its sides, and how far it stands above the ridge
  DEEP: 1.25, RAIL: 1.0, SLAB: 0.16,             // a balcony, m
  NEAR: { low: 70, medium: 95, high: 120 },      // m: from its square's middle, the smallest things show
  CLOSE: 130,                                   // m: a square this near gets twice the time
  GUTTER: [0.11, 0.1, 0.045],                    // m: how far it stands out, how deep, half a downpipe
  CORNICE: [[0.34, 0.16], [0.2, 0.2], [0.07, 0.28]], ROWS: [[0.33, 0.125], [0.22, 0.125], [0.11, 0.125]], COPING: [[0.07, 0.14]],   // m: a flat roof's edge, from the top down: how far out, how high
};

const DOWN = [0, -1, 0];
// where a built house's chimney is: { c: its middle, w: how far from the ridge, y: where its stack ends, top: the mouth of its pot } or null
export function chimneyAt(b) {
  const S = b.style, g = b.wings && b.wings[0]; if (!S.chimney) return null;
  if (b.roof === 'pyramid') { const k = coneOf(b), q = lot(b.id, 21) * Math.PI * 2, d = k.half * 0.3, c = [k.c[0] + Math.cos(q) * d, k.c[1] + Math.sin(q) * d], y = b.roofY + DRESS.OVER * (0.4 + 0.4 * lot(b.id, 23)); return { c, y, top: [c[0], y + 0.34, c[1]] }; }
  if (!g) return null; const { c: [cx, cz], u, v, hl, hw } = g;
  const a = (lot(b.id, 21) - 0.5) * 1.1 * Math.max(0, b.roof === 'gable' ? hl : hl - hw), w = (lot(b.id, 22) < 0.5 ? -1 : 1) * hw * 0.22, c = [cx + u[0] * a + v[0] * w, cz + u[1] * a + v[1] * w], y = g.ridge + DRESS.OVER * (0.7 + 0.5 * lot(b.id, 23)); return { c, y, top: [c[0], y + 0.34, c[1]] };
}
// the little roof over a door without a balcony. Where its door is: s m along the front wall, yd its sill, y the roof's lower edge
export const PORCH = { DEEP: 1.1, TIGHT: 0.62, STEP: 0.34, HALF: 0.9 };   // m: how far out it stands; where there is no room for its posts, and the step there; half as wide as it is
export function doorSpot(b) {
  const S = b.style, [A, B] = b.front, L = Math.hypot(B[0] - A[0], B[1] - A[1]), yd = b.base + (b.doorUp || 0), n = Math.max(1, Math.round((L - 0.7) / 3.1)), k = 1 / Math.max(2.5, Math.min(3.9, (L - 0.7) / n));
  return { s: L / 2 + (Math.floor((S.seed / 251) * n) + 0.5 - n / 2) / k, yd, y: yd + Math.max(2.42, S.door === BAY.PANEL ? 2.68 * S.floor / BAY.H : 0) };   // (over the light above the door)
}
// how far out there is room for it, and how deep the ground lies under it. free(x, z): no road or trail there; ground(x, z) -> m or null
export function porchOf(b, { free, ground }) {
  if (!b.front || !b.style) return null; const { s, yd } = doorSpot(b), [A, B] = b.front, L = Math.hypot(B[0] - A[0], B[1] - A[1]), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], at = (a, o) => [A[0] + u[0] * (s + a) - u[1] * o, A[1] + u[1] * (s + a) + u[0] * o];
  let deep = PORCH.DEEP, foot = yd - 0.6; for (const a of [-PORCH.HALF, 0, PORCH.HALF]) { if (!free(...at(a, PORCH.DEEP + 0.15)) || !free(...at(a, PORCH.DEEP * 0.6))) deep = PORCH.TIGHT; }
  for (const a of [-PORCH.HALF, 0, PORCH.HALF]) { const y = ground(...at(a, deep === PORCH.DEEP ? deep : PORCH.STEP)); if (y != null) foot = Math.min(foot, y); } return { deep, foot };
}
// which sort of dormers: a low roof has no room for the other
export const shedDormers = (b) => b.style.pitch > 0.5 && lot(b.id, 153) < DORMER.SHED.SHARE;
// does a spot of wing g's edge lie over another wing's roof? (a board ending level with those tiles would glimmer through them as a line of dots)
export const overWing = (b, g, [x, , z]) => b.wings.some((q) => q !== g && Math.abs((x - q.c[0]) * q.u[0] + (z - q.c[1]) * q.u[1]) < q.hl + b.style.eave && Math.abs((x - q.c[0]) * q.v[0] + (z - q.c[1]) * q.v[1]) < q.hw + b.style.eave);
// a clay roof with rows of tile ends under its edge, and no gutter
export const gutterless = (b) => b.style.roof === COAT.TILES && b.style.eave <= 0.9 && !b.style.hall && lot(b.id, 151) < DRESS.GENOISE;
// what flat pieces of house b go into M with
function toolsOf(b, M, piece) {
  const S = b.style, flat = (P, F, o) => piece(M, S, P, F, o), quad = (A, B, C, D, o, w = 1, h = 1, x = 0) => flat([A, B, C, A, C, D], [[x, 0], [x + w, 0], [x + w, h], [x, 0], [x + w, h], [x, h]], o);
  // the same, turned to look along way [x, y, z]
  const facing = (way, A, B, C, D, o, w, h, x) => { const e = [0, 1, 2].map((i) => B[i] - A[i]), f = [0, 1, 2].map((i) => C[i] - A[i]); (e[1] * f[2] - e[2] * f[1]) * way[0] + (e[2] * f[0] - e[0] * f[2]) * way[1] + (e[0] * f[1] - e[1] * f[0]) * way[2] < 0 ? quad(B, A, D, C, o, w, h, x) : quad(A, B, C, D, o, w, h, x); };
  return { flat, quad, facing };
}
export function dress(b, M, piece, N = M, rails = fences()) {
  const S = b.style; if (!S) return M; M.roofs = N.roofs = roofsOf(b, firstDeck(b)); const name = S.eave > 0.9 ? 'chalet' : 'house', dark = S.frame < 0.5, WOOD = name === 'chalet' ? '#6b4d33' : dark ? '#4a3a2c' : '#d8d4c8';
  const tools = (M) => toolsOf(b, M, piece), { flat, quad, facing } = tools(M);
  // a box standing on a plan of four corners [x, z], wound as the walls are; lid: its top, floor: its underside too; side: what its sides wear
  const box = (P, y0, y1, o, lid = true, floor = false, side = o) => {
    for (let i = 0; i < 4; i++) { const [a, c] = [P[i], P[(i + 1) % 4]], L = Math.hypot(c[0] - a[0], c[1] - a[1]); quad([a[0], y0, a[1]], [c[0], y0, c[1]], [c[0], y1, c[1]], [a[0], y1, a[1]], side, L, y1 - y0); }
    const L = Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1]), W = Math.hypot(P[2][0] - P[1][0], P[2][1] - P[1][1]), up = (y) => P.map(([x, z]) => [x, y, z]); if (lid) quad(...up(y1), o, L, W); if (floor) { const [A, B, C, D] = up(y0); quad(D, C, B, A, o, L, W); }
  };
  // a plan's corners from a middle, two ways and half its sides; the way round that the walls go
  const plan = (c, u, v, a, w) => [[-a, w], [a, w], [a, -w], [-a, -w]].map(([p, q]) => [c[0] + u[0] * p + v[0] * q, c[1] + u[1] * p + v[1] * q]);
  const wood = { colour: WOOD, coat: COAT.PLASTER }, boards = { colour: name === 'chalet' ? S.coat === COAT.BOARDS ? S.colour : '#6d4a2f' : WOOD, coat: COAT.BOARDS };
  // the chimney, from y0 in under the roof
  const stack = (u, v, y0) => {
    const { c, y: y1 } = chimneyAt(b), [x, z] = DRESS.CHIMNEY.map((q) => q / 2), coat = S.coat === COAT.PLASTER || S.base && S.base[0] === COAT.PLASTER ? { colour: '#d8d0c0', coat: COAT.PLASTER } : S.base && S.base[0] === COAT.STONE || S.coat === COAT.STONE ? { colour: '#857d70', coat: COAT.STONE } : { colour: '#7d4a3a', coat: COAT.BRICK };
    box(plan(c, u, v, z, x), y0, y1, coat, false); box(plan(c, u, v, z + 0.08, x + 0.08), y1, y1 + 0.12, { colour: '#5a5752', coat: COAT.PLASTER }, true, true); box(plan(c, u, v, z * 0.55, x * 0.5), y1 + 0.12, y1 + 0.34, { colour: '#6a3f30', coat: COAT.PLASTER });
  };
  const metal = { colour: S.hall ? '#6f7476' : S.roof === COAT.TILES && name === 'house' ? lot(b.id, 152) < 0.5 ? '#7d5a45' : '#8f8d88' : name === 'chalet' ? '#7a5138' : dark ? '#4c4a47' : '#c9c7bf', coat: COAT.PLASTER };
  // a clay roof in the south has no boards round it: rows of tile ends along the eaves (COAT.ENDS), a round tile over the gable's edge
  const clay = S.roof === COAT.TILES, tiled = clay && name === 'house', tile = { colour: S.roofColour, coat: COAT.TILES }, ends = tiled ? { colour: S.roofColour, coat: COAT.ENDS, accent: '#cfc2a8' } : wood, bare = gutterless(b), ONE = COAT.M / ENDS.ACROSS, ROW = COAT.M / ENDS.ROWS, spout = tiled ? ROW : 0.03;
  // the round tiles along a ridge from A up to B: side, the way level across it; p: how steeply the roof falls away on both sides
  const cap = (A, B, side, p) => { const { HALF: h, UP, LIFT } = DRESS.CAP, L = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]), at = (P, w) => [P[0] + side[0] * w, P[1] + (w ? LIFT - h * p : UP), P[2] + side[1] * w]; if (L > 0.3) for (const s of [1, -1]) { const P = [at(A, 0), at(A, s * h), at(B, s * h), at(B, 0)]; facing([0, 1, 0], ...P, tile, ONE / 2, L, 0); } };
  if (b.wings) {
    const p = S.pitch, O = S.eave, gable = b.roof === 'gable', T = DRESS.THICK;
    b.wings.forEach((g, k) => {
      const { c: [cx, cz], u, v, hl, hw } = g, HL = hl + (gable ? O * 0.8 : O), HW = hw + O, eave = b.top - O * p, at = (a, w, y) => [cx + u[0] * a + v[0] * w, y, cz + u[1] * a + v[1] * w];
      for (const sd of [1, -1]) {
        quad(at(-HL * sd, sd * HW, eave - T), at(HL * sd, sd * HW, eave - T), at(HL * sd, sd * HW, eave), at(-HL * sd, sd * HW, eave), ends, 2 * HL, tiled ? 2 * ROW : T);   // the edge along the eaves
        const inner = Math.max(0, hw - 0.1), y = eave - T + (HW - inner) * p, end = gable ? HL : HL - (HW - inner); facing(DOWN, at(-HL * sd, sd * HW, eave - T), at(-end * sd, sd * inner, y), at(end * sd, sd * inner, y), at(HL * sd, sd * HW, eave - T), boards, 1.6, 2 * HL);   // the boards under them
      }
      for (const e of [1, -1]) {
        if (gable) for (const sd of [1, -1]) { const dip = b.wings.length > 1 && [0.15, 0.5, 0.9].some((f) => overWing(b, g, at(e * HL, sd * HW * f, 0))) ? 0.025 : 0, A = at(e * HL, sd * HW, eave - dip), R = at(e * HL, 0, g.ridge - dip), i = e * (hl - 0.05); const way = [u[0] * e, 0, u[1] * e], A0 = [A[0], A[1] - T, A[2]], R0 = [R[0], R[1] - T, R[2]]; if (tiled) facing(way, A0, A, R, R0, tile, ONE, HW * Math.hypot(1, p)); else facing(way, A0, R0, R, A, wood, HW, T); facing(DOWN, at(e * HL, sd * HW, eave - T), at(i, sd * HW, eave - T), at(i, 0, g.ridge - T), at(e * HL, 0, g.ridge - T), boards, 1.6, HW); }
        else { facing([u[0] * e, 0, u[1] * e], at(e * HL, e * HW, eave - T), at(e * HL, -e * HW, eave - T), at(e * HL, -e * HW, eave), at(e * HL, e * HW, eave), ends, 2 * HW, tiled ? 2 * ROW : T); const w = hw - 0.1, l = HL - (HW - w), y = eave - T + (HW - w) * p; facing(DOWN, at(e * HL, e * HW, eave - T), at(e * l, e * w, y), at(e * l, -e * w, y), at(e * HL, -e * HW, eave - T), boards, 1.6, 2 * HW); }
      }
      if (clay) { const q = gable ? HL : Math.max(0, HL - HW); cap(at(-q, 0, g.ridge), at(q, 0, g.ridge), v, p); if (!gable) for (const e of [1, -1]) for (const sd of [1, -1]) { const A = at(e * HL, sd * HW, eave), B = at(e * q, 0, g.ridge), l = Math.hypot(B[0] - A[0], B[2] - A[2]) || 1; cap(A, B, [-(B[2] - A[2]) / l, (B[0] - A[0]) / l], p * HW / l); } }
      // a gutter along the eaves, and a pipe down the corner from it (not where the door's wall has its balcony)
      const [G, Gd, Pr] = DRESS.GUTTER; if (!S.hut && !b.church && !bare) for (const sd of [1, -1]) {
        const w0 = sd * (HW + 0.004), w1 = sd * (HW + G), y = eave - spout, E = HL - 0.05; facing([v[0] * sd, 0, v[1] * sd], at(-E, w1, y - Gd), at(E, w1, y - Gd), at(E, w1, y), at(-E, w1, y), metal, 2 * E, Gd); facing(DOWN, at(-E, w0, y - Gd), at(E, w0, y - Gd), at(E, w1, y - Gd), at(-E, w1, y - Gd), metal, 2 * E, G); for (const e of [1, -1]) facing([u[0] * e, 0, u[1] * e], at(e * E, w0, y - Gd), at(e * E, w1, y - Gd), at(e * E, w1, y), at(e * E, w0, y), metal, G, Gd);
        const e = lot(b.id, 41 + k) < 0.5 ? 1 : -1, a = e * (hl - (S.coat === COAT.LOGS ? 0.5 : 0.16)), wall = sd * (hw + Pr + 0.02), p = [cx + u[0] * a + v[0] * wall, cz + u[1] * a + v[1] * wall]; if (k && b.wings.some((q, j) => j !== k && Math.abs((p[0] - q.c[0]) * q.u[0] + (p[1] - q.c[1]) * q.u[1]) < q.hl + 0.1 && Math.abs((p[0] - q.c[0]) * q.v[0] + (p[1] - q.c[1]) * q.v[1]) < q.hw + 0.1)) continue;
        const low = eave - 0.42; box(plan(p, u, v, Pr, Pr), b.base - 0.8, low, metal, false);   // and back under the eaves to its gutter
        for (const [x0, x1] of [[-Pr, -Pr], [Pr, Pr]]) facing([u[0] * Math.sign(x0), 0, u[1] * Math.sign(x0)], at(a + x0, wall - sd * Pr, low - 0.05), at(a + x1, wall + sd * Pr, low - 0.05), at(a + x1, w1, y - Gd), at(a + x0, w1 - sd * 0.08, y - Gd), metal, 0.1, 0.5);
        facing([v[0] * sd, -0.3, v[1] * sd], at(a - Pr, wall + sd * Pr, low - 0.05), at(a + Pr, wall + sd * Pr, low - 0.05), at(a + Pr, w1, y - Gd), at(a - Pr, w1, y - Gd), metal, 0.1, 0.5);
      }
      if (k) return;
      if (S.chimney) stack(u, v, g.ridge - hw * 0.22 * p - 0.5);
      // dormers: a window with a roof of its own out of each long slope (src/dormer.js)
      const room = gable ? hl - 1 : hl - hw * 0.8; if (dormered(b)) {
        const D = dormerOf({ hw, p, ridge: g.ridge }, shedDormers(b)), n = Math.max(1, Math.min(8, Math.floor(2 * room / Math.max(DORMER.EVERY, D.d * 2 + 1.6)))), wall = { colour: S.colour, coat: S.coat }, look = { wall, cheek: S.peak ? { colour: S.peak[1], coat: S.peak[0] } : wall, roof: { colour: S.roofColour, coat: S.roof }, edge: wood };
        for (const sd of [1, -1]) for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n * 2 - 1) * room; buildDormer(D, (o, w, y) => at(a + o * sd, sd * w, y), { across: [u[0] * sd, 0, u[1] * sd], out: [v[0] * sd, 0, v[1] * sd] }, look, flat, clay); }
      }
    });
  } else if (b.roof === 'pyramid') {
    // the same round a roof that rises to one point: its edge, the boards under it, a gutter all the way round and one pipe
    const k = coneOf(b), T = DRESS.THICK, r = b.ring, n = r.length, inner = offsetRing(r, -0.1), slope = Math.min(...r.map((q, i) => { const e = r[(i + 1) % n], a = [(q[0] + e[0]) / 2, (q[1] + e[1]) / 2]; return (k.at(...a) - k.eave) / (S.eave || 1); })), y = k.eave - T + Math.max(0, S.eave * slope), [G, Gd, Pr] = DRESS.GUTTER, gut = offsetRing(k.ring, G), up = (p, y) => [p[0], y, p[1]];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, A = k.ring[i], B = k.ring[j], L = Math.hypot(B[0] - A[0], B[1] - A[1]); if (L < 0.05) continue; const m = [(A[0] + B[0]) / 2 - k.c[0], (A[1] + B[1]) / 2 - k.c[1]], q = [-(B[1] - A[1]) / L, (B[0] - A[0]) / L], sg = Math.sign(q[0] * m[0] + q[1] * m[1]), out = [q[0] * sg, 0, q[1] * sg];
      facing(out, up(A, k.eave - T), up(B, k.eave - T), up(B, k.eave), up(A, k.eave), ends, L, tiled ? 2 * ROW : T); if (clay) { const P = [k.c[0], b.roofY, k.c[1]], l = Math.hypot(P[0] - A[0], P[2] - A[1]) || 1; cap(up(A, k.eave), P, [-(P[2] - A[1]) / l, (P[0] - A[0]) / l], (b.roofY - k.eave) / l * 0.8); } facing(DOWN, up(A, k.eave - T), up(inner[i], y), up(inner[j], y), up(B, k.eave - T), boards, 1.6, L);
      if (S.hut || b.church || bare) continue; const g1 = k.eave - spout; facing(out, up(gut[i], g1 - Gd), up(gut[j], g1 - Gd), up(gut[j], g1), up(gut[i], g1), metal, L, Gd); facing(DOWN, up(A, g1 - Gd), up(B, g1 - Gd), up(gut[j], g1 - Gd), up(gut[i], g1 - Gd), metal, L, G);
    }
    if (!S.hut && !b.church && !bare) {
      // (the pipe by a corner that isn't the door's)
      let i = 0, most = 0; for (let j = 0; j < n; j++) { const q = r[(j + 1) % n], L = Math.hypot(q[0] - r[j][0], q[1] - r[j][1]); if (j !== b.face && L > most) { most = L; i = j; } }
      const A = r[i], B = r[(i + 1) % n], L = Math.hypot(B[0] - A[0], B[1] - A[1]), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], o = [-u[1], u[0]], at = (s, d, y) => [A[0] + u[0] * s + o[0] * d, y, A[1] + u[1] * s + o[1] * d], s = 0.16, w = Pr + 0.02, low = k.eave - 0.42, W = S.eave + G * 0.6;
      if (L > 1) { box(plan([at(s, w, 0)[0], at(s, w, 0)[2]], u, o, Pr, Pr), b.base - 0.8, low, metal, false); for (const e of [1, -1]) facing([u[0] * e, 0, u[1] * e], at(s + e * Pr, w - Pr, low - 0.05), at(s + e * Pr, w + Pr, low - 0.05), at(s + e * Pr, W, k.eave - spout - Gd), at(s + e * Pr, W - 0.08, k.eave - spout - Gd), metal, 0.1, 0.5); facing([o[0], -0.3, o[1]], at(s - Pr, w + Pr, low - 0.05), at(s + Pr, w + Pr, low - 0.05), at(s + Pr, W, k.eave - spout - Gd), at(s - Pr, W, k.eave - spout - Gd), metal, 0.1, 0.5); }
    }
    if (S.chimney) { const { c } = chimneyAt(b), a = Math.hypot(r[1][0] - r[0][0], r[1][1] - r[0][1]) || 1, u = [(r[1][0] - r[0][0]) / a, (r[1][1] - r[0][1]) / a]; stack(u, [-u[1], u[0]], k.at(...c) - 0.8); }
  } else if (!S.hut && b.outer.length <= 60) {
    // a flat roof's edge: a cornice in an old street, a strip of metal on the rest; its inner side, down to the roof
    const old = !S.hall && lot(b.id, 25) < 0.65, C = !old ? DRESS.COPING : tiled ? DRESS.ROWS : DRESS.CORNICE, y1 = b.rim + 0.03, trim = old ? { colour: dark && name === 'chalet' ? '#5b4636' : '#cfcabc', coat: COAT.PLASTER } : { colour: '#74787a', coat: COAT.PLASTER }, self = { colour: S.colour, coat: S.coat }, O = b.outer, n = O.length, s = ringArea(O) > 0 ? 1 : -1;
    const ring = (d) => offsetRing(O, d), band = (A, B, ya, yb, o, way) => { for (let i = 0; i < n; i++) { const j = (i + 1) % n, L = Math.hypot(O[j][0] - O[i][0], O[j][1] - O[i][1]); if (L < 0.05) continue; const nx = s * (O[j][1] - O[i][1]) / L, nz = -s * (O[j][0] - O[i][0]) / L; facing(way ? [nx * way, 0, nz * way] : [0, yb, 0], [A[i][0], ya, A[i][1]], [A[j][0], ya, A[j][1]], [B[j][0], way ? yb : ya, B[j][1]], [B[i][0], way ? yb : ya, B[i][1]], o, L, way ? yb - ya : 0.3); } };
    const wall = ring(0), inner = ring(-0.3); let y = y1; if (b.hotel && b.hotel.skirt) dressSkirt(b.hotel, b.top, { facing }, { wood, boards, metal }, DRESS.THICK, DRESS.GUTTER); else { band(ring(C[0][0]), inner, y1, 1, old && tiled ? tile : trim, 0); band(inner, inner, b.top, y1, self, -1);
    for (const [d, h] of C) { const q = ring(d); band(q, q, y - h, y, old && tiled ? ends : trim, 1); band(q, wall, y - h, -1, trim, 0); y -= h; } }
    // a course of stone between the shops' floor and those above
    if (old && S.storeys > 1 && !(b.trades && b.trades.length)) { const q = ring(0.07), h = b.base + S.floor; band(q, q, h - 0.09, h + 0.07, trim, 1); band(q, wall, h + 0.07, 1, trim, 0); band(q, wall, h - 0.09, -1, trim, 0); }
    for (const o of onRoof(b)) {
      const v = [-o.u[1], o.u[0]], at = (a, w) => plan([o.x, o.z], o.u, v, a, w), t = b.top;
      if (o.kind === 'stairs') { box(at(o.a, o.w), t, t + o.h, S.hall ? { colour: '#8d8b86', coat: COAT.PLASTER } : self, false); box(at(o.a + 0.12, o.w + 0.12), t + o.h, t + o.h + 0.12, trim, true, true); }
      else if (o.kind === 'cooler') { box(at(o.a, o.w), t + 0.18, t + o.h, { colour: '#a9adac', coat: COAT.PLASTER }, true, true); box(at(o.a * 0.86, o.w * 0.5), t, t + 0.18, { colour: '#4d4f50', coat: COAT.PLASTER }, false); box(at(Math.min(o.a, o.w) * 0.72, Math.min(o.a, o.w) * 0.72), t + o.h, t + o.h + 0.05, { colour: '#2c2f31', coat: COAT.PLASTER }); }
      else if (o.kind === 'light') { box(at(o.a, o.w), t, t + o.h, trim); box(at(o.a - 0.09, o.w - 0.09), t + o.h, t + o.h + 0.03, { colour: '#3d4d59', coat: COAT.PLASTER }); }
      else { box(at(o.a, o.w), t, t + o.h, { colour: '#8b8f90', coat: COAT.PLASTER }, false); box(at(o.a + 0.07, o.w + 0.07), t + o.h, t + o.h + 0.07, { colour: '#6d7172', coat: COAT.PLASTER }, true, true); }
    }
  }
  b.deck0 = firstDeck(b); trim(b, { flat, quad, facing, wood }, { ...(N === M ? { flat, quad, facing } : tools(N)), wood }); if (b.wings) gables(b, N === M ? { facing } : tools(N), DRESS.THICK);
  // firewood stacked against another wall, under its windows, with a board over it
  if (S.wood && b.side) {
    const [A, B] = b.side, L = Math.hypot(B[0] - A[0], B[1] - A[1]), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], out = [-u[1], u[0]], n = Math.min(L - 1, 2 + 2.6 * lot(b.id, 27)), s0 = 0.5 + (L - 1 - n) * lot(b.id, 28), P = (s, o) => [A[0] + u[0] * s + out[0] * o, A[1] + u[1] * s + out[1] * o], h = 0.72 + 0.16 * lot(b.id, 29);
    box([P(s0, 0.5), P(s0 + n, 0.5), P(s0 + n, 0.04), P(s0, 0.04)], b.base - 0.5, b.base + h, { colour: '#a5825a', coat: COAT.STONE }, false); box([P(s0 - 0.1, 0.62), P(s0 + n + 0.1, 0.62), P(s0 + n + 0.1, 0), P(s0 - 0.1, 0)], b.base + h, b.base + h + 0.05, { colour: '#6e6252', coat: COAT.BOARDS });
  }
  // the cross on a church's tower
  if (b.tip) { const [x, y, z] = b.tip, { u, v } = b.tower, k = { colour: '#c9a45c', coat: COAT.PLASTER }, s = 0.05; box(plan([x, z], u, v, s, s), y - 0.2, y + 1.5, k); box(plan([x, z], v, [-v[1], v[0]], 0.42, s), y + 0.95, y + 1.05, k, true, true); }
  // striped cloth over the shops' windows
  for (const t of b.trades || []) {
    const s = boardSpot(b, t), a = awningOf(b, t, s); if (!a) continue; const A = BOARD.AWNING, n = Math.max(2, Math.round(2 * a.half / A.STRIPE)) | 1, at = (p, o, y) => [s.x + s.ux * p + s.nx * (o - BOARD.THICK / 2 - 0.01), y, s.z + s.uz * p + s.nz * (o - BOARD.THICK / 2 - 0.01)];
    for (let i = 0; i < n; i++) { const p = -a.half + 2 * a.half * i / n, q = -a.half + 2 * a.half * (i + 1) / n, c = { colour: i & 1 ? '#ece6d8' : a.colour, coat: COAT.PLASTER }, W = [at(p, 0, a.y), at(q, 0, a.y), at(q, A.DEEP, a.y - A.DROP), at(p, A.DEEP, a.y - A.DROP)], H = [at(p, A.DEEP, a.y - A.DROP - A.HEM), at(q, A.DEEP, a.y - A.DROP - A.HEM)]; facing([0, 1, 0], ...W, c, 0.46, 1.3); facing(DOWN, ...W, c, 0.46, 1.3); facing([s.nx, 0, s.nz], H[0], H[1], W[2], W[3], c, 0.46, 0.2); facing([-s.nx, 0, -s.nz], H[0], H[1], W[2], W[3], c, 0.46, 0.2); }
  }
  if (!b.front) return M;
  // the wall with the door: from A to B, out: the way it looks
  const [A, B] = b.front, L = Math.hypot(B[0] - A[0], B[1] - A[1]), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], out = [-u[1], u[0]], y0 = b.base;   // (the door may stand higher: b.doorUp)
  const along = (s, o) => [A[0] + u[0] * s + out[0] * o, A[1] + u[1] * s + out[1] * o], plank = (s0, s1, o0, o1) => [along(s0, o1), along(s1, o1), along(s1, o0), along(s0, o0)];
  if (b.portico) { buildPortico(b, b.portico, { along, plank, box, quad, facing, u, out }, { wood, boards }); return M; }   // (a big hotel's)
  const deck = firstDeck(b); if (deck) {
    const { s0, s1, D } = shelvesOf(b, deck) || { s0: 0, s1: 0, D: 0 }, rail = railingOf(b, wood.colour), solid = !rail, masonry = rail && rail.kind !== RAILING.WOOD && S.coat === COAT.PLASTER, slab = masonry ? { colour: '#cdc7ba', coat: COAT.PLASTER } : boards, bar = rail ? { colour: rail.colour, coat: COAT.PLASTER } : wood, thin = rail && rail.kind !== RAILING.WOOD ? 0.05 : 0.1;
    for (let k = deck; k < Math.min(S.storeys, 6); k++) {
      const y = y0 + k * S.floor; if (y + 1.8 > b.top + (b.wings ? 1 : 0)) break; box(plank(s0, s1, 0, D), y - DRESS.SLAB, y, slab, true, true, masonry ? slab : wood);
      if (solid) { const R = { colour: boards.colour, coat: COAT.BOARDS }, h = DRESS.RAIL * 0.86; for (const P of [plank(s0, s1, D - 0.06, D), plank(s0, s0 + 0.06, 0, D), plank(s1 - 0.06, s1, 0, D)]) box(P, y, y + h, R); }
      else {
        for (let q = 0, n = Math.max(2, Math.round((s1 - s0) / 1.8)); q <= n; q++) { const s = s0 + (s1 - s0 - thin) * q / n; box(plank(s, s + thin, D - 0.05 - thin / 2, D - 0.05 + thin / 2), y, y + DRESS.RAIL, bar); }
        fence(rails, along(s0, D - 0.05), along(s1, D - 0.05), y, out, rail); for (const [s, e] of [[s0 + thin / 2, -1], [s1 - thin / 2, 1]]) fence(rails, along(s, 0), along(s, D - 0.05), y, [u[0] * e, u[1] * e], rail);
        // a stone slab rests on corbels
        if (masonry) for (let q = 0, n = Math.max(1, Math.round((s1 - s0) / 2.4)); q <= n; q++) { const s = s0 + 0.1 + (s1 - s0 - 0.36) * q / n; box(plank(s, s + 0.16, 0, D * 0.55), y - DRESS.SLAB - 0.2, y - DRESS.SLAB, slab, false, true); }
      }
      const [g0, g1, gh] = thin < 0.1 ? [D - 0.08, D - 0.02, 0.045] : [D - 0.12, D + 0.05, 0.09]; box(plank(s0 - 0.03, s1 + 0.03, g0, g1), y + DRESS.RAIL - gh, y + DRESS.RAIL, bar, true, true); for (const e of [s0, s1 - thin]) box(plank(e, e + thin, 0, D - 0.03), y + DRESS.RAIL - gh, y + DRESS.RAIL, bar, true, true);
      if (solid && (!S.hall || S.flowers)) flowers((s, o) => along(s, D + 0.05 + o), s0 + 0.2, s1 - 0.2, y + DRESS.RAIL - 0.02, b.id + k * 53, wood, { quad, facing });   // geraniums
    }
    // posts to the ground, where it reaches out far
    if (!solid && !masonry && deck === 1) for (const s of [s0, s1 - 0.16]) box(plank(s, s + 0.16, D - 0.16, D), y0 - 1.5, y0 + S.floor - DRESS.SLAB, wood);
  } else if (!S.hut && L > 2.6 && !(b.big && b.big.store) && !(b.trades && b.trades.some((t) => t.i === b.wall && t.kind !== 'inn'))) {
    // a little roof on two brackets over the door, and a step
    const { s, yd, y } = doorSpot(b), { deep: D = PORCH.DEEP, foot = yd - 0.6 } = b.porch || {}, tight = D < PORCH.DEEP, up = 0.45 * D / PORCH.DEEP, low = Math.min(foot, yd) - 0.15, R = { colour: S.roofColour, coat: S.roof }, Q = (a, o, h) => { const p = along(s + a, o); return [p[0], h, p[1]]; };
    quad(Q(-0.95, D, y), Q(0.95, D, y), Q(0.95, 0, y + up), Q(-0.95, 0, y + up), R, 1.9, D + 0.1); quad(Q(-0.95, D, y - 0.12), Q(0.95, D, y - 0.12), Q(0.95, D, y), Q(-0.95, D, y), wood, 1.9, 0.12); quad(Q(0.95, D, y - 0.12), Q(-0.95, D, y - 0.12), Q(-0.95, 0, y + up - 0.12), Q(0.95, 0, y + up - 0.12), boards, 1.2, 1.9);
    // on two posts, or where a road or a trail goes by the door, on two brackets
    for (const a of [-0.88, 0.8]) {
      if (!tight) { box(plank(s + a, s + a + 0.08, D - 0.15, D - 0.07), low, y - 0.02, wood, false); continue; }
      const h = 0.5, W = D - 0.08, F = [Q(a, 0, y - h), Q(a, 0.09, y - h), Q(a, W, y - 0.12), Q(a, W - 0.12, y - 0.12)], G = [Q(a + 0.08, 0, y - h), Q(a + 0.08, 0.09, y - h), Q(a + 0.08, W, y - 0.12), Q(a + 0.08, W - 0.12, y - 0.12)];
      facing([-u[0], 0, -u[1]], ...F, wood, 0.1, 0.7); facing([u[0], 0, u[1]], ...G, wood, 0.1, 0.7); facing([out[0], -1, out[1]], F[1], G[1], G[2], F[2], wood, 0.1, 0.7);
    }
    box(plank(s - 0.8, s + 0.8, 0, tight ? PORCH.STEP : D + 0.05), low, yd + 0.12, { colour: '#8d877c', coat: COAT.STONE });
  }
  return M;
}

// the balconies of a hotel's wall i, one before every French window, with a screen between two flats' (src/hotel.js). N: for what is
// a finger thick, posts and handrails, and only drawn from close by
export function decks(b, i, M, piece, rails, N = M) {
  const S = b.style, r = b.ring, A = r[i], B = r[(i + 1) % r.length], L = Math.hypot(B[0] - A[0], B[1] - A[1]); if (!b.hotel || !b.hotel.runs[i]) return 0;
  const low = b.low ? [b.low[i] - b.base, b.low[(i + 1) % r.length] - b.base] : [0, 0], list = balconiesOf(b.hotel, i, S, L, low, b.shopRows && b.shopRows[i] ? b.shopRows[i] + 1 : b.trades && b.trades.some((t) => t.i === i) ? 2 : 1); if (!list.length) return 0; M.roofs = N.roofs = null;
  const { quad } = toolsOf(b, M, piece), thin = N === M ? quad : toolsOf(b, N, piece).quad, u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], out = [-u[1], u[0]], along = (s, o) => [A[0] + u[0] * s + out[0] * o, A[1] + u[1] * s + out[1] * o], D = HOTEL.DECK, w = b.hotel.runs[i], wood = { colour: S.frame > 0.5 ? '#dcd8cc' : '#4a382a', coat: COAT.PLASTER }, rail = railingOf(b, wood.colour) || { kind: RAILING.WOOD, colour: wood.colour }, bar = { colour: rail.colour, coat: COAT.PLASTER }, slab = { colour: b.hotel.second.coat === COAT.BOARDS || S.coat !== COAT.PLASTER ? '#6a5038' : '#c9c3b6', coat: COAT.PLASTER }, screen = { colour: S.colour, coat: S.coat === COAT.SIDING ? COAT.BOARDS : S.coat };
  // a box from s0 to s1 along the wall and o0 to o1 out of it, its back left off where the wall is
  const box = (s0, s1, o0, o1, y0, y1, o, under = true, to = quad) => {
    const P = [along(s0, o1), along(s1, o1), along(s1, o0), along(s0, o0)], at = (k, y) => [P[k][0], y, P[k][1]], h = y1 - y0, l = s1 - s0, d = o1 - o0;
    to(at(0, y0), at(1, y0), at(1, y1), at(0, y1), o, l, h); to(at(1, y0), at(2, y0), at(2, y1), at(1, y1), o, d, h); to(at(3, y0), at(0, y0), at(0, y1), at(3, y1), o, d, h); to(at(0, y1), at(1, y1), at(2, y1), at(3, y1), o, l, d); if (under) to(at(3, y0), at(2, y0), at(1, y0), at(0, y0), o, l, d);
  };
  for (const q of list) {
    if (b.portico && i === b.face && inItsWay(b.portico, q.s0, q.s1, b.base + q.y)) continue;
    const y = b.base + q.y, t = 0.05, { s0, s1 } = q, h = y + DRESS.RAIL; box(s0, s1, 0, D, y - DRESS.SLAB, y, slab);
    for (let c = q.c0; c <= q.c1; c++) { const s = c === q.c0 ? s0 : c === q.c1 ? s1 - t : L / 2 + (c - w.n / 2) / w.k - t / 2; box(s, s + t, D - 0.05 - t, D - 0.05, y, h, bar, false, thin); if (c > q.c0 && c < q.c1) box(s, s + t, 0, D - 0.12, y, y + HOTEL.SCREEN, screen, false); }
    box(s0 - 0.02, s1 + 0.02, D - 0.1, D - 0.02, h - 0.05, h, bar, true, thin); for (const s of [s0, s1 - t]) box(s, s + t, 0, D - 0.1, h - 0.05, h, bar, true, thin);
    fence(rails, along(s0, D - 0.06), along(s1, D - 0.06), y, out, rail); for (const [s, e] of [[s0 + t / 2, -1], [s1 - t / 2, 1]]) fence(rails, along(s, 0), along(s, D - 0.06), y, [u[0] * e, u[1] * e], rail);
  }
  return list.length;
}

export class HouseDress {
  // make(M): a geometry of it, or a generator that returns one; piece: how a flat piece is added; mat: the houses' material; skin(b, M): what a slope changes about its walls
  constructor(root, mat, { make, piece, mesh, skin = null }) { Object.assign(this, { root, mat, make, piece, mesh, skin }); this.cells = new Map(); this.bars = railingMaterial(); this.R = DRESS.R.low; this.N = DRESS.NEAR.low; this.made = 0; }   // made: squares built so far
  // extra(b, M, piece, N): what else stands with a house (src/gardens.js)
  setQuality(name) { this.R = DRESS.R[name] || DRESS.R.low; this.N = DRESS.NEAR[name] || DRESS.NEAR.low; }
  set(list) { this.clear(); for (const b of list) { const k = Math.floor(b.outer[0][0] / DRESS.CELL) + ',' + Math.floor(b.outer[0][1] / DRESS.CELL); let c = this.cells.get(k); if (!c) this.cells.set(k, (c = { k, bs: [], mesh: null, fine: null, rails: null, work: null, stale: true, x: (Math.floor(b.outer[0][0] / DRESS.CELL) + 0.5) * DRESS.CELL, z: (Math.floor(b.outer[0][1] / DRESS.CELL) + 0.5) * DRESS.CELL })); b.cell = c; c.bs.push(b); } }
  // does it have its eaves and the rest up?
  has(b) { return !!b.cell && !b.cell.stale; }
  // these houses have been built (again)
  renew(bs) { for (const b of bs) if (b.cell) { b.cell.stale = true; b.cell.work = null; } }
  // the rider is at (x, z); ms to spend. The nearest square first
  update(x, z, budget = 1) {
    const t0 = performance.now(); let next = null, near = Infinity;
    for (const c of this.cells.values()) { const d = Math.hypot(c.x - x, c.z - z); if (c.fine) c.fine.visible = d < this.N; if (c.rails) c.rails.visible = d < this.N * RAILING.SEEN; if (c.mesh && d > this.R * DRESS.KEEP) { this.drop(c); c.stale = true; } if (c.stale && d < this.R && d < near && c.bs.some((b) => b.style)) { near = d; next = c; } }
    if (!next) return false; if (near < DRESS.CLOSE) budget *= 2;   // (what you ride past comes first)
    const w = next.work ||= { i: 0, h: 0, d: 0, M: this.mesh(), N: this.mesh(), G: fences() };
    while (w.i < next.bs.length) { const b = next.bs[w.i++]; if (b.style && b.base !== undefined) { if (this.room) { b.porch = porchOf(b, this.room); b.portico = b.hotel && b.front ? porticoOf(b, doorSpot(b), this.room) : null; } dress(b, w.M, this.piece, w.N, w.G); if (this.skin) this.skin(b, w.M); if (this.extra) this.extra(b, w.M, this.piece, w.N); } if (performance.now() - t0 > budget) return true; }
    while (w.h < next.bs.length) { const b = next.bs[w.h]; if (!b.hotel || !b.ring || w.d >= b.ring.length) { w.h++; w.d = 0; continue; } decks(b, w.d++, w.M, this.piece, w.G, w.N); if (performance.now() - t0 > budget) return true; }   // (a wall of a hotel at a time)
    // (into what the card draws, bit by bit too: a street of hotels is 60000 corners)
    if (!w.made) { w.made = [w.M, w.N].map((m) => (m.pos.length ? this.make(m) : null)); w.geo = []; if (performance.now() - t0 > budget) return true; }
    while (w.geo.length < 2) { const g = w.made[w.geo.length]; if (!g || !g.next) { w.geo.push(g); continue; } const r = g.next(); if (r.done) w.geo.push(r.value); if (performance.now() - t0 > budget) return true; }
    this.drop(next); next.work = null; next.stale = false; this.made++; if (w.geo[0]) { const m = next.mesh = new THREE.Mesh(w.geo[0], this.mat); m.name = 'housedress'; m.receiveShadow = true; this.root.add(m); }
    if (w.geo[1]) { const m = next.fine = new THREE.Mesh(w.geo[1], this.mat); m.name = 'housetrim'; m.receiveShadow = true; m.visible = near < this.N; this.root.add(m); }
    if (w.G.ix.length) { const m = next.rails = new THREE.Mesh(railingGeometry(w.G), this.bars); m.name = 'railings'; m.receiveShadow = true; m.visible = near < this.N * RAILING.SEEN; this.root.add(m); }
    return true;
  }
  drop(c) { for (const k of ['mesh', 'fine', 'rails']) if (c[k]) { this.root.remove(c[k]); c[k].geometry.dispose(); c[k] = null; } }
  clear() { for (const c of this.cells.values()) { this.drop(c); for (const b of c.bs) b.cell = null; } this.cells.clear(); }
}
