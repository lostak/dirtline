// The bodies of the animals beside the trails (src/wildlife.js decides where they stand and what they do): deer, cows, sheep
// and horses, each one mesh lofted from a handful of cross-sections in metres. The vertex shader moves them: the neck goes
// down to graze or up and round to look at you, the legs walk or gallop with the ground they cover, and on a slope the feet
// stay on it. One instanced draw call per kind of animal; light and haze at the corners.
import * as THREE from '../vendor/three.module.min.js';
import { overShade } from './castshade.js';
import { lightOnce, hazeOnce } from './leaflight.js';

// Nose along +z, feet at y 0. Cross-sections: [y, z, half width, half height]. x: how far out a leg stands.
// coat: colours to choose from (sRGB); patch: share of animals with white patches. shoulder: height (m).
// graze: how far (rad) the neck goes down and the head comes back up on it when it grazes.
export const BEASTS = {
  deer: {
    shoulder: 1.0, coat: ['#998169', '#8c7763', '#a68c70'], patch: 0, graze: [2.0, -1.05], belly: [1.5, 1.45, 1.4], square: 2.2,
    swell: [[0.13, 0.84, -0.44, 0.1, 0.16, 0.16, 0.025, 0, 0], [0.13, 0.84, 0.34, 0.1, 0.16, 0.1, 0.02, 0, 0], [0.16, 0.74, -0.2, 0.1, 0.1, 0.1, -0.02, 0.015, 0], [0, 1.45, 0.76, 0.06, 0.04, 0.05, 0, 0.01, 0]],
    body: [[0.875, -0.665, 0.03, 0.05], [0.855, -0.6, 0.11, 0.15], [0.83, -0.42, 0.15, 0.19], [0.81, -0.16, 0.155, 0.17], [0.77, 0.16, 0.16, 0.22], [0.8, 0.36, 0.13, 0.2], [0.87, 0.5, 0.07, 0.11]],
    neck: [[0.83, 0.34, 0.13, 0.17], [1.02, 0.52, 0.078, 0.115], [1.2, 0.66, 0.052, 0.078], [1.33, 0.73, 0.045, 0.062]],
    head: [[1.38, 0.68, 0.045, 0.05], [1.365, 0.78, 0.066, 0.075], [1.31, 0.9, 0.046, 0.052], [1.265, 1.01, 0.03, 0.034], [1.255, 1.03, 0.014, 0.018]],
    ears: [[0.045, 1.42, 0.71], [0.16, 1.56, 0.66], 0.06], horns: 'antlers', tail: [[0.95, -0.63, 0.05, 0.03], [0.86, -0.7, 0.045, 0.03], [0.76, -0.69, 0.01, 0.01]], tailTone: [1.0, 0.95, 0.88], rump: true,
    front: { x: 0.09, at: [[0.74, 0.36, 0.055, 0.09], [0.52, 0.35, 0.031, 0.045], [0.38, 0.36, 0.024, 0.029], [0.1, 0.35, 0.015, 0.018], [0, 0.37, 0.022, 0.032]] },
    back: { x: 0.095, at: [[0.84, -0.43, 0.075, 0.15], [0.6, -0.45, 0.042, 0.08], [0.43, -0.57, 0.022, 0.034], [0.1, -0.53, 0.015, 0.02], [0, -0.5, 0.025, 0.034]] },
  },
  cow: {
    // (a dairy cow of the Alps: a level back, a deep square trunk, a short broad head carried low)
    shoulder: 1.4, coat: ['#8c7763', '#7a6858', '#9a8a76', '#6e5c4e'], pied: ['#80604a', '#8c6a50', '#6a4c3a', '#4a403a'], patch: 0.5, graze: [1.42, -0.62], belly: [1, 1, 1], square: 2.7, nose: 4,
    body: [[1.18, -0.95, 0.07, 0.1], [1.12, -0.9, 0.2, 0.26], [1.05, -0.68, 0.27, 0.34], [0.99, -0.34, 0.315, 0.39], [0.965, 0, 0.35, 0.415], [0.985, 0.34, 0.325, 0.405], [1.02, 0.6, 0.25, 0.365], [1.04, 0.78, 0.17, 0.28], [1.05, 0.88, 0.07, 0.15]],
    neck: [[1.06, 0.52, 0.23, 0.33], [1.16, 0.8, 0.14, 0.25], [1.26, 0.98, 0.105, 0.18], [1.32, 1.07, 0.098, 0.14]],
    head: [[1.42, 1.04, 0.085, 0.07], [1.385, 1.13, 0.12, 0.125], [1.27, 1.235, 0.102, 0.12], [1.13, 1.335, 0.082, 0.098], [1.04, 1.4, 0.09, 0.088], [0.99, 1.435, 0.06, 0.05]],
    ears: [[0.1, 1.375, 1.05], [0.3, 1.33, 1.02], 0.08], horns: 'horns', tail: [[1.25, -0.94, 0.035, 0.035], [0.9, -1.04, 0.022, 0.022], [0.6, -1.03, 0.045, 0.04], [0.45, -1.03, 0.01, 0.01]], tailTone: [0.6, 0.55, 0.5], bag: true, bell: true,
    front: { x: 0.17, at: [[0.98, 0.55, 0.1, 0.16], [0.68, 0.55, 0.066, 0.085], [0.5, 0.56, 0.06, 0.066], [0.14, 0.55, 0.036, 0.042], [0, 0.58, 0.058, 0.078]] },
    back: { x: 0.17, at: [[1.08, -0.7, 0.13, 0.25], [0.78, -0.74, 0.085, 0.15], [0.56, -0.86, 0.05, 0.072], [0.14, -0.8, 0.038, 0.046], [0, -0.77, 0.058, 0.078]] },
    // hook bones, the hollow before them, the barrel, the shoulder blade, the thigh, the dewlap, the brow
    swell: [[0.2, 1.36, -0.5, 0.1, 0.08, 0.1, 0.05, 0.02, 0], [0.3, 1.18, -0.36, 0.16, 0.13, 0.13, -0.045, 0, 0], [0.32, 0.9, 0.05, 0.2, 0.25, 0.3, 0.05, -0.02, 0], [0.25, 1.1, 0.52, 0.14, 0.22, 0.14, 0.035, 0, 0], [0.2, 0.95, -0.7, 0.14, 0.24, 0.2, 0.03, 0, -0.01], [0, 0.8, 0.84, 0.12, 0.16, 0.2, 0, -0.06, 0.02], [0.1, 1.42, 1.14, 0.05, 0.05, 0.06, 0.02, 0.015, 0]],
  },
  sheep: {
    shoulder: 0.76, coat: ['#d9d0bd', '#cfc5b0', '#e0d8c8'], patch: 0, graze: [1.65, -1.1], belly: [0.8, 0.78, 0.74], wool: 0.1, square: 2.1,
    body: [[0.6, -0.515, 0.06, 0.09], [0.58, -0.46, 0.17, 0.19], [0.56, -0.28, 0.235, 0.25], [0.55, 0, 0.25, 0.265], [0.56, 0.25, 0.23, 0.26], [0.6, 0.42, 0.15, 0.2], [0.64, 0.5, 0.08, 0.1]],
    neck: [[0.62, 0.34, 0.13, 0.17], [0.73, 0.46, 0.1, 0.13], [0.81, 0.53, 0.07, 0.09], [0.84, 0.56, 0.055, 0.065]],
    head: [[0.885, 0.51, 0.05, 0.05], [0.86, 0.58, 0.064, 0.072], [0.78, 0.68, 0.045, 0.055], [0.71, 0.76, 0.032, 0.036], [0.7, 0.78, 0.015, 0.02]],
    ears: [[0.055, 0.88, 0.54], [0.17, 0.83, 0.52], 0.035], horns: null, tail: [[0.66, -0.5, 0.04, 0.03], [0.5, -0.54, 0.035, 0.03], [0.4, -0.53, 0.01, 0.01]], tailTone: null, face: [0.045, 0.04, 0.036],
    front: { x: 0.11, at: [[0.46, 0.28, 0.07, 0.08], [0.3, 0.28, 0.034, 0.038], [0.22, 0.285, 0.028, 0.031], [0.05, 0.28, 0.02, 0.023], [0, 0.29, 0.027, 0.034]] },
    back: { x: 0.11, at: [[0.48, -0.3, 0.08, 0.11], [0.32, -0.32, 0.04, 0.055], [0.23, -0.37, 0.027, 0.034], [0.05, -0.34, 0.02, 0.023], [0, -0.33, 0.027, 0.034]] },
  },
  horse: {
    shoulder: 1.45, coat: ['#6e5242', '#7d6150', '#54443a', '#9c8870'], patch: 0.35, graze: [1.9, -1.15], belly: [1, 1, 1], square: 2.25,
    swell: [[0.2, 1.16, -0.62, 0.14, 0.2, 0.2, 0.04, 0, -0.01], [0.2, 1.14, 0.5, 0.12, 0.22, 0.13, 0.03, 0, 0], [0.24, 0.98, -0.36, 0.14, 0.12, 0.12, -0.03, 0.02, 0], [0.06, 1.66, 1.02, 0.06, 0.09, 0.08, 0.02, 0, 0], [0, 1.02, 0.72, 0.16, 0.12, 0.1, 0, 0, 0.03]],
    body: [[1.24, -0.84, 0.06, 0.09], [1.19, -0.77, 0.19, 0.23], [1.14, -0.5, 0.26, 0.3], [1.08, -0.1, 0.27, 0.31], [1.1, 0.3, 0.25, 0.33], [1.16, 0.58, 0.18, 0.3], [1.22, 0.72, 0.1, 0.17]],
    neck: [[1.16, 0.42, 0.19, 0.28], [1.43, 0.69, 0.095, 0.195], [1.66, 0.88, 0.07, 0.13], [1.75, 0.94, 0.06, 0.1]],
    head: [[1.82, 0.88, 0.05, 0.05], [1.77, 0.97, 0.075, 0.1], [1.62, 1.1, 0.06, 0.085], [1.46, 1.22, 0.048, 0.06], [1.42, 1.25, 0.028, 0.034]],
    ears: [[0.045, 1.84, 0.9], [0.075, 1.98, 0.92], 0.035], horns: null, tail: [[1.32, -0.8, 0.05, 0.05], [1.05, -0.98, 0.06, 0.07], [0.7, -0.98, 0.07, 0.08], [0.42, -0.95, 0.015, 0.02]], tailTone: [0.25, 0.23, 0.22], mane: true,
    front: { x: 0.14, at: [[1.0, 0.5, 0.085, 0.14], [0.7, 0.5, 0.05, 0.07], [0.52, 0.5, 0.045, 0.055], [0.12, 0.49, 0.028, 0.031], [0, 0.52, 0.05, 0.065]] },
    back: { x: 0.14, at: [[1.14, -0.58, 0.11, 0.21], [0.8, -0.6, 0.06, 0.1], [0.58, -0.72, 0.04, 0.055], [0.13, -0.66, 0.03, 0.035], [0, -0.63, 0.05, 0.065]] },
  },
};
// what a vertex hangs on (joint.x)
export const BODY = 0, NECK = 1, LEG = 2, TAIL = 3, HORN = 4;
// legs' places in the step, as parts of a turn: [walking, galloping]. Front left, front right, back left, back right
export const STEP = [[0, 0.06], [0.5, 0], [0.75, 0.56], [0.25, 0.5]];
export const SWING = [0.38, 0.75], KNEE = [0.55, 1.3], BOUNCE = 0.13;   // rad a leg swings and a knee folds, walking and at full gallop; how high a leap carries it, of its shoulder

