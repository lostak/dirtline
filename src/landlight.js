// Light off the land (global illumination, its first and strongest turn): a sunlit meadow lights the fronts of houses, the trunks and the rider beside it
// from below, green; red rock does it red, snow bright, and in the deep shade of a wood or a mountain there is little of it. Until now that light had one
// colour and one strength everywhere (the hemisphere light's ground colour). Round the rider the land is taken cell by cell: its own colour, as it is
// drawn, times the sun and the sky it gets there, past the mountains, the trees and the houses; that is spread as far as such light goes, and every lit
// surface looks up what lies a few metres out before it. Worked out a slice a frame on the processor, into the texture layer that holds the evening's
// lamps after dark (src/lightfield.js): so no surface reads a texture more than it did, and what lies flat, the ground itself, reads none.
// Pure but for the class's upload and the shader's hook.
import * as THREE from '../vendor/three.module.min.js';
import { GLOW, GLOW_R } from './lightfield.js';
import { NMAX, TREE_TEX } from './treeshade.js';

export const LAND = {
  N: 128, CELL: 4,         // cells a side, m a cell: 512 m
  SPREAD: 1, TURNS: 3,     // cells either way, how many times over: about 9 m, as far as the light off open ground mostly comes from
  OUT: 5,                  // m out from a surface that it looks
  FULL: 4,                 // the light that fills a byte (snow in the noon sun gives some 3)
  FLAT: 0.96, OFF: 0.6,    // what faces up more than this gets none, nor does the ground itself: what lies lower over it (m) than a quarter of this
  FAR: [55, 80],            // m from the eye over which it goes back to the plain light
  EDGE: 0.06, MOVE: 0.12, TURN: 0.05, WAIT: 2500, BUDGET: 0.8, FADE: 1,      // the rim's share; the share of its width you go, the radians the sun turns and the ms new things wait before it is made again; ms a frame; s it comes in over
  BLUE: [0.62, 1.04],      // two bytes hold red and green; blue goes with the lesser of them: earth and leaves, snow
};
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v), lin = (v) => (v / 255) ** 2.2;

/** A cell's light, r and g: its colour (sRGB bytes, or null: not known), how much of the sun and of the sky it gets (0 to 1), snow on it (0 to 1). sun, sky: what comes from them on flat ground, r and g */
export function cellLight(color, sun, sky, snow, sunIn, skyIn) {
  return [0, 1].map((k) => { const own = color ? lin(color[k]) : 0.1; return (own + (0.8 - own) * snow) * (sunIn[k] * sun + skyIn[k] * sky); });
}
/** Spread within what is open: light neither starts in a house nor goes on through one. A: n x n x 2 */
export function* spread(A, open, n, r = LAND.SPREAD, turns = LAND.TURNS) {
  let s = new Float32Array(n * n * 3), t = new Float32Array(n * n * 3); for (let k = 0; k < n * n; k++) { const o = open[k]; s[k * 3] = A[k * 2] * o; s[k * 3 + 1] = A[k * 2 + 1] * o; s[k * 3 + 2] = o; }
  const pass = (at, step) => { for (let c = 0; c < 3; c++) for (let i = 0; i < n; i++) { let v = 0; for (let q = -r; q <= r; q++) v += s[(at + Math.max(0, Math.min(n - 1, i + q)) * step) * 3 + c]; t[(at + i * step) * 3 + c] = v / (2 * r + 1); } };
  for (let q = 0; q < turns; q++) { for (let j = 0; j < n; j++) pass(j * n, 1); [s, t] = [t, s]; yield; for (let i = 0; i < n; i++) pass(i, n); [s, t] = [t, s]; yield; }
  const out = new Float32Array(n * n * 2); for (let k = 0; k < n * n; k++) { const w = Math.max(0.08, s[k * 3 + 2]); out[k * 2] = s[k * 3] / w; out[k * 2 + 1] = s[k * 3 + 1] / w; } return out;
}
/** The field round (x0, z0): at(x, z) -> [r, g], or null inside a house */
export function* landField(at, x0, z0, n = LAND.N, cell = LAND.CELL) {
  const A = new Float32Array(n * n * 2), open = new Float32Array(n * n); for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) { const c = at(x0 + (i + 0.5) * cell, z0 + (j + 0.5) * cell); if (c) { A[k * 2] = c[0]; A[k * 2 + 1] = c[1]; open[k] = 1; } if ((k & 63) === 63) yield; }
  return yield* spread(A, open, n);
}
const byte = (v) => Math.round(Math.sqrt(clamp01(v / LAND.FULL)) * 255);

