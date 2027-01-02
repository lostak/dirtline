// Graveyards, where the map has them. Every village in the Alps has one round its church or at its edge, Whistler's lies in the woods beside the
// trails, and in the game they were a patch of grass. Each has its wall or fence with a gate, gravel paths, and the stones in rows, as people
// put them up there: iron crosses and planted beds in the Alps, marble by the Mediterranean, old leaning slabs in Scotland, stones and plaques in a
// lawn in North America. Laid out from the map alone, so everybody has the same. One mesh of the houses' stuff round the rider.
// Everything up to Graves is pure (tests/graves.accuracy.test.js).
import * as THREE from '../vendor/three.module.min.js';
import { pxToLat, pxToLon } from './geo.js';
import { COAT } from './facade-paint.js';
import { facadeGeometry, mesh, piece } from './buildings.js';
import { lot } from './house-style.js';
import { tightBox, inBox } from './courts.js';
import { keep, struck } from './grove.js';

export const GRAVE = {
  ROW: 2.7, NEXT: 1.45, IN: 1.5,                 // m: from row to row, from stone to stone in it, from the edge
  PATH: 1.7, ALONG: 27, ACROSS: 23.2, STEP: 2.4, // m: how wide a path is; from path to path in a big one (whole rows and stones); a piece of path or wall
  GAPS: 0.14, BIG: 20000, EMPTY: 0.35,           // the share of places with no stone; m2 from which so much of it is lawn still
  LEAST: 30, GATE: 2.4,                          // m2; m
  R: { low: 70, medium: 105, high: 150 }, MOVE: 20, NEAR: { low: 28, medium: 42, high: 60 }, CELL: 32,
};
// how they are kept from place to place. kinds: how often each; wall: [kind, m high, m wide, colours]; bed: planted beds; lean: how far old ones lean (rise per m)
const DARK = ['#3f4043', '#55524f', '#5d4a44'], GREY = ['#8f8d86', '#7d7b75', '#a09c92'], PALE = ['#cfcac0', '#bdb7aa', '#d8d5cd'];
const GREENS = ['#3f5a2c', '#4b6633', '#56663a'], BLOOM = ['#b8384a', '#ddd4d6', '#cf9f35', '#7d5698', '#c9708f', '#a83a2c'];
const ALPS = { kinds: { iron: 0.36, slab: 0.44, cross: 0.12, rock: 0.08 }, wall: ['plaster', 1.15, 0.36, ['#e6e0d3', '#dcd6c8', '#ece7dc']], cap: '#6b6259', bed: 0.86, lean: 0.015, tones: [...DARK, ...GREY] };
export const STYLES = {
  alps: ALPS, sauerland: { ...ALPS, kinds: { slab: 0.72, cross: 0.12, rock: 0.16 }, wall: ['stone', 1.0, 0.42, ['#8a8378', '#7d776c']] },
  riviera: { kinds: { tomb: 0.5, slab: 0.3, cross: 0.2 }, wall: ['plaster', 1.9, 0.34, ['#d9b98c', '#d6c4a2', '#cfa67e']], cap: '#a5623f', bed: 0.3, lean: 0.01, tones: [...PALE, ...PALE, GREY[0]] },
  highlands: { kinds: { slab: 0.62, cross: 0.24, tomb: 0.14 }, wall: ['stone', 1.25, 0.48, ['#837d73', '#77726a']], bed: 0.08, lean: 0.07, tones: [...GREY, DARK[1]] },
  nordic: { kinds: { slab: 0.72, rock: 0.16, cross: 0.12 }, wall: ['stone', 0.9, 0.5, ['#8a8780', '#77756f']], bed: 0.3, lean: 0.02, tones: [...GREY, DARK[0]] },
  cape: { kinds: { slab: 0.6, tomb: 0.2, cross: 0.2 }, wall: ['plaster', 1.2, 0.4, ['#f1eee6', '#e6e0d3']], bed: 0.15, lean: 0.02, tones: [...GREY, ...PALE] },
  japan: { kinds: { tomb: 0.85, rock: 0.15 }, wall: ['stone', 0.7, 0.3, ['#8a8780', '#9a968d']], bed: 0, lean: 0.01, tones: [...GREY, GREY[2]] },
  west: { kinds: { slab: 0.5, plaque: 0.34, cross: 0.06, rock: 0.1 }, wall: ['iron', 1.1, 0.05, ['#1d1f21']], bed: 0.12, lean: 0.02, tones: [...GREY, DARK[0], DARK[2], PALE[1]] },
};
export const styleOf = (region) => STYLES[region] || STYLES.west;
// ---------- from the map ----------
// a ring cut off at the tile's edge: { ring, open: [does side i lie on that edge: no wall there] }
export function clipTile(r, E) {
  let P = r.slice(); for (const [k, at, s] of [[0, 0, 1], [0, E, -1], [1, 0, 1], [1, E, -1]]) { const Q = []; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], p = (a[k] - at) * s, q = (b[k] - at) * s; if (p >= 0) Q.push(a); if (p >= 0 !== q >= 0) { const t = p / (p - q), c = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; c[k] = at; Q.push(c); } } P = Q; }
  P = P.filter((p, i) => { const q = P[(i + 1) % P.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-6; });
  return { ring: P, open: P.map((a, i) => { const b = P[(i + 1) % P.length]; return [0, 1].some((k) => a[k] === b[k] && (a[k] === 0 || a[k] === E)); }) };
}
const areaOf = (R) => { let s = 0; for (let i = 0, j = R.length - 1; i < R.length; j = i++) s += R[j][0] * R[i][1] - R[i][0] * R[j][1]; return s / 2; };
// one decoded tile -> [{ id, ring: [[x, z] ...], open }]
export function gravesFromTile(layers, z, tx, ty, frame) {
  const L = layers.landuse, out = []; for (const f of L ? L.features : []) {
    if (f.type !== 3 || f.tags.class !== 'cemetery') continue; const E = L.extent, s = areaOf(f.geom[0] || []) < 0 ? -1 : 1;
    for (const g of f.geom) {
      if (areaOf(g) * s <= 0) continue; const n = g.length, r = n > 3 && g[0][0] === g[n - 1][0] && g[0][1] === g[n - 1][1] ? g.slice(0, -1) : g; if (r.length < 3) continue; const { ring, open } = clipTile(r, E); if (ring.length < 3) continue;   // (a hole in it is left out)
      const at = ring.map((p) => { const l = frame.toLocal(pxToLat((ty + p[1] / E) * 256, z), pxToLon((tx + p[0] / E) * 256, z)); return [l.x, l.z]; }); if (Math.abs(areaOf(at)) < GRAVE.LEAST) continue;
      out.push({ id: (Math.imul(tx, 73856093) ^ Math.imul(ty, 19349663) ^ Math.imul(Math.round(ring[0][0]), 83492791) ^ Math.imul(Math.round(ring[0][1]), 2971215073)) >>> 0, ring: at, open });
    }
  }
  return out;
}
// ---------- how one is laid out ----------
const inRing = (R, x, z) => { let c = false; for (let i = 0, j = R.length - 1; i < R.length; j = i++) if ((R[i][1] > z) !== (R[j][1] > z) && x < (R[j][0] - R[i][0]) * (z - R[i][1]) / (R[j][1] - R[i][1]) + R[i][0]) c = !c; return c; };
const fromEdge = (R, x, z) => { let d = Infinity; for (let i = 0; i < R.length; i++) { const [ax, az] = R[i], [bx, bz] = R[(i + 1) % R.length], dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); d = Math.min(d, Math.hypot(ax + dx * t - x, az + dz * t - z)); } return d; };
/** m inside the yard's edge; below 0 outside */
export const depthIn = (p, x, z) => (inRing(p.ring, x, z) ? 1 : -1) * fromEdge(p.ring, x, z);
/** a yard: its box and axes with the ring. Rows run along v, one behind the other along u */
export function planYard(g) { const B = tightBox(g.ring); return B && { ...g, ...B, area: Math.abs(areaOf(g.ring)) }; }
const spot = (p, a, b) => [p.c[0] + p.u[0] * a + p.v[0] * b, p.c[1] + p.u[1] * a + p.v[1] * b], own = (p, x, z) => { const X = x - p.c[0], Z = z - p.c[1]; return [X * p.u[0] + Z * p.u[1], X * p.v[0] + Z * p.v[1]]; };
const wrap = (a, m) => a - m * Math.round(a / m);
/** is (a, b), m from the middle, on a path? There is one through the middle each way where there is room for it, and more in a big yard */
export const onPath = (p, a, b, m = 0) => p.hw > 4.2 && Math.abs(wrap(b, GRAVE.ACROSS)) < GRAVE.PATH / 2 + m || p.hl > 9 && Math.abs(wrap(a, GRAVE.ALONG)) < GRAVE.PATH / 2 + m;
const pick = (kinds, l) => { for (const k in kinds) if ((l -= kinds[k]) < 0) return k; return 'slab'; };
/** the grave at place (i, j) of yard p, or null: { x, z, kind, id, w, h, tone, bed, turn, lean } */
export function graveAt(p, S, i, j) {
  const G = GRAVE, a = (i + 0.5) * G.ROW, b = (j + 0.5) * G.NEXT; if (Math.abs(a) > p.hl || Math.abs(b) > p.hw || onPath(p, a, b, 0.35)) return null; const id = (p.id ^ Math.imul(i + 517, 7349) ^ Math.imul(j + 263, 915163)) >>> 0;
  if (lot(id, 301) < G.GAPS || p.area > G.BIG && lot((p.id ^ Math.imul(Math.round(a / G.ALONG), 1301) ^ Math.imul(Math.round(b / G.ACROSS), 7919)) >>> 0, 302) < G.EMPTY) return null;
  const [x, z] = spot(p, a + (lot(id, 303) - 0.5) * 0.24, b + (lot(id, 304) - 0.5) * 0.2); if (depthIn(p, x, z) < G.IN) return null; const kind = pick(S.kinds, lot(id, 305)), k = lot(id, 306);
  return { x, z, kind, id, w: kind === 'plaque' ? 0.6 : 0.5 + 0.28 * k, h: kind === 'plaque' ? 0.07 : kind === 'iron' ? 1.35 + 0.3 * k : kind === 'cross' ? 1.05 + 0.5 * k : kind === 'rock' ? 0.6 + 0.35 * k : 0.68 + 0.42 * lot(id, 307), tone: S.tones[Math.floor(lot(id, 308) * S.tones.length)], bed: kind !== 'tomb' && kind !== 'plaque' && lot(id, 309) < S.bed, turn: (lot(id, 310) - 0.5) * 0.07, lean: [(lot(id, 311) - 0.5) * 2 * S.lean, (lot(id, 312) - 0.5) * 2 * S.lean] };
}
/** every grave of yard p within r of (x, z): fn(grave) */
export function eachGrave(p, S, x, z, r, fn) {
  const [a, b] = own(p, x, z), G = GRAVE; for (let i = Math.floor(Math.max(a - r, -p.hl) / G.ROW) - 1; (i + 0.5) * G.ROW < Math.min(a + r, p.hl); i++) for (let j = Math.floor(Math.max(b - r, -p.hw) / G.NEXT) - 1; (j + 0.5) * G.NEXT < Math.min(b + r, p.hw); j++) { const g = graveAt(p, S, i, j); if (g && Math.hypot(g.x - x, g.z - z) < r) fn(g); }
}
/** pieces of its wall: [[ax, az, bx, bz] ...], and its gate: { at: [[x, z], [x, z]] } where the longest path meets the edge, or null */
export function planWall(p) {
  const out = []; let gate = null; const s = lot(p.id, 320) < 0.5 ? 1 : -1, big = p.hw > 4.2 || p.hl > 9, dir = p.hw > 4.2 ? p.u : p.v; let best = -Infinity, on = null;
  if (big) p.ring.forEach((a, i) => { if (p.open[i]) return; const b = p.ring[(i + 1) % p.ring.length], da = (a[0] - p.c[0]) * -dir[1] + (a[1] - p.c[1]) * dir[0], db = (b[0] - p.c[0]) * -dir[1] + (b[1] - p.c[1]) * dir[0]; if (da > 0 === db > 0) return; const t = da / (da - db), L = Math.hypot(b[0] - a[0], b[1] - a[1]), x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t, far = s * ((x - p.c[0]) * dir[0] + (z - p.c[1]) * dir[1]); if (L > GRAVE.GATE + 1 && far > best) { best = far; on = { i, at: Math.max(GRAVE.GATE / 2 + 0.3, Math.min(L - GRAVE.GATE / 2 - 0.3, t * L)) }; } });
  p.ring.forEach((a, i) => { if (p.open[i]) return; const b = p.ring[(i + 1) % p.ring.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), at = (d) => [a[0] + (b[0] - a[0]) * d / L, a[1] + (b[1] - a[1]) * d / L], h = GRAVE.GATE / 2, g = on && on.i === i; if (g) gate = { at: [at(on.at - h), at(on.at + h)] };
    for (const [d0, d1] of g ? [[0, on.at - h], [on.at + h, L]] : [[0, L]]) { const n = Math.max(1, Math.round((d1 - d0) / GRAVE.STEP)); if (d1 - d0 > 0.05) for (let k = 0; k < n; k++) out.push([...at(d0 + (d1 - d0) * k / n), ...at(d0 + (d1 - d0) * (k + 1) / n)]); } });
  return { walls: out, gate };
}
/** pieces of its paths within r of (x, z): fn(a0, a1, b0, b1), m from its middle along u and v */
export function eachPath(p, x, z, r, fn) {
  const G = GRAVE, [a, b] = own(p, x, z), w = G.PATH / 2, s = G.STEP, go = (hl, hw, room, every, fa, fb, put) => { if (!room) return; for (let k = Math.ceil(Math.max(-hw + 2, fb - r) / every); k * every < Math.min(hw - 2, fb + r); k++) for (let i = Math.floor(Math.max(-hl, fa - r) / s); i * s < Math.min(hl, fa + r); i++) put(i * s, (i + 1) * s, k * every - w, k * every + w); };
  go(p.hl, p.hw, p.hw > 4.2, G.ACROSS, a, b, fn); go(p.hw, p.hl, p.hl > 9, G.ALONG, b, a, (q0, q1, k0, k1) => { if (p.hw > 4.2 && Math.abs(wrap((q0 + q1) / 2, G.ACROSS)) < w * 0.4) return; fn(k0, k1, q0, q1); });
}
// ---------- what stands there ----------
const S0 = { accent: '#888888', frame: 0, door: 0, upper: 0, other: 0, ground: 0, seed: 0, band: 0 };
const STILL = -2.8;   // (no eaves over it, and no wall's splashed foot: src/buildings.js takes a floor's height below 0 for that)
// a flat piece with its corners in order round it, seen from the side N points to
function face(M, P, N, look, put) {
  const a = P[0], e = [P[1][0] - a[0], P[1][1] - a[1], P[1][2] - a[2]], f = [P[2][0] - a[0], P[2][1] - a[1], P[2][2] - a[2]], n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], Q = n[0] * N[0] + n[1] * N[1] + n[2] * N[2] < 0 ? [...P].reverse() : P, flat = Math.abs(N[1]) > 0.7, T = [], F = [], side = Math.abs(N[0]) > Math.abs(N[2]) ? 2 : 0;
  for (let i = 2; i < Q.length; i++) for (const q of [Q[0], Q[i - 1], Q[i]]) { T.push(q); F.push(flat ? [q[0], q[2]] : [q[side], q[1]]); } put(M, S0, T, F, STILL === look.floor ? look : { ...look, floor: STILL });
}
// The ground is drawn a little further off than it is (SINK in src/world.js), so what goes under it still shows: everything ends DEEP under it, on a slope too.
const DEEP = 0.03;
// a block: its middle (x, z), its way t (unit, along its width), half width, half depth, from y0 to y1 (either may be a function of x, z); lean: how far its top is shifted (m)
function block(M, x, z, t, hw, hd, y0, y1, look, put, lean = [0, 0], sides = 15) {
  const n = [-t[1], t[0]], Y = (y, X, Z) => (typeof y === 'function' ? y(X, Z) : y), at = (i, j, y, k) => { const X = x + t[0] * hw * i + n[0] * hd * j + lean[0] * k, Z = z + t[1] * hw * i + n[1] * hd * j + lean[1] * k; return [X, Math.min(Y(y, X, Z), Y(y1, X, Z)), Z]; };
  for (const [bit, i, j, k, l, N] of [[1, -1, 1, 1, 1, n], [2, 1, -1, -1, -1, [-n[0], -n[1]]], [4, 1, 1, 1, -1, t], [8, -1, -1, -1, 1, [-t[0], -t[1]]]]) if (sides & bit) face(M, [at(i, j, y0, 0), at(k, l, y0, 0), at(k, l, y1, 1), at(i, j, y1, 1)], [N[0], 0, N[1]], look, put);
  face(M, [at(-1, -1, y1, 1), at(1, -1, y1, 1), at(1, 1, y1, 1), at(-1, 1, y1, 1)], [0, 1, 0], look, put);
}
const STONES = [[[1, 0.8], [0.62, 0.95], [0, 1], [-0.62, 0.95], [-1, 0.8]], [[1, 1], [-1, 1]], [[1, 0.86], [0, 1], [-1, 0.86]], [[1, 0.88], [0.86, 0.88], [0.7, 1], [-0.7, 1], [-0.86, 0.88], [-1, 0.88]]];   // the tops people cut: round, straight, a gable, shoulders
// one grave, y: the ground there; g.fall: how much it rises with each m of x and of z. near: with its writing, its bed and what lies on it. S: the style; snow: beds lie under it
export function buildGrave(M, p, S, g, y, near = true, snow = false, put = piece) {
  const c = Math.cos(g.turn), s = Math.sin(g.turn), t = [p.v[0] * c - p.v[1] * s, p.v[0] * s + p.v[1] * c], f = [p.u[0] * c - p.u[1] * s, p.u[0] * s + p.u[1] * c], look = { colour: g.tone, coat: COAT.PLASTER }, [sx, sz] = g.fall || [0, 0], rise = (X, Z) => y + (X - g.x) * sx + (Z - g.z) * sz, low = (X, Z) => rise(X, Z) - DEEP, hw = g.w / 2, at = (a, b, h) => [g.x + t[0] * a + f[0] * b + g.lean[0] * h, y + h, g.z + t[1] * a + f[1] * b + g.lean[1] * h];
  if (g.kind === 'plaque') block(M, g.x, g.z, t, 0.32, 0.2, low, y + g.h, look, put);
  else if (g.kind === 'rock') { const k = [0.9, 0.62, 0.78, 1, 0.7, 0.86], ring = (r, h) => k.map((q, i) => { const a = i * Math.PI / 3, e = 0.8 + 0.3 * lot(g.id, 330 + i); return at(Math.cos(a) * hw * q * r * e, Math.sin(a) * hw * 0.62 * r * e, h); }), A = ring(1.05, 0).map((q) => [q[0], low(q[0], q[2]), q[2]]), B = ring(1, g.h * 0.55), T = at(hw * 0.12, 0, g.h), st = { colour: g.tone, coat: COAT.PLASTER }; for (let i = 0; i < 6; i++) { const j = (i + 1) % 6, a = (i + 0.5) * Math.PI / 3, N = [t[0] * Math.cos(a) + f[0] * Math.sin(a), 0.2, t[1] * Math.cos(a) + f[1] * Math.sin(a)]; face(M, [A[i], A[j], B[j]], N, st, put); face(M, [A[i], B[j], B[i]], N, st, put); face(M, [B[i], B[j], T], [N[0], 0.7, N[2]], st, put); } }
  else if (g.kind === 'tomb') { const x = g.x + f[0] * 0.75, z = g.z + f[1] * 0.75, h = rise(x, z); block(M, x, z, t, 0.44, 0.98, low, h + 0.34, look, put); block(M, x, z, t, 0.5, 1.04, h + 0.34, h + 0.42, { ...look, colour: PALE[g.id % 3] }, put); block(M, g.x - f[0] * 0.16, g.z - f[1] * 0.16, t, hw, 0.07, h + 0.42, h + 0.42 + g.h * 0.72, look, put); }
  else if (g.kind === 'slab') {
    const P = [[-1, 0], [1, 0], ...STONES[Math.floor(lot(g.id, 313) * STONES.length)]], d = 0.075, H = (q) => q * g.h, dug = (Q) => Q.map((v) => (v[1] > y + 1e-6 ? v : [v[0], low(v[0], v[2]), v[2]])); for (const k of [1, -1]) face(M, dug(P.map(([a, q]) => at(a * hw, k * d, H(q)))), [f[0] * k, 0, f[1] * k], look, put);
    for (let i = 1; i < P.length; i++) { const A = P[i], B = P[(i + 1) % P.length], up = A[1] > 0 && B[1] > 0 ? 1 : 0, N = [t[0] * (A[0] + B[0]) / 2, up, t[1] * (A[0] + B[0]) / 2]; face(M, dug([at(A[0] * hw, d, H(A[1])), at(A[0] * hw, -d, H(A[1])), at(B[0] * hw, -d, H(B[1])), at(B[0] * hw, d, H(B[1]))]), N, look, put); }
    if (near) { const w = hw * 0.68, q = PALE.includes(g.tone) ? '#6f6a60' : g.id & 1 ? '#b9a26a' : '#c9c6bd'; for (let i = 0, n = 2 + g.id % 3; i < n; i++) { const e = w * (0.5 + 0.5 * lot(g.id, 340 + i)), h = g.h * (0.68 - 0.13 * i); face(M, [at(-e, d + 0.006, h), at(e, d + 0.006, h), at(e, d + 0.006, h + 0.035), at(-e, d + 0.006, h + 0.035)], [f[0], 0, f[1]], { ...look, colour: q }, put); } }   // (lines of writing, too small to read)
  } else {
    // a cross: of stone on its foot, or of iron on a small stone
    const iron = g.kind === 'iron', r = iron ? 0.025 : 0.07, arm = iron ? 0.3 : 0.24 + 0.1 * lot(g.id, 314), b0 = iron ? 0.3 : 0.24, k = iron ? { colour: '#26272a', coat: COAT.PLASTER } : look, bar = (a0, a1, h0, h1) => { for (const s2 of [1, -1]) face(M, [at(a0, r * s2, h0), at(a1, r * s2, h0), at(a1, r * s2, h1), at(a0, r * s2, h1)], [f[0] * s2, 0, f[1] * s2], k, put); face(M, [at(a0, -r, h1), at(a1, -r, h1), at(a1, r, h1), at(a0, r, h1)], [0, 1, 0], k, put); for (const [a, s2] of [[a0, -1], [a1, 1]]) face(M, [at(a, -r, h0), at(a, r, h0), at(a, r, h1), at(a, -r, h1)], [t[0] * s2, 0, t[1] * s2], k, put); };
    block(M, g.x, g.z, t, iron ? 0.2 : 0.27, iron ? 0.14 : 0.18, low, y + b0, iron ? { colour: GREY[g.id % 3], coat: COAT.PLASTER } : look, put); const top = g.h, mid = top - (iron ? 0.36 : 0.32); bar(-r, r, b0, top); bar(-arm, arm, mid - r, mid + r);
    if (iron && near) { const q = 0.11; face(M, [[-q, 0], [0, -q], [q, 0], [0, q]].map(([a, h]) => at(a, r + 0.012, mid + h)), [f[0], 0, f[1]], { colour: '#b8923c', coat: COAT.PLASTER }, put); for (const s2 of [1, -1]) bar(s2 > 0 ? arm - 0.02 : -arm - 0.03, s2 > 0 ? arm + 0.03 : -arm + 0.02, mid - 0.06, mid + 0.06); bar(-0.05, 0.05, top - 0.02, top + 0.03); bar(-0.13, 0.13, 0.52, 0.72); }   // (gilt in the middle, and the plate with the name)
  }
  if (g.bed && near) {
    const x = g.x + f[0] * 0.88, z = g.z + f[1] * 0.88, w = 0.41, d = 0.77, kerb = { colour: GREY[(g.id >>> 3) % 3], coat: COAT.PLASTER }, k = 0.05;
    for (const [i, j, a, b] of [[1, 0, k, d], [-1, 0, k, d], [0, 1, w, k], [0, -1, w, k]]) block(M, x + t[0] * i * w + f[0] * j * d, z + t[1] * i * w + f[1] * j * d, t, i ? k : w + k, i ? d : k, low, (X, Z) => rise(X, Z) + 0.13, kerb, put);
    if (!snow) {
      // (it lies as the ground does, on a slope too) what is in it: plants with a few clumps in flower, a slab of the stone, or white pebbles
      const B = (a, b, h) => { const X = x + t[0] * a + f[0] * b, Z = z + t[1] * a + f[1] * b; return [X, rise(X, Z) + h, Z]; }, q = lot(g.id, 315), O = [[-w + k, -d + k], [w - k, -d + k], [w - k, d - k], [-w + k, d - k]], lid = (o, h, l2) => face(M, o.map((c2) => B(...c2, h)), [0, 1, 0], l2, put);
      if (q < 0.2) lid(O.map(([a, b]) => [a * 1.06, b * 1.03]), 0.15, { colour: g.tone, coat: COAT.PLASTER }); else if (q < 0.32) lid(O, 0.1, { colour: '#c9c4b8', coat: COAT.GRAVEL }); else {
        const green = { colour: GREENS[g.id % 3], coat: COAT.LEAVES }, I = O.map(([a, b]) => [a * 0.6, b * 0.78]); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, m = [O[i][0] + O[j][0], O[i][1] + O[j][1]]; face(M, [B(...O[i], 0.07), B(...O[j], 0.07), B(...I[j], 0.18), B(...I[i], 0.18)], [t[0] * m[0] + f[0] * m[1], 1, t[1] * m[0] + f[1] * m[1]], green, put); } lid(I, 0.18, green);
        for (let i = 0, n = 2 + (g.id >>> 5) % 4; i < n; i++) { const a = (lot(g.id, 350 + i) - 0.5) * 0.46, b = ((i + 0.5) / n - 0.5) * 1.3, r = 0.11 + 0.07 * lot(g.id, 360 + i), h = 0.27 + 0.1 * lot(g.id, 370 + i), gay = { colour: GREENS[2], accent: BLOOM[(g.id + (i & 1) * 3) % BLOOM.length], coat: COAT.FLOWERS }, C = [0, 1, 2, 3, 4, 5].map((o) => { const e = r * (0.8 + 0.4 * lot(g.id + i, 380 + o)); return [a + e * Math.cos(o * 1.0472 + i), b + e * Math.sin(o * 1.0472 + i)]; }); for (let o = 0; o < 6; o++) { const p2 = C[o], q2 = C[(o + 1) % 6], m = [p2[0] + q2[0] - 2 * a, p2[1] + q2[1] - 2 * b]; const N = [t[0] * m[0] + f[0] * m[1], 0.1, t[1] * m[0] + f[1] * m[1]], up = ([c2, d2]) => B(a + (c2 - a) * 0.66, b + (d2 - b) * 0.66, h - 0.045), P1 = up(p2), Q1 = up(q2); face(M, [B(...p2, 0.13), B(...q2, 0.13), Q1, P1], N, gay, put); face(M, [P1, Q1, B(a, b, h)], [0, 1, 0], gay, put); } }
      }
    }
  } else if (near && !snow && g.kind !== 'rock' && lot(g.id, 316) < 0.3) { const x = g.x + f[0] * (g.kind === 'tomb' ? 0.9 : 0.24), z = g.z + f[1] * (g.kind === 'tomb' ? 0.9 : 0.24), up = g.kind === 'tomb' ? rise(g.x + f[0] * 0.75, g.z + f[1] * 0.75) + 0.42 : 0; block(M, x, z, t, 0.09, 0.09, up || low, (up || rise(x, z)) + 0.24, { colour: GREENS[2], accent: BLOOM[g.id % 3], coat: COAT.FLOWERS }, put); }   // a bunch of flowers
}
// one piece of the wall round it, ya, yb: the ground at its ends
export function buildFence(M, S, id, [ax, az, bx, bz], ya, yb, near = true, put = piece) {
  const [how, h, w, tones] = S.wall, l = Math.hypot(bx - ax, bz - az), t = [(bx - ax) / l, (bz - az) / l], n = [-t[1], t[0]], colour = tones[id % tones.length], at = (d, o, up) => [ax + t[0] * d + n[0] * o, ya + (yb - ya) * d / l + up, az + t[1] * d + n[1] * o];
  const beam = (d0, d1, hw, lo, hi, look, ends = false) => { for (const s of [1, -1]) face(M, [at(d0, hw * s, lo), at(d1, hw * s, lo), at(d1, hw * s, hi), at(d0, hw * s, hi)], [n[0] * s, 0, n[1] * s], look, put); face(M, [at(d0, -hw, hi), at(d1, -hw, hi), at(d1, hw, hi), at(d0, hw, hi)], [0, 1, 0], look, put); if (ends) for (const [d, s] of [[d0, -1], [d1, 1]]) face(M, [at(d, -hw, lo), at(d, hw, lo), at(d, hw, hi), at(d, -hw, hi)], [t[0] * s, 0, t[1] * s], look, put); };
  if (how === 'iron') { const k = { colour, coat: COAT.PLASTER }; beam(0, 0.06, 0.03, -DEEP, h + 0.08, k, true); beam(0, l, 0.014, h - 0.1, h - 0.065, k); beam(0, l, 0.014, 0.16, 0.195, k); if (near) for (let d = 0.18; d < l - 0.05; d += 0.17) beam(d - 0.009, d + 0.009, 0.009, 0.08, h, k, true); return; }
  const look = { colour, coat: how === 'stone' ? COAT.STONE : COAT.PLASTER }; beam(-0.02, l + 0.02, w / 2, -3 * DEEP, h, look, true); beam(-0.05, l + 0.05, w / 2 + 0.05, h, h + 0.08, { colour: S.cap || colour, coat: how === 'stone' ? COAT.STONE : COAT.SLATE }, true);
}
export function buildGate(M, S, id, [A, B], ground, put = piece) {
  const ya = ground(...A), yb = ground(...B); if (ya == null || yb == null) return false; const l = Math.hypot(B[0] - A[0], B[1] - A[1]), t = [(B[0] - A[0]) / l, (B[1] - A[1]) / l], iron = S.wall[0] === 'iron', look = { colour: iron ? '#8a857b' : S.wall[3][id % S.wall[3].length], coat: S.wall[0] === 'plaster' ? COAT.PLASTER : COAT.STONE }, h = Math.max(1.55, S.wall[1] + 0.4);
  for (const [P, y] of [[A, ya], [B, yb]]) { block(M, P[0], P[1], t, 0.24, 0.24, y - 2 * DEEP, y + h, look, put); block(M, P[0], P[1], t, 0.3, 0.3, y + h, y + h + 0.1, { ...look, colour: S.cap || '#77736b', coat: COAT.PLASTER }, put); } return true;
}
// ---------- in the world ----------
export class Graves {
  // o: { region, mat: what houses wear, ground(x, z) -> m or null, free(x, z, r) -> no trail, road, house or water there, snow() }
  constructor(root, o) { this.root = root; this.o = o; this.S = styleOf(o.region); this.yards = []; this.cells = new Map(); this.mesh = this.work = this.here = null; this.q = 'low'; this.wait = 0; this.stones = new Map(); this.dark = []; }
  setQuality(name) { const q = GRAVE.R[name] ? name : 'low'; if (q !== this.q) { this.q = q; this.here = null; } }
  set(got) { if (got) this.yards = got.map(planYard).filter(Boolean); this.cells.clear(); this.here = this.work = null; this.wait = 0; }
  // the yards that touch the square (x, z) lies in
  by(x, z) { const C = GRAVE.CELL, i = Math.floor(x / C), j = Math.floor(z / C), k = i * 65536 + j; let a = this.cells.get(k); if (!a) this.cells.set(k, (a = this.yards.filter((p) => inBox(p, (i + 0.5) * C, (j + 0.5) * C, C * 0.72)))); return a; }
  at(x, z) { for (const p of this.by(x, z)) if (inBox(p, x, z) && inRing(p.ring, x, z)) return p; return null; }
  // a lawn: only short grass there
  mown(x, z) { return !!this.yards.length && !!this.at(x, z); }
  // a path or a grave: nothing grows there. A tree finds room where a place was left empty
  on(x, z, room = 0) { const p = this.yards.length ? this.at(x, z) : null; if (!p) return false; const [a, b] = own(p, x, z); if (onPath(p, a, b, room)) return true; const G = GRAVE, i = Math.floor(a / G.ROW), j = Math.floor(b / G.NEXT); for (let k = i - 1; k <= i + 1; k++) for (let l = j - 1; l <= j + 1; l++) { const g = graveAt(p, this.S, k, l); if (g && Math.hypot(g.x - x, g.z - z) < 0.75 + room) return true; } return false; }
  darks(x, z, r) { return this.dark.filter((d) => Math.hypot(d.x - x, d.z - z) < r); }
  update(x, z) { const snow = !!this.o.snow(); if (!this.yards.length || this.work || this.here && Math.hypot(x - this.here[0], z - this.here[1]) < GRAVE.MOVE && this.snowy === snow && !(this.wait && performance.now() > this.wait)) return; this.here = [x, z]; this.wait = 0; this.work = this.make(x, z, snow); }
  tick() { if (this.work && this.work.next().done) this.work = null; }
  *make(x, z, snow) {
    this.snowy = snow; const R = GRAVE.R[this.q], near = GRAVE.NEAR[this.q], M = mesh(), S = this.S, stones = new Map(), dark = [], { ground, free } = this.o; let all = true, t0 = performance.now(); const over = () => performance.now() - t0 > 0.6;
    for (const p of this.yards) {
      if (Math.hypot(p.c[0] - x, p.c[1] - z) - Math.hypot(p.hl, p.hw) > R) continue; const W = (p.wall ||= planWall(p)), L = [], T = []; yield; t0 = performance.now(); eachGrave(p, S, x, z, R, (g) => L.push(g)); if (!snow) eachPath(p, x, z, Math.min(R, 90), (...a) => T.push(a));
      for (const g of L) { if (over()) { yield; t0 = performance.now(); } if (!free(g.x, g.z, 0.9)) continue; const y = ground(g.x, g.z); const yx = ground(g.x + 0.8, g.z), yz = ground(g.x, g.z + 0.8); if (y == null || yx == null || yz == null) { all = false; continue; } g.fall = [(yx - y) / 0.8, (yz - y) / 0.8]; const d = Math.hypot(g.x - x, g.z - z); buildGrave(M, p, S, g, y, d < near, snow); if (g.kind !== 'plaque') { keep(stones, [g.x - p.v[0] * 0.2, g.z - p.v[1] * 0.2, g.x + p.v[0] * 0.2, g.z + p.v[1] * 0.2], 0.16, 'a gravestone', g.h); if (d < 45) dark.push({ x: g.x, z: g.z, up: 0, dark: [g.kind === 'iron' ? 0.2 : 0.36, g.h * 0.5] }); } }
      for (const s of W.walls) { if (over()) { yield; t0 = performance.now(); } const mx = (s[0] + s[2]) / 2, mz = (s[1] + s[3]) / 2, d = Math.hypot(mx - x, mz - z); if (d > R || !free(mx, mz, 1.3)) continue; const ya = ground(s[0], s[1]), yb = ground(s[2], s[3]); if (ya == null || yb == null) { all = false; continue; } buildFence(M, S, p.id, s, ya, yb, d < near); keep(stones, s, S.wall[2] / 2, S.wall[0] === 'iron' ? 'a fence' : 'a wall', S.wall[1]); }
      if (W.gate) { const [A, B] = W.gate.at; if (Math.hypot(A[0] - x, A[1] - z) < R && free(...A, 0.5) && free(...B, 0.5)) { if (!buildGate(M, S, p.id, W.gate.at, ground)) all = false; else for (const q of [A, B]) keep(stones, [q[0] - 0.05, q[1], q[0] + 0.05, q[1]], 0.26, 'a gatepost', 1.6); } }
      for (const [a0, a1, b0, b1] of T) { if (over()) { yield; t0 = performance.now(); } const Q = [[a0, b0], [a1, b0], [a1, b1], [a0, b1]].map(([a, b]) => spot(p, a, b)), m = spot(p, (a0 + a1) / 2, (b0 + b1) / 2); if (Q.some((q) => !inRing(p.ring, ...q)) || !free(...m, 0.6)) continue; const Y = Q.map((q) => ground(...q)); if (Y.some((v) => v == null)) { all = false; continue; } face(M, Q.map((q, i) => [q[0], Y[i] + 0.045, q[1]]), [0, 1, 0], { colour: '#a39a8a', coat: COAT.GRAVEL }, piece); }
    }
    yield; const old = this.mesh; this.mesh = null; this.stones = stones; this.dark = dark; this.turn = (this.turn || 0) + 1;
    if (M.pos.length) { const geo = facadeGeometry(M); yield; const m = this.mesh = new THREE.Mesh(geo, this.o.mat); m.name = 'graves'; m.matrixAutoUpdate = false; m.receiveShadow = m.castShadow = true; this.root.add(m); }
    if (old) { this.root.remove(old); old.geometry.dispose(); } if (!all) this.wait = performance.now() + 1500;   // (ground still coming in)
  }
  // what a rider at (x, y, z) has run into
  hit(x, y, z) { return struck(this.stones, this.o.ground, x, y, z); }
  dispose() { if (this.mesh) { this.root.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh = null; } this.yards = []; this.work = null; this.stones.clear(); this.cells.clear(); this.dark = []; }
}
