// What runs on the rails (src/railway.js): long goods trains in North America, red and white regional trains in the Alps, two or three
// diesel cars in Britain. Shapes and the timetable only, pure (tested). Where a train is goes by the map and the clock on the wall, so
// friends riding together see the same one. z: forwards, y: up from the top of the rails, x: to the side; m
import { Shape, TINT } from './lifts.js';
import { lot } from './house-style.js';

const GLASS = '#1b242c', DARK = '#202326', STEEL = '#5d6163', UNDER = '#2b2a29', LAMP = '#fff3d6', RED = '#b01612', PALE = '#d8dad8', YELLOW = '#e2a516';
// L: from coupling to coupling; W, H: wide and high; axles: from the middle to the middle of a bogie
export const CARS = {
  loco: { L: 21, W: 3, H: 4.7, axles: 6.6 }, box: { L: 17, W: 3, H: 4.5, axles: 5.9 }, hopper: { L: 15, W: 3.1, H: 4.4, axles: 5.2 }, tank: { L: 16.4, W: 3.05, H: 4.4, axles: 5.6 }, stack: { L: 21, W: 2.6, H: 5.9, axles: 8 }, gondola: { L: 16.4, W: 3, H: 2.9, axles: 5.6 },
  nose: { L: 20.4, W: 2.85, H: 3.95, axles: 6.6 }, coach: { L: 18.6, W: 2.85, H: 3.95, axles: 6.2 }, tail: { L: 20.4, W: 2.85, H: 3.95, axles: 6.6 },
  eloco: { L: 19, W: 2.95, H: 4.1, axles: 5 }, flat: { L: 19.8, W: 2.5, H: 3.8, axles: 7 }, van: { L: 17, W: 2.8, H: 4, axles: 5.8 }, logs: { L: 19.8, W: 2.7, H: 3.4, axles: 7 },
};
export const TRAINS = {
  V: { freight: 14, regional: 25 }, SHORT: 2600, SLOW: 17,   // m/s; m: on a shorter line a regional train goes no faster than this
  LEAST: 900, REST: 55, RUNS: 0.88,                          // m: a line has to be so long for trains; s between two at the least; how many of the slots have one
  GAP: 0.5,                                                  // m between two cars
};
// what runs where: [share of goods trains]
export const railLand = (land) => (land === 'america' || land === 'canada' ? 'far west' : land === 'britain' ? 'britain' : land === 'newzealand' || land === 'australia' || land === 'southafrica' ? 'south' : 'alps');
export const GOODS = { 'far west': 1, alps: 0.25, britain: 0.2, south: 0.8 };
// (nobody's own colours)
const PAINT = { loco: ['#2b4a6f', '#8d2f25', '#30553f', '#c0761c'], box: ['#7a3a29', '#8a5a2e', '#4d5f49', '#6d6f70', '#35506b'], hopper: ['#9a9a94', '#86857c', '#5f6466', '#7d6a50'], tank: ['#1f2123', '#26292b', '#d5d5d0'], stack: ['#a83a27', '#2f5f8c', '#4e7a4b', '#b9b9b2', '#c98a2b'], gondola: ['#5b4336', '#3e4347', '#6b3b2b'], nose: ['#b3201c'], eloco: ['#b3201c', '#35506b', '#3c7a4e'], flat: ['#2f5f8c', '#a83a27', '#4e7a4b', '#c98a2b', '#b9b9b2'], van: ['#8a8f92', '#7a3a29', '#8b8a80'], logs: ['#8a6c4a'] };
const REGIO = { alps: ['#b3201c', '#c22a20', '#a51d2b'], britain: ['#26406e', '#4b2f68', '#1f5a5c'], south: ['#1f5a5c', '#c0761c'], 'far west': ['#7d8488'] };
// One train: [{ kind, tint, off: m from its front to the car's middle, turned }], the same for the same seed
export function consist(land, seed) {
  const goods = lot(seed, 1) < GOODS[land], out = []; let off = 0; const add = (kind, tint, turned = false) => { const { L } = CARS[kind]; out.push({ kind, tint, off: off + L / 2, turned }); off += L + TRAINS.GAP; };
  const of = (a, i, k) => a[Math.floor(lot(seed ^ Math.imul(i + 1, 2654435), k) * a.length)];
  if (!goods) { const c = of(REGIO[land], 0, 3), n = land === 'britain' ? Math.floor(lot(seed, 4) * 2) : 1 + Math.floor(lot(seed, 4) * 3); add('nose', c); for (let i = 0; i < n; i++) add('coach', c); add('tail', c, true); return { goods, cars: out, len: off - TRAINS.GAP }; }
  if (land === 'far west' || land === 'south') {
    const c = of(PAINT.loco, 0, 3), heads = 2 + Math.floor(lot(seed, 4) * 2), n = (land === 'south' ? 12 : 16) + Math.floor(lot(seed, 5) * 12), unit = lot(seed, 6); for (let i = 0; i < heads; i++) add('loco', c, i > 0 && lot(seed + i, 7) < 0.5);
    const all = unit < 0.25 ? ['hopper'] : unit < 0.45 ? ['stack'] : unit < 0.55 ? ['tank'] : ['box', 'box', 'hopper', 'tank', 'gondola', 'stack', 'hopper'], one = of(PAINT.hopper, 0, 9); for (let i = 0; i < n; i++) { const k = of(all, i, 8); add(k, all.length === 1 && k === 'hopper' ? one : of(PAINT[k], i, 10)); }
  } else { add('eloco', of(PAINT.eloco, 0, 3)); const n = 9 + Math.floor(lot(seed, 5) * 8), all = of([['flat'], ['van'], ['logs', 'flat', 'van'], ['van', 'flat']], 0, 6); for (let i = 0; i < n; i++) { const k = of(all, i, 8); add(k, of(PAINT[k], i, 10)); } }
  return { goods, cars: out, len: off - TRAINS.GAP };
}
// When trains run on a line of len m: a slot at a time, one train in each, this way or that, so two never meet on one track.
// t: s on the wall's clock -> { k, seed, back, v, s: m its front has come since it began } or null between two
export function trainAt(line, t, land) {
  const goods = GOODS[land], v0 = line.len < TRAINS.SHORT ? TRAINS.SLOW : TRAINS.V.regional, slot = Math.ceil((line.len + (goods > 0.5 ? 640 : 340)) / (goods > 0.1 ? TRAINS.V.freight : v0)) + TRAINS.REST, at = t + lot(line.key, 21) * slot, k = Math.floor(at / slot), seed = (Math.imul(k, 40503) ^ line.key) | 0;
  if (lot(seed, 22) > TRAINS.RUNS) return null; const c = consistOf(land, seed), v = c.goods ? TRAINS.V.freight : v0, T = (line.len + c.len) / v, from = lot(seed, 23) * Math.max(0, slot - TRAINS.REST / 2 - T), s = (at - k * slot - from) * v;
  return s < 0 || s > line.len + c.len ? null : { k, seed, back: lot(seed, 24) < 0.5, v, s, slot, ...c };
}
const known = new Map(); function consistOf(land, seed) { const k = land + seed; let c = known.get(k); if (!c) { if (known.size > 60) known.clear(); known.set(k, (c = consist(land, seed))); } return c; }

