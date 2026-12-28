// Fallen logs on the forest floor. They were plain brown pipes: seven sides, two flat ends, one colour. A log here is thick at
// the end it was sawn at and thinner towards the one it broke at, a little crooked, with the stubs of its branches. The shader
// gives it the bark of the trees round it (src/bark-paint.js), which comes away with age and leaves grey wood bare, and moss on top where it rains enough;
// the sawn end shows its rings. Every log is the same shape: its place in the world says how old it is and how it lies.
import * as THREE from '../vendor/three.module.min.js';
import { partOf } from './matter.js';
import { wettenAs } from './rain.js';
import { SNOW } from './winter.js';
import { BARK, BARK_U, barkOf } from './foliage.js';
import { BARKS } from './bark-paint.js';

export const LOG = {
  SIDES: 14,
  // along it (-0.5: the sawn end, thick; 0.5: where it broke off), how thick there (of its radius), and how far out of line sideways and up
  RUN: [[-0.5, 1.1, 0, 0], [-0.43, 1, 0.02, 0], [-0.18, 0.94, 0.2, 0.02], [0.1, 0.87, 0.26, 0.04], [0.33, 0.8, 0.08, 0.02], [0.485, 0.72, -0.12, 0]],
  LUMP: 0.07,                                // how unround it is
  SPLINTER: [0.004, 0.034], HOLLOW: 0.012,   // how far the broken fibres stand out, and how deep the middle broke away (of its length)
  // branch stubs: [where along it, the way it points (radians from straight up, + to its left), how far it stands out, how thick (radii)]
  STUBS: [[-0.21, 0.75, 0.6, 0.2], [-0.04, -0.95, 1.2, 0.18], [0.12, 0.2, 0.45, 0.17], [0.24, 1.25, 1.5, 0.16], [0.34, -0.5, 0.9, 0.14]],
  LEAN: 0.035,                               // they lean to where its top was (of its length)
  SINK: 0.37,                                // how deep it lies in the litter (radii)
  GRAIN: [5.5, 1.3], CUSHION: [2.3, 2.6],    // the bark sheets again (src/bark-paint.js), so much closer round it and along it: cracks in old wood, tufts of moss
  BARE: [0.86, 0.34],                        // the noise above which the bark is off: on a young one, on an old one
  WOOD: [0.215, 0.185, 0.145], CUT: [0.4, 0.27, 0.14], MOSS: [0.072, 0.098, 0.034], TIPS: [0.17, 0.17, 0.062],   // linear: weathered wood, the sawn end, moss, and its young tips
  RINGS: 11,
};
const f = (v, n = 3) => v.toFixed(n), v3 = (a) => `vec3(${a.map((v) => f(v)).join(', ')})`;
const rnd = (i, k) => { const h = Math.imul((i * 374761393 + k * 668265263) | 0, 1274126177); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };
// where the middle of it runs, and how thick it is, at x along it
export function runAt(x) {
  const R = LOG.RUN; let i = 0; while (i < R.length - 2 && x > R[i + 1][0]) i++;
  const a = R[i], b = R[i + 1], t = Math.max(0, Math.min(1, (x - a[0]) / (b[0] - a[0]))); return [1, 2, 3].map((k) => a[k] + (b[k] - a[k]) * t);
}
// One log along x, length 1, radius 1: an instance's scale makes it so many metres long and thick.
// aLog: the angle round it (0: straight down, where its bark meets itself), what it is (0 bark, 1 the sawn end, 2 broken wood)
export function logGeometry() {
  const pos = [], log = [], nor = [], idx = [], N = LOG.SIDES, at = (i) => pos.length / 3 - i;
  const add = (x, y, z, a, k, n) => { pos.push(x, y, z); log.push(a, k); nor.push(...n); };
  const ring = (i, k) => {   // corner k of cross-section i: [y, z], and the way out
    const [, r, side, up] = LOG.RUN[i], a = (k / N) * Math.PI * 2, R = r * (1 + (rnd(k % N, 3) - 0.5) * 2 * LOG.LUMP + (rnd(k % N, 20 + i) - 0.5) * LOG.LUMP);
    return [up - Math.cos(a) * R, side + Math.sin(a) * R, -Math.cos(a), Math.sin(a), a];
  };
  const jag = (k) => LOG.SPLINTER[0] + (LOG.SPLINTER[1] - LOG.SPLINTER[0]) * rnd(k % N, 9), last = LOG.RUN.length - 1;
  // its round, the broken fibres standing out past the end of it
  for (let i = 0; i <= last; i++) for (let k = 0; k <= N; k++) { const [y, z, ny, nz, a] = ring(i, k); add(LOG.RUN[i][0] + (i === last ? jag(k) : 0), y, z, a, 0, [0, ny, nz]); }
  for (let i = 0; i < last; i++) for (let k = 0; k < N; k++) { const p = i * (N + 1) + k, q = p + N + 1; idx.push(p, p + 1, q, p + 1, q + 1, q); }
  // the two ends: a flat cut, and a ragged hollow
  for (const [i, kind, dir] of [[0, 1, -1], [last, 2, 1]]) {
    const o = at(0), [, , side, up] = LOG.RUN[i];
    for (let k = 0; k <= N; k++) { const [y, z, , , a] = ring(i, k); add(LOG.RUN[i][0] + (i ? jag(k) : 0), y, z, a, kind, [dir, 0, 0]); }
    add(LOG.RUN[i][0] - (i ? LOG.HOLLOW : 0), up, side, 0, kind, [dir, 0, 0]);
    for (let k = 0; k < N; k++) dir < 0 ? idx.push(o + N + 1, o + k + 1, o + k) : idx.push(o + N + 1, o + k, o + k + 1);
  }
  // the stubs: three-sided, from inside the log. (thick: along x too, for a log some 24 times as long as its radius)
  for (const [x, a, out, thick] of LOG.STUBS) {
    const [r, side, up] = runAt(x), dy = Math.cos(a), dz = Math.sin(a), o = at(0);
    for (const [far, w, t] of [[r * 0.8, thick, 0], [r + out, thick * 0.55, 1]]) for (let k = 0; k < 3; k++) {
      const b = (k / 3) * Math.PI * 2, u = Math.cos(b), v = Math.sin(b);
      add(x + (u * w) / 24 + LOG.LEAN * t, up + dy * far - dz * v * w, side + dz * far + dy * v * w, b * thick, 0, [u * 0.04, -dz * v, dy * v]);
    }
    for (let k = 0; k < 3; k++) { const p = o + k, q = o + (k + 1) % 3; idx.push(p, p + 3, q, q, p + 3, q + 3); }
    for (let k = 3; k < 6; k++) add(pos[(o + k) * 3], pos[(o + k) * 3 + 1], pos[(o + k) * 3 + 2], 0, 2, [0, dy, dz]);   // its broken tip
    idx.push(o + 6, o + 8, o + 7);
  }
  // every face outward, whichever way round it was put down
  const P = (i) => pos.slice(i * 3, i * 3 + 3), M = (i) => nor.slice(i * 3, i * 3 + 3);
  for (let i = 0; i < idx.length; i += 3) {
    const [a, b, c] = [P(idx[i]), P(idx[i + 1]), P(idx[i + 2])], u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    if (n.reduce((s, v, k) => s + v * (M(idx[i])[k] + M(idx[i + 1])[k] + M(idx[i + 2])[k]), 0) < 0) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aLog', new THREE.Float32BufferAttribute(log, 2)); g.setIndex(idx);
  return g;
}

// how old the log at (x, z) is, 0..1 (the shader draws the same)
const fr = (v) => v - Math.floor(v);
export const ageAt = (x, z) => fr(fr(x * 0.317) * 7.31 + fr(z * 0.253) * 5.17);
const AGE_GLSL = 'fract(fract(instanceMatrix[3].x * 0.317) * 7.31 + fract(instanceMatrix[3].z * 0.253) * 5.17)';

// How it lies on the ground: the straight line that fits it best along the log's length, so that it neither floats nor drowns
// where the ground is not even. at(t): the ground t (-1..1) of the way from its middle to its ends. Answers [middle, m, slope, rise a metre]
export function bed(at, L, n = 6) {
  let m = 0, k = 0, tt = 0; for (let i = 0; i <= n; i++) { const t = (2 * i) / n - 1, y = at(t); m += y; k += y * t; tt += t * t; }
  return [m / (n + 1), k / tt / (L / 2)];
}

export const MOSS_U = { value: 0.6 };   // how much moss grows here, 0..1 (src/forest.js)
// Which sheet of bark it wears, by the tree it was (0 a conifer's, 1 .. as BARKS counts them), sent in front of its red: a colour never gets to 2
export const sheetOf = (id) => (id > -1.5 ? BARKS.SCALES : id > -3.5 ? (id < -2.5 ? BARKS.FURROWS : BARKS.WHITE) : id > -4.5 ? BARKS.GUM : id > -5.5 ? BARKS.FURROWS : BARKS.PLATES);
export function logLook(sort, t, out, i) { const { id, foot } = barkOf(sort), v = 0.72 + 0.4 * t; for (let k = 0; k < 3; k++) out[i + k] = Math.min(1.9, foot[k] * v); out[i] += 2 * sheetOf(id); }
export function logMaterial() {
  const m = new THREE.MeshLambertMaterial();
  m.onBeforeCompile = (sh) => {
    sh.uniforms.mossK = MOSS_U; sh.uniforms.barkMap = BARK_U;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aLog;\nvarying vec4 vLog; varying vec4 vLie; varying vec4 vRun;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  { float thick = length(instanceMatrix[1].xyz), age = ${AGE_GLSL}, sheet = 0.0;
    #ifdef USE_INSTANCING_COLOR
      sheet = floor(instanceColor.r * 0.5); vColor.r -= sheet * 2.0;
    #endif
    vLog = vec4(position.x * length(instanceMatrix[0].xyz) + age * 37.0, aLog.x, thick, age);
    vRun = vec4(mat3(viewMatrix) * normalize(instanceMatrix[0].xyz), sheet);
    vLie = vec4(position.yz, normalize(mat3(instanceMatrix) * vec3(0.0, normal.yz)).y, aLog.y); }`);
    const per = (k) => `vec2(${BARKS.M.map((v, i) => f(k[i] / v)).join(', ')})`, lean = f(BARKS.MOST / 127, 6);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec4 vLog; varying vec4 vLie; varying vec4 vRun; uniform float mossK; uniform mediump sampler2DArray barkMap; vec2 logLean = vec2(0.0);
float lgh(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float lgn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(lgh(i), lgh(i + vec2(1, 0)), f.x), mix(lgh(i + vec2(0, 1)), lgh(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  { float along = vLog.x, girth = vLog.y * vLog.z, age = vLog.w, patches = lgn(vec2(vLog.y * 1.1, along * 0.62)), sheet = floor(vRun.w + 0.5);
    // the bark, the grey wood under it with its long cracks, and the moss: each a look at the painted sheets
    vec4 bark = texture(barkMap, vec3(vec2(girth, along) * ${per([1, 1])}, sheet)), wood = texture(barkMap, vec3(vec2(girth, along) * ${per(LOG.GRAIN)}, ${BARKS.FURROWS}.0)), tuft = texture(barkMap, vec3(vec2(girth, along) * ${per(LOG.CUSHION)}, ${BARKS.SCALES}.0));
    if (vLie.w < 0.5) {
      vec3 skin = diffuseColor.rgb * (${f(BARK.TONE[0])} + ${f(BARK.TONE[1])} * bark.r);
      if (sheet > ${f(BARKS.WHITE - 0.5, 1)}) skin *= 1.0 - 0.7 * bark.g; else if (sheet > ${f(BARKS.PLATES - 0.5, 1)}) skin *= mix(${v3(BARK.CRACK)}, ${v3(BARK.PLATE)}, bark.g);
      // it comes off in patches, a plate at a time: a dark edge, then the wood
      float off = patches + (bark.r - 0.5) * 0.16 + (wood.r - 0.5) * 0.05 - mix(${LOG.BARE.map((v) => f(v, 2)).join(', ')}, age), bare = smoothstep(0.0, 0.02, off);
      vec3 grey = ${v3(LOG.WOOD)} * (0.35 + 1.3 * wood.r) * (0.8 + 0.4 * patches);
      diffuseColor.rgb = mix(skin * (1.0 - 0.6 * smoothstep(-0.05, 0.0, off)), grey, bare);
      logLean = (mix(bark.ba, wood.ba, bare) * 255.0 - 128.0) * ${lean} * mix(${f(BARK.DEEP)}, 0.5, bare);
    } else {
      // the sawn end: rings, a dark rim of bark, a crack or two. Broken wood is long pale splinters
      float r = length(vLie.xy), ring = mix(0.5, 0.5 + 0.5 * sin(r * ${f(LOG.RINGS * 6.2832, 1)} + patches * 3.0), 1.0 - smoothstep(0.03, 0.09, fwidth(r)));
      vec3 cut = mix(${v3(LOG.CUT)}, ${v3(LOG.WOOD)}, 0.25 + 0.65 * age) * (vLie.w < 1.5 ? 0.78 + 0.3 * ring : 0.3 + 0.9 * wood.r);
      diffuseColor.rgb = mix(cut * (0.75 + 0.25 * smoothstep(0.0, 0.25, r)), diffuseColor.rgb * 0.7, vLie.w < 1.5 ? smoothstep(0.93, 0.98, r) : 0.0);
    }
    // moss, thickest on top and on the old ones, in cushions that creep over the bark and thin out to tufts at their edge
    float cushion = lgn(vec2(girth * 7.0, along * 5.0) + 3.0), moss = mossK * smoothstep(0.16, 0.42, vLie.z * (vLie.w < 0.5 ? 0.5 : 0.0) + (patches - 0.5) * 0.5 + (cushion - 0.5) * 0.45 + (tuft.r - 0.5) * 0.45 + age * 0.45 - 0.2);
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(${v3(LOG.MOSS)}, ${v3(LOG.TIPS)}, smoothstep(0.45, 0.85, 0.6 * cushion + 0.5 * tuft.r)) * (0.5 + 0.7 * cushion) * (0.3 + 1.4 * tuft.r), moss); logLean = mix(logLean, (tuft.ba * 255.0 - 128.0) * ${lean} * 0.7, moss);
    // little light gets in under it, and the wet litter has crept up its foot
    diffuseColor.rgb *= 0.42 + 0.58 * smoothstep(-0.75, 0.15, vLie.w < 0.5 ? vLie.z : vLie.x); }`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
  { vec3 run = normalize(vRun.xyz); normal = normalize(normal - (logLean.x * cross(normal, run) + logLean.y * run)); }`);
  };
  m.customProgramCacheKey = () => 'dirtline-log3';
  return wettenAs(m, 'wood', SNOW.COVER.log, 'bark', `if (vLie.w > 0.5) ${partOf('wood', '1.0')}`);
}
