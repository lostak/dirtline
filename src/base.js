// The foot of a lift, where everybody comes back to: a yard of worn gravel round the way in, and on it bike racks with bikes, tables
// under umbrellas, feather flags, a few riders, and a big board with this park's own trails, lifts and hills painted on it. Laid out
// from the lift itself, so it is the same for everybody; whatever stands in the way of a trail, a road or a house is left out.
// Local frame: x across the lift, +z up the line, the way in on -x (src/lifts.js floor)
import * as THREE from '../vendor/three.module.min.js';
import { LIFT, Shape, TINT, hall } from './lifts.js';
import { bikeOn } from './cars.js';
import { wettenAs, WET_U } from './rain.js';
import { grained } from './woodgrain.js';
import { hashStr, rng } from './geo.js';

export const TERRACE = { OUT: 3.15, EACH: 3.5, MOST: 3, R: 1.5, CELL: 60, SHOW: 110, DROP: 140, SLOPE: 0.2 };   // m: tables before a café: how far from its wall, wall for each, how many
export const BASE = {
  ROOM: 19.5,                       // m round a lift's ends that trees stay out of (World.liftFoot); everything keeps inside
  SHOW: 230, DROP: 290,             // m: put up within, let go of beyond
  DEEP: 9.5, QUEUE: 6.4,            // m: the yard behind the station, and along the way in
  STEEP: 0.2, LEVEL: 0.24,          // no yard where the ground falls more than this from end to end; nothing on it stands on more
  NEAR: 700,                        // m: the trails that come this near are the board's
  BOARD: [3.4, 2.3], PX: [768, 512], GRID: [64, 42],
  SHIFT: [[0, 0], [2.6, 0], [-2.6, 0], [0, 2.2], [5.2, 0], [-5.2, 0]],   // m: places tried for a thing
};
// what there is: r: how much room it takes (m), what: what you hit; at: its place, from the station's half width X and its back Z
const THINGS = [
  { kind: 'board', r: 1.9, what: 'the map board', at: (X, Z) => [-X - 6.2, Z - 7.9, 0] },
  { kind: 'rack', r: 2.2, what: 'a bike rack', at: (X, Z) => [-0.4, Z - 7.7, 0] },
  { kind: 'table', r: 1.35, what: 'a picnic table', at: (X, Z) => [X + 2.6, Z - 6.6, 0.3] },
  { kind: 'table', r: 1.35, what: 'a picnic table', at: (X, Z) => [X + 5.6, Z - 3.4, -0.5] },
  { kind: 'rack', r: 2.2, what: 'a bike rack', at: (X, Z) => [-X - 10.2, 0.5, Math.PI / 2] },
  { kind: 'flag', r: 0.35, what: 'a flag', at: (X, Z) => [-X - 10.4, Z - 4.4, 0] },
  { kind: 'flag', r: 0.35, what: 'a flag', at: (X, Z) => [-X - 10.6, Z - 1, 0] },
  { kind: 'flag', r: 0.35, what: 'a flag', at: (X, Z) => [X + 7.4, Z - 7.6, 0] },
];
const FOLK = [['astride', (X, Z) => [-X - 5, Z - 2.4, 2.4]], ['astride', (X, Z) => [-X - 7, Z - 0.6, 0.9]], ['astride', (X, Z) => [X + 0.6, Z - 4.4, -2.2]]];   // yaw in the local frame

