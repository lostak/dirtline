// Somebody on foot, and a dog: one light shape each, put together from rings, with the joints written into its corners, so the
// shader can walk it (src/walkers.js says where). Nothing is posed on the CPU. Looks towards -z, the ground at y 0.
import * as THREE from '../vendor/three.module.min.js';
import { WET_U } from './rain.js';
import { overShade } from './castshade.js';
import { lightOnce, hazeOnce } from './leaflight.js';

// what a corner is painted with: its own colour, or one of the person's (a little darker or lighter: hue). SHIN and FOREARM: bare in shorts and a T-shirt
export const TINT = { OWN: 0, COAT: 1, LEGS: 2, SKIN: 3, HAIR: 4, SHIN: 5, FOREARM: 6, SHOE: 7 };
// what only some wear or carry (bits), and the lead, which does not grow with the dog
export const WEARS = { LONG: 1, PACK: 2, CAP: 4, SHORTS: 8, TEE: 16 }, LEAD = -1;
// rad a leg and an arm swing, a knee bends, m the hips sink at the longest step; m a whole stride (two steps) takes at size 1
export const GAIT = { LEG: 0.42, ARM: 0.36, KNEE: 0.95, ELBOW: 0.3, SINK: 0.075, STRIDE: 1.45, EVEN: 0.98, DOG: { LEG: 0.5, KNEE: 0.7, SINK: 0.04, STRIDE: 0.78 } };   // EVEN: a leg on the ground goes back evenly, not like a pendulum (0 .. 1)
const HP = Math.PI / 2;

