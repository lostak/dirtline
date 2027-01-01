// Hay meadows: what the map has as a meadow beside the trails is grass that somebody mows. In some the hay is made and lies in bales, wrapped or
// bare as they do it there, a few of them lined up at the edge; in some it is cut and lies drying in rows; in Tyrol it hangs on poles;
// in others it still stands. Which, the meadow says, and where each bale lies goes by the map and the lie of the land, so everybody has the same.
// Baked for the featured parks (scripts/bake-hay.mjs), and only fetched there (src/hay-at.js). Placing is pure (tested); Hay draws what is near
// you as one mesh.
import * as THREE from '../vendor/three.module.min.js';
import { unpackLine } from './geo.js';
import { lot } from './house-style.js';
import { wettenAs } from './rain.js';

export const HAY = {
  STAGE: [['bales', 0.46], ['rows', 0.26], ['stands', 0.28]],   // what share of the meadows is how far
  PARCEL: [24000, 150, 85],   // m2 past which a meadow is several people's, each as far as they are; m of a parcel along and across
  EDGE: 5, ROW: 8.5, STEP: [19, 10], MANY: 3000,   // m a bale keeps from the edge; from one row of cut hay to the next (a bale lies on every second); along it from one bale to the next: this and up to so much more; bales to a meadow at the most
  STEEP: { bale: 0.24, block: 0.3, pole: 0.6, row: 0.42 },     // no steeper (rise over run): a round one would be off
  R: 0.66, LONG: 1.22, BLOCK: [1.1, 0.45, 0.42], POLE: 1.95,   // m: a round bale; half a square one; how high the hay on a pole is
  LINE: [5, 4], LINED: 0.45,                    // bales side by side at the edge: this many and up to so many more; the share of meadows with them
  ROOM: 2.6,                                    // m from a trail's edge
  SWATH: [0.62, 0.24, 2.4],                     // m: a row of cut hay: half as wide, as high, in pieces so long
  TRIES: 4,                                     // asked so often for the photo and it isn't in: it won't be, and nothing says there is a wood
  WOOD: 0.3, CELL: 6,                           // so much of the photo's trees within 4 m, and it lies in the wood: not there
  DRAW: { low: [170, 60], medium: [260, 100], high: [380, 150] }, NEAR: 60, MOVE: 26,   // m: bales are drawn so far, rows of hay so far; nearer than NEAR a bale is round
  // how it is done where: [kind, share, colours]
  LOOK: {
    alps: [['wrap', 0.6, ['#e6e9e2', '#e6e9e2', '#b4cfae']], ['bale', 0.4, ['#cdb67c', '#c2a96c']]],
    tyrol: [['wrap', 0.42, ['#e6e9e2', '#e6e9e2', '#b4cfae']], ['pole', 0.38, ['#a89a62', '#9d8f58']], ['bale', 0.2, ['#cdb67c', '#c2a96c']]],
    sauerland: [['wrap', 0.7, ['#dfe6da', '#93b58c', '#93b58c']], ['bale', 0.3, ['#cbb47a']]],
    highlands: [['wrap', 0.75, ['#23252a', '#23252a', '#9db596']], ['bale', 0.25, ['#c6b27c']]],
    nordic: [['wrap', 0.9, ['#e9ebe6', '#e9ebe6', '#dfe3dc']], ['bale', 0.1, ['#cdb67c']]],
    riviera: [['bale', 1, ['#d2b871', '#c9ad66']]],
    other: [['bale', 0.65, ['#cdb36f', '#bfa35f']], ['block', 0.35, ['#d0b878', '#c4aa68']]],
  },
  FRESH: ['#8f9c5e', '#a5a26c', '#b5a878'],     // cut hay, the first day .. the third
};
const H = HAY, TAU = Math.PI * 2, TMP = [];
export const lookOf = (region, lon = 0) => H.LOOK[region === 'alps' && lon > 10.6 ? 'tyrol' : region] || H.LOOK.other;