// P: a lift as planned (src/lifts.js planLift). ground(x, z) -> height or null; free(x, z, r): room for something r m round.
// Returns { id, x, y, z, dx, dz, yard: [roads], things: [{ kind, x, y, z, yaw, r, h, what }], folk: [{ x, z, yaw, pose, kit, u }] } or null
export function planBase(P, ground, free) {
  if (P.kind === 'drag') return null; const t = P.towers[0], X = LIFT[P.kind].half + 1.7, d = hall(P.kind), Z = -0.65 * d - 2.4, at = (x, z) => [t.x + x * t.dz + z * t.dx, t.z - x * t.dx + z * t.dz], yaw0 = Math.atan2(t.dx, t.dz), u = rng(hashStr(`${P.id}/base`));
  const g = (x, z) => ground(...at(x, z)), zc = Z - BASE.DEEP / 2, qx = -X - 7.2, strips = [[[-X - 8, zc], [X + 5.4, zc], BASE.DEEP], [[qx, zc - 1], [qx, 2.6], BASE.QUEUE]], yard = [];
  for (const [a, b, w] of strips) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (b[1] - a[1]) / L * w / 2, nz = (b[0] - a[0]) / L * w / 2, H = [[a, 1], [a, -1], [b, 1], [b, -1]].map(([p, s]) => g(p[0] + nx * s, p[1] - nz * s)); if (H.some((h) => h == null)) return undefined;
    if ((Math.max(...H) - Math.min(...H)) / Math.hypot(L, w) > BASE.STEEP) continue; yard.push({ cls: 'yard', w, paved: false, lined: false, bridge: false, yard: true, pts: [at(...a), at(...b)] });
  }
  const y = ground(t.x, t.z); if (y == null) return undefined; const out = { id: P.id, x: t.x, y, z: t.z, dx: t.dx, dz: t.dz, tint: P.tint, yard, things: [], folk: [] }; if (!yard.length) return out;
  const level = (x, z, r) => { const h = [[r, 0], [-r, 0], [0, r], [0, -r]].map(([a, b]) => ground(x + a, z + b)); return h.every((v) => v != null) && Math.max(Math.abs(h[0] - h[1]), Math.abs(h[2] - h[3])) / (2 * r) < BASE.LEVEL; };
  const clear = (x, z, r) => level(x, z, Math.max(0.6, r)) && free(x, z, r) && out.things.every((o) => Math.hypot(o.x - x, o.z - z) > o.r + r + 0.3);
  for (const T of THINGS) {
    const [lx, lz, yaw] = T.at(X, Z), turn = (u() - 0.5) * 0.16;
    for (const [sx, sz] of T.kind === 'flag' ? [[0, 0]] : BASE.SHIFT) { const [x, z] = at(lx + sx, lz + sz); if (!clear(x, z, T.r)) continue; out.things.push({ kind: T.kind, what: T.what, r: T.r, x, z, y: ground(x, z), yaw: yaw0 + yaw + (T.kind === 'board' ? 0 : turn), h: T.kind === 'flag' ? 3.6 : T.kind === 'board' ? 3.4 : 1.1, seed: Math.floor(u() * 1e6) }); break; }
  }
  for (const [pose, place] of FOLK) { const [lx, lz, yaw] = place(X, Z), [x, z] = at(lx + u() - 0.5, lz + u() - 0.5), k = [u(), u(), u()], v = u(); if (clear(x, z, 0.7)) out.folk.push({ x, z, yaw: yaw0 + yaw, pose, by: P.id, base: true, u: v, kit: k.map((q) => Math.floor(q * 10)) }); }
  return out;
}

// tables outside the cafés: trades as src/trades.js placed them; spot(b, t) -> { x, z, nx, nz, ux, uz }: where on its wall one is; free(x, z, r).
// From the map alone. Returns squares { id, x, z, spots: [{ x, z, yaw, tint }] }
export function planTerraces(houses, spot, free) {
  const cells = new Map(), T = TERRACE; for (const b of houses) for (const t of b.trades || []) {
    if (t.kind !== 'food' || t.room < T.EACH) continue; const s = spot(b, t), n = Math.min(T.MOST, Math.floor(t.room / T.EACH)), u = rng(hashStr(`${t.id}/${t.name}`));
    for (let i = 0; i < n; i++) {
      const a = (i - (n - 1) / 2) * T.EACH, x = s.x + s.ux * a + s.nx * T.OUT, z = s.z + s.uz * a + s.nz * T.OUT, turn = (u() - 0.5) * 0.24; if (!free(x, z, T.R)) continue;
      const k = Math.floor(x / T.CELL) + ',' + Math.floor(z / T.CELL); let c = cells.get(k); if (!c) cells.set(k, (c = { id: 'terrace/' + k, x: (Math.floor(x / T.CELL) + 0.5) * T.CELL, z: (Math.floor(z / T.CELL) + 0.5) * T.CELL, spots: [] }));
      if (c.spots.every((o) => Math.hypot(o.x - x, o.z - z) > 2 * T.R)) c.spots.push({ x, z, yaw: Math.atan2(s.nx, s.nz) + turn, id: t.id });
    }
  }
  return [...cells.values()];
}
const CLOTH = ['#b3392e', '#2f6a4a', '#c98a2b', '#27507a', '#8a3a4a'];

