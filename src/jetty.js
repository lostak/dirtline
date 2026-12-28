// Jetties: where the map has a pier in a lake or by the sea it stands in the water on its posts, planks laid across, from the land out to where the map
// ends it, and boats are moored along it. A jetty is a deck like the other woodwork (src/ladders.js, src/bridges.js), so you can ride out on it, and
// off its end. Which there are and what lies where goes by the map alone: every rider has the same. The planning is pure (tested).
// Fetched once the map turns out to have one (src/world.js).
import * as THREE from '../vendor/three.module.min.js';
import { pxToLat, pxToLon } from './geo.js';
import { clipLine } from './water.js';
import { lay, deckAlong } from './ladders.js';
import { lot } from './house-style.js';
import { Shape, TINT } from './lifts.js';
import { wettenAs } from './rain.js';
import { sent } from './sent.js';

export const JETTY = {
  HALF: [0.9, 1.2], LONG: 60, WIDE: [0.6, 3.2],   // m from its middle to its edge where the map draws a line: one so long is wider; narrowest and widest the map's own outline makes one
  HIGH: { lake: 0.42, ocean: 1 },                 // m its boards lie over the water
  LEAST: 4, WET: 0.3, FILL: 0.7,                  // m: shorter ones are left out; the share of it that is over water at least; how much of its box an outline fills that is taken for a jetty
  DOWN: 0.6,                                        // the steepest its boards go down from land that stands in the sea
  REACH: 9, ASHORE: 1.4, BANK: 0.12,              // m it is looked past its end for the shore; m it goes on from there; m of land over the water that count as ashore
  RAMP: [1, 2.6], BEND: 0.6,                      // m its way down to the land is long, and so many times its height more; rad: a sharper corner is two decks
  BEAM: 4, EVERY: 3.2,                            // m: how long the beams under it are, and from post to post (a harbour has kilometres of them)
  POSTS: 0.5, ALONG: 0.7, SINK: 0.06,             // m its posts stand up over the boards; rad: how much two may differ in direction and be the same one
};
export const BOATS = {
  SLOT: 5.6, ODDS: 0.5, FROM: 4.5,                // m along a jetty for a boat, how many places are taken, m from the shore to the first
  GAP: 0.32, SAIL: 0.3, ROOM: [9, 0.35],          // m between boat and boards; share that have a mast; those only on jetties longer than so many times a row boat's place .. m of water it needs
  R: { low: 170, medium: 300, high: 450 }, MAX: 96, MOVE: 25, NEAR: 60,   // NEAR: m, beyond which one has fewer faces
  KINDS: { row: { long: 4.1, half: 0.72, high: 0.75, name: 'a boat' }, sail: { long: 5.6, half: 0.95, high: 1.1, name: 'a sailing boat' } },
  PAINT: ['#e9e6dc', '#e9e6dc', '#2f5d7c', '#8c2f2a', '#3f6b4f', '#d8b04a', '#27384a', '#a9c4c9'],
};
const J = JETTY, dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// The piers of one map tile: lines { pts }, and the ones it draws with an outline { ring }
export function piersFromTile(layers, z, tx, ty, frame) {
  const L = layers.transportation, out = []; if (!L) return out;
  const E = L.extent, loc = (p) => { const l = frame.toLocal(pxToLat((ty + p[1] / E) * 256, z), pxToLon((tx + p[0] / E) * 256, z)); return [l.x, l.z]; };
  for (const f of L.features) {
    if (f.tags.class !== 'pier') continue;
    if (f.type === 2) for (const g of f.geom) for (const run of clipLine(g, E)) out.push({ pts: run.map(loc) });
    // (one an outline of which crosses the tile's edge is left to the lines)
    if (f.type === 3) for (const g of f.geom) if (g.every((p) => p[0] >= 0 && p[1] >= 0 && p[0] <= E && p[1] <= E)) out.push({ ring: g.map(loc) });
  }
  return out;
}
// an outline as the line down its middle, and how wide it is: null where it is no plain rectangle
export function middleOf(ring) {
  const P = dist(ring[0], ring[ring.length - 1]) < 0.01 ? ring.slice(0, -1) : ring; if (P.length < 3) return null;
  let area = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; area += (a[0] * b[1] - b[0] * a[1]) / 2; } let best = null;
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length], l = dist(a, b); if (l < 0.3) continue; const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; let s0 = Infinity, s1 = -Infinity, t0 = Infinity, t1 = -Infinity;
    for (const p of P) { const s = p[0] * u[0] + p[1] * u[1], t = p[1] * u[0] - p[0] * u[1]; s0 = Math.min(s0, s); s1 = Math.max(s1, s); t0 = Math.min(t0, t); t1 = Math.max(t1, t); }
    const box = (s1 - s0) * (t1 - t0); if (!best || box < best.box) best = { box, u, s0, s1, t0, t1 };
  }
  if (!best || Math.abs(area) < best.box * J.FILL) return null; let { u, s0, s1, t0, t1 } = best; if (t1 - t0 > s1 - s0) { [u, s0, s1, t0, t1] = [[-u[1], u[0]], t0, t1, -s1, -s0]; }
  const m = (t0 + t1) / 2, at = (s) => [u[0] * s - u[1] * m, u[1] * s + u[0] * m]; return { pts: [at(s0), at(s1)], hw: Math.max(J.WIDE[0], Math.min(J.WIDE[1], (t1 - t0) / 2)) };
}
// how far (x, z) is off a line of points
export function offLine(pts, x, z) { let d = Infinity; for (let i = 1; i < pts.length; i++) { const [ax, az] = pts[i - 1], dx = pts[i][0] - ax, dz = pts[i][1] - az, l = dx * dx + dz * dz, t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)) : 0; d = Math.min(d, Math.hypot(ax + dx * t - x, az + dz * t - z)); } return d; }
const middle = (p) => { const L = p.reduce((s, q, i) => (i ? s + dist(p[i - 1], q) : 0), 0); let s = L / 2; for (let i = 1; i < p.length; i++) { const l = dist(p[i - 1], p[i]); if (s <= l) return [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * s / l, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * s / l]; s -= l; } return p[0]; };
const heading = (p) => Math.atan2(p[p.length - 1][1] - p[0][1], p[p.length - 1][0] - p[0][0]);
const apart = (a, b) => { const d = Math.abs(Math.sin(a - b)); return Math.asin(Math.min(1, d)); };   // (of two lines: neither has a front)

