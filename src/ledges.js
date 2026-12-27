// The slopes of the red desert. Between its cliffs the land steps down over sandstone: every few metres of height a hard bed looks
// out of the soil as a low ledge, a pale top that the wind has swept, a broken lip with its shadow under it, and the rubble that
// fell from it below. The photo, taken from straight above, has none of that, and the slopes were smooth as clay. A bed runs level
// round the hill, comes and goes, and no two are alike. Worked out from the height itself, in red rock country only
// (src/cliff.js mesa): elsewhere it costs one comparison. Pure: strings for the ground shader (src/world.js), and a JS twin.
export const LEDGE = {
  STEP: 4.2,               // m of height from bed to bed
  UNEVEN: [0.45, 0.21, 0.2, 0.37],   // no two as far apart: how far (beds) and how fast (radians a metre of height) that is pushed about, twice
  HARD: 0.36,             // how much harder one bed is than another: some look out for a kilometre, some hardly anywhere
  WANDER: 0.2,            // how far (in beds) they dip and rise with the lie of the land
  FROM: [9, 30],           // m from the camera: comes in, where the ground's own stones end
  TO: [700, 1500],         // and goes, where a bed is less than a pixel
  STEEP: [0.04, 0.1],     // the slope (sine): none on the flats .. all there are
  LONG: 0.057, OUT: [0.5, 0.64],          // waves (radians) to a metre along a bed; how high they are where it is under the soil .. bare
  FACE: [0.48, 0.64], DARK: 0.4,           // the lip, from its foot to its edge (in beds), and how much light it has
  TOP: 0.35,              // how far uphill of the lip the bare rock goes, in beds
  LIGHT: 1.6,             // of the rock's own brightness on the swept top
  RUBBLE: [0.02, 0.54, 0.6], STONE: [0.55, 1.35],      // the stones below: from there up to the foot, the grain's value that is one; dark and light ones
  K: 0.88,
};
const f = (v) => v.toFixed(4);
const st = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// how many beds up a height is, where they lie level (the shader's own sum, without the lie of the land)
export const bedsUp = (y) => { const U = LEDGE.UNEVEN; return y / LEDGE.STEP + U[0] * Math.sin(y * U[1]) + U[2] * Math.sin(y * U[3] + 2); };
// at fr (0 .. 1, uphill through a bed), out: how bare the bed is there -> { rock: how much stone shows, light }
export function ledgeAt(fr, out) {
  const L = LEDGE, face = st(L.FACE[0] - 0.02, L.FACE[0], fr) * (1 - st(L.FACE[1], L.FACE[1] + 0.02, fr)), up = fr - L.FACE[1], top = up < 0 ? 0 : 1 - st(L.TOP * 0.4, L.TOP, up);
  const rock = Math.max(face, top) * out; return { rock, light: rock > 0 ? L.LIGHT + (L.DARK - L.LIGHT) * face : 1 };
}
// after the cliffs (CLIFF_MAP); needs mesa, steep, wn, camD, vWorldP, detailMap, rockColor, mesaLayer
export const LEDGE_MAP = `
        if (mesa > 0.05) {
          float lw = fwidth(vWorldP.y) * ${f(1 / LEDGE.STEP)}, ledgeK = mesa * ${f(LEDGE.K)} * smoothstep(${f(LEDGE.FROM[0])}, ${f(LEDGE.FROM[1])}, camD) * (1.0 - smoothstep(${f(LEDGE.TO[0])}, ${f(LEDGE.TO[1])}, camD)) * smoothstep(${f(LEDGE.STEEP[0])}, ${f(LEDGE.STEEP[1])}, length(wn.xz)) * (1.0 - steep) * clamp(1.6 - 2.2 * lw, 0.0, 1.0);
          if (ledgeK > 0.01) {
            // (one look at the noise: the beds' rise and fall, and where they come out, are plain waves)
            float grit = texture2D(detailMap, vWorldP.xz * 0.071).r, lie = sin(vWorldP.x * 0.0083 + vWorldP.z * 0.0051) + sin(vWorldP.z * 0.0127 - vWorldP.x * 0.0069 + 1.7), wob = sin(vWorldP.x * 0.083 + 1.3 * sin(vWorldP.z * 0.057)) + sin(vWorldP.z * 0.091 + 1.7 * sin(vWorldP.x * 0.049));
            float lv = vWorldP.y * ${f(1 / LEDGE.STEP)} + ${f(LEDGE.UNEVEN[0])} * sin(vWorldP.y * ${f(LEDGE.UNEVEN[1])}) + ${f(LEDGE.UNEVEN[2])} * sin(vWorldP.y * ${f(LEDGE.UNEVEN[3])} + 2.0) + lie * ${f(LEDGE.WANDER)} + wob * 0.09 + (grit - 0.5) * 0.16, bed = floor(lv), fr = lv - bed, h = cliffHash(bed, 9.1);
            float bare = smoothstep(${f(LEDGE.OUT[0])}, ${f(LEDGE.OUT[1])}, 0.5 + 0.13 * (sin(dot(vWorldP.xz, vec2(1.0, 0.62)) * ${f(LEDGE.LONG)} + h * 41.0) + sin(dot(vWorldP.xz, vec2(-0.71, 1.0)) * ${f(LEDGE.LONG * 1.37)} + h * 23.0)) + (h - 0.5) * ${f(LEDGE.HARD)});
            float foot = smoothstep(${f(LEDGE.FACE[0] - 0.02)} - lw, ${f(LEDGE.FACE[0])} + lw, fr), edge = smoothstep(${f(LEDGE.FACE[1])} - lw, ${f(LEDGE.FACE[1] + 0.02)} + lw, fr), up = fr - ${f(LEDGE.FACE[1])};
            float lip = foot * (1.0 - edge), swept = edge * (1.0 - smoothstep(${f(LEDGE.TOP * 0.4)}, ${f(LEDGE.TOP)}, up + (grit - 0.5) * 0.7));
            float fell = smoothstep(${f(LEDGE.RUBBLE[0])}, ${f(LEDGE.FACE[0])}, fr) * (1.0 - foot) * smoothstep(${f(LEDGE.RUBBLE[1])}, ${f(LEDGE.RUBBLE[2])}, grit);
            float rockK = max(max(lip, swept), fell) * bare * ledgeK;
            if (rockK > 0.01) { float dull; vec3 stone = rockColor(diffuseColor.rgb); stone = mix(stone, mix(dot(stone, vec3(0.3, 0.59, 0.11)), ${f(0.2)}, 0.6) * mesaLayer(vWorldP, camD * 0.0016, dull), 0.6);
            stone *= mix(${f(LEDGE.LIGHT)} * (0.7 + 0.6 * grit), ${f(LEDGE.DARK)}, lip) * (0.82 + 0.36 * cliffHash(floor(vWorldP.x * 0.31 + bed * 0.37), floor(vWorldP.z * 0.31))) * mix(1.0, mix(${f(LEDGE.STONE[0])}, ${f(LEDGE.STONE[1])}, cliffHash(floor(vWorldP.x * 1.3), floor(vWorldP.z * 1.3))), fell);
            diffuseColor.rgb = mix(diffuseColor.rgb, stone, rockK); }
          }
        }`;