// The mesh of one kind. joint: what it hangs on, and the middle (y, z) that turns about, how much it follows or the leg's place
// in a walk; bend: the same for the head on the neck and the shin on the thigh, and its place in a gallop.
// tint: colour (linear), a: 1 where it takes the animal's own coat colour (rgb is then how light), 0 where it does not
// fine: as it is drawn close by: the same cross-sections joined by a smooth line instead of straight ones, rounder, with its muscles and bones, its eyes, and the bell round a cow's neck
export const FINE = { NEAR: { low: 14, medium: 24, high: 34 }, SIDES: 2.4, STEPS: 3, SQUARE: 2 };   // NEAR: m from the eye up to which that one is drawn
const smoothly = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);   // (through b and c: Catmull and Rom's)
const blend = (a, b, t) => (typeof a === 'number' ? a + (b - a) * t : a.map((v, i) => blend(v, b[i], t)));
/** More cross-sections between those given: [the new ones, where each lies between which two of the old: i and 0..1] */
export function finer(S, steps) {
  const out = [], where = []; for (let i = 0; i < S.length - 1; i++) for (let k = 0; k < steps; k++) { const t = k / steps, [a, b, c, d] = [S[Math.max(0, i - 1)], S[i], S[i + 1], S[Math.min(S.length - 1, i + 2)]]; out.push(b.map((_, j) => (j > 1 ? Math.max(0.004, Math.min(1.08 * Math.max(b[j], c[j]), smoothly(a[j], b[j], c[j], d[j], t))) : smoothly(a[j], b[j], c[j], d[j], t)))); where.push([i, t]); }
  out.push([...S[S.length - 1]]); where.push([S.length - 1, 0]); return [out, where];
}
// what stands out or lies hollow on a body at rest: [x, y, z: where (both sides alike), how far it reaches each way, how far it goes each way (x outward)]
export function swelled(p, L) {
  let [x, y, z] = p; for (const [cx, cy, cz, rx, ry, rz, ax, ay, az] of L) { const s = p[0] < 0 ? -1 : 1, w = Math.exp(-(((Math.abs(p[0]) - cx) / rx) ** 2) - ((p[1] - cy) / ry) ** 2 - ((p[2] - cz) / rz) ** 2); x += s * ax * w * Math.min(1, Math.abs(p[0]) / 0.04); y += ay * w; z += az * w; } return [x, y, z];
}
export function beastGeometry(kind, fine = false) {
  const K = BEASTS[kind], pos = [], tint = [], joint = [], bend = [], idx = [], nose = K.nose ?? 3;
  const put = (p, t, j, b) => { pos.push(...p); tint.push(...t); joint.push(...j); bend.push(...b); return pos.length / 3 - 1; };
  // a tube through the cross-sections, closed at both ends. of(i, up): its colour at section i, up -1 (below) .. 1 (above); at(i): [joint, bend]
  // o: lump: how uneven (wool), square: 2 a round one, more: squarer, steps: how many it makes of each when fine, hard: its colours change at once, swell: its muscles
  const tube = (S0, n, of, at, dx = 0, { lump = 0, square = 2, steps = FINE.STEPS, hard = false, swell = null, root = null } = {}) => {
    const [S, W] = fine ? finer(S0, steps) : [S0, S0.map((_, i) => [i, 0])], sides = fine ? Math.round(n * FINE.SIDES) : n;
    if (fine && root) { S.unshift(root); W.unshift([0, 0]); }   // (where it grows out of the body: no flat end to be seen)
    const e = fine ? 2 / square : 1, far = S0.length - 1;
    const ofs = (i, u) => { const [k, t] = W[i]; return t ? blend(of(k, u), of(Math.min(far, k + 1), u), hard ? Math.min(1, Math.max(0, t * 5 - 1.5)) : t) : of(k, u); }, ats = (i) => { const [k, t] = W[i]; return t ? blend(at(k), at(Math.min(far, k + 1)), t) : at(k); };
    const rows = S.map(([y, z, rx, ry], i) => {
      const a = S[Math.max(0, i - 1)], b = S[Math.min(S.length - 1, i + 1)], dy = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dy, dz) || 1, [j, k] = ats(i);
      return Array.from({ length: sides }, (_, s) => {
        const t = (s + 0.5) / sides * Math.PI * 2, C = Math.cos(t), U = Math.sin(t), c = e === 1 ? C : Math.sign(C) * Math.abs(C) ** e, u = e === 1 ? U : Math.sign(U) * Math.abs(U) ** e;
        const r = 1 + lump * (fine ? 0.5 * Math.sin(s * 1.9 + i * 2.3) + 0.5 * Math.sin(s * 0.7 - i * 1.3) : Math.sin(s * 2.4 + i * 1.9)) * (i && i < S.length - 1 ? 1 : 0), p = [dx + c * rx * r, y + u * ry * r * dz / l, z - u * ry * r * dy / l]; return put(fine && swell ? swelled(p, swell) : p, ofs(i, U), j, k); });
    });
    for (let i = 1; i < S.length; i++) for (let s = 0; s < sides; s++) { const a = rows[i - 1][s], b = rows[i - 1][(s + 1) % sides], c = rows[i][s], d = rows[i][(s + 1) % sides]; idx.push(a, b, c, b, d, c); }
    for (const [i, turn] of [[0, 0], [S.length - 1, 1]]) { const m = put([dx, S[i][0], S[i][1]], ofs(i, 0), ...ats(i)); for (let s = 0; s < sides; s++) { const a = rows[i][s], b = rows[i][(s + 1) % sides]; idx.push(m, ...(turn ? [a, b] : [b, a])); } }
  };
  // a ball, for an eye
  const ball = (c, r, t, j, k) => { const R = 7, Q = 5, v = []; for (let i = 0; i <= Q; i++) for (let s = 0; s < R; s++) { const a = i / Q * Math.PI, b = s / R * Math.PI * 2; v.push(put([c[0] + Math.sin(a) * Math.cos(b) * r[0], c[1] + Math.cos(a) * r[1], c[2] + Math.sin(a) * Math.sin(b) * r[2]], t, j, k)); } for (let i = 0; i < Q; i++) for (let s = 0; s < R; s++) { const a = v[i * R + s], b = v[i * R + (s + 1) % R], d = v[(i + 1) * R + s], f = v[(i + 1) * R + (s + 1) % R]; idx.push(a, b, d, b, f, d); } };
  // an ear close by: a cup from its root a to its tip b, w wide, thin, its inside darker and turned forward
  const cup = (a, b, w, t, j, k) => {
    const A = new THREE.Vector3(...a), D = new THREE.Vector3(...b).sub(A), up = new THREE.Vector3(0, 0, 1).cross(D).normalize().multiplyScalar(a[0] < 0 ? -1 : 1), fwd = new THREE.Vector3().crossVectors(D, up).normalize(); if (fwd.z < 0) fwd.negate();
    const shape = [[0, 0.3], [0.2, 0.62], [0.45, 0.8], [0.72, 0.62], [0.92, 0.28], [1, 0.05]], v = { f: [], b: [] }; for (const [u, r] of shape) for (let s = 0; s < 5; s++) { const q = s / 2 - 1, p = A.clone().addScaledVector(D, u).addScaledVector(up, q * r * w), hollow = (1 - q * q) * r * w; for (const [side, d, c] of [['f', -0.28, 0.78], ['b', -0.5, 1]]) { const o = p.clone().addScaledVector(fwd, hollow * d); v[side].push(put([o.x, o.y, o.z], [t[0] * c, t[1] * c, t[2] * c, t[3]], j, k)); } }
    const flip = new THREE.Vector3().crossVectors(D, up).dot(fwd) > 0; for (let i = 0; i < shape.length - 1; i++) for (let s = 0; s < 4; s++) for (const side of ['f', 'b']) { const [p, q, r, o] = [i * 5 + s, i * 5 + s + 1, (i + 1) * 5 + s, (i + 1) * 5 + s + 1].map((n) => v[side][n]); idx.push(...((side === 'f') === flip ? [p, r, q, q, r, o] : [p, q, r, q, o, r])); }
  };
  // a flat leaf seen from both sides: an ear
  const leaf = (a, b, w, t, j, k) => { const o = [a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + w * 0.3, (a[2] + b[2]) / 2 + w], b, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - w * 0.6, (a[2] + b[2]) / 2 - w * 0.4]]; for (const f of [[0, 1, 2, 0, 2, 3], [0, 2, 1, 0, 3, 2]]) { const v = o.map((p) => put(p, t, j, k)); idx.push(...f.map((i) => v[i])); } };
  const coat = (l) => [l, l, l, 1], none = [0, 0, 0, 0], free = [BODY, 0, 0, 0], ends = K.body.length - 1;
  const belly = (u) => { const k = Math.max(0, -u - 0.35) / 0.65; return [...K.belly.map((b) => 1 + (b - 1) * k).map((b) => b * (u > 0.8 ? 0.9 : 1)), 1]; };
  tube(K.body, 8, (i, u) => (K.rump && i <= 1 ? [0.62, 0.57, 0.48, 0] : i === ends ? coat(0.95) : belly(u)), () => [free, none], 0, { lump: K.wool || 0, square: K.square, swell: K.swell });
  const N = K.neck, H = K.head, base = [N[0][0], N[0][1]], poll = [N[N.length - 1][0], N[N.length - 1][1]], on = [NECK, ...base, 1], hd = [1, ...poll, 0];
  tube(N, 6, (i, u) => coat(u < -0.7 ? 1.15 : 0.95), (i) => [[NECK, ...base, [0, 0.6, 1, 1][i]], [0, ...poll, 0]], 0, { lump: (K.wool || 0) * 0.6, swell: K.swell });
  const face = K.face;
  tube(H, 6, (i, u) => (i >= nose ? (kind === 'cow' ? [0.16, 0.115, 0.1, 0] : kind === 'horse' ? coat(0.45) : [0.05, 0.045, 0.04, 0]) : face ? (i ? [...face, 0] : coat(1)) : i === nose - 1 && (u < 0 || kind === 'cow') ? coat(1.3) : coat(1)), () => [on, hd], 0, { swell: K.swell, hard: kind === 'cow' || kind === 'deer' });
  // eyes: a dark spot each side of the brow
  if (fine) for (const s of [1, -1]) { const [y, z, w, h] = H[1], r = h * 0.2, e = [s * w * 0.9, y + h * 0.16, z + h * 0.3]; ball(e, [r, r, r * 1.15], [0.012, 0.01, 0.009, 0], on, hd); ball([e[0] + s * r * 0.62, e[1] + r * 0.5, e[2] + r * 0.45], [r * 0.3, r * 0.2, r * 0.24], [0.75, 0.8, 0.85, 0], on, hd); ball([e[0] - s * r * 0.12, e[1] + r * 0.55, e[2]], [r * 1.1, r * 0.75, r * 1.4], face ? [...face, 0] : coat(0.8), on, hd); }   // (the light in it, and its lid)
  else for (const s of [1, -1]) { const [y, z, w, h] = H[1], x = s * (w + 0.004), v = [[x, y + h * 0.42, z], [x * 0.96, y + h * 0.05, z + h * 0.3], [x * 0.96, y + h * 0.3, z + h * 0.55]].map((p) => put(p, [0.01, 0.009, 0.008, 0], on, hd)); idx.push(...(s > 0 ? [v[0], v[2], v[1]] : v)); idx.push(...(s > 0 ? v : [v[0], v[2], v[1]])); }
  const [ea, eb, ew] = K.ears; for (const s of [1, -1]) (fine ? cup : leaf)([ea[0] * s, ea[1], ea[2]], [eb[0] * s, eb[1], eb[2]], ew, face ? [...face, 0] : coat(0.8), on, hd);
  // antlers and horns: only those that have them show them
  const horn = (P0, r0, r1, t) => { let last = null; const P = fine ? finer(P0, 3)[0] : P0, N = fine ? 6 : 3; P.forEach(([x, y, z], i) => { const r = r0 + (r1 - r0) * i / (P.length - 1), v = Array.from({ length: N }, (_, s) => put([x + Math.cos(s / N * Math.PI * 2) * r, y + (i ? 0 : -0.02), z + Math.sin(s / N * Math.PI * 2) * r], t, [HORN, ...base, 1], hd)); if (last) for (let s = 0; s < N; s++) { const a = last[s], b = last[(s + 1) % N], c = v[s], d = v[(s + 1) % N]; idx.push(a, c, b, b, c, d); } last = v; }); };
  for (const s of [1, -1]) {
    if (K.horns === 'antlers') { const t = [0.2, 0.15, 0.1, 0]; horn([[0.03 * s, 1.43, 0.73], [0.11 * s, 1.58, 0.68], [0.2 * s, 1.7, 0.72], [0.2 * s, 1.84, 0.84]], 0.019, 0.009, t); horn([[0.11 * s, 1.58, 0.68], [0.13 * s, 1.74, 0.62]], 0.014, 0.007, t); horn([[0.2 * s, 1.7, 0.72], [0.26 * s, 1.86, 0.7]], 0.014, 0.007, t); }
    if (K.horns === 'horns') horn([[0.075 * s, 1.43, 1.06], [0.17 * s, 1.46, 1.08], [0.225 * s, 1.54, 1.14], [0.215 * s, 1.61, 1.18]], 0.028, 0.008, [0.5, 0.46, 0.38, 0]);
  }
  if (K.mane) tube(N.map(([y, z, , h], i) => { const a = N[Math.max(0, i - 1)], b = N[Math.min(N.length - 1, i + 1)], dy = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dy, dz); return [y + h * dz / l, z - h * dy / l, 0.03, 0.055]; }), 4, () => [0.02, 0.016, 0.013, 0], (i) => [[NECK, ...base, [0, 0.6, 1, 1][i]], none]);
  if (K.bag) tube([[0.62, -0.62, 0.03, 0.03], [0.57, -0.5, 0.12, 0.09], [0.55, -0.34, 0.09, 0.06], [0.56, -0.24, 0.03, 0.03]], 5, () => [0.4, 0.27, 0.22, 0], () => [free, none]);
  // a leather strap round the neck and the bell on it, as iron and brass are after some summers
  if (fine && K.bell) {
    const [, n1, n2] = N, c = blend(n1, n2, 0.35), dy = n2[0] - n1[0], dz = n2[1] - n1[1], l = Math.hypot(dy, dz), T = [dy / l, dz / l], hang = [[NECK, ...base, 0.74], none], ring = 18, v = [];
    for (const [along, out] of [[-0.022, 0.006], [-0.022, 0.018], [0.022, 0.018], [0.022, 0.006]]) for (let i = 0; i < ring; i++) { const a = i / ring * Math.PI * 2, u = Math.sin(a) * (c[3] + out + (Math.sin(a) < 0 ? 0.03 : 0)); v.push(put([Math.cos(a) * (c[2] + 0.012 + out), c[0] + u * T[1] + along * T[0], c[1] - u * T[0] + along * T[1]], [0.07, 0.04, 0.025, 0], ...hang)); }
    for (let k = 0; k < 3; k++) for (let i = 0; i < ring; i++) { const a = v[k * ring + i], b = v[k * ring + (i + 1) % ring], d = v[(k + 1) * ring + i], e = v[(k + 1) * ring + (i + 1) % ring]; idx.push(a, d, b, b, d, e); }
    const u = -(c[3] + 0.05), top = [c[0] + u * T[1], c[1] - u * T[0]], iron = [0.2, 0.145, 0.07, 0], lathe = [[0.01, 0.01], [0, 0.045], [-0.05, 0.062], [-0.11, 0.07], [-0.135, 0.084], [-0.135, 0.06], [-0.06, 0.03]], R = 12, w = [];
    lathe.forEach(([y, r], k) => { for (let i = 0; i < R; i++) { const a = i / R * Math.PI * 2; w.push(put([Math.cos(a) * r, top[0] + y, top[1] + Math.sin(a) * r * 0.72], k > 4 ? [0.03, 0.02, 0.012, 0] : iron, ...hang)); } });
    for (let k = 0; k < lathe.length - 1; k++) for (let i = 0; i < R; i++) { const a = w[k * R + i], b = w[k * R + (i + 1) % R], d = w[(k + 1) * R + i], e = w[(k + 1) * R + (i + 1) % R]; idx.push(a, b, d, b, e, d); }
  }
  tube(K.tail, 4, (i) => (K.tailTone && i ? (kind === 'deer' ? [...K.tailTone.map((v) => v * 0.6), 0] : [...K.tailTone, 1]) : coat(0.9)), () => [[TAIL, K.tail[0][0], K.tail[0][1], 1], none], 0, { root: [K.tail[0][0] - 0.03, K.tail[0][1] + 0.1, K.tail[0][2] * 0.6, K.tail[0][3] * 0.6] });
  let leg = 0; for (const F of [K.front, K.back]) for (const s of [1, -1]) {
    const [w, g] = STEP[leg++], hip = F.at[0], knee = F.at[2], last = F.at.length - 1, dark = face ? [...face, 0] : null;
    tube(F.at, 4, (i) => (i === last ? (dark ? [0.03, 0.026, 0.022, 0] : coat(0.1)) : dark && i ? dark : coat([1, 0.95, 0.8, 0.62][i])), (i) => [[LEG, hip[0], hip[1], w], [i < 2 ? 0 : i === 2 ? 0.5 : 1, knee[0], knee[1], g]], F.x * s, { hard: true, steps: 4, root: [hip[0] + hip[3] * (F === K.back ? 0.45 : 0.9), hip[1] + (F === K.back ? 0.04 : 0), hip[2] * 0.3, hip[3] * 0.4] });
  }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  for (const [k, a] of [['tint', tint], ['joint', joint], ['bend', bend]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, 4));
  return g;
}