// ---------- shapes: their foot at 0, their front to +z ----------
const WOOD = '#8a6c4b', WOOD2 = '#7c6041', LOG = '#7a5a3b', STEEL = '#8f969c', DARK = '#2b2f33', CREAM = '#ebe5d6';
const FRAMES = ['#c8372d', '#2f6fd0', '#e2a72e', '#3a8f5c', '#d9d6cc', '#22262e', '#e0672b', '#3aa3a8', '#7a4bb0'];
// a Shape whose corners also know how far the wind moves them (m)
export class Loose extends Shape {
  constructor() { super(true); this.sway = []; this.k = 0; }
  v(p, c) { super.v(p, c); this.sway.push(typeof this.k === 'function' ? this.k(p) : this.k); }
  geometry(tint) { const g = super.geometry(tint); g.setAttribute('sway', new THREE.Float32BufferAttribute(this.sway, 1)); return g; }
}
const DRAW = {
  table(S) {
    for (const s of [-1, 1]) for (const q of [-0.45, 0.45]) S.seat('picnic', q, 0.47, s * 0.74, 0, -s);
    for (let i = 0; i < 5; i++) S.box(0, 0.74, -0.31 + i * 0.155, 0.95, 0.02, 0.07, i & 1 ? WOOD : WOOD2);
    for (const s of [-1, 1]) { for (const q of [0, 1]) S.box(0, 0.45, s * (0.66 + q * 0.14), 0.95, 0.02, 0.062, q ? WOOD : WOOD2); for (const e of [-1, 1]) S.tube([e * 0.68, 0, s * 0.72], [e * 0.68, 0.72, s * 0.22], 0.04, 0.04, 4, WOOD2); }
    for (const e of [-1, 1]) S.box(e * 0.68, 0.41, 0, 0.03, 0.045, 0.8, WOOD2).box(e * 0.68, 0.69, 0, 0.03, 0.04, 0.36, WOOD2);
    // the umbrella: a pole through the table, eight panes, a valance
    const n = 8, R = 1.45, top = 2.72, y = 2.22; S.tube([0, 0, 0], [0, top + 0.08, 0], 0.024, 0.02, 6, CREAM).tube([0, 0, 0], [0, 0.1, 0], 0.26, 0.22, 10, DARK, true);
    S.k = (p) => 0.02 * Math.hypot(p[0], p[2]); for (let i = 0; i < n; i++) { const P = (a, r, h) => [Math.cos(a * Math.PI * 2 / n) * r, h, Math.sin(a * Math.PI * 2 / n) * r], c = i & 1 ? CREAM : TINT, a = P(i, R, y), b = P(i + 1, R, y), m = [(a[0] + b[0]) * 0.49, y + 0.045, (a[2] + b[2]) * 0.49]; for (const p of [[0, top, 0], m, a, [0, top, 0], b, m]) S.v(p, c); S.quad(P(i + 1, R, y), P(i + 1, R, y - 0.15), P(i, R, y - 0.15), P(i, R, y), c); } S.k = 0;
  },
  rack(S, r) {
    // two trestles and a bar, bikes leaning in from both sides in turn; now and then a gap
    for (const x of [-2, 2]) for (const s of [-1, 1]) S.tube([x, 0, s * 0.42], [x, 0.98, 0], 0.035, 0.035, 5, LOG); S.tube([-2.12, 0.98, 0], [2.12, 0.98, 0], 0.04, 0.04, 6, LOG, true);
    const m = S.m, c = Math.atan2(m[3], m[4]); for (let i = 0; i < 6; i++) { if (r() < 0.1) continue; const x = -1.6 + i * 0.64, s = i & 1 ? 1 : -1, w = [m[0] + x * m[4] + s * 0.36 * m[3], m[1], m[2] - x * m[3] + s * 0.36 * m[4]], a = c + (r() - 0.5) * 0.16; S.at(w[0], w[1], w[2], Math.sin(a + Math.PI / 2), Math.cos(a + Math.PI / 2)); bikeOn(S, 0, 0.35, 0, s, FRAMES[Math.floor(r() * FRAMES.length)]); S.m = m; }
  },
  flag(S) {
    S.tube([0, 0, 0], [0, 0.16, 0], 0.2, 0.16, 8, DARK, true); const at = (t) => [0.1 * t * t * 0.4 + 0.42 * Math.max(0, t - 0.86) * 4, 0.16 + 3.35 * t - Math.max(0, t - 0.86) * 0.9, 0]; let a = at(0); for (let i = 1; i <= 10; i++) { const b = at(i / 10); S.tube(a, b, 0.018, 0.014, 5, '#d8dbdc'); a = b; }
    // the sail: hung on the pole, wide in the middle, striped
    const wide = (t) => 0.62 * Math.min(1, (1 - t) * 7 + 0.25) * (0.75 + 0.25 * t), n = 14; S.k = (p) => 0.11 * Math.max(0, p[0] - 0.02);
    for (let i = 0; i < n; i++) { const t = 0.2 + 0.78 * i / n, u = 0.2 + 0.78 * (i + 1) / n, p = at(t), q = at(u), W = wide(t), V = wide(u), c = i === 3 || i === 5 ? CREAM : i === 4 ? DARK : TINT; for (const [e, f] of [[0, 0.5], [0.5, 1]]) S.quad([p[0] + W * e, p[1], 0], [p[0] + W * f, p[1], 0], [q[0] + V * f, q[1], 0], [q[0] + V * e, q[1], 0], c); } S.k = 0;
  },
  board(S) {
    const [w, h] = BASE.BOARD, y = 0.75 + h / 2; for (const s of [-1, 1]) S.tube([s * (w / 2 + 0.12), 0 - 0.4, -0.04], [s * (w / 2 + 0.12), y + h / 2 + 0.42, -0.04], 0.1, 0.09, 9, LOG, true);
    S.box(0, y, -0.03, w / 2 + 0.04, h / 2 + 0.04, 0.035, WOOD2); for (const s of [-1, 1]) S.box(0, y + s * (h / 2 + 0.03), 0.015, w / 2 + 0.07, 0.04, 0.03, WOOD).box(s * (w / 2 + 0.03), y, 0.015, 0.04, h / 2, 0.03, WOOD);
    // a little roof of shingles
    const e = y + h / 2 + 0.36, X = w / 2 + 0.5; for (const s of [-1, 1]) for (let k = 0; k < 3; k++) { const z0 = s * (0.02 + k * 0.17), z1 = s * (0.02 + (k + 1) * 0.17 + 0.03), y0 = e + 0.27 - k * 0.1, y1 = e + 0.17 - k * 0.1, c = k & 1 ? '#5b4a39' : '#665440'; const Q = [[-X, y1, z1], [X, y1, z1], [X, y0, z0], [-X, y0, z0]]; S.quad(...(s > 0 ? Q : [Q[1], Q[0], Q[3], Q[2]]), c); }
  },
};
const put = (S, B, o) => { S.at(o.x - B.x, o.y - B.y, o.z - B.z, Math.sin(o.yaw), Math.cos(o.yaw)); const n = S.seats ? S.seats.length : 0; DRAW[o.kind](S, rng(o.seed)); if (S.seats) for (let i = n; i < S.seats.length; i++) Object.assign(S.seats[i], { id: (o.seed ^ Math.round(o.x * 4) * 73856093 ^ Math.round(o.z * 4) * 19349663) | 0, k: i - n, kind: o.what === 'a café table' ? 'cafe' : 'picnic' }); };
export const feather = (S) => DRAW.flag(S);   // (where S stands: Shape.at)
export function baseShape(B) { const S = new Loose(); for (const o of B.things) put(S, B, o); return S; }

