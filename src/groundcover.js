// Ground cover up close: the satellite photo is ~0.3-0.6 m a pixel, so within a few tens of metres of the rider it
// turns to smooth colour. This reads what the photo shows at each spot (grass, bare stone and scree, dark forest
// floor, soil) and paints that surface's fine detail into it: grass blades combed in patches, gravel, needle
// litter, crumbly soil. The same detail gives a small height that bump-lights the ground, so a low sun rakes
// across it. Only near the rider, on Medium and High (QUALITY.cover); the photo's own colour is kept on average.
import { SWARD } from './sward-paint.js';
import { FLOOR } from './floor-paint.js';
import { BRUSH } from './kin.js';
export const COVER = {
  NEAR: [22, 65],        // m: full detail out to NEAR[0], gone by NEAR[1]
  VEG: [0.98, 1.08],     // green / max(red, blue) (linear) that reads as vegetation: a hue test, so pale dry grass counts
  STONE: [0.2, 0.36],    // bright and unsaturated: rock, scree, gravel roads
  SAT: 0.25,             // ...but only this unsaturated
  DARK: [0.03, 0.07],    // dark ground under trees: forest floor, whatever its tint
  BUMP: 0.4,             // bump strength (height is in metres: blades ~2 cm, pebbles ~3 cm): most of the relief is in the paint (sward-paint.js)
};

// how much of ground that is neither green nor in the shade is moor grass, by its brightness (lum): all but gravel, roads and rock faces. MOOR_U: its
// hue where the rider is and how much of it there is (src/kin.js moorAt), for the ground shader; K: how far the photo's colour goes over to it
export const MOOR = { PALE: [0.3, 0.44], K: 0.6 }, MOOR_U = { value: new Float32Array([1, 1, 1, 0]) };
export function moored(w, lum, k = MOOR_U.value[3]) { if (!(k > 0)) return w; const m = (w.soil + w.stone) * k * (1 - sm(...MOOR.PALE, lum)), left = 1 - m / Math.max(w.soil + w.stone, 1e-4); return { ...w, moor: m, soil: w.soil * left, stone: w.stone * left }; }
// Hay: where the country is green, open ground that the photo shows tan, neither red as earth is nor grey as gravel, is a dry or a mown meadow, no field of pebbles.
// RED: red over green (linear), YELLOW: green over blue, from .. fully; PATCH: earth shows in between by the noise; MOST of it; HUE, K: its colour, and how far the photo's goes to it
export const HAY = { RED: [1.24, 1.5], YELLOW: [1.18, 1.42], PATCH: [0.22, 0.5], MOST: 0.92, HUE: [1.42, 0.97, 0.52], K: 0.5 };
export const hayShare = ([r, g, b], turf = 1, dn = 0.5) => turf * HAY.MOST * (1 - sm(...HAY.RED, r / Math.max(g, 1e-4))) * sm(...HAY.YELLOW, g / Math.max(b, 1e-4)) * sm(...HAY.PATCH, dn);
// (a stand of it is grass like the moor's: src/grass.js)
export function hayed(w, c, turf = 1) { const h = w.soil * hayShare(c, turf); return h > 0 ? { ...w, moor: (w.moor || 0) + h, soil: w.soil - h } : w; }
const HAY_GLSL = (() => { const f = (v) => v.toFixed(3); return `turfy * ${f(HAY.MOST)} * (1.0 - smoothstep(${HAY.RED.map(f).join(', ')}, pc.r / max(pc.g, 1e-4))) * smoothstep(${HAY.YELLOW.map(f).join(', ')}, pc.g / max(pc.b, 1e-4)) * smoothstep(${HAY.PATCH.map(f).join(', ')}, dn)`; })();
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// what the photo shows at a spot (linear colour): weights of grass, stone, litter, soil (sum 1). JS twin of the shader.
export function coverOf(r, g, b) {
  const lum = 0.3 * r + 0.59 * g + 0.11 * b, mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = mx > 0 ? (mx - mn) / mx : 0;
  const litter = sm(COVER.DARK[1], COVER.DARK[0], lum);
  const veg = (1 - litter) * sm(COVER.VEG[0], COVER.VEG[1], g / Math.max(r, b, 1e-4));
  const stone = (1 - litter) * (1 - veg) * sm(COVER.STONE[0], COVER.STONE[1], lum) * (1 - sm(COVER.SAT * 0.6, COVER.SAT, sat));
  return { veg, stone, litter, soil: Math.max(0, 1 - veg - stone - litter) };
}

