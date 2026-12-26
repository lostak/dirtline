// Soft shadows. The sun is not a point but a disc half a degree wide, so a shadow is sharp where a thing stands on the ground and its edge
// widens with the way the light still had to go past it: the wheels' shadow is crisp, the helmet's soft, and a rider in the air has a pale wide one.
// Here for the shadow map (High) and for the riders' own shadow (src/castshade.js, every quality); trees' and houses' shadows widen in their own shaders.
import * as THREE from '../vendor/three.module.min.js';

// WIDE: m of edge (to one side) per m of way, twice the sun's own 0.0047, or on a phone nobody sees it; SHARPEST, MOST: m, the narrowest and widest edge;
// STEEP: m of depth per m across, the most a surface is taken to fall away from the sun;
// STEPS: m of way the shadow map is asked about (it only answers "is there something nearer than that?")
export const SOFT = { WIDE: 0.009, SHARPEST: 0.022, MOST: 0.13, STEPS: [1.2, 4, 10], LOOK: 0.12, BOX: 28, DEEP: 199, TAPS: 8, STEEP: 12 };
export const edgeOf = (way) => Math.min(SOFT.MOST, SOFT.SHARPEST + SOFT.WIDE * 2 * Math.max(0, way));
// places spread evenly over a disc
export const DISC = Array.from({ length: SOFT.TAPS }, (_, i) => { const d = Math.sqrt((i + 0.5) / SOFT.TAPS), t = i * 2.39996; return [d * Math.cos(t), d * Math.sin(t)]; });
const f = (v) => v.toFixed(5), [A, B, C] = SOFT.STEPS;
// what a shadow map's answers make of the way (a, b, c: how much of the light is still stopped by things farther off than each step)
export const wayFrom = (a, b, c) => 0.2 + a * (A * 1.4 - 0.2) + b * (B * 1.3 - A * 1.4) + c * (C * 1.2 - B * 1.3);
const W = [wayFrom(0, 0, 0), wayFrom(1, 0, 0) - wayFrom(0, 0, 0), wayFrom(0, 1, 0) - wayFrom(0, 0, 0), wayFrom(0, 0, 1) - wayFrom(0, 0, 0)];
// the sun's box is BOX m wide and DEEP m deep (src/scene.js)
export const SOFT_GLSL = `
float softShadow(sampler2DShadow map, float intensity, float bias, vec4 at) {
  vec3 p = at.xyz / at.w; p.z += bias; vec2 rim = abs(p.xy - 0.5); float edge = max(rim.x, rim.y);
  // how the surface itself falls away over the map: a place beside this one is asked about at the depth the surface has there. Asked at this
  // one's depth, a roof in low light lay in the shade of its own boards
  vec3 px = dFdx(p), py = dFdy(p); if (edge >= 0.5 || p.z > 1.0) return 1.0;
  float det = px.x * py.y - px.y * py.x; vec2 fall = abs(det) < 1e-12 ? vec2(0.0) : vec2(px.z * py.y - py.z * px.y, py.z * px.x - px.z * py.x) / det; fall *= min(1.0, ${f(SOFT.STEEP * SOFT.BOX / SOFT.DEEP)} / max(length(fall), 1e-6));
  const vec2 o = vec2(${f(SOFT.LOOK / SOFT.BOX * 0.8)}, ${f(SOFT.LOOK / SOFT.BOX * 0.6)});
  float lie = dot(fall, o);
  // how far off is what stands in the light? Asked once to each side for things more than so many metres nearer the sun
  float a = 1.0 - 0.5 * (texture(map, vec3(p.xy + o, p.z + lie - ${f(A / SOFT.DEEP)})) + texture(map, vec3(p.xy - o, p.z - lie - ${f(A / SOFT.DEEP)}))), b = 0.0, c = 0.0;
  if (a > 0.0) { b = 1.0 - texture(map, vec3(p.xy + o, p.z + lie - ${f(B / SOFT.DEEP)})); c = 1.0 - texture(map, vec3(p.xy - o, p.z - lie - ${f(C / SOFT.DEEP)})); }
  float way = ${f(W[0])} + a * ${f(W[1])} + b * ${f(W[2])} + c * ${f(W[3])}, r = min(${f(SOFT.MOST / SOFT.BOX)}, ${f(SOFT.SHARPEST / SOFT.BOX)} + ${f(2 * SOFT.WIDE / SOFT.BOX)} * way), sum = 0.0;
  // (always the same places: turned from pixel to pixel, as three does, a wide edge is a grain of dots)
${DISC.map(([x, y]) => `  sum += texture(map, vec3(p.xy + r * vec2(${f(x)}, ${f(y)}), p.z + r * dot(fall, vec2(${f(x)}, ${f(y)}))));`).join('\n')}
  return mix(1.0, sum * ${f(1 / SOFT.TAPS)}, intensity);
}
`;
export function installSoftShadow(T = THREE) {
  const S = T.ShaderChunk; if (S.shadowmap_pars_fragment.includes('softShadow(')) return false;
  const call = /getShadow\( directionalShadowMap\[ i \], directionalLightShadow\.shadowMapSize, directionalLightShadow\.shadowIntensity, directionalLightShadow\.shadowBias, directionalLightShadow\.shadowRadius, vDirectionalShadowCoord\[ i \] \)/;
  if (!call.test(S.lights_fragment_begin) ) throw new Error('three shadow chunk changed: soft shadows need a new hook');
  S.shadowmap_pars_fragment += `\n#if defined(USE_SHADOWMAP) && defined(SHADOWMAP_TYPE_PCF) && !defined(USE_REVERSED_DEPTH_BUFFER)\n#define SOFT_SHADOW\n${SOFT_GLSL}#endif\n`;
  // (the garage has a sun and a box of its own: there the plain way, told by the map's size on the ground, shadowRadius 1)
  S.lights_fragment_begin = S.lights_fragment_begin.replace(call, (m) => `softOr( ${m.slice(11, -2)} )`);
  S.shadowmap_pars_fragment += `
#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
#ifdef SOFT_SHADOW
float softOr(sampler2DShadow map, vec2 size, float intensity, float bias, float radius, vec4 at) { return radius > 1.5 ? softShadow(map, intensity, bias, at) : getShadow(map, size, intensity, bias, radius, at); }
#else
#define softOr getShadow
#endif
#endif
`;
  return true;
}
// a rider's picture (src/castshade.js), read over the edge's width: map, the middle of its cell, where in it (-1..1), r: the edge in the same measure, cells a side
export const PICTURE_GLSL = `
float softPicture(sampler2D map, vec2 cell, vec2 at, float r, float side) {
  float sum = 0.0;
${DISC.map(([x, y]) => `  sum += texture2D(map, (cell + clamp(at + r * vec2(${f(x)}, ${f(y)}), -0.985, 0.985) * 0.5 + 0.5) / side).r;`).join('\n')}
  return sum * ${f(1 / SOFT.TAPS)};
}
`;
