// What stands beside a road besides its lamps and poles (src/street.js): a steel rail where the ground falls away, boards with arrows round a
// tight bend, the speed limit where a village begins, posts with reflectors along the open road; between the houses benches with a bin,
// tubs of flowers against the fronts, hydrants and letter boxes in the countries that have them on the street. Each region has its own.
// Laid out by the road and the ground alone, so every game puts up the same ones, and solid where the real thing is.
// planRoadside is pure (tested); Roadside puts all that is near you into one mesh, a little a frame.
import * as THREE from '../vendor/three.module.min.js';
import { wettenAs } from './rain.js';
import { grained } from './woodgrain.js';
import { castNear, ballOf } from './nearcast.js';
import { lot } from './house-style.js';
import { Shape } from './lifts.js';

export const SIDE = {
  CLASSES: new Set(['primary', 'secondary', 'tertiary', 'minor']),
  RAIL: { L: 4, OFF: 0.75, DROP: 1.7, AT: 6, DEEP: 2.9, FAR: 11, QUIET: 1.25, RUN: 4, H: 0.74 },   // m a length of it; from the road's edge; it stands where the ground is this much lower so far on, or so much further on (a small road asks for so many times that); lengths of the shortest; how high
  BEND: { LOOK: 11, TURN: 0.95, OFF: 1.45, GAP: 30 },       // m each way over which the turn is measured, radians that ask for a board, m from the edge, m to the next bend
  POST: { EVERY: 40, OFF: 0.95 }, LIMIT: { OFF: 0.55, IN: 5, OUT: 30 },
  HYDRANT: { EVERY: 95, OFF: 0.5, SHARE: 0.7 }, BOX: { EVERY: 29, OFF: 0.65, SHARE: 0.5 }, BENCH: { EVERY: 44, OFF: 2.25, SHARE: 0.55 }, TUB: { EVERY: 8.5, SHARE: 0.5, FAR: 7.5 },
  LEVEL: 0.5,                  // the most the ground may rise from corner to corner, of half the width
  R: { low: 95, medium: 170, high: 270 }, MOVE: 45,
};
const AMERICA = new Set(['west', 'east', 'desert']), EUROPE = new Set(['alps', 'riviera', 'sauerland', 'nordic']);
// What stands along one road r (a piece as layRoads makes them) -> [{ kind, x, z, dx, dz: which way it looks, to: [x, z] where a rail's length ends }].
// at: { yard(x, z) -> 0..2, town(x, z) -> 0..2, free(x, z, r, road, s), ground(x, z) -> m, house(x, z), door(x, z) -> is there one, left }
export function planRoadside(r, at, region = 'west') {
  const out = [], P = r.pts, S = [0]; if (r.bridge || !r.paved || r.lot || r.yard || !SIDE.CLASSES.has(r.cls)) return out;
  for (let i = 1; i < P.length; i++) S.push(S[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); const len = S[S.length - 1], s0 = r.s0 || 0, hw = r.w / 2, id = r.id | 0; if (len < 6) return out;
  let i = 1; const on = (s, lat) => { if (S[i - 1] > s) i = 1; while (i < P.length - 1 && S[i] < s) i++; const L = S[i] - S[i - 1] || 1, dx = (P[i][0] - P[i - 1][0]) / L, dz = (P[i][1] - P[i - 1][1]) / L, t = s - S[i - 1]; return { x: P[i - 1][0] + dx * t - dz * lat, z: P[i - 1][1] + dz * t + dx * lat, dx, dz }; };
  const yard = (s) => { const p = on(s, 0); return at.yard(p.x, p.z) || at.yard(p.x - p.dz * (hw + 6), p.z + p.dx * (hw + 6)) || at.yard(p.x + p.dz * (hw + 6), p.z - p.dx * (hw + 6)); };
  // the marks every so many m along the whole road, however it is cut into pieces
  const marks = function* (every, from = 0.5) { for (let k = Math.ceil((s0 + from) / every); k * every < s0 + len - from; k++) yield [k * every - s0, k]; };
  // the rail
  const n = Math.max(1, Math.round(len / SIDE.RAIL.L)), L = len / n, rails = [], ask = r.cls === 'minor' ? SIDE.RAIL.QUIET : 1;
  for (const sd of [1, -1]) {
    const lat = sd * (hw + SIDE.RAIL.OFF), need = [], ok = [];
    for (let k = 0; k < n; k++) {
      const p = on((k + 0.5) * L, 0), G = (d) => at.ground(p.x - p.dz * sd * (hw + d), p.z + p.dx * sd * (hw + d)), a = G(1), b = G(SIDE.RAIL.AT), c = G(SIDE.RAIL.FAR), q = on((k + 0.5) * L, lat);
      need.push(a != null && (a - b > SIDE.RAIL.DROP * ask || a - c > SIDE.RAIL.DEEP * ask)); ok.push(!yard((k + 0.5) * L) && at.free(q.x, q.z, 0.7, r, s0 + (k + 0.5) * L));
    }
    // (a short dip in between keeps it going, a short bit is not worth one)
    const has = need.map((v, k) => ok[k] && (v || (need[k - 1] || need[k - 2]) && (need[k + 1] || need[k + 2])));
    for (let k = 0; k < n;) { if (!has[k]) { k++; continue; } let j = k; while (j < n && has[j]) j++; if (j - k >= SIDE.RAIL.RUN || k === 0 && r.pre || j === n && r.post) for (let e = k; e < j; e++) { const a = on(e * L, lat), b = on((e + 1) * L, lat); if (Math.hypot(b.x - a.x, b.z - a.z) > 0.8) { rails.push([sd, e]); out.push({ kind: e === k && !(k === 0 && r.pre) ? 'rail from' : e === j - 1 && !(j === n && r.post) ? 'rail to' : 'rail', x: a.x, z: a.z, dx: a.dz * sd, dz: -a.dx * sd, to: [b.x, b.z], sd }); } } k = j; }
  }
  const railed = (s, sd) => rails.some(([q, e]) => q === sd && Math.abs((e + 0.5) * L - s) < L);
  // boards round a bend: one for each way you come, on its outer side, looking at you
  { const B = SIDE.BEND, turn = (s) => { const a = on(s - B.LOOK, 0), b = on(s + B.LOOK, 0); return Math.atan2(a.dx * b.dz - a.dz * b.dx, a.dx * b.dx + a.dz * b.dz); }; let last = -99;
    for (let s = B.LOOK + 1; s < len - B.LOOK - 1; s += 2) { const t = turn(s); if (Math.abs(t) < B.TURN || s - last < B.GAP) continue; let m = s; for (let e = s; e < Math.min(s + 14, len - B.LOOK - 1); e += 2) if (Math.abs(turn(e)) > Math.abs(turn(m)) + 1e-6) m = e; last = m; if (yard(m) > 1) continue;
      const sd = t > 0 ? -1 : 1; for (const way of [1, -1]) { const p = on(m + way * 3, sd * (hw + B.OFF)), c = on(m - way * B.LOOK, 0); if (at.free(p.x, p.z, 0.5, r, s0 + m + way * 3)) out.push({ kind: (t > 0) === (way > 0) ? 'bend right' : 'bend left', x: p.x, z: p.z, dx: -c.dx * way, dz: -c.dz * way }); } } }
  // reflectors, both sides, where nobody lives
  for (const [s, k] of marks(SIDE.POST.EVERY)) if (!yard(s)) for (const sd of [1, -1]) { if (AMERICA.has(region) && ((k & 1) || r.cls === 'minor') || railed(s, sd)) continue; const p = on(s, sd * (hw + SIDE.POST.OFF)), way = (sd > 0) !== !!at.left ? -1 : 1; if (at.free(p.x, p.z, 0.4, r, s0 + s)) out.push({ kind: 'post', x: p.x, z: p.z, dx: p.dx * way, dz: p.dz * way }); }
  // where the houses begin: for whoever comes in, on their side
  { const Q = SIDE.LIMIT, W = 6; for (const way of [1, -1]) for (let s = Q.OUT; s < len - Q.IN * 3; s += W) { const e = way > 0 ? s : len - s, y = (d) => yard(Math.max(0, Math.min(len, e + d * way))); if (!y(Q.IN) || !y(Q.IN * 3) || y(-W / 2) || y(-Q.OUT / 2) || y(-Q.OUT + 1)) continue;
    const p = on(e, way * (at.left ? -1 : 1) * (hw + Q.OFF)); if (at.free(p.x, p.z, 0.4, r, s0 + e)) out.push({ kind: 'limit', x: p.x, z: p.z, dx: -p.dx * way, dz: -p.dz * way }); break; } }
  // (a bench stands level, so its ground has to be)
  const level = (p, w) => { const h = [[w, w], [w, -w], [-w, w], [-w, -w]].map(([a, b]) => at.ground(p.x + a, p.z + b)); return Math.max(...h) - Math.min(...h) < SIDE.LEVEL * w; };
  const side = lot(id, 91) < 0.5 ? 1 : -1, put = (kind, s, lat, r1) => { const p = on(s, lat), q = Math.sign(lat); if (at.house(p.x, p.z) || !level(p, r1) || !at.free(p.x, p.z, r1, r, s0 + s) || at.yard(p.x, p.z) < 1) return false; out.push({ kind, x: p.x, z: p.z, dx: p.dz * q, dz: -p.dx * q }); return true; };   // (looking at the road)
  if (AMERICA.has(region)) for (const [s, k] of marks(SIDE.HYDRANT.EVERY, 3)) if (lot(id + k * 7, 92) < SIDE.HYDRANT.SHARE) put('hydrant', s, side * (hw + SIDE.HYDRANT.OFF), 0.4);
  if (AMERICA.has(region) || region === 'south') for (const [s, k] of marks(SIDE.BOX.EVERY, 3)) { const p = on(s, 0); if (lot(id + k * 11, 93) < SIDE.BOX.SHARE && !at.town(p.x, p.z) && r.cls === 'minor') put('letters', s, -side * (hw + SIDE.BOX.OFF), 0.4); }
  for (const [s, k] of marks(SIDE.BENCH.EVERY, 4)) { const p = on(s, 0); if (!at.town(p.x, p.z) || lot(id + k * 13, 94) > SIDE.BENCH.SHARE) continue; const sd = lot(id + k * 13, 95) < 0.5 ? 1 : -1, lat = sd * (hw + SIDE.BENCH.OFF); if (put('bench', s, lat, 0.8) && lot(id + k * 13, 96) < 0.6 && s + 1.5 < len) put('bin', s + 1.45, lat, 0.4); }
  // flowers against the fronts, in the middle of the town
  for (const [s, k] of marks(SIDE.TUB.EVERY, 2)) for (const sd of [1, -1]) {
    const p = on(s, 0); if (at.town(p.x, p.z) < 2 || lot(id + k * 17 + sd, 97) > SIDE.TUB.SHARE) continue;
    for (let d = 1.9; d <= SIDE.TUB.FAR; d += 0.25) { const q = on(s, sd * (hw + d)); if (!at.house(q.x, q.z)) continue; const lat = sd * (hw + d - 0.62), t = on(s, lat); if (d < 2.4 || at.door && at.door(q.x, q.z)) break; if (at.free(t.x, t.z, 0.3, r, s0 + s) && level(t, 0.35)) out.push({ kind: 'tub', x: t.x, z: t.z, dx: t.dz * sd, dz: -t.dx * sd, hue: Math.floor(lot(id + k * 17 + sd, 98) * 4) }); break; }
  }
  return out;
}
// how each stands in the way: [m along it from its middle, m round, m high], none for what gives way
export const SOLID = { rail: [[-1.6, 0.12, 0.8], [-0.8, 0.12, 0.8], [0, 0.12, 0.8], [0.8, 0.12, 0.8], [1.6, 0.12, 0.8]], 'bend right': [[0, 0.1, 2]], 'bend left': [[0, 0.1, 2]], limit: [[0, 0.06, 2.6]], hydrant: [[0, 0.17, 0.8]], letters: [[0, 0.1, 1.3]], bench: [[-0.5, 0.28, 0.75], [0.1, 0.28, 0.75], [0.5, 0.28, 0.75]], bin: [[0, 0.24, 0.95]], tub: [[0, 0.36, 0.6]] };
export const NAMES = { rail: 'a guard rail', 'bend right': 'a road sign', 'bend left': 'a road sign', limit: 'a road sign', hydrant: 'a hydrant', letters: 'a mailbox', bench: 'a bench', bin: 'a bin', tub: 'a flower tub' };
const sort = (t) => (t.to ? 'rail' : t.kind);
export function solids(t) {
  const L = SOLID[sort(t)]; if (!L) return []; if (t.to) { const D = Math.hypot(t.to[0] - t.x, t.to[1] - t.z), ux = (t.to[0] - t.x) / D, uz = (t.to[1] - t.z) / D; return L.map(([a, r, tall]) => ({ x: t.x + ux * (D / 2 + a * D / 4), z: t.z + uz * (D / 2 + a * D / 4), r, tall, what: NAMES.rail })); }
  return L.map(([a, r, tall]) => ({ x: t.x + t.dz * a, z: t.z - t.dx * a, r, tall, what: NAMES[t.kind] }));
}

// ---- the shapes. Each looks along +z and stands at the origin; a rail lies along +x, four metres of it, its road side towards +z ----
const DIGITS = { 0: [[-1, 0.5], [-0.95, 0.85], [0, 1], [0.95, 0.85], [1, 0.5], [1, -0.5], [0.95, -0.85], [0, -1], [-0.95, -0.85], [-1, -0.5], [-1, 0.5]], 2: [[-0.95, 0.55], [-0.7, 0.92], [0, 1], [0.75, 0.9], [0.95, 0.5], [0.7, 0.05], [-0.95, -0.95], [1, -0.95]], 3: [[-0.9, 0.7], [-0.4, 1], [0.5, 0.97], [0.9, 0.55], [0.5, 0.08], [-0.1, 0.05], [0.55, 0], [0.98, -0.5], [0.5, -0.97], [-0.4, -1], [-0.95, -0.65]], 5: [[0.85, 0.97], [-0.75, 0.97], [-0.85, 0.12], [0.2, 0.25], [0.95, -0.1], [0.95, -0.6], [0.4, -1], [-0.4, -1], [-0.95, -0.7]] };
// a number painted on a board at (x, y, z), h high
export function number(S, text, x, y, z, h, col, thick = 0.17) {
  const w = h * 0.3, step = w * 2 + h * 0.22; [...String(text)].forEach((d, k, a) => { const cx = x + (k - (a.length - 1) / 2) * step, L = DIGITS[d], t = h * thick / 2; for (let i = 1; i < L.length; i++) { const p = [cx + L[i - 1][0] * (w - t), y + L[i - 1][1] * (h / 2 - t)], q = [cx + L[i][0] * (w - t), y + L[i][1] * (h / 2 - t)], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, ux = (q[0] - p[0]) / l * t, uy = (q[1] - p[1]) / l * t;
    S.quad([p[0] - ux + uy, p[1] - uy - ux, z], [q[0] + ux + uy, q[1] + uy - ux, z], [q[0] + ux - uy, q[1] + uy + ux, z], [p[0] - ux - uy, p[1] - uy + ux, z], col); } }); return S;
}
const disc = (S, x, y, z, r, col, n = 20, back = false) => { for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2, b = (k + 1) / n * Math.PI * 2, P = [[x, y, z], [x + Math.cos(a) * r, y + Math.sin(a) * r, z], [x + Math.cos(b) * r, y + Math.sin(b) * r, z]]; for (const p of back ? P.reverse() : P) S.v(p, col); } return S; };
const STEEL = '#8d9396', DARK = '#3b4044', PLATE = '#85898c';
export function sideShape(kind, region = 'west', hue = 0) {
  const S = new Shape(kind === 'bench' || kind === 'tub' || kind === 'letters'), us = AMERICA.has(region), q = (x0, x1, y0, y1, z, c) => S.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], c), rusty = us, post = (h, r = 0.03, c = STEEL) => S.tube([0, -0.5, -0.03], [0, h, -0.03], r, r, 7, c, true);
  if (kind.startsWith('rail')) {
    // the beam: a W seen from its end, bent down into the ground where it begins and ends; a post in the middle
    const c = rusty ? '#7d5a45' : '#a3a9ab', lo = rusty ? '#664737' : '#868c8f', prof = [[0.4, 0], [0.45, 0.07], [0.52, 0.07], [0.565, 0.015], [0.61, 0.07], [0.68, 0.07], [SIDE.RAIL.H, 0]], X = kind === 'rail from' ? [[0, -0.72], [2, -0.12], [4, 0]] : kind === 'rail to' ? [[0, 0], [2, -0.12], [4, -0.72]] : [[0, 0], [4, 0]];
    for (let i = 1; i < X.length; i++) for (let k = 1; k < prof.length; k++) { const [xa, da] = X[i - 1], [xb, db] = X[i], [y0, z0] = prof[k - 1], [y1, z1] = prof[k], col = k === 3 || k === 4 ? lo : c, A = [xa, y0 + da, z0], B = [xb, y0 + db, z0], C = [xb, y1 + db, z1], D = [xa, y1 + da, z1]; S.quad(A, B, C, D, col); S.quad(D, C, B, A, lo); }
    const py = kind === 'rail' ? 0.72 : 0.6; if (rusty) S.box(2, (py - 0.6) / 2, -0.11, 0.075, (py + 0.6) / 2, 0.09, '#6d5a49'); else { S.box(2, (py - 0.6) / 2, -0.09, 0.05, (py + 0.6) / 2, 0.012, STEEL); S.box(2, (py - 0.6) / 2, -0.04, 0.012, (py + 0.6) / 2, 0.05, STEEL); }
    return S;
  }
  if (kind.startsWith('bend')) {
    const [bg, fg] = us || region === 'south' ? ['#e6b422', '#1b1c1d'] : region === 'highlands' ? ['#1b1c1d', '#eceeec'] : ['#eceeec', '#b3202a'], sd = kind === 'bend right' ? 1 : -1, tall = us, n = tall ? 1 : 3, w = tall ? 0.3 : 0.72, h = tall ? 0.38 : 0.25, y = tall ? 1.55 : 1.15;
    for (const x of tall ? [0] : [-0.45, 0.45]) S.tube([x, -0.5, -0.05], [x, y + h, -0.05], 0.03, 0.03, 6, STEEL); S.box(0, y, 0, w, h, 0.012, PLATE); q(-w, w, y - h, y + h, 0.014, bg);
    for (let k = 0; k < n; k++) { const cx = (k - (n - 1) / 2) * (w * 2 / n), a = tall ? 0.15 : 0.13, t = tall ? 0.17 : 0.2, H = h * (tall ? 0.8 : 1), P = (u, v) => [cx + sd * u, y + v, 0.018]; for (const v of [1, -1]) { const Q = [P(-a - t / 2, H * v), P(-a + t / 2, H * v), P(a + t / 2, 0), P(a - t / 2, 0)]; S.quad(...(sd * v > 0 ? Q.reverse() : Q), fg); } }
    return S;
  }
  if (kind === 'post') {
    if (us) { S.box(0, 0.35, 0, 0.045, 0.85, 0.008, '#6b4a34'); q(-0.032, 0.032, 1, 1.16, 0.01, '#f2f3ee'); return S; }
    S.box(0, 0.25, 0, 0.055, 0.75, 0.035, '#e6e7e2'); if (region === 'south') { S.box(0, 0.72, 0, 0.057, 0.06, 0.037, '#a62a24'); return S; } S.box(0, 0.72, 0, 0.057, 0.12, 0.037, '#1f2224'); q(-0.022, 0.022, 0.64, 0.8, 0.04, region === 'highlands' ? '#b32a22' : '#f4f1e2'); return S;
  }
  if (kind === 'limit') {
    post(2.45); if (us) { S.box(0, 2.1, 0, 0.23, 0.3, 0.008, PLATE); q(-0.23, 0.23, 1.8, 2.4, 0.01, '#eceeec'); for (const [a, b, c, d] of [[-0.215, 0.215, 2.375, 2.386], [-0.215, 0.215, 1.814, 1.825], [-0.215, -0.204, 1.814, 2.386], [0.204, 0.215, 1.814, 2.386]]) q(a, b, c, d, 0.012, '#1b1c1d'); for (const [w, y] of [[0.115, 2.305], [0.1, 2.22]]) for (let k = 0; k < 5; k++) q(-w + k * w * 0.42, -w + k * w * 0.42 + w * 0.29, y - 0.026, y + 0.026, 0.012, '#1b1c1d'); return number(S, 25, 0, 2, 0.012, 0.25, '#1b1c1d'); }
    disc(S, 0, 2.12, 0.012, 0.3, '#b3202a', 24); disc(S, 0, 2.12, 0.016, 0.225, '#eceeec', 24); disc(S, 0, 2.12, 0, 0.3, PLATE, 24, true); return number(S, region === 'highlands' ? 20 : 50, 0, 2.12, 0.02, 0.21, '#1b1c1d');
  }
  if (kind === 'hydrant') {
    const c = region === 'desert' ? '#c9a227' : region === 'east' ? '#a5261f' : '#b8352a', k = '#d9d6cc'; S.tube([0, -0.2, 0], [0, 0.07, 0], 0.17, 0.17, 10, c, true).tube([0, 0.07, 0], [0, 0.56, 0], 0.105, 0.1, 10, c).tube([0, 0.56, 0], [0, 0.6, 0], 0.145, 0.145, 10, c, true).tube([0, 0.6, 0], [0, 0.72, 0], 0.115, 0.05, 10, k).tube([0, 0.72, 0], [0, 0.78, 0], 0.03, 0.03, 5, k, true);
    S.tube([-0.19, 0.43, 0], [0.19, 0.43, 0], 0.052, 0.052, 8, k, true); return S.tube([0, 0.38, 0], [0, 0.38, 0.19], 0.072, 0.072, 8, k, true);
  }
  if (kind === 'letters') {
    if (region === 'south') { S.box(0, 0.4, 0, 0.045, 0.9, 0.045, '#7a6a58'); S.box(0, 1.1, 0, 0.17, 0.12, 0.2, '#3f5f4c'); q(-0.11, 0.11, 1.13, 1.155, 0.203, '#1b1c1d'); return S; }
    S.box(0, 0.25, 0, 0.05, 0.75, 0.05, '#7d6a55'); S.box(0, 0.98, 0.02, 0.09, 0.025, 0.24, '#7d6a55'); const c = '#3a3f44', n = 7, R = 0.085, P = (k, z) => [Math.cos(k / n * Math.PI) * R, 1.09 + Math.sin(k / n * Math.PI) * R, z]; S.box(0, 1.05, 0.02, R, 0.045, 0.24, c); for (let k = 0; k < n; k++) { S.quad(P(k, -0.22), P(k + 1, -0.22), P(k + 1, 0.26), P(k, 0.26), c); for (const p of [[0, 1.09, 0.26], P(k, 0.26), P(k + 1, 0.26)]) S.v(p, '#4d5358'); for (const p of [P(k + 1, -0.22), P(k, -0.22), [0, 1.09, -0.22]]) S.v(p, c); }
    return S.box(0.095, 1.12, 0.05, 0.006, 0.075, 0.012, '#b3202a').box(0.095, 1.18, 0.02, 0.006, 0.02, 0.04, '#b3202a');
  }
  if (kind === 'bench') {
    const wood = EUROPE.has(region) ? '#8a6238' : '#6f5137', iron = '#2b2f31'; for (let k = 0; k < 4; k++) S.box(0, 0.45, 0.2 - k * 0.115, 0.8, 0.02, 0.05, wood); for (let k = 0; k < 3; k++) S.box(0, 0.6 + k * 0.13, -0.225 - k * 0.028, 0.8, 0.052, 0.018, wood, 0.2);
    for (const x of [-0.62, 0.62]) { S.box(x, 0.05, 0.2, 0.025, 0.4, 0.025, iron).box(x, 0.415, 0.02, 0.025, 0.02, 0.22, iron); S.box(x, 0.45, -0.235, 0.025, 0.46, 0.022, iron, 0.11).box(x, -0.12, -0.18, 0.025, 0.24, 0.022, iron); }
    return S;
  }
  if (kind === 'bin') {
    if (us) { S.tube([0, -0.2, 0], [0, 0.82, 0], 0.24, 0.26, 12, '#3c4a40', false); S.tube([0, 0.82, 0], [0, 0.9, 0], 0.275, 0.2, 12, '#2c3630', true); return S.tube([0, 0.9, 0], [0, 0.905, 0], 0.12, 0.12, 10, '#0d0f10', true); }
    post(1.05, 0.025, DARK); S.tube([0, 0.42, 0.17], [0, 0.9, 0.17], 0.15, 0.17, 12, '#4e5a52', true); return S.tube([0, 0.9, 0.17], [0, 0.905, 0.17], 0.13, 0.13, 10, '#111314', true);
  }
  // a tub of flowers: a barrel in the mountains, a stone trough by the sea
  const bloom = [['#d8406a', '#e88aa6'], ['#c9302c', '#e0554a'], ['#7a52b0', '#a98ad0'], ['#e8b93a', '#f0d070']][hue & 3], barrel = region !== 'riviera' && region !== 'highlands';
  if (barrel) { S.tube([0, -0.15, 0], [0, 0.24, 0], 0.28, 0.335, 9, '#76573b').tube([0, 0.24, 0], [0, 0.45, 0], 0.335, 0.31, 9, '#7f5f41'); for (const y of [0.08, 0.36]) S.tube([0, y, 0], [0, y + 0.035, 0], 0.328, 0.332, 9, '#3a3a3a'); } else S.box(0, 0.14, 0, 0.36, 0.3, 0.24, '#a39c8c');
  const G = ['#3f6a2f', '#4f7d38', '#355a2a'], N = 9; for (let k = 0; k < N; k++) { const a = k * 2.4, r = 0.25 * Math.sqrt((k + 0.4) / N), x = Math.cos(a) * r, z = Math.sin(a) * r, h = 0.48 + (k * 7 % 5) * 0.03 + (0.25 - r) * 0.5; S.tube([x, 0.42, z], [x * 1.15, h + 0.03, z * 1.15], 0.115, 0.05, 5, G[k % 3]); for (const e of k % 4 === 3 ? [0] : [0, 1]) { const q = a + 1.3 + e * 2.6, X = x * 1.15 + Math.cos(q) * 0.055, Z = z * 1.15 + Math.sin(q) * 0.055, y = h - e * 0.035; S.tube([X, y, Z], [X * 1.03, y + 0.055, Z * 1.03], 0.06, 0.012, 5, bloom[(k + e) & 1]); } }
  return S;
}
// a shape's corners, ready to be set down: { n, pos, nor, col, gra: its wood (src/woodgrain.js) or null }
const READY = new Map();
export function sideParts(kind, region, hue = 0) {
  const key = `${kind}|${region}|${hue}`; let p = READY.get(key); if (p) return p; const g = sideShape(kind, region, hue).geometry('#ffffff'), a = g.attributes; READY.set(key, (p = { n: a.position.count, pos: a.position.array, nor: a.normal.array, col: a.color.array, gra: a.grain ? a.grain.array : null })); g.dispose(); return p;
}
// thing t, its foot at height y (a rail's other end at y2), into the arrays from corner `at` on; everything counted from (ox, oy, oz)
export function setDown(t, part, y, y2, out, at, ox = 0, oy = 0, oz = 0) {
  const { n, pos, nor, col } = part; let ux = t.dz, uz = -t.dx, k = 1, rise = 0;   // its +x; +z is (dx, dz)
  if (t.to) { const D = Math.hypot(t.to[0] - t.x, t.to[1] - t.z); ux = (t.to[0] - t.x) / D; uz = (t.to[1] - t.z) / D; k = D / 4; rise = (y2 - y) / 4; }
  // (a rail's road side: its +z is the side the road is on, so its length may run against +x)
  const wx = t.dx, wz = t.dz;
  for (let i = 0; i < n; i++) {
    const a = i * 3, b = (at + i) * 3, X = pos[a], Z = pos[a + 2]; out.pos[b] = t.x - ox + ux * X * k + wx * Z; out.pos[b + 1] = y - oy + pos[a + 1] + X * rise; out.pos[b + 2] = t.z - oz + uz * X * k + wz * Z;
    out.nor[b] = ux * nor[a] + wx * nor[a + 2]; out.nor[b + 1] = nor[a + 1]; out.nor[b + 2] = uz * nor[a] + wz * nor[a + 2]; out.col[b] = col[a]; out.col[b + 1] = col[a + 1]; out.col[b + 2] = col[a + 2];
  }
  if (out.gra && part.gra) out.gra.set(part.gra, at * 4);
  // (mirrored, when the rail runs the other way: its faces are turned round again)
  if (ux * wz - uz * wx < 0) for (const A of [out.pos, out.nor, out.col]) for (let i = at; i < at + n; i += 3) for (let c = 0; c < 3; c++) { const p = (i + 1) * 3 + c, q = (i + 2) * 3 + c, v = A[p]; A[p] = A[q]; A[q] = v; }
  return at + n;
}