// ---------- shapes ----------
function bogie(S, z, half = 1.25, r = 0.46) {
  for (const s of [-1, 1]) { S.box(s * 0.98, 0.62, z, 0.07, 0.17, half + 0.42, DARK); for (const q of [-half, half]) S.tube([s * 0.66, r, z + q], [s * 0.8, r, z + q], r, r, 9, STEEL, true); } S.box(0, 0.72, z, 0.9, 0.1, 0.3, UNDER);
}
// a body: cross sections along z, each [z, half width, y0, y1, half width of the roof, y of the roof's edge]; col(i, face): 0 side, 1 shoulder, 2 roof
function skin(S, at, col) {
  const R = at.map(([z, w, y0, y1, r, ys]) => [[w * 0.96, y0, z], [w, y0 + 0.25, z], [w, ys, z], [r, y1 - 0.08, z], [0, y1, z]]);
  for (let i = 1; i < R.length; i++) for (let k = 1; k < 5; k++) { const c = col(i, k - 1); const [a, b, d, e] = [R[i - 1][k - 1], R[i - 1][k], R[i][k], R[i][k - 1]]; S.quad(e, d, b, a, c); const m = (p) => [-p[0], p[1], p[2]]; S.quad(m(a), m(b), m(d), m(e), c); }
  for (const [r, f] of [[R[0], -1], [R[R.length - 1], 1]]) { const P = [...r, ...r.slice(0, -1).reverse().map((p) => [-p[0], p[1], p[2]])]; for (let k = 1; k < P.length - 1; k++) for (const p of f > 0 ? [P[0], P[k], P[k + 1]] : [P[0], P[k + 1], P[k]]) S.v(p, col(-1, 0)); }
}
// a row of windows on both sides, standing off the wall by a hair
function panes(S, x, y0, y1, zs, c = GLASS) { for (const [a, b] of zs) for (const s of [-1, 1]) { const q = [[s * x, y0, a], [s * x, y0, b], [s * x, y1, b], [s * x, y1, a]]; if (s > 0) S.quad(q[3], q[2], q[1], q[0], c); else S.quad(...q, c); } }
const across = (S, y0, y1, w, z, c, z1 = z) => S.quad([-w, y0, z], [w, y0, z], [w, y1, z1], [-w, y1, z1], c);
const lamp = (S, x, y, z, c = LAMP) => S.box(x, y, z, 0.11, 0.08, 0.03, c);
// far: without what is thinner than a hand
class Rough extends Shape {
  box(x, y, z, a, b, c, col, tip) { const q = [a, b, c].sort((u, v) => u - v); return q[1] < 0.13 || q[2] < 0.2 ? this : super.box(x, y, z, a, b, c, col, tip); }
  tube(a, b, r0, r1, n, col, cap) { return r0 < 0.2 ? this : super.tube(a, b, r0, r1, Math.min(n, r0 > 1 ? 8 : 5), col, cap && r0 > 0.4); }
}
export function carShape(kind, far = false) {
  const C = CARS[kind], S = far ? new Rough() : new Shape(), h = C.L / 2, w = C.W / 2, H = C.H; bogie(S, C.axles, kind === 'loco' ? 1.75 : 1.25); bogie(S, -C.axles, kind === 'loco' ? 1.75 : 1.25); for (const s of [-1, 1]) S.box(0, 0.88, s * (h - 0.05), 0.12, 0.12, 0.35, DARK);
  if (kind === 'loco') {   // a hood with walkways, the cab near its front, fuel between the bogies
    S.box(0, 1.35, 0, w, 0.14, h - 0.5, DARK).box(0, 0.78, 0, 1.2, 0.36, 3.1, UNDER); S.box(0, 2.75, -2.6, 0.95, 1.27, h - 4.1, TINT).box(0, 4.15, -2.9, 0.75, 0.16, h - 5.4, DARK); for (const z of [-7.6, -5.9, -1.4]) S.tube([0, 4.2, z], [0, 4.42, z], 0.55, 0.52, 10, STEEL, true);
    S.box(0, 3.05, h - 4.35, w - 0.02, 1.57, 1.35, TINT).box(0, 4.6, h - 4.35, w - 0.12, 0.05, 1.4, DARK).box(0, 2.35, h - 2.15, 1.05, 0.9, 0.9, TINT).box(0, 2.35, h - 1.24, 0.8, 0.14, 0.02, YELLOW);
    across(S, 3.5, 4.2, 1.15, h - 2.99, GLASS); panes(S, w, 3.35, 4.1, [[h - 5.4, h - 4.5], [h - 4.3, h - 3.4]]); for (const y of [2.3, 2.7, 3.1]) panes(S, 0.96, y, y + 0.22, [[-9.4, -7.2], [-6, -3.4], [-0.6, 2.4]], DARK);
    S.box(0, 0.75, h - 0.45, 1.3, 0.33, 0.06, YELLOW); for (const s of [-1, 1]) { lamp(S, s * 0.2, 4.45, h - 2.98); lamp(S, s * 0.85, 1.75, h - 0.5); S.box(s * (w - 0.05), 2.02, 0, 0.02, 0.02, h - 0.8, PALE); for (let z = -h + 1; z < h - 0.4; z += 2.4) S.box(s * (w - 0.05), 1.75, z, 0.02, 0.27, 0.02, PALE); }
    return S;
  }
  if (kind === 'nose' || kind === 'tail' || kind === 'coach') {   // rounded shoulders, a dark band of windows, doors, a raked front
    const front = kind !== 'coach', back = -h + 0.25, E = front ? h - 4.2 : h - 0.25, at = [[back, w, 0.55, H - 0.1, 0.95, 3.2], [E, w, 0.55, H - 0.1, 0.95, 3.2]]; if (front) at.push([h - 2.1, w * 0.97, 0.5, H - 0.42, 0.85, 2.95], [h - 0.75, w * 0.88, 0.48, 2.45, 0.8, 2], [h - 0.1, w * 0.72, 0.5, 1.6, 0.66, 1.35]);
    skin(S, at, (i, k) => (i < 0 ? front && i === -1 ? TINT : DARK : i === 1 ? (k === 3 ? '#8b9093' : k === 2 ? PALE : TINT) : i === 3 && k > 1 ? GLASS : i === 2 && k > 1 ? DARK : TINT));
    const n = front ? 5 : 6, step = (E - back - 1.4) / n, zs = []; for (let i = 0; i < n; i++) { const a = back + 0.7 + i * step; if (i === 1 || i === n - 2) { zs.push([a + 0.35, a + step / 2 - 0.05], [a + step / 2 + 0.05, a + step - 0.35]); } else zs.push([a + 0.12, a + step - 0.12]); }
    panes(S, w + 0.012, 0.95, 1.55, [[back, E]], PALE); panes(S, w + 0.02, 1.95, 3, zs); for (const i of [1, n - 2]) { const a = back + 0.7 + i * step; panes(S, w + 0.018, 0.75, 3.12, [[a + 0.2, a + step - 0.2]], '#c9cbc9'); }
    S.box(0, H + 0.04, back + 4.5, 0.75, 0.13, 1.6, '#777c7f').box(0, H + 0.04, E - 4, 0.75, 0.13, 1.3, '#777c7f'); if (kind === 'coach') { for (const s of [-1, 1]) S.tube([s * 0.5, H + 0.1, -0.2], [s * 0.45, H + 0.75, 0.9], 0.03, 0.03, 4, DARK).tube([s * 0.45, H + 0.75, 0.9], [s * 0.6, H + 1.42, 0], 0.03, 0.03, 4, DARK); S.box(0, H + 1.45, 0, 0.8, 0.025, 0.06, DARK); }
    if (front) for (const s of [-1, 1]) { lamp(S, s * 0.78, 1.42, h - 0.33, kind === 'nose' ? LAMP : RED); lamp(S, s * 0.3, H - 0.5, h - 2.05, kind === 'nose' ? LAMP : DARK); } S.box(0, 1.9, back - 0.12, 0.8, 1.3, 0.12, DARK); return S;
  }
  if (kind === 'eloco') {
    skin(S, [[-h + 0.35, w * 0.9, 0.75, 3.1, 1.15, 2.6], [-h + 1.4, w, 0.7, H - 0.35, 1.2, 3.2], [h - 1.4, w, 0.7, H - 0.35, 1.2, 3.2], [h - 0.35, w * 0.9, 0.75, 3.1, 1.15, 2.6]], (i, k) => (i < 0 ? TINT : i !== 2 && k > 1 ? GLASS : k > 2 ? '#6f7477' : TINT));
    panes(S, w + 0.012, 2.35, 3.1, [[-h + 1.6, -h + 2.5], [h - 2.5, h - 1.6]]); for (let z = -5; z < 5; z += 2.1) panes(S, w + 0.012, 2.4, 3.05, [[z, z + 1.5]], DARK); panes(S, w + 0.014, 1.05, 1.25, [[-h + 1.4, h - 1.4]], PALE);
    for (const z of [-5.4, 5.4]) { for (const s of [-1, 1]) S.tube([s * 0.5, H - 0.4, z], [s * 0.45, z > 0 ? H + 0.62 : H - 0.2, z + 0.9], 0.03, 0.03, 4, DARK).tube([s * 0.45, z > 0 ? H + 0.62 : H - 0.2, z + 0.9], [s * 0.6, z > 0 ? H + 1.27 : H - 0.12, z], 0.03, 0.03, 4, DARK); S.box(0, z > 0 ? H + 1.3 : H - 0.1, z, 0.8, 0.025, 0.06, DARK); }
    for (const s of [-1, 1]) { lamp(S, s * 0.95, 1.5, h - 0.33); lamp(S, s * 0.95, 1.5, -h + 0.33, RED); } lamp(S, 0, 3.0, h - 0.34); return S;
  }
  S.box(0, 1.08, 0, kind === 'stack' ? 0.4 : w * 0.8, 0.14, h - 0.4, UNDER);
  if (kind === 'box' || kind === 'van') {
    skin(S, [[-h + 0.5, w, 1.1, H, w * 0.72, H - 0.35], [h - 0.5, w, 1.1, H, w * 0.72, H - 0.35]], (i, k) => (k === 3 ? '#8d9092' : TINT)); for (let z = -h + 1.3; z < h - 1; z += 1.45) if (Math.abs(z) > 1.8) for (const s of [-1, 1]) S.box(s * (w + 0.02), (1.3 + H - 0.4) / 2, z, 0.03, (H - 1.8) / 2, 0.05, TINT);
    for (const s of [-1, 1]) { S.box(s * (w + 0.045), (1.3 + H - 0.5) / 2, 0.1, 0.03, (H - 1.8) / 2, 1.45, TINT).box(s * (w + 0.09), 2, -0.9, 0.02, 0.55, 0.03, STEEL).box(s * (w + 0.09), H - 0.45, 0, 0.03, 0.04, 3, STEEL); }
  } else if (kind === 'hopper') {
    skin(S, [[-h + 0.5, w, 2.6, H - 0.25, w * 0.8, H - 0.4], [-h + 2.2, w, 1.2, H, w * 0.8, H - 0.35], [h - 2.2, w, 1.2, H, w * 0.8, H - 0.35], [h - 0.5, w, 2.6, H - 0.25, w * 0.8, H - 0.4]], (i, k) => (k === 3 ? '#a3a49f' : TINT)); for (let z = -h + 2.3; z < h - 2; z += 1.3) for (const s of [-1, 1]) S.box(s * (w + 0.03), 2.6, z, 0.045, 1.35, 0.05, TINT); for (const z of [-3.4, 0, 3.4]) S.box(0, 0.95, z, 0.7, 0.25, 0.75, DARK).box(0, H + 0.04, z, 0.4, 0.05, 1.1, STEEL);
  } else if (kind === 'tank') {
    const r = 1.42, y = 1.35 + r; S.tube([0, y, -h + 1.1], [0, y, h - 1.1], r, r, 14, TINT).tube([0, y, h - 1.1], [0, y, h - 0.65], r, r * 0.62, 14, TINT, true).tube([0, y, -h + 1.1], [0, y, -h + 0.65], r, r * 0.62, 14, TINT, true); S.tube([0, y + r - 0.1, 0], [0, y + r + 0.35, 0], 0.45, 0.42, 10, STEEL, true).box(0, y + r + 0.05, 0, 0.75, 0.03, 1.5, STEEL); for (const s of [-1, 1]) for (const q of [-1, 1]) S.box(s * 0.75, y, q * 0.9, 0.02, r + 0.05, 0.02, STEEL);
  } else if (kind === 'gondola') {
    for (const s of [-1, 1]) { S.box(s * (w - 0.05), 2, 0, 0.06, 0.88, h - 0.5, TINT).box(s * (w - 0.02), 2.88, 0, 0.09, 0.05, h - 0.5, TINT).box(0, 2, s * (h - 0.5), w, 0.88, 0.06, TINT); for (let z = -h + 1.3; z < h - 1; z += 1.55) S.box(s * (w + 0.04), 2, z, 0.05, 0.85, 0.06, TINT); } S.box(0, 2.25, 0, w - 0.1, 0.3, h - 0.6, '#4a4038').box(0.2, 2.6, 2.5, 0.9, 0.18, 3, '#51463c').box(-0.3, 2.6, -3.2, 0.8, 0.14, 2.6, '#463b33');
  } else if (kind === 'logs') {
    for (const q of [-1, 1]) { for (let i = 0; i < 13; i++) { const row = i < 5 ? 0 : i < 9 ? 1 : 2, k = i < 5 ? i - 2 : i < 9 ? i - 6.5 : i - 10.5, r = 0.23; if (row === 2 && Math.abs(k) > 1.6) continue; S.tube([k * 0.46, 1.48 + row * 0.42, q * 4.8 - 3.9], [k * 0.46, 1.48 + row * 0.42, q * 4.8 + 3.9 + (i % 3) * 0.12], r, r * 0.9, 7, i % 2 ? '#7b5f43' : '#8d7152', true); } for (const z of [-3, 0, 3]) for (const s of [-1, 1]) S.box(s * 1.28, 1.95, q * 4.8 + z, 0.05, 0.85, 0.06, DARK); }
  } else {   // boxes on a flat car, two high in America
    const two = kind === 'stack', y = two ? 0.62 : 1.24; if (two) for (const s of [-1, 1]) S.box(s * (w - 0.08), 0.95, 0, 0.07, 0.42, 6.6, UNDER); else S.box(0, 1.12, 0, w, 0.1, h - 0.4, UNDER);
    const crate = (z, y0, l, c, i) => { S.box(0, y0 + 1.28, z, 1.2, 1.28, l, c); for (let a = -l + 0.5; a < l; a += 0.62) for (const s of [-1, 1]) S.box(s * 1.21, y0 + 1.28, z + a, 0.025, 1.12, 0.12, c); S.box(0, y0 + 1.28, z + l + 0.01, 0.02, 1.15, 0.02, DARK); };
    if (two) { crate(0, y, 6.05, TINT, 0); crate(0, y + 2.62, 6.05, '#b8b9b4', 1); } else { crate(-3.2, y, 6.05, TINT, 0); crate(6.2, y, 3, '#9aa0a2', 1); }
  }
  return S;
}
// how much of its own light a corner of that colour has: windows glow after dark (1), lamps always (2)
export const glowOf = (c) => (c === GLASS ? 1 : c === LAMP || c === RED ? 2 : 0);
