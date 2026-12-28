// The shade of a roof on its own walls: the band under the eaves, the slanting one under a gable's edge, longer the higher the sun stands,
// on every quality and as far off as the house is seen. The houses' shadow field (src/houseshade.js) leaves a house's own sunny side in the
// sun, and the shadow map is there on High only, 14 m round the rider.
//
// A wing's roof is a simple solid over a rectangle: h(a, w) = eave + pitch x (metres in from the edge). It bulges upwards, so a ray of sun
// that starts under it and leaves the rectangle over its edge has gone through it, and one that leaves under the edge has not: one sum a dot.
// Balconies and the little roof over the door shade the wall under them the same way: level slabs, one over the other, over a rectangle.
import { DRESS } from './house-dress.js';

export const EAVE = {
  THICK: 0.24,           // m: the roof's edge hangs this far under its tiles (as DRESS.THICK, src/house-dress.js)
  EDGE: 0.02, PEN: 0.012, // m: how soft the shade's rim is, and how much softer for each metre the light still has to go
  DARK: 0.94,            // the share of the sun it stops
  REACH: 0.3,            // m: what stands this far out of the roof's rectangle still belongs to it
  SKIN: 0.04,            // m: closer to the tiles than this it is the roof itself, and in the sun
  FROM: 0.05, UNDER: 0.012, // m: from the rim itself nothing is shaded, nor a slab by its own underside
};
// what hangs out over the front wall of a house, as src/house-dress.js builds it: { s0, s1: from .. to along the wall, D: how far out (m), y: the
// underside of the lowest, step: from one to the next, n: how many } or null. deck: the storey of the first balcony, 0: none (firstDeck, src/shopfront.js)
export function shelvesOf({ style: S, base, top, wings, front, trades, wall, big, doorUp = 0 }, deck) {
  if (!front || !S) return null; const [A, B] = front, L = Math.hypot(B[0] - A[0], B[1] - A[1]);
  if (deck) { let n = 0; for (let k = deck; k < Math.min(S.storeys, 6) && base + k * S.floor + 1.8 <= top + (wings ? 1 : 0); k++) n++; const s0 = L > 14 ? 0.5 : L * 0.07; return n ? { s0, s1: L - s0, D: Math.min(DRESS.DEEP, Math.max(0.9, S.eave + 0.25)), y: base + deck * S.floor - DRESS.SLAB, step: S.floor, n } : null; }
  if (S.hut || L <= 2.6 || (big && big.store) || (trades && trades.some((t) => t.i === wall && t.kind !== 'inn'))) return null;
  const n = Math.max(1, Math.round((L - 0.7) / 3.1)), k = 1 / Math.max(2.5, Math.min(3.9, (L - 0.7) / n)), s = L / 2 + (Math.floor((S.seed / 251) * n) + 0.5 - n / 2) / k; return { s0: s - 0.95, s1: s + 0.95, D: 1.1, y: base + doorUp + 2.3, step: 9, n: 1 };
}
// all of it for piece() (src/buildings.js) to measure from: a list of frames, one a wing. b: as above, and roof: its kind; null: nothing stands out over its walls
export function roofsOf(b, deck) {
  const { style: S, top, roof, front } = b, wings = roof === 'pyramid' && b.box ? [b.box] : b.wings, pitched = wings && roof !== 'flat', shelf = shelvesOf(b, deck), O = S.eave; if (!pitched && !shelf) return null;
  let list; if (pitched) list = wings.map(({ c, u, hl, hw }) => ({ c, u, HL: hl + (roof === 'gable' ? O * 0.8 : O), HW: hw + O, eave: top - O * S.pitch, kind: roof === 'gable' ? 1 : 2 }));
  else { const [A, B] = front, L = Math.hypot(B[0] - A[0], B[1] - A[1]); list = [{ c: A, u: [(B[0] - A[0]) / L, (B[1] - A[1]) / L], HL: 300, HW: 300, eave: top, kind: 0 }]; }
  for (const r of list) {
    let q = [0, 0, 0, 0, 0, 0], n = 0;
    if (shelf) {
      const [A, B] = front, L = Math.hypot(B[0] - A[0], B[1] - A[1]), e = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], t = e[0] * r.u[0] + e[1] * r.u[1], x = e[1] * r.u[0] - e[0] * r.u[1];
      // (from half a metre inside the wall, so that the wall's own line is no edge; a wall at a slant to its roof goes without)
      if (Math.min(Math.abs(t), Math.abs(x)) < 0.05) { const P = [[shelf.s0, -0.5], [shelf.s1, shelf.D]].map(([s, o]) => at(r, A[0] + e[0] * s - e[1] * o, A[1] + e[1] * s + e[0] * o)), m = (k) => [Math.min(P[0][k], P[1][k]), Math.max(P[0][k], P[1][k])]; q = [...m(0), ...m(1), shelf.y - r.eave, shelf.step]; n = shelf.n; }
    }
    r.is = [Math.atan2(r.u[1], r.u[0]) / Math.PI * 32767, r.HL * 100, r.HW * 100, S.pitch * 1000, r.kind + 4 * n, q[0] * 100, q[2] * 100, q[1] * 100, q[3] * 100, q[4] * 100, q[5] * 100].map(short);
  }
  return list;
}
const at = (r, x, z) => { const X = x - r.c[0], Z = z - r.c[1]; return [X * r.u[0] + Z * r.u[1], Z * r.u[0] - X * r.u[1]]; };
const short = (v) => Math.max(-32767, Math.min(32767, Math.round(v)));
// which roof a flat piece P [[x, y, z] ...] is under: the one it lies deepest in
export function roofOver(roofs, P) {
  if (!roofs) return null; let x = 0, z = 0; for (let i = 0; i < P.length; i++) { x += P[i][0]; z += P[i][2]; } x /= P.length; z /= P.length;
  let best = null, d = EAVE.REACH; for (const r of roofs) { const X = x - r.c[0], Z = z - r.c[1], out = Math.max(Math.abs(X * r.u[0] + Z * r.u[1]) - r.HL, Math.abs(Z * r.u[0] - X * r.u[1]) - r.HW); if (out < d) { d = out; best = r; } } return best;
}
// what a corner is told, TOLD whole numbers: where it is, cm along the roof, across it and over the eaves' line; which way the roof runs; half its length
// and width (cm), its pitch, 1 gable 2 hip and 4 times how many slabs; the slabs' rectangle from .. to, the lowest one's height, the step to the next
export const TOLD = 14;
export function tell(r, [x, y, z], to = []) {
  if (!r) { for (let i = 0; i < TOLD; i++) to.push(0); return to; } const X = x - r.c[0], Z = z - r.c[1], q = r.is;
  to.push(short((X * r.u[0] + Z * r.u[1]) * 100), short((Z * r.u[0] - X * r.u[1]) * 100), short((y - r.eave) * 100)); for (let i = 0; i < 11; i++) to.push(q[i]); return to;
}

