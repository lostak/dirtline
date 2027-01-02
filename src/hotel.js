// The big houses at the foot of the lifts: hotels and blocks of flats, too large for one gable. Seen from the trail a plain box of six storeys
// is the least real thing in a valley, so theirs is a design of its own: a skirt of roof round the flat one, with gables that break through it;
// stone below, and walls in two skins that change with the stacks of balconies; and a balcony before every French window. What is laid out here comes from the
// house alone (its number, its outline), so it is the same on every phone. Pure but for what it is handed (tests/hotel.accuracy.test.js);
// src/buildings.js builds walls and roof from it, src/house-dress.js the rest from close by.
import { COAT } from './facade-paint.js';
import { lot } from './house-style.js';
import { PLAN, bayOf } from './facade-plan.js';
import { offsetRing } from './outline.js';
import { inRing, ringArea } from './water.js';

export const HOTEL = {
  STOREYS: 2, LONG: 15, MOST: 14000, CORNERS: 60,       // from so many storeys, with a wall so long (m), no larger (m2: a factory, a school), no more corners
  SKIRT: { IN: [2.4, 1.5], RISE: [0.62, 0.95], SHARE: 0.86, KEEP: 0.5 },   // m: how far in it reaches (the first that fits); its pitch; how many have one; m: no edge of it shorter than this
  GABLE: { WIDE: [5.2, 14], PITCH: [0.6, 0.85], OVER: 0.6, BACK: 0.8, SHARE: 0.8 },   // m: over a stack of balconies so wide; its roof's pitch; how far it hangs over; how far behind the skirt its ridge goes on
  PLANS: [5, 7, 4], ROWS: 5, STACK: 3,               // the windows' plans with French doors in stacks (src/facade-plan.js); the storeys they are in; so many over each other are a stack
  DECK: 1.4, SCREEN: 1.85, CLEAR: 2.5,                  // m: how deep a balcony is; how high the screen between two; how far one is over the ground at least
  PITCHED: ['alps', 'sauerland', 'highlands', 'nordic', 'japan'],          // where even a shop in the high street has a pitched roof
  FLAT: ['desert', 'riviera'],                          // where such a house has a flat roof, and is right to
};
// the second skin: what goes with walls of boards, and what with walls of plaster
const WARM = [[COAT.PLASTER, ['#cbbd9f', '#b7a585', '#a8977c', '#9aa08c', '#c4b59a']], [COAT.STONE, ['#857d70', '#8f8577', '#77716a']]], WOOD = [[COAT.BOARDS, ['#6d4a2f', '#7d5a3a', '#5b4634', '#8a6a48']], [COAT.SIDING, ['#6b5a48', '#57503f', '#75695c']]];
// where a town's big houses are plastered from top to bottom: the colours of the second skin
const TOWN = { riviera: ['#e9dcc4', '#e3c79c', '#d9b98c', '#cf9a78', '#dfcfb2', '#c98f70'] };
const pick = (list, t) => list[Math.min(list.length - 1, Math.floor(t * list.length))];
const masonry = (c) => c === COAT.PLASTER || c === COAT.STONE || c === COAT.BRICK;

