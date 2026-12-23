// Ground cover up close: the satellite photo is ~0.3-0.6 m a pixel, so within a few tens of metres of the rider it
// turns to smooth colour. This reads what the photo shows at each spot (grass, bare stone and scree, dark forest
// floor, soil) and paints that surface's fine detail into it: grass blades combed in patches, pebbles, needle
// litter, crumbly soil. The same detail gives a small height that bump-lights the ground, so a low sun rakes
// across it. Only near the rider, on Medium and High (QUALITY.cover); the photo's own colour is kept on average.
import { SWARD } from './sward-paint.js';
export const COVER = {
  NEAR: [22, 65],        // m: full detail out to NEAR[0], gone by NEAR[1]
  VEG: [0.98, 1.08],     // green / max(red, blue) (linear) that reads as vegetation: a hue test, so pale dry grass counts
  STONE: [0.2, 0.36],    // bright and unsaturated: rock, scree, gravel roads
  SAT: 0.25,             // ...but only this unsaturated
  DARK: [0.03, 0.07],    // dark ground under trees: forest floor, whatever its tint
  BUMP: 1.0,             // bump strength (height is in metres: blades ~2 cm, pebbles ~3 cm)
};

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
// the way to a warm earth, and what is brighter than PALE is pulled PULL of the way back down to it.
export const MEADOW = { K: 0.68, HUE: [0.96, 1.16, 0.42], STEPPE: [1.22, 1.05, 0.56], SOIL: { K: 0.55, HUE: [1.34, 0.96, 0.6] }, PALE: 0.12, PULL: 0.5 };
// ... in dry country (src/climate.js juniperShare) that green is the straw and olive of steppe grass. MEADOW_U: the hue
// where the rider is, for the ground shader (a typed array: src/phototrue.js notes on uniforms)
export const meadowHue = (dry, o = []) => { for (let i = 0; i < 3; i++) o[i] = MEADOW.HUE[i] + (MEADOW.STEPPE[i] - MEADOW.HUE[i]) * dry; return o; };
export const MEADOW_U = { value: new Float32Array(MEADOW.HUE) };
export const meadow = ([r, g, b], hue = MEADOW.HUE) => { const l = r * 0.3 + g * 0.59 + b * 0.11; const p = l > MEADOW.PALE ? 1 + (MEADOW.PALE / l - 1) * MEADOW.PULL : 1; return [r, g, b].map((v, i) => p * (v + (l * hue[i] - v) * MEADOW.K)); };
const c3 = (a) => `vec3(${a.map((v) => v.toFixed(3)).join(', ')})`;
export const COVER_PARS = `
  uniform vec3 meadowK;
float gcH = 0.0; vec2 gcTree = vec2(1.0);
float gcHash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
`;
// one look at the painted grain (src/sward-paint.js) per pixel, shared by every surface below; gone by FAR
export const GRAIN = { FROM: 20, FAR: 60, K: 1.4, STRAW: [1.32, 1.08, 0.52], GREEN: [0.8, 1.04, 0.86], DRY: [1.2, 1.03, 0.78], THIN: 0.55 };
const grain = (ch) => `(${(1 - GRAIN.K / 2).toFixed(2)} + ${GRAIN.K.toFixed(2)} * sw.${ch})`;     // averages 1
export const GRAIN_MAP = `
  float swf = 1.0 - smoothstep(${GRAIN.FROM.toFixed(1)}, ${GRAIN.FAR.toFixed(1)}, camD); vec4 sw = vec4(0.5, 0.5, 0.5, 0.0);
  if (swf > 0.0) sw = mix(sw, texture2D(swardMap, vWorldP.xz * ${(1 / SWARD.M).toFixed(5)}), swf);
  // grass: lit blades over dark roots, green and sun-dried ones
  #define GRASS_C(c) ((c) * ${grain('r')} * mix(${c3(GRAIN.GREEN)}, ${c3(GRAIN.DRY)}, clamp(sw.b * 0.7 + dn * 0.6 - 0.15, 0.0, 1.0)))
  // open soil: crumbs and gravel, with thin dry grass over it in patches
  #define SOIL_C(c, l) mix(mix((c) * ${grain('g')}, vec3((l) * 1.15) * ${grain('g')}, sw.a * 0.6), (l) * ${c3(GRAIN.STRAW)} * ${grain('r')}, ${GRAIN.THIN.toFixed(2)} * smoothstep(0.42, 0.68, sw.r * 0.5 + dn * 0.55 - 0.02))
`;
export const COVER_MAP = `
  #ifdef GROUND_COVER
  float cfade = (1.0 - smoothstep(${COVER.NEAR[0].toFixed(1)}, ${COVER.NEAR[1].toFixed(1)}, camD)) * (1.0 - smoothstep(0.5, 0.8, duffK));   // (not under the forest floor)
  if (cfade > 0.0) {
    vec3 pc = diffuseColor.rgb;
    float lumC = dot(pc, vec3(0.3, 0.59, 0.11)), mxC = max(pc.r, max(pc.g, pc.b)), satC = mxC > 0.0 ? (mxC - min(pc.r, min(pc.g, pc.b))) / mxC : 0.0;
    float litter = smoothstep(${COVER.DARK[1].toFixed(3)}, ${COVER.DARK[0].toFixed(3)}, lumC);
    float veg = (1.0 - litter) * smoothstep(${COVER.VEG[0].toFixed(3)}, ${COVER.VEG[1].toFixed(3)}, pc.g / max(max(pc.r, pc.b), 1e-4));
    float stone = (1.0 - litter) * (1.0 - veg) * smoothstep(${COVER.STONE[0].toFixed(3)}, ${COVER.STONE[1].toFixed(3)}, lumC) * (1.0 - smoothstep(${(COVER.SAT * 0.6).toFixed(3)}, ${COVER.SAT.toFixed(3)}, satC));
    float soil = max(0.0, 1.0 - veg - stone - litter);
    vec2 gp = vWorldP.xz;
    // each surface is worked out only where the photo shows some of it: most spots are one or two of the four
    vec3 cov = vec3(0.0); float ch = 0.0;
    float pale = lumC > ${MEADOW.PALE.toFixed(3)} ? mix(1.0, ${MEADOW.PALE.toFixed(3)} / lumC, ${MEADOW.PULL.toFixed(2)}) : 1.0;
    // grass
    if (veg > 0.0) {
      // (the photo's pale, blue-grey haze taken off: a meadow at your wheels is green to straw)
      vec3 gpc = pale * mix(pc, lumC * meadowK, ${MEADOW.K.toFixed(2)});
      cov += GRASS_C(gpc) * veg; ch += sw.r * 0.03 * veg;
    }
    // stone: pebbles on a 20 cm grid, each its own shade, over grit
    if (stone > 0.0) {
      vec2 sq = gp * 5.0, cid = floor(sq), cf = fract(sq) - 0.5;
      float hs = gcHash(cid);
      float peb = (1.0 - smoothstep(0.16, 0.32, length(cf - (vec2(fract(hs * 7.13), fract(hs * 3.71)) - 0.5) * 0.36))) * step(0.25, hs);
      float grit = texture2D(detailMap, gp * 2.3).r;
      vec3 stoneC = pc * mix(0.8 + grit * 0.3, 0.92 + hs * 0.38, peb);
      cov += stoneC * stone; ch += (peb * 0.03 + grit * 0.006) * stone;
    }
    // forest floor: needles and twigs, a fine warm speckle
    if (litter > 0.0) {
      float sp = texture2D(detailMap, gp * 3.7).r, sp2 = texture2D(detailMap, gp * vec2(9.0, 1.4)).r;
      vec3 litC = pc * (0.55 + sp * 0.55 + sp2 * 0.3) * vec3(1.07, 0.98, 0.88);
      cov += litC * litter; ch += (sp * 0.008 + sp2 * 0.006) * litter;
    }
    // soil: crumbly, with small clods
    if (soil > 0.0) {
      cov += SOIL_C(pale * mix(pc, lumC * ${c3(MEADOW.SOIL.HUE)}, ${MEADOW.SOIL.K.toFixed(2)}), pale * lumC) * soil; ch += (sw.g * 0.014 + sw.a * 0.012) * soil;
    }
    diffuseColor.rgb = mix(diffuseColor.rgb, cov, cfade);
    gcH = ch * cfade;
  }
  #else
  // Low: the same colours and grain, without stone, bump and the photo-dark litter
  float mfade = 1.0 - smoothstep(${COVER.NEAR[0].toFixed(1)}, ${COVER.NEAR[1].toFixed(1)}, camD);
  if (mfade > 0.0) {
    vec3 pc = diffuseColor.rgb;
    float lumC = dot(pc, vec3(0.3, 0.59, 0.11)), pale = lumC > ${MEADOW.PALE.toFixed(3)} ? mix(1.0, ${MEADOW.PALE.toFixed(3)} / lumC, ${MEADOW.PULL.toFixed(2)}) : 1.0;
    float veg = smoothstep(${COVER.VEG[0].toFixed(3)}, ${COVER.VEG[1].toFixed(3)}, pc.g / max(max(pc.r, pc.b), 1e-4));
    vec3 near = mix(SOIL_C(mix(pc, lumC * ${c3(MEADOW.SOIL.HUE)}, ${MEADOW.SOIL.K.toFixed(2)}), lumC), GRASS_C(mix(pc, lumC * meadowK, ${MEADOW.K.toFixed(2)})), veg);
    diffuseColor.rgb = mix(pc, pale * near, mfade * smoothstep(${COVER.DARK[0].toFixed(3)}, ${COVER.DARK[1].toFixed(3)}, lumC));
  }
  #endif
`;
// Under the trees the ground is forest floor: brown needles and leaf mould with moss on it, whatever the photo of the
// canopy above (or the pale, washed-out ground beside it) says. How much: the share of the sky the crowns there hide
// (treeShade, src/treeshade.js), so it follows the drawn trees, on every quality.
export const LITTER = { FROM: 0.97, FULL: 0.74, K: 0.82, DUFF: [0.115, 0.075, 0.043], DRY: [0.21, 0.145, 0.085], MOSS: [0.075, 0.105, 0.03] };
export const litterShare = (sky) => { const t = Math.min(1, Math.max(0, (LITTER.FROM - sky) / (LITTER.FROM - LITTER.FULL))); return LITTER.K * t * t * (3 - 2 * t); };
// Where the photo is darker than any soil (LUM: nothing of it left at the first, FULL by the second) it shows a crown or a
// shadow, not the ground: shaded again by the drawn trees it went black. Near the rider that is forest floor too, and the
// tufts on it are GRASS. (Further off the photo stays as it is: from there you do see the crowns.)
export const SHADOWED = { LUM: [0.05, 0.016], K: 0.85, GRASS: [0.062, 0.088, 0.032] };
export const shadowShare = (lum) => SHADOWED.K * (1 - sm(SHADOWED.LUM[1], SHADOWED.LUM[0], lum));
// how much, worked out before COVER_MAP (which leaves out what this covers)
export const LITTER_K = `gcTree = treeShade(vWorldP); float duffK = ${LITTER.K.toFixed(2)} * smoothstep(${LITTER.FROM.toFixed(2)}, ${LITTER.FULL.toFixed(2)}, gcTree.y);
        duffK = max(duffK, ${SHADOWED.K.toFixed(2)} * (1.0 - smoothstep(${SHADOWED.LUM[1].toFixed(3)}, ${SHADOWED.LUM[0].toFixed(3)}, dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)))) * (1.0 - smoothstep(${COVER.NEAR[0].toFixed(1)}, ${COVER.NEAR[1].toFixed(1)}, camD)));`;
// the light loop's own look-up of the tree shade: the ground has it already (gcTree)
export const groundLights = (chunk) => chunk.replace(/vec2 treeSS = treeShade\([^;]*;/, 'vec2 treeSS = gcTree;');
export const LITTER_MAP = `
  {
    if (duffK > 0.0) {
      // needles lie every way, like the blades of the painted grain; moss keeps to the damp patches
      float patchy = dn, needles = sw.r;
      float moss = smoothstep(0.5, 0.36, patchy * 0.8 + needles * 0.2);
      vec3 duff = mix(mix(${c3(LITTER.DUFF)}, ${c3(LITTER.DRY)}, smoothstep(0.35, 0.65, patchy * 0.5 + needles * 0.5)), ${c3(LITTER.MOSS)}, moss * 0.8) * (0.4 + 1.2 * needles);
      diffuseColor.rgb = mix(diffuseColor.rgb, duff, duffK);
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
    Nw = normalize(abs(det) * Nw - grad);
    normal = normalize((viewMatrix * vec4(Nw, 0.0)).xyz);
  }
  #endif
`;