const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// how much of the sun is stopped at a corner told so, 0..1; sun: the way to it. The JS twin of the shader
export function eaveShadeAt(T, [sx, sy, sz]) {
  if (!T[7]) return 0; const a = T[0] / 100, w = T[1] / 100, y = T[2] / 100, g = T[3] / 32767 * Math.PI, HL = T[4] / 100, HW = T[5] / 100, p = T[6] / 1000, kind = T[7] % 4, n = T[7] >> 2, c = Math.cos(g), s = Math.sin(g), la = sx * c + sz * s, lw = sz * c - sx * s; let dark = 0;
  if (n) {
    const [a0, w0, a1, w1, low, step] = T.slice(8, 14).map((v) => v / 100), k = Math.max(0, Math.ceil((y + EAVE.UNDER - low) / step)), up = (low + k * step - y) / Math.max(sy, 0.02), A = a + la * up, W = w + lw * up, soft = EAVE.EDGE + EAVE.PEN * up;
    if (k < n) dark = sstep(-soft, soft, Math.min(A - a0, a1 - A, W - w0, w1 - W));
  }
  if (kind) {
    const way = Math.min((HL - a * Math.sign(la)) / Math.max(Math.abs(la), 1e-4), (HW - w * Math.sign(lw)) / Math.max(Math.abs(lw), 1e-4)), soft = EAVE.EDGE + EAVE.PEN * way;
    const over = (A, W) => p * (kind === 2 ? Math.min(HW - Math.abs(W), HL - Math.abs(A)) : HW - Math.abs(W)) - EAVE.THICK;
    if (way > EAVE.FROM && y < over(a, w) + EAVE.THICK - EAVE.SKIN) dark = Math.max(dark, sstep(-soft, soft, y + sy * way - over(a + la * way, w + lw * way)));
  }
  return EAVE.DARK * dark;
}
const f = (v) => v.toFixed(4);
export const EAVE_VERTEX = ['attribute vec4 roofAt, roofIs, roofLo; attribute vec2 roofUp; varying vec3 vRoofAt; flat varying vec4 vRoofIs, vRoofU, vRoofLo;',
  'vRoofAt = roofAt.xyz * 0.01; vRoofIs = roofIs * vec4(0.01, 0.01, 0.001, 1.0); vRoofU = vec4(cos(roofAt.w * 9.587673e-5), sin(roofAt.w * 9.587673e-5), roofUp * 0.01); vRoofLo = roofLo * 0.01;'];