// What the map has -> decks for src/bridges.js. water(x, z) -> the lake or sea there (its polygon: cls, level) or null; built: what is there already: (x, z) -> bool
export function planJetties(got, water, built = () => false) {
  const lines = [];
  for (const g of got) { const m = g.ring ? middleOf(g.ring) : null; if (g.ring && !m) continue; lines.push(m ? { ...m, drawn: true } : { pts: g.pts, hw: 0 }); }
  // the map has many of them twice, as a line and as an outline, or in two tiles: one of each, the longest; an outline tells how wide it is
  const len = (l) => l.pts.reduce((s, q, i) => (i ? s + dist(l.pts[i - 1], q) : 0), 0); for (const l of lines) l.len = len(l); lines.sort((a, b) => b.len - a.len || a.pts[0][0] - b.pts[0][0]); const some = [];
  for (const l of lines) {
    const m = middle(l.pts), same = some.find((o) => offLine(o.pts, ...m) < Math.max(o.hw, l.hw, 0.9) + 0.3 && apart(heading(o.pts), heading(l.pts)) < J.ALONG && offLine(o.pts, ...l.pts[0]) < 2.5 && offLine(o.pts, ...l.pts[l.pts.length - 1]) < 2.5);
    if (same) { if (l.drawn && !same.drawn && l.len > same.len * 0.5) { same.hw = l.hw; same.drawn = true; } continue; } if (l.len >= J.LEAST) some.push(l);
  }
  const runs = [];
  for (const l of some) {
    const hw = l.hw || J.HALF[+(l.len > J.LONG)]; let run = [l.pts[0]]; const cut = [];
    for (let i = 1; i < l.pts.length; i++) {
      if (dist(l.pts[i], run[run.length - 1]) < 0.05) continue; run.push(l.pts[i]); const n = l.pts[i + 1]; if (!n || run.length < 2) continue;
      const a = run[run.length - 2], b = l.pts[i], t = Math.atan2(n[1] - b[1], n[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]); if (Math.abs(Math.atan2(Math.sin(t), Math.cos(t))) > J.BEND) { cut.push(run); run = [b]; }
    }
    cut.push(run); cut.forEach((pts, i) => { if (pts.length > 1) runs.push({ pts, hw, open: [i > 0, i < cut.length - 1] }); });
  }
  const out = [];
  for (const r of runs) {
    const P = r.pts.map(([x, z]) => ({ x, z })); let s = 0; for (const p of P) { const q = P[P.indexOf(p) - 1]; if (q) s += Math.hypot(p.x - q.x, p.z - q.z); p.s = s; } if (s < 1) continue;
    const path0 = lay(P, 0, s, s); let wet = 0, of = null; for (const p of path0) { const w = water(p.x, p.z); if (w) { wet++; of ||= w; } } if (!of || wet / path0.length < J.WET || built(path0[path0.length >> 1].x, path0[path0.length >> 1].z)) continue;
    // either end: ashore, or how far past it the shore is; one that ends at another jetty stops there
    const end = [0, 1].map((k) => {
      const p = path0[k ? path0.length - 1 : 0], d = k ? 1 : -1; if (r.open[k]) return { more: r.hw, land: false }; if (runs.some((o) => o !== r && offLine(o.pts, p.x, p.z) < o.hw + 1.2)) return { more: 0, land: false };
      if (!water(p.x, p.z)) return { more: 0.4, land: true }; for (let q = 0.5; q <= J.REACH; q += 0.5) if (!water(p.x + p.dx * d * q, p.z + p.dz * d * q)) return { more: q + J.ASHORE, land: true, far: q }; return { more: 0, land: false };
    });
    // (a jetty across a narrow arm: only the nearer shore is its own)
    if (end[0].land && end[1].land && (end[0].far || 0) + (end[1].far || 0) > 0) { const k = (end[0].far || 0) > (end[1].far || 0) ? 0 : 1; end[k] = { more: 0, land: false }; }
    const path = lay(P, -end[0].more, s + end[1].more, s), high = J.HIGH[of.cls === 'ocean' ? 'ocean' : 'lake'], ramp = J.RAMP[0] + J.RAMP[1] * high;
    out.push(deckAlong(path, { hw: r.hw, high, ramp, trail: null, jetty: true, land: end.map((e) => e.land), of, wet: path.map((p) => !!water(p.x, p.z)), posts: J.POSTS, beam: J.BEAM, every: J.EVERY, settle, id: (Math.round(path0[0].x * 3) * 73856093 ^ Math.round(path0[0].z * 3) * 19349663) >>> 0 }));
  }
  return out;
}
// How high its boards lie: level over the water, down to the land where it comes ashore. base(x, z) -> m or null; false while something isn't in yet
export function settle(b, base, lift = 0.06) {
  if (b.of.level == null) return false; const P = b.path, n = P.length, D = b.of.level + lift + b.high, y = new Float64Array(n), up = b.up = new Float64Array(n); let dug = false;
  for (let i = 0; i < n; i++) {
    const p = P[i], g = base(p.x, p.z); if (g == null) return false; let top = g; for (const s of [-1, 1]) { const v = base(p.x - p.dz * b.hw * s, p.z + p.dx * b.hw * s); if (v == null) return false; top = Math.max(top, v); }
    let near = 1; if (b.land[0]) near = Math.min(near, p.s / b.ramp); if (b.land[1]) near = Math.min(near, (b.L - p.s) / b.ramp); near = Math.max(0, near); near = near * near * (3 - 2 * near);
    // (over the water it stays level. By the sea the height data can have land where the map has water: there the boards lie on it)
    if (b.wet[i] && top > D - 0.08) dug = true;
    y[i] = b.wet[i] ? Math.max(D, top + 0.08) : g + (Math.max(D, top + 0.08) - g) * near - J.SINK * (1 - near);
  }
  // where the water begins the boards don't drop: they come down to the land over the ramp's length
  for (const k of [0, 1]) if (b.land[k]) { const at = (i) => (k ? n - 1 - i : i); let i = 0; while (i < n && !b.wet[at(i)]) i++; if (i > 0 && i < n) for (let q = i - 1; q > 0; q--) y[at(q)] = Math.max(y[at(q)], y[at(q + 1)] - 0.45 * Math.abs(P[at(q)].s - P[at(q + 1)].s)); }
  // and from there they go down to the level ones as a ramp you can ride, not a step
  if (dug) for (const k of [0, 1]) for (let q = 1; q < n; q++) { const i = k ? n - 1 - q : q, j = k ? i + 1 : i - 1; if (b.wet[i]) y[i] = Math.max(y[i], y[j] - J.DOWN * Math.abs(P[i].s - P[j].s)); }
  for (let i = 0; i < n; i++) up[i] = (y[Math.min(n - 1, i + 1)] - y[Math.max(0, i - 1)]) / (P[Math.min(n - 1, i + 1)].s - P[Math.max(0, i - 1)].s || 1);
  b.y = y; b.ya = y[0]; b.yb = y[n - 1]; b.arch = 0; return true;
}