class Body {
  constructor(lite = false) { this.lite = lite; this.p = []; this.n = []; this.c = []; this.w = []; this.j = []; this.k = []; this.i = []; }
  // rings [middle x, y, z, half size across, half size the other way, how light (1)] joined up. along: the axis the rings stand on: 'y' (x and z across) or 'z' (x and y).
  // o: { tint, color, wear, head, wave, j: [pivot y, pivot z, rad, phase], k: the same for the joint further down, n: corners a ring }
  tube(rings, o = {}) {
    if (this.lite) { if (o.n === 4 && o.wear !== LEAD) return this; /* a face is no more than a pixel */ o = { ...o, n: Math.min(o.n || 8, 5) }; rings = rings.filter((r, i) => i === 0 || i === rings.length - 1 || i % 2 || rings.length < 5); }
    const { n = 8, along = 'y', tint = 0, color = [1, 1, 1], wear = 0, head = 0, wave = 0, j = [0, 0, 0, 0], k = [0, 0, 0, 0] } = o, at = this.p.length / 3, m = rings.length, up = along === 'y';
    const P = rings.map(([x, y, z, a, b]) => Array.from({ length: n }, (_, q) => { const t = q / n * 2 * Math.PI, c = Math.cos(t) * a, s = Math.sin(t) * b; return up ? [x + c, y, z + s] : [x + c, y + s, z]; }));
    const put = (p, nn, lit = 1) => { this.p.push(...p); const L = Math.hypot(...nn) || 1; this.n.push(nn[0] / L, nn[1] / L, nn[2] / L); this.c.push(...color.map((v) => v * lit)); this.w.push(tint, wear, head, wave); this.j.push(...j); this.k.push(...k); };
    for (let r = 0; r < m; r++) for (let q = 0; q < n; q++) {   // square to the ring's edge and to the wall between the rings
      const a = P[r][(q + 1) % n], b = P[r][(q + n - 1) % n], c = P[Math.min(m - 1, r + 1)][q], d = P[Math.max(0, r - 1)][q], u = a.map((v, e) => v - b[e]), v = c.map((e, g) => e - d[g]), N = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], R = rings[r], out = (P[r][q][0] - R[0]) * N[0] + (up ? (P[r][q][2] - R[2]) * N[2] : (P[r][q][1] - R[1]) * N[1]);
      put(P[r][q], out < 0 ? N.map((e) => -e) : N, R[5]);
    }
    for (const [r, s] of [[0, -1], [m - 1, 1]]) { const R = rings[r], d = (rings[m - 1][up ? 1 : 2] - rings[0][up ? 1 : 2]) * s; put([R[0], R[1], R[2]], up ? [0, d, 0] : [0, 0, d], R[5]); }
    const tri = (a, b, c) => { const g = (e) => this.p.slice(e * 3, e * 3 + 3), h = (e) => this.n.slice(e * 3, e * 3 + 3), A = g(a), B = g(b), C = g(c), u = B.map((v, e) => v - A[e]), v = C.map((e, q) => e - A[q]), N = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], M = [a, b, c].map(h).reduce((s, x) => s.map((e, q) => e + x[q])); if (Math.hypot(...N) < 1e-9) return; this.i.push(a, ...(N[0] * M[0] + N[1] * M[1] + N[2] * M[2] < 0 ? [c, b] : [b, c])); };
    for (let r = 0; r + 1 < m; r++) for (let q = 0; q < n; q++) { const a = at + r * n + q, b = at + r * n + (q + 1) % n; tri(a, b, b + n); tri(a, b + n, a + n); }
    for (let q = 0; q < n; q++) { tri(at + m * n, at + q, at + (q + 1) % n); tri(at + m * n + 1, at + (m - 1) * n + q, at + (m - 1) * n + (q + 1) % n); }
    return this;
  }
  geometry() {
    const g = new THREE.BufferGeometry(), f = (name, a, n) => g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(a), n)), b = (name, a) => { const n = a.length / 3, u = new Int8Array(n * 4); for (let i = 0; i < n; i++) for (let e = 0; e < 3; e++) u[i * 4 + e] = Math.round(a[i * 3 + e] * 127); g.setAttribute(name, new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(u, 4), 3, 0, true)); };
    f('position', this.p, 3); b('normal', this.n); f('hue', this.c, 3); g.setAttribute('part', new THREE.BufferAttribute(new Int8Array(this.w), 4)); f('hip', this.j, 4); f('knee', this.k, 4); g.setIndex(new THREE.BufferAttribute(new Uint16Array(this.i), 1)); return g;
  }
}
// lite: a third of the corners, for further off
export function personShape(lite = false) {
  const B = new Body(lite), T = TINT, DARK = [0.03, 0.03, 0.035];
  // hips, coat, neck
  B.tube([[0, 0.83, 0, 0.12, 0.1, 0.7], [0, 0.9, 0, 0.15, 0.115, 0.8], [0, 1, 0, 0.14, 0.105, 0.8]], { tint: T.LEGS });
  B.tube([[0, 0.85, 0, 0.176, 0.152, 0.62], [0, 0.885, 0, 0.176, 0.148, 0.72], [0, 0.9, 0, 0.172, 0.142, 0.95], [0, 0.98, 0, 0.161, 0.13, 0.9], [0, 1.1, 0, 0.156, 0.12, 0.86], [0, 1.25, 0, 0.18, 0.13, 1], [0, 1.36, 0.004, 0.182, 0.116, 1.06], [0, 1.415, 0.008, 0.142, 0.092, 1.08], [0, 1.45, 0.01, 0.085, 0.07, 1], [0, 1.49, 0.012, 0.066, 0.066, 0.75]], { tint: T.COAT, n: 10 });
  B.tube([[0, 1.44, 0.006, 0.05, 0.052, 0.7], [0, 1.54, -0.004, 0.048, 0.052, 0.72]], { tint: T.SKIN });
  // the head turns; hair over its top and back, a cap or long hair on some
  B.tube([[0, 1.5, -0.03, 0.03, 0.035, 0.75], [0, 1.53, -0.022, 0.056, 0.068], [0, 1.585, -0.014, 0.071, 0.088], [0, 1.645, -0.01, 0.076, 0.094], [0, 1.7, -0.006, 0.066, 0.084], [0, 1.735, 0, 0.034, 0.044]], { tint: T.SKIN, head: 1 });
  B.tube([[0, 1.6, -0.112, 0.012, 0.012], [0, 1.625, -0.108, 0.01, 0.01]], { tint: T.SKIN, head: 1, n: 4 });   // nose
  for (const s of [-1, 1]) { B.tube([[s * 0.03, 1.628, -0.0945, 0.011, 0.01], [s * 0.03, 1.638, -0.0945, 0.011, 0.01]], { color: [0.02, 0.015, 0.012], head: 1, n: 4 }); B.tube([[s * 0.031, 1.655, -0.0945, 0.019, 0.01], [s * 0.031, 1.661, -0.0935, 0.018, 0.01]], { tint: T.HAIR, head: 1, n: 4 }); B.tube([[s * 0.074, 1.6, 0, 0.01, 0.018], [s * 0.08, 1.645, 0.004, 0.012, 0.022]], { tint: T.SKIN, head: 1, n: 4 }); }
  B.tube([[0, 1.553, -0.0975, 0.022, 0.01], [0, 1.56, -0.099, 0.024, 0.01]], { color: [0.3, 0.09, 0.07], head: 1, n: 4 });   // mouth
  B.tube([[0, 1.565, 0.036, 0.066, 0.062], [0, 1.62, 0.026, 0.081, 0.078], [0, 1.68, 0.012, 0.081, 0.096], [0, 1.725, 0.006, 0.064, 0.082], [0, 1.755, 0.006, 0.03, 0.04]], { tint: T.HAIR, head: 1 });
  B.tube([[0, 1.36, 0.085, 0.075, 0.03], [0, 1.46, 0.07, 0.088, 0.045], [0, 1.58, 0.045, 0.084, 0.062], [0, 1.66, 0.03, 0.08, 0.07]], { tint: T.HAIR, head: 1, wear: WEARS.LONG });
  B.tube([[0, 1.672, 0, 0.09, 0.106], [0, 1.72, 0.002, 0.082, 0.098], [0, 1.765, 0.004, 0.045, 0.055]], { tint: T.LEGS, head: 1, wear: WEARS.CAP });
  B.tube([[0, 1.668, -0.125, 0.06, 0.07], [0, 1.68, -0.12, 0.062, 0.07]], { tint: T.LEGS, head: 1, wear: WEARS.CAP, n: 6 });
  B.tube([[0, 0.98, 0.17, 0.12, 0.06, 0.6], [0, 1.04, 0.19, 0.135, 0.085, 0.9], [0, 1.18, 0.195, 0.138, 0.09, 1.2], [0, 1.2, 0.185, 0.132, 0.08, 0.7], [0, 1.33, 0.175, 0.128, 0.07, 1.1], [0, 1.41, 0.15, 0.09, 0.05, 1.3]], { color: [0.07, 0.09, 0.11], wear: WEARS.PACK });
  for (const s of [-1, 1]) {
    const ph = s > 0 ? 0 : Math.PI, leg = [0.9, 0, GAIT.LEG, ph], knee = [0.5, 0, -GAIT.KNEE, ph + HP], arm = [1.37, 0, GAIT.ARM, ph + Math.PI], elbow = [1.13, 0, GAIT.ELBOW, ph + Math.PI], wave = s > 0 ? 1 : 0, x = s * 0.085;
    B.tube([[x, 0.92, 0, 0.07, 0.08, 0.75], [x, 0.78, 0, 0.082, 0.092, 0.95], [x * 1.02, 0.52, -0.006, 0.062, 0.069, 1]], { tint: T.LEGS, j: leg });
    B.tube([[x * 1.02, 0.525, -0.006, 0.055, 0.061, 0.9], [x * 1.03, 0.36, 0.008, 0.055, 0.064, 1], [x * 1.05, 0.13, 0.012, 0.046, 0.054, 0.95], [x * 1.05, 0.085, 0.01, 0.047, 0.056, 0.7]], { tint: T.SHIN, j: leg, k: knee });
    B.tube([[x * 1.1, 0, -0.05, 0.043, 0.13], [x * 1.1, 0.05, -0.045, 0.046, 0.125], [x * 1.08, 0.1, 0.005, 0.042, 0.062]], { tint: T.SHOE, color: DARK, j: leg, k: knee });
    B.tube([[s * 0.15, 1.405, 0.004, 0.03, 0.045, 1.06], [s * 0.186, 1.36, 0.004, 0.049, 0.059, 1.04], [s * 0.208, 1.28, 0.006, 0.05, 0.056, 0.98], [s * 0.224, 1.13, 0.012, 0.043, 0.048, 0.92]], { tint: T.COAT, j: arm, wave });
    B.tube([[s * 0.224, 1.135, 0.012, 0.04, 0.045, 0.92], [s * 0.232, 0.92, -0.036, 0.032, 0.036, 1], [s * 0.232, 0.895, -0.041, 0.033, 0.037, 0.7]], { tint: T.FOREARM, j: arm, k: elbow, wave });
    B.tube([[s * 0.232, 0.91, -0.04, 0.026, 0.032], [s * 0.232, 0.85, -0.05, 0.026, 0.04], [s * 0.23, 0.79, -0.056, 0.016, 0.026]], { tint: T.SKIN, j: arm, k: elbow, wave });
  }
  return B.geometry();
}
// where the lead ends: in the walker's left hand. DOG.AT: where the dog walks beside whoever it is with (right, ahead)
export const DOG = { AT: [-0.62, 0.55], HAND: [-0.23, 0.86, -0.03] };
export function dogShape() {
  const B = new Body(), T = TINT, D = GAIT.DOG, fur = { tint: T.COAT }, z = { along: 'z' };
  B.tube([[0, 0.44, -0.3, 0.05, 0.06], [0, 0.42, -0.24, 0.085, 0.11], [0, 0.41, -0.08, 0.095, 0.12], [0, 0.44, 0.12, 0.08, 0.09], [0, 0.45, 0.26, 0.075, 0.085], [0, 0.46, 0.32, 0.03, 0.04]], { ...fur, ...z });
  B.tube([[0, 0.45, -0.24, 0.062, 0.075], [0, 0.6, -0.33, 0.052, 0.062]], fur);
  B.tube([[0, 0.6, -0.56, 0.018, 0.018], [0, 0.605, -0.52, 0.026, 0.026], [0, 0.61, -0.44, 0.036, 0.036], [0, 0.635, -0.38, 0.06, 0.06], [0, 0.63, -0.3, 0.054, 0.055], [0, 0.61, -0.26, 0.02, 0.02]], { ...fur, ...z, head: 1 });
  B.tube([[0, 0.612, -0.572, 0.012, 0.01], [0, 0.612, -0.555, 0.013, 0.011]], { ...z, color: [0.01, 0.01, 0.01], head: 1, n: 5 });
  for (const s of [-1, 1]) {
    B.tube([[s * 0.062, 0.575, -0.33, 0.012, 0.03], [s * 0.058, 0.665, -0.335, 0.014, 0.032], [s * 0.045, 0.69, -0.33, 0.006, 0.015]], { tint: T.LEGS, head: 1, n: 5 });
    for (const [lz, front] of [[-0.21, 1], [0.24, 0]]) { const ph = (s > 0) === !!front ? 0 : Math.PI, leg = [0.4, lz, D.LEG, ph], knee = [0.2, lz, -D.KNEE, ph + HP];
      B.tube([[s * 0.058, 0.44, lz, 0.036, front ? 0.05 : 0.07], [s * 0.06, 0.2, lz + (front ? 0 : 0.02), 0.022, 0.026]], { ...fur, j: leg, n: 6 }); B.tube([[s * 0.06, 0.21, lz + (front ? 0 : 0.02), 0.022, 0.026], [s * 0.06, 0.03, lz, 0.018, 0.02], [s * 0.06, 0, lz - 0.02, 0.024, 0.036]], { ...fur, j: leg, k: knee, n: 6 }); }
  }
  B.tube([[0, 0.49, 0.3, 0.022, 0.022], [0, 0.6, 0.42, 0.018, 0.02], [0, 0.72, 0.45, 0.008, 0.01]], { tint: T.LEGS, n: 5, wave: 2 });
  // the collar, and the lead up to the hand
  B.tube([[0, 0.52, -0.285, 0.062, 0.073], [0, 0.545, -0.3, 0.06, 0.071]], { color: [0.5, 0.03, 0.02] });
  const a = [0, 0.57, -0.27], b = [DOG.HAND[0] - DOG.AT[0], DOG.HAND[1], DOG.HAND[2] + DOG.AT[1]], R = []; for (let i = 0; i <= 4; i++) { const t = i / 4, sag = -0.1 * 4 * t * (1 - t); R.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + sag, a[2] + (b[2] - a[2]) * t, 0.006, 0.006]); }
  B.tube(R, { color: [0.35, 0.02, 0.02], wear: LEAD, n: 4 });
  return B.geometry();
}

