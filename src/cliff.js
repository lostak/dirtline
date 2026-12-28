// Rock walls. A satellite photo looks straight down, so on a cliff each of its pixels smears into a streak many metres
// tall. Steep ground is drawn as rock instead: the photo's own colour averaged over some metres (red in Moab, grey in
// Squamish). Red rock is sandstone, laid down in beds a few metres thick whose top edges catch the light; grey rock is
// massive: streaked by water, split by long wandering cracks that run mostly up and down, with no level lines in it.
// Pure: strings for the ground shader (src/world.js) and JS twins for the loose rock (src/crags.js) and the tests.
import { photoAlbedo, srgbToLinear } from './phototrue.js';
import { MEADOW, REDLAND } from './groundcover.js';

export const CLIFF = {
  FROM: 0.75, FULL: 0.58,          // up part of the ground's normal: where rock starts (41 degrees: grass holds on to an alp's side up to there), where it is all rock (55)
  LEAST: 0.04,                     // less of it than this is none: most of a hillside is spared the looking
  K: 0.93,                         // how much of the photo's sharp detail the rock covers there
  BLUR: 4,                         // mip levels the photo is averaged by
  LUM: [0.11, 0.42],               // the averaged photo's brightness is kept within this (linear): shadows are not dark rock
  BLUE: 1.02,                      // most blue over red: what the sky puts in a photo's shadows is not in the rock
  GREEN: 1.0,                      // most green over the mean of red and blue: nor are the bushes
  GREY: 0.25,                      // share of plain grey stone in it
  BEDS: [[3.4, 7], [15, 34]],      // m: thickness of a bed and length of its blocks, the small ones and the great ones
  SAG: 16,                         // m the beds rise and dip
  RED: [1.1, 1.35],                // red over green (linear) of the wall: from massive rock .. to beds
  SLAB: [90, 330], CHIP: [19, 47], // m: how far the wall's great streaks and its small breaks repeat, along and up it
  LEAN: 0.22,                      // m the cracks lean over in every metre up
  CRACK: [0.006, 0.012, 0.5, 0.4], // how far from a half the noise is in a crack, more per metre a pixel covers; how much darker the great and the small ones are
  RAGGED: [0.22, 0.12],            // how far the breaks and the grain push a crack off its line
  GRAIN: [0.5, 1.0],               // the ground's own grain on the wall, near by: from .. and by
  // a grey wall near by wears the boulders' painted face (src/rock-paint.js), chipped and cracked, and in green country what grows on it
  NIGH: [90, 300],                 // m from the camera: all of it .. none
  FACE: [7.3, 31],                 // m: how far the chips and the blocks repeat
  EVEN: 0.6,                       // how far the great streaks (light and dark over a hundred metres) give way to that
  MOSS: { FROM: 0.5, FULL: 0.62, UP: 0.9, K: 0.86, HUE: [0.105, 0.145, 0.045], DRY: [0.98, 1.12] },   // where the noise lets it grow, how much more the gentler the wall, how thick; its colour; none where the grass is straw (red over green)
};
// Red rock country (Sedona, Moab, Fruita): from the air its walls are streaks of scrub, haze and shadow, and the land far off is too
// coarse to be steep, so the mesas there were green-grey dunes. There a wall is sandstone whatever the photo says, in thick
// layers that lie level right through every mesa in sight: most of them iron-red, some of them pale buff.
export const MESA = {
  LAYER: 58, WAVE: 0.16,           // m thick, and how far (in layers) they rise and dip over the kilometres
  BUFF: 0.7,                       // a layer is buff when its number is over this
  HUES: [[1.86, 0.70, 0.36], [1.36, 0.95, 0.60]], TONE: [0.72, 0.5],   // the two colours (over their brightness); how light a layer is: from .. and by
  BEDS: 4, BED: 0.6,               // beds in a layer, and how far they differ in tone, far off
  K: 0.8, LIGHT: [0.2, 0.74], GLARE: 0.8,      // how far the photo's own colour gives way; how light the stone is, and how far that goes over the photo's shade
  PLAIN: 650,                      // m: past here only the great beds still show, and the wall is drawn without its chips and small beds
  FAR: [500, 2200], EASE: 0.17,    // from here to here (m) rock starts on gentler ground: how much more the normal may point up
  // hard beds and soft ones take turns up a butte: the hard ones stand as cliffs, on the soft ones scrub grows on the rubble between
  LEDGE: 2, HARD: [0.36, 0.46, 0.94], RAGGED: 0.5,     // of each to a layer; from where in it (0 .. 1) to where it is hard; how far their edges wander
  STAND: [0.16, 0.06], SHEER: 0.5, NIGH: [45, 170],    // how much gentler the ground is that a hard one still makes a cliff of, how much steeper a soft one; how sharply it begins; m from the camera: none .. all of it
};
const f = (v) => v.toFixed(3), lumOf = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
// the rock's colour from the averaged photo's (linear, before photoTrue)
export function rockColor([r, g, b]) {
  b = Math.min(b, r * CLIFF.BLUE); g = Math.min(g, (r + b) / 2 * CLIFF.GREEN);
  const l = Math.max(1e-4, lumOf([r, g, b])), k = Math.min(CLIFF.LUM[1], Math.max(CLIFF.LUM[0], l)) / l, L = l * k;
  return [r, g, b].map((v) => v * k + (L - v * k) * CLIFF.GREY);
}
// Loose stone (the trail's own, boulders in the woods): the colour of the local rock, linear, before photoTrue. tint: the
// open ground of the photo there, sRGB bytes, or null until it is in (its .red: how much of it is iron-red sandstone, src/soil.js redStone); tone 0..1: some stones are darker than others
export const STONE = { GREY: [0.36, 0.2], LOCAL: 0.7, LIGHT: 0.75, LUM: [0.075, 0.27] };
export function stoneColor(tint, tone) {
  const v = STONE.GREY[0] + tone * STONE.GREY[1], out = [v, v * 0.97, v * 0.93].map(srgbToLinear);        // weathered grey
  if (!tint) return out;
  const own = lumOf(out), c = photoAlbedo(rockColor(tint.map((u) => srgbToLinear(u / 255)))), l = lumOf(c), T = tint.map((u) => srgbToLinear(u / 255)), tl = Math.max(1e-4, lumOf(T)), k = tint.red || 0;
  const L = Math.min(STONE.LUM[1], Math.max(STONE.LUM[0], own + (l * (0.7 + 0.5 * tone) - own) * STONE.LIGHT));
  return out.map((g, i) => L * (g / own + (c[i] / l + (T[i] / tl - c[i] / l) * k - g / own) * (STONE.LOCAL + (0.92 - STONE.LOCAL) * k)));
}
// how much of a wall of this colour (rockColor's) is bedded sandstone rather than massive rock
export const bedShare = ([r, g]) => { const t = Math.min(1, Math.max(0, (r / Math.max(g, 1e-4) - CLIFF.RED[0]) / (CLIFF.RED[1] - CLIFF.RED[0]))); return t * t * (3 - 2 * t); };
export const cliffShare = (up) => { const t = Math.min(1, Math.max(0, (up - CLIFF.FROM) / (CLIFF.FULL - CLIFF.FROM))); return t * t * (3 - 2 * t); };