// is it one of them? S: its style, r: its outline
export function isHotel(S, r, area, { place, church } = {}) {
  if (!S.hall || S.hut || church || S.storeys < HOTEL.STOREYS || area > HOTEL.MOST || r.length > HOTEL.CORNERS || !place) return false;
  return r.some((p, i) => { const q = r[(i + 1) % r.length]; return Math.hypot(q[0] - p[0], q[1] - p[1]) > HOTEL.LONG; });
}
// a house of another kind under a flat roof that would have a pitched one there, were it less crooked: not on a high street of shops in America, nor a church, a shed, a tower
export const wearsSkirt = (S, place, area, { church, deck, trades } = {}) => !S.hut && area < HOTEL.MOST && S.storeys < 9 && !church && !deck && S.storeys > 1 && !HOTEL.FLAT.includes(place.name) && (!(trades && trades.length) || HOTEL.PITCHED.includes(place.name));
// what changes about its style: walls of logs do not go up six storeys, its foot is of stone, one balcony the whole front long is not for it
export function restyle(S, id, place = null) {
  if (S.coat === COAT.LOGS) { S.coat = COAT.SIDING; S.colour = pick(WOOD[1][1], lot(id, 201)); } S.base ||= [COAT.STONE, pick(WARM[1][1], lot(id, 202))]; S.balcony = false; S.garage = false; S.flat = true;
  if (place && TOWN[place.name]) { const own = TOWN[place.name].filter((c) => c !== S.colour); return { coat: COAT.PLASTER, colour: pick(own, lot(id, 204)) }; }   // (plaster beside plaster, as on a palazzo)
  const [coat, colours] = masonry(S.coat) ? pick(WOOD, lot(id, 203)) : pick(WARM, lot(id, 203) ** 1.6); return { coat, colour: pick(colours, lot(id, 204)) };
}
// its windows' plan, one for all its walls
export const planOf = (seed) => HOTEL.PLANS[seed % HOTEL.PLANS.length];
// has the wall a stack of balconies in bay c?
export function stacked(plan, seed, door, c) { let k = 0; for (let j = 1; j <= HOTEL.ROWS; j++) if (bayOf(plan, seed, door, c, j) === PLAN.FRENCH) k++; return k >= HOTEL.STACK; }
// the stretches of a wall of n bays, all of it: [first bay, the one after the last, is it a stack?] ...
export function runsOf(plan, seed, door, n) {
  const out = []; for (let c = 0; c < n; c++) { const on = n > 2 && stacked(plan, seed, door, c), l = out[out.length - 1]; if (l && l[2] === on) l[1] = c + 1; else out.push([c, c + 1, on]); } return out;
}
// a skirt of roof round the outline r, its walls' top at `top`: { E: how far out, W: how far in, p, out, in: its two edges (rings), eave, crest: how high they are } or null
export function skirtOf(r, S, id, top, place, deck = 0, share = HOTEL.SKIRT.SHARE) {
  const K = HOTEL.SKIRT; if (deck || HOTEL.FLAT.includes(place.name) || lot(id, 205) >= share) return null;
  const E = Math.min(1.1, Math.max(0.6, S.eave)), p = Math.min(K.RISE[1], Math.max(K.RISE[0], S.pitch)), out = offsetRing(r, E); if (!keeps(r, out, 0.2)) return null;
  for (const W of K.IN) { const inner = offsetRing(r, -W); if (keeps(r, inner, K.KEEP) && inner.every(([x, z]) => inRing(r, x, z)) && !crosses(inner)) return { E, W, p, out, in: inner, eave: top - E * p, crest: top + W * p }; }
  return null;
}
// does every edge of the ring q still go the way it went in r (a short one is let be short, but not turned about)
function keeps(r, q, least) {
  const n = r.length; for (let i = 0; i < n; i++) { const j = (i + 1) % n, x = r[j][0] - r[i][0], z = r[j][1] - r[i][1], L = Math.hypot(x, z); if (L < 0.05) continue; const l = ((q[j][0] - q[i][0]) * x + (q[j][1] - q[i][1]) * z) / L; if (l < Math.min(least, L * 0.5)) return false; } return true;
}
function crosses(q) {
  const n = q.length, side = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  for (let i = 0; i < n; i++) for (let k = i + 2; k < n; k++) { if (i === 0 && k === n - 1) continue; const a = q[i], b = q[i + 1], c = q[k], d = q[(k + 1) % n]; if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return true; } return false;
}
// the gables over its stacks: { i: the wall, s: the middle, m along it, c: that point, u: along, v: in, half, p, back: how far in its ridge goes, deep: and its foot, ridge: how high } ...
export function gablesOf(r, id, skirt, top, runs, holes = []) {
  const G = HOTEL.GABLE, out = []; if (!skirt || lot(id, 206) >= G.SHARE) return out; const p = Math.min(G.PITCH[1], Math.max(G.PITCH[0], skirt.p)), n = r.length;
  runs.forEach((w, i) => {
    if (!w) return; const A = r[i], B = r[(i + 1) % n], L = Math.hypot(B[0] - A[0], B[1] - A[1]), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], v = [u[1], -u[0]];
    for (const [c0, c1, on] of w.list) {
      const wide = (c1 - c0) / w.k; if (!on || wide < G.WIDE[0] || wide > G.WIDE[1]) continue; const s = L / 2 + ((c0 + c1) / 2 - w.n / 2) / w.k, half = Math.min(wide / 2 + 0.35, s, L - s), back = skirt.W + G.BACK, deep = back + half + G.OVER, at = (a, d) => [A[0] + u[0] * (s + a) + v[0] * d, A[1] + u[1] * (s + a) + v[1] * d];
      // (its roof must have the house under it, back to its foot)
      let ok = true; for (const d of [0.4, deep * 0.5, deep]) for (const a of [-1, 0, 1]) { const [x, z] = at(a * (half + G.OVER) * (d < 1 ? 0.9 : 1), d); if (!inRing(r, x, z) || holes.some((h) => inRing(h, x, z))) ok = false; } if (!ok) continue;
      out.push({ i, s, c: at(0, 0), u, v, half, p, back, deep, ridge: top + half * p });
    }
  });
  return out;
}
// all of it. bays(i): { n, k } of wall i; door(i): the bay its door is in, or 255; free(i): is wall i long enough for stacks; skirt: its roof's (skirtOf), null: a parapet, as where a taller house stands on it
export function hotelOf(r, S, id, { skirt, top, holes, bays, door, free, second }) {
  const plan = planOf(S.seed), n = r.length, runs = r.map((_, i) => { const w = bays(i); return w.n && free(i) ? { list: runsOf(plan, S.seed, door(i), w.n), n: w.n, k: w.k, door: door(i) } : null; });
  return { plan, second, runs, skirt, gables: gablesOf(r, id, skirt, top, runs, holes || []), n };
}
// the skin of wall i at s m from its middle: the second one on its stacks
export function skinAt(h, i, s, skin) { const w = h && h.runs[i]; if (!w) return skin; const c = Math.min(w.n - 1, Math.max(0, Math.floor(s * w.k + w.n / 2))); return w.list.some(([a, b, on]) => on && c >= a && c < b) ? h.second : skin; }
// where wall i, hl m to each side of its middle, changes its skin: [s0, s1, on] ...
export const stretchesOf = (w, hl) => w.list.map(([a, b, on]) => [a ? (a - w.n / 2) / w.k : -hl, b < w.n ? (b - w.n / 2) / w.k : hl, on]);

