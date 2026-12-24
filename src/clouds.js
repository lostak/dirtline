// The sky's clouds: the painted strip and veil (src/cloudpaint.js) as textures, and how the sky's shader wears them. A
// look-up or two a pixel; the noise worked out for every pixel of the sky, as it was, cost several times that.
import * as THREE from '../vendor/three.module.min.js';
import { CLOUDP } from './cloudpaint.js';

const tile = (px, w, h, format, wrapT, mips) => {
  const t = new THREE.DataTexture(px, w, h, format); t.wrapS = THREE.RepeatWrapping; t.wrapT = wrapT; t.magFilter = THREE.LinearFilter; t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.generateMipmaps = mips; t.colorSpace = THREE.NoColorSpace; t.unpackAlignment = 1; t.needsUpdate = true; return t;
};
// (an even veil and no heaps until the tile worker has painted them; then they come in over FADE seconds)
export const SKYC = { FADE: 2.5, DRIFT: 0.0004, PUFF: 0.96, WISP: 0.4, DECK: [0.6, 0.95] };
export const CLOUD_U = { tPuff: { value: tile(new Uint8Array([128, 128, 255, 0]), 1, 1, THREE.RGBAFormat, THREE.ClampToEdgeWrapping, false) }, tVeil: { value: tile(new Uint8Array([128, 128]), 1, 1, THREE.RGFormat, THREE.RepeatWrapping, true) }, skyIn: { value: 0 } };
let asked = false, since = 0;
export function growClouds(loader) {
  if (asked) return; asked = true;
  loader.request({ kind: 'clouds', urgent: true }).then((r) => {
    if (!r.ok) { asked = false; return; }
    CLOUD_U.tPuff.value = tile(r.px, CLOUDP.W, CLOUDP.H, THREE.RGBAFormat, THREE.ClampToEdgeWrapping, false);
    CLOUD_U.tVeil.value = tile(r.veil, CLOUDP.VEIL, CLOUDP.VEIL, THREE.RGFormat, THREE.RepeatWrapping, true); since = performance.now();
  });
}
export function fadeClouds(now = performance.now()) { if (since && CLOUD_U.skyIn.value < 1) CLOUD_U.skyIn.value = Math.min(1, (now - since) / (SKYC.FADE * 1000)); }
const f = (v) => v.toFixed(4);
// How often the noise goes round the sky: a whole number, and always read sharp, or there is a cut through the clouds due
// south, where the angle jumps by a full turn.
export const VEIL_ROUND = 10;
// veil(p): the noise, 0..1, about a half on average. cloudOver(c, d, ...): the sky's colour c (as displayed) with its clouds over it
export const CLOUD_SKY_GLSL = `
uniform sampler2D tPuff; uniform sampler2D tVeil; uniform float skyIn;
float veil(vec2 p) { return mix(0.5, texture2D(tVeil, p * ${f(1 / CLOUDP.UNITS)}).r, skyIn); }
vec3 cloudOver(vec3 c, vec3 d, vec3 sn, vec3 hor, vec3 zen, vec3 az, float cloud, float night, float time) {
  if (d.y <= 0.0 || cloud <= 0.0) return c;
  float s = max(dot(d, sn), 0.0), deck = smoothstep(${SKYC.DECK.map(f).join(', ')}, cloud);
  vec3 lit = mix(hor * 1.08, vec3(1.0, 0.96, 0.9), 0.55 + 0.45 * s * s * s) * az;   // clouds away from a low sun: cooler too
  lit *= 1.0 - night * 0.82;                                                         // at night: dark shapes on the stars
  // thin high cloud; all over and thick on a dull day
  float n = veil(d.xz / (d.y + 0.12) * 0.9 + vec2(time * 0.004, time * 0.002));
  float k = smoothstep(0.58 - cloud * 0.2, 0.88, n) * smoothstep(0.0, 0.1, d.y) * mix(${f(SKYC.WISP)}, 1.0, deck);
  c = mix(c, mix(lit, lit * 0.74, smoothstep(0.66, 1.0, n)), k * 0.8);
  // the heaps of fair weather
  vec2 uv = vec2(atan(d.x, d.z) * ${f(1 / Math.PI)} + time * ${SKYC.DRIFT.toFixed(6)} + cloud * 3.7, d.y * (1.0 + d.y * d.y * (0.1667 + 0.13 * d.y * d.y)) * ${f(1 / CLOUDP.UP)});   // (near enough asin, up to UP)
  if (uv.y < 1.0 && deck < 1.0) {
    // (its outline and folds wander with the veil, or it would be made of circles)
    vec2 fb = textureLod(tVeil, uv * vec2(${f(VEIL_ROUND / 2)}, ${f(VEIL_ROUND * CLOUDP.H / CLOUDP.W / 2)}), 0.0).rg - 0.5; float fray = fb.x, bend = fb.y;
    vec4 p = texture2D(tPuff, uv + vec2((fray + bend) * 0.006, (fray - bend) * 0.024));
    if (p.a > 0.02) {
      float a = smoothstep(0.12, 0.75, p.a + (fray + bend) * 0.7) * smoothstep(0.012, 0.07, d.y) * (1.0 - deck) * skyIn;
      // lit where the billow faces the sun, seen from here: right, up, and toward us
      vec3 r = vec3(d.z, 0.0, -d.x) / max(length(d.xz), 1e-4), nm = vec3(p.rg * 2.0 - 1.0 + vec2(fray, bend) * 0.9, 0.55); nm = normalize(nm);
      float sunny = dot(nm, vec3(dot(sn, r), dot(sn, cross(d, r)), -dot(sn, d))) * 0.5 + 0.5;
      float day = smoothstep(0.1, 0.8, sunny) * (0.3 + 0.7 * p.b) + 0.45 * p.b;
      lit = mix(lit, hor * vec3(1.35, 1.4, 1.45), night);   // by moonlight: a little lighter than the sky behind
      vec3 shade = mix(lit, mix(hor, zen, 0.4), 0.55) * mix(0.74, 0.9, p.b) * mix(vec3(1.0), az, 0.5);
      vec3 puff = mix(shade, lit * 1.06, clamp(day, 0.0, 1.0)) + lit * pow(s, 24.0) * (1.0 - p.a) * 0.5;   // (a bright rim round the sun)
      puff = mix(puff, hor * az, 0.75 * exp(-d.y * 9.0));   // the far ones sink into the haze
      c = mix(c, puff, a * ${f(SKYC.PUFF)});
    }
  }
  return c;
}`;