export const EAVE_FRAGMENT = `
varying vec3 vRoofAt; flat varying vec4 vRoofIs, vRoofU, vRoofLo;
float eaveOver(vec2 q) { vec2 d = vRoofIs.xy - abs(q); return vRoofIs.z * (mod(vRoofIs.w, 4.0) > 1.5 ? min(d.x, d.y) : d.y) - ${f(EAVE.THICK)}; }
float eaveShade(vec3 sun) {
  if (vRoofIs.w < 0.5) return 0.0;
  vec2 l = vec2(dot(sun.xz, vRoofU.xy), sun.z * vRoofU.x - sun.x * vRoofU.y); float dark = 0.0, dot1 = 0.7 * length(vec2(length(dFdx(vRoofAt)), length(dFdy(vRoofAt))));
  if (vRoofIs.w > 3.5) {
    // the next slab up: does the ray go through it?
    float k = max(0.0, ceil((vRoofAt.z + ${f(EAVE.UNDER)} - vRoofU.z) / vRoofU.w)), up = (vRoofU.z + k * vRoofU.w - vRoofAt.z) / max(sun.y, 0.02), soft = ${f(EAVE.EDGE)} + ${f(EAVE.PEN)} * up + dot1; vec2 q = vRoofAt.xy + l * up, in2 = min(q - vRoofLo.xy, vRoofLo.zw - q);
    if (k < floor(vRoofIs.w * 0.25) - 0.5) dark = smoothstep(-soft, soft, min(in2.x, in2.y));
  }
  if (mod(vRoofIs.w, 4.0) > 0.5) {
    vec2 t = (vRoofIs.xy - vRoofAt.xy * sign(l)) / max(abs(l), vec2(1e-4)); float way = min(t.x, t.y), soft = ${f(EAVE.EDGE)} + ${f(EAVE.PEN)} * way + dot1;
    if (way > ${f(EAVE.FROM)} && vRoofAt.z < eaveOver(vRoofAt.xy) + ${f(EAVE.THICK - EAVE.SKIN)}) dark = max(dark, smoothstep(-soft, soft, vRoofAt.z + sun.y * way - eaveOver(vRoofAt.xy + l * way)));
  }
  return ${f(EAVE.DARK)} * dark;
}
`;
// the lights' part of a shader, with the sun behind the roof's edge
export const eaveLights = (chunk) => chunk.replace(/(vec2 treeSS = treeShade\([^;]*;)/, '$1\n#if NUM_DIR_LIGHTS > 0\nif (dot(normal, directionalLights[0].direction) > 0.0) treeSS.x *= 1.0 - eaveShade((vec4(directionalLights[0].direction, 0.0) * viewMatrix).xyz);\n#endif\n');