// ---------- the meadows ----------
export function readHay(raw, frame) {
  return raw.fields.map((L) => {
    const rings = L.map((t) => unpackLine(t).map((p) => { const q = frame.toLocal(p.lat, p.lon); return [q.x, q.z]; })), box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [x, z] of rings[0]) { box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], z); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], z); }
    // (known by where it is, by two of its corners as two may share one, so that a meadow more in the file changes no other)
    const raw0 = unpackLine(L[0]), p = raw0[0], q = raw0[raw0.length >> 1], id = Math.round(p.lat * 1e5) * 31 + Math.round(p.lon * 1e5) + Math.round(q.lat * 1e5) * 17 + Math.round(q.lon * 1e5) * 7 | 0; const P = rings[0]; let a = 0, best = 0, way = [1, 0]; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const dx = P[i][0] - P[j][0], dz = P[i][1] - P[j][1], l = Math.hypot(dx, dz); a += P[j][0] * P[i][1] - P[i][0] * P[j][1]; if (l > best) { best = l; way = [dx / l, dz / l]; } }
    return { id, rings, box, way, big: Math.abs(a / 2) > H.PARCEL[0], stage: share(H.STAGE, lot(id, 1)) };
  });
}
const share = (list, r) => { for (const [k, s] of list) if ((r -= s) < 0) return k; return list.at(-1)[0]; };
// how far whoever mows it has got at (x, z)
export function stageAt(f, x, z) { if (!f.big) return f.stage; const [a, b] = f.way, X = x - f.box[0], Z = z - f.box[1], i = Math.floor((X * a + Z * b) / H.PARCEL[1]), j = Math.floor((Z * a - X * b) / H.PARCEL[2]); return share(H.STAGE, lot(f.id, 7000 + i * 211 + j)); }
// how far (x, z) is inside a meadow (m, below 0 outside)
export function depthOf(f, x, z) {
  let best = Infinity, on = false; for (const P of f.rings) for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [ax, az] = P[j], [cx, cz] = P[i], dx = cx - ax, dz = cz - az, l = dx * dx + dz * dz, t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)) : 0, X = x - ax - dx * t, Z = z - az - dz * t; best = Math.min(best, X * X + Z * Z);
    if ((az > z) !== (cz > z) && x < (cx - ax) * (z - az) / (cz - az) + ax) on = !on;
  } return (on ? 1 : -1) * Math.sqrt(best);
}
// the way it is mown: along the slope where there is one, else along its longest side. null while the ground is not in
export function mownAlong(f, ground) {
  const [a, b, c, d] = f.box, x = (a + c) / 2, z = (b + d) / 2, e = Math.max(12, Math.min(40, (c - a) / 5, (d - b) / 5)), G = [ground(x + e, z), ground(x - e, z), ground(x, z + e), ground(x, z - e)]; if (G.some((v) => v == null)) return null;
  const gx = (G[0] - G[1]) / (2 * e), gz = (G[2] - G[3]) / (2 * e), g = Math.hypot(gx, gz); if (g > 0.05) return [-gz / g, gx / g];
  return f.way;
}
const slopeAt = (ground, x, z, e = 1.4) => { const G = [ground(x + e, z), ground(x - e, z), ground(x, z + e), ground(x, z - e)]; return G.some((v) => v == null) ? null : Math.hypot(G[0] - G[1], G[2] - G[3]) / (2 * e); };
// what lies on a meadow whose hay is made: [{ kind, x, z, yaw (its axis), hue, big }]. null while the ground is not in.
// o: { ground(x, z) -> m or null, free(x, z, r): nothing of the map or the trails there, look: lookOf }
export function planBales(f, o) { const it = baleWalk(f, o); let r; while (!(r = it.next()).done); return r.value; }
// the same, a row at a time
export function* baleWalk(f, o) {
  if (f.stage !== 'bales' && !f.big) return []; const u = mownAlong(f, o.ground); if (!u) return null; const kind = share(o.look, lot(f.id, 2)), hues = o.look.find((l) => l[0] === kind)[2], hue = hues[Math.floor(lot(f.id, 3) * hues.length)], out = [];
  const [ux, uz] = u, x0 = (f.box[0] + f.box[2]) / 2, z0 = (f.box[1] + f.box[3]) / 2, half = Math.hypot(f.box[2] - f.box[0], f.box[3] - f.box[1]) / 2, gap = H.ROW * (kind === 'pole' ? 1 : 2), step = kind === 'pole' ? 9 : H.STEP[0], more = kind === 'pole' ? 5 : H.STEP[1], big = 0.92 + 0.14 * lot(f.id, 4);
  const put = (x, z, yaw, k) => { if (stageAt(f, x, z) !== 'bales' || depthOf(f, x, z) < H.EDGE || !o.free(x, z, kind === 'block' ? 1.3 : 0.9)) return true; const s = slopeAt(o.ground, x, z); if (s == null) return false; if (s <= H.STEEP[kind === 'wrap' ? 'bale' : kind]) out.push({ kind, x, z, yaw, hue, big: big * (0.97 + 0.06 * lot(f.id, k + 7)) }); return true; };
  // side by side at the edge first, along its longest side
  if (kind !== 'pole' && lot(f.id, 5) < H.LINED) { const P = f.rings[0]; let b = 0, L = null; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const l = Math.hypot(P[i][0] - P[j][0], P[i][1] - P[j][1]); if (l > b) { b = l; L = [P[j], P[i]]; } }
    const n = H.LINE[0] + Math.floor(lot(f.id, 6) * (H.LINE[1] + 1)), w = kind === 'block' ? 2.35 : H.LONG + 0.06; if (b > n * w + 14) { const dx = (L[1][0] - L[0][0]) / b, dz = (L[1][1] - L[0][1]) / b, s0 = 7 + (b - 14 - n * w) * lot(f.id, 8), side = depthOf(f, (L[0][0] + L[1][0]) / 2 - dz * 2, (L[0][1] + L[1][1]) / 2 + dx * 2) > 0 ? 1 : -1;
      for (let i = 0; i < n; i++) { const s = s0 + i * w, x = L[0][0] + dx * s - dz * side * (H.EDGE + 1.2), z = L[0][1] + dz * s + dx * side * (H.EDGE + 1.2); if (!put(x, z, Math.atan2(dx, dz), 900 + i)) return null; } } }
  const lined = out.slice(), rows = Math.ceil(half / gap); for (let r = -rows; r <= rows && out.length < H.MANY; r++) { yield; for (let s = -half + step * lot(f.id, 400 + r), k = 0; s < half && out.length < H.MANY; k++) {
    const q = (r + rows) * 97 + k + 1000, l = r * gap + (lot(f.id, q) - 0.5) * 1.2, x = x0 + ux * s - uz * l, z = z0 + uz * s + ux * l; s += step + more * lot(f.id, q + 50000);
    if (x < f.box[0] || x > f.box[2] || z < f.box[1] || z > f.box[3] || lined.some((b) => Math.hypot(b.x - x, b.z - z) < 4)) continue; if (!put(x, z, Math.atan2(ux, uz) + (lot(f.id, q + 9000) - 0.5) * 1.1, q)) return null;
  } }
  return out;
}

