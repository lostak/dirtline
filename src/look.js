// The picture's look, one for every quality: how scene light becomes the colours on the screen. A grade (a little more colour, cool
// shadows and warm light, a gentle S-curve), then the film's tone curve at the light's exposure. Medium and High do it once for the whole
// frame, in the pass after the scene (src/post.js). Low has no such pass and draws straight to the screen, so there every material does
// it, and the sky, which is made up in display colour, is taken through the same steps: and the haze with it, which stands in front of
// that sky and has to match it everywhere.
import * as THREE from '../vendor/three.module.min.js';
import { aces, ACES_IN, ACES_OUT, linearToSrgb } from './phototrue.js';

export const LOOK = { COLOUR: 1.12, COOL: [0.96, 0.99, 1.05], WARM: [1.04, 1.01, 0.95], AT: [0.05, 0.6], S: 0.12, SKY: 1.18, LIT: 1.07 };   // SKY: the sky's own lift against the curve, which dims it; LIT: c / (LIT - c) is, near enough, the light behind a screen colour c
const f = (v) => v.toFixed(3), v3 = (a) => `vec3(${a.map(f).join(', ')})`;
export const GRADE_GLSL = `
vec3 gradeOf(vec3 c) {
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722)), t = clamp((l - ${f(LOOK.AT[0])}) * ${f(1 / (LOOK.AT[1] - LOOK.AT[0]))}, 0.0, 1.0);
  c = max(c * ${f(LOOK.COLOUR)} - l * ${f(LOOK.COLOUR - 1)}, 0.0) * (${v3(LOOK.COOL)} + ${v3(LOOK.WARM.map((v, i) => v - LOOK.COOL[i]))} * (t * t * (3.0 - 2.0 * t)));
  return c * (${f(1 - LOOK.S)} + ${f(LOOK.S)} * c * (3.0 - 2.0 * min(c, 1.0)));
}`;
const step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export function grade(c) {   // JS twin
  const l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], t = step(...LOOK.AT, l);
  return c.map((v, i) => { v = Math.max(0, (l + (v - l) * LOOK.COLOUR) * (LOOK.COOL[i] + (LOOK.WARM[i] - LOOK.COOL[i]) * t)); return v * v * (3 - 2 * Math.min(v, 1)) * LOOK.S + v * (1 - LOOK.S); });
}
// a colour of the sky (display colour) as the pass after the scene shows it
export const skyShown = (c, exposure) => aces(grade(c.map((v) => Math.max(0, v) ** 2.2 * LOOK.SKY)), exposure).map((v) => Math.min(1, Math.max(0, linearToSrgb(v))));

// Low: the grade and the film's curve in one go, for the price of the curve alone, as every pixel of every leaf pays for it. The colour and
// the shades go into the matrix before the curve, the S-curve into its five numbers (found by least squares over the colours land has;
// 1.2 steps of 255 off on the whole, where leaving the grade out was 3.8)
export const ONE = { TINT: [0.872747, 0.881183, 0.912314], COLOUR: 1.12127, FIT: [0.988062, 0.024053, 0.000089, 0.974508, 0.331781, 0.238081] };
const LUMA = [0.2126, 0.7152, 0.0722];
export const ONE_IN = [0, 1, 2].map((k) => [0, 1, 2].map((r) => [0, 1, 2].reduce((s, j) => s + ACES_IN[j][r] * ONE.TINT[j] * (LUMA[k] * (1 - ONE.COLOUR) + (j === k ? ONE.COLOUR : 0)), 0)));   // column by column, as ACES_IN
const mul = (M, v) => [0, 1, 2].map((r) => M[0][r] * v[0] + M[1][r] * v[1] + M[2][r] * v[2]), [Fa, Fb, Fc, Fd, Fe, Ff] = ONE.FIT;
export const shownOnLow = (c, exposure) => mul(ACES_OUT, mul(ONE_IN, c.map((v) => v * exposure / 0.6)).map((v) => (v * (v * Fa + Fb) - Fc) / (v * (Fd * v + Fe) + Ff))).map((v) => Math.min(1, Math.max(0, v)));   // JS twin (linear)
const m3 = (M) => `mat3(${M.map((c) => `vec3(${c.map((v) => v.toFixed(5)).join(', ')})`).join(', ')})`;
// it takes the place of three.js's custom tone mapping. A pass that has graded already says so (GRADED) and gets the film's curve
export const TONE = THREE.CustomToneMapping;
{
  const was = 'vec3 CustomToneMapping( vec3 color ) { return color; }', C = THREE.ShaderChunk, n = ONE.FIT.map((v) => v.toFixed(6));
  if (C.tonemapping_pars_fragment.includes(was)) C.tonemapping_pars_fragment = C.tonemapping_pars_fragment.replace(was, `#ifdef GRADED
vec3 CustomToneMapping( vec3 color ) { return ACESFilmicToneMapping( color ); }
#else
vec3 CustomToneMapping( vec3 color ) {
  vec3 v = ${m3(ONE_IN)} * ( color * ( toneMappingExposure / 0.6 ) );
  return saturate( ${m3(ACES_OUT)} * ( ( v * ( v * ${n[0]} + ${n[1]} ) - ${n[2]} ) / ( v * ( ${n[3]} * v + ${n[4]} ) + ${n[5]} ) ) );
}
#endif`);
}

// For Low: the same done to the sky's colours on the spot, for the sky itself and for the haze. e: the exposure
// c ^ 2.2 = c * c * (a + b c + d c c), near enough up to 1.4, where the screen is white
export const POW22 = [0.6669, 0.4610, -0.1260];
export const SKY_SHOWN_GLSL = `
#ifndef SKY_SHOWN
#define SKY_SHOWN
${GRADE_GLSL.replace('gradeOf', 'skyGrade')}
// (powers by hand, right to less than one step of the screen: this is worked out for every pixel with haze on it)
vec3 skyShown(vec3 c, float e) {
  c = clamp(c, 0.0, 1.4); c = c * c * (${POW22.map((v) => v.toFixed(4)).join(' + c * (')}${')'.repeat(POW22.length - 1)});
  c = ${m3(ACES_IN)} * (skyGrade(c * ${f(LOOK.SKY)}) * (e / 0.6));
  c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081);
  c = clamp(${m3(ACES_OUT)} * c, 0.0, 1.0);
  vec3 a = sqrt(c), b = sqrt(a), d = sqrt(b); return max(0.662003 * a + 0.684122 * b - 0.323584 * d - 0.022541 * c, 0.0);
}
#endif`;

// Where the frame is the screen's own colours already (Low), they go back to something like light for the haze (LOOK.LIT), and to
// the screen again: mixed as they are, dark hills had a good deal less haze on Low than on the others.
export const HAZE_LIT_GLSL = `
vec3 hazeLit(vec3 c) { if (hazeParams.w <= 0.0) return c; c = min(c, 1.0); return c / (${f(LOOK.LIT)} - c); }
vec3 hazeShown(vec3 c) { return hazeParams.w > 0.0 ? ${f(LOOK.LIT)} * c / (1.0 + c) : c; }`;
