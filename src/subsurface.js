// Light that goes in and comes out again beside where it went in (subsurface scattering). In skin it is mostly red that gets anywhere: where an arm turns
// away from the sun the light does not stop, it goes over into shade through a warm red. In snow it is blue that gets farthest: drifts have no hard edge
// between light and shade, their shade begins blue, and looked at toward a low sun they are lit from within. (Leaves have their own: TREE_GLOW, src/foliage.js.)
// In the light of the sun only, as a bent cosine for each colour: no pictures, no passes, and it holds on every quality.
import * as THREE from '../vendor/three.module.min.js';
import { SKY_L } from './skylight.js';

// SKIN, SNOW: how far round light gets past a surface's edge to the sun, red, green, blue (as a cosine). Real skin does that over 1 to 3 mm, which on an arm nobody would see:
// this is what it does on a knuckle, all over. WHITE: how pale a surface has to be to be snow while snow lies; THROUGH: what comes through a drift toward you, against the sun, and how narrowly
export const SUBS = { SKIN: [0.3, 0.1, 0.05], SNOW: [0.12, 0.18, 0.26], WHITE: [0.34, 0.6], THROUGH: [0.1, 0.16, 0.24], NARROW: 3 };
// the sun on a surface c (cosine) away from facing it, w: how far it gets round. As much light as before in all, only elsewhere (JS twin)
export const bent = (c, w) => Math.max(0, (c + w) / (1 + w)) ** (1 + 2 * w);
const v3 = (a) => `vec3(${a.map((v) => v.toFixed(4)).join(', ')})`;
export const SUBS_GLSL = `
vec3 bentLight(float c, vec3 w) { return pow(max((c + w) / (1.0 + w), 0.0), 1.0 + 2.0 * w); }
`;
export function installSubsurface(T = THREE) {
  const C = T.ShaderChunk; if (C.lights_pars_begin.includes('bentLight(')) return false;
  const L = C.lights_fragment_begin, from = L.indexOf('directionalLight = directionalLights[ i ];'), at = L.indexOf('RE_Direct( directLight', from); if (from < 0 || at < 0) throw new Error('three lights chunk changed: light under the skin needs a new hook');
  C.lights_pars_begin += SUBS_GLSL;
  C.lights_fragment_begin = L.slice(0, at) + `#ifdef SKIN
			if (skinK > 0.0) { float skC = dot(geometryNormal, directLight.direction); reflectedLight.directDiffuse += skinK * RECIPROCAL_PI * diffuseColor.rgb * directLight.color * (bentLight(skC, ${v3(SUBS.SKIN)}) - max(skC, 0.0)); }
		#elif defined(LAMBERT)
			if (skyL[7].y > 0.0) {
				float snC = dot(geometryNormal, directLight.direction), snK = skyL[7].y * smoothstep(${SUBS.WHITE[0].toFixed(2)}, ${SUBS.WHITE[1].toFixed(2)}, min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b)));
				float thru = max(-dot(geometryViewDir, directLight.direction), 0.0);
				if (snK > 0.0) reflectedLight.directDiffuse += snK * RECIPROCAL_PI * diffuseColor.rgb * directLight.color * (bentLight(snC, ${v3(SUBS.SNOW)}) - max(snC, 0.0) + ${v3(SUBS.THROUGH)} * (${Array(SUBS.NARROW).fill('thru').join(' * ')}));
			}
		#endif
		` + L.slice(at);
  return true;
}
// how much snow lies (0..1), told to every lit material
export const setSnowLight = (k) => { SKY_L[22] = k; };