// The boats at these jetties: [{ kind, x, z, dx, dz, tint, of, id }]
export function planBoats(jetties, water) {
  const out = [], B = BOATS;
  for (const b of jetties) {
    const n = Math.floor((b.L - B.FROM - 0.5) / B.SLOT); if (n < 1) continue; const from = b.land[1] && !b.land[0] ? 1 : 0;
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
      const c = i * 2 + (s > 0 ? 1 : 0); if (lot(b.id, 3 + c * 5) > B.ODDS) continue; const kind = n * B.SLOT > B.ROOM[0] && lot(b.id, 4 + c * 5) < B.SAIL ? 'sail' : 'row', K = B.KINDS[kind], a = B.FROM + (i + 0.5) * B.SLOT, at = from ? b.L - a : a;
      let k = 0; while (k + 2 < b.path.length && b.path[k + 1].s < at) k++; const p = b.path[k], q = b.path[k + 1], t = (at - p.s) / (q.s - p.s), off = s * (b.hw + B.GAP + K.half), x = p.x + (q.x - p.x) * t - p.dz * off, z = p.z + (q.z - p.z) * t + p.dx * off, turn = lot(b.id, 5 + c * 5) < 0.5 ? 1 : -1;
      // afloat from bow to stern, with room round it, and nowhere another jetty or its boats are
      if ([[1, 0], [-1, 0], [0, 1], [0, -1], [0, 0]].some(([u, v]) => water(x + p.dx * u * K.long * 0.6 - p.dz * v * K.half * 1.6, z + p.dz * u * K.long * 0.6 + p.dx * v * K.half * 1.6) !== b.of && !water(x + p.dx * u * K.long * 0.6 - p.dz * v * K.half * 1.6, z + p.dz * u * K.long * 0.6 + p.dx * v * K.half * 1.6))) continue;
      if (jetties.some((o) => o !== b && offLine(o.path.map((e) => [e.x, e.z]), x, z) < o.hw + K.long * 0.62) || out.some((o) => Math.hypot(o.x - x, o.z - z) < (K.long + B.KINDS[o.kind].long) / 2 && o.jetty !== b) || out.some((o) => Math.hypot(o.x - x, o.z - z) < K.half + B.KINDS[o.kind].half + 0.2)) continue;
      out.push({ kind, x, z, dx: p.dx * turn, dz: p.dz * turn, tint: B.PAINT[Math.floor(lot(b.id, 6 + c * 5) * B.PAINT.length)], of: b.of, jetty: b, id: (b.id + c * 7919) >>> 0 });
    }
  }
  return out;
}

