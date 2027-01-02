// Gardens: what stands round a house's own piece of land in the places a park is in. Hedges, dry stone walls, rails, white pickets, board fences.
// planGarden is pure (tested) and asks the map alone, so everybody has the same ones: the land goes to half way to the neighbours, keeps off the roads
// and their pavements (src/pavement.js) and is open at a gate towards the road. src/house-dress.js builds them into the houses' own meshes.
import { COAT } from './facade-paint.js';
import { lot } from './house-style.js';
import { planPath, buildPath, pathLook, streetOf, DOORWAY } from './doorway.js';
import { LAWNS, lawnFor, planLawn, buildLawn, buildRim, inside, fromLine } from './lawns.js';
import { planBeds, buildBeds } from './plantings.js';
import { OUTSIDE, planOutside, footing, buildThing, atWall, toBox, seatsOf } from './outside.js';
import { FIXTURES, planFixtures, buildFixture } from './fixtures.js';

export const GARDEN = {
  AREA: [45, 420], ROOM: [4.5, 5], CLOSE: 1.3,       // m2 of a house that has one; m of land round it, and by how much that varies; the least there is room for
  ROAD: 2.2, LANE: 1.1, GATE: 3.4, STEP: 2.2,        // m from a street's edge (a pavement fits), from a track's; the way in; between two posts
  STEEP: 0.55, CELL: 16,
};
// share of ten houses; H, W m; name: what one has hit
const HEDGE = { kind: 'hedge', H: 1.25, W: 0.7, name: 'a hedge', colours: ['#4c6130', '#3f5629', '#566b38', '#475c35'] }, STONES = { kind: 'wall', coat: COAT.STONE, H: 0.95, W: 0.42, name: 'a garden wall', colours: ['#8d877c', '#9a9284', '#7f7a70'] };
const RAILS = { kind: 'rails', H: 1.05, W: 0.12, name: 'a fence', colours: ['#6b5440', '#7a624a', '#5a4534'] }, PICKETS = { kind: 'pickets', H: 1, W: 0.1, name: 'a fence', colours: ['#dedacd', '#e6e2d6'] }, BOARDED = { kind: 'boards', coat: COAT.BOARDS, H: 1.5, W: 0.07, name: 'a fence', colours: ['#8a7a62', '#75695c', '#7a624a'] };
const RENDER = { kind: 'wall', coat: COAT.PLASTER, H: 1.1, W: 0.26, name: 'a garden wall', colours: ['#d8c3a0', '#dcb583', '#d9cdb4'] };
export const GARDENS = {
  riviera: [[4, RENDER], [2, HEDGE], [1, STONES]], alps: [[3, RAILS], [2, HEDGE], [1, STONES]], sauerland: [[4, HEDGE], [2, RAILS], [1, STONES]], highlands: [[5, STONES], [2, HEDGE], [1, RAILS]], desert: [[3, { ...RENDER, colours: ['#c9a585', '#b98d6d', '#c4a88c'] }], [1, RAILS]],
  nordic: [[3, RAILS], [2, HEDGE], [2, PICKETS]], japan: [[4, HEDGE], [2, STONES], [1, RAILS]],
  cape: [[6, { ...RENDER, H: 1.45, colours: ['#f1eee6', '#e9e4d8', '#dfd6c4'] }], [2, HEDGE], [1, PICKETS]],
  south: [[3, PICKETS], [2, HEDGE], [2, BOARDED]], east: [[2, PICKETS], [1, STONES], [1, RAILS], [1, HEDGE]], west: [[2, RAILS], [2, BOARDED], [1, PICKETS]],
};
// what this house has round it, or null
export function gardenOf(b, region) {
  if (b.trades && b.trades.length || b.church) return null; const R = rectOf(b), a = 4 * R.hl * R.hw; if (a < GARDEN.AREA[0] || a > GARDEN.AREA[1]) return null; let n = lot(b.id, 61) * 10; for (const [k, S] of GARDENS[region] || GARDENS.west) if ((n -= k) < 0) return { ...S, colour: S.colours[Math.floor(lot(b.id, 62) * S.colours.length)] }; return null;
}
// a house as a box along its longest wall: middle, two ways, half its sides
export function rectOf(b) {
  if (b.rect) return b.rect; const P = b.outer; let L = 0, u = [1, 0]; for (let i = 0; i < P.length; i++) { const q = P[(i + 1) % P.length], d = Math.hypot(q[0] - P[i][0], q[1] - P[i][1]); if (d > L) { L = d; u = [(q[0] - P[i][0]) / d, (q[1] - P[i][1]) / d]; } }
  const v = [-u[1], u[0]], A = P.map((p) => p[0] * u[0] + p[1] * u[1]), B = P.map((p) => p[0] * v[0] + p[1] * v[1]), a0 = Math.min(...A), a1 = Math.max(...A), b0 = Math.min(...B), b1 = Math.max(...B), a = (a0 + a1) / 2, c = (b0 + b1) / 2;
  return (b.rect = { c: [u[0] * a + v[0] * c, u[1] * a + v[1] * c], u, v, hl: (a1 - a0) / 2, hw: (b1 - b0) / 2 });
}
export const cornersOf = (R, m = 0) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [R.c[0] + R.u[0] * i * (R.hl + m) + R.v[0] * j * (R.hw + m), R.c[1] + R.u[1] * i * (R.hl + m) + R.v[1] * j * (R.hw + m)]);
// a shape of corners { p, tag: of the edge from here to the next } cut by n . x >= d; the new edge is tagged
function cut(S, n, d, tag) {
  const out = [], f = (o) => o.p[0] * n[0] + o.p[1] * n[1] - d; for (let i = 0; i < S.length; i++) { const a = S[i], b = S[(i + 1) % S.length], fa = f(a), fb = f(b), at = () => { const t = fa / (fa - fb); return [a.p[0] + (b.p[0] - a.p[0]) * t, a.p[1] + (b.p[1] - a.p[1]) * t]; }; if (fa >= 0) { out.push(a); if (fb < 0) out.push({ p: at(), tag }); } else if (fb >= 0) out.push({ p: at(), tag: a.tag }); }
  return out;
}
// the garden of house b -> null or { kind .. colour, runs: [[[x, z] ...] ...], front: per run, whether it is towards the road }
// at: { region, houses(x, z, r) -> [b], roads(x, z, r) -> [road], free(x, z) }
export function planGarden(b, at) {
  const G = gardenOf(b, at.region), T = G && landOf(b, at); return T ? fence(b, at, G, T) : null;
}
// the land of house b: { S: its corners { p, tag: what the edge from there on borders on }, way: towards the road, door: it stands right at the road }, or null
export function landOf(b, at, wide = GARDEN.ROOM) {
  const R = rectOf(b), room = wide[0] + wide[1] * lot(b.id, 63), H = cornersOf(R), reach = Math.hypot(R.hl, R.hw) + room * 1.5; let S = cornersOf(R, room).map((p) => ({ p, tag: null }));
  // the land ends at a line; where that is less than CLOSE from the house nothing stands on it (two such sides at most)
  let open = 0, door = false; const side = (n, d, tag) => { const tight = H.some((p) => p[0] * n[0] + p[1] * n[1] - d < GARDEN.CLOSE); if (tight && tag === 'road') door = true; if (tight && ++open > 2) return false; S = cut(S, n, d, tight ? 'open' : tag); return S.length > 2; };
  let way = null, least = Infinity;
  for (const r of at.roads(R.c[0], R.c[1], reach + GARDEN.ROAD)) {
    const off = r.w / 2 + (r.paved && r.cls !== 'service' ? GARDEN.ROAD : GARDEN.LANE); for (let i = 1; i < r.pts.length; i++) {
      const [ax, az] = r.pts[i - 1], dx = r.pts[i][0] - ax, dz = r.pts[i][1] - az, t = Math.max(0, Math.min(1, ((R.c[0] - ax) * dx + (R.c[1] - az) * dz) / (dx * dx + dz * dz || 1))), x = ax + dx * t, z = az + dz * t, D = Math.hypot(R.c[0] - x, R.c[1] - z); if (D < 1) return null; if (D > reach + off) continue;
      const n = [(R.c[0] - x) / D, (R.c[1] - z) / D]; if (D < least) { least = D; way = [-n[0], -n[1]]; } if (!side(n, x * n[0] + z * n[1] + off, 'road')) return null;
    }
  }
  for (const o of at.houses(R.c[0], R.c[1], reach * 2 + 20)) {
    if (o === b) continue; const Q = rectOf(o), T = cornersOf(Q); let gap = -Infinity, n = null, d = 0; for (const w of [R.u, R.v, Q.u, Q.v]) { const p = H.map((q) => q[0] * w[0] + q[1] * w[1]), q = T.map((q) => q[0] * w[0] + q[1] * w[1]), g1 = Math.min(...p) - Math.max(...q), g2 = Math.min(...q) - Math.max(...p); if (g1 > gap) { gap = g1; n = w; d = Math.max(...q) + g1 / 2; } if (g2 > gap) { gap = g2; n = [-w[0], -w[1]]; d = -(Math.min(...q) - g2 / 2); } }
    if (!side(n, d, o)) return null;
  }
  return { S, way, door };
}
function fence(b, at, G, { S, way, door }) {
  const R = b.rect;
  // the gate: in the side that looks at the road, nearest the house's middle; without a road, in the longest
  const edges = S.map((s, i) => { const q = S[(i + 1) % S.length].p, dx = q[0] - s.p[0], dz = q[1] - s.p[1], L = Math.hypot(dx, dz); return { a: s.p, b: q, L, dx: dx / (L || 1), dz: dz / (L || 1), tag: s.tag }; }), sgn = Math.sign(edges.reduce((s, e) => s + (e.a[0] - R.c[0]) * (e.b[1] - R.c[1]) - (e.a[1] - R.c[1]) * (e.b[0] - R.c[0]), 0)) || 1;
  let gate = null, best = -Infinity; for (const e of edges) { const looks = way ? (e.dz * way[0] - e.dx * way[1]) * sgn * 20 : 0, v = Math.min(e.L, GARDEN.GATE + 3) + looks; if (e.tag !== 'open' && e.L > GARDEN.GATE + 0.8 && v > best) { best = v; gate = e; } } if (door) gate = null; else if (!gate) return null;   // (a house right at the street needs none)
  const runs = [], front = [], g = gate && Math.max(GARDEN.GATE / 2 + 0.4, Math.min(gate.L - GARDEN.GATE / 2 - 0.4, (R.c[0] - gate.a[0]) * gate.dx + (R.c[1] - gate.a[1]) * gate.dz + (lot(b.id, 64) - 0.5) * 4));
  let run = null, face = false; const stop = () => { if (run && run.length > 1) { runs.push(run); front.push(face); } run = null; };
  for (const e of edges) {
    if (e.tag === 'open') { stop(); continue; } if (e.L < 0.3) continue; const f = e === gate || e.tag === 'road';
    if (e.tag && e.tag.outer && e.tag.id < b.id && gardenOf(e.tag, at.region)) { stop(); continue; }   // (the neighbour's own)
    if (run && face !== f && G.kind === 'pickets') stop(); face = (run && face) || f; const spans = e === gate ? [[0, g - GARDEN.GATE / 2], [g + GARDEN.GATE / 2, e.L]] : [[0, e.L]];
    for (const [s0, s1] of spans) { if (s0 > 0) stop(); const m = Math.max(1, Math.round((s1 - s0) / GARDEN.STEP)); for (let i = 0; i <= m; i++) { const s = s0 + (s1 - s0) * i / m, p = [e.a[0] + e.dx * s, e.a[1] + e.dz * s]; if (!at.free(p[0], p[1])) { stop(); face = f; continue; } if (!run) run = [p]; else { const q = run[run.length - 1]; if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.05) run.push(p); } } }
  }
  stop(); return runs.length ? { ...G, runs, front, land: S, gate: gate ? [gate.a[0] + gate.dx * g, gate.a[1] + gate.dz * g] : null } : null;
}
// a garden into M, as src/buildings.js piece takes it. Returns how many bits stand there
export function buildGarden(g, S, M, piece, ground) {
  let count = 0; g.runs.forEach((run, r) => {
    const Y = run.map((p) => ground(p[0], p[1])), n = run.length, N = run.map((p, i) => { const a = run[Math.max(0, i - 1)], b = run[Math.min(n - 1, i + 1)], w1 = i ? [run[i][0] - a[0], run[i][1] - a[1]] : [b[0] - p[0], b[1] - p[1]], w2 = i < n - 1 ? [b[0] - p[0], b[1] - p[1]] : w1, l1 = Math.hypot(...w1), l2 = Math.hypot(...w2); let x = -w1[1] / l1 - w2[1] / l2, z = w1[0] / l1 + w2[0] / l2; const l = Math.hypot(x, z) || 1; x /= l; z /= l; const k = 1 / Math.max(0.6, x * -w1[1] / l1 + z * w1[0] / l1); return [-x * k, -z * k]; });
    const quad = (A, B, C, D, o, u0, u1, v0, v1) => piece(M, S, [A, B, C, A, C, D], [[u0, v0], [u1, v0], [u1, v1], [u0, v0], [u1, v1], [u0, v1]], o), at = (i, o, h) => [run[i][0] + N[i][0] * o, Y[i] + h, run[i][1] + N[i][1] * o];
    const stands = (i) => Y[i] != null && Y[i + 1] != null && Math.abs(Y[i + 1] - Y[i]) < GARDEN.STEEP * Math.hypot(run[i + 1][0] - run[i][0], run[i + 1][1] - run[i][1]) + 0.05;
    // a long thing of one section: P [[across, up] ...] from its left foot over the top to its right one; closed at its ends
    const sweep = (P, o) => { let s = 0; for (let i = 0; i < n - 1; i++) { const L = Math.hypot(run[i + 1][0] - run[i][0], run[i + 1][1] - run[i][1]); if (stands(i)) { let v = 0; for (let k = 1; k < P.length; k++) { const [a, b] = [P[k - 1], P[k]], h = Math.hypot(b[0] - a[0], b[1] - a[1]); const A = at(i, b[0], b[1]), B = at(i, a[0], a[1]), C = at(i + 1, a[0], a[1]), D = at(i + 1, b[0], b[1]); piece(M, S, [A, B, C, A, C, D], [[s, v + h], [s, v], [s + L, v], [s, v + h], [s + L, v], [s + L, v + h]], o); v += h; }
      for (const e of [0, 1]) if (e ? i === n - 2 || !stands(i + 1) : !i || !stands(i - 1)) for (let k = 2; k < P.length; k++) { const T = [P[0], P[k - 1], P[k]].map(([a, y]) => at(i + e, a, y)), F = [P[0], P[k - 1], P[k]]; if (!e) piece(M, S, T, F, o); else piece(M, S, [T[0], T[2], T[1]], [F[0], F[2], F[1]], o); }
      count++; } s += L; } };
    const post = (i, w, h, o) => { const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [run[i][0] + a * w / 2, run[i][1] + b * w / 2]), y0 = Y[i] - 0.3, y1 = Y[i] + h; for (let k = 0; k < 4; k++) { const a = c[(k + 1) % 4], b = c[k]; quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], o, 0, w, 0, y1 - y0); } const T = c.map(([x, z]) => [x, y1, z]); quad(T[3], T[2], T[1], T[0], o, 0, w, 0, w); };
    const { H, W } = g, o = { colour: g.colour, coat: g.coat ?? COAT.PLASTER }, bar = (lo, hi, w) => sweep([[-w, lo], [-w, hi], [w, hi], [w, lo], [-w, lo]], o), posts = (w, h) => { for (let i = 0; i < n; i++) if (Y[i] != null && (i < n - 1 && stands(i) || i && stands(i - 1))) post(i, w, h, o); };
    if (g.kind === 'hedge') sweep(HEDGE_SECTION(H, W), { colour: g.colour, coat: COAT.LEAVES });
    else if (g.kind === 'wall') { sweep([[-W / 2, -0.4], [-W / 2, H], [W / 2, H], [W / 2, -0.4]], o); if (g.coat === COAT.PLASTER) sweep([[-W / 2, H - 0.02], [-W / 2 - 0.05, H - 0.02], [-W / 2 - 0.05, H + 0.07], [W / 2 + 0.05, H + 0.07], [W / 2 + 0.05, H - 0.02], [W / 2, H - 0.02]], { colour: '#a8593a', coat: COAT.TILES }); }
    else if (g.kind === 'boards') { sweep([[-W / 2, -0.05], [-W / 2, H], [W / 2, H], [W / 2, -0.05]], o); posts(0.12, H + 0.08); }
    else {
      posts(0.12, H); const pickets = g.kind === 'pickets' && g.front[r]; bar(H * 0.72, H * 0.72 + 0.1, 0.025); bar(H * 0.3, H * 0.3 + 0.1, 0.025);
      if (pickets) for (let i = 0; i < n - 1; i++) if (stands(i)) { const L = Math.hypot(run[i + 1][0] - run[i][0], run[i + 1][1] - run[i][1]), m = Math.max(1, Math.round(L / 0.19)); for (let k = 0; k < m; k++) for (const sd of [1, -1]) { const q = (t, h) => { const f = (k + 0.5) / m + t * 0.045 / L * sd, A = at(i, 0.035 * sd, h), B = at(i + 1, 0.035 * sd, h); return A.map((v, j) => v + (B[j] - v) * f); }; quad(q(1, 0.08), q(-1, 0.08), q(-1, H * 0.93), q(1, H * 0.93), o, 0, 0.09, 0, H); } }
    }
  });
  return count;
}
// a hedge's section from its left foot over the top to its right one (its leaves lie on it: src/climbers.js)
export const HEDGE_SECTION = (H, W) => [[-W * 0.46, -0.3], [-W / 2, H * 0.55], [-W * 0.36, H * 0.93], [0, H], [W * 0.36, H * 0.93], [W / 2, H * 0.55], [W * 0.46, -0.3]];
export class Gardens {
  // o: { region, roads: RoadIndex or null (a function), free(x, z), ground(x, z), town(x, z) }
  constructor(o) { this.o = o; this.set([]); }
  set(houses) { const C = 40; this.plans = new Map(); this.porch = new Map(); this.kept = new Map(); this.cells = new Map(); this.ways = new Map(); this.lawns = new Map(); this.turf = new Map(); this.dug = new Map(); this.grid = new Map(); for (const b of houses) { b.rect = null; b.path = undefined; const c = rectOf(b).c, k = Math.floor(c[0] / C) * 65536 + Math.floor(c[1] / C); let a = this.grid.get(k); if (!a) this.grid.set(k, (a = [])); a.push(b); } this.any = houses.length > 0; }
  houses(x, z, r) { const C = 40, out = []; for (let i = Math.floor((x - r) / C); i <= Math.floor((x + r) / C); i++) for (let j = Math.floor((z - r) / C); j <= Math.floor((z + r) / C); j++) for (const b of this.grid.get(i * 65536 + j) || []) if (Math.hypot(b.rect.c[0] - x, b.rect.c[1] - z) < r + Math.max(b.rect.hl, b.rect.hw)) out.push(b); return out; }
  // what the plans ask of the map
  at() { const I = this.o.roads(); return { region: this.o.region, houses: (x, z, r) => this.houses(x, z, r), roads: (x, z, r) => I.near(x, z, r).filter((q) => !q.yard), free: this.o.free }; }
  plan(b) {
    if (this.plans.has(b)) return this.plans.get(b); const I = this.o.roads(); let g = null; if (I && b.rect && this.o.town(b.rect.c[0], b.rect.c[1]) < 2) g = planGarden(b, this.at());
    this.plans.set(b, g); return g;
  }
  // what they keep outside (src/outside.js): the things of one house; and those that stand near (x, z)
  things(b) {
    const had = this.kept.get(b); if (had) return had; const I = this.o.roads(), R = b.rect; if (!I || !R) return []; const near = this.houses(R.c[0], R.c[1], 34).filter((q) => q !== b), hedges = [b, ...near].flatMap((q) => { const g = this.plan(q); return g ? g.runs.map((run) => ({ run, W: g.W })) : []; });
    const L = this.o.town(...R.c) > 1 ? [] : planOutside(b, R, { region: this.o.region, street: streetOf(b, (x, z, r) => I.near(x, z, r)), houses: near.map((q) => q.rect), hedges, free: this.o.free }); this.kept.set(b, L); return L;
  }
  stands(o) { return (o.y ??= footing(o, this.o.ground)); }
  around(x, z, r, up) { const out = []; if (this.any && this.o.roads()) for (const b of this.houses(x, z, r + 20)) if (!up || up(b)) for (const o of this.things(b)) if (Math.hypot(o.x - x, o.z - z) < r) out.push(o); return out; }
  // the seats at their tables and on the benches by their doors, within r of (x, z), of the houses that are drawn
  seats(x, z, r) {
    const out = []; if (!this.any || !this.o.roads()) return out; for (const o of this.around(x, z, r, this.o.up)) if (o.kind === 'table') { const y = this.stands(o); if (y != null) out.push(...(o.seats ||= seatsOf(o, y))); }
    if (this.o.door) for (const b of this.houses(x, z, r)) { if (!b.style || b.base === undefined || this.o.up && !this.o.up(b)) continue; let q = this.porch.get(b); if (!q || q.base !== b.base) this.porch.set(b, (q = { base: b.base, seats: atWall(b, this.o.door(b), this.o.region, this.o.ground).filter((o) => o.kind === 'bench').flatMap((o) => seatsOf(o, o.y)) })); out.push(...q.seats); }
    return out;
  }
  // their shadows on the ground round (x, z), as src/groundshade.js takes them. No shadow before the thing itself is drawn (o.up)
  shade(x, z, now) {
    const S = this.dark ||= { x: Infinity, z: 0, at: 0, turn: 0, lying: [] }; if ((x - S.x) ** 2 + (z - S.z) ** 2 < 64 && now - S.at < 2000) return S; const g = this.o.ground, L = [];
    for (const o of this.around(x, z, 70, this.o.up)) { const y = this.stands(o), T = OUTSIDE[o.kind].DARK; if (y == null) continue; const h = g(o.x, o.z), a = g(o.x + 0.8, o.z), c = g(o.x, o.z + 0.8); if (a != null && c != null) L.push({ x: o.x, y: h, z: o.z, r: T[0], h: T[1], fx: (h - a) / 0.8, fz: (h - c) / 0.8 }); }
    if (this.o.more) for (const o of this.o.more(x, z, 70)) { const h = g(o.x, o.z), a = g(o.x + 0.8, o.z), c = g(o.x, o.z + 0.8); if (h != null && a != null && c != null) L.push({ x: o.x, y: h + o.up, z: o.z, r: o.dark[0], h: o.dark[1], fx: (h - a) / 0.8, fz: (h - c) / 0.8 }); }   // (a playground's: src/courts.js)
    if (L.length !== S.lying.length || L.some((o, i) => o.x !== S.lying[i].x)) S.turn++; Object.assign(S, { x, z, at: now, lying: L }); return S;
  }
  // near: a mesh for what shows from close by only
  build(b, M, piece, near = null) {
    for (const o of this.things(b)) { const y = this.stands(o); if (y != null) buildThing(o, y, b.style, M, piece, !!this.o.snow && this.o.snow()); }
    // what hangs on its walls and leans against them (src/fixtures.js)
    if (near && b.rect && b.style && b.base !== undefined) for (const o of this.fixed(b)) buildFixture(o, b.style, near, piece, this.o.equator);
    if (this.o.door && b.style && b.base !== undefined) for (const o of atWall(b, this.o.door(b), this.o.region, this.o.ground)) buildThing(o, o.y, b.style, M, piece); const g = this.plan(b), p = this.path(b); if (p) buildPath(p, pathLook(b.id, this.o.region), b.style, M, piece, this.o.ground); const l = !(this.o.snow && this.o.snow()) && this.lawn(b); if (l) { buildLawn(l, b.rect, b.style, M, piece, this.o.ground); if (near) buildRim(l, b.rect, b.style, near, piece, this.o.ground, p && { run: p, half: DOORWAY.W / 2 }); } const q = !(this.o.snow && this.o.snow()) && this.beds(b); if (q) buildBeds(q, b.style, M, piece); return g ? buildGarden(g, b.style, M, piece, this.o.ground) : 0; }
  fixed(b) {
    const others = this.houses(b.rect.c[0], b.rect.c[1], 24).filter((q) => q !== b), door = this.o.door && this.o.door(b), by = door ? atWall(b, door, this.o.region, this.o.ground) : [];
    return planFixtures(b, { region: this.o.region, ground: this.o.ground, equator: this.o.equator, snow: !!this.o.snow && this.o.snow(), by, free: (x, z) => !others.some((q) => toBox(q.rect, x, z) < 0.15) }) || [];
  }
  // the beds along its walls (src/plantings.js), or null; undefined: not known yet
  beds(b) {
    const key = b.base, had = this.dug.get(b); if (had && had.key === key) return had.beds; if (b.base === undefined || !b.rect || !this.o.roads()) return undefined;
    if (this.o.town(...b.rect.c) > 1) { this.dug.set(b, { key, beds: null }); return null; }
    const path = this.path(b), door = this.o.door && this.o.door(b), by = door ? atWall(b, door, this.o.region, this.o.ground) : [], way = this.o.way || this.o.free, T = this.things(b), leans = this.fixed(b).filter((o) => FIXTURES[o.kind].LOW === 0);
    const beds = planBeds(b, { region: this.o.region, ground: this.o.ground, free: (x, z) => way(x, z) && !(path && fromLine(path, x, z) < DOORWAY.W / 2 + 0.45) && !by.some((o) => Math.hypot(o.x - x, o.z - z) < 1.3) && !leans.some((o) => Math.hypot(o.x - x, o.z - z) < FIXTURES[o.kind].W + 0.55) && !T.some((o) => Math.hypot(o.x - x, o.z - z) < OUTSIDE[o.kind].R + 0.3) });
    if (beds !== undefined) this.dug.set(b, { key, beds }); return beds;
  }
  // the bushes in them that stand within r of (x, z), into fn(x, y, z, size, yaw, tone, high); planning stops at `until`. True: some are still to be planned
  planted(x, z, r, until, fn) {
    if (!this.any || !this.o.roads()) return false; let left = false, begun = false;
    for (const b of this.houses(x, z, r)) {
      if (this.o.up && !this.o.up(b)) { left = true; continue; } const had = this.dug.get(b); if (!(had && had.key === b.base)) { if (begun && performance.now() > until) { left = true; continue; } begun = true; }
      const g = this.beds(b); if (g === undefined) { left = true; continue; } if (g) for (let i = 0, a = g.at; i < a.length; i += 7) if ((a[i] - x) ** 2 + (a[i + 2] - z) ** 2 < r * r) fn(a[i], a[i + 1], a[i + 2], a[i + 3], a[i + 4], a[i + 5], a[i + 6]);
    }
    return left;
  }
  // the lawn round a house, or null
  lawn(b) { let l = this.lawns.get(b); if (l === undefined && this.o.roads()) { let T = null; if (lawnFor(b, b.rect, this.o.region) && this.o.town(...b.rect.c) < 2) { const g = this.plan(b); T = g ? g.land : landOf(b, this.at(), LAWNS.ROOM); } this.lawns.set(b, (l = T ? planLawn(b, T.map ? T.map((s) => s.p) : T.S.map((s) => s.p), b.rect, { region: this.o.region, free: (x, z) => this.o.free(x, z) || !!this.o.built && this.o.built(x, z) }) : null)); } return l || null; }   // (a wing of the house on it, or the one next door, hides what lies under it)
  // is (x, z) on one? (nothing wild grows there)
  mown(x, z) {
    if (!this.any || !this.o.roads()) return false; const C = 8, i = Math.floor(x / C), j = Math.floor(z / C), k = i * 65536 + j; let a = this.turf.get(k); if (!a) { const cx = (i + 0.5) * C, cz = (j + 0.5) * C; this.turf.set(k, (a = this.houses(cx, cz, C * 0.71 + LAWNS.ROOM[0] + LAWNS.ROOM[1] + 4).map((b) => this.lawn(b)).filter(Boolean))); }
    for (const l of a) if (inside(l.shape, x, z)) return true; return false;
  }
  // the path from a built house's door to its road, as a run of points, or null
  path(b) {
    if (b.path !== undefined) return b.path; const I = this.o.roads(), d = this.o.door && this.o.door(b), R = b.rect; if (!I || !R || b.base === undefined) return null; const a = 4 * R.hl * R.hw; b.path = null;
    if (!d || b.trades && b.trades.length || a < GARDEN.AREA[0] || a > GARDEN.AREA[1] * 2 || this.o.town(...R.c) > 1) return null; const g = this.plan(b);
    b.path = planPath({ door: [d.x, d.z, d.nx, d.nz], corners: cornersOf(R, DOORWAY.ROUND), gate: g && g.gate, roads: I.near(d.x, d.z, DOORWAY.LONGEST), free: this.o.way || this.o.free, inside: (x, z) => { const X = x - R.c[0], Z = z - R.c[1]; return Math.abs(X * R.u[0] + Z * R.u[1]) < R.hl + 0.4 && Math.abs(X * R.v[0] + Z * R.v[1]) < R.hw + 0.4; } });
    return b.path;
  }
  // before on(x, z) is asked: everything planned there, one house at a time (each takes a while, and there may be twenty)
  *surveyed(x, z) {
    if (!this.any || !this.o.roads()) return; const C = 8, i = Math.floor(x / C), j = Math.floor(z / C); if (this.ways.has(i * 65536 + j)) return; const cx = (i + 0.5) * C, cz = (j + 0.5) * C;
    for (const b of this.houses(cx, cz, DOORWAY.LONGEST)) if (b.path === undefined && b.base !== undefined) { this.plan(b); yield; this.path(b); yield; }
    for (const b of this.houses(cx, cz, C * 0.71 + LAWNS.ROOM[0] + LAWNS.ROOM[1] + 4)) if (!this.lawns.has(b)) { this.lawn(b); yield; }
    for (const b of this.houses(cx, cz, C * 0.71 + 23.5)) if (!this.kept.has(b)) { for (const q of this.houses(b.rect.c[0], b.rect.c[1], 34)) if (!this.plans.has(q)) { this.plan(q); yield; } this.things(b); yield; }
  }
  // is (x, z) on such a path, or where something stands on the ground? (nothing grows there; room: m a tree keeps from any of them)
  on(x, z, room = 0) {
    if (!this.any) return false; const C = 8, i = Math.floor(x / C), j = Math.floor(z / C), k = i * 65536 + j; let a = this.ways.get(k);
    if (!a) { a = []; let whole = true; const cx = (i + 0.5) * C, cz = (j + 0.5) * C; for (const b of this.houses(cx, cz, DOORWAY.LONGEST)) { if (b.base === undefined) { whole = false; continue; } const p = this.path(b); if (p) for (let n = 1; n < p.length; n++) if (Math.hypot((p[n][0] + p[n - 1][0]) / 2 - cx, (p[n][1] + p[n - 1][1]) / 2 - cz) < C * 0.71 + 1.5) a.push([p[n - 1], p[n]]); } for (const o of this.around(cx, cz, C * 0.71 + 3.5)) a.push([[o.x, o.z], null, OUTSIDE[o.kind]]); if (whole) this.ways.set(k, a); }
    for (const [p, q, T] of a) { if (!q) { if (Math.hypot(x - p[0], z - p[1]) < (room ? T.R + room : T.ON ? T.HIT : 0)) return true; continue; } const dx = q[0] - p[0], dz = q[1] - p[1], t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[1]) * dz) / (dx * dx + dz * dz))); if (Math.hypot(x - p[0] - dx * t, z - p[1] - dz * t) < DOORWAY.W / 2 + 0.12) return true; } return false;
  }
  // what a rider at (x, y, z) has run into; over the top of it one can jump
  hit(x, y, z) {
    if (!this.any) return null; const C = GARDEN.CELL, i = Math.floor(x / C), j = Math.floor(z / C), k = i * 65536 + j; let a = this.cells.get(k);
    if (!a) { a = []; const cx = (i + 0.5) * C, cz = (j + 0.5) * C; for (const b of this.houses(cx, cz, 26)) { const g = this.plan(b); if (g) for (const r of g.runs) for (let n = 1; n < r.length; n++) if (Math.hypot((r[n][0] + r[n - 1][0]) / 2 - cx, (r[n][1] + r[n - 1][1]) / 2 - cz) < C * 0.71 + 2) a.push([r[n - 1], r[n], g]); } for (const o of this.around(cx, cz, C * 0.71 + 2)) a.push([o]); this.cells.set(k, a); }
    for (const [p, q, g] of a) { if (!q) { const T = OUTSIDE[p.kind]; if (Math.hypot(x - p.x, z - p.z) < T.HIT + 0.15) { const h = this.stands(p); if (h != null && y < h + T.H - 0.1 && y > h - 1.5) return T.name; } continue; } const dx = q[0] - p[0], dz = q[1] - p[1], t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[1]) * dz) / (dx * dx + dz * dz))), px = p[0] + dx * t, pz = p[1] + dz * t; if (Math.hypot(x - px, z - pz) > g.W / 2 + 0.15) continue; const h = this.o.ground(px, pz), h0 = this.o.ground(...p), h1 = this.o.ground(...q); if (h != null && h0 != null && h1 != null && Math.abs(h1 - h0) < GARDEN.STEEP * Math.hypot(dx, dz) + 0.05 && y < h + g.H - 0.1 && y > h - 1.5) return g.name; }
    return null;
  }
}
