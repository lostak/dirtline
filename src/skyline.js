import * as THREE from '../vendor/three.module.min.js';
import { SKYFIT } from './atmosphere.js';
// What stands round a lake, for its mirror (src/water.js): how high the mountains rise in every direction, seen from the water's edge
// nearest the rider, and how far off they are. A ring of N numbers, looked up once a dot, where tracing a ray over the land takes forty
// steps and still ends a few kilometres out. Worked out a little at a time, anew when the rider has moved on. Pure but for the texture.
export const SKYLINE = {
  N: 128,                          // directions
  FROM: 30, GROW: 1.075, TO: 30000, // m: the first step, how much longer each next one is, and how far it looks
  MOVE: 60, WAIT: 1500, FAR: 6000, // m moved before it looks again; ms at least between two looks at land that is still coming in; m to the water at most
  BUDGET: 0.35, EASE: 0.9,         // ms a frame; s in which the new ring takes over from the old
  STEP: 60,                        // m added to how far off a water is, when it is weighed against how wide it is
  NIGH: 0.85,                      // nearer than this share of the way to the hill, it grows no taller
};
// the water that is most of what there is to see from (x, z), big and near: { x, z, y, d } its nearest edge and its level, or null. ground(x, z): where a river's level comes from
export function waterside(polys, x, z, ground, isPool = () => false) {
  let best = null, most = 0;
  for (const p of polys) {
    if (isPool(p) || (p.flat && p.level == null)) continue; const wide = Math.min(p.box[1] - p.box[0], p.box[3] - p.box[2]), away = Math.hypot(Math.max(0, p.box[0] - x, x - p.box[1]), Math.max(0, p.box[2] - z, z - p.box[3]));
    if (away > SKYLINE.FAR || wide / (away + SKYLINE.STEP) <= most) continue;
    let d2 = Infinity, at = null; for (const q of p.outer) { const v = (q[0] - x) ** 2 + (q[1] - z) ** 2; if (v < d2) { d2 = v; at = q; } }
    const d = Math.sqrt(d2), v = wide / (d + SKYLINE.STEP); if (d < SKYLINE.FAR && v > most) { most = v; best = { x: at[0], z: at[1], p, d }; }
  }
  if (!best) return null; best.d = Infinity; const r = best.p.outer;
  for (let i = 0; i < r.length; i++) {   // (the nearest point of its edge, not only of its corners)
    const [ax, az] = r[i], [bx, bz] = r[(i + 1) % r.length], ux = bx - ax, uz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz || 1))), px = ax + ux * t, pz = az + uz * t, d = Math.hypot(px - x, pz - z);
    if (d < best.d) { best.d = d; best.x = px; best.z = pz; }
  }
  const y = best.p.flat ? best.p.level : ground(best.x, best.z); return y == null ? null : { x: best.x, z: best.z, y, d: best.d };
}
// (generator) out: N times [tangent of the skyline's height, 1 / m to it], direction i pointing to (cos, sin) of i / N turns in x, z
export function* ringOf(at, ground, out) {
  for (let i = 0; i < SKYLINE.N; i++) {
    const a = i / SKYLINE.N * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); let up = 0, far = SKYLINE.TO;
    for (let t = SKYLINE.FROM; t < SKYLINE.TO; t *= SKYLINE.GROW) { const h = ground(at.x + c * t, at.z + s * t); if (h != null && (h - at.y) / t > up) { up = (h - at.y) / t; far = t; } }
    out[i * 2] = up; out[i * 2 + 1] = 1 / far; if (i % 4 === 3) yield;
  }
}
// JS twin of the shader's: how high (sine) the skyline stands from (x, y, z) on the water, looking to (dx, dz)
export function skylineAt(ring, at, x, y, z, dx, dz) {
  const n = SKYLINE.N, l = Math.hypot(dx, dz) || 1, u = ((Math.atan2(dz, dx) / (Math.PI * 2)) % 1 + 1) % 1 * n, i = Math.floor(u) % n, j = (i + 1) % n, k = u - Math.floor(u);
  const up = ring[i * 2] * (1 - k) + ring[j * 2] * k, near = ring[i * 2 + 1] * (1 - k) + ring[j * 2 + 1] * k, d = Math.max(0, ((x - at.x) * dx + (z - at.z) * dz) / l);
  const t = Math.max(0, up - (y - at.y) * near) / (1 - Math.min(SKYLINE.NIGH, d * near)); return t / Math.sqrt(1 + t * t);
}
export const SKYLINE_GLSL = `
uniform sampler2D ringT; uniform vec4 ringC;   // ringC: where it was seen from (x, water level, z), w: 0 off
// (how high the skyline stands from p looking to d, as a sine; 1 / m to it)
vec2 skylineAt(vec3 p, vec2 d) {
  if (ringC.w < 0.5) return vec2(0.0); d = normalize(d + vec2(1e-6, 0.0));
  vec2 r = texture2D(ringT, vec2(atan(d.y, d.x) * 0.15915494 + ${(0.5 / SKYLINE.N).toFixed(6)}, 0.5)).rg * vec2(1.0, 0.001);   // (kept in km: a half float has no room for less)
  float t = max(0.0, r.x - (p.y - ringC.y) * r.y) / (1.0 - min(${SKYLINE.NIGH.toFixed(2)}, max(0.0, dot(p.xz - ringC.xz, d)) * r.y));
  return vec2(t / sqrt(1.0 + t * t), r.y);
}`;
// The sky over there, as it is drawn (src/sky.js): what a ray that goes to d would see, before the tone curve; and what the air makes of a
// mountain of colour c, that far off. Declared after three's own parts (the haze has the sky's formula), so it goes in at AFTER_PARS
export const AFTER_PARS = '#include <clipping_planes_pars_fragment>';
// (the sun's glow in the sky: SUN_GLOW of src/scene.js)
export const SKY_GLOW = 'skyF[14] * (s3 * s3 * s3 * s3 * 0.18 + s3 * 0.06)';   // (s3: the cosine to the sun, cubed)
export const SKY_THERE_GLSL = `
vec3 skyAt(vec3 d, float u, vec3 low, vec3 high) {
  #if defined(USE_FOG) && defined(FOG_EXP2)
  if (skyL[7].x > 0.0) { float s = max(dot(d, hazeSun.xyz), 0.0), s3 = s * s * s; vec3 c = skyRise(d.xz, u) + hazeSun.w * ${SKY_GLOW}; return c * c * (0.72 + 0.28 * c) * skyL[7].x; }   // (as good as pow 2.2 from 0.1 to 1, and far cheaper)
  #endif
  return mix(low, high, smoothstep(0.1, 0.6, d.y));
}
vec3 skyThere(vec3 d, vec3 low, vec3 high) { d.y = max(d.y, 0.02); return skyAt(d, pow(d.y, ${SKYFIT.UP.toFixed(2)}), low, high); }
vec3 airOver(vec3 c, float m, vec3 sky) {
  #if defined(USE_FOG) && defined(FOG_EXP2)
  return mix(c, sky, (1.0 - exp(-fogDensity * 1.9 * m * skyF[13])) * 0.92);
  #else
  return mix(c, sky, 1.0 - exp(-3.0 * m / 14000.0));
  #endif
}`;
// the same for all of a way's dots at one height, y (a sine): the height is worked out here, once and for all. flat: GLSL for the way, level and 1 long
export const skyLevel = (flat, y) => `skyAt(vec3(${flat}.x * ${Math.sqrt(1 - y * y).toFixed(5)}, ${y.toFixed(5)}, ${flat}.z * ${Math.sqrt(1 - y * y).toFixed(5)}), ${(y ** SKYFIT.UP).toFixed(5)}, uHorizon, uZenith)`;
export class Skyline {
  constructor() {
    this.ring = new Float32Array(SKYLINE.N * 2); this.next = new Float32Array(SKYLINE.N * 2); this.half = new Uint16Array(SKYLINE.N * 2);
    this.tex = new THREE.DataTexture(this.half, SKYLINE.N, 1, THREE.RGFormat, THREE.HalfFloatType); this.tex.wrapS = THREE.RepeatWrapping; this.tex.magFilter = this.tex.minFilter = THREE.LinearFilter; this.tex.generateMipmaps = false; this.tex.needsUpdate = true;
    this.uniforms = { ringT: { value: this.tex }, ringC: { value: new THREE.Vector4(0, 0, 0, 0) } }; this.job = null; this.from = null; this.k = 1; this.at = -1e9;
  }
  // every frame: polys as Water has them, ground(x, z) the land's height or null, epoch changes when land comes in
  update(dt, x, z, polys, ground, epoch, isPool, now = performance.now()) {
    const C = this.uniforms.ringC.value;
    if (!this.job && now - this.at > SKYLINE.WAIT && (!this.from || Math.hypot(x - this.from[0], z - this.from[1]) > SKYLINE.MOVE || epoch !== this.epoch)) {
      this.from = [x, z]; this.epoch = epoch; this.at = now; const w = polys.length ? waterside(polys, x, z, ground, isPool) : null;
      if (!w) C.w = 0; else { this.w = w; this.job = ringOf(w, ground, this.next); }
    }
    if (this.job) {
      const t0 = performance.now(); let s; do s = this.job.next(); while (!s.done && performance.now() - t0 < SKYLINE.BUDGET); if (!s.done) return;
      this.job = null; this.k = C.w && Math.hypot(C.x - this.w.x, C.z - this.w.z) < 400 ? 0 : 1; this.old = Float32Array.from(this.ring); C.set(this.w.x, this.w.y, this.w.z, 1); this.goal = Float32Array.from(this.next); this.lay();
    } else if (this.k < 1) { this.k = Math.min(1, this.k + dt / SKYLINE.EASE); this.lay(); }
  }
  lay() { for (let i = 0; i < this.ring.length; i++) { this.ring[i] = this.old[i] + (this.goal[i] - this.old[i]) * this.k; this.half[i] = THREE.DataUtils.toHalfFloat(this.ring[i] * (i & 1 ? 1000 : 1)); } this.tex.needsUpdate = true; }
  dispose() { this.tex.dispose(); }
}
