// The colour of the dirt you ride on: trails, jumps and the dust they throw up take after the bare ground the satellite
// photo shows round here (red in Moab and Sedona, pale on alpine gravel, brown loam in a forest) instead of one brown
// everywhere. One colour for the surroundings, eased as you travel, so no trail changes colour along a seam.
import { coverOf, paleOf } from './groundcover.js';
import { PLAIN, earthAlbedo } from './earths.js';
import { photoAlbedo, srgbToLinear, linearToSrgb } from './phototrue.js';

const LUM = ([r, g, b]) => 0.3 * r + 0.59 * g + 0.11 * b, clamp = (v) => Math.min(1, Math.max(0, v)), smooth = ([a, b], v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const SOIL = {
  REF: [0.1070, 0.0612, 0.0331],   // linear: the trails' own brown (#5c4633), which the tint is a ratio to
  DAMP: 0.5,                       // a ridden, packed trail is darker than the dusty ground beside it
  RICH: 1.4,                       // and richer in colour: damp grains scatter less white light
  LUM: [0.055, 0.14],              // how dark and how light it may get
  DRY: { DAMP: 0.74, RICH: 1.1, LIGHT: 0.27, LOAM: 1.38 },   // in dry country a trail is dust, not damp earth: nearly as light as the ground beside it
  RED: [1.05, 1.35],               // red over green (linear) of bare ground that is earth: from .. fully (below it, dry grass)
  LOAM: 1.55,                      // the least red over green (linear) of ridden dirt: a yellow photo makes tan, not mustard
  TAN: [1.9, 2.4],                 // the most green over blue (linear) of dirt no redder than LOAM, and how much more for every bit it is redder: real yellow-brown earth is greyish, only red earth is deep in colour
  SHARE: [0.02, 0.15],             // of the open ground that is bare: too little to go by .. enough
  EARTH: [0.005, 0.06],            // of the open ground that is earth: too little to take a hue from .. enough
  // red rock country: from the air, dust, haze and grey-green scrub wash the red out of it. In dry country earth this much
  // redder than green (linear) .. this much is iron-red underfoot: K of the way to HUE (over its brightness)
  ROCK: { RED: [1.3, 1.46], K: 0.62, HUE: [2.0, 0.63, 0.28], STONE: 0.85, PLAIN: [168, 118, 88] },
  K: 0.9, HUE: 0.75,               // how far lightness and hue go to the local ones at most
  // where the region's earth is known (src/earths.js): how far the hue still goes to the photo's, how much richer than that, how far off the known one it may get
  // (red over green, green over blue), and how light or dark the region makes the dirt, against plain brown earth
  KNOWN: { HUE: 0.4, RICH: 1.15, OFF: 0.14, LIGHT: [0.85, 1.35] },
};
// And stretch by stretch: a trail over a gravelled ski run is as pale as the gravel, not a brown strip laid across it, and one over a
// dark bank is darker. SIDE: m beside its edge where the ground is looked at. SOIL, STONE: how light it is ridden, against that ground.
// BARE: how much of the photo there has to be bare ground, from .. fully; K, HUE: how far its lightness and its hue go to it;
// PALE: a spot this light is gravel with some grass in it, though green has the upper hand in its colour; LIGHT: no lighter than this; LEAST, MOST: against the dirt round about; OVER: m it takes to change; WOODS: under trees the photo shows none of it
export const PATCH = { SIDE: 1.6, SOIL: 0.66, STONE: 0.8, BARE: [0.35, 0.85], K: 0.9, HUE: 0.7, PALE: [0.28, 0.46], LIGHT: 0.27, LEAST: 0.75, MOST: 2.4, OVER: 9, WOODS: [0.2, 0.6] };
// what the dirt is multiplied by on ground the photo has in this colour (sRGB bytes). k: the tint of the dirt round about (dirtTint), woods: 0 .. 1,
// red: 0 .. 1 (redRock: there the photo is washed out, and the rock's own red is known)
export function patchTint(c, k, woods = 0, red = 0) {
  const l = [c[0], c[1], c[2]].map((v) => srgbToLinear(v / 255)), t = coverOf(...l), gravel = t.veg * 0.75 * smooth(PATCH.PALE, LUM(l)), veg = t.veg - gravel, stone = t.stone + gravel, soil = t.soil, bare = stone + soil, w = l[0] >= l[2] * 0.9 ? smooth(PATCH.BARE, bare) * (1 - smooth(PATCH.WOODS, woods)) * (1 - red) : 0; if (!(w > 0.01)) return [1, 1, 1];
  const own = photoAlbedo(l), L = LUM(own), dirt = SOIL.REF.map((v, i) => v * k[i]), D = LUM(dirt), to = Math.min(PATCH.LIGHT, L * paleOf(LUM(l)) * (PATCH.SOIL * soil + PATCH.STONE * stone) / bare);
  const q = Math.min(PATCH.MOST, Math.max(PATCH.LEAST, 1 + (to / D - 1) * PATCH.K * w)); return dirt.map((v, i) => q * (1 + (own[i] / L / (v / D) - 1) * PATCH.HUE * w));
}
// A forest road or a footpath is dustier and paler than a trail there would be, PACK times, but no paler than TOP (fresh limestone under the sun is that
// bright, and no road of it is white), or OVER times the trail where the whole country is paler still. t: the patch's tint for a trail
// (patchTint); base: the road's own colour before the soil's tint k. What the road is multiplied by, its hue the patch's as before
export const FOREST_ROAD = { PACK: 1.7, TOP: 0.16, OVER: 1.1 };
export function roadTint(t, base, k) {
  const R = FOREST_ROAD, trail = LUM(SOIL.REF.map((v, i) => v * k[i] * t[i])), whole = LUM(SOIL.REF.map((v, i) => v * k[i])), now = LUM(base.map((v, i) => v * k[i] * t[i])), q = Math.min(trail * R.PACK, Math.max(R.TOP, whole * R.OVER)) / now; return t.map((v) => v * q);
}
// GLSL: gravel, silt and the like that are part of the place's dirt (uniform vec3 soilK): PURE of its hue and the rest grey, with this much light of its own in
// plain brown country. (A brown of its own times soilK would turn green where the earth is grey.) And its twin
export const ofSoil = (light, pure) => `(mix(vec3(dot(soilK, vec3(${[0.3, 0.59, 0.11].map((w, i) => (w * SOIL.REF[i]).toFixed(6)).join(', ')}))), soilK * vec3(${SOIL.REF.map((v) => v.toFixed(4)).join(', ')}), ${pure.toFixed(2)}) * ${(light / LUM(SOIL.REF)).toFixed(3)})`;
export const ofSoilAt = (light, pure, k) => { const d = SOIL.REF.map((v, i) => v * k[i]), l = LUM(d); return d.map((v) => (l + (v - l) * pure) * light / LUM(SOIL.REF)); };
export const EASE = 4;             // s
// shared by the materials (a typed array: src/phototrue.js notes on uniforms): what the brown is multiplied by
export const SOIL_U = { value: new Float32Array([1, 1, 1]) };

// The bare ground in a tile's open-ground colours (sRGB bytes, src/decode.js coverGrid), linear and summed:
// [r, g, b, weight] of all of it, [r, g, b, weight] of the earth in it, cells looked at
export function soilSum(cover, step = 3) {
  const o = new Array(9).fill(0);
  for (let k = 0; k + 2 < cover.length; k += 3 * step) {
    const c = [srgbToLinear(cover[k] / 255), srgbToLinear(cover[k + 1] / 255), srgbToLinear(cover[k + 2] / 255)]; o[8]++;
    if (!(c[0] > c[2])) continue;                            // water, shade and roofs are not soil
    const w = coverOf(...c).soil, e = w * smooth(SOIL.RED, c[0] / c[1]);
    for (let i = 0; i < 3; i++) { o[i] += c[i] * w; o[4 + i] += c[i] * e; } o[3] += w; o[7] += e;
  }
  return o;
}
export const add = (sums) => { const t = new Array(9).fill(0); for (const s of sums) for (let i = 0; i < 9; i++) t[i] += s[i]; return t; };
// how much of red rock country this is, 0 .. 1. least: what is known of the place whatever the photo says (haze and a low sun bleach some)
export const redRock = (sums, dry, least = 0) => { const t = add(sums); return Math.max(least, t[7] ? smooth(SOIL.ROCK.RED, t[4] / t[5]) * smooth(SOIL.EARTH, t[7] / t[8]) * clamp(dry) : 0); };
// what to multiply the trails' brown by, from the sums of the tiles around: as light as the bare ground here (less DAMP),
// with the hue of its earth. dry: 0 .. 1 (src/climate.js juniperShare); earth: the colour it is known to have there (src/earths.js earthOf), or null
export function dirtTint(sums, dry = 0, least = 0, earth = null) {
  if (earth) return knownTint(sums, dry, earth); const t = add(sums), red = redRock(sums, dry, least) * SOIL.ROCK.K;
  if (!t[3]) return [1, 1, 1];
  const ref = LUM(SOIL.REF), own = photoAlbedo([0, 1, 2].map((i) => t[i] / t[3])), mix = (a, b) => a + (b - a) * dry, rich = mix(SOIL.RICH, SOIL.DRY.RICH);
  const light = Math.min(mix(SOIL.LUM[1], SOIL.DRY.LIGHT), Math.max(SOIL.LUM[0], LUM(own) * mix(SOIL.DAMP, SOIL.DRY.DAMP)));
  const L = ref + (light - ref) * SOIL.K * smooth(SOIL.SHARE, t[3] / t[8]);
  const hue = SOIL.REF.map((v) => v / ref), q = SOIL.HUE * smooth(SOIL.EARTH, t[7] / t[8]);
  if (q > 0) { const e = photoAlbedo([0, 1, 2].map((i) => t[4 + i] / t[7])), l = LUM(e); for (let i = 0; i < 3; i++) hue[i] += (Math.max(0.15, 1 + (e[i] / l - 1) * rich) - hue[i]) * q; }
  if (q > 0) hue[1] = Math.min(hue[1], hue[0] / mix(SOIL.LOAM, SOIL.DRY.LOAM));
  if (q > 0) hue[2] = Math.max(hue[2], hue[1] / (SOIL.TAN[0] + Math.max(0, hue[0] / hue[1] - SOIL.LOAM) * SOIL.TAN[1]));
  for (let i = 0; i < 3; i++) hue[i] += (SOIL.ROCK.HUE[i] - hue[i]) * red;
  const fit = L / LUM(hue); return hue.map((v, i) => v * fit / SOIL.REF[i]);
}
function knownTint(sums, dry, earth) {
  const t = add(sums), N = SOIL.KNOWN, own = earthAlbedo(earth), l = LUM(own), hue = own.map((v) => v / l), mix = (a, b) => a + (b - a) * dry, ref = LUM(SOIL.REF) * Math.min(N.LIGHT[1], Math.max(N.LIGHT[0], l / LUM(earthAlbedo(PLAIN.WET)))); let L = ref;
  if (t[3]) {
    const seen = LUM(photoAlbedo([0, 1, 2].map((i) => t[i] / t[3]))), light = Math.min(mix(SOIL.LUM[1], SOIL.DRY.LIGHT), Math.max(SOIL.LUM[0], seen * mix(SOIL.DAMP, SOIL.DRY.DAMP))); L += (light - ref) * SOIL.K * smooth(SOIL.SHARE, t[3] / t[8]);
    const q = N.HUE * smooth(SOIL.EARTH, t[7] / t[8]); if (q > 0) { const e = photoAlbedo([0, 1, 2].map((i) => t[4 + i] / t[7])), m = LUM(e); for (let i = 0; i < 3; i++) hue[i] += (Math.max(0.15, 1 + (e[i] / m - 1) * N.RICH) - hue[i]) * q; }
    for (const [i, j] of [[0, 1], [2, 1]]) { const r = own[i] / own[j]; hue[i] = hue[j] * Math.min(r * (1 + N.OFF), Math.max(r / (1 + N.OFF), hue[i] / hue[j])); }
  }
  const fit = L / LUM(hue); return hue.map((v, i) => v * fit / SOIL.REF[i]);
}
// a stone's colour there (sRGB bytes, as the photo has the ground): sandstone, as light as it was. hue: that of the rock there, where it is known
export function redStone(c, red, hue = SOIL.ROCK.HUE) {
  if (!(red > 0)) return c;
  c ||= red > 0.4 ? SOIL.ROCK.PLAIN : null; if (!c) return c;                // (the photo is not in yet)
  const l = [c[0], c[1], c[2]].map((v) => srgbToLinear(v / 255)), L = LUM(l), k = red * SOIL.ROCK.STONE; const out = l.map((v, i) => Math.min(255, 255 * linearToSrgb(v + (L * hue[i] - v) * k))); out.red = red; out.hue = hue; return out;
}
export function easeSoil(want, dt, u = SOIL_U.value) { const k = 1 - Math.exp(-dt / EASE); for (let i = 0; i < 3; i++) u[i] += (want[i] - u[i]) * k; }
