// The bikes' shapes (src/bikes.js says how they ride): a full-suspension trail bike with moulded tubes that swell and taper into
// each other, a downhill bike with a crown above and below the head tube and a number plate, a dirt jumper with no shock at all, and an electric trail bike: a battery in a deep down tube and a motor round the cranks. Everything rigid within a moving part (frame, front end, fork lowers, rear triangle, each wheel,
// cranks) is merged per material, built once and shared by every rider; model.js gives it colours and poses it.
// Metres; forward is -z, the drivetrain is on +x. Shapes are placed on the bike at rest and shifted to the origin their
// part turns about.
import * as THREE from '../vendor/three.module.min.js';
const V = (x, y, z) => new THREE.Vector3(x, y, z);

export const HB0 = V(0, 0.8, -0.47), PIVOT = V(0, 0.36, 0.12), BB = V(0, 0.33, 0.1), HUB = { rear: V(0, 0.37, 0.59), front: V(0, 0.37, -0.59) };
export const STAY = { x: 0.066, top: V(0, 0.62, 0.3) };        // the seat stays: posed between the rocker and the rear hub
export const TYRE = { R: 0.335, r: 0.043, KNOB: 0.008 };       // to the knobs' tops: R + r + KNOB
// which tyres are on (src/setup.js): how high their knobs stand over the kind's own, how many are left out between them, and how long and wide each is. No higher at the knobs' tops: what they gain comes off the casing
export const KNOBBLY = { all: { KNOB: 1, N: 1, BIG: 1 }, fast: { KNOB: 0.5, N: 1.25, BIG: 0.8 }, mud: { KNOB: 1.5, N: 0.64, BIG: 1 } };
export const tyreShape = (kind, tyres = 'all') => { const T = TYRES[kind], K = KNOBBLY[tyres]; if (!K || K === KNOBBLY.all) return T; const KNOB = T.KNOB * K.KNOB; return (T[tyres] ||= { R: T.R + (T.KNOB - KNOB) / 2, r: T.r + (T.KNOB - KNOB) / 2, KNOB, N: K.N, BIG: K.BIG, gum: T === TYRES.jump }); };
// the same height for every bike: fatter and knobblier for downhill, nearly bald on a dirt jumper
export const TYRES = { trail: TYRE, dh: { R: 0.331, r: 0.0465, KNOB: 0.0085 }, electric: { R: 0.333, r: 0.0448, KNOB: 0.0082 }, jump: { R: 0.341, r: 0.0415, KNOB: 0.0035 } };
export const CHAIN_X = 0.08;
export const POST = { LONG: 0.125, WAY: V(0, 0.055, 0.0175).normalize(), TOP: 0.843 };   // a dropper post: m it goes up, which way, and how high the saddle's top is when it is down (src/posture.js says when)

// A few big buffers instead of many small ones (fewer draw calls)
export function mergeGeometries(gs) {
  let nv = 0, ni = 0;
  for (const g of gs) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
  const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let v = 0, i = 0;
  for (const g of gs) {
    const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, n = P.count;
    pos.set(P.array.subarray(0, n * 3), v * 3);
    if (N) nor.set(N.array.subarray(0, n * 3), v * 3);
    if (U) uv.set(U.array.subarray(0, n * 2), v * 2);
    if (g.index) { const a = g.index.array; for (let k = 0; k < g.index.count; k++) idx[i++] = a[k] + v; }
    else for (let k = 0; k < n; k++) idx[i++] = v + k;
    v += n;
  }
  const out = new THREE.BufferGeometry();
  for (const [k, w] of [['color', 3], ['tread', 1]]) if (gs[0].attributes[k]) out.setAttribute(k, new THREE.BufferAttribute(Float32Array.from(gs.flatMap((g) => Array.from(g.attributes[k].array))), w));
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingSphere();
  return out;
}