// GLSL, inside the ground material's map stage (after the photo and triplanar detail, before photoTrue).
// Needs: detailMap (tileable noise), vWorldP, camD, diffuseColor. Sets gcH (height, m) for coverBump below.
// Aerial photos show the ground through haze, paler and bluer than it is from the saddle. Near the rider the grass
// (the ground's and the tufts', src/grass.js) goes K of the way to a green of the same brightness, the soil SOIL.K of
// the way to a warm earth, and what is brighter than PALE is pulled PULL of the way back down to it, less and less of
// it getting through: never more than ROOM above it. A cleared hillside or a clay bank is burnt out in the photo, which
// read as ground up to four times lighter than paper; soil and grass now reflect about a third at most, gravel a half.
export const MEADOW = { K: 0.68, SHADE: 0.94, HUE: [0.96, 1.15, 0.51], STEPPE: [1.22, 1.05, 0.56], SOIL: { K: 0.55, HUE: [1.34, 0.96, 0.6] }, PALE: 0.12, PULL: 0.5, ROOM: 0.24 };
// what a brightness is multiplied by for that
export const paleOf = (l, { PALE, PULL, ROOM } = MEADOW) => { if (!(l > PALE)) return 1; const x = (l - PALE) * PULL; return (PALE + x / (1 + x / ROOM)) / l; };
// Pale rock and gravel the same way, but lighter. Snow (bluer than it is red) stays white; a pixel burnt out altogether counts as
// gravel, which bike trails have far more of.
export const PALE_STONE = { PALE: 0.26, PULL: 1, ROOM: 0.22, SNOW: [0.94, 0.99] };
const paleGlsl = (l, { PALE, PULL, ROOM }) => `(${PALE.toFixed(3)} + max(${l} - ${PALE.toFixed(3)}, 0.0) * ${PULL.toFixed(2)} / (1.0 + max(${l} - ${PALE.toFixed(3)}, 0.0) * ${(PULL / ROOM).toFixed(3)})) / ${l}`;
// ... in dry country (src/climate.js juniperShare) that green is the straw and olive of steppe grass. MEADOW_U: the hue
// where the rider is, for the ground shader (a typed array: src/phototrue.js notes on uniforms)
export const meadowHue = (dry, o = []) => { for (let i = 0; i < 3; i++) o[i] = MEADOW.HUE[i] + (MEADOW.STEPPE[i] - MEADOW.HUE[i]) * dry; return o; };
export const MEADOW_U = { value: new Float32Array(MEADOW.HUE) };
// ... and the warm earth is red in red rock country (src/soil.js redRock). EARTH_U: the hue where the rider is
export const REDLAND = [2.0, 0.63, 0.25], REDSTONE = 0.8;   // and how far the gravel lying on it is as red as the earth
export const earthHue = (red, o = []) => { for (let i = 0; i < 3; i++) o[i] = MEADOW.SOIL.HUE[i] + (REDLAND[i] - MEADOW.SOIL.HUE[i]) * red; return o; };
// ... and there next to nothing is kept of the photo's own: a drift of brown lay beside the red rock and the red trail, cut off as with a knife.
// How far the earth goes to that hue (SOIL.K; by how red it is)
export const REDDER = 0.86, redness = (h) => { const [a, b] = [MEADOW.SOIL.HUE, REDLAND].map((v) => v[0] / v[1]); return Math.min(1, Math.max(0, (h[0] / h[1] - a) / (b - a))); };
export const soilK = (h) => MEADOW.SOIL.K + (REDDER - MEADOW.SOIL.K) * redness(h);
const RED_GLSL = `clamp((earthK.r / earthK.g - ${(MEADOW.SOIL.HUE[0] / MEADOW.SOIL.HUE[1]).toFixed(3)}) * ${(1 / (REDLAND[0] / REDLAND[1] - MEADOW.SOIL.HUE[0] / MEADOW.SOIL.HUE[1])).toFixed(3)}, 0.0, 1.0)`;
export const SOILK_GLSL = `mix(${MEADOW.SOIL.K.toFixed(2)}, ${REDDER.toFixed(2)}, ${RED_GLSL})`;
export const EARTH_U = { value: new Float32Array(MEADOW.SOIL.HUE) };
// (a shadow in the photo is as blue as the sky that lit it, and the drawn trees throw their own: of its tint next to nothing is kept, SHADE)
export const meadowK = (l, k = MEADOW.K) => k + (MEADOW.SHADE - k) * sm(COVER.DARK[1], COVER.DARK[0], l);
export const meadow = ([r, g, b], hue = MEADOW.HUE) => { const l = r * 0.3 + g * 0.59 + b * 0.11, p = paleOf(l), k = meadowK(l); return [r, g, b].map((v, i) => p * (v + (l * hue[i] - v) * k)); };
// Red rock country has no turf: what the photo shows green there (under the cottonwoods down by a creek, mostly) is bunch grass, straw and olive, with the red
// earth bare between the tufts. PATCH: the noise it stands from .. in full, MOST: of the ground in between that is bare then, K: how far it goes to the steppe's own hue
export const BUNCH = { PATCH: [0.34, 0.6], MOST: 0.92, K: 0.88 };
export const bunchShare = (red, n) => 1 - red * BUNCH.MOST * (1 - sm(...BUNCH.PATCH, n));
const BUNCH_GLSL = `(1.0 - ${RED_GLSL} * ${BUNCH.MOST.toFixed(2)} * (1.0 - smoothstep(${BUNCH.PATCH.map((v) => v.toFixed(2)).join(', ')}, dn * 0.6 + sw.r * 0.4)))`, GREENK_GLSL = `mix(${MEADOW.K.toFixed(2)}, ${BUNCH.K.toFixed(2)}, ${RED_GLSL})`;
// Under brush (src/kin.js) the ground is dead leaves and dry earth in the shade of the shrubs, whatever pale grey or blue the photo shows of these from above.
// BRUSH_U: how much of the open land here it covers. UNDER: the colour of that ground, K: how far it goes there, LIT: how much of the photo's own light and dark is left in it
export const BRUSH_U = { value: 0 }, UNDERBRUSH = { HUE: [0.168, 0.124, 0.076], K: 0.86, LIT: 0.35, AT: 0.16, FAR: [1.0, 1.05, 0.68], FAR_K: 0.8, GONE: [1500, 4000] };
const BRUSH_GLSL = (() => { const f = (a) => a.map((v) => v.toFixed(3)).join(', '); return `brushK * (1.0 - smoothstep(${f(BRUSH.HUE)}, (pc.r - pc.g) / max(max(pc.r, pc.g), max(pc.b, 1e-4)))) * (1.0 - smoothstep(${f(BRUSH.PALE)}, lumC)) * (1.0 - smoothstep(${f(BRUSH.LAWN)}, pc.g / max(max(pc.r, pc.b), 1e-4)))`; })();
const c3 = (a) => `vec3(${a.map((v) => v.toFixed(3)).join(', ')})`;
export const COVER_PARS = `
  uniform vec3 meadowK; uniform vec3 earthK; uniform vec4 moorK; uniform vec4 floorK; uniform float mossK; uniform float turfy; uniform float brushK;
float gcH = 0.0; vec2 gcTree = vec2(1.0);
`;
// What lies there (src/floor-paint.js): needles, or leaves where the trees round the rider are broad-leaved (FLOOR_U: that
// share, and the colour of the leaves), in drifts of their own where both grow. K: how strongly the paint shows
export const LYING = { K: 1.75, WHOLE: 0.78, FAR: [30, 75], PATCH: 0.7, BARE: [0.3, 0.52], TAN: [0.235, 0.155, 0.088], RUST: [0.2, 0.092, 0.042], GUM: [0.21, 0.155, 0.105], TWIG: [0.2, 0.17, 0.135] };
// Dirt seen at a glancing angle (down a steep trail, most of all) was washed out into streaks: the texture's softer copies
// are picked by how far apart two pixels are the long way. This leans back towards the short way, by as much as MOST copies
// (more would glitter as you ride). p: metres on the ground; costs no look-up, unlike filtering the texture along the view
export const GLANCE = { SHARE: 0.55, MOST: 0.9 };
export const keenAt = (long, short) => -Math.min(GLANCE.MOST, Math.max(0, GLANCE.SHARE * Math.log2(Math.max(long, 1e-6) / Math.max(short, 1e-6))));
export const KEEN = (p) => `-min(${GLANCE.MOST.toFixed(2)}, ${GLANCE.SHARE.toFixed(2)} * abs(log2(max(length(dFdy(${p})), 1e-5) / max(length(dFdx(${p})), 1e-5))))`;
// one look at the painted grain (src/sward-paint.js) per pixel, shared by every surface below; gone by FAR
export const GRAIN = { FROM: 20, FAR: 60, K: 1.4, TURF: 1.84, STRAW: [1.32, 1.08, 0.52], GREEN: [0.63, 1.09, 0.67], DRY: [1.27, 1.05, 0.76], THIN: 0.55, CLUMP: 0.3, SUN: 0.42 };   // SUN: how much further toward the dry ones in a desert or on a steppe
const grain = (ch, k = GRAIN.K) => `(${(1 - k / 2).toFixed(2)} + ${k.toFixed(2)} * sw.${ch})`;     // averages 1 (TURF: grass is darker between its blades than earth between its clods)
export const GRAIN_MAP = `
  float keen = ${KEEN('vWorldP.xz')};
  float swf = 1.0 - smoothstep(${GRAIN.FROM.toFixed(1)}, ${GRAIN.FAR.toFixed(1)}, camD); vec4 sw = vec4(0.5, 0.5, 0.5, 0.0);
  // (none where the forest floor below covers it: that takes its own look, so a pixel needs one of the two)
  if (swf > 0.0 && duffK < ${LYING.WHOLE.toFixed(2)}) sw = mix(sw, texture2D(swardMap, vWorldP.xz * ${(1 / SWARD.M).toFixed(5)}, keen), swf);
  // grass: lit blades over dark roots, green and sun-dried ones
  // (and in clumps a hand to a step wide, which still show where single blades are too fine to)
  #define GRASS_C(c) ((c) * ${grain('r', GRAIN.TURF)} * mix(${(1 - GRAIN.CLUMP).toFixed(2)}, ${(1 + GRAIN.CLUMP).toFixed(2)}, smoothstep(0.32, 0.66, dn)) * mix(${c3(GRAIN.GREEN)}, ${c3(GRAIN.DRY)}, clamp(sw.b * 0.7 + dn * 0.6 - 0.15 + ${GRAIN.SUN.toFixed(2)} * (1.0 - turfy), 0.0, 1.0)))
  // open soil: crumbs and gravel, with thin dry grass over it in patches; the gravel is as red as the rock is there
  #define PEBBLE_C(c, l) mix(vec3((l) * 1.15), (c) * 1.15, ${REDSTONE.toFixed(2)} * ${RED_GLSL})
  #define SOIL_C(c, l) mix(mix((c) * ${grain('g')}, PEBBLE_C(c, l) * ${grain('g')}, sw.a * 0.6), (l) * ${c3(GRAIN.STRAW)} * ${grain('r')}, ${GRAIN.THIN.toFixed(2)} * smoothstep(0.42, 0.68, sw.r * 0.5 + dn * 0.55 - 0.02))
`;
// ... and from farther off it is the olive of the brush itself, without the blue of the air in the photo: gone over the last of GONE m
export const BRUSH_FAR = `
  float brushOn = 0.0;   // (how much of it is brush: under snow it stands out of it, src/winter.js)
  if (brushK > 0.0 && camD > ${COVER.NEAR[0].toFixed(1)}) {
    vec3 pc = diffuseColor.rgb; float lumC = dot(pc, vec3(0.3, 0.59, 0.11));
    brushOn = ${BRUSH_GLSL};
    float under = brushOn * ${UNDERBRUSH.FAR_K.toFixed(2)} * (1.0 - smoothstep(${UNDERBRUSH.GONE.map((v) => v.toFixed(1)).join(', ')}, camD));
    diffuseColor.rgb = mix(pc, lumC * ${c3(UNDERBRUSH.FAR)}, under);
  }
`;
export const COVER_MAP = `
  #ifdef GROUND_COVER
  float cfade = (1.0 - smoothstep(${COVER.NEAR[0].toFixed(1)}, ${COVER.NEAR[1].toFixed(1)}, camD)) * (1.0 - smoothstep(0.5, 0.8, duffK));   // (not under the forest floor)
  if (cfade > 0.0) {
    vec3 pc = diffuseColor.rgb;
    float lumC = dot(pc, vec3(0.3, 0.59, 0.11)), mxC = max(pc.r, max(pc.g, pc.b)), satC = mxC > 0.0 ? (mxC - min(pc.r, min(pc.g, pc.b))) / mxC : 0.0;
    // (dark is no surface of its own here: it is grass or earth in the shade, and forest floor where duffK says so)
    float dark = smoothstep(${COVER.DARK[1].toFixed(3)}, ${COVER.DARK[0].toFixed(3)}, lumC);
    float veg = smoothstep(${COVER.VEG[0].toFixed(3)}, ${COVER.VEG[1].toFixed(3)}, pc.g / max(max(pc.r, pc.b), 1e-4)) * ${BUNCH_GLSL};
    float stone = (1.0 - veg) * smoothstep(${COVER.STONE[0].toFixed(3)}, ${COVER.STONE[1].toFixed(3)}, lumC) * (1.0 - smoothstep(${(COVER.SAT * 0.6).toFixed(3)}, ${COVER.SAT.toFixed(3)}, satC));
    float moor = moorK.w * (1.0 - veg) * (1.0 - smoothstep(${MOOR.PALE[0].toFixed(3)}, ${MOOR.PALE[1].toFixed(3)}, lumC)); stone *= 1.0 - moor / max(1.0 - veg, 1e-4);
    float soil = max(0.0, 1.0 - veg - stone - moor);
    vec2 gp = vWorldP.xz;
    // each surface is worked out only where the photo shows some of it: most spots are one or two of the four
    vec3 cov = vec3(0.0); float ch = 0.0;
    float pale = lumC > ${MEADOW.PALE.toFixed(3)} ? ${paleGlsl('lumC', MEADOW)} : 1.0;
    // grass
    if (veg > 0.0) {
      // (the photo's pale, blue-grey haze taken off: a meadow at your wheels is green to straw)
      vec3 gpc = pale * mix(pc, lumC * meadowK, mix(${GREENK_GLSL}, ${MEADOW.SHADE.toFixed(2)}, dark));
      cov += GRASS_C(gpc) * veg; ch += sw.r * 0.01 * veg;   // (its light is in the paint)
    }
    if (moor > 0.0) { cov += GRASS_C(pale * mix(pc, lumC * moorK.rgb, mix(${MOOR.K.toFixed(2)}, ${MEADOW.SHADE.toFixed(2)}, dark))) * moor; ch += sw.r * 0.012 * moor; }
    float hay = soil > 0.0 ? soil * ${HAY_GLSL} : 0.0; soil -= hay;
    if (hay > 0.0) { cov += GRASS_C(pale * mix(pc, lumC * ${c3(HAY.HUE)}, mix(${HAY.K.toFixed(2)}, ${MEADOW.SHADE.toFixed(2)}, dark))) * hay; ch += sw.r * 0.011 * hay; }
    // stone: the painted gravel at two sizes, so the stones never line up; paler and greyer than the dust between
    if (stone > 0.0) {
      vec4 s2 = mix(vec4(0.5, 0.5, 0.5, 0.0), texture2D(swardMap, gp * ${(1.7 / SWARD.M).toFixed(4)} + 0.37), swf);
      float peb = max(sw.a, s2.a * 0.7), grit = (sw.g + s2.g) * 0.5;
      float worn = lumC > ${PALE_STONE.PALE.toFixed(3)} ? mix(1.0, ${paleGlsl('lumC', PALE_STONE)}, smoothstep(${PALE_STONE.SNOW[0].toFixed(2)}, ${PALE_STONE.SNOW[1].toFixed(2)}, pc.r / max(pc.b, 1e-4))) : 1.0;
      vec3 stoneC = pc * worn * (0.5 + grit) * mix(vec3(1.0, 0.95, 0.86), vec3(1.14, 1.12, 1.08), peb);
      cov += stoneC * stone; ch += (peb * 0.03 + grit * 0.01) * stone;
    }
    // soil: crumbly, with small clods
    if (soil > 0.0) {
      cov += SOIL_C(pale * mix(pc, lumC * earthK, mix(${SOILK_GLSL}, ${MEADOW.SHADE.toFixed(2)}, dark)), pale * lumC) * soil; ch += (sw.g * 0.014 + sw.a * 0.012) * soil;
    }
    if (brushK > 0.0) { float under = ${BRUSH_GLSL} * ${UNDERBRUSH.K.toFixed(2)}; if (under > 0.0) { vec3 bed = ${c3(UNDERBRUSH.HUE)} * mix(1.0, clamp(lumC * ${(1 / UNDERBRUSH.AT).toFixed(2)}, 0.5, 1.8), ${UNDERBRUSH.LIT.toFixed(2)}); cov = mix(cov, SOIL_C(bed, lumC * 0.6), under); ch = mix(ch, sw.g * 0.014, under); } }
    diffuseColor.rgb = mix(diffuseColor.rgb, cov, cfade);
    gcH = ch * cfade;
  }
  #else
  // Low: the same colours and grain, without stone and bump
  float mfade = (1.0 - smoothstep(${COVER.NEAR[0].toFixed(1)}, ${COVER.NEAR[1].toFixed(1)}, camD)) * (1.0 - smoothstep(0.5, 0.8, duffK));   // (not under the forest floor)
  if (mfade > 0.0) {
    vec3 pc = diffuseColor.rgb;
    float lumC = dot(pc, vec3(0.3, 0.59, 0.11)), pale = lumC > ${MEADOW.PALE.toFixed(3)} ? ${paleGlsl('lumC', MEADOW)} : 1.0;
    float veg = smoothstep(${COVER.VEG[0].toFixed(3)}, ${COVER.VEG[1].toFixed(3)}, pc.g / max(max(pc.r, pc.b), 1e-4)) * ${BUNCH_GLSL};
    float dark = smoothstep(${COVER.DARK[1].toFixed(3)}, ${COVER.DARK[0].toFixed(3)}, lumC);
    vec3 near = SOIL_C(mix(pc, lumC * earthK, mix(${SOILK_GLSL}, ${MEADOW.SHADE.toFixed(2)}, dark)), lumC);
    float hay = veg < 1.0 ? ${HAY_GLSL} : 0.0; if (hay > 0.0) near = mix(near, GRASS_C(mix(pc, lumC * ${c3(HAY.HUE)}, mix(${HAY.K.toFixed(2)}, ${MEADOW.SHADE.toFixed(2)}, dark))), hay);
    float moor = veg < 1.0 ? moorK.w * (1.0 - smoothstep(${MOOR.PALE[0].toFixed(3)}, ${MOOR.PALE[1].toFixed(3)}, lumC)) : 0.0;
    if (moor > 0.0) near = mix(near, GRASS_C(mix(pc, lumC * moorK.rgb, mix(${MOOR.K.toFixed(2)}, ${MEADOW.SHADE.toFixed(2)}, dark))), moor);
    near = mix(near, GRASS_C(mix(pc, lumC * meadowK, mix(${GREENK_GLSL}, ${MEADOW.SHADE.toFixed(2)}, dark))), veg);
    if (brushK > 0.0) { float under = ${BRUSH_GLSL} * ${UNDERBRUSH.K.toFixed(2)}; if (under > 0.0) { vec3 bed = ${c3(UNDERBRUSH.HUE)} * mix(1.0, clamp(lumC * ${(1 / UNDERBRUSH.AT).toFixed(2)}, 0.5, 1.8), ${UNDERBRUSH.LIT.toFixed(2)}); near = mix(near, SOIL_C(bed, lumC * 0.6) / max(pale, 0.05), under); } }
    diffuseColor.rgb = mix(pc, pale * near, mfade);
  }
  #endif
`;
// Under the trees the ground is forest floor: brown needles and leaf mould with moss on it, whatever the photo of the
// canopy above (or the pale, washed-out ground beside it) says. How much: the share of the sky the crowns there hide
// (treeShade, src/treeshade.js), so it follows the drawn trees, on every quality.
export const LITTER = { FROM: 0.97, FULL: 0.74, K: 0.82, DUFF: [0.115, 0.075, 0.043], DRY: [0.215, 0.132, 0.068], MOSS: [0.045, 0.062, 0.014], TIPS: [0.2, 0.235, 0.05], PILE: 2.7,
  WOODS: [0.12, 0.42], PATCH: 0.3 };   // between the trees too: from this much cover round about to that (src/treeshade.js woodsOf), in patches