// A hull: rounded from keel to rail, planked inside. 0 is the water; its floor lies over that, or the lake would stand in it
const WOOD = '#8a6440', PALE = '#b08a5c', DARK = '#4a3524', SAIL = '#dcd8cc', ALU = '#c4c8cb';
export function boatShape(kind, far = false) {
  const K = BOATS.KINDS[kind], S = new Shape(), H = K.long / 2, N = far ? 5 : 10, sail = kind === 'sail', tip = sail ? 0.12 : 0.3;
  // t: 0 stern .. 1 bow -> half its width there, the keel, the rail
  const wide = (t) => K.half * (t < 0.45 ? 0.74 + 0.26 * Math.sin(t / 0.45 * Math.PI / 2) : Math.pow(Math.max(0, 1 - ((t - 0.45) / 0.55) ** 2.3), 0.8)), keel = (t) => -0.16 + 0.42 * Math.max(0, (t - 0.72) / 0.28) ** 2, rail = (t) => (sail ? 0.52 : 0.36) + tip * Math.max(0, (t - 0.35) / 0.65) ** 1.7;
  const ring = (t, f, lift) => { const w = wide(t) * f, k = keel(t) + lift, h = rail(t), z = -H + t * K.long; return [[0, k, z], [w * 0.62, k + (h - k) * 0.16, z], [w * 0.93, k + (h - k) * 0.55, z], [w, h, z]]; };
  const skin = (R, col, inner) => { for (let i = 0; i < N; i++) for (let j = 0; j < 3; j++) for (const s of [1, -1]) { const A = R[i][j], B = R[i + 1][j], C = R[i + 1][j + 1], D = R[i][j + 1], q = [A, B, C, D].map(([x, y, z]) => [x * s, y, z]); if ((s > 0) !== inner) q.reverse(); S.quad(...q, j === 2 && !inner ? TINT : col(j)); } };
  const T = Array.from({ length: N + 1 }, (_, i) => i / N), O = T.map((t) => ring(t, 1, 0)), I = T.map((t) => { const r = ring(Math.min(t, 0.985), 0.93, 0.03); for (const p of r) p[1] = Math.max(p[1], 0.07); return r; });
  skin(O, (j) => (j ? TINT : DARK), false);
  // the stern, and the rail all round
  const a = O[0]; for (const s of [1, -1]) for (let j = 0; j < 3; j++) { const q = [[0, a[j][1], -H], [a[j][0] * s, a[j][1], -H], [a[j + 1][0] * s, a[j + 1][1], -H], [0, a[j + 1][1], -H]]; if (s > 0) q.reverse(); S.quad(...q, TINT); }
  for (let i = 0; i < N; i++) for (const s of [1, -1]) { const [A, B, C, D] = [O[i][3], O[i + 1][3], I[i + 1][3], I[i][3]].map(([x, y, z]) => [x * s, y + 0.012, z]); if (s > 0) S.quad(D, C, B, A, PALE); else S.quad(A, B, C, D, PALE); }
  if (far) {
    // one floor from rail to rail, and the mast
    const F = sail ? O.map((r) => [r[3][0], r[3][1] - 0.02, r[3][2]]) : I.map((r) => [r[1][0], Math.max(0.09, r[1][1]), r[1][2]]); for (let i = 0; i < N; i++) S.quad([-F[i][0], F[i][1], F[i][2]], [-F[i + 1][0], F[i + 1][1], F[i + 1][2]], F[i + 1], F[i], sail ? PALE : WOOD);
    if (sail) { S.tube([0, 0.5, 0.6], [0, 7.1, 0.6], 0.055, 0.035, 3, ALU).tube([0, 1.5, 0.5], [0, 1.44, -2], 0.1, 0.08, 3, TINT).box(0, 0.65, 0.87, 0.42, 0.15, 0.55, SAIL); } else { for (const s of [1, -1]) for (let i = 0; i < N; i++) { const [A, B, C, D] = [I[i][1], I[i + 1][1], I[i + 1][3], I[i][3]].map(([x, y, z]) => [x * s, y, z]); if (s > 0) S.quad(D, C, B, A, WOOD); else S.quad(A, B, C, D, WOOD); } }
    return S;
  }
  if (!sail) {
    skin(I, () => WOOD, true); S.box(0, 0.075, -0.2, K.half * 0.5, 0.012, H * 0.62, DARK); { const w = wide(0) * 0.93; S.quad([-w, 0.07, -H + 0.02], [w, 0.07, -H + 0.02], [w, rail(0), -H + 0.02], [-w, rail(0), -H + 0.02], WOOD); }
    for (const [z, d] of [[-H + 0.32, 0.2], [-0.25, 0.13], [0.95, 0.13]]) S.box(0, 0.27, z, wide((z + H) / K.long) * 0.9, 0.018, d, PALE);
    for (const s of [1, -1]) { S.tube([s * 0.24, 0.31, -1.35], [s * 0.3, 0.4, 0.85], 0.022, 0.022, 5, PALE); S.box(s * 0.31, 0.42, 1.1, 0.06, 0.012, 0.28, PALE); }   // the oars, shipped
  } else {
    // a deck, the cockpit in it, the mast with its boom and the sail furled along it
    for (let i = 0; i < N; i++) { const [A, B] = [O[i][3], O[i + 1][3]], y = (p) => p[1] - 0.02, well = i >= 1 && i < 5 ? 0.5 : 0; for (const s of [1, -1]) { const q = [[well * s, y(A), A[2]], [Math.max(well, A[0]) * s, y(A), A[2]], [Math.max(well, B[0]) * s, y(B), B[2]], [well * s, y(B), B[2]]]; if (s > 0) q.reverse(); S.quad(...q, PALE); } }
    const z0 = O[1][3][2], z1 = O[5][3][2], c = (z0 + z1) / 2, h = (z1 - z0) / 2, top = O[3][3][1] - 0.02; S.quad([-0.5, 0.12, z1], [0.5, 0.12, z1], [0.5, 0.12, z0], [-0.5, 0.12, z0], WOOD);
    for (const s of [1, -1]) { const q = [[s * 0.5, 0.12, z0], [s * 0.5, 0.12, z1], [s * 0.5, top, z1], [s * 0.5, top, z0]]; if (s < 0) q.reverse(); S.quad(...q, SAIL); S.box(s * 0.36, 0.34, c, 0.13, 0.02, h, PALE); }
    S.quad([-0.5, 0.12, z0], [0.5, 0.12, z0], [0.5, top, z0], [-0.5, top, z0], SAIL); S.quad([0.5, 0.12, z1], [-0.5, 0.12, z1], [-0.5, top, z1], [0.5, top, z1], SAIL); S.box(0, top + 0.13, z1 + 0.62, 0.42, 0.15, 0.55, SAIL);
    const m = z1 + 0.35; S.tube([0, top, m], [0, 7.1, m], 0.055, 0.035, 6, ALU); S.tube([0, 1.42, m], [0, 1.36, m - 2.6], 0.035, 0.035, 5, ALU); S.tube([0, 1.53, m - 0.1], [0, 1.47, m - 2.5], 0.1, 0.07, 6, TINT); for (const s of [1, -1]) S.tube([0, 4.6, m], [s * 0.5, 4.55, m], 0.018, 0.018, 4, ALU);
    S.box(0, 0.5, -H + 0.3, 0.02, 0.02, 0.35, WOOD); S.box(0, 0.12, -H - 0.05, 0.02, 0.36, 0.09, PALE);
  }
  return S;
}
export const boatTime = { value: 0 };
export function boatMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uBob = boatTime; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float tinted; uniform float uBob;').replace('#include <color_vertex>', 'vColor = vec4(mix(color, instanceColor.rgb, tinted), 1.0);')
      // she lies on the water, not in the ground: up and down a little, and from side to side, each in her own time
      .replace('#include <begin_vertex>', 'vec3 transformed = position; { float p = instanceMatrix[3].x * 1.7 + instanceMatrix[3].z * 0.9, r = 0.028 * sin(uBob * 1.1 + p) + 0.012 * sin(uBob * 1.9 + p * 2.0), n = 0.012 * sin(uBob * 0.8 + p * 1.3); transformed.xy = vec2(transformed.x - r * transformed.y, transformed.y + r * transformed.x); transformed.y += n * transformed.z + 0.02 * sin(uBob * 0.9 + p * 0.7); }');
  };
  m.customProgramCacheKey = () => 'dl-boat-1'; return wettenAs(m, 'roof');
}
const M4 = new THREE.Matrix4(), COL = new THREE.Color();
export class Boats {
  // o: { water(x, z), ground(x, z) -> m or null, ice() -> are the lakes frozen: nobody leaves a boat in those }
  constructor(root, o) { this.root = root; this.o = o; this.list = []; this.sets = {}; this.q = 'low'; this.here = null; this.wait = 0; this.out = []; }
  setQuality(name) { const q = BOATS.R[name] ? name : 'low'; if (q !== this.q) { this.q = q; this.here = null; } }
  set(jetties) { this.jetties = jetties; this.list = planBoats(jetties, this.o.water); this.here = null; }
  update(x, z, t) {
    boatTime.value = t % 3600; const ice = !!this.o.ice(); if (!this.list.length || this.here && Math.hypot(x - this.here[0], z - this.here[1]) < BOATS.MOVE && this.iced === ice && !(this.wait && performance.now() > this.wait)) return; this.here = [x, z]; this.iced = ice; this.wait = 0;
    const R = BOATS.R[this.q] + BOATS.MOVE, near = []; for (const b of this.list) { const d = Math.hypot(b.x - x, b.z - z); if (d > R || ice && b.of.cls !== 'ocean') continue; if (b.of.level == null) { this.wait = performance.now() + 1500; continue; } const g = this.o.ground(b.x, b.z); if (g == null) { this.wait = performance.now() + 1500; continue; } if (g < b.of.level - BOATS.ROOM[1]) near.push([d, b]); }
    near.sort((p, q) => p[0] - q[0]); this.out = near.map((p) => p[1]); const n = {};
    for (const b of this.out) {
      const far = Math.hypot(b.x - x, b.z - z) > BOATS.NEAR, kind = far ? b.kind + ':far' : b.kind; let s = this.sets[kind]; if (!s) { const im = new THREE.InstancedMesh(boatShape(b.kind, far).geometry(), this.mat ||= boatMaterial(), BOATS.MAX); im.name = 'boats'; im.frustumCulled = false; im.castShadow = im.receiveShadow = true; im.count = 0; im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(BOATS.MAX * 3), 3); this.root.add(im); s = this.sets[kind] = im; }
      const i = n[kind] || 0; if (i >= BOATS.MAX) continue; n[kind] = i + 1; M4.set(b.dz, 0, b.dx, b.x, 0, 1, 0, b.of.level + 0.06, -b.dx, 0, b.dz, b.z, 0, 0, 0, 1); s.setMatrixAt(i, M4); s.setColorAt(i, COL.set(b.tint));
    }
    for (const [k, s] of Object.entries(this.sets)) { s.count = n[k] || 0; s.visible = s.count > 0; sent(s.count, s.instanceMatrix, s.instanceColor); }
  }
  // what a rider at (x, y, z) has run into
  hit(x, y, z) { for (const b of this.out) { const dx = x - b.x, dz = z - b.z; if (dx * dx + dz * dz > 12) continue; const K = BOATS.KINDS[b.kind], a = Math.abs(dx * b.dx + dz * b.dz), c = Math.abs(dz * b.dx - dx * b.dz); if (a < K.long / 2 && c < K.half && y < b.of.level + K.high && y > b.of.level - 1) return K.name; } return null; }
  dispose() { for (const s of Object.values(this.sets)) { this.root.remove(s); s.geometry.dispose(); s.dispose(); } if (this.mat) this.mat.dispose(); this.sets = {}; this.list = []; this.out = []; }
}
