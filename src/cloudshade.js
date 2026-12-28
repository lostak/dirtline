// Cloud shadows: soft patches of shade drifting over the mountains with the wind, like the real thing on a
// broken-cloud day. One shared uniform (cloudShadow) dims the sun's direct light in every lit three.js material
// (ground, trees, buildings, roads, rocks, the rider) where a cloud sits overhead; ambient light stays, so the
// shade reads as shade, not darkness. Coverage follows the light preset's cloudiness; none under full overcast
// (the sun is already diffuse) and none on Low quality. cloudShadeAt() is the JS twin of the GLSL, for tests.
import * as THREE from '../vendor/three.module.min.js';

export const CLOUDS = {
  SCALE: 1250,           // m: size of a cloud's shadow, roughly
  WIND: [5.5, 2.2],      // m/s drift (x, z)
  STRENGTH: 0.5,         // share of direct sun a cloud takes away
  EDGE: 0.12,            // softness of the shadow's edge (noise units)
  BASE: 1400, REACH: 8000,   // m: how high over you the clouds hang that throw it (src/cloudmarch.js), and the farthest it falls from under its cloud, by a low sun
};
// x, z offset (m), coverage 0..1, strength 0..1. A Float32Array: three hands it to every material by reference.
export const CLOUD = new Float32Array([0, 0, 0, 0]);
// where the clouds themselves are in that noise, m: the wind's share alone; the shade falls beside them, away from the sun
export const CLOUD_AT = { x: 0, z: 0, edge: 1, sx: 0, sz: 0 };

export const CLOUD_NOISE_GLSL = `
float clHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float clNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(clHash(i), clHash(i + vec2(1.0, 0.0)), f.x), mix(clHash(i + vec2(0.0, 1.0)), clHash(i + vec2(1.0, 1.0)), f.x), f.y); }
float cloudNoise(vec2 q) { q += 0.32 * sin(q.yx * 1.9 + vec2(0.7, 2.1)); return clNoise(q) * 0.6 + clNoise(vec2(q.x * 0.8 - q.y * 0.6, q.x * 0.6 + q.y * 0.8) * 2.3 + 7.1) * 0.4; }   // (bent, and the finer one turned, or both show the grid they are made on)
`;
export const CLOUD_GLSL = `
uniform vec4 cloudShadow;${CLOUD_NOISE_GLSL}
float cloudShade(vec3 wp) {
  if (cloudShadow.w <= 0.0) return 1.0;
  vec2 q = (wp.xz + cloudShadow.xy) / ${CLOUDS.SCALE.toFixed(1)};
  float n = cloudNoise(q);
  return 1.0 - cloudShadow.w * smoothstep(1.0 - cloudShadow.z - ${CLOUDS.EDGE}, 1.0 - cloudShadow.z + ${CLOUDS.EDGE}, n);
}
`;
const HOOK = 'getDirectionalLightInfo( directionalLight, directLight );';

// Patch three's shader chunks and built-in uniforms once (before any material compiles).
export function installCloudShadows(T = THREE) {
  if (T.ShaderChunk.lights_pars_begin.includes('cloudShade(')) return false;
  T.ShaderChunk.lights_pars_begin += CLOUD_GLSL;
  if (!T.ShaderChunk.lights_fragment_begin.includes(HOOK)) throw new Error('three lights chunk changed: cloud shadows need a new hook');
  // the fragment's world position from its view-space position (view matrix is rigid: R^T (p - t))
  T.ShaderChunk.lights_fragment_begin = T.ShaderChunk.lights_fragment_begin.replace(HOOK,
    HOOK + '\n\t\tdirectLight.color *= cloudShade( ( vec4( geometryPosition - viewMatrix[ 3 ].xyz, 0.0 ) * viewMatrix ).xyz );');
  for (const k of ['lambert', 'phong', 'standard', 'physical', 'toon']) if (T.ShaderLib[k]) T.ShaderLib[k].uniforms.cloudShadow = { value: CLOUD };
  return true;
}
installCloudShadows();

// coverage and strength for a preset's cloudiness (0 clear .. 1 overcast)
export function cloudLevels(cloud) {
  const c = Math.max(0, Math.min(1, cloud));
  const fade = c >= 1 ? 0 : 1 - Math.max(0, Math.min(1, (c - 0.8) / 0.2));   // full overcast: no patches, the light is flat
  return { coverage: Math.min(0.7, c * 0.65), strength: CLOUDS.STRENGTH * fade * (c > 0.05 ? 1 : 0) };
}
// how far beside its cloud the shade falls, m, for a sun at dir
export function shadeOff([x, y, z]) { const k = CLOUDS.BASE / Math.max(0.01, y), d = Math.hypot(x, z) * k, m = d > CLOUDS.REACH ? CLOUDS.REACH / d : 1; return [x * k * m, z * k * m]; }
export function setClouds(cloud, on = true, dir = null) {
  const l = cloudLevels(cloud), A = CLOUD_AT; CLOUD[2] = l.coverage; CLOUD[3] = on ? l.strength : 0; CLOUD.cloud = cloud; A.edge = 1 - l.coverage - CLOUDS.EDGE;
  if (dir) { [A.sx, A.sz] = shadeOff(dir); CLOUD[0] = A.x + A.sx; CLOUD[1] = A.z + A.sz; }
}
export function driftClouds(dt) { const A = CLOUD_AT; A.x -= CLOUDS.WIND[0] * dt; A.z -= CLOUDS.WIND[1] * dt; CLOUD[0] = A.x + A.sx; CLOUD[1] = A.z + A.sz; }

// JS twin of the shader's cloudShade (same hash, noise and edge), for tests
const fract = (v) => v - Math.floor(v);
const hash = (x, y) => fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453);
const noise = (x, y) => {
  const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
  return (a + (b - a) * fx) + ((c + (d - c) * fx) - (a + (b - a) * fx)) * fy;
};
const smooth = (e0, e1, v) => { const t = Math.max(0, Math.min(1, (v - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
export function cloudNoise(x, z) {
  const a = x + 0.32 * Math.sin(z * 1.9 + 0.7), b = z + 0.32 * Math.sin(x * 1.9 + 2.1); return noise(a, b) * 0.6 + noise((a * 0.8 - b * 0.6) * 2.3 + 7.1, (a * 0.6 + b * 0.8) * 2.3 + 7.1) * 0.4;
}
export function cloudShadeAt(x, z, C = CLOUD) {
  if (C[3] <= 0) return 1;
  const n = cloudNoise((x + C[0]) / CLOUDS.SCALE, (z + C[1]) / CLOUDS.SCALE);
  return 1 - C[3] * smooth(1 - C[2] - CLOUDS.EDGE, 1 - C[2] + CLOUDS.EDGE, n);
}
