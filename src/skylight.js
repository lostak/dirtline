// Light from the sky as it is (image based lighting, the image being the sky of src/sky.js itself). A wall that faces the sunset is lit warm
// and one turned away from it blue; one that sees the pale horizon gets more than half of what lies flat. The sky's light on a surface is
// worked out from the whole of it, half the sky and half the land, and fitted with six numbers a colour, by how far the surface turns up and how far to the sun's side: a shader
// multiplies the plain sky light (three's HemisphereLight) by that, and flat ground keeps exactly the light it had.
// What shines (bikes, helmets) mirrors the same sky's formula, sharper the smoother it is. No pictures, so nothing to bake or to look up, and it
// follows the sky as that changes. The fit is pure; only installSkyLight touches three.js.
import * as THREE from '../vendor/three.module.min.js';
import { SKY_F, SKY_GLSL } from './sky.js';

export const SKYLIGHT = { WHITE: 0.55, LAND: 1, MOST: 2.2, EVERY: 0.2, DIRS: [8, 12], NORMALS: [9, 8], SHARP: [0.08, 0.75], RIM: 0.04 };   // WHITE: how white clouds make the light where they cover all; LAND: how much of the land's light; MOST: the most a side gets against the plain light; EVERY: s between two fits; SHARP: roughness from where the mirrored sky blurs to where it is only light; RIM: the horizon's softness in a mirror
// 6 x rgb (the fit less 1), then the sun's side as the camera sees it, then x: how bright the mirrored sky is (0: nothing mirrors)
export const SKY_L = new Float32Array(24);
const PI = Math.PI, [NE, NA] = SKYLIGHT.DIRS, [NU, NS] = SKYLIGHT.NORMALS, dirs = [], normals = [];
// up and to the sun's side, half round (the other half is the same)
for (let i = 0; i < NE; i++) for (let j = 0; j < NA; j++) { const y = (i + 0.5) / NE, a = (j + 0.5) / NA * PI, r = Math.sqrt(1 - y * y); dirs.push([r * Math.cos(a), y, r * Math.sin(a)]); }
for (let i = 0; i < NU; i++) for (let j = 0; j < NS; j++) { const y = -1 + 2 * (i + 0.5) / NU, a = (j + 0.5) / NS * PI, r = Math.sqrt(1 - y * y); normals.push([r * Math.cos(a), y, r * Math.sin(a)]); }
normals.push([0, 1, 0]);
const forms = ([q, y]) => [1, y, q, y * y, y * q, q * q], OVER = 2 * PI / (NE * NA * 2);
// how much of each direction's light falls on each surface; the land below fills what the sky does not
const falls = normals.map((n) => dirs.map((d) => { const a = n[0] * d[0] + n[1] * d[1], b = n[2] * d[2]; return (Math.max(0, a + b) + Math.max(0, a - b)) * OVER; }));
// least squares: the same for every sky, so it is turned round once
const turn = (() => {
  const P = normals.map(forms), w = normals.map((n, i) => (i === normals.length - 1 ? 60 : 1)), N = 6, A = Array.from({ length: N }, (_, r) => Array.from({ length: 2 * N }, (_, c) => (c < N ? P.reduce((s, p, i) => s + w[i] * p[r] * p[c], 0) : +(c - N === r))));
  for (let i = 0; i < N; i++) { let p = i; for (let r = i; r < N; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r; [A[i], A[p]] = [A[p], A[i]]; const d = A[i][i]; for (let c = 0; c < 2 * N; c++) A[i][c] /= d; for (let r = 0; r < N; r++) if (r !== i) { const f = A[r][i]; for (let c = 0; c < 2 * N; c++) A[r][c] -= f * A[i][c]; } }
  return Array.from({ length: N }, (_, r) => P.map((p, i) => w[i] * p.reduce((s, v, c) => s + A[r][N + c] * v, 0)));
})();
// the light on a surface that faces n (to the sun's side, up, across), as a share of what falls on flat ground. F: the sky's formula, sun: its side is x; cloud: 0..1;
// land: the ground's light against the sky's (rgb)
export function lightOn(sky, land, n) { let c = [0, 0, 0]; dirs.forEach((d, i) => { const a = n[0] * d[0] + n[1] * d[1], b = n[2] * d[2], w = (Math.max(0, a + b) + Math.max(0, a - b)) * OVER; for (let k = 0; k < 3; k++) c[k] += w * sky[i][k]; }); const flat = fallOnFlat(sky); return c.map((v, k) => v / flat[k] + land[k] * (1 - n[1]) / 2); }
const fallOnFlat = (sky) => { const c = [0, 0, 0], w = falls[falls.length - 1]; sky.forEach((s, i) => { for (let k = 0; k < 3; k++) c[k] += w[i] * s[k]; }); return c; };
// the sky's light in the directions it is summed over, linear, clouds and all
export function skyLit(F, cloud) {
  const white = SKYLIGHT.WHITE * cloud, out = dirs.map(([q, y]) => { const u = y ** 0.55, w = (1 - u) ** 4, c = [0, 0, 0]; for (let k = 0; k < 3; k++) { const at = (i) => F[i * 3 + k]; c[k] = Math.max(0, at(0) + w * at(9) + u * (at(3) + u * at(6)) + q * (at(1) + w * at(10) + u * (at(4) + u * at(7)) + q * (at(2) + w * at(11) + u * (at(5) + u * at(8))))) ** 2.2; } return c; });
  const mean = out.reduce((s, c) => s + 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2], 0) / out.length; return out.map((c) => c.map((v) => v + (mean - v) * white));
}
// F: SKY_F; sky, ground: the plain light's two colours (linear); share: how much of it to take (how clear the sky is). Writes the six fits into out
export function fitLight(F, sky, ground, cloud, share, out = SKY_L) {
  const lit = share > 0 ? skyLit(F, cloud) : null, flat = lit && fallOnFlat(lit), land = ground.map((g, k) => SKYLIGHT.LAND * g / Math.max(1e-4, sky[k]));
  for (let k = 0; k < 3; k++) {
    const want = share > 0 ? normals.map((n, i) => { let e = 0; const w = falls[i]; for (let d = 0; d < w.length; d++) e += w[d] * lit[d][k]; const up = (1 + n[1]) / 2, plain = land[k] * (1 - up) + up; return Math.min(SKYLIGHT.MOST, (e / flat[k] + land[k] * (1 - up)) / plain) - 1; }) : null;
    for (let r = 0; r < 6; r++) { let v = 0; if (want) for (let i = 0; i < want.length; i++) v += turn[r][i] * want[i]; out[r * 3 + k] = v * share; }
  }
  return out;
}
export const lightAt = (L, q, y) => { const p = forms([q, y]); return [0, 1, 2].map((k) => Math.max(0, 1 + p.reduce((s, v, r) => s + v * L[r * 3 + k], 0))); };