export const litterShare = (sky, woods = 0, dn = 0.5) => LITTER.K * Math.max(1 - sm(LITTER.FULL, LITTER.FROM, sky), woods > 0 ? sm(...LITTER.WOODS, woods + (dn - 0.5) * LITTER.PATCH) : 0);
// Where the photo is darker than any soil (LUM: nothing of it left at the first, FULL by the second) it shows a crown or a
// shadow, not the ground: shaded again by the drawn trees it went black. Near the rider that is forest floor too, and the
// tufts on it are GRASS. (Further off the photo stays as it is: from there you do see the crowns.)
export const SHADOWED = { LUM: [0.05, 0.016], K: 0.85, GRASS: [0.062, 0.088, 0.032] };
export const shadowShare = (lum) => SHADOWED.K * (1 - sm(SHADOWED.LUM[1], SHADOWED.LUM[0], lum));
// FINE: and the edge follows the tufts (the turf's own picture, SIZE tiles to a metre: where a blade stands high it is grass), out to FINE_FAR m: a photo's dark blot has a smooth outline
export const RAGGED = { FAR: 90, IN: 0.34, ALL: 0.6, PATCH: 0.7, FINE: 0.7, SIZE: 0.19, FINE_FAR: 85 };
export const ragged = (k, dn, fine = 0.5) => (k > 0 ? LITTER.K * sm(RAGGED.IN, RAGGED.ALL, k / LITTER.K + (dn - 0.5) * RAGGED.PATCH - (fine - 0.5) * RAGGED.FINE) : 0);
// how much, worked out before COVER_MAP (which leaves out what this covers)
export const LITTER_K = `gcTree = treeShade(vWorldP); float duffK = ${LITTER.K.toFixed(2)} * smoothstep(${LITTER.FROM.toFixed(2)}, ${LITTER.FULL.toFixed(2)}, gcTree.y);
        if (tsWoods > 0.0) duffK = max(duffK, ${LITTER.K.toFixed(2)} * smoothstep(${LITTER.WOODS[0].toFixed(2)}, ${LITTER.WOODS[1].toFixed(2)}, tsWoods + (dn - 0.5) * ${LITTER.PATCH.toFixed(2)}));
        duffK = max(duffK, ${SHADOWED.K.toFixed(2)} * (1.0 - smoothstep(${SHADOWED.LUM[1].toFixed(3)}, ${SHADOWED.LUM[0].toFixed(3)}, dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)))) * (1.0 - smoothstep(${COVER.NEAR[0].toFixed(1)}, ${COVER.NEAR[1].toFixed(1)}, camD)));
        // where it thins out it lies in patches with an edge to them, not as a veil over the grass (and few pixels need both)
        if (duffK > 0.0 && camD < ${RAGGED.FAR.toFixed(1)}) {
          float t = duffK / ${LITTER.K.toFixed(2)} + (dn - 0.5) * ${RAGGED.PATCH.toFixed(2)};
          if (camD < ${RAGGED.FINE_FAR.toFixed(1)} && abs(t - 0.47) < 0.4) t -= (texture2D(swardMap, vWorldP.zx * ${RAGGED.SIZE.toFixed(2)}).r - 0.5) * ${RAGGED.FINE.toFixed(2)} * (1.0 - smoothstep(${(RAGGED.FINE_FAR * 0.4).toFixed(1)}, ${RAGGED.FINE_FAR.toFixed(1)}, camD));
          duffK = ${LITTER.K.toFixed(2)} * smoothstep(${RAGGED.IN.toFixed(2)}, ${RAGGED.ALL.toFixed(2)}, t);
        }`;