// 0 .. 1: how much of red rock country it is where the rider is, out of the hue the bare earth has there (src/groundcover.js earthHue)
const redEarth = [MEADOW.SOIL.HUE[0] / MEADOW.SOIL.HUE[1], REDLAND[0] / REDLAND[1]];
export const mesaShare = (hue) => Math.min(1, Math.max(0, (hue[0] / hue[1] - redEarth[0]) / (redEarth[1] - redEarth[0])));
const v3 = (c) => `vec3(${c.map((v) => v.toFixed(3)).join(', ')})`;
export const CLIFF_PARS = `
  vec3 rockColor(vec3 c) {
    c.b = min(c.b, c.r * ${f(CLIFF.BLUE)}); c.g = min(c.g, (c.r + c.b) * ${f(CLIFF.GREEN / 2)});
    float l = max(1e-4, dot(c, vec3(0.3, 0.59, 0.11))), L = clamp(l, ${f(CLIFF.LUM[0])}, ${f(CLIFF.LUM[1])});
    return mix(c * (L / l), vec3(L), ${f(CLIFF.GREY)});
  }
  float cliffHash(float a, float b) { vec3 q = fract(vec3(a, b, a) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  // the colour of the layer at p (m), over the rock's brightness; w: light and dark of the beds in it, seen from far off (px as below)
  vec3 mesaLayer(vec3 p, float px, out float w) {
    float v = p.y * ${(1 / MESA.LAYER).toFixed(5)} + ${f(MESA.WAVE)} * sin((p.x + p.z * 1.3) * 0.0013), id = floor(v), fr = v - id, h = cliffHash(id, 5.3), b = fr * ${f(MESA.BEDS)}, n = floor(b); b -= n;
    w = 1.0 + (${f(MESA.BED)} * (fract(h * 13.7 + n * 0.618) - 0.55) - 0.4 * max(0.0, 1.0 - b * 4.0) + 0.05) * clamp(1.5 - px * ${f(2 * MESA.BEDS / MESA.LAYER)}, 0.0, 1.0);
    return (h > ${f(MESA.BUFF)} ? ${v3(MESA.HUES[1])} : ${v3(MESA.HUES[0])}) * (${f(MESA.TONE[0])} + ${f(MESA.TONE[1])} * fract(h * 7.3));
  }
  // how much gentler (> 0) or steeper (< 0) the ground has to be here to be a cliff. n: noise, for the edges
  float mesaLedge(vec3 p, float n) {
    float fr = fract((p.y * ${(1 / MESA.LAYER).toFixed(5)} + ${f(MESA.WAVE)} * sin((p.x + p.z * 1.3) * 0.0013)) * ${f(MESA.LEDGE)} + (n - 0.5) * ${f(MESA.RAGGED)});
    return mix(${f(-MESA.STAND[1])}, ${f(MESA.STAND[0])}, smoothstep(${f(MESA.HARD[0])}, ${f(MESA.HARD[1])}, fr) * (1.0 - smoothstep(${f(MESA.HARD[2])}, 1.0, fr)));
  }
  // beds H m thick cut into blocks about W m long: each bed's lip catches the light, its foot and the joints between the
  // blocks are in shadow, no two blocks are the same tone. px: metres a pixel covers (finer than that fades out)
  float rockBeds(vec2 p, float H, float W, float px) {
    float v = p.y / H + 0.3 * sin(p.y / H * 1.7), id = floor(v), fr = v - id, h = cliffHash(id, H), u = p.x / (W * (0.55 + 0.9 * h)) + h * 17.0, uid = floor(u), fu = u - uid, e = px / H;
    float lit = 1.0 + 0.3 * smoothstep(0.72, 0.95, fr) - 0.48 * (1.0 - smoothstep(0.02, 0.24 + e, fr)), gap = max(step(0.45, h), smoothstep(0.0, 0.05 + px / W, min(fu, 1.0 - fu)));
    return mix(1.0, lit * mix(0.62, 1.0, gap) * (0.8 + 0.4 * cliffHash(id * 7.0 + 3.0, h < 0.45 ? uid : 0.0)), clamp(1.5 - 2.0 * e, 0.0, 1.0));
  }
  // a crack wherever the noise passes a half: lines that wander, fork and end like real ones. w: how wide
  float crackAt(float n, float w) { return 1.0 - smoothstep(0.0, w, abs(n - 0.5)); }
  // light and dark on a wall at p (metres along it, metres up): red > 0 has beds, red < 1 is massive. px as above
  float rockFace(vec2 p, float px, float red, float dn) {
    float f = 0.0;
    if (red > 0.0) {
      float sag = texture2D(detailMap, p * vec2(0.004, 0.006)).r, chip = texture2D(detailMap, p * vec2(0.031, 0.043) + 0.3).r;
      vec2 q = vec2(p.x + chip * 9.0, p.y + sag * ${f(CLIFF.SAG)} + chip * 3.2);        // beds dip and swell, edges are chipped
      f += rockBeds(q, ${f(CLIFF.BEDS[0][0])}, ${f(CLIFF.BEDS[0][1])}, px) * rockBeds(q, ${f(CLIFF.BEDS[1][0])}, ${f(CLIFF.BEDS[1][1])}, px) * (0.72 + 0.62 * chip) * red;
    }
    if (red < 1.0) {
      vec2 q = vec2(p.x + p.y * ${f(CLIFF.LEAN)}, p.y);
      float slab = texture2D(detailMap, q * vec2(${(1 / CLIFF.SLAB[0]).toFixed(5)}, ${(1 / CLIFF.SLAB[1]).toFixed(5)})).r;
      float chip = texture2D(detailMap, (q + vec2(slab * 14.0, 0.0)) * vec2(${(1 / CLIFF.CHIP[0]).toFixed(5)}, ${(1 / CLIFF.CHIP[1]).toFixed(5)}) + 0.37).r;
      float far = clamp(1.6 - px * 0.22, 0.0, 1.0), near = clamp(1.4 - px * 0.9, 0.0, 1.0), w = ${f(CLIFF.CRACK[0])} + px * ${f(CLIFF.CRACK[1])};        // gone before they blur into one grey
      float rough = (chip - 0.5) * ${f(CLIFF.RAGGED[0])} + (dn - 0.5) * ${f(CLIFF.RAGGED[1])} * near;
      f += (0.27 + 1.46 * slab) * (0.62 + 0.76 * chip) * (1.0 - ${f(CLIFF.CRACK[2])} * far * crackAt(slab + rough, w)) * (1.0 - ${f(CLIFF.CRACK[3])} * near * crackAt(chip + rough * 0.7, w * 1.5)) * (1.0 - red);
    }
    return f;
  }
  // the painted rock at p (m along the wall, m up it): its brightness (a half is the wall's own), what stands out, blotches
  vec3 wallNigh(vec2 p) {
    vec4 a = texture2D(rockMap, p * ${(1 / CLIFF.FACE[0]).toFixed(5)}), b = texture2D(rockMap, p.yx * ${(1 / CLIFF.FACE[1]).toFixed(5)} + 0.3);
    return vec3((0.3 + 1.4 * a.r) * (0.35 + 1.3 * b.r), a.a, a.b * 0.35 + b.b * 0.65);
  }`;