// Where a vertex goes, as in the shader below (for the tests). s: { neck 0 up .. 1 grazing, look: rad to its left, pace 0 .. 1, phase: turns, time }
export function posed(kind, p, joint, bend, s) {
  const K = BEASTS[kind], mix = (a, b, t) => a + (b - a) * t, pitch = (q, y, z, a) => { const c = Math.cos(a), d = Math.sin(a), Y = q[1] - y, Z = q[2] - z; q[1] = y + Y * c - Z * d; q[2] = z + Y * d + Z * c; };
  const q = [...p], [t, y, z, w] = joint, run = Math.min(1, Math.max(0, (s.pace - 0.35) / 0.4)), T = Math.PI * 2;
  if (t === NECK || t === HORN) { if (bend[0]) pitch(q, bend[1], bend[2], K.graze[1] * s.neck); pitch(q, y, z, K.graze[0] * s.neck * w); const a = s.look * w, c = Math.cos(a), d = Math.sin(a), X = q[0], Z = q[2] - z; q[0] = X * c + Z * d; q[2] = z - X * d + Z * c; }
  if (t === LEG) { const go = Math.min(1, s.pace * 5), f = (s.phase + mix(w, bend[3], run)) * T; pitch(q, bend[1], bend[2], bend[0] * go * mix(...KNEE, run) * Math.max(0, Math.cos(f))); pitch(q, y, z, -go * mix(...SWING, run) * Math.sin(f)); }
  if (run > 0) { pitch(q, K.shoulder * 0.7, 0, 0.1 * run * Math.sin(s.phase * T)); q[1] += run * BOUNCE * K.shoulder * (0.5 + 0.5 * Math.cos(s.phase * T + 0.8)); }
  return q;
}
// What each one's coat is like, over the body at rest (hp: x, y, z in m; vHide.a below 0: none of the white, else which pattern). Worked out for each dot, so no edge of it is a corner of the mesh
const FUR_GLSL = `
float furH(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float furN(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(furH(i), furH(i + vec3(1, 0, 0)), f.x), mix(furH(i + vec3(0, 1, 0)), furH(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(furH(i + vec3(0, 0, 1)), furH(i + vec3(1, 0, 1)), f.x), mix(furH(i + vec3(0, 1, 1)), furH(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
`;
export const COAT = {
  // pied: a white face, belly and socks, and big patches with a clean ragged edge. Plain: the grey-brown cattle of the mountains, darker in front and below, pale along the back and round the mouth
  cow: `if (vHide.a > 0.0) {
        vec3 h = hp + vHide.a; float p = sin(h.x * 3.1 + h.y * 2.3) + 0.9 * sin(h.z * 3.3 + h.x * 1.9) + 0.8 * sin(h.y * 2.9 - h.z * 2.1) + 0.5 * (furN(hp * 14.0 + vHide.a) - 0.5) - 0.1;
        p = min(p, 9.0 * (1.16 - hp.z) + 1.2 * step(hp.y, 1.0)); p = min(p, 5.0 * (hp.y - 0.62)); float w = 0.05 + 3.0 * hpx; hide = mix(vec3(0.66, 0.6, 0.5), hide, smoothstep(-w, w, p));
      } else { hide *= mix(0.62, 1.12, smoothstep(0.45, 1.3, hp.y)) * mix(1.0, 0.72, smoothstep(0.3, 1.0, hp.z)); hide = mix(hide, vec3(0.5, 0.44, 0.36), 0.5 * smoothstep(0.07, 0.02, abs(hp.x)) * smoothstep(1.3, 1.37, hp.y) * step(hp.z, 0.5) + 0.5 * smoothstep(1.17, 1.1, hp.y) * smoothstep(1.3, 1.34, hp.z)); }`,
  // a grey face, a pale throat, legs and belly paler inside
  deer: `hide = mix(hide, vec3(0.5, 0.45, 0.38), 0.7 * smoothstep(0.03, 0.0, abs(hp.x) - 0.02) * smoothstep(0.62, 0.72, hp.z) * smoothstep(1.3, 1.22, hp.y) * smoothstep(0.95, 1.05, hp.y)); hide *= mix(1.0, 0.72, smoothstep(0.05, 0.0, abs(hp.x)) * smoothstep(0.9, 0.96, hp.y) * step(hp.z, 0.5)) * mix(1.0, 0.82, smoothstep(0.55, 0.4, hp.y));`,
  // curls, and dust in them low down
  sheep: `{ float c = furN(hp * 19.0) * 0.6 + furN(hp * 41.0) * 0.4; hide *= mix(1.0, 0.55 + 0.9 * c, 1.0 - smoothstep(0.015, 0.06, hpx)); hide = mix(hide, hide * vec3(0.8, 0.7, 0.56), smoothstep(0.55, 0.32, hp.y)); }`,
  // black below the knees, and some with a blaze and white socks
  horse: `hide *= mix(1.0, 0.22, smoothstep(0.62, 0.42, hp.y)) * mix(0.88, 1.06, smoothstep(0.85, 1.3, hp.y));
      if (vHide.a > 0.0) { float w = 0.004 + hpx; hide = mix(hide, vec3(0.62, 0.58, 0.52), max(smoothstep(w, -w, abs(hp.x) - 0.022 - 0.01 * sin(hp.y * 17.0 + vHide.a)) * smoothstep(1.02, 1.04, hp.z) * step(1.35, hp.y), smoothstep(0.02, -0.02, hp.y - 0.2 - 0.06 * sin(vHide.a * 3.0 + hp.z * 2.0)) * step(0.05, hp.y))); }`,
};
const f = (v) => v.toFixed(4), v2 = (a) => `vec2(${a.map(f).join(', ')})`;
// at: x, y, z, size. pose: which way it faces (sin, cos of it), neck, look. gait: its place in the step (turns), pace, the rise of the ground along and across it.
// coat: its colour, a: over 0 it has white patches, and where; horned: 0 or 1
export function beastMaterial(kind, U) {
  const K = BEASTS[kind], m = new THREE.MeshLambertMaterial();
  m.onBeforeCompile = (sh) => {
    sh.uniforms.beastT = U;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 at, pose, gait, coat, tint, joint, bend; attribute float horned; uniform float beastT; varying vec4 vTint; varying vec4 vHide; varying vec3 vCoat;
      // round the middle (y, z), nose down for a over 0
      void pitch(inout vec3 p, inout vec3 n, vec2 mid, float a) { float c = cos(a), s = sin(a); mat2 r = mat2(c, s, -s, c); p.yz = mid + r * (p.yz - mid); n.yz = r * n.yz; }`)
      .replace('#include <beginnormal_vertex>', `
        vec3 q = position, objectNormal = normal; float run = clamp((gait.y - 0.35) / 0.4, 0.0, 1.0), beat = gait.x * 6.2831853;
        if (joint.x == ${NECK.toFixed(1)} || joint.x == ${HORN.toFixed(1)}) {
          if (joint.x == ${HORN.toFixed(1)}) q = mix(vec3(0.0, joint.yz + ${v2([K.head[1][0] - K.neck[0][0], K.head[1][1] - K.neck[0][1]])}), q, horned);
          if (bend.x > 0.0) pitch(q, objectNormal, bend.yz, ${f(K.graze[1])} * pose.z);
          pitch(q, objectNormal, joint.yz, ${f(K.graze[0])} * pose.z * joint.w);
          float a = pose.w * joint.w, c = cos(a), s = sin(a); mat2 r = mat2(c, -s, s, c); q.xz = vec2(0.0, joint.z) + r * (q.xz - vec2(0.0, joint.z)); objectNormal.xz = r * objectNormal.xz;
        } else if (joint.x == ${LEG.toFixed(1)}) {
          float go = min(1.0, gait.y * 5.0), leg = beat + mix(joint.w, bend.w, run) * 6.2831853;
          pitch(q, objectNormal, bend.yz, bend.x * go * mix(${f(KNEE[0])}, ${f(KNEE[1])}, run) * max(0.0, cos(leg)));
          pitch(q, objectNormal, joint.yz, -go * mix(${f(SWING[0])}, ${f(SWING[1])}, run) * sin(leg));
        } else if (joint.x == ${TAIL.toFixed(1)}) q.x += (joint.y - q.y) * 0.45 * sin(beastT * 2.1 + at.x) * step(0.0, sin(beastT * 0.37 + at.z));
        if (run > 0.0) { pitch(q, objectNormal, ${v2([K.shoulder * 0.7, 0])}, 0.1 * run * sin(beat)); q.y += run * ${f(BOUNCE * K.shoulder)} * (0.5 + 0.5 * cos(beat + 0.8)); }
        // the ground under it rises along it (it leans with that) and across it (its legs make up for that)
        q.y += gait.z * q.z + gait.w * q.x * (1.0 - clamp(q.y / ${f(K.shoulder * 0.6)}, 0.0, 1.0));
        vHide = vec4(position, coat.a); vTint = tint; vCoat = coat.rgb;
        objectNormal = vec3(objectNormal.x * pose.y + objectNormal.z * pose.x, objectNormal.y, objectNormal.z * pose.y - objectNormal.x * pose.x);`)
      .replace('#include <begin_vertex>', 'vec3 transformed = at.xyz + vec3(q.x * pose.y + q.z * pose.x, q.y, q.z * pose.y - q.x * pose.x) * at.w;');
    lightOnce(sh, true); hazeOnce(sh);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vTint; varying vec4 vHide; varying vec3 vCoat;${FUR_GLSL}`).replace('#include <color_fragment>', `
      vec3 hide = vCoat, hp = vHide.xyz; float hpx = length(fwidth(hp));
      ${COAT[kind]}
      // hair lies along the body: fine streaks close by, and a coat is never one flat colour
      float fur = (furN(hp * ${kind === 'sheep' ? 'vec3(34.0)' : 'vec3(90.0, 90.0, 24.0)'}) - 0.5) * (1.0 - smoothstep(${kind === 'sheep' ? '0.02, 0.05' : '0.007, 0.022'}, hpx));
      hide *= 1.0 + ${kind === 'sheep' ? '0.5' : '0.34'} * fur + 0.3 * (furN(hp * 3.7 + vHide.a) - 0.5);
      diffuseColor.rgb = vTint.rgb * mix(vec3(1.0), hide, vTint.a);`);
  };
  m.customProgramCacheKey = () => `dirtline-beast2-${kind}`;
  return m;
}
export const PER = { at: 4, pose: 4, gait: 4, coat: 4, horned: 1 };
export function beastMesh(kind, U, max, fine = false, material = beastMaterial(kind, U)) {
  const g = beastGeometry(kind, fine); for (const k in PER) { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * PER[k]), PER[k]); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); }
  g.instanceCount = 0; const m = new THREE.Mesh(g, material); m.name = `wildlife ${kind}${fine ? ' near' : ''}`; m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false; return overShade(m);
}