// Black parts, bare metal and rubber share one material: their colour is in the vertices
export const PAINT = { black: '#16181d', alloy: '#8b939d', steel: '#5d636c', tyre: '#262628', gum: '#94683c', plate: '#eceae2' };
function painted(g, name, T = TYRE) {
  const c = new THREE.Color(PAINT[name]), wall = new THREE.Color(PAINT.gum), n = g.attributes.position.count, a = new Float32Array(n * 3), P = g.attributes.position;
  // (a dirt jumper's tyres have tan side walls)
  for (let i = 0; i < n; i++) { const q = name === 'tyre' && (T === TYRES.jump || T.gum) && Math.hypot(P.getY(i), P.getZ(i)) < T.R + T.r * 0.45 ? wall : c; a.set([q.r, q.g, q.b], i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.setAttribute('tread', new THREE.BufferAttribute(name === 'tyre' ? treadOf(g, T) : new Float32Array(n), 1)); return g;
}
// how well dirt holds on to a tyre there, 0 .. 1: packed between the knobs, worn off their tops, less down the sides (src/grime.js)
function treadOf(g, T) {
  const p = g.attributes.position, a = new Float32Array(p.count); for (let i = 0; i < a.length; i++) { const out = Math.hypot(p.getY(i), p.getZ(i)) - T.R, x = p.getX(i), lift = Math.hypot(out, x) - T.r, v = Math.abs(Math.atan2(x, out)); a[i] = lift > T.KNOB / 2 ? 0.3 : v < 1.25 ? 1 : 0.3; } return a;
}
// How finely the shape being built is cut: 1 as it always was; 2 for the one bike you see from close by, your own on High and the garage's (see bikeParts).
// SIDES, STEPS: so many times the points round a tube and the rings along a bent one
let fine = false; export const FINE = { SIDES: 1.6, STEPS: 1.6, ROUND: 96, KNOBS: 80, LINK: 0.0127, COGS: 11 };
const more = (n, k) => (fine ? Math.max(n + 1, Math.round(n * k)) : n);
// { black: [...], alloy: [...], frame: [...] } -> { parts, frame }: one shape a material
function byMaterial(set, T) {
  const out = {}, parts = [];
  for (const [k, gs] of Object.entries(set)) { const g = mergeGeometries(gs); if (PAINT[k]) parts.push(painted(g, k, T)); else out[k] = g; }
  if (parts.length) out.parts = mergeGeometries(parts);
  return out;
}

// A moulded tube along `path` = [[point, half width across, half height], ...] through a smooth curve. across: the
// direction the width is measured in; n: points round it; steps: rings between two path points; box: 1 an ellipse,
// towards 0.5 a rounded box. Closed at both ends.
const _t = new THREE.Vector3(), _a = new THREE.Vector3(), _u = new THREE.Vector3();
export function loft(path, { across = V(1, 0, 0), n = 10, steps = 3, box = 1 } = {}) {
  n = more(n, FINE.SIDES); steps = more(steps, FINE.STEPS);
  const curve = path.length > 2 ? new THREE.CatmullRomCurve3(path.map((p) => p[0]), false, 'centripetal') : new THREE.LineCurve3(path[0][0], path[1][0]);
  const S = (path.length - 1) * (path.length > 2 ? steps : 1), pos = [], idx = [];
  for (let s = 0; s <= S; s++) {
    const q = s / S, f = q * (path.length - 1), i = Math.min(path.length - 2, Math.floor(f)), k = f - i, e = path.length > 2 ? k * k * (3 - 2 * k) : k;
    const c = curve.getPoint(q); curve.getTangent(q, _t);
    _a.copy(across).addScaledVector(_t, -across.dot(_t)).normalize(); _u.crossVectors(_t, _a);
    const w = path[i][1] + (path[i + 1][1] - path[i][1]) * e, h = path[i][2] + (path[i + 1][2] - path[i][2]) * e;
    for (let j = 0; j < n; j++) {
      const a = (j + 0.5) / n * Math.PI * 2, x = Math.cos(a), y = Math.sin(a), X = Math.sign(x) * Math.abs(x) ** box * w, Y = Math.sign(y) * Math.abs(y) ** box * h;
      pos.push(c.x + _a.x * X + _u.x * Y, c.y + _a.y * X + _u.y * Y, c.z + _a.z * X + _u.z * Y);
      if (s < S) { const p = s * n + j, r = s * n + (j + 1) % n; idx.push(p, r, p + n, r, r + n, p + n); }
    }
  }
  for (const [ring, flip] of [[0, true], [S, false]]) {
    const base = pos.length / 3; for (let j = 0; j < n; j++) pos.push(...pos.slice((ring * n + j) * 3, (ring * n + j) * 3 + 3));
    for (let j = 1; j < n - 1; j++) idx.push(base, base + (flip ? j + 1 : j), base + (flip ? j : j + 1));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const rod = (a, b, r, o = {}) => loft([[a, r, r], [b, o.r2 ?? r, o.r2 ?? r]], { across: Math.abs(b.x - a.x) > Math.hypot(b.y - a.y, b.z - a.z) ? V(0, 1, 0) : V(1, 0, 0), n: 8, ...o });
const box = (w, h, d, at, tilt = 0) => new THREE.BoxGeometry(w, h, d).rotateX(tilt).translate(at.x, at.y, at.z);
// a flat ring in the wheel's plane, `t` thick, with teeth if any: both faces (inner: the one towards the frame) and the
// outer edge
function plate(x, r0, r1, t, seg, teeth = 0, inner = true, deep = teeth * 0.00022) {
  const pos = [], idx = [];
  const N = teeth ? teeth * 2 : seg, at = (r, i, X) => { const a = i / N * Math.PI * 2; return [X, Math.cos(a) * r, Math.sin(a) * r]; };
  for (let i = 0; i < N; i++) {
    const R = teeth && i % 2 ? r1 - deep : r1, R2 = teeth && (i + 1) % 2 ? r1 - deep : r1, A = x + t / 2, B = x - t / 2;
    for (const [a, b, c, d] of [[at(r0, i, A), at(R, i, A), at(R2, i + 1, A), at(r0, i + 1, A)], ...(inner ? [[at(r0, i + 1, B), at(R2, i + 1, B), at(R, i, B), at(r0, i, B)]] : []), [at(R, i, A), at(R, i, B), at(R2, i + 1, B), at(R2, i + 1, A)]]) {
      const o = pos.length / 3; pos.push(...a, ...b, ...c, ...d); idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

// a closed outline [[r, x], ...] turned about the axle: smooth round the wheel, its edges as sharp as they are drawn
function hoop(line, seg) {
  const pos = [], nor = [], idx = [];
  for (let k = 0; k + 1 < line.length; k++) {
    const [r0, x0] = line[k], [r1, x1] = line[k + 1], l = Math.hypot(r1 - r0, x1 - x0), nr = (x1 - x0) / l, nx = -(r1 - r0) / l, o = pos.length / 3;
    for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2, c = Math.cos(a), q = Math.sin(a); pos.push(x0, c * r0, q * r0, x1, c * r1, q * r1); for (let j = 0; j < 2; j++) nor.push(nx, c * nr, q * nr); }
    for (let i = 0; i < seg; i++) { const p = o + i * 2; idx.push(p, p + 2, p + 1, p + 1, p + 2, p + 3); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g;
}
// A chain along points [x, y, z], link by link: wide and narrow ones in turn, each two side plates and the roller they turn on. -> shapes
export function chain(path) {
  const at = [0]; for (let i = 1; i < path.length; i++) at.push(at[i - 1] + Math.hypot(...path[i].map((v, k) => v - path[i - 1][k])));
  const long = at[at.length - 1], n = Math.max(1, Math.round(long / FINE.LINK)), out = []; let k = 1;
  const on = (d) => { while (k > 1 && at[k - 1] > d) k--; while (k < path.length - 1 && at[k] < d) k++; const q = (d - at[k - 1]) / (at[k] - at[k - 1]); return V(...path[k - 1].map((v, j) => v + (path[k][j] - v) * q)); };
  for (let i = 0; i < n; i++) {
    const a = on(i * long / n), b = on((i + 1) * long / n), m = a.clone().add(b).multiplyScalar(0.5), dir = b.clone().sub(a), tilt = Math.atan2(dir.y, dir.z), side = i % 2 ? 0.0022 : 0.0033;
    for (const s of [-side, side]) out.push(new THREE.BoxGeometry(0.0009, i % 2 ? 0.0076 : 0.0086, dir.length() * 1.22).rotateX(-tilt).translate(m.x + s, m.y, m.z));
    out.push(new THREE.CylinderGeometry(0.0036, 0.0036, 0.0046, 5, 1, true).rotateZ(Math.PI / 2).translate(a.x, a.y, a.z));
  }
  return out;
}
const bow = (y, z, r, from, to, x, n = 14) => Array.from({ length: n + 1 }, (_, i) => { const a = from + (to - from) * i / n; return [x, y + Math.cos(a) * r, z + Math.sin(a) * r]; });

// tyre: a round casing with separate knobs, pairs down the middle and a block on each shoulder, a half step apart
function tyre(T) {
  const casing = new THREE.TorusGeometry(T.R, T.r, fine ? 16 : 8, fine ? FINE.ROUND : 36).rotateY(Math.PI / 2), N = 2 * Math.round((fine ? FINE.KNOBS : 38) * (T.N || 1) / 2), B = T.BIG || 1, pos = [], idx = [];
  const knob = (a, v, wide, long) => {   // a: round the wheel, v: across the tread from its middle
    wide *= B; long *= B;
    const c = [];
    for (const [lift, k] of [[-0.004, 1.15], [T.KNOB, 0.85]]) for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const A = a + i * long * k / (2 * T.R), W = v + j * wide * k / (2 * T.r), R = T.R + Math.cos(W) * (T.r + lift);
      c.push([Math.sin(W) * (T.r + lift), Math.cos(A) * R, Math.sin(A) * R]);
    }
    for (const f of [[4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]) { const p = pos.length / 3; for (const q of f) pos.push(...c[q]); idx.push(p, p + 1, p + 2, p, p + 2, p + 3); }
  };
  // (from close by: twice as many and smaller, the middle pairs close and wide in turn, one between them and the shoulder at every other)
  if (fine) for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2, h = Math.PI / N, odd = i % 2; for (const s of [1, -1]) { knob(a + (s > 0 ? 0.006 : 0), s * (odd ? 0.27 : 0.17), odd ? 0.012 : 0.0135, 0.0175); knob(a + h, s * 0.98, 0.0145, odd ? 0.019 : 0.0155); if (odd) knob(a + h * 0.4, s * 0.62, 0.0105, 0.0165); } }
  else for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2, h = Math.PI / N; for (const s of [1, -1]) { knob(a + (i % 2 ? 0.012 : 0), s * 0.2, 0.013, 0.02); knob(a + h, s * 0.98, 0.016, 0.024); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return mergeGeometries([casing, g]);
}
// the sprockets at the back, big ones inside; the chain lies on ON
const cog = (k) => ({ r: 0.076 - k * 0.0056, x: 0.044 + k * 0.0034 }), ON = 8;
// spokes, rim, hub, disc (and the gears at the back), about the wheel's own centre
function wheel(back, kind, tyres) {
  const spokes = [];
  for (let i = 0; i < 28; i++) { const q = i * Math.PI / 14, h = q + (i % 4 < 2 ? 0.9 : -0.9), s = i % 2 ? 1 : -1; spokes.push(rod(V(0.03 * s, Math.cos(h) * 0.026, Math.sin(h) * 0.026), V(0.004 * s, Math.cos(q) * 0.29, Math.sin(q) * 0.29), 0.0022, { n: 3 })); }
  const line = [[0.283, -0.004], [0.291, -0.016], [0.306, -0.0165], [0.306, 0.0165], [0.291, 0.016], [0.283, 0.004], [0.283, -0.004]];
  const rim = fine ? hoop(line, FINE.ROUND) : new THREE.LatheGeometry(line.map(([x, y]) => new THREE.Vector2(x, y)), 36).toNonIndexed().rotateZ(Math.PI / 2);
  if (!fine) rim.computeVertexNormals();
  if (fine) spokes.push(...spokes.map((_, i) => { const q = i * Math.PI / 14, s = i % 2 ? 1 : -1; return rod(V(0.004 * s, Math.cos(q) * 0.268, Math.sin(q) * 0.268), V(0.0035 * s, Math.cos(q) * 0.285, Math.sin(q) * 0.285), 0.0036, { n: 4 }); }));   // nipples
  const black = [plate(-0.055, 0.028, 0.04, 0.006, 12)];
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3, b = a + 0.5; black.push(rod(V(-0.055, Math.cos(a) * 0.035, Math.sin(a) * 0.035), V(-0.055, Math.cos(b) * 0.074, Math.sin(b) * 0.074), 0.0035, { n: 4 })); }
  if (fine) black.push(rod(V(0, 0.29, 0.0324), V(0, 0.246, 0.0275), 0.0032, { n: 6 }));   // the valve
  // the brake disc: a plain ring, or two rings with struts between them, open where the holes are
  const disc = fine ? [plate(-0.055, 0.0885, 0.0955, 0.0022, 72), plate(-0.055, 0.072, 0.079, 0.0022, 60), ...Array.from({ length: 30 }, (_, i) => { const a = i * Math.PI / 15, b = a + 0.075; return rod(V(-0.055, Math.cos(a) * 0.078, Math.sin(a) * 0.078), V(-0.055, Math.cos(b) * 0.0895, Math.sin(b) * 0.0895), 0.0011, { n: 4 }); })] : [plate(-0.055, 0.072, 0.095, 0.003, 28)];
  const steel = [], alloy = [...disc, rod(V(-0.064, 0, 0), V(0.064, 0, 0), 0.016), rod(V(-0.04, 0, 0), V(-0.024, 0, 0), 0.03, { n: 12 }), rod(V(0.024, 0, 0), V(0.036, 0, 0), 0.03, { n: 12 })];
  if (back && fine && kind !== 'jump') for (let k = 0; k < FINE.COGS; k++) { const { r, x } = cog(k); (k % 2 ? steel : alloy).push(plate(x, 0.0135, r + 0.002, 0.0018, 0, Math.round(2 * Math.PI * r / FINE.LINK), !k, 0.0045)); }
  else if (back) for (let k = 0; k < (kind === 'jump' ? 1 : 6); k++) alloy.push(kind === 'jump' ? plate(CHAIN_X, 0.018, 0.042, 0.004, 0, 13) : plate(0.044 + k * 0.0062, 0.018, 0.078 - k * 0.0098, 0.0028, 0, 24 - k * 3, !k));
  return byMaterial({ rim: [rim, ...spokes], alloy, ...(steel.length ? { steel } : {}), black, tyre: [tyre(tyreShape(kind, tyres))] }, tyreShape(kind, tyres));
}

function build(kind = 'trail') {
  const dh = kind === 'dh', jump = kind === 'jump', volt = kind === 'electric', k = dh ? 1.16 : 1;
  const P = { bike: {}, front: {}, lowers: {}, rear: {}, saddle: {} };
  const put = (part, mat, ...gs) => (P[part][mat] ||= []).push(...gs);
  // ---- frame: a boxy down tube that fills out into the bottom bracket, a slim top tube dropping to the seat tube
  if (jump) {
    // ---- a dirt jumper's frame: slim round tubes, the top one falling away to a low seat, stays from there to the hub and nothing that moves
    put('bike', 'frame',
      loft([[V(0, 0.335, 0.085), 0.027, 0.026], [V(0, 0.5, -0.1), 0.0225, 0.0225], [V(0, 0.72, -0.335), 0.0215, 0.022], [V(0, 0.838, -0.455), 0.022, 0.03]], { n: 12 }),
      loft([[V(0, 0.655, 0.195), 0.0165, 0.0165], [V(0, 0.735, -0.02), 0.0185, 0.0175], [V(0, 0.85, -0.28), 0.0185, 0.018], [V(0, 0.92, -0.44), 0.019, 0.024]], { n: 12 }),
      loft([[V(0, 0.34, 0.1), 0.024, 0.024], [V(0, 0.5, 0.147), 0.0185, 0.0185], [V(0, 0.695, 0.206), 0.018, 0.018]], { n: 12 }),
      loft([[V(0, 0.77, -0.375), 0.006, 0.02], [V(0, 0.81, -0.36), 0.006, 0.026], [V(0, 0.865, -0.33), 0.006, 0.02]], { n: 6 }),
      loft([[V(0, 0.79, -0.4725), 0.031, 0.031], [V(0, 0.87, -0.4525), 0.0245, 0.0255], [V(0, 0.955, -0.4313), 0.028, 0.028]], { n: 14 }), rod(V(-0.046, 0.33, 0.1), V(0.046, 0.33, 0.1), 0.028, { n: 14 }),
      ...[1, -1].map((s) => loft([[V(0.012 * s, 0.655, 0.2), 0.009, 0.011], [V(0.05 * s, 0.6, 0.27), 0.0085, 0.0095], [V(0.066 * s, 0.5, 0.41), 0.0075, 0.009], [V(0.07 * s, 0.385, 0.585), 0.007, 0.014]], { n: 8, steps: 2 })));
    put('bike', 'black',
      rod(V(0, 0.779, -0.4753), V(0, 0.791, -0.4723), 0.036, { n: 14 }), rod(V(0, 0.954, -0.4315), V(0, 0.964, -0.429), 0.031, { n: 14, r2: 0.024 }));   // headset cups
    put('bike', 'alloy', rod(V(0, 0.682, 0.202), V(0, 0.702, 0.208), 0.0225, { n: 12 }), rod(V(0, 0.7, 0.2075), V(0, 0.795, 0.237), 0.0135));   // seat clamp, post
  } else {
    put('bike', 'frame',
      volt ? loft([[V(0, 0.372, 0.06), 0.043, 0.05], [V(0, 0.44, -0.022), 0.041, 0.05], [V(0, 0.63, -0.222), 0.039, 0.047], [V(0, 0.775, -0.378), 0.036, 0.045], [V(0, 0.846, -0.456), 0.027, 0.041]], { n: 14, box: 0.62 })   // (eight hundred watt hours lie in it)
        : loft([[V(0, 0.335, 0.085), 0.044 * k, 0.04 * k], [V(0, 0.42, -0.02), 0.036 * k, 0.036 * k], [V(0, 0.63, -0.232), 0.03 * k, 0.029 * k], [V(0, 0.8, -0.412), 0.028, 0.036], [V(0, 0.846, -0.458), 0.025, 0.04]], { n: 12, box: 0.72 }),
      loft([[V(0, 0.7, 0.2), 0.017, 0.017], [V(0, 0.745, 0.06), 0.021, 0.016], [V(0, 0.83, -0.2), 0.023, 0.019], [V(0, 0.905, -0.39), 0.024, 0.029], [V(0, 0.92, -0.44), 0.022, 0.034]], { n: 12, box: 0.78 }),
      loft([[V(0, 0.34, 0.1), 0.034, 0.036], [V(0, 0.45, 0.13), 0.023, 0.026], [V(0, 0.6, 0.175), 0.02, 0.022], [V(0, 0.735, 0.218), 0.0195, 0.0195]], { n: 12 }),
      loft([[V(0, 0.625, 0.17), 0.009, 0.013], [V(0, 0.69, 0.12), 0.009, 0.011], [V(0, 0.738, 0.045), 0.01, 0.014]], { n: 8 }),
      loft([[V(0, 0.79, -0.4725), 0.033, 0.033], [V(0, 0.83, -0.4625), 0.03, 0.031], [V(0, 0.9, -0.445), 0.026, 0.027], [V(0, 0.955, -0.4313), 0.029, 0.029]], { n: 14 }),
      rod(V(-0.046, 0.33, 0.1), V(0.046, 0.33, 0.1), 0.031, { n: 14 }));
    put('bike', 'black',
      rod(V(0, 0.779, -0.4753), V(0, 0.791, -0.4723), 0.036, { n: 14 }), rod(V(0, 0.954, -0.4315), V(0, 0.964, -0.429), 0.031, { n: 14, r2: 0.024 }),   // headset cups
      loft([[V(0, 0.352, 0.02), 0.03, 0.012], [V(0, 0.41, -0.056), 0.03, 0.01], [V(0, 0.5, -0.157), 0.024, 0.008]], { n: 8, box: 0.75 }),            // rock guard under the down tube
      // shock: from the rocker down to the down tube, ahead of the seat tube
      rod(V(0, 0.6, 0.082), V(0, 0.545, 0.052), 0.013), rod(V(0, 0.55, 0.055), V(0, 0.463, 0.007), 0.0185, { n: 10 }), loft([[V(0, 0.52, 0.076), 0.011, 0.011], [V(0, 0.45, 0.038), 0.011, 0.011]], { n: 8 }),
      loft([[V(0, 0.415, 0.0), 0.014, 0.03], [V(0, 0.466, 0.008), 0.014, 0.012]], { n: 6 }));
    put('bike', 'alloy',
      rod(V(0, 0.722, 0.214), V(0, 0.742, 0.2205), 0.0235, { n: 12 }),                                                                         // seat clamp
      ...[1, -1].map((s) => loft([[V(0.026 * s, 0.603, 0.08), 0.004, 0.012], [V(0.031 * s, 0.606, 0.18), 0.005, 0.019], [V((STAY.x - 0.012) * s, 0.62, 0.3), 0.005, 0.011]], { n: 8, box: 0.7 })),   // rocker link
      rod(V(-0.034, 0.603, 0.08), V(0.034, 0.603, 0.08), 0.007), rod(V(-0.038, 0.606, 0.18), V(0.038, 0.606, 0.18), 0.009), rod(V(-STAY.x - 0.006, 0.62, 0.3), V(-STAY.x + 0.016, 0.62, 0.3), 0.008), rod(V(STAY.x - 0.016, 0.62, 0.3), V(STAY.x + 0.006, 0.62, 0.3), 0.008));
    { // the shock's coil
      const R = dh ? 0.034 : 0.028, a = V(0, 0.592, 0.078), d = V(0, -0.122, -0.0668), n = V(0, -0.48, 0.877), pts = [];
      for (let i = 0; i <= 60; i++) { const q = i / 60 * Math.PI * 12, p = a.clone().addScaledVector(d, i / 60); p.x += Math.cos(q) * R; p.addScaledVector(n, Math.sin(q) * R); pts.push(p); }
      put('bike', 'rim', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), fine ? 170 : 54, dh ? 0.0068 : 0.005, fine ? 7 : 3));
    }
  }
  if (volt) {
    // the motor: a rounded housing the cranks go through, a cover with fins on either side; the battery's lid along the down tube; a display in the top tube, a switch by the left grip
    put('bike', 'black',
      loft([[V(-0.049, 0.352, 0.075), 0.05, 0.056], [V(-0.043, 0.352, 0.075), 0.072, 0.078], [V(0, 0.352, 0.075), 0.076, 0.082], [V(0.043, 0.352, 0.075), 0.072, 0.078], [V(0.049, 0.352, 0.075), 0.05, 0.056]], { across: V(0, 0, 1), n: 16, steps: 2, box: 0.8 }),
      ...[1, -1].flatMap((s) => [-0.03, -0.01, 0.01].map((z) => box(0.006, 0.05, 0.005, V(0.0485 * s, 0.352, 0.075 + z * 1.3 - 0.018), 0.5))),
      loft([[V(0, 0.425, -0.098), 0.029, 0.005], [V(0, 0.56, -0.24), 0.029, 0.005], [V(0, 0.7, -0.386), 0.026, 0.005]], { n: 8, box: 0.7 }),
      loft([[V(0, 0.9, -0.345), 0.014, 0.006], [V(0, 0.921, -0.396), 0.014, 0.006]], { n: 8, box: 0.6 }));
    put('front', 'black', box(0.022, 0.03, 0.026, V(-0.225, 1.022, -0.452), 0.3)); put('bike', 'plate', box(0.014, 0.0016, 0.026, V(0, 0.9195, -0.374), 0.39));
  }
  { // saddle: a broad tail, a slim nose dipping at the tip, on two rails
    const g = new THREE.CapsuleGeometry(0.03, 0.2, fine ? 9 : 5, fine ? 24 : 12, fine ? 6 : 1).rotateX(Math.PI / 2), S = g.attributes.position;
    for (let i = 0; i < S.count; i++) { const k = Math.min(1, Math.max(0, (S.getZ(i) + 0.02) / 0.13)); S.setXYZ(i, S.getX(i) * (0.8 + 1.7 * k * k * (3 - 2 * k)), Math.max(-0.02, S.getY(i)) * 0.8 + 0.01 * k - 0.012 * Math.max(0, -S.getZ(i) * 9 - 0.4) + 0.012, S.getZ(i)); }
    g.computeVertexNormals(); for (let i = 0, N = g.attributes.normal; i < N.count; i++) if (!N.getX(i) && !N.getY(i) && !N.getZ(i)) N.setY(i, -1);   // the flat underside
    if (jump) g.scale(0.86, 1, 0.8).rotateX(0.3);   // small, and nose up out of the way
    put('saddle', 'black', g.translate(0, 0.8, 0.25)); if (!jump) { put('saddle', 'alloy', rod(V(0, 0.795, 0.237).addScaledVector(POST.WAY, -0.2), V(0, 0.795, 0.237), 0.0135, { n: 12 })); put('bike', 'black', rod(V(0, 0.741, 0.2202), V(0, 0.757, 0.2253), 0.0185, { n: 12 })); }   // (a dropper post, in its collar)
    for (const s of [1, -1]) put('saddle', 'alloy', loft([[V(0.012 * s, 0.802, 0.15), 0.0035, 0.0035], [V(0.021 * s, 0.794, 0.21), 0.0035, 0.0035], [V(0.021 * s, 0.794, 0.27), 0.0035, 0.0035], [V(0.026 * s, 0.808, 0.33), 0.0035, 0.0035]], { n: 5, steps: 2 }));
  }
  // ---- front end: crown, stanchions, spacers and stem, a bar with rise and backsweep, levers, hoses
  put('front', 'black',
    loft([[V(-0.086, 0.768, -0.481), 0.02, 0.019], [V(-0.05, 0.779, -0.478), 0.022, 0.022], [V(0, 0.783, -0.477), 0.027, 0.02], [V(0.05, 0.779, -0.478), 0.022, 0.022], [V(0.086, 0.768, -0.481), 0.02, 0.019]], { across: V(0, 0, 1), n: 10, steps: 2, box: 0.8 }),
    rod(V(0, 0.955, -0.431), V(0, 0.99, -0.4225), 0.0185, { n: 12 }),
    loft([[V(-0.395, 1.03, -0.45), 0.011, 0.011], [V(-0.27, 1.031, -0.455), 0.011, 0.011], [V(-0.13, 1.026, -0.468), 0.0125, 0.0125], [V(-0.045, 1.006, -0.474), 0.0165, 0.0165], [V(0.045, 1.006, -0.474), 0.0165, 0.0165], [V(0.13, 1.026, -0.468), 0.0125, 0.0125], [V(0.27, 1.031, -0.455), 0.011, 0.011], [V(0.395, 1.03, -0.45), 0.011, 0.011]], { across: V(0, 1, 0), n: 8, steps: 2 }));
  put('front', 'alloy', loft([[V(0, 1.0, -0.404), 0.018, 0.013], [V(0, 1.002, -0.425), 0.024, 0.02], [V(0, 1.004, -0.45), 0.021, 0.018], [V(0, 1.006, -0.478), 0.028, 0.021], [V(0, 1.006, -0.496), 0.026, 0.016]], { n: 10, steps: 2, box: 0.75 }));
  for (const s of [1, -1]) {
    put('front', 'alloy', rod(V(0.065 * s, 0.775, -0.4775), V(0.065 * s, 0.48, -0.56), 0.0185, { n: 12 }));
    put('front', 'black', rod(V(0.27 * s, 1.031, -0.4545), V(0.393 * s, 1.03, -0.45), 0.0165, { n: 10 }), rod(V(0.387 * s, 1.03, -0.45), V(0.4 * s, 1.03, -0.4498), 0.0185, { n: 10 }));
    put('front', 'black', loft([[V(0.195 * s, 1.034, -0.476), 0.008, 0.008], [V(0.235 * s, 1.027, -0.483), 0.0095, 0.0095], [V(0.262 * s, 1.02, -0.492), 0.008, 0.008]], { across: V(0, 1, 0), n: 8, steps: 2 }));   // brake body
    put('front', 'alloy', loft([[V(0.25 * s, 1.02, -0.49), 0.006, 0.004], [V(0.29 * s, 1.01, -0.511), 0.007, 0.0035], [V(0.345 * s, 1.006, -0.513), 0.006, 0.0035]], { across: V(0, 1, 0), n: 6, steps: 2 }));       // lever
    put('front', 'black', loft([[V(0.2 * s, 1.034, -0.478), 0.0026, 0.0026], [V(0.12 * s, 1.025, -0.52), 0.0026, 0.0026], [V(0.04 * s, 0.95, -0.525), 0.0026, 0.0026], [V(0.036 * s, 0.85, -0.485), 0.0026, 0.0026]], { across: V(0, 1, 0.3).normalize(), n: 5 }));   // hose
  }
  if (dh) {
    // the second crown, above the head tube, with the legs running up through it; a number plate in front of the bars
    put('front', 'black', loft([[V(-0.088, 0.968, -0.424), 0.021, 0.013], [V(-0.045, 0.975, -0.43), 0.018, 0.013], [V(0, 0.977, -0.43), 0.027, 0.013], [V(0.045, 0.975, -0.43), 0.018, 0.013], [V(0.088, 0.968, -0.424), 0.021, 0.013]], { across: V(0, 0, 1), n: 10, steps: 2, box: 0.8 }));
    for (const s of [1, -1]) put('front', 'alloy', rod(V(0.065 * s, 0.775, -0.4775), V(0.065 * s, 0.992, -0.417), 0.0185, { n: 12 }));
    const board = (w, h, d, y, z) => box(w, h, d, V(0, y, z), -0.27);
    put('front', 'plate', board(0.19, 0.15, 0.004, 0.945, -0.532), board(0.15, 0.022, 0.004, 0.862, -0.508)); put('front', 'frame', board(0.19, 0.034, 0.003, 1.0005, -0.5505), board(0.15, 0.007, 0.003, 0.86, -0.5105));
    for (const s of [1, -1]) put('front', 'black', rod(V(0.075 * s, 1.0, -0.541), V(0.07 * s, 1.018, -0.474), 0.0035, { n: 5 }));
  }
  // ---- fork lowers: tapered legs with a brace that arches over the tyre
  for (const s of [1, -1]) put('lowers', 'black',
    loft([...(jump ? [[V(0.065 * s, 0.68, -0.504), 0.0235, 0.0235]] : [[V(0.065 * s, 0.61, -0.524), 0.0245 * k, 0.0245 * k]]), [V(0.065 * s, 0.56, -0.538), 0.026 * k, 0.027 * k], [V(0.067 * s, 0.44, -0.5715), 0.02 * k, 0.022 * k], [V(0.067 * s, 0.37, -0.59), 0.016, 0.022], [V(0.067 * s, 0.35, -0.595), 0.012, 0.014]], { n: 12, steps: 2 }));
  put('lowers', 'black', loft([[V(-0.066, 0.6, -0.54), 0.02, 0.011], [V(-0.069, 0.68, -0.553), 0.016, 0.009], [V(-0.045, 0.757, -0.55), 0.015, 0.009], [V(0, 0.778, -0.548), 0.017, 0.009], [V(0.045, 0.757, -0.55), 0.015, 0.009], [V(0.069, 0.68, -0.553), 0.016, 0.009], [V(0.066, 0.6, -0.54), 0.02, 0.011]], { across: V(0, 0, 1), n: 8 }));
  if (dh) put('lowers', 'black', loft([[V(0, 0.71, -0.36), 0.03, 0.003], [V(0, 0.775, -0.47), 0.036, 0.003], [V(0, 0.79, -0.56), 0.038, 0.003], [V(0, 0.77, -0.68), 0.034, 0.003], [V(0, 0.735, -0.75), 0.02, 0.003]], { n: 8 }));   // mudguard
  put('lowers', 'black', box(0.028, 0.06, 0.036, V(-0.066, 0.455, -0.535), 0.25));
  put('lowers', 'alloy', rod(V(-0.082, 0.37, -0.59), V(0.082, 0.37, -0.59), 0.009));
  // ---- rear triangle: chain stays spread round the tyre, dropouts, brake, derailleur, chain
  for (const s of [1, -1]) put('rear', 'frame', loft([[V(0.04 * s, 0.35, 0.115), 0.011, 0.026], [V(0.062 * s, 0.345, 0.19), 0.0085, 0.019], [V(0.067 * s, 0.352, 0.38), 0.0085, 0.013], [V(0.07 * s, 0.37, 0.575), 0.008, 0.016], [V(0.07 * s, 0.375, 0.61), 0.006, 0.016]], { n: 10, box: 0.8 }));
  put('rear', 'frame', rod(V(-0.047, 0.36, 0.12), V(0.047, 0.36, 0.12), 0.02, { n: 12 }));
  put('rear', 'alloy', rod(V(-0.053, 0.36, 0.12), V(0.053, 0.36, 0.12), 0.011), rod(V(-0.082, 0.37, 0.59), V(0.084, 0.37, 0.59), 0.008));
  put('rear', 'black', box(0.028, 0.034, 0.06, V(-0.066, 0.44, 0.545), -0.6));
  if (!jump) put('rear', 'black', loft([[V(0.084, 0.36, 0.615), 0.008, 0.016], [V(0.088, 0.318, 0.635), 0.01, 0.015]], { n: 6 }), loft([[V(CHAIN_X, 0.318, 0.63), 0.007, 0.012], [V(CHAIN_X, 0.225, 0.605), 0.007, 0.012]], { n: 6, box: 0.7 }),
    ...[[0.312, 0.627], [0.232, 0.607]].map(([y, z]) => plate(CHAIN_X, 0.003, 0.02, 0.008, 0, 11).translate(0, y, z)));
  const run = (pts) => loft(pts.map(([y, z]) => [V(CHAIN_X, y, z), 0.0035, 0.0048]), { n: 4, steps: 1, box: 0.7 });
  if (fine) {   // round the ring in front (that part stays with the frame), back over the top, round its sprocket and, but for a dirt jumper, down over the two little wheels
    const R = jump ? 0.0405 : cog(ON).r, x = jump ? CHAIN_X : cog(ON).x, low = jump ? [bow(0.37, 0.59, R, 0, Math.PI, x)] : [bow(0.37, 0.59, R, 0, 2.5, x), [[CHAIN_X, 0.312, 0.61], [CHAIN_X, 0.272, 0.617], [CHAIN_X, 0.232, 0.624], [CHAIN_X, 0.217, 0.614], [CHAIN_X, 0.2145, 0.6]]];
    put('bike', 'alloy', ...chain(bow(0.33, 0.1, 0.088, 0, -Math.PI, CHAIN_X, 22)));
    put('rear', 'alloy', ...chain([[CHAIN_X, 0.418, 0.1], ...low.flat(), [CHAIN_X, 0.242, 0.1]]));
  } else if (jump) put('rear', 'black', run([[0.418, 0.1], [0.411, 0.59]]), run([[0.243, 0.1], [0.329, 0.59]])); else put('rear', 'black', run([[0.418, 0.1], [0.424, 0.59]]), run([[0.243, 0.1], [0.214, 0.6]]));
  // ---- cranks: a toothed ring on a four-arm spider (the arms are posed)
  const crank = byMaterial({ alloy: [fine ? plate(CHAIN_X, 0.074, 0.0905, 0.0026, 0, 44, true, 0.0045) : plate(CHAIN_X, 0.072, 0.09, 0.0035, 0, 32), rod(V(-0.082, 0, 0), V(0.09, 0, 0), 0.0145, { n: 10 })],
    black: [0, 1, 2, 3].map((i) => { const a = i * Math.PI / 2 + 0.4; return loft([[V(CHAIN_X, 0, 0), 0.0035, 0.014], [V(CHAIN_X, Math.cos(a) * 0.076, Math.sin(a) * 0.076), 0.0025, 0.0055]], { n: 6 }); }) });

  const O = { bike: V(0, 0, 0), saddle: V(0, 0, 0), front: HB0, lowers: HB0, rear: PIVOT }, out = {};
  for (const [part, mats] of Object.entries(P)) { out[part] = byMaterial(mats); for (const g of Object.values(out[part])) g.translate(-O[part].x, -O[part].y, -O[part].z); }
  // unit length along y, stretched between two points by model.js
  const Y = (y) => V(0, y, 0);
  out.arm = painted(loft([[Y(-0.5), 0.0095, 0.018], [Y(-0.38), 0.0095, 0.0155], [Y(0.3), 0.0075, 0.0115], [Y(0.5), 0.0085, 0.0135]], { n: 10, steps: 2, box: 0.75 }), 'black');
  out.stay = loft([[Y(-0.5), 0.0085, 0.011], [Y(-0.2), 0.0075, 0.0095], [Y(0.35), 0.0075, 0.0095], [Y(0.5), 0.007, 0.014]], { n: 8, steps: 2, box: 0.8 });
  // a platform pedal: a dished frame round its axle, with pins
  { const gs = [rod(V(-0.056, 0, 0), V(0.05, 0, 0), 0.009)];
    for (const z of [-0.044, 0.044]) gs.push(box(0.1, 0.016, 0.014, V(0, 0, z))); for (const x of [-0.044, 0, 0.044]) gs.push(box(0.013, 0.012, 0.09, V(x, 0, 0)));
    for (const x of [-0.042, -0.014, 0.014, 0.042]) for (const z of [-0.045, 0.045]) gs.push(box(0.004, 0.028, 0.004, V(x, 0, z)));
    out.pedal = painted(mergeGeometries(gs), 'black'); }
  out.crank = crank; out.wheels = [wheel(true, kind), wheel(false, kind)]; out.stays = !jump;   // (a dirt jumper's are part of its frame)
  return out;
}

const parts = {}, all = new Set();
/** detail 2: the finer one for a bike seen from close by (above, FINE) */
export function bikeParts(kind = 'trail', detail = 1, tyres = 'all') {
  const key = `${kind} ${tyres} ${detail}`; if (parts[key]) return parts[key];
  const walk = (o) => { if (o.isBufferGeometry) all.add(o); else if (typeof o === 'object') Object.values(o).forEach(walk); };
  const own = tyres !== 'all' && bikeParts(kind, detail);   // (the same bike, but for its wheels)
  fine = detail > 1; try { parts[key] = !own ? build(kind) : { ...own, wheels: [true, false].map((back) => wheel(back, kind, tyres)) }; } finally { fine = false; } walk(parts[key]); return parts[key];
}
export const isBikeGeo = (g) => all.has(g);