// ---------- shapes ----------
// pos, normal, colour, and where in the picture (u, v): the left half is hay lying along v, the right upper quarter a bale's end, the lower one film
export const hayGeo = () => ({ pos: [], nor: [], col: [], uv: [], idx: [] });
const rgb = new Map(), hexOf = (h) => { let c = rgb.get(h); if (!c) rgb.set(h, (c = new THREE.Color(h).toArray())); return c; };
const vert = (g, p, n, c, k, u, v) => { g.pos.push(p[0], p[1], p[2]); g.nor.push(n[0], n[1], n[2]); g.col.push(c[0] * k * 1.7, c[1] * k * 1.7, c[2] * k * 1.7); g.uv.push(u, v); return g.pos.length / 3 - 1; };
// a round bale on the ground between its two ends' heights; near: with its edges rounded
export function putBale(g, b, ground, near) {
  const r = H.R * b.big, L = H.LONG / 2, dx = Math.sin(b.yaw), dz = Math.cos(b.yaw), A = ground(b.x - dx * L * 0.8, b.z - dz * L * 0.8), B = ground(b.x + dx * L * 0.8, b.z + dz * L * 0.8); if (A == null || B == null) return false;
  const s = Math.hypot(1.6 * L, B - A), ax = [dx * 1.6 * L / s, (B - A) / s, dz * 1.6 * L / s], sd = [dz, 0, -dx], up = [ax[1] * sd[2] - ax[2] * sd[1], ax[2] * sd[0] - ax[0] * sd[2], ax[0] * sd[1] - ax[1] * sd[0]], c = [b.x, (A + B) / 2 + r - 0.05, b.z], wrap = b.kind === 'wrap', C = hexOf(b.hue), n = near ? 16 : 8;
  const at = (a, R, l) => { const q = Math.cos(a) * R, w = Math.sin(a) * R; return [0, 1, 2].map((i) => c[i] + sd[i] * q + up[i] * w + ax[i] * l); }, dir = (a, e) => { const m = Math.sqrt(1 - e * e), q = Math.cos(a) * m, w = Math.sin(a) * m; return [0, 1, 2].map((i) => sd[i] * q + up[i] * w + ax[i] * e); };
  const bev = wrap ? 0.13 : 0.05, rings = near ? [[r - bev, -L, -0.8], [r, -L + bev, -0.15], [r, L - bev, 0.15], [r - bev, L, 0.8]] : [[r, -L, 0], [r, L, 0]], shade = (a) => 0.72 + 0.28 * Math.min(1, (Math.sin(a) + 1) / 0.7);   // (dark where it stands)
  const U = wrap ? (t) => 0.53 + 0.44 * t : (t) => 0.02 + 0.44 * t, W = wrap ? (l) => 0.03 + 0.44 * (l / H.LONG + 0.5) : (l) => l * 0.35 + b.x, base = g.pos.length / 3;
  for (const [R, l, e] of rings) for (let k = 0; k <= n; k++) { const a = k / n * TAU; vert(g, at(a, R, l), dir(a, e), C, shade(a), U(Math.abs(k / n * 2 - 1)), W(l)); }
  const w = n + 1; for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < n; k++) { const p = base + i * w + k; g.idx.push(p, p + 1, p + w, p + 1, p + w + 1, p + w); }
  for (const e of [-1, 1]) { const N = ax.map((v) => v * e), R = rings[0][0], m = vert(g, at(0, 0, L * e), N, C, wrap ? 1 : 0.9, wrap ? 0.75 : 0.75, wrap ? 0.25 : 0.75), o = g.pos.length / 3; for (let k = 0; k <= n; k++) { const a = k / n * TAU; vert(g, at(a, R, L * e), N, C, (wrap ? 0.96 : 0.86) * (0.8 + 0.2 * shade(a)), 0.75 + Math.cos(a) * 0.235, (wrap ? 0.25 : 0.75) + Math.sin(a) * 0.235); } for (let k = 0; k < n; k++) if (e > 0) g.idx.push(m, o + k, o + k + 1); else g.idx.push(m, o + k + 1, o + k); }
  return true;
}
// a square one: two strings round it
export function putBlock(g, b, ground) {
  const [hl, hh, hw] = H.BLOCK, dx = Math.sin(b.yaw), dz = Math.cos(b.yaw), A = ground(b.x - dx * hl * 0.8, b.z - dz * hl * 0.8), B = ground(b.x + dx * hl * 0.8, b.z + dz * hl * 0.8); if (A == null || B == null) return false; const s = Math.hypot(1.6 * hl, B - A), X = [dx * 1.6 * hl / s, (B - A) / s, dz * 1.6 * hl / s], Z = [dz, 0, -dx], Y = [X[1] * Z[2] - X[2] * Z[1], X[2] * Z[0] - X[0] * Z[2], X[0] * Z[1] - X[1] * Z[0]], c = [b.x, (A + B) / 2 + hh - 0.04, b.z], C = hexOf(b.hue);
  const P = (i, j, k) => [0, 1, 2].map((q) => c[q] + X[q] * i + Y[q] * j + Z[q] * k), face = (Q, N, lens) => { const f = Q.map((p, i) => vert(g, p, N, C, i < 2 ? lens[2] : lens[3], [0.02, 0.02 + lens[0], 0.02 + lens[0], 0.02][i], [0, 0, lens[1], lens[1]][i] + b.x)); g.idx.push(f[0], f[2], f[1], f[0], f[3], f[2]); }, neg = (v) => v.map((q) => -q);
  face([P(-hl, -hh, hw), P(hl, -hh, hw), P(hl, hh, hw), P(-hl, hh, hw)], Z, [0.44, 0.5, 0.66, 1]); face([P(hl, -hh, -hw), P(-hl, -hh, -hw), P(-hl, hh, -hw), P(hl, hh, -hw)], neg(Z), [0.44, 0.5, 0.66, 1]); face([P(-hl, hh, hw), P(hl, hh, hw), P(hl, hh, -hw), P(-hl, hh, -hw)], Y, [0.44, 0.5, 1, 1]);
  face([P(hl, -hh, hw), P(hl, -hh, -hw), P(hl, hh, -hw), P(hl, hh, hw)], X, [0.2, 0.5, 0.66, 1]); face([P(-hl, -hh, -hw), P(-hl, -hh, hw), P(-hl, hh, hw), P(-hl, hh, -hw)], neg(X), [0.2, 0.5, 0.66, 1]); return true;
}
// hay hung on a pole to dry: shaggy, wide at the shoulders, its foot off the ground
export function putPole(g, b, ground, near) {
  const y = ground(b.x, b.z); if (y == null) return false; const C = hexOf(b.hue), n = near ? 9 : 6, T = [[0.3, 0.42, 0.5], [0.62, 0.56, 0.75], [1.15, 0.47, 0.95], [1.62, 0.3, 1.05], [H.POLE, 0.05, 1.1]], base = g.pos.length / 3, tall = b.big, tilt = [(lot(Math.round(b.x * 10), 1) - 0.5) * 0.12, (lot(Math.round(b.z * 10), 2) - 0.5) * 0.12];
  T.forEach(([h, r, k], i) => { for (let q = 0; q <= n; q++) { const a = (q % n) / n * TAU + b.yaw, R = r * (1 + 0.26 * (lot(Math.round(b.x * 7) + (q % n), i * 13 + 3) - 0.5)); vert(g, [b.x + Math.cos(a) * R + tilt[0] * h, y + h * tall, b.z + Math.sin(a) * R + tilt[1] * h], [Math.cos(a) * 0.9, 0.44, Math.sin(a) * 0.9], C, k * (0.94 + 0.12 * lot(q % n, i)), 0.02 + 0.44 * Math.abs(q / n * 2 - 1), h * 0.55 + b.x); } });
  const w = n + 1; for (let i = 0; i + 1 < T.length; i++) for (let q = 0; q < n; q++) { const p = base + i * w + q; g.idx.push(p, p + w, p + 1, p + 1, p + w, p + w + 1); }
  // the pole's foot
  const c = hexOf('#6d5a42'), o = g.pos.length / 3; for (const h of [-0.2, 0.5]) for (let q = 0; q <= 4; q++) { const a = q / 4 * TAU; vert(g, [b.x + Math.cos(a) * 0.045 + tilt[0] * h, y + h, b.z + Math.sin(a) * 0.045 + tilt[1] * h], [Math.cos(a), 0, Math.sin(a)], c, 0.8, 0.1 + q * 0.02, h); } for (let q = 0; q < 4; q++) g.idx.push(o + q, o + q + 5, o + q + 1, o + q + 1, o + q + 5, o + q + 6); return true;
}
const PUT = { bale: putBale, wrap: putBale, block: putBlock, pole: putPole };
// the rows of cut hay of a meadow within R m of (x, z). false while some of the ground is not in
export function putRows(g, f, x, z, R, o) { const it = rowWalk(g, f, x, z, R, o); let r; while (!(r = it.next()).done); return r.value; }
// the same, a row at a time
export function* rowWalk(g, f, x, z, R, o) {
  const u = mownAlong(f, o.ground); if (!u) return false; const [ux, uz] = u, x0 = (f.box[0] + f.box[2]) / 2, z0 = (f.box[1] + f.box[3]) / 2, a = (x - x0) * ux + (z - z0) * uz, c = -(x - x0) * uz + (z - z0) * ux, C = hexOf(H.FRESH[Math.floor(lot(f.id, 9) * H.FRESH.length)]), [W, T, S] = H.SWATH; let all = true;
  for (let r = Math.ceil((c - R) / H.ROW); r <= (c + R) / H.ROW; r++) {
    yield;
    const l0 = r * H.ROW, span = Math.sqrt(Math.max(0, R * R - (l0 - c) ** 2)); let last = -1;
    for (let i = Math.ceil((a - span) / S); i <= (a + span) / S; i++) {
      const k = r * 5003 + i, s = i * S, l = l0 + 0.5 * Math.sin(s * 0.11 + r) + (lot(f.id, k) - 0.5) * 0.22, X = x0 + ux * s - uz * l, Z = z0 + uz * s + ux * l;
      if (X < f.box[0] || X > f.box[2] || Z < f.box[1] || Z > f.box[3] || stageAt(f, X, Z) !== 'rows' || depthOf(f, X, Z) < 2.5 || !o.free(X, Z, 0.7)) { last = -1; continue; } const w = W * (0.8 + 0.4 * lot(f.id, k + 77)), h = T * (0.7 + 0.6 * lot(f.id, k + 991)), Y = [w, 0, -w].map((e) => o.ground(X - uz * e, Z + ux * e)); if (Y.includes(null) || Y.includes(undefined)) { all = false; last = -1; continue; }
      if (Math.abs(Y[0] - Y[2]) / (2 * w) > H.STEEP.row) { last = -1; continue; } const v = s * 0.42, tone = 0.88 + 0.24 * lot(f.id, k + 5), q = vert(g, [X - uz * w, Y[0] + 0.015, Z + ux * w], [-uz * 0.6, 0.8, ux * 0.6], C, tone * 0.7, 0.03, v); vert(g, [X, Y[1] + h, Z], [0, 1, 0], C, tone, 0.24, v); vert(g, [X + uz * w, Y[2] + 0.015, Z - ux * w], [uz * 0.6, 0.8, -ux * 0.6], C, tone * 0.7, 0.46, v);
      if (last >= 0) g.idx.push(last, q, last + 1, last + 1, q, q + 1, last + 1, q + 1, last + 2, last + 2, q + 1, q + 2); last = q;
    }
  }
  return all;
}