// after the photo's and the ground cover's colour; needs wn (the world normal), camD, vWorldP, dn and dfade (the grain and how much of it shows)
export const CLIFF_MAP = `
        float mesa = clamp((earthK.r / earthK.g - ${f(redEarth[0])}) * ${f(1 / (redEarth[1] - redEarth[0]))}, 0.0, 1.0);
        float ledge = 0.0;
        if (mesa > 0.05 && wn.y < ${f(CLIFF.FROM + MESA.STAND[0])} && camD > ${f(MESA.NIGH[0])}) ledge = mesaLedge(vWorldP, texture2D(detailMap, vWorldP.xz * 0.009 + vWorldP.y * 0.003).r) * smoothstep(${f(MESA.NIGH[0])}, ${f(MESA.NIGH[1])}, camD);
        float steep = ${f(CLIFF.K)} * smoothstep(${f(CLIFF.FROM)}, ${f(CLIFF.FULL)} + ${f(MESA.SHEER)} * max(ledge, 0.0), wn.y - mesa * max(${f(MESA.EASE)} * smoothstep(${f(MESA.FAR[0])}, ${f(MESA.FAR[1])}, camD) * step(0.0, ledge), ledge));
        steep = (steep - ${f(CLIFF.LEAST)}) / ${f(1 - CLIFF.LEAST)};
        if (steep > mesa * 0.05) {
          vec3 rock = rockColor(texture2D(map, vMapUv, ${CLIFF.BLUR.toFixed(1)}).rgb);
          float red = smoothstep(${f(CLIFF.RED[0])}, ${f(CLIFF.RED[1])}, rock.r / max(rock.g, 1e-4));
          float beds = 1.0;
          if (mesa > 0.0) { rock = mix(rock, mix(dot(rock, vec3(0.3, 0.59, 0.11)), ${f(MESA.LIGHT[0])}, ${f(MESA.LIGHT[1])}) * mesaLayer(vWorldP, camD * 0.0016, beds), mesa * ${f(MESA.K)}); red = max(red, min(1.0, mesa * 1.6)); }
          float nigh = (1.0 - red) * (1.0 - smoothstep(${f(CLIFF.NIGH[0])}, ${f(CLIFF.NIGH[1])}, camD)), side = smoothstep(0.43, 0.57, abs(wn.x) / (abs(wn.x) + abs(wn.z) + 1e-4)), face = 0.0;
          if (mesa * camD > ${f(MESA.PLAIN)}) face = beds;
          else {
          if (side < 1.0) face += rockFace(vWorldP.xy, camD * 0.0016, red, dn) * (1.0 - side);
          if (side > 0.0) face += rockFace(vWorldP.zy, camD * 0.0016, red, dn) * side; }
          if (nigh > 0.0) {
            vec3 w = vec3(0.0); if (side < 1.0) w += wallNigh(vWorldP.xy) * (1.0 - side); if (side > 0.0) w += wallNigh(vWorldP.zy) * side;
            face = mix(face, mix(face, 1.0, ${f(CLIFF.EVEN)}) * w.x, nigh);
            float green = smoothstep(${f(CLIFF.MOSS.FROM)}, ${f(CLIFF.MOSS.FULL)}, w.z + (wn.y - 0.6) * ${f(CLIFF.MOSS.UP)} + (w.y - 0.6) * 0.25) * (1.0 - smoothstep(${f(CLIFF.MOSS.DRY[0])}, ${f(CLIFF.MOSS.DRY[1])}, meadowK.r / meadowK.g)) * ${f(CLIFF.MOSS.K)} * nigh;
            rock = mix(rock, ${v3(CLIFF.MOSS.HUE)} * (0.4 + 1.2 * dn) / max(face, 0.2) * (0.55 + 0.45 * face), green);
          }
          rock *= face; rock /= 1.0 + mesa * ${f(MESA.GLARE)} * rock.r * rock.r;   // (red that is too light turns pink)
          diffuseColor.rgb = mix(diffuseColor.rgb, rock * mix(1.0, ${f(CLIFF.GRAIN[0])} + dn * ${f(CLIFF.GRAIN[1])}, dfade), steep); matRock = max(matRock, steep);
        }`;