// the light loop's own look-up of the tree shade: the ground has it already (gcTree)
export const groundLights = (chunk) => chunk.replace(/vec2 treeSS = treeShade\([^;]*;/, 'vec2 treeSS = gcTree;');
export const FLOOR_U = { value: new Float32Array([0, ...LYING.TAN]) };
// How wet the woods are here (src/kin.js mossAt): on a rain coast moss covers half the floor between the needles, and those are dark with damp; in the
// dry Rockies there is next to none and they lie pale. MOSSY: the grain up to which moss grows, in the driest and the wettest wood, and how much less of them is
// pale (DAMP), and how much darker all of it is (DARK), in the wettest. Set by src/world.js for the place (moss: 0..1)
export const MOSSY = { UP: [0.25, 0.55], BAND: 0.12, BARE: 0.2, DAMP: 0.55, DARK: 0.38 }, DAMP_U = { value: 0.5 };
export const mossy = (moss) => { DAMP_U.value = moss * moss; };
// the share of moss on a conifer wood's floor at the grain dn where `lies` needles lie. JS twin of the shader
export const mossShare = (dn, lies, k = DAMP_U.value) => { const up = MOSSY.UP[0] + (MOSSY.UP[1] - MOSSY.UP[0]) * k, b = (k - 0.5) * MOSSY.BARE; return 0.9 * (1 - sm(up, up + MOSSY.BAND, dn)) * (1 - sm(LYING.BARE[0] + b, LYING.BARE[1] + b, lies)); };
// leafy(x, z): the share of broad-leaved trees
export function floorOf(leafy, x, z, gum = false, U = FLOOR_U.value) {
  let s = leafy(x, z); for (const [a, b] of [[14, 0], [-14, 0], [0, 14], [0, -14]]) s += leafy(x + a, z + b); s /= 5;
  U[0] += (s - U[0]) * (Math.abs(s - U[0]) > 0.6 ? 1 : 0.15); (gum ? LYING.GUM : LYING.TAN).forEach((v, i) => { U[i + 1] = v; }); return U;
}
// how much of the ground is leaves rather than needles, by that share and the grain dn there (0 .. 1)
export const leavesLie = (share, dn) => sm(0.35, 0.65, share + (dn - 0.5) * LYING.PATCH);
export const LITTER_MAP = `
  {
    if (duffK > 0.0) {
      vec4 fl = vec4(0.5, 0.5, 0.5, 0.0); float flf = 1.0 - smoothstep(${LYING.FAR[0].toFixed(1)}, ${LYING.FAR[1].toFixed(1)}, camD);
      if (flf > 0.0) fl = mix(fl, texture2D(floorMap, vWorldP.xz * ${(1 / FLOOR.M).toFixed(5)}, keen), flf);
      float leaf = smoothstep(0.35, 0.65, floorK.x + (dn - 0.5) * ${LYING.PATCH.toFixed(2)});
      float lies = mix(fl.r, fl.g, leaf);
      vec3 duff = mix(mix(${c3(LITTER.DUFF)}, ${c3(LITTER.DRY)}, smoothstep(0.3, 0.7, dn * 0.5 + fl.r * 0.5) * (1.0 - ${MOSSY.DAMP.toFixed(2)} * mossK)), mix(floorK.yzw, ${c3(LYING.RUST)}, fl.b * 0.8), leaf) * (${(1 - LYING.K / 2).toFixed(2)} + ${LYING.K.toFixed(2)} * lies);
      // moss keeps to the damp patches, and there to where little lies on it
      // (a pile of fine shoots, dark at the foot and bright at the tips: the grass blades again, PILE times as small)
      float wetK = mix(mossK, 0.5, leaf), upK = mix(${MOSSY.UP[0].toFixed(2)}, ${MOSSY.UP[1].toFixed(2)}, wetK), bareK = (wetK - 0.5) * ${MOSSY.BARE.toFixed(2)};
      float moss = 0.9 * (1.0 - smoothstep(upK, upK + ${MOSSY.BAND.toFixed(2)}, dn)) * (1.0 - smoothstep(${LYING.BARE[0].toFixed(2)} + bareK, ${LYING.BARE[1].toFixed(2)} + bareK, lies));
      if (moss > 0.02) {
        float pile = flf > 0.0 ? mix(0.5, texture2D(swardMap, vWorldP.xz * ${(LITTER.PILE / SWARD.M).toFixed(5)} + 0.2, keen).r, flf) : 0.5;
        duff = mix(duff, mix(${c3(LITTER.MOSS)}, ${c3(LITTER.TIPS)}, pile * pile * (0.6 + dn)), moss);
      }
      duff *= 1.0 - ${MOSSY.DARK.toFixed(2)} * mossK * (1.0 - leaf);
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(duff, ${c3(LYING.TWIG)}, fl.a * 0.6), duffK);
    }
  }
`;
// after normal_fragment_begin: tilt the (view-space) normal by the cover's height slope (Mikkelsen's surface
// gradient, from screen-space derivatives of the world position), so small relief catches and loses the sun
export const COVER_BUMP = `
  #ifdef GROUND_COVER
  {   // derivatives taken in uniform control flow (no branch round them)
    vec3 dpx = dFdx(vWorldP), dpy = dFdy(vWorldP);
    vec3 Nw = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
    vec3 r1 = cross(dpy, Nw), r2 = cross(Nw, dpx);
    float det = dot(dpx, r1);
    vec3 grad = sign(det) * (dFdx(gcH) * r1 + dFdy(gcH) * r2) * ${COVER.BUMP.toFixed(2)};
    Nw = normalize((abs(det) + 1e-9) * Nw - grad);
    normal = normalize((viewMatrix * vec4(Nw, 0.0)).xyz);
  }
  #endif
`;
