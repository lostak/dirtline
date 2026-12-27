// The sky's clouds: the heaps and the veil (src/cloudpaint.js) as textures, and how the sky's shader wears them. A
// look-up or two a pixel; the noise worked out for every pixel of the sky, as it was, cost several times that.
import * as THREE from '../vendor/three.module.min.js';
import { CLOUDP } from './cloudpaint.js';

const tile = (px, w, h, format, wrapT, mips) => {
  const t = new THREE.DataTexture(px, w, h, format); t.wrapS = THREE.RepeatWrapping; t.wrapT = wrapT; t.magFilter = THREE.LinearFilter; t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.generateMipmaps = mips; t.colorSpace = THREE.NoColorSpace; t.unpackAlignment = 1; t.needsUpdate = true; return t;
};
// (an even veil and no heaps until the tile worker has painted them; then they come in over FADE seconds)
export const SKYC = { FADE: 1.5, DRIFT: 0.0004, WISP: 0.4, FLAT: 1.8, DECK: [0.6, 0.95], ROLL: 0.62, TORN: 0.5, RELIEF: 0.16, SCUD: [0.54, 0.8], LOW: 0.5, MURK: [9, 3.2], RAIN: 0.1, FRAY: 6, TEAR: 3.2, ROUGH: 0.22 };
// MURK: how soon, going up from the horizon, the lid comes out of it: under a dry one and in the rain, where one sees a kilometre or two (the sky's `cloud` is RAIN over
// its 1 then). A mountain a few kilometres off is all murk, and stood white before a dark lid
export const CLOUD_U = { tPuff: { value: tile(new Uint8Array(4), 1, 1, THREE.RGBAFormat, THREE.ClampToEdgeWrapping, false) }, tSide: { value: tile(new Uint8Array(2), 1, 1, THREE.RGFormat, THREE.ClampToEdgeWrapping, false) }, tVeil: { value: tile(new Uint8Array([128, 128]), 1, 1, THREE.RGFormat, THREE.RepeatWrapping, true) }, skyIn: { value: 0 } };
let asked = false, since = 0;
// up(fn): when to hand a texture over (one a frame: src/world.js)
export function growClouds(loader, up = (fn) => fn()) {
  if (asked) return; asked = true;
  loader.request({ kind: 'clouds', urgent: true }).then((r) => {
    if (!r.ok) { asked = false; return; }
    up(() => { CLOUD_U.tSide.value = tile(r.side, CLOUDP.W / 2, CLOUDP.H / 2, THREE.RGFormat, THREE.ClampToEdgeWrapping, false); CLOUD_U.tVeil.value = tile(r.veil, CLOUDP.VEIL, CLOUDP.VEIL, THREE.RGFormat, THREE.RepeatWrapping, true); });
    up(() => { CLOUD_U.tPuff.value = tile(r.px, CLOUDP.W, CLOUDP.H, THREE.RGBAFormat, THREE.ClampToEdgeWrapping, false); since = performance.now(); });
  });
}
export function fadeClouds(now = performance.now()) { if (since && CLOUD_U.skyIn.value < 1) CLOUD_U.skyIn.value = Math.min(1, (now - since) / (SKYC.FADE * 1000)); }
const f = (v) => v.toFixed(4);
// How bright a heap's texel is for a sun at l (right, up, toward us; unit): the light from the three sides it stands on, each by
// its share. JS twin of cloudLit(): p, s the two textures' texels, 0..1
export const cloudLit = ([x, y, z], p, s) => x * x * (s[0] + Math.sign(x) * (p[1] - 0.5)) + y * y * p[0] + z * z * (z > 0 ? p[2] : s[1]);
// A dull day has no heaps with sky between them but one grey lid over everything, seen from below: rolls of cloud ROLL to a
// layer's height, one side of each a little lighter (the light comes through where the lid is thin: RELIEF of the way), and
// under them torn, darker scud that drifts faster (from SCUD of the finer noise on, LOW solid). The finer noise also tears the rolls' edges, TORN of a layer's unit. deckTone: how light the lid is
// between its darkest and its lightest. JS twin of the shader's; a, b: the noise here and a step toward the sun
export const deckTone = (a, b) => Math.max(0, Math.min(1, 0.5 + 1.3 * (a - 0.5) + (a - b) / SKYC.RELIEF * 0.4));
// veil(p): the noise, 0..1, about a half on average. heapAt(d, cloud, time): where on the strip the sky at d is (a clear evening's heaps are lower and flatter). cloudOver(c, d, ...): the sky's colour c (as displayed) with its clouds over it
export const HEAP_GLSL = `
vec2 heapAt(vec3 d, float cloud, float time) { return vec2(atan(d.x, d.z) * ${f(1 / Math.PI)} + time * ${SKYC.DRIFT.toFixed(6)} + cloud * 3.7, d.y * (1.0 + d.y * d.y * (0.1667 + 0.13 * d.y * d.y)) * ${f(1 / CLOUDP.UP)} * (1.0 + ${f(SKYC.FLAT)} * max(0.5 - cloud, 0.0))); }   // (near enough asin, up to UP)`;
export const CLOUD_SKY_GLSL = `
uniform sampler2D tPuff; uniform sampler2D tSide; uniform sampler2D tVeil; uniform float skyIn;${HEAP_GLSL}
float veil(vec2 p) { return mix(0.5, texture2D(tVeil, p * ${f(1 / CLOUDP.UNITS)}).r, skyIn); }
float cloudLit(vec3 l, vec4 p, vec2 s) { return l.x * l.x * (s.x + sign(l.x) * (p.g - 0.5)) + l.y * l.y * p.r + l.z * l.z * (l.z > 0.0 ? p.b : s.y); }
vec3 deckOver(vec3 d, vec3 sn, vec3 hor, vec3 zen, vec3 az, float s, float time, float murk) {
  vec2 p = d.xz * (${f(SKYC.ROLL)} / (d.y + 0.13)) + vec2(time * 0.0025, time * 0.0012);
  float low = texture2D(tVeil, p * ${f(0.7 / CLOUDP.UNITS)} + vec2(time * 0.0006, 0.31)).g * skyIn, fine = texture2D(tVeil, p * ${f(2.3 / CLOUDP.UNITS)}).g * skyIn;
  p += (vec2(fine, low) - 0.5) * ${f(SKYC.TORN)};
  float a = veil(p), b = veil(p + normalize(sn.xz + 1e-5) * ${f(SKYC.RELIEF)}), tone = clamp(0.5 + 1.3 * (a - 0.5) + (a - b) * ${f(0.4 / SKYC.RELIEF)}, 0.0, 1.0);
  vec3 lid = mix(zen * 0.86, hor * 1.1, tone) * (1.0 + 0.16 * s * s * s * s);
  lid = mix(lid, zen * 0.8, smoothstep(${SKYC.SCUD.map(f).join(', ')}, low * 0.75 + fine * 0.25) * ${f(SKYC.LOW)});
  return mix(lid, hor * 1.07, exp(-max(d.y - 0.05, 0.0) * murk)) * az;   // far off it goes into the murk, as the mountains there do
}
vec3 cloudOver(vec3 c, vec3 d, vec3 sn, vec3 hor, vec3 zen, vec3 az, float cloud, float night, float time) {
  if (d.y <= 0.0 || cloud <= 0.0) return c;
  float s = max(dot(d, sn), 0.0), deck = smoothstep(${SKYC.DECK.map(f).join(', ')}, cloud);
  vec3 grey = deck > 0.0 ? deckOver(d, sn, hor, zen, az, s, time, cloud > 1.0 ? ${f(SKYC.MURK[1])} : ${f(SKYC.MURK[0])}) : c;
  if (deck >= 1.0) return grey;
  vec3 lit = mix(hor * 1.08, skyF[14], 0.55 + 0.45 * s * s * s) * mix(vec3(1.0), az, 0.5);   // clouds away from a low sun: cooler too
  lit *= 1.0 - night * 0.82;                                                         // at night: dark shapes on the stars
  // thin high cloud
  float n = veil(d.xz / (d.y + 0.12) * 0.9 + vec2(time * 0.004, time * 0.002));
  float k = smoothstep(0.58 - cloud * 0.2, 0.88, n) * smoothstep(0.0, 0.1, d.y) * ${f(SKYC.WISP)};
  c = mix(c, mix(lit, lit * 0.74, smoothstep(0.66, 1.0, n)), k * 0.8);
  // the heaps of fair weather
  vec2 uv = heapAt(d, cloud, time);
  if (uv.y < 1.0) {
    vec4 p = texture2D(tPuff, uv);
    if (p.a > 0.004) {
      // closer than the strip was painted: its edges frayed and its billows roughened by the finer noise, which goes along with the cloud
      float fray = (texture2D(tVeil, uv * ${`vec2(${f(SKYC.FRAY * 4)}, ${f(SKYC.FRAY)})`}).g - 0.5) * smoothstep(0.08, 0.3, d.y); p.a = clamp(p.a + fray * ${f(SKYC.TEAR)} * p.a * (1.0 - p.a), 0.0, 1.0);
      vec2 o = normalize(d.xz + 1e-5);
      float sunny = cloudLit(vec3(sn.x * o.y - sn.z * o.x, sn.y, -dot(sn.xz, o)), p, texture2D(tSide, uv).rg) * (1.0 + fray * ${f(SKYC.ROUGH)});
      lit = mix(lit, hor * vec3(1.35, 1.4, 1.45), night);   // by moonlight: a little lighter than the sky behind
      // the sun's light, the blue of the sky above it, and a little that comes up from the ground
      vec3 heap = lit * (1.02 * sunny + pow(s, 24.0) * (1.0 - p.a) * 0.6) + mix(hor, zen, 0.42) * (0.4 + 0.4 * p.r) * (1.0 - 0.5 * night);
      heap = mix(heap, hor * az, 0.75 * exp(-d.y * 9.0));   // the far ones sink into the haze
      c = mix(c, heap, p.a * smoothstep(0.012, 0.07, d.y) * skyIn);
    }
  }
  return mix(c, grey, deck);
}`;
