// Tennis courts, football pitches, basketball and beach volleyball courts and playgrounds, where the map has them: nearly every village at the
// foot of a lift has some, and in the game they were a smudge in the photo. Each gets its ground with the lines on it, its net, goals or
// hoops, and a tennis court its high fence. Laid out from the map alone, so everybody has the same.
// courtsFromTile, joinCourts and planCourts are pure (tested); Courts wires them to the world and three.js: the grounds near you are
// one draw call, what stands on them a second, nets and wire a third.
import * as THREE from '../vendor/three.module.min.js';
import { pxToLat, pxToLon } from './geo.js';
import { tarTexture } from './roads.js';
import { wettenAs } from './rain.js';
import { ringArea } from './water.js';
import { lot } from './house-style.js';

export const COURT = {
  // field: m long and wide, inside its lines; room: m of ground beyond them, at the ends and at the sides; cell: what one of several in one outline takes
  tennis: { field: [23.77, 10.97], room: [4.2, 2.6], cell: [31, 15], fence: 3, code: 0 },
  pickle: { field: [13.41, 6.1], room: [1.8, 1.4], cell: [16.5, 8.4], fence: 2.4, code: 1 },
  ball: { field: [28, 15], half: 15, room: [1.2, 1.2], cell: [29, 16], code: 2 },
  beach: { field: [16, 8], room: [3, 3], cell: [21, 12.5], code: 3 },
  foot: { least: [34, 18], most: [105, 68], edge: 2, code: 4 },
  UP: 0.035, STEEP: 0.15, QUAD: [2, 4],          // m over the ground; no steeper; m: a piece of the ground, the second for a football pitch
  FILL: 0.82, OPEN: 1100, WIDEST: 2.3,           // how much of its box an outline fills to be one; m2 from which a ground of no named sport is for football, and no longer than so many times its width
  GATE: 2.6, POST: 3, CELL: 8,
  R: { low: 260, medium: 420, high: 600 }, MOVE: 60,
};
const SPORTS = { tennis: 'tennis', pickleball: 'pickle', basketball: 'ball', beachvolleyball: 'beach', soccer: 'foot' };
// lit colours by number: [inside the lines, outside them] (linear)
export const FLOORS = [
  [[0.36, 0.15, 0.08], [0.345, 0.145, 0.08]],    // 0 clay
  [[0.075, 0.14, 0.25], [0.095, 0.165, 0.115]],  // 1 blue on green
  [[0.095, 0.17, 0.12], [0.25, 0.1, 0.075]],     // 2 green on red
  [[0.13, 0.135, 0.14], [0.13, 0.135, 0.14]],    // 3 tar
  [[0.25, 0.1, 0.075], [0.095, 0.165, 0.115]],   // 4 red on green
  [[0.58, 0.48, 0.33], [0.58, 0.48, 0.33]],      // 5 sand
  [[0.13, 0.2, 0.06], [0.13, 0.2, 0.06]],        // 6 grass
  [[0.18, 0.115, 0.07], [0.18, 0.115, 0.07]],    // 7 bark
];
const EURO = new Set(['alps', 'sauerland', 'riviera', 'nordic']);
// ---------- from the map ----------
// One decoded tile -> { grounds: [{ ring, play, cut: it goes on in the next tile, tile, id }], sports: [{ x, z, kind }] }
export function courtsFromTile(layers, z, tx, ty, frame) {
  const out = { grounds: [], sports: [] }, at = (p, E) => { const l = frame.toLocal(pxToLat((ty + p[1] / E) * 256, z), pxToLon((tx + p[0] / E) * 256, z)); return [l.x, l.z]; }, L = layers.landuse, P = layers.poi;
  for (const f of L ? L.features : []) {
    const play = f.tags.class === 'playground'; if (f.type !== 3 || !play && f.tags.class !== 'pitch') continue; const E = L.extent;
    for (const g of f.geom) {
      if (ringArea(g) <= 0 || g.length < 4) continue; const r = g[0][0] === g[g.length - 1][0] && g[0][1] === g[g.length - 1][1] ? g.slice(0, -1) : g; if (r.length < 3) continue;
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, cx = 0, cy = 0; for (const [x, y] of r) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); cx += x / r.length; cy += y / r.length; }
      const cut = x0 < 0 || y0 < 0 || x1 > E || y1 > E; if (x1 < 0 || y1 < 0 || x0 > E || y0 > E) continue;   // (all of it in the rim: the next tile has it)
      out.grounds.push({ ring: r.map((p) => at(p, E)), play, cut, tile: `${tx}_${ty}`, id: (Math.imul(tx, 73856093) ^ Math.imul(ty, 19349663) ^ Math.imul(Math.round(cx), 83492791) ^ Math.round(cy)) >>> 0 });
    }
  }
  for (const f of P ? P.features : []) { const p = f.geom[0] && f.geom[0][0], kind = f.tags.class === 'pitch' && SPORTS[f.tags.subclass]; if (f.type !== 1 || !kind || !p || p[0] < 0 || p[1] < 0 || p[0] >= P.extent || p[1] >= P.extent) continue; const [x, y] = at(p, P.extent); out.sports.push({ x, z: y, kind }); }
  return out;
}
const boxOf = (R) => { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (const [x, z] of R) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], z); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], z); } return b; };
export function hull(pts) {
  const P = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]), half = (L) => { const o = []; for (const p of L) { while (o.length > 1) { const a = o[o.length - 2], b = o[o.length - 1]; if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break; o.pop(); } o.push(p); } o.pop(); return o; };
  return [...half(P), ...half(P.reverse())];
}
// what lies in two tiles is one again: the halves of a ground (they are convex) by their hull
export function joinCourts(grounds) {
  const out = [], left = new Set(grounds); for (const g of grounds) {
    if (!left.delete(g)) continue; if (!g.cut) { out.push(g); continue; } let ring = g.ring, box = boxOf(ring), more = true; const tiles = new Set([g.tile]);
    while (more) { more = false; for (const h of left) { if (!h.cut || h.play !== g.play || tiles.has(h.tile)) continue; const b = boxOf(h.ring); if (b[0] > box[2] || b[2] < box[0] || b[1] > box[3] || b[3] < box[1]) continue; const J = hull([...ring, ...h.ring]), sum = Math.abs(ringArea(ring)) + Math.abs(ringArea(h.ring)); if (Math.abs(ringArea(J)) > sum * 1.25) continue; left.delete(h); tiles.add(h.tile); ring = J; box = boxOf(J); more = true; } }
    out.push({ ...g, ring });
  }
  return out;
}
// the smallest box round it, one side along one of its edges: { c, u: along, v: across, hl, hw }
export function tightBox(ring) {
  let best = null; for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1) continue; const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], v = [-u[1], u[0]]; let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const p of ring) { const s = p[0] * u[0] + p[1] * u[1], t = p[0] * v[0] + p[1] * v[1]; a0 = Math.min(a0, s); a1 = Math.max(a1, s); b0 = Math.min(b0, t); b1 = Math.max(b1, t); }
    const A = (a1 - a0) * (b1 - b0); if (!best || A < best.A - 0.01) { const m = (a0 + a1) / 2, n = (b0 + b1) / 2; best = { A, c: [u[0] * m + v[0] * n, u[1] * m + v[1] * n], u, v, hl: (a1 - a0) / 2, hw: (b1 - b0) / 2 }; }
  }
  if (best && best.hw > best.hl) { const { u, v, hl, hw } = best; best = { ...best, u: v, v: [-u[0], -u[1]], hl: hw, hw: hl }; } return best;
}
const inRing = (R, x, z) => { let c = false; for (let i = 0, j = R.length - 1; i < R.length; j = i++) if ((R[i][1] > z) !== (R[j][1] > z) && x < (R[j][0] - R[i][0]) * (z - R[i][1]) / (R[j][1] - R[i][1]) + R[i][0]) c = !c; return c; };
export const inBox = (B, x, z, m = 0) => { const X = x - B.c[0], Z = z - B.c[1]; return Math.abs(X * B.u[0] + Z * B.u[1]) <= B.hl + m && Math.abs(X * B.v[0] + Z * B.v[1]) <= B.hw + m; };
const spot = (B, a, b) => [B.c[0] + B.u[0] * a + B.v[0] * b, B.c[1] + B.u[1] * a + B.v[1] * b];
// the courts of one kind that fit into box B: { along: the courts lie along B.u, or across, n, m }
export function fitCourts(kind, B) {
  const K = COURT[kind], L = 2 * B.hl, W = 2 * B.hw; let best = null;
  for (const along of [true, false]) { const [a, b] = along ? [L, W] : [W, L]; if (a < K.field[0] - 1.5 || b < K.field[1] - 1) continue; const n = Math.max(1, Math.floor((a + 2) / K.cell[0])), m = Math.max(1, Math.floor((b + 2) / K.cell[1])); if (!best || n * m > best.n * best.m) best = { along, n, m }; }
  return best;
}
// Every ground laid out: { kind, id, c, u, v, hl, hw: the ground with the room round it, floor, courts: [{ c, u, v, hl, hw: inside the lines, one: hoop }], ring: a playground's }.
// free(x, z): nothing of the map or of the trails there; ground(x, z) -> m or null is asked later (standsOn)
export function planCourts(grounds, sports, { region = 'west', free = () => true } = {}) {
  const out = []; for (const g of joinCourts(grounds)) {
    const area = Math.abs(ringArea(g.ring)); if (g.play) { if (area > 25) out.push({ kind: 'play', id: g.id, ...tightBox(g.ring), ring: g.ring }); continue; }
    const B = tightBox(g.ring); if (!B || area < COURT.FILL * 4 * B.hl * B.hw) continue; const said = sports.find((s) => inBox(B, s.x, s.z, 1) && inRing(g.ring, s.x, s.z)) || sports.find((s) => inBox(B, s.x, s.z, 3));
    const kind = said ? said.kind : area >= COURT.OPEN && B.hl < COURT.WIDEST * B.hw ? 'foot' : null; if (!kind) continue; const K = COURT[kind];
    if (kind === 'foot') { if (2 * B.hl < K.least[0] || 2 * B.hw < K.least[1]) continue; const e = K.edge; out.push({ kind, id: g.id, ...B, floor: 6, courts: [{ c: B.c, u: B.u, v: B.v, hl: Math.min(B.hl - e, K.most[0] / 2), hw: Math.min(B.hw - e, K.most[1] / 2) }] }); continue; }
    let F = fitCourts(kind, B), field = K.field; if (!F && kind === 'ball' && 2 * B.hl >= 8 && 2 * B.hw >= 7) { field = null; F = { along: true, n: 1, m: 1 }; } if (!F) continue;   // (half a court, one hoop)
    const [u, v, hl, hw] = F.along ? [B.u, B.v, B.hl, B.hw] : [B.v, B.u, B.hw, B.hl], D = { c: B.c, u, v }, courts = [];
    for (let i = 0; i < F.n; i++) for (let j = 0; j < F.m; j++) courts.push({ c: spot(D, hl * ((2 * i + 1) / F.n - 1), hw * ((2 * j + 1) / F.m - 1)), u, v, hl: field ? field[0] / 2 : hl - 0.4, hw: field ? field[1] / 2 : hw - 0.4, one: !field });
    // (an outline drawn along the lines themselves gets the ground round them that a court has)
    const L = lot(g.id, 1), floor = kind === 'beach' ? 5 : kind === 'ball' ? (L < 0.6 ? 3 : 4) : EURO.has(region) ? 0 : L < 0.55 ? 1 : 2;
    out.push({ kind, id: g.id, ...D, hl: field ? Math.max(hl, hl / F.n * (F.n - 1) + field[0] / 2 + K.room[0]) : hl, hw: field ? Math.max(hw, hw / F.m * (F.m - 1) + field[1] / 2 + K.room[1]) : hw, floor, courts });
  }
  // the map has a ground inside another one (a pitch in its stadium, several marked out on one): the inner one, unless it is a corner of the other
  for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
    const a = out[i], b = out[j]; if (a.kind === 'play' || b.kind === 'play') continue; const [big, small] = a.hl * a.hw >= b.hl * b.hw ? [a, b] : [b, a]; if (!inBox(big, ...small.c) || COURT[a.kind].fence && a.kind === b.kind && !inBox(small, ...big.c)) continue;
    const gone = small.hl * small.hw > 0.35 * big.hl * big.hw ? big : small; out.splice(out.indexOf(gone), 1); if (gone === a) { i--; break; } j--;
  }
  // courts side by side, each with an outline of its own, share one ground and one fence
  for (let again = true; again;) {
    again = false; for (let i = 0; i < out.length && !again; i++) for (let j = i + 1; j < out.length; j++) {
      const a = out[i], b = out[j]; if (a.kind !== b.kind || !COURT[a.kind] || !COURT[a.kind].fence) continue; const k = Math.abs(a.u[0] * b.u[0] + a.u[1] * b.u[1]); if (k > 0.1 && k < 0.995) continue;
      const own = (p) => [(p[0] - a.c[0]) * a.u[0] + (p[1] - a.c[1]) * a.u[1], (p[0] - a.c[0]) * a.v[0] + (p[1] - a.c[1]) * a.v[1]], Q = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([s, t]) => own(spot(b, s * b.hl, t * b.hw))), S = Q.map((q) => q[0]), T = Q.map((q) => q[1]), s0 = Math.min(...S), s1 = Math.max(...S), t0 = Math.min(...T), t1 = Math.max(...T);
      if (s0 > a.hl + 0.5 || s1 < -a.hl - 0.5 || t0 > a.hw + 0.5 || t1 < -a.hw - 0.5) continue;
      const A0 = Math.min(s0, -a.hl), A1 = Math.max(s1, a.hl), B0 = Math.min(t0, -a.hw), B1 = Math.max(t1, a.hw); if ((A1 - A0) * (B1 - B0) > 1.35 * 4 * (a.hl * a.hw + b.hl * b.hw)) continue;
      a.c = spot(a, (A0 + A1) / 2, (B0 + B1) / 2); a.hl = (A1 - A0) / 2; a.hw = (B1 - B0) / 2; a.courts.push(...b.courts); out.splice(j, 1); again = true; break;
    }
  }
  // none where a road, a house, water or a trail crosses the field; the room round it draws back from them
  return out.filter((p) => {
    if (p.kind === 'play') return true; for (const q of p.courts) for (let i = -3; i <= 3; i++) for (let j = -2; j <= 2; j++) if (!free(...spot(q, q.hl * i / 3, q.hw * j / 2))) return false;
    if (p.kind === 'foot') return true; const least = [0, 0]; for (const q of p.courts) { const X = q.c[0] - p.c[0], Z = q.c[1] - p.c[1], k = Math.abs(q.u[0] * p.u[0] + q.u[1] * p.u[1]) > 0.5; least[0] = Math.max(least[0], Math.abs(X * p.u[0] + Z * p.u[1]) + (k ? q.hl : q.hw)); least[1] = Math.max(least[1], Math.abs(X * p.v[0] + Z * p.v[1]) + (k ? q.hw : q.hl)); }
    for (let t = 0; t < 4; t++) { let bad = false; for (let i = -4; i <= 4 && !bad; i++) for (const s of [1, -1]) if (!free(...spot(p, p.hl * i / 4, p.hw * s)) || !free(...spot(p, p.hl * s, p.hw * i / 4))) { bad = true; break; } if (!bad) return true; p.hl = Math.max(least[0] + 0.5, p.hl - 1); p.hw = Math.max(least[1] + 0.5, p.hw - 0.8); }
    return (p.bare = true);   // (no room for a fence then)
  });
}
// may it be there, as the land lies? null while the ground is not in
export function levelEnough(p, ground) {
  const q = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([i, j]) => ground(...spot(p, p.hl * i, p.hw * j))); if (q.some((y) => y == null)) return null;
  return Math.hypot((q[0] + q[1] - q[2] - q[3]) / (4 * p.hl), (q[0] + q[2] - q[1] - q[3]) / (4 * p.hw)) < COURT.STEEP * (p.kind === 'play' ? 1.6 : 1);
}
// ---------- what stands there ----------
// a tennis court's fence: [[x, z], [x, z]] a panel, open at its gate
export function fenceOf(p) {
  const K = COURT[p.kind]; if (!K || !K.fence || p.bare) return []; const out = [], gate = Math.floor(lot(p.id, 3) * 4), C = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [p.hl * i, p.hw * j]);
  C.forEach((a, k) => { const b = C[(k + 1) % 4], L = Math.hypot(b[0] - a[0], b[1] - a[1]), at = (s) => spot(p, a[0] + (b[0] - a[0]) * s / L, a[1] + (b[1] - a[1]) * s / L), runs = k === gate ? [[0, L / 2 - COURT.GATE / 2], [L / 2 + COURT.GATE / 2, L]] : [[0, L]]; for (const [s0, s1] of runs) { const n = Math.max(1, Math.round((s1 - s0) / COURT.POST)); for (let i = 0; i < n; i++) out.push([at(s0 + (s1 - s0) * i / n), at(s0 + (s1 - s0) * (i + 1) / n)]); } });
  return out;
}
// R: m it takes with the bed under it, HIT: how wide it is to run into, H: how high, DARK: its shadow, half its width and how high what throws it is
export const TOYS = {
  swing: { R: 2.6, HIT: 1.5, H: 2.3, DARK: [0.45, 0.5], name: 'a swing' }, slide: { R: 2.6, HIT: 1.1, H: 2.2, DARK: [0.95, 1.3], name: 'a slide' }, seesaw: { R: 2.1, HIT: 0.5, H: 0.8, DARK: [0.6, 0.5], name: 'a seesaw' },
  spring: { R: 1.2, HIT: 0.35, H: 0.8, DARK: [0.38, 0.8], name: 'a spring rider' }, net: { R: 3, HIT: 0.5, H: 3.6, DARK: [0.8, 1.6], name: 'a climbing net' },
};
// a playground's things: [{ kind, x, z, u, id }], each clear of the next and of whatever is in the way
export function planToys(p, free = () => true) {
  const area = Math.abs(ringArea(p.ring)), order = ['swing', 'slide', 'net', 'spring', 'seesaw', 'spring', 'swing'], n = Math.min(order.length, Math.max(1, Math.round(area / 55))), out = [], from = Math.floor(lot(p.id, 5) * 3);
  for (let i = 0; i < n; i++) { const kind = order[(i + (i < 3 ? from : 0)) % (i < 3 ? 3 : order.length)], T = TOYS[kind]; for (let t = 0; t < 14; t++) {
    const [x, z] = spot(p, p.hl * (2 * lot(p.id + t, 20 + i) - 1), p.hw * (2 * lot(p.id + t * 7, 40 + i) - 1)); let ok = out.every((o) => Math.hypot(o.x - x, o.z - z) > TOYS[o.kind].R + T.R + 0.3); for (let k = 0; ok && k < 8; k++) { const a = x + Math.cos(k * Math.PI / 4) * T.R, b = z + Math.sin(k * Math.PI / 4) * T.R; ok = inRing(p.ring, x, z) && free(a, b) && (area < 90 || inRing(p.ring, a, b)); }
    if (ok) { const turn = lot(p.id, 60 + i) < 0.5; out.push({ kind, x, z, u: turn ? p.u : p.v, id: p.id + i }); break; }
  } }
  return out;
}
const M = () => ({ pos: [], nor: [], col: [] }), W = () => ({ pos: [], nor: [], net: [] });
// a bar from a to b [x, y, z], w thick, square
function bar(m, a, b, w, col, d = w) {
  const D = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...D) || 1, n = D.map((q) => q / L), s = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], x = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], unit = (q) => { const l = Math.hypot(...q) || 1; return q.map((k) => k / l); }, e = unit(x(n, s)), f = x(n, e);
  const at = (p, i, j) => p.map((q, k) => q + e[k] * i * w / 2 + f[k] * j * d / 2), face = (P, N) => { for (const k of [0, 1, 2, 0, 2, 3]) { m.pos.push(...P[k]); m.nor.push(...N); m.col.push(...col); } };
  for (const [i, j, k, l, N] of [[1, -1, 1, 1, e], [-1, 1, -1, -1, e.map((q) => -q)], [1, 1, -1, 1, f], [-1, -1, 1, -1, f.map((q) => -q)]]) face([at(a, i, j), at(b, i, j), at(b, k, l), at(a, k, l)].reverse(), N);
  face([at(a, -1, -1), at(a, -1, 1), at(a, 1, 1), at(a, 1, -1)], n.map((q) => -q)); face([at(b, 1, -1), at(b, 1, 1), at(b, -1, 1), at(b, -1, -1)], n);
}
// a piece of net or wire: four corners round, s0 .. s1 m along and h m high; how: 0 chain link, 1 a net of cord (white), 2 a tennis net (dark), 3 ropes (red)
function net(m, P, s, h, how) { const U = [P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]], V = [P[3][0] - P[0][0], P[3][1] - P[0][1], P[3][2] - P[0][2]], N = [U[1] * V[2] - U[2] * V[1], U[2] * V[0] - U[0] * V[2], U[0] * V[1] - U[1] * V[0]], l = Math.hypot(...N) || 1, uv = [[0, 0], [s, 0], [s, h], [0, h]]; for (const k of [0, 1, 2, 0, 2, 3]) { m.pos.push(...P[k]); m.nor.push(N[0] / l, N[1] / l, N[2] / l); m.net.push(...uv[k], how); } }
const STEEL = [0.32, 0.34, 0.35], GREEN = [0.035, 0.11, 0.06], WHITE = [0.8, 0.8, 0.78], WOOD = [0.27, 0.16, 0.08], RED = [0.55, 0.05, 0.03], YELLOW = [0.75, 0.42, 0.03], BLUE = [0.03, 0.14, 0.42], ORANGE = [0.7, 0.16, 0.02], BLACK = [0.02, 0.02, 0.022];
// everything that stands on plan p, into m (bars) and w (nets). ground(x, z) -> m. false while some of it is not in
export function buildStands(p, ground, m, w, { region = 'west', snow = false, toys = [] } = {}) {
  let ok = true; const G = (q) => { const y = ground(q[0], q[1]); if (y == null) ok = false; return y ?? 0; }, up = (q, h) => [q[0], G(q) + h, q[1]], K = COURT[p.kind];
  if (p.kind === 'play') { for (const t of toys) toy(t, up, m, w); return ok; }
  const F = fenceOf(p), H = K.fence, C = EURO.has(region) || region === 'highlands' ? GREEN : BLACK; F.forEach(([a, b], i) => { bar(m, up(a, -0.3), up(a, H + 0.04), 0.06, C); if (!F[i + 1] || F[i + 1][0] !== b && Math.hypot(F[i + 1][0][0] - b[0], F[i + 1][0][1] - b[1]) > 0.05) bar(m, up(b, -0.3), up(b, H + 0.04), 0.06, C); bar(m, up(a, H), up(b, H), 0.045, C); net(w, [up(a, 0), up(b, 0), up(b, H), up(a, H)], Math.hypot(b[0] - a[0], b[1] - a[1]), H, 0); });
  for (const q of p.courts) {
    const at = (a, b) => spot(q, a, b);
    if ((p.kind === 'tennis' || p.kind === 'pickle' || p.kind === 'beach') && !(snow && p.kind !== 'beach')) {
      const beach = p.kind === 'beach', e = q.hw + (beach ? 0.7 : 0.9), top = beach ? 2.43 : 1.0, low = beach ? 1.43 : 0.04, A = at(0, -e), B = at(0, e), n = 4; bar(m, up(A, -0.3), up(A, top + 0.07), 0.09, beach ? WOOD : C); bar(m, up(B, -0.3), up(B, top + 0.07), 0.09, beach ? WOOD : C);
      const ya = G(A), yb = G(B), sag = (t) => ya + (yb - ya) * t - (beach ? 0 : 0.09 * (1 - Math.abs(2 * t - 1))); for (let i = 0; i < n; i++) { const t0 = i / n, t1 = (i + 1) / n, P0 = at(0, -e + 2 * e * t0), P1 = at(0, -e + 2 * e * t1), pt = (P, t, h) => [P[0], sag(t) + h, P[1]]; net(w, [pt(P0, t0, low), pt(P1, t1, low), pt(P1, t1, top), pt(P0, t0, top)], 2 * e / n, top - low, beach ? 1 : 2); bar(m, pt(P0, t0, top - 0.02), pt(P1, t1, top - 0.02), 0.025, WHITE, 0.07); }
      if (!beach && H) { const c = at(1.6, q.hw + 1.5), d = at(3.2, q.hw + 1.5); if (inBox(p, ...c, -0.4) && inBox(p, ...d, -0.4)) { bar(m, up(c, 0.44), up(d, 0.44), 0.36, WOOD, 0.05); for (const f of [c, d]) bar(m, up(f, -0.05), up(f, 0.43), 0.05, STEEL, 0.3); } }   // a bench
    }
    if (p.kind === 'foot') {
      const big = q.hl > 38, w2 = big ? 3.66 : 2.5, h = big ? 2.44 : 2, d = big ? 2 : 1.2; for (const s of [1, -1]) {
        const A = at(s * q.hl, -w2), B = at(s * q.hl, w2), a = at(s * (q.hl + d), -w2), b = at(s * (q.hl + d), w2), t = 0.11, y = Math.max(G(A), G(B)), tip = (P, k) => [P[0], y + k, P[1]], mid = (P, Q, k) => [P[0] + (Q[0] - P[0]) * k, P[1] + (Q[1] - P[1]) * k], c = mid(A, a, 0.45), e = mid(B, b, 0.45);
        bar(m, up(A, -0.2), tip(A, h), t, WHITE); bar(m, up(B, -0.2), tip(B, h), t, WHITE); bar(m, tip(A, h), tip(B, h), t, WHITE); for (const [P, Q, R] of [[A, a, c], [B, b, e]]) { bar(m, tip(P, h), tip(R, h), 0.05, WHITE); bar(m, tip(R, h), up(Q, 0.03), 0.05, WHITE); bar(m, up(P, 0.03), up(Q, 0.03), 0.05, WHITE); } bar(m, up(a, 0.03), up(b, 0.03), 0.05, WHITE);
        net(w, [tip(A, h), tip(B, h), tip(e, h), tip(c, h)], 2 * w2, d * 0.45, 1); net(w, [up(a, 0.03), up(b, 0.03), tip(e, h), tip(c, h)], 2 * w2, h, 1); for (const [P, Q, R] of [[A, a, c], [B, b, e]]) { net(w, [up(P, 0), up(Q, 0), tip(R, h), tip(P, h)], d, h, 1); }
      }
    }
    if (p.kind === 'ball') for (const s of q.one ? [1] : [1, -1]) {
      const f = at(s * (q.hl + 0.6), 0), g = at(s * (q.hl - 1.2), 0), Y = G(at(s * (q.hl - 1.5), 0)), hi = (a, b, y) => { const P = at(a, b); return [P[0], Y + y, P[1]]; }; bar(m, up(f, -0.3), [f[0], Y + 3.3, f[1]], 0.16, STEEL); bar(m, [f[0], Y + 3.2, f[1]], [g[0], Y + 3.3, g[1]], 0.1, STEEL);
      bar(m, hi(s * (q.hl - 1.2), -0.9, 3.43), hi(s * (q.hl - 1.2), 0.9, 3.43), 0.05, WHITE, 1.05); bar(m, hi(s * (q.hl - 1.235), -0.3, 3.23), hi(s * (q.hl - 1.235), 0.3, 3.23), 0.012, RED, 0.45); bar(m, hi(s * (q.hl - 1.24), -0.255, 3.24), hi(s * (q.hl - 1.24), 0.255, 3.24), 0.014, WHITE, 0.37);
      const o = q.hl - 1.6, r = 0.23; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, b = a + Math.PI / 4, P = (k, R, y) => hi(s * (o + R * Math.cos(k)), R * Math.sin(k), y); bar(m, P(a, r, 3.05), P(b, r, 3.05), 0.03, ORANGE); net(w, [P(a, r * 0.6, 2.62), P(b, r * 0.6, 2.62), P(b, r, 3.04), P(a, r, 3.04)], 0.18, 0.42, 1); }
    }
  }
  return ok;
}
function toy(t, up, m, w) {
  const u = t.u, v = [-u[1], u[0]], L = lot(t.id, 9), C = [RED, YELLOW, BLUE], c1 = C[Math.floor(L * 3)], c2 = C[(Math.floor(L * 3) + 1) % 3], y0 = up([t.x, t.z], 0)[1], q = (a, b) => [t.x + u[0] * a + v[0] * b, t.z + u[1] * a + v[1] * b], P = (a, b, h) => { const o = q(a, b); return [o[0], y0 + h, o[1]]; }, foot = (a, b) => up(q(a, b), -0.25);
  if (t.kind === 'swing') { for (const s of [1, -1]) for (const k of [1, -1]) bar(m, foot(s * 1.75, k * 0.85), P(s * 1.55, 0, 2.3), 0.09, WOOD); bar(m, P(-1.7, 0, 2.3), P(1.7, 0, 2.3), 0.11, c1); for (const s of [1, -1]) { for (const k of [1, -1]) bar(m, P(s * 0.75 + k * 0.23, 0, 2.27), P(s * 0.75 + k * 0.23, 0.04, 0.48), 0.018, STEEL); bar(m, P(s * 0.75 - 0.26, 0.04, 0.46), P(s * 0.75 + 0.26, 0.04, 0.46), 0.2, BLACK, 0.035); } }
  if (t.kind === 'slide') {
    for (const [a, b] of [[-1.9, -0.45], [-1.9, 0.45], [-0.9, -0.45], [-0.9, 0.45]]) bar(m, foot(a, b), P(a, b, 2.2), 0.1, WOOD); bar(m, P(-1.95, 0, 1.3), P(-0.85, 0, 1.3), 1, WOOD, 0.06); bar(m, P(-1.4, -0.62, 2.2), P(-1.4, 0, 2.62), 1.3, c1, 0.04); bar(m, P(-1.4, 0.62, 2.2), P(-1.4, 0, 2.62), 1.3, c1, 0.04);
    const S = [[-0.88, 1.32], [0.9, 0.42], [1.5, 0.26], [2, 0.25]]; for (let i = 1; i < S.length; i++) { const [a, h] = S[i - 1], [b, g] = S[i]; bar(m, P(a, 0, h), P(b, 0, g), 0.44, STEEL, 0.03); for (const s of [1, -1]) bar(m, P(a, s * 0.24, h + 0.07), P(b, s * 0.24, g + 0.07), 0.04, c2, 0.16); } bar(m, foot(1.7, 0), P(1.7, 0, 0.24), 0.08, STEEL);
    for (const s of [1, -1]) { bar(m, foot(-2.45, s * 0.26), P(-1.95, s * 0.26, 1.35), 0.05, STEEL); bar(m, P(-1.9, s * 0.45, 1.95), P(-0.9, s * 0.45, 1.95), 0.05, c2); } for (let i = 1; i < 5; i++) bar(m, P(-2.45 + 0.1 * i, -0.26, 0.27 * i), P(-2.45 + 0.1 * i, 0.26, 0.27 * i), 0.04, STEEL);
  }
  if (t.kind === 'seesaw') { const k = L < 0.5 ? 1 : -1; bar(m, foot(0, 0), P(0, 0, 0.5), 0.14, STEEL); bar(m, P(-1.7, 0, 0.55 - 0.3 * k), P(1.7, 0, 0.55 + 0.3 * k), 0.2, WOOD, 0.07); for (const s of [1, -1]) { bar(m, P(s * 1.25, -0.2, 0.86 + 0.22 * k * s), P(s * 1.25, 0.2, 0.86 + 0.22 * k * s), 0.035, c1); bar(m, P(s * 1.25, 0, 0.55 + 0.22 * k * s), P(s * 1.25, 0, 0.86 + 0.22 * k * s), 0.035, c1); } }
  if (t.kind === 'spring') { bar(m, foot(0, 0), P(0, 0, 0.4), 0.16, STEEL); bar(m, P(-0.38, 0, 0.5), P(0.3, 0, 0.5), 0.2, c1, 0.26); bar(m, P(0.24, 0, 0.55), P(0.46, 0, 0.92), 0.16, c1, 0.2); bar(m, P(0.4, 0, 0.92), P(0.68, 0, 0.86), 0.15, c2, 0.16); bar(m, P(0.24, -0.24, 0.78), P(0.24, 0.24, 0.78), 0.035, BLACK); }
  if (t.kind === 'net') { bar(m, foot(0, 0), P(0, 0, 3.6), 0.13, STEEL); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3, b = a + Math.PI / 3, f = up(q(2.4 * Math.cos(a), 2.4 * Math.sin(a)), 0.06), g = up(q(2.4 * Math.cos(b), 2.4 * Math.sin(b)), 0.06), e = P(0.05 * Math.cos(a), 0.05 * Math.sin(a), 3.45), h = P(0.05 * Math.cos(b), 0.05 * Math.sin(b), 3.45); bar(m, f, e, 0.035, c1 === YELLOW ? BLUE : c1); net(w, [f, g, h, e], 2.4, 4.2, 3); } }
}
// ---------- the grounds ----------
export const floorGeo = () => ({ pos: [], at: [], size: [] });
// p's ground in pieces, each with its place on the nearest court (m from its middle, along and across), the court's number and its floor's. false while some is not in
export function buildFloor(p, ground, g, toys = []) {
  const P = [], A = [], S = [], put = (B, court, code, floor, q) => {
    const n = Math.max(1, Math.ceil(2 * B.hl / q)), k = Math.max(1, Math.ceil(2 * B.hw / q)), turn = B.u[0] * B.v[1] - B.u[1] * B.v[0] > 0; for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) {
      const a0 = B.hl * (2 * i / n - 1), a1 = B.hl * (2 * (i + 1) / n - 1), b0 = B.hw * (2 * j / k - 1), b1 = B.hw * (2 * (j + 1) / k - 1), Q = [[a0, b0], [a1, b0], [a1, b1], [a0, b1]].map(([a, b]) => spot(B, a, b)), Y = Q.map((c) => ground(...c)); if (Y.some((y) => y == null)) return false;
      const m = spot(B, (a0 + a1) / 2, (b0 + b1) / 2); let c = court[0], d = Infinity; for (const o of court) { const X = m[0] - o.c[0], Z = m[1] - o.c[1], e = Math.max(Math.abs(X * o.u[0] + Z * o.u[1]) - o.hl, Math.abs(X * o.v[0] + Z * o.v[1]) - o.hw); if (e < d) { d = e; c = o; } }
      for (const t of turn ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) { const X = Q[t][0] - c.c[0], Z = Q[t][1] - c.c[1]; P.push(Q[t][0], Y[t] + COURT.UP, Q[t][1]); A.push(X * c.u[0] + Z * c.u[1], X * c.v[0] + Z * c.v[1], code, floor); S.push(c.hl, c.hw, B.hl - Math.abs(a0 + a1) / 2, c.one ? 1 : 0); }
    } return true;
  };
  if (p.kind === 'play') { for (const t of toys) { const T = TOYS[t.kind], B = { c: [t.x, t.z], u: t.u, v: [-t.u[1], t.u[0]], hl: T.R, hw: T.R * (t.kind === 'net' || t.kind === 'spring' ? 1 : 0.8) }; if (!put(B, [B], 5, lot(p.id, 7) < 0.5 ? 5 : 7, 1.6)) return false; } } else if (!put(p, p.courts, COURT[p.kind].code, p.floor, COURT.QUAD[p.kind === 'foot' ? 1 : 0])) return false;
  for (const v of P) g.pos.push(v); for (const v of A) g.at.push(v); for (const v of S) g.size.push(v); return true;
}
const f3 = (v) => v.toFixed(3), V3 = (c) => `vec3(${c.map(f3).join(', ')})`;
export function floorMaterial() {
  const m = new THREE.MeshLambertMaterial({ polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.tarMap = { value: tarTexture() };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 at, size; varying vec4 vC, vS;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvC = at; vS = size;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vC, vS; uniform sampler2D tarMap; float linePx;
      const vec3 FLOOR_IN[${FLOORS.length}] = vec3[](${FLOORS.map((f) => V3(f[0])).join(', ')}); const vec3 FLOOR_OUT[${FLOORS.length}] = vec3[](${FLOORS.map((f) => V3(f[1])).join(', ')});
      // a painted line w m wide where d is 0; one thinner than a pixel is paler instead of broken
      float line(float d, float w) { float h = max(w, linePx) * 0.5; return (1.0 - smoothstep(h - linePx * 0.5, h + linePx * 0.5, abs(d))) * min(1.0, w / linePx); }
      float to(float d) { return 1.0 - smoothstep(-0.5 * linePx, 0.5 * linePx, d); }   // 1 where d is below 0
      float boxLine(vec2 p, vec2 h, float w) { vec2 d = abs(p) - h; return max(line(d.x, w) * to(d.y - w * 0.5), line(d.y, w) * to(d.x - w * 0.5)); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        vec2 p = vC.xy, q = abs(p), H = vS.xy; int code = int(vC.z + 0.5), floorIs = int(vC.w + 0.5); linePx = max(max(fwidth(p.x), fwidth(p.y)), 1e-4);
        vec4 t = texture2D(tarMap, p * 0.37), w = texture2D(tarMap, p * 0.051 + 0.3); float chip = t.r - 0.5, wear = w.b - 0.5, on = 0.0, paint = 0.86, near = 1.0 - smoothstep(0.02, 0.12, linePx);
        vec2 d = q - H; float isIn = to(max(d.x, d.y)); vec3 c = mix(FLOOR_OUT[floorIs], FLOOR_IN[floorIs], isIn), ink = vec3(0.78, 0.78, 0.75);
        if (code == 0) {
          on = max(max(boxLine(p, H, 0.07), line(q.y - 4.115, 0.05) * to(d.x)), max(line(q.x - 6.4, 0.05) * to(q.y - 4.115), max(line(p.y, 0.05) * to(q.x - 6.4), line(p.y, 0.05) * to(d.x) * (1.0 - to(d.x + 0.2)))));
        } else if (code == 1) {
          on = max(boxLine(p, H, 0.05), max(line(q.x - 2.13, 0.05) * to(d.y), line(p.y, 0.05) * to(d.x) * (1.0 - to(q.x - 2.13))));
        } else if (code == 2) {
          // the lane before the hoop, its circle, the long line round it
          float a = vS.w > 0.5 ? H.x - p.x : H.x - q.x, hoop = length(vec2(a - 1.575, p.y)), far = min(6.75, H.y - 0.9), side = q.y - far;
          on = max(boxLine(p, H, 0.05), max(boxLine(vec2(a - 2.9, p.y), vec2(2.9, 2.45), 0.05), line(length(vec2(a - 5.8, p.y)) - 1.8, 0.05))); on = max(on, a > 1.575 ? line(hoop - far, 0.05) : line(side, 0.05) * to(-a)); on *= to(-a - 0.03);
          if (vS.w < 0.5) on = max(on, max(line(p.x, 0.05) * to(d.y), line(length(p) - 1.8, 0.05)));
          c = mix(c, FLOOR_OUT[floorIs] * 0.8, to(a - 5.8) * to(-a) * to(q.y - 2.45) * (floorIs == 3 ? 0.0 : 1.0));
        } else if (code == 3) { on = boxLine(p, H, 0.05); ink = vec3(0.03, 0.12, 0.4); }
        else if (code == 4) {
          // smaller pitches have smaller boxes before their goals
          float k = min(1.0, H.y / 30.0), a = H.x - q.x; vec2 P1 = vec2(16.5, 20.16) * k, P2 = vec2(5.5, 9.16) * k;
          on = max(boxLine(p, H, 0.12), max(line(p.x, 0.12) * to(d.y), line(length(p) - 9.15 * k, 0.12)));
          on = max(on, max(max(line(a - P1.x, 0.12) * to(q.y - P1.y), line(q.y - P1.y, 0.12) * to(a - P1.x)), max(line(a - P2.x, 0.12) * to(q.y - P2.y), line(q.y - P2.y, 0.12) * to(a - P2.x)))) * to(d.x - 0.06);
          on = max(on, max(line(length(vec2(a - 11.0 * k, p.y)) - 9.15 * k, 0.12) * (1.0 - to(a - P1.x)), to(min(length(p), length(vec2(a - 11.0 * k, p.y))) - 0.12))); on *= to(max(d.x, d.y) - 0.07);
          float cut = sin(p.x * 3.14159 / 5.5); c *= 1.0 + 0.09 * clamp(cut / max(fwidth(cut), 0.15), -1.0, 1.0); c *= 1.0 + wear * 0.4;
          // short blades: grain that is finer the nearer one looks, some of it yellowed
          vec4 s = texture2D(tarMap, p * vec2(1.9, 1.3)), e = texture2D(tarMap, p * 5.3); float close = 1.0 - smoothstep(0.004, 0.05, linePx); c *= 1.0 + (s.r - 0.5) * 0.9 * near + (e.r - 0.5) * 1.1 * close; c = mix(c, c * vec3(1.45, 1.1, 0.9), clamp(wear * 1.5 + (s.g - 0.5) * 0.8 * near, 0.0, 0.6));
          // worn bare before the goals and in the middle
          float bare = smoothstep(0.62, 1.0, max(1.0 - length(vec2(a - 1.5, p.y) * vec2(0.22, 0.16)), 1.0 - length(p * 0.2)) + wear * 0.5); c = mix(c, vec3(0.2, 0.14, 0.075), 0.7 * bare); paint = 0.62 * (1.0 - 0.7 * bare); ink = vec3(0.7, 0.72, 0.66);
        }
        if (floorIs == 0) { c *= 1.0 + wear * 0.3 + chip * 0.22 * near; c = mix(c, c * vec3(1.18, 1.22, 1.3), smoothstep(0.1, 0.45, wear + 0.12 * sin(p.y * 9.0) * near)); paint = 0.8; }
        else if (floorIs == 5 || floorIs == 7) { float e = min(vS.x - q.x, vS.y - q.y); c *= 1.0 + chip * (floorIs == 7 ? 0.9 : 0.35) + wear * 0.35; if (code == 5) c = mix(c, vec3(0.2, 0.125, 0.07) * (1.0 + chip * 0.5), to(e - 0.12)); }   // (a playground's bed has a rim of timber)
        else if (floorIs != 6) c *= 1.0 + chip * 0.3 * near + wear * 0.22;
        diffuseColor.rgb = mix(c, ink * (1.0 + chip * 0.35 * near), on * paint * (0.85 + wear * 0.4));
      }`);
  };
  m.customProgramCacheKey = () => 'dl-court-1'; return wettenAs(m, 'asphalt', 0);
}
export function netMaterial() {
  const m = new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 net; varying vec3 vNet;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvNet = net;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vNet;').replace('#include <color_fragment>', `#include <color_fragment>
      {
        int how = int(vNet.z + 0.5); vec2 q = how == 0 ? vec2(vNet.x + vNet.y, vNet.x - vNet.y) / 0.085 : vNet.xy / (how == 1 ? 0.12 : how == 2 ? 0.05 : 0.42);
        float wire = how == 0 ? 0.055 : how == 1 ? 0.045 : how == 2 ? 0.09 : 0.05; vec2 px = max(fwidth(q), vec2(1e-4)), d = 0.5 - abs(fract(q) - 0.5), h = max(vec2(wire), px) * 0.5, l = (1.0 - smoothstep(h - px * 0.5, h + px * 0.5, d)) * min(vec2(1.0), wire / px);
        float all = 1.0 - (1.0 - wire) * (1.0 - wire), cover = mix(1.0 - (1.0 - l.x) * (1.0 - l.y), all, smoothstep(0.35, 0.8, max(px.x, px.y)));
        diffuseColor.rgb = how == 0 ? vec3(0.09, 0.12, 0.1) : how == 1 ? vec3(0.75) : how == 2 ? vec3(0.02) : vec3(0.42, 0.035, 0.025); diffuseColor.a = min(1.0, cover * 1.25);
      }`);
  };
  m.customProgramCacheKey = () => 'dl-net-1'; return m;
}
// ---------- in the world ----------
export class Courts {
  // o: { region, ground(x, z) -> m or null, free(x, z), snow() }
  constructor(root, o) { this.root = root; this.o = o; this.list = []; this.cells = new Map(); this.big = new Map(); this.meshes = []; this.mats = null; this.work = this.here = null; this.raw = null; this.q = 'low'; }
  setQuality(name) { const q = COURT.R[name] ? name : 'low'; if (q !== this.q) { this.q = q; this.here = null; } }
  set(got) { if (got) this.raw = got; this.list = this.raw && this.raw.grounds.length ? planCourts(this.raw.grounds, this.raw.sports, this.o) : []; for (const p of this.list) if (p.kind === 'play') p.toys = planToys(p, this.o.free); this.cells = new Map(); this.big = new Map(); this.here = this.work = null; this.wait = 0; this.clear(); }
  // does it lie level enough? Asked again until the ground is in
  up(p) { if (p.up === undefined) { const l = levelEnough(p, this.o.ground); if (l === null) return false; p.up = l; } return p.up; }
  near(x, z) {
    const C = COURT.CELL, i = Math.floor(x / C), j = Math.floor(z / C), k = i * 65536 + j; let a = this.cells.get(k); if (a) return a; const cx = (i + 0.5) * C, cz = (j + 0.5) * C; a = [];
    for (const p of this.about(cx, cz)) if (Math.hypot(p.c[0] - cx, p.c[1] - cz) < Math.hypot(p.hl, p.hw) + C && inBox(p, cx, cz, C)) a.push(p); this.cells.set(k, a); return a;
  }
  // those that may reach into the big square round there: a ride comes to a new small one all the time, and a valley has hundreds of courts
  about(x, z) {
    const B = COURT.CELL * 24, i = Math.floor(x / B), j = Math.floor(z / B), k = i * 65536 + j; let a = this.big.get(k); if (a) return a;
    a = this.list.filter((p) => { const r = Math.hypot(p.hl, p.hw) + 2 * COURT.CELL; return p.c[0] > i * B - r && p.c[0] < (i + 1) * B + r && p.c[1] > j * B - r && p.c[1] < (j + 1) * B + r; }); this.big.set(k, a); return a;
  }
  // nothing grows there
  on(x, z, room = 0.2) { if (!this.list.length) return false; for (const p of this.near(x, z)) { if (!this.up(p)) continue; if (p.kind !== 'play') { if (inBox(p, x, z, room)) return true; } else for (const t of p.toys) if (Math.hypot(t.x - x, t.z - z) < TOYS[t.kind].R + room) return true; } return false; }
  // the shadows of a playground's things, as Gardens.shade passes them on
  darks(x, z, r) { const out = []; if (this.meshes.length && !(this.o.snow && this.o.snow())) for (const p of this.list) if (p.kind === 'play' && p.up) for (const t of p.toys) if (Math.hypot(t.x - x, t.z - z) < r) out.push({ x: t.x, z: t.z, up: COURT.UP, dark: TOYS[t.kind].DARK }); return out; }
  // what a rider at (x, y, z) has run into
  hit(x, y, z) {
    if (!this.list.length) return null; for (const p of this.near(x, z)) {
      if (!this.up(p) || !inBox(p, x, z, 3)) continue; const g = this.o.ground(x, z); if (g == null || y > g + 3.2 || y < g - 1.5) continue; const seg = (a, b, r) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) < r; };
      if (p.kind === 'play') { for (const t of p.toys) if (Math.hypot(t.x - x, t.z - z) < TOYS[t.kind].HIT + 0.15 && y < g + TOYS[t.kind].H) return TOYS[t.kind].name; continue; }
      const H = COURT[p.kind].fence; if (H && y < g + H - 0.1) for (const [a, b] of (p.wire ||= fenceOf(p))) if (seg(a, b, 0.2)) return 'a fence';
      for (const q of p.courts) {
        if (p.kind === 'foot') { const w = q.hl > 38 ? 3.66 : 2.5; if (y < g + 2.3) for (const s of [1, -1]) for (const k of [1, -1]) if (seg(spot(q, s * q.hl, k * w), spot(q, s * (q.hl + 1.2), k * w), 0.2)) return 'a goal'; }
        else if (p.kind === 'ball') { for (const s of q.one ? [1] : [1, -1]) if (seg(spot(q, s * (q.hl + 0.6), 0), spot(q, s * (q.hl + 0.6), 0), 0.25)) return 'a post'; }
        else if (p.kind === 'beach') { for (const s of [1, -1]) if (seg(spot(q, 0, s * (q.hw + 0.7)), spot(q, 0, s * (q.hw + 0.7)), 0.25)) return 'a post'; }
        else if (y < g + 0.85 && !(this.o.snow && this.o.snow()) && seg(spot(q, 0, -q.hw - 0.9), spot(q, 0, q.hw + 0.9), 0.15)) return 'a net';
      }
    }
    return null;
  }
  update(x, z) { if (!this.list.length || this.work || this.here && Math.hypot(x - this.here[0], z - this.here[1]) < COURT.MOVE && !(this.wait && performance.now() > this.wait)) return; this.here = [x, z]; this.wait = 0; this.work = this.make(x, z); }
  tick() { if (this.work && this.work.next().done) this.work = null; }
  *make(x, z) {
    const R = COURT.R[this.q], g = floorGeo(), m = M(), w = W(), snow = !!(this.o.snow && this.o.snow()); let all = true, t0 = performance.now();
    for (const p of this.list) {
      if (Math.hypot(p.c[0] - x, p.c[1] - z) - p.hl > R) continue; if (!this.up(p)) { if (p.up === undefined) all = false; continue; }
      const a = floorGeo(), b = M(), c = W(); if (!buildFloor(p, this.o.ground, a, p.toys) || !buildStands(p, this.o.ground, b, c, { region: this.o.region, snow, toys: p.toys })) { all = false; continue; }
      if (!snow) for (const k in a) for (const v of a[k]) g[k].push(v); for (const k in b) for (const v of b[k]) m[k].push(v); for (const k in c) for (const v of c[k]) w[k].push(v);
      if (performance.now() - t0 > 0.7) { yield; t0 = performance.now(); }
    }
    yield; const old = this.meshes, geo = (o) => { const G = new THREE.BufferGeometry(); for (const [k, [a, n]] of Object.entries(o)) G.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); return G; }, T = (this.mats ||= [floorMaterial(), wettenAs(new THREE.MeshLambertMaterial({ vertexColors: true }), 'roof', 0), netMaterial()]); this.meshes = [];
    const add = (G, mat, name) => { G.computeBoundingSphere(); const s = new THREE.Mesh(G, mat); s.name = name; s.matrixAutoUpdate = false; s.receiveShadow = true; s.frustumCulled = true; this.root.add(s); this.meshes.push(s); return s; };
    if (g.pos.length) { const G = geo({ position: [g.pos, 3], at: [g.at, 4], size: [g.size, 4] }); G.computeVertexNormals(); add(G, T[0], 'courts'); }
    if (m.pos.length) add(geo({ position: [m.pos, 3], normal: [m.nor, 3], color: [m.col, 3] }), T[1], 'court-stands').castShadow = true;
    if (w.pos.length) add(geo({ position: [w.pos, 3], normal: [w.nor, 3], net: [w.net, 3] }), T[2], 'court-nets').renderOrder = 2;
    for (const o of old) { this.root.remove(o); o.geometry.dispose(); } if (!all) this.wait = performance.now() + 1500;   // (ground still coming in)
  }
  clear() { for (const o of this.meshes) { this.root.remove(o); o.geometry.dispose(); } this.meshes = []; }
  dispose() { this.clear(); this.list = []; for (const m of this.mats || []) m.dispose(); this.mats = null; }
}
