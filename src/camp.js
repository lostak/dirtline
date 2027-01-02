// Camp sites, where the map has them: tents, vans and caravans on their pitches round the spot the map names, with chairs, tables and a
// fire ring, and light in some of them after dark. src/wayside.js puts them up like the rest of what stands by the way (each finds its
// own free place, so none is on a trail or a road). Everything here is pure: who pitches where goes by the map alone.
import { lot } from './house-style.js';
import { GRAIN } from './woodgrain.js';
import { carShape, softGeometry } from './cars.js';
import { TINT } from './lifts.js';

// APART: m between two pitches; ALL: how many there are on a site for caravans, on one for tents, and where people just camp out in the woods
export const CAMP = { APART: 9.5, ALL: { park: 14, site: 12, wild: 4 }, FIRES: 0.5, LIT: 0.6, STEEP: { tent: 0.2, wheels: 0.12 } };
// r: m kept clear round it; hit: m from its middle one runs into it; open: so far no tree grows; near: so far at most it moves off its own place; summer: nobody has it out in the snow; long: m it reaches farther ahead and behind
export const CAMP_THINGS = {
  tent: { r: 2.3, hit: 1.1, h: 1.5, open: 3.4, near: 2.2, dark: [1.5, 0.4], summer: true, name: 'a tent' }, tunnel: { r: 3.4, hit: 1.4, h: 1.9, open: 4, near: 2.2, dark: [1.9, 0.45], summer: true, name: 'a tent' },
  bell: { r: 2.85, hit: 1.9, h: 2.7, open: 4.2, near: 2.2, dark: [2.1, 0.45], summer: true, name: 'a tent' }, van: { r: 3.2, hit: 1.3, h: 2.4, open: 4.2, near: 2.2, dark: [2, 0.6], long: 1.5, name: 'a van' },
  caravan: { r: 3.2, hit: 1.4, h: 2.6, open: 4.2, near: 2.2, dark: [2, 0.6], long: 1.2, name: 'a caravan' }, fire: { r: 1.9, hit: 0.5, h: 0.4, open: 4.5, near: 3, dark: [0.7, 0.3], name: 'a fire ring' },
};
// what sort of site it is, by the tag and the name it goes by
export const campSort = (sub, name = '') => (/biwak|bivou?a|dispersed|bush|wild|backcountry|shelter|\btent\b|overflow|primitive/i.test(name) ? 'wild' : sub === 'caravan_site' ? 'park' : 'site');
const pick = (list, v) => { let t = v * list.reduce((s, [, w]) => s + w, 0); for (const [k, w] of list) if ((t -= w) < 0) return k; return list[0][0]; };
const WHO = { park: [['van', 5], ['caravan', 5], ['tunnel', 1]], site: [['tent', 6], ['tunnel', 4], ['van', 2.6], ['caravan', 1.6], ['bell', 0.9]], wild: [['tent', 7], ['van', 1.2]] };
// One site -> what stands on it: [{ kind, x, z, id, way }]. Rows of pitches turned the way the site lies, the nearest to its middle first, a little out of line
export function pitches(a, land = 'austria') {
  const sort = a.sort || 'site', n = CAMP.ALL[sort], t = lot(a.id, 1) * Math.PI, u = [Math.cos(t), Math.sin(t)], d = CAMP.APART * (sort === 'wild' ? 1.25 : 1), at = []; for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) at.push([i, j, Math.hypot(i, j * 0.9 + 0.2)]);
  at.sort((p, q) => p[2] - q[2] || p[0] - q[0] || p[1] - q[1]); const out = [], fires = sort === 'wild' || ['america', 'canada', 'australia', 'newzealand', 'southafrica'].includes(land);
  for (let k = 0; out.length < n + (fires ? 2 : 0) && k < at.length; k++) {
    const id = (Math.imul(a.id ^ (k + 1), 2654435761) ^ (k * 977)) >>> 0, [i, j] = at[k]; if (k && lot(id, 2) < 0.14) continue; const o = 0.16, s = (i + (lot(id, 3) - 0.5) * o * 2) * d, q = (j + (lot(id, 4) - 0.5) * o * 2) * d, x = a.x + u[0] * s - u[1] * q, z = a.z + u[1] * s + u[0] * q;
    let kind = pick(WHO[sort], lot(id, 5)); if (fires && (k === 0 || out.length === 7)) kind = 'fire';
    // tents look to the middle of it, more or less; vans and caravans stand in rows
    const wheels = kind === 'van' || kind === 'caravan', w = wheels ? t + (lot(id, 6) < 0.5 ? 0 : Math.PI) + (lot(id, 7) - 0.5) * 0.16 : k ? Math.atan2(a.z - z, a.x - x) + (lot(id, 7) - 0.5) * 1.6 : t; out.push({ kind, x, z, id, name: a.name || '', camp: a.id, way: [Math.cos(w), Math.sin(w)] });
  }
  return out;
}
// Every site's, and where two sites lie close together the later one's pitches keep off the first one's
export function allPitches(camps, land) {
  const out = []; for (const a of camps) { const n = out.length; for (const p of pitches(a, land)) { let room = true; for (let i = 0; i < n && room; i++) room = Math.hypot(out[i].x - p.x, out[i].z - p.z) > CAMP.APART * 0.8; if (room) out.push(p); } }
  return out;
}
// how the ground lies under it: [rise a metre to the east, to the south]; null while it is not in, false where nobody would sleep
export function lies(x, z, r, ground, steep = CAMP.STEEP.tent) {
  const q = [ground(x + r, z), ground(x - r, z), ground(x, z + r), ground(x, z - r)]; if (q.some((v) => v == null)) return null;
  const g = [(q[0] - q[1]) / (2 * r), (q[2] - q[3]) / (2 * r)]; return Math.hypot(...g) < steep ? g : false;
}