// walls and roof: what stands on the walls' top. put(P, F, look): one flat piece in triangles
export function buildSkirt(h, top, { roof, look, face, put }) {
  const K = h.skirt; if (!K) return; const n = K.out.length, up = Math.hypot(1, K.p) * (K.E + K.W);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, A = K.out[i], B = K.out[j], C = K.in[j], D = K.in[i], L = Math.hypot(B[0] - A[0], B[1] - A[1]); if (L < 0.02) continue; const u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], a = (P) => (P[0] - A[0]) * u[0] + (P[1] - A[1]) * u[1];
    roof([[A[0], K.eave, A[1]], [B[0], K.eave, B[1]], [C[0], K.crest, C[1]]], [[0, 0], [L, 0], [a(C), up]]); roof([[A[0], K.eave, A[1]], [C[0], K.crest, C[1]], [D[0], K.crest, D[1]]], [[0, 0], [a(C), up], [a(D), up]]);
    // its back, down to the flat roof (it looks in: wound the other way round from the walls)
    const c = [C[0], top, C[1]], d = [D[0], top, D[1]], C1 = [C[0], K.crest, C[1]], D1 = [D[0], K.crest, D[1]], l = Math.hypot(C[0] - D[0], C[1] - D[1]), H = K.crest - top; put([c, d, D1, c, D1, C1], [[0, 0], [l, 0], [l, H], [0, 0], [l, H], [0, H]], { ...look, n: 0, door: 255 });
  }
  for (const g of h.gables) {
    const O = HOTEL.GABLE.OVER, w = g.half + O, e = top - O * g.p, at = (a, d, y) => [g.c[0] + g.u[0] * a + g.v[0] * d, y, g.c[1] + g.u[1] * a + g.v[1] * d], s = Math.hypot(1, g.p) * w;
    for (const q of [1, -1]) { const A = at(q * w, -O, e), B = at(q * w, g.deep, e), C = at(0, g.back, g.ridge), D = at(0, -O, g.ridge); roof([A, B, C], [[0, 0], [g.deep + O, 0], [g.back + O, s]]); roof([A, C, D], [[0, 0], [g.back + O, s], [0, s]]); }
    roof([at(-w, g.deep, e), at(w, g.deep, e), at(0, g.back, g.ridge)], [[-w, 0], [w, 0], [0, s]]);
    put([at(-g.half, 0.02, top - 0.05), at(g.half, 0.02, top - 0.05), at(0, 0.02, g.ridge)], [[-g.half, -0.05], [g.half, -0.05], [0, g.half * g.p]], face(g));
  }
}
// up close: the roof's thick edge, the boards under it and its gutter; the gables' edges. o: { wood, boards, metal }, T: how thick, gutter: DRESS.GUTTER
export function dressSkirt(h, top, { facing }, { wood, boards, metal }, T, [G, Gd]) {
  const K = h.skirt; if (!K) return; const n = K.out.length, gut = offsetRing(K.out, G), DOWN = [0, -1, 0], r = offsetRing(K.out, -K.E - 0.05), y = top - T + 0.05 * K.p, P = (p, y) => [p[0], y, p[1]], s = ringArea(K.out) > 0 ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, A = K.out[i], B = K.out[j], L = Math.hypot(B[0] - A[0], B[1] - A[1]); if (L < 0.05) continue; const o = [s * (B[1] - A[1]) / L, 0, -s * (B[0] - A[0]) / L], e = K.eave, g = e - 0.03;
    facing(o, P(A, e - T), P(B, e - T), P(B, e), P(A, e), wood, L, T); facing(DOWN, P(A, e - T), P(r[i], y), P(r[j], y), P(B, e - T), boards, 1.6, L);
    facing(o, P(gut[i], g - Gd), P(gut[j], g - Gd), P(gut[j], g), P(gut[i], g), metal, L, Gd); facing(DOWN, P(A, g - Gd), P(B, g - Gd), P(gut[j], g - Gd), P(gut[i], g - Gd), metal, L, G);
  }
  for (const g of h.gables) {
    const O = HOTEL.GABLE.OVER, w = g.half + O, e = top - O * g.p, at = (a, d, y) => [g.c[0] + g.u[0] * a + g.v[0] * d, y, g.c[1] + g.u[1] * a + g.v[1] * d], out = [-g.v[0], 0, -g.v[1]], l = w * Math.hypot(1, g.p);
    for (const q of [1, -1]) { facing(out, at(q * w, -O, e - T), at(0, -O, g.ridge - T), at(0, -O, g.ridge), at(q * w, -O, e), wood, l, T); facing(DOWN, at(q * w, -O, e - T), at(q * w, 0.05, e - T), at(0, 0.05, g.ridge - T), at(0, -O, g.ridge - T), boards, 1.6, l); facing([g.u[0] * q, 0, g.u[1] * q], at(q * w, -O, e - T), at(q * w, K.W, e - T), at(q * w, K.W, e), at(q * w, -O, e), wood, K.W + O, T); }
  }
}
// the balconies of wall i: { s0, s1: m along it, y: its floor over the house's, c0, c1: its bays } ... low: the ground at the wall's two ends, over the house's floor
export function balconiesOf(h, i, S, L, low = [0, 0], from = 1) {
  const w = h.runs[i], out = []; if (!w) return out; const at = (c) => L / 2 + (c - w.n / 2) / w.k;
  for (let j = from; j < S.storeys; j++) for (let c = 0; c < w.n; c++) {
    if (bayOf(h.plan, S.seed, w.door, c, j) !== PLAN.FRENCH) continue; const y = j * S.floor, l = out[out.length - 1], g = low[0] + (low[1] - low[0]) * Math.min(1, Math.max(0, at(c + 0.5) / L)); if (y < g + HOTEL.CLEAR) continue;
    if (l && l.j === j && l.c1 === c) { l.c1 = c + 1; l.s1 = at(c + 1) - 0.12; } else out.push({ j, y, c0: c, c1: c + 1, s0: at(c) + 0.12, s1: at(c + 1) - 0.12 });
  }
  return out;
}
