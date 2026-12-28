// What things are made of (physically based materials). Land, trails, rock, bark, planks, tarmac, paint and steel were all lit as if of chalk:
// the same from every side. Every surface has a roughness and mirrors a little of what is before it, more the flatter you look along it
// (Fresnel), and what it mirrors it does not also scatter. So the low sun lies on worn dirt and on planks, slabs of rock flash as you pass
// them, wet or painted things shine and steel is steel. The sun's shine is the same formula the bikes have (GGX, Smith's shadowing, Schlick's
// Fresnel); the sky's is the light from where the surface looks (src/skylight.js), so no picture is looked up and nothing is downloaded.
// It goes into three's Lambert light, so a material that says nothing stays as it was. shine(), skyShine() are the shader's JS twins, for tests.
import * as THREE from '../vendor/three.module.min.js';

// R: roughness, 0 a mirror .. 1 chalk. F: what it mirrors looked at straight (0.04: all that is no metal). M: how much of it is metal (that mirrors in
// its own colour and scatters nothing). V: how much the roughness follows its paint: pale grain, worn stone and dust lie proud and are rubbed smoother. K: how open it lies to the sky
// (grit, crumbs and leaves hide most of what they would mirror; of the sun's shine, which comes from one side, its square root gets out). A leaf's wax is smooth (0.4), but a dot of a tree holds leaves that lie every way: as rough as that
export const MATTER = {
  soil: { R: 0.9, F: 0.03, M: 0, V: 0.12, K: 0.2 },
  rock: { R: 0.66, F: 0.04, M: 0, V: 0.3, K: 0.5 },
  bark: { R: 0.82, F: 0.035, M: 0, V: 0.15, K: 0.2 },
  wood: { R: 0.62, F: 0.04, M: 0, V: 0.25, K: 0.5 },
  asphalt: { R: 0.8, F: 0.04, M: 0, V: 0.1, K: 0.6 },
  wall: { R: 0.85, F: 0.035, M: 0, V: 0.1, K: 0.3 },
  tile: { R: 0.6, F: 0.04, M: 0, V: 0.2, K: 0.5 },
  paint: { R: 0.38, F: 0.045, M: 0, V: 0.1, K: 0.8 },
  steel: { R: 0.36, F: 0.5, M: 0.85, V: 0.15, K: 1 },
  snow: { R: 0.72, F: 0.02, M: 0, V: 0, K: 0.4 },
  leaf: { R: 0.78, F: 0.04, M: 0, V: 0.1, K: 0.12 },
  needle: { R: 0.82, F: 0.035, M: 0, V: 0.1, K: 0.06 },
};
// LEAST: no smoother than this (a spark smaller than a dot would flicker); WET: what rain makes of the roughness; REACH: m, over which it fades out: past
// that a dot holds so many surfaces that they are chalk again; GREY: the paint's middle, for V
export const SHINE = { LEAST: 0.16, WET: 0.55, REACH: [140, 260], GREY: 0.18, WORN: 0.24, SAND: 0.12 };   // WORN: how much smoother earth is where the tyres pack it; SAND: how much rougher sandstone is than granite
// what a surface that takes on the rain is made of, unless it says otherwise
export const BY_WET = { soil: 'soil', rock: 'rock', wood: 'wood', asphalt: 'asphalt', roof: 'paint', wall: 'wall' };

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), sat = (v) => clamp(v, 0, 1);
const schlick = (F, vh) => F + (1 - F) * (1 - vh) ** 5;
/** The roughness of a surface whose paint is lum bright (linear); wet: 0..1 */
export const roughOf = (kind, lum = SHINE.GREY, wet = 0) => { const m = MATTER[kind]; return clamp((m.R - m.V * (lum - SHINE.GREY) / (lum + SHINE.GREY)) * (1 - (1 - SHINE.WET) * wet), SHINE.LEAST, 1); };
/** What of a light goes to the eye off the smooth of it, per steradian (GGX, times nothing: the light's own cosine comes on top). R roughness, F mirrored head on; cosines: nl, nv, nh, vh */
export function shine(R, F, nl, nv, nh, vh) {
  const a = R * R, a2 = a * a, d = nh * nh * (a2 - 1) + 1, D = a2 / (Math.PI * d * d);
  return D * 0.5 / Math.max(1e-6, nl * Math.sqrt(a2 + (1 - a2) * nv * nv) + nv * Math.sqrt(a2 + (1 - a2) * nl * nl)) * schlick(F, vh);
}
/** What of the sky's light goes to the eye, by roughness and the cosine of the view: [share of F, added] (Karis' fit, as three's own table) */
export function skyShine(R, nv) { const x = 1 - R, a = Math.min(x * x, 2 ** (-9.28 * nv)) * x + 0.0425 - 0.0275 * R; return [1.04 - 0.572 * R - 1.04 * a, 0.022 * R - 0.04 + 1.04 * a]; }

