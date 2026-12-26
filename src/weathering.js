// What years outdoors do to a house: no plaster stays one colour, rain draws streaks down it from the eaves, bare boards go silver
// in patches, moss grows on old tiles where it is damp. How old a house looks is
// its own (its lot). Read from the paint's own noise at other sizes, so it costs two looks into a texture that is there already.
// The shader text, and its JS twin for the numbers (tested).
import { COAT } from './facade-paint.js';

export const AGE = {
  BLOTCH: { plaster: 0.085, masonry: 0.12, boards: 0.12, roof: 0.15 },   // how much lighter or darker, at most
  STREAK: 0.2, RUN: 0.45,        // the streaks at the eaves, and how soon they run dry (1/m)
  SILVER: { bare: 0.55, painted: 0.1 }, PATCHY: [-0.9, 0.8],   // how grey bare and painted boards go on the oldest; where: by the blotches
  MOSS: 0.62, MOSSY: [0.115, 0.135, 0.05],   // how much of the oldest roof it covers, its colour
  OWN: { k: 0.55, LOGS: 8, BOARDS: 14, FADE: [35, 80] },   // boards and logs each go their own way: how much of the blotches that is, how many of them the paint has across it, and from how far off (m) they can't be told apart
  FAR: 260,                      // m: from here on it is not looked for
};
export const MOSS_U = { value: 1 };   // 1 where it is green, 0 in the desert
const near = (x, a) => Math.abs(x - a) < 0.5, sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// how old it looks, 0 .. 1, by its lot (whole numbers, the same on every phone)
export const ageOf = (seed) => ((seed * 73 + 41) % 251) / 251;
// the share of a board's own colour that has gone grey; blotch: -1 .. 1
export const silver = (coat, age, blotch) => (near(coat, COAT.BOARDS) || near(coat, COAT.LOGS) ? AGE.SILVER.bare : near(coat, COAT.SIDING) ? AGE.SILVER.painted : 0) * age * sm(...AGE.PATCHY, blotch);
// the share of a roof under moss
export const mossy = (coat, age, blotch, green = 1) => (near(coat, COAT.TILES) || near(coat, COAT.SLATE) ? 1 : 0) * green * AGE.MOSS * age * sm(0.55 - 0.7 * age, 1.15 - 0.7 * age, blotch);
const f = (v) => v.toFixed(3), is = (c) => `abs(vSty.x - ${c}.0) < 0.5`;
export const AGE_PARS = 'uniform float uMoss;';
// after `wall` has its coat's colour. fac: vFac (m along, m up, bays a metre, storey: 0 on a roof), top: how high the wall is
export const AGE_GLSL = `
{
  float away = length(vViewPosition);
  if (away < ${f(AGE.FAR)} && vSty.x < ${COAT.LEAVES - 0.5}) {
    float worn = 1.0 - smoothstep(${f(AGE.FAR * 0.6)}, ${f(AGE.FAR)}, away), age = (floor(mod(vWin.z * 73.0 + 41.5, 251.0))) / 251.0, up = vCol.a * abs(vFac.w), under = max(up - vFac.y, 0.0);
    vec2 own = vec2(age * 17.0, age * 5.0); float blotch = clamp((texture(coatMap, vec3(vFac.xy * vec2(0.071, 0.083) + own, ${COAT.PLASTER}.0)).r - 0.5) * 12.0, -1.0, 1.0);
    bool boards = ${is(COAT.BOARDS)} || ${is(COAT.LOGS)}, painted = ${is(COAT.SIDING)}, roof = vSty.x > ${COAT.SLATE - 0.5}, plaster = vSty.x < 0.5;
    if (boards) { float row = floor((${is(COAT.LOGS)} ? vFac.y * ${f(AGE.OWN.LOGS / COAT.M)} : vFac.x * ${f(AGE.OWN.BOARDS / COAT.M)}) + 0.001), it = floor(mod(row * row * 7.0 + row * 31.0 + vWin.z * 3.0 + 0.5, 251.0)) / 125.0 - 1.0, k = ${f(AGE.OWN.k)} * (1.0 - smoothstep(${f(AGE.OWN.FADE[0])}, ${f(AGE.OWN.FADE[1])}, away)); blotch = mix(blotch, it, k); }
    wall *= 1.0 + blotch * worn * (roof ? ${f(AGE.BLOTCH.roof)} : plaster ? ${f(AGE.BLOTCH.plaster)} : boards || painted ? ${f(AGE.BLOTCH.boards)} : ${f(AGE.BLOTCH.masonry)});
    if (up > 0.5 && !roof) {
      if (!boards && under < 6.0) { float run = clamp((texture(coatMap, vec3(vFac.x * 0.37 + own.y, vFac.y * 0.021 + own.x, ${COAT.PLASTER}.0)).r - 0.5) * 12.0, 0.0, 1.0);
      wall *= 1.0 - run * worn * (0.35 + 0.65 * age) * ${f(AGE.STREAK)} * exp(-${f(AGE.RUN)} * under); }
      float grey = (boards ? ${f(AGE.SILVER.bare)} : painted ? ${f(AGE.SILVER.painted)} : 0.0) * age * worn * smoothstep(${f(AGE.PATCHY[0])}, ${f(AGE.PATCHY[1])}, blotch);
      wall = mix(wall, dot(wall, vec3(0.4, 0.45, 0.15)) * vec3(1.42, 1.38, 1.32) + 0.012 * coat.r, grey);
    }
    if (roof && vSty.x < ${COAT.TILES + 0.5}) wall = mix(wall, vec3(${AGE.MOSSY.join(', ')}) * (0.5 + coat.r), uMoss * worn * ${f(AGE.MOSS)} * age * smoothstep(0.55 - 0.7 * age, 1.15 - 0.7 * age, blotch));
  }
}`;