// x0, z0, 1 / (m the whole texture layer would be wide), how strong; the plain ground light as it is now (irradiance), and blue's share
export const LAND_R = new Float32Array(4), LAND_G = new Float32Array(4);
const f = (v) => v.toFixed(4), SHARE = LAND.N / NMAX;
export const LAND_GLSL = `
uniform vec4 landR; uniform vec4 landG;
// what the land before a surface sends it, less the plain light off the ground it already has. n: its normal as the eye has it; open: how much of the plain light the trees leave it
vec3 landLight(vec3 wp, float up, vec3 n, float open) {
  if (up > ${f(LAND.FLAT)}) return vec3(0.0); float off = tsGround > -9e4 ? (wp.y - tsGround) * ${f(1 / LAND.OFF)} : 1.0; if (off < 0.25) return vec3(0.0); vec3 to = wp - cameraPosition; float far = dot(to, to); if (far > ${f(LAND.FAR[1] ** 2)}) return vec3(0.0);
  vec2 u = (wp.xz + vec2(dot(viewMatrix[0].xyz, n), dot(viewMatrix[2].xyz, n)) * ${f(LAND.OUT)} - landR.xy) * landR.z; float rim = min(min(u.x, u.y), min(${f(SHARE)} - u.x, ${f(SHARE)} - u.y)); if (rim <= 0.0) return vec3(0.0);
  vec2 e = texture(tTreeOcc, vec3(u, ${GLOW.LAYER}.0)).rg; e *= e * ${f(LAND.FULL)};
  return (vec3(e, min(e.x, e.y) * landG.w) - landG.xyz * open) * (0.5 * (1.0 - up) * min(1.0, (off - 0.25) * 2.0) * landR.w * smoothstep(0.0, ${f(LAND.EDGE * SHARE)}, rim) * (1.0 - smoothstep(${f(LAND.FAR[0] ** 2)}, ${f(LAND.FAR[1] ** 2)}, far)));
}
`;
/** The same in numbers. px: the layer as packed; n: the way it faces */
export function landAt(px, L, G, p, n, open = 1) {
  const up = n[1], u = [0, 2].map((k, i) => (p[k] + n[k] * LAND.OUT - L[i]) * L[2]), rim = Math.min(u[0], u[1], SHARE - u[0], SHARE - u[1]); if (up > LAND.FLAT || rim <= 0) return [0, 0, 0];
  const at = (c) => { const a = u[0] * NMAX - 0.5, b = u[1] * NMAX - 0.5, i = Math.max(0, Math.floor(a)), j = Math.max(0, Math.floor(b)), s = clamp01(a - i), t = clamp01(b - j), v = (q, r) => px[(r * NMAX + q) * 2 + c] / 255; return ((v(i, j) * (1 - s) + v(i + 1, j) * s) * (1 - t) + (v(i, j + 1) * (1 - s) + v(i + 1, j + 1) * s) * t) ** 2 * LAND.FULL; }, r = at(0), g = at(1), e = clamp01(rim / (LAND.EDGE * SHARE));
  return [r, g, Math.min(r, g) * G[3]].map((v, k) => (v - G[k] * open) * 0.5 * (1 - up) * L[3] * e * e * (3 - 2 * e));
}
export function installLandLight(T = THREE) {
  const C = T.ShaderChunk; if (C.lights_pars_begin.includes('landLight(')) return false; const at = 'if ( glowR.w > 0.0 ) irradiance += eveningLight(';
  if (!C.lights_fragment_begin.includes(at)) throw new Error('the light off the land goes in beside the evening\'s: install that first');
  C.lights_pars_begin += LAND_GLSL; C.lights_fragment_begin = C.lights_fragment_begin.replace(at, `if ( landR.w > 0.0 ) irradiance += landLight( treeWP, dot( viewMatrix[ 1 ].xyz, geometryNormal ), geometryNormal, treeSS.y );\n\t${at}`);
  for (const k of ['lambert', 'phong', 'standard', 'physical', 'toon']) { const u = T.ShaderLib[k] && T.ShaderLib[k].uniforms; if (u) { u.landR = { value: LAND_R }; u.landG = { value: LAND_G }; } }
  return true;
}