// indoors (src/garage.js) none of this holds: indoors(scene) puts it aside while that scene is drawn
export function indoors(scene) { const kept = new Float32Array(SKY_L.length); scene.onBeforeRender = () => { kept.set(SKY_L); SKY_L.fill(0); }; scene.onAfterRender = () => { SKY_L.set(kept); }; }

// where the camera looks: the sun's side as it sees it (m: its inverse matrix's numbers)
export function aim(m) { const x = SKY_F[36], z = SKY_F[37]; SKY_L[18] = m[0] * x + m[8] * z; SKY_L[19] = m[1] * x + m[9] * z; SKY_L[20] = m[2] * x + m[10] * z; }

const f = (v) => v.toFixed(3), [S0, S1] = SKYLIGHT.SHARP;
export const SKYLIGHT_GLSL = `
uniform vec3 skyL[8];
#ifdef STANDARD
${SKY_GLSL}
#endif
`;
// what a surface mirrors: the sky's own formula where the ray goes up, the land's light where it goes down
const MIRROR_GLSL = `
#if defined(STANDARD) && NUM_HEMI_LIGHTS > 0
vec3 skyMirror(vec3 n, vec3 v, float rough) {
  vec3 r = normalize(mix(reflect(-v, n), n, rough * rough)); float y = dot(r, hemisphereLights[0].direction), q = dot(r, skyL[6]), soft = ${f(SKYLIGHT.RIM)} + rough;
  vec3 lit = getHemisphereLightIrradiance(hemisphereLights[0], r) * RECIPROCAL_PI, land = hemisphereLights[0].groundColor * RECIPROCAL_PI;
  vec3 c = pow(skyClear(vec3(q * skyF[12].x, max(y, 0.0), q * skyF[12].y)), vec3(2.2)) * skyL[7].x;
  return mix(mix(land, c, smoothstep(-soft, soft, y)), lit, smoothstep(${f(S0)}, ${f(S1)}, rough));
}
#endif
`;
export function installSkyLight(T = THREE) {
  const C = T.ShaderChunk; if (C.lights_pars_begin.includes('skyL[')) return false;
  const lit = /(vec3 irradiance = mix\( hemiLight\.groundColor, hemiLight\.skyColor, hemiDiffuseWeight \);)/, maps = '#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )';
  if (!lit.test(C.lights_pars_begin) || !C.lights_fragment_maps.includes(maps)) throw new Error('three lights chunk changed: the light from the sky needs a new hook');
  C.lights_pars_begin = SKYLIGHT_GLSL + C.lights_pars_begin.replace(lit, `$1
		float toSun = dot( normal, skyL[ 6 ] );
		irradiance *= max( 1.0 + skyL[ 0 ] + dotNL * ( skyL[ 1 ] + dotNL * skyL[ 3 ] ) + toSun * ( skyL[ 2 ] + dotNL * skyL[ 4 ] + toSun * skyL[ 5 ] ), 0.0 );`) + MIRROR_GLSL;
  C.lights_fragment_maps = C.lights_fragment_maps.replace(maps, `#if defined(STANDARD) && defined(RE_IndirectSpecular) && !defined(USE_ENVMAP) && NUM_HEMI_LIGHTS > 0
	if (skyL[7].x > 0.0) radiance += skyMirror(geometryNormal, geometryViewDir, material.roughness) * treeSS.y;
#endif
${maps}`);
  for (const k of ['lambert', 'phong', 'standard', 'physical', 'toon']) { T.ShaderLib[k].uniforms.skyL = { value: SKY_L }; T.ShaderLib[k].uniforms.skyF ||= { value: SKY_F }; }
  return true;
}