export class Roadside {
  // o: { ground(x, z) -> m or null, deck(x, z) -> m the pavement stands over it, region }
  constructor(root, o) { this.root = root; this.o = o; this.q = 'low'; this.mesh = this.mat = this.work = this.here = null; }
  setQuality(name) { const q = SIDE.R[name] ? name : 'low'; if (q !== this.q) { this.q = q; this.here = null; } }
  reset() { this.work = this.here = null; if (this.mesh) { this.root.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh = null; } }
  // list(): everything planned round about; fresh: there is more of it than before
  update(x, z, list, fresh, budget = 0.8) {
    if (fresh) this.more = true;
    if (!this.work && (!this.here || Math.hypot(x - this.here[0], z - this.here[1]) > SIDE.MOVE || this.more && !(this.rest-- > 0))) { this.here = [x, z]; this.more = false; this.rest = 40; this.work = this.make(x, z, list()); }
    if (this.work) { const t0 = performance.now(); let s; do s = this.work.next(); while (!s.done && performance.now() - t0 < budget); if (s.done) this.work = null; }
  }
  *make(x, z, things) {
    const R = SIDE.R[this.q], near = [], G = this.o.ground; let n = 0, oy = null;
    for (const t of things) { const d = Math.hypot(t.x - x, t.z - z); if (d > R || (t.kind === 'tub' || t.kind === 'bench' || t.kind === 'bin') && d > R * 0.6) continue; t.part ||= sideParts(t.kind, this.o.region, t.hue || 0); if (t.y === undefined) { const y = G(t.x, t.z), y2 = t.to ? G(...t.to) : 0; if (y == null || y2 == null) continue; t.y = y + (t.to || !this.o.deck ? 0 : yield* this.o.deck(t.x, t.z)); t.y2 = y2; } oy ??= t.y; n += t.part.n; near.push(t); yield; }
    let mesh = null; if (n) {
      const out = { pos: new Float32Array(n * 3), nor: new Float32Array(n * 3), col: new Float32Array(n * 3), gra: new Float32Array(n * 4) }, parts = []; let at = 0;
      for (const t of near) { const from = at; at = setDown(t, t.part, t.y, t.y2, out, at); parts.push({ start: from, count: at - from, ...ballOf(out.pos, from, at) }); yield; }
      const g = new THREE.BufferGeometry(); for (const [k, a] of [['position', out.pos], ['normal', out.nor], ['color', out.col]]) g.setAttribute(k, new THREE.BufferAttribute(a, 3)); g.setAttribute('grain', new THREE.BufferAttribute(out.gra, 4)); yield; g.computeBoundingSphere(); g.userData.parts = parts;
      mesh = castNear(new THREE.Mesh(g, this.mat ||= wettenAs(grained(new THREE.MeshLambertMaterial({ vertexColors: true })), 'roof'))); mesh.name = 'roadside'; mesh.castShadow = mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
    }
    if (this.mesh) { this.root.remove(this.mesh); this.mesh.geometry.dispose(); } this.mesh = mesh; if (mesh) this.root.add(mesh);
  }
  dispose() { this.reset(); if (this.mat) this.mat.dispose(); }
}