const f = (v) => v.toFixed(4), one = Object.fromEntries(Object.entries(SHINE).map(([k, v]) => [k, Array.isArray(v) ? v.map(f).join(', ') : f(v)]));
export const MATTER_GLSL = `
// roughness (0: chalk, as before), what is mirrored head on, how much metal, how open to the sky. A material sets them before its lights
float matR = 0.0, matF = 0.04, matM = 0.0, matK = 1.0, matG = 1.0;   // (matG: how much of the sun's shine gets out between the grit)
void matter(vec4 is, float v, vec3 paint) { float l = dot(paint, vec3(0.2126, 0.7152, 0.0722)); matR = is.x - v * (l - ${one.GREY}) / (l + ${one.GREY}); matF = is.y; matM = is.z; matK = is.w; matG = sqrt(is.w); }
void matterTo(vec4 is, float k) { matR = mix(matR, is.x, k); matF = mix(matF, is.y, k); matM = mix(matM, is.z, k); matK = mix(matK, is.w, k); matG = mix(matG, sqrt(is.w), k); }
float matRock = 0.0, matWorn = 0.0;   // what the ground's own code found: bare rock, and earth packed smooth by tyres
`;
const DIRECT = `
	float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
	vec3 irradiance = dotNL * directLight.color;
	if ( matR > 0.0 && dotNL > 0.0 ) {
		vec3 halfV = normalize( directLight.direction + geometryViewDir ); float nv = max( dot( geometryNormal, geometryViewDir ), 0.02 ), nh = saturate( dot( geometryNormal, halfV ) ), vh = saturate( dot( geometryViewDir, halfV ) );
		float a = matR * matR, a2 = a * a, d = nh * nh * ( a2 - 1.0 ) + 1.0, s = 1.0 - vh, s2 = s * s, fres = s2 * s2 * s;
		vec3 F = mix( vec3( matF ), material.diffuseColor, matM ); F += ( 1.0 - F ) * fres;
		reflectedLight.directDiffuse += irradiance * ( BRDF_Lambert( material.diffuseColor ) * ( 1.0 - matM ) * ( 1.0 - F ) + F * ( matShow * matG * a2 / ( PI * d * d ) * 0.5 / ( dotNL * sqrt( a2 + ( 1.0 - a2 ) * nv * nv ) + nv * sqrt( a2 + ( 1.0 - a2 ) * dotNL * dotNL ) ) ) );
		return;
	}
`;
const AROUND = `
	#if NUM_HEMI_LIGHTS > 0
	if ( matR > 0.0 ) {
		float nv = saturate( dot( geometryNormal, geometryViewDir ) ), x = 1.0 - matR, a = min( x * x, exp2( -9.28 * nv ) ) * x + 0.0425 - 0.0275 * matR;
		vec3 F = mix( vec3( matF ), material.diffuseColor, matM ) * ( 1.04 - 0.572 * matR - 1.04 * a ) + ( 0.022 * matR - 0.04 + 1.04 * a ); F *= matShow * matK;
		vec3 seen = getHemisphereLightIrradiance( hemisphereLights[ 0 ], normalize( mix( reflect( - geometryViewDir, geometryNormal ), geometryNormal, matR * matR ) ) ) * treeSS_y;
		reflectedLight.indirectDiffuse += RECIPROCAL_PI * ( irradiance * material.diffuseColor * ( 1.0 - matM * matShow ) * ( 1.0 - F ) + seen * F );
		return;
	}
	#endif
`;
/** Puts what a surface mirrors into three's Lambert light (once, before any material is compiled; after the tree shade, whose sky share it reads) */
export function installMatter(T = THREE) {
  const C = T.ShaderChunk, k = 'lights_lambert_pars_fragment'; if (C[k].includes('matR')) return false;
  const direct = '\n\tfloat dotNL = saturate( dot( geometryNormal, directLight.direction ) );\n\tvec3 irradiance = dotNL * directLight.color;\n', around = /(void RE_IndirectDiffuse_Lambert\([^{]*\{)/;
  if (!C[k].includes(direct) || !around.test(C[k]) || !C.lights_fragment_begin.includes('vec2 treeSS')) throw new Error('three lambert chunk changed: src/matter.js needs new hooks');
  C[k] = MATTER_GLSL + 'float matShow = 1.0, treeSS_y = 1.0;\n' + C[k].replace(direct, DIRECT).replace(around, (m) => m + AROUND);
  // (how rough a dot is, once the bends inside it are counted; and none far off)
  C.lights_lambert_fragment += `
if ( matR > 0.0 ) {
	float matD = length( vViewPosition ); matShow = 1.0 - smoothstep( ${one.REACH}, matD );
	if ( matShow > 0.0 ) { vec3 bend = fwidth( normal ); matR = sqrt( sqrt( min( 1.0, pow2( pow2( clamp( matR, ${one.LEAST}, 1.0 ) ) ) + min( 0.18, 0.25 * dot( bend, bend ) ) ) ) ); } else matR = 0.0;
}`;
  C.lights_fragment_begin = C.lights_fragment_begin.replace(/(vec2 treeSS = treeShade\([^;]*;)/, '$1\n#ifdef LAMBERT\n\ttreeSS_y = treeSS.y;\n#endif');
  return true;
}
const four = (m) => `vec4(${f(m.R)}, ${f(m.F)}, ${f(m.M)}, ${f(m.K)})`;
/** GLSL: k (an expression, 0..1) of it is of something else */
export const partOf = (kind, k) => `matterTo(${four(MATTER[kind])}, ${k});`;
/** GLSL that says what a surface is made of; paint: its colour */
export const isMatter = (kind, paint = 'diffuseColor.rgb') => { if (!kind) return ''; const m = MATTER[kind]; return `matter(${four(m)}, ${f(m.V)}, ${paint});`; };
// where a material's own code says it: after its paint and its bumps, before its lights
export const MATTER_AT = '#include <lights_lambert_fragment>', AT = MATTER_AT;
// the pieces of a mixed lot that know they are wood, bark or stone (src/woodgrain.js) are not painted ones
export const GRAINED = ` if (vGrain.w > 0.5) { ${partOf('wood', '1.0')} if (vGrain.w > 2.5) ${partOf('bark', '1.0')} if (vGrain.w > 3.5) ${partOf('wall', '1.0')} }`;
/** What a whole material is made of. more: GLSL after that, where parts of it are of something else. In the rain it is smoother, and what the water mirrors is src/rain.js's */
export function matterAs(m, kind, more = '') {
  const was = m.onBeforeCompile, key = m.customProgramCacheKey, own = key && key !== THREE.Material.prototype.customProgramCacheKey ? key.call(m) : was ? was.toString() : '', wet = !!m.userData.wet;
  m.onBeforeCompile = (sh, r) => {
    if (was) was.call(m, sh, r);
    sh.fragmentShader = sh.fragmentShader.replace(AT, `${isMatter(kind)}${sh.fragmentShader.includes('varying vec4 vGrain') ? GRAINED : ''}${more}${wet ? WETTED : ''}\n${AT}`);
  };
  m.customProgramCacheKey = () => `${own}|of-${kind}${more}`; m.userData.matter = kind; return m;
}
// (and what is white while snow lies is snow)
export const WETTED = `\nif (wetP.w > 0.0) { ${partOf('snow', `wetP.w * smoothstep(0.34, 0.6, min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b)))`)} }\nmatR *= 1.0 - ${f(1 - SHINE.WET)} * wetP.x; matK *= 1.0 - wetP.x;`;
/** The ground, a trail and a jump: earth, rock where src/slab.js and src/cliff.js laid it bare, smooth where it is ridden */
export const EARTH = `${partOf('rock', 'matRock')} matR += ${f(SHINE.SAND)} * matRock * (1.0 - slabK.y); matR -= ${f(SHINE.WORN)} * matWorn * (1.0 - matRock);`;
/** Leaves, needles and bark (src/foliage.js): what a leaf's wax sends back is white, whatever its colour; twigs in winter are bark */
export const FOLIAGE = (needly) => `if (leafy > 0.5) { ${isMatter('leaf')} if (${needly}) ${partOf('needle', '1.0')} } else { ${isMatter('bark')} } ${partOf('snow', 'smoothstep(0.42, 0.95, vSnow)')}`;