// ---------- the picture ----------
// grey, for the colours to go over: hay lying along v (left half, meets itself above and below), a bale's end, wrinkled film
export function hayPixels(N = 256) {
  // (its middle grey is 1 / 1.7 of white, in light: see vert)
  const px = new Uint8ClampedArray(N * N * 4), v = new Float32Array(N * N).fill(0.62), M = N / 2; let q = 7; const rnd = () => { q = (Math.imul(q, 1103515245) + 12345) & 0x7fffffff; return q / 0x7fffffff; };
  for (let i = 0; i < 2600; i++) { let x = rnd() * M, y = rnd() * N; const lean = (rnd() - 0.5) * 0.9, len = 10 + rnd() * 34, t = rnd() < 0.4 ? -0.34 : 0.24 + rnd() * 0.3; for (let k = 0; k < len; k++) { const X = Math.floor(x), Y = ((Math.floor(y) % N) + N) % N; if (X < 0 || X >= M) break; v[Y * N + X] += (0.62 + t - v[Y * N + X]) * 0.6; y++; x += lean; } }
  for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) { const X = (x + 0.5) / M * 2 - 1, Y = (y + 0.5) / M * 2 - 1, r = Math.hypot(X, Y), a = Math.atan2(Y, X) / TAU, turn = r * 13 + a; v[(y + M) * N + x + M] = 0.6 + 0.2 * Math.sin(turn * TAU) * Math.min(1, r * 4) + (rnd() - 0.5) * 0.34;
    v[y * N + x + M] = 0.9 + 0.045 * Math.sin(Y * 21 + 2.2 * Math.sin(X * 5)) + 0.04 * Math.sin((X * 9 + Y * 6) + 3 * Math.sin(Y * 4)) + (rnd() - 0.5) * 0.02; }
  for (let i = 0; i < N * N; i++) { const x = i % N, film = x >= M && i < N * M, c = Math.round(Math.min(1, Math.max(0.12, film ? v[i] * 0.86 : v[i] + 0.17)) * 255); px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = c; px[i * 4 + 3] = 255; } return px;
}
function hayMaterial() {
  const t = new THREE.DataTexture(new Uint8Array(hayPixels().buffer), 256, 256, THREE.RGBAFormat); t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return wettenAs(new THREE.MeshLambertMaterial({ vertexColors: true, map: t }), 'roof', 0, 'bark');
}