// ---------- shapes: +z is the way out of the tent, or the way the van drives ----------
const CLOTH = [['#b9693a', '#84492a'], ['#4d7a4a', '#33533a'], ['#3f6f95', '#2b4a66'], ['#b9a77f', '#867654'], ['#8d9491', '#5f6664'], ['#a2483f', '#6f302c'], ['#d0b23c', '#8d7a34'], ['#5d8a86', '#3c5c5b']], POLE = '#c4c7c8', DARK = '#26292c', GLASS = '#39444a', RIM = '#9a9ea0', WHITE = '#eeede8', LAMP = '#f7e3b4', STEEL = '#8a8e90';
const tri = (S, a, b, c, col) => { for (const p of [a, b, c]) S.v(p, col); };
// what is lit after dark: from corner `from` on, as strong as `how` (above 0 the cloth itself, below 0 a window or a lamp)
const light = (S, from, how) => { (S.lit ||= []).push([from, S.pos.length / 3, how]); };
const guy = (S, a, b) => S.tube(a, b, 0.009, 0.009, 3, '#d9d5c6').box(b[0], 0.03, b[2], 0.012, 0.05, 0.012, STEEL);
function chair(S, x, z, a, col) {
  S.seat('chair', x, 0.41, z, Math.sin(a), Math.cos(a));
  const c = Math.cos(a), s = Math.sin(a), P = (u, y, v) => [x + u * c + v * s, y, z - u * s + v * c]; S.quad(P(-0.25, 0.42, 0.22), P(0.25, 0.42, 0.22), P(0.25, 0.38, -0.2), P(-0.25, 0.38, -0.2), col).quad(P(-0.25, 0.38, -0.2), P(0.25, 0.38, -0.2), P(0.25, 0.86, -0.36), P(-0.25, 0.86, -0.36), col);
  for (const q of [-1, 1]) S.tube(P(q * 0.27, 0, 0.24), P(q * 0.27, 0.62, -0.26), 0.014, 0.014, 3, DARK).tube(P(q * 0.27, 0, -0.3), P(q * 0.27, 0.6, 0.2), 0.014, 0.014, 3, DARK).box(...P(q * 0.27, 0.62, -0.02), 0.03, 0.012, 0.03, col);
}
function table(S, x, z, lamp) { S.box(x, 0.7, z, 0.45, 0.014, 0.3, '#b9b4a6'); for (const s of [-1, 1]) S.tube([x + s * 0.4, 0, -0.24 + z], [x + s * 0.36, 0.7, 0.24 + z], 0.013, 0.013, 3, STEEL).tube([x + s * 0.4, 0, 0.24 + z], [x + s * 0.36, 0.7, -0.24 + z], 0.013, 0.013, 3, STEEL); if (lamp) { const f = S.pos.length / 3; S.box(x + 0.2, 0.8, z, 0.05, 0.085, 0.05, LAMP); light(S, f, -2); } }
// Cloth between poles: one panel of at(r, k) -> [x, y, z], from (r, k) to (r + 1, k + 1), in m x n pieces, lit as the curve it is and not as flat boards
function cloth(S, at, r, k, m, n, col) {
  const P = (u, v) => at(r + u, k + v), out = (u, v) => { const e = 0.02, a = Math.max(0, u - e), b = Math.min(1, u + e), c = Math.max(0, v - e), d = Math.min(1, v + e), p = P(a, v), q = P(b, v), s = P(u, c), t = P(u, d), x = [0, 1, 2].map((i) => q[i] - p[i]), y = [0, 1, 2].map((i) => t[i] - s[i]); return [y[1] * x[2] - y[2] * x[1], y[2] * x[0] - y[0] * x[2], y[0] * x[1] - y[1] * x[0]]; };
  for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) { const C = [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]].map(([p, q]) => [p / m, q / n]), o = S.pos.length / 3; S.quad(...C.map((c) => P(...c)), col); [0, 1, 2, 0, 2, 3].forEach((c, q) => { const w = out(C[c][0] * 0.98 + 0.01, C[c][1]); if (Math.hypot(...w) > 1e-9) S.out(o + q, ...w); }); }
}
// a value between those at whole numbers, on a curve through them
const between = (A, t) => { const i = Math.max(0, Math.min(A.length - 2, Math.floor(t))), f = t - i, g = (j) => A[Math.max(0, Math.min(A.length - 1, j))], a = g(i), b = g(i + 1), m = i > 0 ? (b - g(i - 1)) / 2 : b - a, n = i < A.length - 2 ? (g(i + 2) - a) / 2 : b - a; return a + f * (m + f * (3 * (b - a) - 2 * m - n + f * (2 * (a - b) + m + n))); };
const slack = (t) => { const f = t - Math.floor(t); return 4 * f * (1 - f); };   // 0 at a pole, 1 half way to the next
// a skin over hoops: rings = [[y, half width, half depth]], n sides, the front ones the door; it hangs in a little between the poles
function skin(S, rings, n, colours, door, turn = 0.5) {
  const at = (r, k) => { const [y, a, b] = [0, 1, 2].map((i) => (r <= 1 ? rings[0][i] + (rings[1][i] - rings[0][i]) * r : between(rings.slice(1).map((q) => q[i]), r - 1))), t = (k + turn) / n * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), q = Math.pow(Math.pow(Math.abs(c), 2.6) + Math.pow(Math.abs(s), 2.6), -1 / 2.6) * (1 - 0.035 * slack(k)); return [s * q * a, y, c * q * b]; };
  for (let r = 0; r < rings.length - 1; r++) for (let k = 0; k < n; k++) cloth(S, at, r, k, r ? 2 : 1, 3, k === n - 1 && r < door || !r ? colours[1] : colours[0]);
  return at;
}
// a body on wheels: the outline of its side [[z, y]], as wide as `half` below the belt and drawn in above it
function hull(S, side, half, belt, inn, col, under = col) {
  const y1 = Math.max(...side.map((p) => p[1])), X = (y) => half - inn * Math.max(0, (y - belt) / (y1 - belt || 1)), c = side.reduce((s, p) => [s[0] + p[0] / side.length, s[1] + p[1] / side.length], [0, 0]);
  // (its sheet bends where the outline turns a little, and folds where it turns a lot)
  const N = side.map((a, i) => { const b = side[(i + 1) % side.length], y = b[1] - a[1], z = b[0] - a[0], l = Math.hypot(y, z); return [-y / l, z / l]; }), at = (i, j) => { const n = N[i], m = N[(j + side.length) % side.length], k = n[0] * m[0] + n[1] * m[1] > 0.5 ? 1 : 0; return [0, n[1] + m[1] * k, n[0] + m[0] * k]; };
  side.forEach((a, i) => { const b = side[(i + 1) % side.length], o = S.pos.length / 3, dk = Math.min(a[1], b[1]) < belt - 0.45 && Math.abs(a[1] - b[1]) < 0.05 ? under : col; S.quad([X(a[1]), a[1], a[0]], [-X(a[1]), a[1], a[0]], [-X(b[1]), b[1], b[0]], [X(b[1]), b[1], b[0]], dk); [0, 0, 1, 0, 1, 1].forEach((e, q) => S.out(o + q, ...(e ? at(i, i + 1) : at(i, i - 1)))); for (const s of [1, -1]) tri(S, [s * X(c[1]), c[1], c[0]], s > 0 ? [s * X(b[1]), b[1], b[0]] : [s * X(a[1]), a[1], a[0]], s > 0 ? [s * X(a[1]), a[1], a[0]] : [s * X(b[1]), b[1], b[0]], col); });
  return X;
}
// one of the cars of src/cars.js set down as it is, in this colour, with its own soft edges
const CARS_OF = new Map();
function parked(S, kind, col) {
  let q = CARS_OF.get(kind); if (!q) { const o = carShape(kind), g = softGeometry(o); CARS_OF.set(kind, (q = { pos: o.S.pos, col: o.S.col, nor: g.attributes.normal.array })); g.dispose(); }
  for (let i = 0; i < q.col.length; i++) { const k = i * 3; S.v([q.pos[k], q.pos[k + 1], q.pos[k + 2]], q.col[i] === TINT ? col : q.col[i]); S.out(S.pos.length / 3 - 1, q.nor[k], q.nor[k + 1], q.nor[k + 2]); }
}
const wheel = (S, x, z, r = 0.34) => S.tube([x - 0.1, r, z], [x + 0.1, r, z], r, r, 18, DARK, true).tube([x - 0.108, r, z], [x + 0.108, r, z], r * 0.56, r * 0.56, 14, RIM, true);
// a window on a side, z0 .. z1, y0 .. y1, just outside it
const pane = (S, X, s, z0, z1, y0, y1, col = GLASS) => { const e = 0.012, a = [s * (X(y0) + e), y0], b = [s * (X(y1) + e), y1]; S.quad([a[0], a[1], z0], [a[0], a[1], z1], [b[0], b[1], z1], [b[0], b[1], z0], col); };
function awning(S, X, o, cloth) {
  const s = lot(o.id, 21) < 0.5 ? 1 : -1, x0 = s * (X(2.2) + 0.02), x1 = x0 + s * 2.1, n = 5, z0 = -1.55, w = 3.1 / n; S.box(x0, 2.26, 0, 0.06, 0.05, 1.6, WHITE); for (let i = 0; i < n; i++) S.quad([x0, 2.28, z0 + i * w], [x0, 2.28, z0 + (i + 1) * w], [x1, 2, z0 + (i + 1) * w], [x1, 2, z0 + i * w], i & 1 ? '#dcd8cc' : cloth[0]);
  for (const q of [-1, 1]) S.tube([x1, 0, q * 1.5], [x1, 2, q * 1.5], 0.016, 0.016, 4, POLE); table(S, x0 + s * 1.15, 0.1, o.litUp); chair(S, x0 + s * 1.2, 0.95, Math.PI, cloth[1]); chair(S, x0 + s * 1.3, -0.8, 0.2, cloth[1]);
}
const clothOf = (o) => CLOTH[Math.floor(lot(o.id, 20) * CLOTH.length)];
export const vanPaint = (o) => [WHITE, '#c9ccca', '#6f7f86', '#a34a35', '#5c6b52'][Math.floor(lot(o.id, 24) * 5)];
export const CAMP_DRAW = {
  tent(S, o) {
    const c = clothOf(o), k = 0.82 + 0.3 * lot(o.id, 22), f = S.pos.length / 3, h = 1.2 * k, a = 1.05 * k, b = 1.3 * k, R = [[0, a, b], [0.12, a, b], [h * 0.45, a * 0.9, b * 0.9], [h * 0.78, a * 0.62, b * 0.62], [h * 0.96, a * 0.26, b * 0.26], [h, 0, 0]], at = skin(S, R, 8, c, 3); if (o.litUp) light(S, f, 1);
    for (const q of [0, 2, 4, 6]) for (let r = 1; r < 4; r += 0.5) S.tube(at(r, q), at(r + 0.5, q), 0.013, 0.013, 4, POLE);
    for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) guy(S, [x * a * 0.72, h * 0.5, z * b * 0.72], [x * (a + 0.55), 0, z * (b + 0.5)]); if (lot(o.id, 23) < 0.55) chair(S, 1.35 * k, b + 0.35, Math.PI + 0.5, c[1]);
  },
  tunnel(S, o) {
    const c = clothOf(o), f = S.pos.length / 3, H = [[-2.3, 0.75, 0.55], [-1.7, 1.15, 1.35], [-0.6, 1.3, 1.75], [0.7, 1.32, 1.85], [1.9, 1.2, 1.7], [2.35, 1.1, 1.25]], n = 8, at = (i, k) => { const [z, w, h] = [0, 1, 2].map((q) => between(H.map((r) => r[q]), i)), t = k / n * Math.PI, s = 1 - 0.045 * slack(i); return [Math.cos(t) * w * s, Math.max(0, Math.sin(t)) ** 0.8 * h * s, z]; }, over = (k, i) => at(i, k);
    for (let i = 1; i < H.length; i++) for (let k = 0; k < n; k++) cloth(S, over, k, i - 1, 2, 3, i === 3 && (k === 1 || k === 6) ? '#c9ccc0' : i & 1 || k === 0 || k === n - 1 ? c[1] : c[0]); for (const i of [0, H.length - 1]) for (let k = 0; k < n; k++) tri(S, [0, 0, H[i][0]], ...(i ? [at(i, k), at(i, k + 1)] : [at(i, k + 1), at(i, k)]), i && k > 1 && k < 6 ? c[1] : c[0]); if (o.litUp) light(S, f, 1);
    for (let i = 1; i < H.length; i++) for (let k = 0; k < n; k++) for (const e of [0, 0.5]) S.tube(at(i, k + e), at(i, k + e + 0.5), 0.016, 0.016, 4, c[1]); for (const s of [-1, 1]) for (const i of [1, 3, 4]) guy(S, [s * H[i][1] * 0.8, H[i][2] * 0.66, H[i][0]], [s * (H[i][1] + 0.9), 0, H[i][0]]); table(S, 1.4, 2.75, o.litUp); chair(S, 0.4, 2.95, Math.PI * 0.6, c[1]); chair(S, 1.35, 3.25, Math.PI, c[1]);
  },
  bell(S, o) {
    const c = ['#d9cfb4', '#c6b993'], f = S.pos.length / 3, R = [[0, 2.15, 2.15], [0.65, 2.15, 2.15], [1.6, 1.15, 1.15], [2.55, 0.12, 0.12], [2.75, 0, 0]], n = 12, P = (r, k) => { const i = Math.min(R.length - 2, Math.floor(r)), f = r - i, t = (k + 0.5) / n * Math.PI * 2, e = R[i][1] + (R[i + 1][1] - R[i][1]) * f, q = e * (1 - (i ? 0.05 : 0.02) * slack(k) - (i ? 0.05 * slack(f) : 0)); return [Math.sin(t) * q, R[i][0] + (R[i + 1][0] - R[i][0]) * f, Math.cos(t) * q]; };
    for (let r = 1; r < R.length; r++) for (let k = 0; k < n; k++) { const col = k === n - 1 && r < 3 ? '#8f7f5c' : r === 1 ? c[1] : k & 1 ? c[0] : '#d2c7a9'; cloth(S, P, r - 1, k, r === 1 || r > 3 ? 1 : 3, 2, col); } if (o.litUp) light(S, f, 1);
    S.box(0, 0.06, 2.75, 1, 0.05, 0.5, '#7c6a55'); for (let k = 0; k < n; k += 2) { const p = P(1, k), l = 3 / Math.hypot(p[0], p[2]); guy(S, p, [p[0] * l, 0, p[2] * l]); }
  },
  // the van of src/cars.js, the same one as in the car parks (o.given: src/street.js draws it among its cars, with paint and glass), with the back windows of one you sleep in, and on some a roof that stands up
  van(S, o) {
    const c = clothOf(o), col = vanPaint(o), X = (y) => 0.945 - (y - 1.22) * 0.055; if (!o.given) parked(S, 'van', col);
    const f = S.pos.length / 3; for (const s of [-1, 1]) { pane(S, X, s, -0.75, 0.3, 1.5, 2.05); pane(S, X, s, -2.3, -1.1, 1.5, 2.05); } if (o.litUp) light(S, f, -1);
    if (lot(o.id, 25) < 0.45) { const g = S.pos.length / 3, y = 2.6; for (const s of [-1, 1]) tri(S, [s * 0.72, y, -2.4], [s * 0.72, y, 0.4], [s * 0.72, y + 0.72, 0.35], c[0]); S.quad([-0.72, y, 0.4], [0.72, y, 0.4], [0.72, y + 0.72, 0.35], [-0.72, y + 0.72, 0.35], c[0]); if (o.litUp) light(S, g, 1); S.quad([-0.8, y + 0.04, -2.5], [0.8, y + 0.04, -2.5], [0.8, y + 0.78, 0.45], [-0.8, y + 0.78, 0.45], col); } if (o.summer) awning(S, X, o, c);
  },
  caravan(S, o) {
    const c = clothOf(o), X = hull(S, [[-2.35, 0.55], [2, 0.5], [2.35, 0.72], [2.48, 1.15], [2.42, 1.75], [2.2, 2.2], [1.85, 2.46], [1.3, 2.56], [-1.6, 2.58], [-2.15, 2.46], [-2.38, 2.15]], 1.08, 0.9, 0.05, WHITE, '#77797a'); for (const s of [-1, 1]) { wheel(S, s * 1, -0.15, 0.32); pane(S, X, s, -2.36, 2.38, 0.98, 1.1, c[0]); } S.tube([0.55, 0.45, 2.1], [0, 0.45, 3.45], 0.04, 0.04, 4, STEEL).tube([-0.55, 0.45, 2.1], [0, 0.45, 3.45], 0.04, 0.04, 4, STEEL).tube([0, 0, 3.2], [0, 0.6, 3.2], 0.035, 0.035, 5, STEEL).box(0, 0.72, 2.72, 0.42, 0.2, 0.2, '#dcdbd4');
    const door = lot(o.id, 21) < 0.5 ? 1 : -1; pane(S, X, door, 0.85, 1.45, 0.62, 2.18, '#d3d1c8'); const f = S.pos.length / 3; for (const s of [-1, 1]) { pane(S, X, s, -1.9, -1, 1.35, 1.95); pane(S, X, s, -0.6, 0.35, 1.35, 1.95); } S.quad([-0.78, 1.2, 2.49], [0.78, 1.2, 2.49], [0.76, 1.72, 2.44], [-0.76, 1.72, 2.44], GLASS).quad([0.7, 1.35, -2.385], [-0.7, 1.35, -2.385], [-0.7, 1.95, -2.395], [0.7, 1.95, -2.395], GLASS); if (o.litUp) light(S, f, -1);
    if (o.summer) awning(S, X, o, c);
  },
  fire(S, o) {
    for (let k = 0; k < 9; k++) { const t = k / 9 * Math.PI * 2, r = 0.5; S.stone(Math.sin(t) * r, 0.07, Math.cos(t) * r, 0.15 + 0.05 * lot(o.id, 50 + k), 0.12 + 0.05 * lot(o.id, 30 + k), 0.14 + 0.05 * lot(o.id, 40 + k), ['#77726a', '#625e58', '#837a6e'][k % 3], lot(o.id, 60 + k)); } S.box(0, 0.02, 0, 0.36, 0.02, 0.36, '#1d1b1a');
    const f = S.pos.length / 3; for (let k = 0; k < 3; k++) { const t = k * 2.1; S.tube([Math.sin(t) * 0.3, 0.05, Math.cos(t) * 0.3], [-Math.sin(t) * 0.12, 0.22, -Math.cos(t) * 0.12], 0.045, 0.04, 9, '#3a2a20', true); } light(S, f, -2);
    for (const [t, q] of [[0.4, '#7a6146'], [2.5, '#6a543d'], [4.6, '#80674b']]) { const x = Math.sin(t) * 1.45, z = Math.cos(t) * 1.45, a = Math.cos(t) * 0.75, b = -Math.sin(t) * 0.75; for (const q of [-0.52, 0.52]) S.seat('fire', x + a * q, 0.37, z + b * q, -Math.sin(t) - a * q * 0.35, -Math.cos(t) - b * q * 0.35); S.tube([x - a, 0.18, z - b], [x + a, 0.18, z + b], 0.2, 0.185, 18, q, true, GRAIN.BARK); }
  },
};