// one joint: turned about the x axis through (y, z) by `a` rad; ahead (-z) for what hangs below it
export const swing = ([x, y, z], [py, pz], a) => { const c = Math.cos(a), s = Math.sin(a); return [x, py + (y - py) * c - (z - pz) * s, pz + (y - py) * s + (z - pz) * c]; };
// how far a joint is turned at this point of the stride (rad): both ways for a hip, one way only for a knee; go: 0 standing .. 1 walking
export const evenly = (a) => Math.asin(GAIT.EVEN * Math.sin(a)) / Math.asin(GAIT.EVEN);
export const bent = ([, , rad, ph], phase, go, oneWay) => rad * go * (oneWay ? Math.max(0, Math.sin(phase + ph)) : evenly(phase + ph));
const f3 = (v) => v.toFixed(3);
// at: x, y, z, size. pose: which way they face (sin, cos), the stride's phase, how much they walk (below 0: they sit, the thigh turned by the third, the knee by this). more: where they look, a wave, what they wear, skin
// Somebody who sits: the hips so far above the seat (m, size 1), the thighs, the arms and the forearms turned so far (rad)
export const SIT = { UP: 0.085, LEG: 1.42, ARM: 0.45, ELBOW: 0.75, HIP: 0.9, THIGH: 0.375, SHIN: 0.525 };
// on a seat h m high, for somebody of this size: [where their ground is (m under or over the seat's top), the thigh's turn, the knee's]: the soles are
// on the ground, the lower the seat the further out
export function sitting(h, size = 1) { const up = h / size + SIT.UP, c = Math.min(1, Math.max(-1, (up - SIT.THIGH * Math.cos(SIT.LEG)) / SIT.SHIN)); return [(SIT.UP - SIT.HIP) * size, SIT.LEG, -Math.max(0.2, SIT.LEG - Math.acos(c))]; }
export const PER = { at: 4, pose: 4, more: 4, kitA: 3, kitB: 3, kitC: 3 };
export function walkMaterial(sink, still = 1) {
  const m = new THREE.MeshLambertMaterial();
  m.onBeforeCompile = (sh) => {
    sh.uniforms.wetP = WET_U;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute vec3 hue, kitA, kitB, kitC; attribute vec4 part, hip, knee, at, pose, more; uniform vec4 wetP; varying vec3 vHue;
      float evenly(float a) { return asin(${GAIT.EVEN.toFixed(3)} * sin(a)) * ${(1 / Math.asin(GAIT.EVEN)).toFixed(4)}; }
      void turnX(inout vec3 q, inout vec3 n, vec2 p, float a) { float c = cos(a), s = sin(a); mat2 r = mat2(c, s, -s, c); q.yz = p + r * (q.yz - p); n.yz = r * n.yz; }`)
      .replace('#include <beginnormal_vertex>', `
        vec3 q = position, n = normal; float ph = pose.z, go = max(0.0, pose.w), sit = step(pose.w, -0.01), wv = part.w == 1.0 ? more.y : 0.0;
        if (knee.z != 0.0) turnX(q, n, knee.xy, mix(knee.z * go * max(0.0, sin(ph + knee.w)), 0.5 + 0.4 * sin(more.y * 40.0), wv));
        if (sit > 0.5) { if (hip.x < 1.0) { if (knee.z != 0.0) turnX(q, n, knee.xy, pose.w); if (hip.z != 0.0) turnX(q, n, hip.xy, ph); } else if (wv <= 0.0) { if (knee.z != 0.0) turnX(q, n, knee.xy, ${f3(SIT.ELBOW)}); if (hip.z != 0.0) turnX(q, n, hip.xy, ${f3(SIT.ARM)}); } }
        if (hip.z != 0.0 && (sit < 0.5 || wv > 0.0)) turnX(q, n, hip.xy, mix(hip.z * go * evenly(ph + hip.w), 2.6, min(1.0, wv * 3.0)));
        if (part.w == 2.0) q.x += (q.y - 0.49) * 0.7 * sin(ph * 2.0 + at.x);
        if (part.z > 0.5) { float c = cos(more.x), s = sin(more.x); mat2 r = mat2(c, -s, s, c); vec2 o = vec2(0.0, ${still ? '0.0' : '-0.3'}); q.xz = o + r * (q.xz - o); n.xz = r * n.xz; }
        q.y -= ${f3(sink)} * go * evenly(ph) * evenly(ph);
        float worn = part.y > 0.5 ? step(0.5, mod(floor(more.z / part.y + 0.01), 2.0)) : 1.0; if (worn < 0.5) q = vec3(0.0, 1.2, 0.0);
        vec3 skin = mix(vec3(0.62, 0.36, 0.24), vec3(0.13, 0.062, 0.035), more.w);
        // in the snow nobody goes in shorts or a T-shirt
        float bits = floor(more.z + 0.01), cold = step(0.5, wetP.w), shorts = (1.0 - cold) * step(8.0, mod(bits, 16.0)), tee = (1.0 - cold) * step(16.0, bits);
        vHue = part.x < 0.5 ? vec3(1.0) : part.x < 1.5 ? kitA : part.x < 2.5 ? kitB : part.x < 3.5 ? skin : part.x < 4.5 ? kitC : part.x < 5.5 ? mix(kitB, skin, shorts) : part.x < 6.5 ? mix(kitA, skin, tee) : mix(vec3(1.0), vec3(16.0), shorts);
        vHue *= hue * (1.0 - 0.25 * wetP.x);
        n.y += 1e-4; vec3 objectNormal = vec3(n.x * pose.y + n.z * pose.x, n.y, n.z * pose.y - n.x * pose.x); q *= part.y < -0.5 ? min(1.0, at.w * 2.0) : at.w;`)
      .replace('#include <begin_vertex>', 'vec3 transformed = at.xyz + vec3(q.x * pose.y + q.z * pose.x, q.y, q.z * pose.y - q.x * pose.x);');
    lightOnce(sh, true); hazeOnce(sh);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vHue;').replace('#include <color_fragment>', 'diffuseColor.rgb = vHue;');
  };
  m.customProgramCacheKey = () => `dirtline-walk4-${f3(sink)}-${still}`; return m;
}
export function walkMesh(shape, max, name, mat) {
  const G = new THREE.InstancedBufferGeometry(); for (const k in shape.attributes) G.setAttribute(k, shape.attributes[k]); G.setIndex(shape.index);
  for (const k in PER) { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * PER[k]), PER[k]); a.setUsage(THREE.DynamicDrawUsage); G.setAttribute(k, a); }
  G.instanceCount = 0; const m = new THREE.Mesh(G, mat); m.name = name; m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false; return overShade(m);
}