export class Hay {
  // o: { ground(x, z) -> m or null, free(x, z, r), look, snow(), wood(x, z): trees there, by the photo (undefined: not known yet) }
  constructor(root, o) { this.root = root; this.o = o; this.fields = []; this.cells = new Map(); this.mesh = this.mat = this.here = this.work = null; this.q = 'low'; this.wait = this.tries = 0; this.out = []; }
  setQuality(name) { const q = H.DRAW[name] ? name : 'low'; if (q !== this.q) { this.q = q; this.here = null; } }
  set(fields) { if (fields) this.fields = fields; for (const f of this.fields) f.lies = null; this.cells.clear(); this.here = this.work = null; this.wait = 0; }
  // how far the meadow at (x, z) is, or null: looked up in small squares: thousands of blades ask
  at(x, z) {
    const C = H.CELL, i = Math.floor(x / C), j = Math.floor(z / C), k = i * 65536 + j; let f = this.cells.get(k); if (f !== undefined) return f; f = null; const X = (i + 0.5) * C, Z = (j + 0.5) * C;
    for (const m of this.fields) if (X > m.box[0] && X < m.box[2] && Z > m.box[1] && Z < m.box[3] && depthOf(m, X, Z) > 1) { f = stageAt(m, X, Z); break; } if (this.cells.size > 40000) this.cells.clear(); this.cells.set(k, f); return f;
  }
  // the grass is cut there
  mown(x, z) { const f = this.fields.length && !this.o.snow() ? this.at(x, z) : null; return !!f && f !== 'stands'; }
  update(x, z) { if (!this.fields.length || this.work || this.here && Math.hypot(x - this.here[0], z - this.here[1]) < H.MOVE && this.white === this.o.snow() && !(this.wait && performance.now() > this.wait)) return; this.here = [x, z]; this.wait = 0; this.work = this.make(x, z); }
  tick() { if (this.work && this.work.next().done) this.work = null; }
  *make(x, z) {
    const [R, near] = H.DRAW[this.q], snow = this.white = this.o.snow(), g = hayGeo(), out = []; let all = true, t0 = performance.now();
    if (!snow) for (const f of this.fields) {
      const away = Math.hypot(Math.max(f.box[0] - x, 0, x - f.box[2]), Math.max(f.box[1] - z, 0, z - f.box[3])); if (away > R || f.stage === 'stands' && !f.big) continue; if (performance.now() - t0 > 0.7) { yield; t0 = performance.now(); }
      if (f.big || f.stage === 'rows') { if (away < near) { const it = rowWalk(g, f, x, z, near, this.o); let r; while (!(r = it.next()).done) if (performance.now() - t0 > 0.7) { yield; t0 = performance.now(); } if (!r.value) all = false; } if (!f.big) continue; }
      if (!f.lies) { const it = baleWalk(f, this.o); let r; while (!(r = it.next()).done) if (performance.now() - t0 > 0.7) { yield; t0 = performance.now(); } f.lies = r.value; }
      const L = f.lies; if (!L) { all = false; continue; }
      for (const b of L) { const d = Math.hypot(b.x - x, b.z - z); if (d > R) continue; const w = Math.max(...[[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4]].map(([i, j]) => { const v = this.o.wood(b.x + i, b.z + j); return v === undefined ? NaN : v; })); if (w !== w && this.tries < H.TRIES) { all = false; continue; } if (w > H.WOOD) continue; if (PUT[b.kind](g, b, this.o.ground, d < H.NEAR + H.MOVE)) out.push(b); else all = false; }
    }
    yield; const old = this.mesh; this.mesh = null; this.out = out;
    if (g.idx.length) { const G = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', g.pos, 3], ['normal', g.nor, 3], ['color', g.col, 3], ['uv', g.uv, 2]]) G.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); G.setIndex(g.idx); G.computeBoundingSphere(); const m = this.mesh = new THREE.Mesh(G, this.mat ||= hayMaterial()); m.name = 'hay'; m.matrixAutoUpdate = false; m.castShadow = m.receiveShadow = true; this.root.add(m); }
    if (old) { this.root.remove(old); old.geometry.dispose(); } this.tries = all ? 0 : this.tries + 1; if (!all) this.wait = performance.now() + 1500;   // (ground or photo still coming in)
  }
  // the shade under them, as Gardens.shade passes it on
  darks(x, z, r) { const L = []; for (const b of this.out) if (Math.hypot(b.x - x, b.z - z) < r) L.push({ x: b.x, z: b.z, up: 0.02, dark: b.kind === 'pole' ? [0.6, 1.4] : [0.8, 0.9] }); return L; }
  // what a rider at (x, y, z) has run into
  hit(x, y, z) { for (const b of this.out) { const d = Math.hypot(b.x - x, b.z - z); if (d > 1.3) continue; const g = this.o.ground(b.x, b.z), r = b.kind === 'pole' ? 0.5 : b.kind === 'block' ? 0.8 : 0.72; if (d < r + 0.15 && g != null && y < g + (b.kind === 'pole' ? 1.7 : b.kind === 'block' ? 0.8 : 1.15)) return b.kind === 'pole' ? 'a haystack' : 'a hay bale'; } return null; }
  clear() { if (this.mesh) { this.root.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh = null; } this.out = []; this.here = this.work = null; }
  dispose() { this.clear(); this.fields = []; this.cells.clear(); if (this.mat) { this.mat.map.dispose(); this.mat.dispose(); } this.mat = null; }
}
