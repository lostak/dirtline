// Rock walls. A satellite photo looks straight down, so on a cliff each of its pixels smears into a streak many metres
// tall. Steep ground is drawn as rock instead: the photo's own colour averaged over some metres (red in Moab, grey in
// Squamish), broken by bedding (beds a few metres thick, their top edges catching the light) and upright joints.
// Pure: strings for the ground shader (src/world.js) and JS twins for the loose rock (src/crags.js) and the tests.
export const CLIFF = {
  FROM: 0.8, FULL: 0.62,           // up part of the ground's normal: where rock starts (37 degrees), where it is all rock (52)
  K: 0.93,                         // how much of the photo's sharp detail the rock covers there
  BLUR: 4,                         // mip levels the photo is averaged by
  LUM: [0.11, 0.42],               // the averaged photo's brightness is kept within this (linear): shadows are not dark rock
  BLUE: 1.02,                      // most blue over red: what the sky puts in a photo's shadows is not in the rock
  GREEN: 1.0,                      // most green over the mean of red and blue: nor are the bushes
  GREY: 0.25,                      // share of plain grey stone in it
  BEDS: [[3.4, 7], [15, 34]],      // m: thickness of a bed and length of its blocks, the small ones and the great ones
  SAG: 16,                         // m the beds rise and dip
};
const f = (v) => v.toFixed(3), lumOf = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
// the rock's colour from the averaged photo's (linear, before photoTrue)
export function rockColor([r, g, b]) {
  b = Math.min(b, r * CLIFF.BLUE); g = Math.min(g, (r + b) / 2 * CLIFF.GREEN);
  const l = Math.max(1e-4, lumOf([r, g, b])), k = Math.min(CLIFF.LUM[1], Math.max(CLIFF.LUM[0], l)) / l, L = l * k;
  return [r, g, b].map((v) => v * k + (L - v * k) * CLIFF.GREY);
}
export const cliffShare = (up) => { const t = Math.min(1, Math.max(0, (up - CLIFF.FROM) / (CLIFF.FULL - CLIFF.FROM))); return t * t * (3 - 2 * t); };

export const CLIFF_PARS = `
  vec3 rockColor(vec3 c) {
    c.b = min(c.b, c.r * ${f(CLIFF.BLUE)}); c.g = min(c.g, (c.r + c.b) * ${f(CLIFF.GREEN / 2)});
    float l = max(1e-4, dot(c, vec3(0.3, 0.59, 0.11))), L = clamp(l, ${f(CLIFF.LUM[0])}, ${f(CLIFF.LUM[1])});
    return mix(c * (L / l), vec3(L), ${f(CLIFF.GREY)});
  }
  float cliffHash(float a, float b) { vec3 q = fract(vec3(a, b, a) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  // beds H m thick cut into blocks about W m long: each bed's lip catches the light, its foot and the joints between the
  // blocks are in shadow, no two blocks are the same tone. px: metres a pixel covers (finer than that fades out)
  float rockBeds(vec2 p, float H, float W, float px) {
    float v = p.y / H, id = floor(v), fr = v - id, h = cliffHash(id, H), u = p.x / (W * (0.55 + 0.9 * h)) + h * 17.0, uid = floor(u), fu = u - uid, e = px / H;
    float lit = 1.0 + 0.3 * smoothstep(0.72, 0.95, fr) - 0.48 * (1.0 - smoothstep(0.02, 0.24 + e, fr)), gap = smoothstep(0.0, 0.05 + px / W, min(fu, 1.0 - fu));
    return mix(1.0, lit * mix(0.62, 1.0, gap) * (0.8 + 0.4 * cliffHash(id * 7.0 + 3.0, uid)), clamp(1.5 - 2.0 * e, 0.0, 1.0));
  }
  // light and dark on a wall at p (metres along it, metres up)
  float rockFace(vec2 p, float px) {
    float sag = texture2D(detailMap, p * vec2(0.004, 0.006)).r, chip = texture2D(detailMap, p * vec2(0.031, 0.043) + 0.3).r;
    vec2 q = vec2(p.x + chip * 9.0, p.y + sag * ${f(CLIFF.SAG)} + chip * 3.2);        // beds dip and swell, edges are chipped
    return rockBeds(q, ${f(CLIFF.BEDS[0][0])}, ${f(CLIFF.BEDS[0][1])}, px) * rockBeds(q, ${f(CLIFF.BEDS[1][0])}, ${f(CLIFF.BEDS[1][1])}, px) * (0.72 + 0.62 * chip);
  }`;
// after the photo's and the ground cover's colour; needs wn (the world normal), camD, vWorldP
export const CLIFF_MAP = `
        float steep = ${f(CLIFF.K)} * smoothstep(${f(CLIFF.FROM)}, ${f(CLIFF.FULL)}, wn.y);
        if (steep > 0.0) {
          vec3 rock = rockColor(texture2D(map, vMapUv, ${CLIFF.BLUR.toFixed(1)}).rgb);
          float side = smoothstep(0.38, 0.62, abs(wn.x) / (abs(wn.x) + abs(wn.z) + 1e-4)), face = 0.0;
          if (side < 1.0) face += rockFace(vWorldP.xy, camD * 0.0016) * (1.0 - side);
          if (side > 0.0) face += rockFace(vWorldP.zy, camD * 0.0016) * side;
          diffuseColor.rgb = mix(diffuseColor.rgb, rock * face, steep);
        }`;

// Shade in an aerial photo is lit by the sky, so it is blue: under trees and on hills' far sides the riding ground looked
// like pools of water. Where dark ground is bluer than it is red or green, the blue comes out (lakes are drawn as water).
export const SHADE_BLUE = { DARK: [0.05, 0.16], LEFT: 0.72 };
export function unblue([r, g, b]) {
  const t = Math.min(1, Math.max(0, (SHADE_BLUE.DARK[1] - lumOf([r, g, b])) / (SHADE_BLUE.DARK[1] - SHADE_BLUE.DARK[0]))), most = Math.max(r, g) * SHADE_BLUE.LEFT;
  return b > most ? [r + (b - most) * 0.35 * t, g + (b - most) * 0.2 * t, b + (most - b) * t] : [r, g, b];
}
export const UNBLUE_MAP = `
        { vec3 pc = diffuseColor.rgb; float most = max(pc.r, pc.g) * ${f(SHADE_BLUE.LEFT)}, over = max(0.0, pc.b - most) * clamp((${f(SHADE_BLUE.DARK[1])} - dot(pc, vec3(0.3, 0.59, 0.11))) / ${f(SHADE_BLUE.DARK[1] - SHADE_BLUE.DARK[0])}, 0.0, 1.0);
          diffuseColor.rgb += over * vec3(0.35, 0.2, -1.0); }`;
