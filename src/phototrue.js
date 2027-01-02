// Photo-true ground. Aerial imagery is a photograph: it already carries the colour a person sees from above
// in daylight. Lighting it like paint (sun + sky light, then the ACES tone curve) crushed its darks and
// muddied its colours (forest canopy #2c3d22 came out #14230d). Here the photo is turned back into the
// scene-referred albedo that, lit by the day sky on flat ground and tone-mapped, lands on the photo's own
// colour. Slopes still shade against the sun, and other light presets (golden hour, dusk, overcast) still
// tint it, because the calibration is fixed to the day preset. Pure (no three.js): tests use the JS twins.

// three.js ACESFilmicToneMapping (r16x/r17x): exposure/0.6, input matrix, RRT+ODT fit, output matrix.
// Matrices are column-major as in GLSL: M * v = col0 * v.x + col1 * v.y + col2 * v.z.
const IN = [[0.59719, 0.07600, 0.02840], [0.35458, 0.90834, 0.13383], [0.04823, 0.01566, 0.83777]];
const OUT = [[1.60475, -0.10208, -0.00327], [-0.53108, 1.10813, -0.07276], [-0.07367, -0.00605, 1.07602]];
const mul = (M, v) => [0, 1, 2].map((r) => M[0][r] * v[0] + M[1][r] * v[1] + M[2][r] * v[2]);
function inv3(M) {
  // M given column-major; work on rows
  const a = [[M[0][0], M[1][0], M[2][0]], [M[0][1], M[1][1], M[2][1]], [M[0][2], M[1][2], M[2][2]]];
  const [[p, q, r], [s, t, u], [v, w, x]] = a;
  const A = t * x - u * w, B = -(s * x - u * v), C = s * w - t * v;
  const det = p * A + q * B + r * C;
  const rows = [[A, -(q * x - r * w), q * u - r * t], [B, p * x - r * v, -(p * u - r * s)], [C, -(p * w - q * v), p * t - q * s]].map((row) => row.map((e) => e / det));
  return [[rows[0][0], rows[1][0], rows[2][0]], [rows[0][1], rows[1][1], rows[2][1]], [rows[0][2], rows[1][2], rows[2][2]]];
}
export { IN as ACES_IN, OUT as ACES_OUT };
const IN_INV = inv3(IN), OUT_INV = inv3(OUT);
const fit = (v) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081);
// inverse of the fit: (1 - 0.983729y)v² + (0.0245786 - 0.432951y)v - (0.000090537 + 0.238081y) = 0
const fitInv = (y) => {
  const a = 1 - 0.983729 * y, b = 0.0245786 - 0.432951 * y, c = -(0.000090537 + 0.238081 * y);
  return (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a);
};
const clamp01 = (x) => Math.min(1, Math.max(0, x));

export function aces(rgb, exposure) {
  const k = exposure / 0.6;
  return mul(OUT, mul(IN, rgb.map((c) => c * k)).map(fit)).map(clamp01);
}
export function acesInverse(rgb, exposure) {
  const k = exposure / 0.6;
  return mul(IN_INV, mul(OUT_INV, rgb).map((y) => fitInv(Math.min(MAX_Y, Math.max(0, y))))).map((c) => Math.max(0, c / k));
}
// Brightest photo value the curve can still give back (snow, pale rock): the fit tops out near 1.0.
export const MAX_Y = 0.92;

export const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
export const linearToSrgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const lum = (rgb) => 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];

// Light reflected by a white Lambert surface lying flat in the open under a preset (sun + sky hemisphere),
// as luminance. three.js colours set from hex are linear-converted sRGB, and its Lambert BRDF is albedo / π
// with light intensities taken as given, so a white floor under a sun of intensity 1 overhead reflects 1/π.
export function flatIrradiance(L) {
  const d = L.dir, len = Math.hypot(d[0], d[1], d[2]);
  const sun = lum(hexRgb(L.sun).map(srgbToLinear)) * L.si * Math.max(0, d[1] / len);
  const sky = lum(hexRgb(L.hs).map(srgbToLinear)) * L.hi;
  return (sun + sky) / Math.PI;
}
// The day preset this is calibrated to (copied from scene.js LIGHTS.day; tests check the two agree).
export const DAY = { dir: [-0.45, 0.62, 0.64], sun: '#fff1dc', si: 1.55, hs: '#dfe9f3', hi: 1.25, exp: 1.05 };
// albedo (linear) that renders as the photo's colour (linear) on flat ground in day light
export function photoAlbedo(rgbLin, L = DAY) {
  const e = flatIrradiance(L);
  return acesInverse(rgbLin, L.exp).map((c) => c / e);
}
// The same, in GLSL, for the ground shader (photoTrue(vec3 linearPhoto) -> albedo).
export function photoGlsl(L = DAY) {
  const f = (n) => n.toFixed(6);
  const m = (M) => `mat3(${M.map((c) => `vec3(${c.map(f).join(', ')})`).join(', ')})`;
  return `
  vec3 photoFitInv(vec3 y) {
    y = clamp(y, 0.0, ${f(MAX_Y)});
    vec3 a = 1.0 - 0.983729 * y, b = 0.0245786 - 0.432951 * y, c = -(0.000090537 + 0.238081 * y);
    return (-b + sqrt(b * b - 4.0 * a * c)) / (2.0 * a);
  }
  #define PHOTO_TRUE
  vec3 photoTrue(vec3 lin) {
    vec3 v = ${m(IN_INV)} * photoFitInv(${m(OUT_INV)} * lin);
    return max(v, 0.0) * ${f(0.6 / L.exp / flatIrradiance(L))};
  }`;
}