// ---------- the map on the board ----------
// what part of the land it shows: every bike trail, and the board's shape
export function mapFrame(trails, [W, H] = BASE.PX, pad = 1.12) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const t of trails) for (const p of t.pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
  if (!(x1 > x0)) return null; const m = Math.max((x1 - x0) * pad / W, (z1 - z0) * pad / H, 0.4), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2; return { m, x: (x) => W / 2 + (x - cx) / m, y: (z) => H / 2 + (z - cz) / m, back: (u, v) => [cx + (u - W / 2) * m, cz + (v - H / 2) * m] };
}
export const INK = ['#2f9e55', '#2b74d8', '#14171a', '#14171a', '#ef6a1a'];
// painted a piece at a time (a generator): the land in the light of the north-west, lifts, trails in the colour of their rating, where
// you are, the park's name
export function* paintMap(cv, { trails, lifts, name, here, ground }) {
  const by = trails.filter((t) => t.pts.some((p) => Math.hypot(p.x - here.x, p.z - here.z) < BASE.NEAR)); if (by.length > 2) trails = by;   // (a region has trails for miles)
  const g = cv.getContext('2d'), [W, H] = BASE.PX, [nx, ny] = BASE.GRID, F = mapFrame(trails); g.fillStyle = '#cdd3b4'; g.fillRect(0, 0, W, H); if (!F) return;
  const hs = new Float32Array((nx + 1) * (ny + 1)).fill(NaN); let lo = Infinity, hi = -Infinity;
  for (let j = 0; j <= ny; j++) { for (let i = 0; i <= nx; i++) { const h = ground(...F.back(i / nx * W, j / ny * H)); if (h != null) { hs[j * (nx + 1) + i] = h; lo = Math.min(lo, h); hi = Math.max(hi, h); } } if (j % 11 === 10) yield; }
  const small = document.createElement('canvas'); small.width = nx; small.height = ny; const s = small.getContext('2d'), cell = F.m * W / nx;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = hs[j * (nx + 1) + i], b = hs[j * (nx + 1) + i + 1], c = hs[(j + 1) * (nx + 1) + i]; if (!(a === a && b === b && c === c)) continue;
    const k = Math.max(0, Math.min(1, (a - lo) / Math.max(60, hi - lo))), light = Math.max(0.62, Math.min(1.22, 0.94 + ((b - a) + (c - a)) / cell * 0.62)); s.fillStyle = `rgb(${[[186, 226], [205, 218], [150, 196]].map(([p, q]) => Math.round(Math.min(255, (p + (q - p) * k) * light))).join()})`; s.fillRect(i, j, 1, 1);
  }
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(small, 0, 0, W, H); yield;
  g.lineJoin = g.lineCap = 'round'; const line = (pts) => { g.beginPath(); pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](F.x(p.x), F.y(p.z))); };
  for (const [w, ink] of [[6.5, 'rgba(250,248,240,.9)'], [3.6, null]]) { for (const t of trails) { line(t.pts); g.lineWidth = w; g.strokeStyle = ink || INK[t.diff] || '#8a5a33'; g.stroke(); } yield; }
  for (const l of lifts) { line([l.pts[0], l.pts[l.pts.length - 1]]); g.lineWidth = 3; g.setLineDash?.([10, 6]); g.strokeStyle = '#b3261e'; g.stroke(); g.setLineDash?.([]); g.fillStyle = '#b3261e'; for (const p of [l.pts[0], l.pts[l.pts.length - 1]]) { g.beginPath(); g.arc(F.x(p.x), F.y(p.z), 5, 0, 7); g.fill(); } }
  // you are here
  const hx = Math.max(16, Math.min(W - 16, F.x(here.x))), hy = Math.max(90, Math.min(H - 60, F.y(here.z))); g.fillStyle = '#fff'; g.beginPath(); g.arc(hx, hy - 26, 17, 0, 7); g.moveTo(hx - 14, hy - 18); g.lineTo(hx, hy + 2); g.lineTo(hx + 14, hy - 18); g.fill(); g.fillStyle = '#e4590f'; g.beginPath(); g.arc(hx, hy - 26, 12, 0, 7); g.fill();
  // the name above, the ratings below
  const font = '"Barlow Condensed","Arial Narrow",Arial,sans-serif'; g.fillStyle = '#1b2a24'; g.fillRect(0, 0, W, 66); g.fillRect(0, H - 40, W, 40); g.fillStyle = '#fffaf0'; g.textBaseline = 'middle'; g.textAlign = 'left'; let px = 50; do g.font = `italic 800 ${px}px ${font}`; while (g.measureText(name).width > W - 190 && --px > 20); g.fillText(name, 20, 35);
  g.textAlign = 'right'; g.font = `700 26px ${font}`; g.fillStyle = '#f0a35e'; g.fillText('TRAIL MAP', W - 20, 36); g.textAlign = 'left'; g.font = `700 22px ${font}`; let x = 20; for (const [k, t] of ['EASY', 'INTERMEDIATE', 'DIFFICULT', null, 'PRO LINE'].entries()) { if (!t) continue; g.fillStyle = '#fffaf0'; g.fillRect(x - 2, H - 29, 32, 18); g.fillStyle = INK[k]; g.fillRect(x, H - 27, 28, 14); g.fillStyle = '#fffaf0'; g.fillText(t, x + 38, H - 19); x += 60 + g.measureText(t).width; } g.fillStyle = '#b3261e'; g.fillRect(x, H - 23, 28, 6); g.fillStyle = '#fffaf0'; g.fillText('LIFT', x + 36, H - 19);
}

