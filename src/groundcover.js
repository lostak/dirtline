// Ground cover up close: the satellite photo is ~0.3-0.6 m a pixel, so within a few tens of metres of the rider it
// turns to smooth colour. This reads what the photo shows at each spot (grass, bare stone and scree, dark forest
// floor, soil) and paints that surface's fine detail into it: grass blades combed in patches, pebbles, needle
// litter, crumbly soil. The same detail gives a small height that bump-lights the ground, so a low sun rakes
// across it. Only near the rider, on Medium and High (QUALITY.cover); the photo's own colour is kept on average.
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
export const MEADOW = { K: 0.68, HUE: [0.96, 1.16, 0.42], SOIL: { K: 0.55, HUE: [1.34, 0.96, 0.6] }, PALE: 0.12, PULL: 0.5 };
export const meadow = ([r, g, b]) => { const l = r * 0.3 + g * 0.59 + b * 0.11; const p = l > MEADOW.PALE ? 1 + (MEADOW.PALE / l - 1) * MEADOW.PULL : 1; return [r, g, b].map((v, i) => p * (v + (l * MEADOW.HUE[i] - v) * MEADOW.K)); };
const c3 = (a) => `vec3(${a.map((v) => v.toFixed(3)).join(', ')})`;
export const COVER_PARS = `
float gcH = 0.0; vec2 gcTree = vec2(1.0);
float gcHash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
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
    // grass: blades as fine streaks, combed a different way in each patch, lush and sun-dried clumps
    if (veg > 0.0) {
      float clump = texture2D(detailMap, gp * 0.26).r, ang = clump * 6.2832;
      vec2 gq = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * gp;
      float blades = texture2D(detailMap, gq * vec2(4.7, 1.5)).r * 0.55 + texture2D(detailMap, gq * vec2(11.0, 3.6)).r * 0.45;
      // (the photo's pale, blue-grey haze taken off: a meadow at your wheels is green to straw)
      vec3 gpc = pale * mix(pc, lumC * ${c3(MEADOW.HUE)}, ${MEADOW.K.toFixed(2)});
      vec3 grassC = gpc * (0.55 + blades * 0.85) * mix(vec3(1.1, 1.03, 0.8), vec3(0.85, 1.03, 0.97), clump);
      cov += grassC * veg; ch += blades * 0.03 * veg;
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
      float clod = texture2D(detailMap, gp * 1.6).r;
      vec3 soilC = pale * mix(pc, lumC * ${c3(MEADOW.SOIL.HUE)}, ${MEADOW.SOIL.K.toFixed(2)}) * (0.75 + clod * 0.5);
      cov += soilC * soil; ch += clod * 0.012 * soil;
    }
    diffuseColor.rgb = mix(diffuseColor.rgb, cov, cfade);
    gcH = ch * cfade;
  }
  #else
  // Low: the same true colours without the fine detail
  float mfade = 1.0 - smoothstep(${COVER.NEAR[0].toFixed(1)}, ${COVER.NEAR[1].toFixed(1)}, camD);
  if (mfade > 0.0) {
    vec3 pc = diffuseColor.rgb;
    float lumC = dot(pc, vec3(0.3, 0.59, 0.11)), pale = lumC > ${MEADOW.PALE.toFixed(3)} ? mix(1.0, ${MEADOW.PALE.toFixed(3)} / lumC, ${MEADOW.PULL.toFixed(2)}) : 1.0;
    float veg = smoothstep(${COVER.VEG[0].toFixed(3)}, ${COVER.VEG[1].toFixed(3)}, pc.g / max(max(pc.r, pc.b), 1e-4));
    vec3 near = mix(mix(pc, lumC * ${c3(MEADOW.SOIL.HUE)}, ${MEADOW.SOIL.K.toFixed(2)}), mix(pc, lumC * ${c3(MEADOW.HUE)}, ${MEADOW.K.toFixed(2)}), veg);
    diffuseColor.rgb = mix(pc, pale * near, mfade * smoothstep(${COVER.DARK[0].toFixed(3)}, ${COVER.DARK[1].toFixed(3)}, lumC));
  }
  #endif
`;
// Under the trees the ground is forest floor: brown needles and leaf mould with moss on it, whatever the photo of the
// canopy above (or the pale, washed-out ground beside it) says. How much: the share of the sky the crowns there hide
// (treeShade, src/treeshade.js), so it follows the drawn trees, on every quality.
export const LITTER = { FROM: 0.97, FULL: 0.74, K: 0.82, DUFF: [0.115, 0.075, 0.043], DRY: [0.21, 0.145, 0.085], MOSS: [0.075, 0.105, 0.03] };
export const litterShare = (sky) => { const t = Math.min(1, Math.max(0, (LITTER.FROM - sky) / (LITTER.FROM - LITTER.FULL))); return LITTER.K * t * t * (3 - 2 * t); };
// how much, worked out before COVER_MAP (which leaves out what this covers)
export const LITTER_K = `gcTree = treeShade(vWorldP); float duffK = ${LITTER.K.toFixed(2)} * smoothstep(${LITTER.FROM.toFixed(2)}, ${LITTER.FULL.toFixed(2)}, gcTree.y);`;
// the light loop's own look-up of the tree shade: the ground has it already (gcTree)
export const groundLights = (chunk) => chunk.replace(/vec2 treeSS = treeShade\([^;]*;/, 'vec2 treeSS = gcTree;');
export const LITTER_MAP = `
  {
    if (duffK > 0.0) {
      #ifdef GROUND_COVER
      vec2 dp = vWorldP.xz;
      // needles lie every way: short streaks, combed one way or across it by patches; moss keeps to the damp patches
      float patchy = texture2D(detailMap, dp * 0.15).r;
      float needles = 0.5;   // (past 60 m they are finer than a pixel)
      if (camD < 60.0) needles = mix(mix(texture2D(detailMap, vec2(dp.x * 0.8 + dp.y * 0.6, dp.y * 0.8 - dp.x * 0.6) * vec2(4.1, 2.3)).r, texture2D(detailMap, vec2(dp.y - dp.x * 0.3, dp.x + dp.y * 0.3) * vec2(3.8, 2.4) + 0.37).r, smoothstep(0.42, 0.58, patchy)), 0.5, smoothstep(35.0, 60.0, camD));
      #else
      float patchy = dn, needles = fine;   // Low: the ground's own two looks at the grain
      #endif
      float moss = smoothstep(0.5, 0.36, patchy * 0.8 + needles * 0.2);
      vec3 duff = mix(mix(${c3(LITTER.DUFF)}, ${c3(LITTER.DRY)}, smoothstep(0.35, 0.65, patchy * 0.5 + needles * 0.5)), ${c3(LITTER.MOSS)}, moss * 0.8) * (0.55 + 0.9 * needles);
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