// Shade in an aerial photo is lit by the sky, so it is blue: under trees and on hills' far sides the riding ground looked
// like pools of water. Where dark ground is bluer than it is red or green, the blue comes out (lakes are drawn as water).
export const SHADE_BLUE = { DARK: [0.05, 0.16], LEFT: 0.72 };
export function unblue([r, g, b]) {
  const t = Math.min(1, Math.max(0, (SHADE_BLUE.DARK[1] - lumOf([r, g, b])) / (SHADE_BLUE.DARK[1] - SHADE_BLUE.DARK[0]))), most = Math.max(r, g) * SHADE_BLUE.LEFT;
  return b > most ? [r + (b - most) * 0.35 * t, g + (b - most) * 0.2 * t, b + (most - b) * t] : [r, g, b];
}
// And a slope that lay in the hill's own shade when the photo was taken is next to black in it, even now that the sun is on it.
// That comes up part of the way (POW of what is missing up to L, at most GAIN times); leaves are dark by themselves: LEAF, green over red.
// Past FAR m it is the photo's own again, as in the land beyond the tiles.
export const SHADE_LIFT = { L: 0.09, POW: 0.72, GAIN: 5.5, LEAF: [1.12, 1.4], FAR: [1200, 2200] };
export function unshade([r, g, b], d = 0) {
  const S = SHADE_LIFT, l = lumOf([r, g, b]), ramp = (a, z, x) => Math.min(1, Math.max(0, (x - a) / (z - a))); if (l >= S.L) return [r, g, b];
  const k = 1 + (Math.min(S.GAIN, (S.L / Math.max(l, 1e-4)) ** S.POW) - 1) * (1 - ramp(...S.LEAF, g / Math.max(r, 1e-4))) * (1 - ramp(...S.FAR, d)); return [r * k, g * k, b * k];
}
// No leaf and no meadow is an emerald: a living green has at least so much red to its green (linear). Some countries' photos are worked up
// until the red is next to gone (Les 2 Alpes, Saalbach, Finale), and from across a valley, with the blue of the air before them, their
// woods stood there teal. The brightness stays. LAND: of the photo; CROWN: of a tree's albedo (src/farforest.js)
export const GREENEST = { LAND: 0.56, CROWN: 0.74 };
export function natural([r, g, b], k) { const w = Math.max(r, g * k), f = lumOf([r, g, b]) / Math.max(1e-5, lumOf([w, g, b])); return [w * f, g * f, b * f]; }
export const natureGlsl = (v, k) => `{ float red = max(${v}.r, ${v}.g * ${f(k)}); ${v} *= dot(${v}, vec3(0.3, 0.59, 0.11)) / max(1e-5, dot(vec3(red, ${v}.gb), vec3(0.3, 0.59, 0.11))) * vec3(red / max(${v}.r, 1e-5), 1.0, 1.0); }`;
export const UNBLUE_MAP = `
        { vec3 pc = diffuseColor.rgb; float most = max(pc.r, pc.g) * ${f(SHADE_BLUE.LEFT)}, over = max(0.0, pc.b - most) * clamp((${f(SHADE_BLUE.DARK[1])} - dot(pc, vec3(0.3, 0.59, 0.11))) / ${f(SHADE_BLUE.DARK[1] - SHADE_BLUE.DARK[0])}, 0.0, 1.0);
          diffuseColor.rgb += over * vec3(0.35, 0.2, -1.0);
          pc = diffuseColor.rgb; float sl = dot(pc, vec3(0.3, 0.59, 0.11));
          if (sl < ${f(SHADE_LIFT.L)}) diffuseColor.rgb *= 1.0 + (min(${f(SHADE_LIFT.GAIN)}, pow(${f(SHADE_LIFT.L)} / max(sl, 1e-4), ${f(SHADE_LIFT.POW)})) - 1.0)
            * (1.0 - clamp((pc.g / max(pc.r, 1e-4) - ${f(SHADE_LIFT.LEAF[0])}) / ${f(SHADE_LIFT.LEAF[1] - SHADE_LIFT.LEAF[0])}, 0.0, 1.0)) * (1.0 - clamp((distance(vWorldP, cameraPosition) - ${f(SHADE_LIFT.FAR[0])}) / ${f(SHADE_LIFT.FAR[1] - SHADE_LIFT.FAR[0])}, 0.0, 1.0)); }`;