// the map is on both sides of the board: +z at z = front, the other one at -back. Its light comes from the sky more than from ahead
export function twoFaces(w, h, front, back) {
  const p = [], n = [], uv = []; for (const s of [1, -1]) for (const [a, b] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) { p.push(a * s * w / 2, b * h / 2, s > 0 ? front : -back); n.push(0, 0.6, 0.8 * s); uv.push((a + 1) / 2, (b + 1) / 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex([0, 2, 1, 2, 3, 1, 4, 6, 5, 6, 7, 5]); return g;
}

// ---------- in the world ----------
export function baseMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => { sh.uniforms.baseWind = WET_U; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float sway; uniform vec4 baseWind;').replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed.xz += vec2(0.55, 1.0) * sway * (sin(baseWind.z * 2.3 + position.x * 1.9 + position.y * 1.4) + 0.4 * sin(baseWind.z * 5.1 + position.y * 3.0));'); };
  m.customProgramCacheKey = () => 'dl-base-1'; return wettenAs(grained(m), 'wood');
}
export class Bases {
  // at: { ground(x, z) -> height or null, free(x, z, r), yard(id, roads) }; info() -> { trails, lifts, name } for the boards
  constructor(root, at) { this.root = root; this.at = at; this.list = []; this.waiting = []; this.mat = null; this.folk = []; this.work = null; this.info = null; this.squares = []; }
  terraces(squares) { for (const B of this.list) if (B.show) this.down(B); this.list = this.list.filter((B) => !B.show); this.squares = [...squares]; }
  add(P) { this.waiting.push(P); }
  update(x, z) {
    // laid out once the ground round it is in
    for (let i = this.waiting.length - 1; i >= 0; i--) { const P = this.waiting[i], t = P.towers[0]; if (Math.hypot(t.x - x, t.z - z) > 900) continue; const B = planBase(P, this.at.ground, this.at.free); if (B === undefined) continue; this.waiting.splice(i, 1); if (!B || !B.yard.length) continue; this.list.push(B); this.at.yard(B.id, B.yard); if (B.folk.length) this.folk = [...this.folk, ...B.folk]; break; }
    for (let i = this.squares.length - 1; i >= 0; i--) {
      const c = this.squares[i]; if (Math.hypot(c.x - x, c.z - z) > TERRACE.DROP + 60) continue; const things = [], y = this.at.ground(c.x, c.z); let all = y != null; if (all) for (const o of c.spots) { const h = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => this.at.ground(o.x + a, o.z + b)); if (h.some((v) => v == null)) { all = false; break; } if (Math.max(Math.abs(h[1] - h[2]), Math.abs(h[3] - h[4])) / 2 < TERRACE.SLOPE) things.push({ kind: 'table', what: 'a café table', r: TERRACE.R, x: o.x, z: o.z, y: h[0] + (this.at.step ? this.at.step(o.x, o.z) : 0), yaw: o.yaw, h: 1.1, seed: o.id }); }
      if (!all) continue; this.squares.splice(i, 1); if (things.length) this.list.push({ id: c.id, x: c.x, y, z: c.z, tint: CLOTH[things[0].seed % CLOTH.length], things, folk: [], yard: [], show: TERRACE.SHOW, drop: TERRACE.DROP });
    }
    for (const B of this.list) { const d = Math.hypot(B.x - x, B.z - z); if (B.mesh && d > (B.drop || BASE.DROP)) this.down(B); else if (!B.mesh && d < (B.show || BASE.SHOW) && B.things.length && !this.work) { this.up(B); break; } }   // (one board is painted at a time)
  }
  // a piece of the work a frame (one thing that stands there, a strip of the map), so nobody riding up to it feels a jolt
  tick() { const w = this.work; if (w && w.it.next().done && this.work === w) this.work = null; }
  up(B) { this.work = { B, it: this.raise(B) }; }
  *raise(B) {
    const S = new Loose(); for (const o of B.things) { put(S, B, o); yield; }
    const g = S.geometry(B.tint); yield; B.seats = (S.seats || []).map((s) => ({ ...s, x: s.x + B.x, y: s.y + B.y, z: s.z + B.z })); B.mesh = new THREE.Mesh(g, this.mat ||= baseMaterial()); B.mesh.name = 'base'; B.mesh.position.set(B.x, B.y, B.z); B.mesh.castShadow = true; this.root.add(B.mesh);
    const o = B.things.find((t) => t.kind === 'board'), info = this.info && this.info(); if (!o || !info || !info.trails.length) return; yield;
    const cv = document.createElement('canvas'); [cv.width, cv.height] = BASE.PX; yield* paintMap(cv, { ...info, here: B, ground: this.at.far || this.at.ground });
    const [w, h] = BASE.BOARD; B.map = new THREE.CanvasTexture(cv); B.map.colorSpace = THREE.SRGBColorSpace; B.map.anisotropy = 4; B.face = new THREE.Mesh(twoFaces(w, h, 0.012, 0.077), new THREE.MeshLambertMaterial({ map: B.map })); B.face.position.set(o.x - B.x, o.y - B.y + 0.75 + h / 2, o.z - B.z); B.face.rotation.y = o.yaw; B.mesh.add(B.face);
  }
  down(B) { if (this.work && this.work.B === B) this.work = null; if (!B.mesh) return; this.root.remove(B.mesh); B.mesh.geometry.dispose(); if (B.map) { B.map.dispose(); B.face.geometry.dispose(); B.face.material.dispose(); } B.mesh = B.map = B.face = B.seats = null; }
  // the seats at the tables that stand near (x, z)
  seats(x, z, r) { return this.list.flatMap((B) => (B.seats && Math.hypot(B.x - x, B.z - z) < r + 45 ? B.seats : [])); }
  // what (x, y, z) runs into there, or null
  hit(x, y, z) {
    for (const B of this.list) { if (Math.abs(B.x - x) > 40 || Math.abs(B.z - z) > 40) continue; for (const o of B.things) {
      if (y > o.y + o.h || y < o.y - 1) continue; const dx = x - o.x, dz = z - o.z, c = Math.cos(o.yaw), s = Math.sin(o.yaw), a = Math.abs(dx * c - dz * s), b = Math.abs(dx * s + dz * c), [w, d] = o.kind === 'table' ? [0.95, 0.85] : o.kind === 'rack' ? [2.1, 0.6] : o.kind === 'board' ? [BASE.BOARD[0] / 2 + 0.2, 0.15] : [0.12, 0.12]; if (a < w && b < d) return o.what; } }
    return null;
  }
  clear() { for (const B of this.list) this.down(B); this.list = []; this.waiting = []; this.squares = []; this.folk = []; this.work = null; }
  dispose() { this.clear(); if (this.mat) this.mat.dispose(); }
}