export class LandLight {
  constructor(renderer) { this.r = renderer; this.job = null; this.field = null; this.on = true; this.builds = 0; this.ms = 0; this.up = 0; }
  /** at(x, z) -> { color, sun, sky } there, or null in a house. now: { sunDir, sunIn, skyIn (r g b of what comes from them on flat ground), ground (r g b: the plain light off the ground), snow, news (another when the houses or the woods are) } */
  update(at, x, z, now, dt, t = performance.now()) {
    if (!this.on || !at || GLOW_R[3] > 0) { this.off(); return; } const F = this.field, w = LAND.N * LAND.CELL, sun = now.sunDir;
    const light = now.sunIn[1] + now.skyIn[1] * 1.7, key = `${now.news}`;
    if (!this.job) {
      const far = F ? Math.max(Math.abs(x - F.cx), Math.abs(z - F.cz)) : Infinity, turned = F ? Math.acos(Math.min(1, F.sun[0] * sun.x + F.sun[1] * sun.y + F.sun[2] * sun.z)) > LAND.TURN || Math.abs(light - F.light) > 0.08 * F.light || Math.abs(now.snow - F.snow) > 0.1 : true;
      if (far > w * LAND.MOVE || turned || (key !== F.key && t - F.at > LAND.WAIT)) {
        if (far > w * 0.5) this.field = null;
        this.job = this.make(at, x, z, { ...now, sun: [sun.x, sun.y, sun.z], light, key });
      }
    }
    if (this.job) { const t0 = performance.now(); while (performance.now() - t0 < LAND.BUDGET) if (this.job.next().done) { this.job = null; this.field.at = t; this.builds++; break; } this.ms += performance.now() - t0; }
    this.up = this.field ? Math.min(1, this.up + dt / LAND.FADE) : 0; LAND_R[3] = this.up; for (let k = 0; k < 3; k++) LAND_G[k] = now.ground[k]; LAND_G[3] = LAND.BLUE[0] + (LAND.BLUE[1] - LAND.BLUE[0]) * now.snow;
  }
  *make(at, x, z, q) {
    const n = LAND.N, C = LAND.CELL, x0 = Math.round((x - n * C / 2) / C) * C, z0 = Math.round((z - n * C / 2) / C) * C; yield;
    const v = yield* landField((a, b) => { const c = at(a, b); return c && cellLight(c.color, c.sun, c.sky, q.snow, q.sunIn, q.skyIn); }, x0, z0), px = TREE_TEX.occ.image.data, o = NMAX * NMAX * 2 * GLOW.LAYER; yield;
    for (let j = 0; j < n; j++) for (let i = 0; i < n * 2; i++) px[o + j * NMAX * 2 + i] = byte(v[j * n * 2 + i]);
    const t = TREE_TEX.occ; t.addLayerUpdate(GLOW.LAYER); t.needsUpdate = true; if (this.r) this.r.initTexture(t);
    LAND_R.set([x0, z0, 1 / (NMAX * C)]); this.field = { cx: x, cz: z, sun: q.sun, light: q.light, snow: q.snow, key: q.key, at: 0 };
  }
  off() { this.job = null; this.field = null; this.up = 0; LAND_R[3] = 0; }
}
