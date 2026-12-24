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
    shoulder: 1.0, coat: ['#998169', '#8c7763', '#a68c70'], patch: 0, graze: [2.0, -1.05], belly: [1.5, 1.45, 1.4],
    body: [[0.9, -0.66, 0.03, 0.05], [0.86, -0.6, 0.11, 0.15], [0.83, -0.42, 0.15, 0.19], [0.81, -0.16, 0.155, 0.17], [0.765, 0.16, 0.165, 0.225], [0.785, 0.38, 0.135, 0.225], [0.87, 0.54, 0.075, 0.12]],
    neck: [[0.84, 0.38, 0.1, 0.15], [1.02, 0.54, 0.07, 0.105], [1.2, 0.66, 0.052, 0.078], [1.33, 0.73, 0.045, 0.062]],
    head: [[1.38, 0.68, 0.045, 0.05], [1.365, 0.78, 0.066, 0.075], [1.31, 0.9, 0.046, 0.052], [1.265, 1.01, 0.03, 0.034], [1.255, 1.03, 0.014, 0.018]],
    ears: [[0.045, 1.42, 0.71], [0.16, 1.56, 0.66], 0.06], horns: 'antlers', tail: [[0.95, -0.63, 0.05, 0.03], [0.86, -0.7, 0.045, 0.03], [0.76, -0.69, 0.01, 0.01]], tailTone: [1.0, 0.95, 0.88], rump: true,
    front: { x: 0.09, at: [[0.74, 0.36, 0.055, 0.09], [0.52, 0.35, 0.031, 0.045], [0.38, 0.36, 0.024, 0.029], [0.1, 0.35, 0.015, 0.018], [0, 0.37, 0.022, 0.032]] },
    back: { x: 0.095, at: [[0.84, -0.43, 0.075, 0.15], [0.6, -0.45, 0.042, 0.08], [0.43, -0.57, 0.022, 0.034], [0.1, -0.53, 0.015, 0.02], [0, -0.5, 0.025, 0.034]] },
  },
  cow: {
    shoulder: 1.4, coat: ['#a06c4a', '#8f5d42', '#a99a88', '#8c7d70', '#b98a5c'], patch: 0.85, graze: [1.35, -0.72], belly: [1, 1, 1],
    body: [[1.26, -0.98, 0.07, 0.09], [1.1, -0.93, 0.22, 0.28], [1.02, -0.66, 0.31, 0.37], [0.93, -0.15, 0.39, 0.43], [0.95, 0.32, 0.34, 0.43], [1.02, 0.66, 0.25, 0.38], [1.1, 0.86, 0.15, 0.24]],
    neck: [[1.08, 0.6, 0.2, 0.34], [1.15, 0.86, 0.15, 0.26], [1.22, 1.02, 0.12, 0.2], [1.27, 1.1, 0.105, 0.15]],
    head: [[1.38, 1.05, 0.09, 0.08], [1.33, 1.17, 0.13, 0.14], [1.17, 1.35, 0.095, 0.115], [1.02, 1.5, 0.085, 0.092], [0.97, 1.56, 0.055, 0.06]],
    ears: [[0.1, 1.34, 1.08], [0.29, 1.29, 1.05], 0.075], horns: 'horns', tail: [[1.2, -0.99, 0.03, 0.03], [0.85, -1.06, 0.02, 0.02], [0.55, -1.05, 0.045, 0.04], [0.42, -1.05, 0.01, 0.01]], tailTone: [0.6, 0.55, 0.5], bag: true,
    front: { x: 0.17, at: [[0.98, 0.55, 0.1, 0.15], [0.68, 0.55, 0.065, 0.08], [0.5, 0.56, 0.06, 0.065], [0.14, 0.55, 0.036, 0.042], [0, 0.58, 0.058, 0.075]] },
    back: { x: 0.17, at: [[1.08, -0.72, 0.13, 0.24], [0.78, -0.74, 0.08, 0.14], [0.56, -0.86, 0.05, 0.07], [0.14, -0.8, 0.038, 0.046], [0, -0.77, 0.058, 0.075]] },
  },
  sheep: {
    shoulder: 0.76, coat: ['#d9d0bd', '#cfc5b0', '#e0d8c8'], patch: 0, graze: [1.65, -1.1], belly: [0.8, 0.78, 0.74], wool: 0.1,
    body: [[0.62, -0.5, 0.06, 0.08], [0.58, -0.46, 0.17, 0.19], [0.56, -0.28, 0.235, 0.25], [0.55, 0, 0.25, 0.265], [0.56, 0.25, 0.23, 0.26], [0.6, 0.42, 0.15, 0.2], [0.64, 0.5, 0.08, 0.1]],
    neck: [[0.62, 0.34, 0.13, 0.17], [0.73, 0.46, 0.1, 0.13], [0.81, 0.53, 0.07, 0.09], [0.84, 0.56, 0.055, 0.065]],
    head: [[0.885, 0.51, 0.05, 0.05], [0.86, 0.58, 0.064, 0.072], [0.78, 0.68, 0.045, 0.055], [0.71, 0.76, 0.032, 0.036], [0.7, 0.78, 0.015, 0.02]],
    ears: [[0.055, 0.88, 0.54], [0.17, 0.83, 0.52], 0.035], horns: null, tail: [[0.66, -0.5, 0.04, 0.03], [0.5, -0.54, 0.035, 0.03], [0.4, -0.53, 0.01, 0.01]], tailTone: null, face: [0.045, 0.04, 0.036],
    front: { x: 0.11, at: [[0.46, 0.28, 0.07, 0.08], [0.3, 0.28, 0.034, 0.038], [0.22, 0.285, 0.028, 0.031], [0.05, 0.28, 0.02, 0.023], [0, 0.29, 0.027, 0.034]] },
    back: { x: 0.11, at: [[0.48, -0.3, 0.08, 0.11], [0.32, -0.32, 0.04, 0.055], [0.23, -0.37, 0.027, 0.034], [0.05, -0.34, 0.02, 0.023], [0, -0.33, 0.027, 0.034]] },
  },
  horse: {
    shoulder: 1.45, coat: ['#80583e', '#93684a', '#5c473a', '#ab8a68'], patch: 0, graze: [1.9, -1.15], belly: [1, 1, 1],
    body: [[1.3, -0.82, 0.07, 0.1], [1.2, -0.76, 0.2, 0.24], [1.14, -0.5, 0.26, 0.3], [1.08, -0.1, 0.27, 0.31], [1.1, 0.3, 0.25, 0.33], [1.16, 0.58, 0.18, 0.3], [1.22, 0.72, 0.1, 0.17]],
    neck: [[1.2, 0.5, 0.12, 0.24], [1.45, 0.72, 0.085, 0.18], [1.66, 0.88, 0.07, 0.13], [1.75, 0.94, 0.06, 0.1]],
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
export function beastGeometry(kind) {
  const K = BEASTS[kind], pos = [], tint = [], joint = [], bend = [], idx = [];
  const put = (p, t, j, b) => { pos.push(...p); tint.push(...t); joint.push(...j); bend.push(...b); return pos.length / 3 - 1; };
  // a tube through the cross-sections, closed at both ends. of(i, up): its colour at section i, up -1 (below) .. 1 (above); at(i): [joint, bend]
  const tube = (S, sides, of, at, dx = 0, lump = 0) => {
    const rows = S.map(([y, z, rx, ry], i) => {
      const a = S[Math.max(0, i - 1)], b = S[Math.min(S.length - 1, i + 1)], dy = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dy, dz) || 1, [j, k] = at(i);
      return Array.from({ length: sides }, (_, s) => { const t = (s + 0.5) / sides * Math.PI * 2, c = Math.cos(t), u = Math.sin(t), r = 1 + lump * Math.sin(s * 2.4 + i * 1.9) * (i && i < S.length - 1 ? 1 : 0); return put([dx + c * rx * r, y + u * ry * r * dz / l, z - u * ry * r * dy / l], of(i, u), j, k); });
    });
    for (let i = 1; i < S.length; i++) for (let s = 0; s < sides; s++) { const a = rows[i - 1][s], b = rows[i - 1][(s + 1) % sides], c = rows[i][s], d = rows[i][(s + 1) % sides]; idx.push(a, b, c, b, d, c); }
    for (const [i, turn] of [[0, 0], [S.length - 1, 1]]) { const m = put([dx, S[i][0], S[i][1]], of(i, 0), ...at(i)); for (let s = 0; s < sides; s++) { const a = rows[i][s], b = rows[i][(s + 1) % sides]; idx.push(m, ...(turn ? [a, b] : [b, a])); } }
  };
  // a flat leaf seen from both sides: an ear
  const leaf = (a, b, w, t, j, k) => { const o = [a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + w * 0.3, (a[2] + b[2]) / 2 + w], b, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - w * 0.6, (a[2] + b[2]) / 2 - w * 0.4]]; for (const f of [[0, 1, 2, 0, 2, 3], [0, 2, 1, 0, 3, 2]]) { const v = o.map((p) => put(p, t, j, k)); idx.push(...f.map((i) => v[i])); } };
  const coat = (l) => [l, l, l, 1], none = [0, 0, 0, 0], free = [BODY, 0, 0, 0], ends = K.body.length - 1;
  const belly = (u) => { const k = Math.max(0, -u - 0.35) / 0.65; return [...K.belly.map((b) => 1 + (b - 1) * k).map((b) => b * (u > 0.8 ? 0.9 : 1)), 1]; };
  tube(K.body, 8, (i, u) => (K.rump && i <= 1 ? [0.62, 0.57, 0.48, 0] : i === ends ? coat(0.95) : belly(u)), () => [free, none], 0, K.wool || 0);
  const N = K.neck, H = K.head, base = [N[0][0], N[0][1]], poll = [N[N.length - 1][0], N[N.length - 1][1]], on = [NECK, ...base, 1], hd = [1, ...poll, 0];
  tube(N, 6, (i, u) => coat(u < -0.7 ? 1.15 : 0.95), (i) => [[NECK, ...base, [0, 0.6, 1, 1][i]], [0, ...poll, 0]], 0, (K.wool || 0) * 0.6);
  const face = K.face;
  tube(H, 6, (i, u) => (i >= 3 ? (kind === 'cow' ? [0.34, 0.24, 0.19, 0] : kind === 'horse' ? coat(0.45) : [0.05, 0.045, 0.04, 0]) : face ? (i ? [...face, 0] : coat(1)) : i === 2 && u < 0 ? coat(1.3) : coat(1)), () => [on, hd]);
  // eyes: a dark spot each side of the brow
  for (const s of [1, -1]) { const [y, z, w, h] = H[1], x = s * (w + 0.004), v = [[x, y + h * 0.42, z], [x * 0.96, y + h * 0.05, z + h * 0.3], [x * 0.96, y + h * 0.3, z + h * 0.55]].map((p) => put(p, [0.01, 0.009, 0.008, 0], on, hd)); idx.push(...(s > 0 ? [v[0], v[2], v[1]] : v)); idx.push(...(s > 0 ? v : [v[0], v[2], v[1]])); }
  const [ea, eb, ew] = K.ears; for (const s of [1, -1]) leaf([ea[0] * s, ea[1], ea[2]], [eb[0] * s, eb[1], eb[2]], ew, face ? [...face, 0] : coat(0.8), on, hd);
  // antlers and horns: only those that have them show them
  const horn = (P, r0, r1, t) => { let last = null; P.forEach(([x, y, z], i) => { const r = r0 + (r1 - r0) * i / (P.length - 1), v = [0, 1, 2].map((s) => put([x + Math.cos(s * 2.094) * r, y + (i ? 0 : -0.02), z + Math.sin(s * 2.094) * r], t, [HORN, ...base, 1], hd)); if (last) for (let s = 0; s < 3; s++) { const a = last[s], b = last[(s + 1) % 3], c = v[s], d = v[(s + 1) % 3]; idx.push(a, c, b, b, c, d); } last = v; }); };
  for (const s of [1, -1]) {
    if (K.horns === 'antlers') { const t = [0.2, 0.15, 0.1, 0]; horn([[0.03 * s, 1.43, 0.73], [0.11 * s, 1.58, 0.68], [0.2 * s, 1.7, 0.72], [0.2 * s, 1.84, 0.84]], 0.019, 0.009, t); horn([[0.11 * s, 1.58, 0.68], [0.13 * s, 1.74, 0.62]], 0.014, 0.007, t); horn([[0.2 * s, 1.7, 0.72], [0.26 * s, 1.86, 0.7]], 0.014, 0.007, t); }
    if (K.horns === 'horns') horn([[0.08 * s, 1.4, 1.08], [0.19 * s, 1.44, 1.1], [0.25 * s, 1.55, 1.15]], 0.034, 0.012, [0.5, 0.46, 0.38, 0]);
  }
  if (K.mane) tube(N.map(([y, z, , h], i) => { const a = N[Math.max(0, i - 1)], b = N[Math.min(N.length - 1, i + 1)], dy = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dy, dz); return [y + h * dz / l, z - h * dy / l, 0.03, 0.055]; }), 4, () => [0.02, 0.016, 0.013, 0], (i) => [[NECK, ...base, [0, 0.6, 1, 1][i]], none]);
  if (K.bag) tube([[0.62, -0.62, 0.03, 0.03], [0.57, -0.5, 0.12, 0.09], [0.55, -0.34, 0.09, 0.06], [0.56, -0.24, 0.03, 0.03]], 5, () => [0.36, 0.23, 0.18, 0], () => [free, none]);
  tube(K.tail, 4, (i) => (K.tailTone && i ? (kind === 'deer' ? [...K.tailTone.map((v) => v * 0.6), 0] : [...K.tailTone, 1]) : coat(0.9)), () => [[TAIL, K.tail[0][0], K.tail[0][1], 1], none]);
  let leg = 0; for (const F of [K.front, K.back]) for (const s of [1, -1]) {
    const [w, g] = STEP[leg++], hip = F.at[0], knee = F.at[2], last = F.at.length - 1, dark = face ? [...face, 0] : null;
    tube(F.at, 4, (i) => (i === last ? [0.03, 0.026, 0.022, 0] : dark && i ? dark : coat([1, 0.95, 0.8, 0.62][i])), (i) => [[LEG, hip[0], hip[1], w], [i < 2 ? 0 : i === 2 ? 0.5 : 1, knee[0], knee[1], g]], F.x * s);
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
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vTint; varying vec4 vHide; varying vec3 vCoat;').replace('#include <color_fragment>', `
      vec3 hide = vCoat;
      if (vHide.a > 0.0) { vec3 h = vHide.xyz + vHide.a; hide = mix(hide, vec3(0.62, 0.56, 0.46), smoothstep(-0.15, -0.08, sin(h.x * 4.3 + h.y * 2.1) + sin(h.z * 3.7 + h.x * 1.9) * 0.9 + sin(h.y * 3.9 - h.z * 2.3) * 0.8)); }
      diffuseColor.rgb = vTint.rgb * mix(vec3(1.0), hide, vTint.a);`);
  };
  m.customProgramCacheKey = () => `dirtline-beast1-${kind}`;
  return m;
}
export const PER = { at: 4, pose: 4, gait: 4, coat: 4, horned: 1 };
export function beastMesh(kind, U, max) {
  const g = beastGeometry(kind); for (const k in PER) { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * PER[k]), PER[k]); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); }
  g.instanceCount = 0; const m = new THREE.Mesh(g, beastMaterial(kind, U)); m.name = `wildlife ${kind}`; m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false; return overShade(m);
}
