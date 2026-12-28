// Open hillsides past the grass. The photo of a slope 50 m to 1 km off is a pale blur from the saddle: it was taken from
// above through haze, its pixels are stretched down the slope, and the drawn grass ends at 48 m. So the ground carries its
// own low growth from there on: tussocks, shrubs with a lit side and a shadow, bare patches. They are painted once, at
// their true size, in the two spare channels of the ground's noise texture, and cost one look-up (a pixel smaller than a
// shrub reads their mean, which is 1: the photo keeps its brightness). The photo's haze comes off as well, as it does near
// the rider (src/groundcover.js MEADOW), less and less with distance. Pure (no three.js): the tests use the JS twins.
import { SOILK_GLSL, MEADOW, COVER } from './groundcover.js';

export const HILL = {
  M: 96,                  // m: one tile of the painted growth
  FROM: [26, 68],         // m: comes in as the drawn grass goes out
  TO: [600, 1400],        // m: and goes where the land itself is a few pixels high
  BIG: 2.6, OVER: [190, 260],               // farther off a shrub is less than a pixel: by there (m) the same growth BIG times the size, as thickets and gullies
  SHARP: -1.2,            // (that is seen at a slant, and a texture is blurred both ways by the way it is squeezed most: drawn out into streaks. So many mip levels back)
  K: 0.95,                // how much of the painted light and dark
  SHRUB: [0.72, 1.12, 0.38], GREEN: 0.62,   // a shrub's hue (at the ground's brightness), how much of it
  TINT: 0.9,              // of the near ground's colour correction
  LEVEL: [0.42, 0.75],    // (seen from high above it is the photo again: how steeply the eye looks down)
  LUM: [0.035, 0.07], SAT: [0.1, 0.2],    // not on shade and woods; nor on grey: asphalt, roofs, scree
  // a slope in the woods that lay in shade in the photo is a dark blur between its trees: past the needles and leaves near the rider it has the
  // undergrowth's colour (linear), as much of it as SHADE, light and dark by the ground's grain, out to where trees hide the ground
  UNDER: { SHADE: 0.8, HUE: [0.05, 0.062, 0.026], GRAIN: 1.5, BLUE: [0.92, 1.0], TO: [500, 1300] },
  PALE: [0.3, 0.5], BURNT: 0.9,           // (but ground so pale that the photo lost its colour has some)
  WARM: [0.92, 1.0],      // red over blue: nothing grows on water and snow
  SIDE: [0.15, 0.24],     // steeper than this (the sine) the growth is laid on from the side: it stands up, as shrubs do
  SLANT: [0.25, 0.6],     // the sine at which the land is seen: painted growth lies flat, and at a slant it smears along the slope as if in motion; there the standing shrubs do it (src/scrub.js)
  SHRUBS: 760, SUN: [-0.57, 0.82],                   // to a tile; which way (x, z) the light comes from
};
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const hash = (i, j) => { let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
// tileable value noise, s cells to the tile (x, y: 0..1)
const noise = (x, y, s) => { const X = x * s, Y = y * s, i = Math.floor(X), j = Math.floor(Y), f = X - i, g = Y - j, a = f * f * (3 - 2 * f), b = g * g * (3 - 2 * g), at = (p, q) => hash(((p % s) + s) % s + s * 977, ((q % s) + s) % s);
  return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b; };

// n x n pixels: [light (0.5: as the photo has it), shrub (0..1)], the light's mean 0.5
export function paintHill(n) {
  const light = new Float32Array(n * n), shrub = new Float32Array(n * n), px = HILL.M / n, wrap = (v) => ((v % n) + n) % n;
  // tussocks, and the barer patches between them
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x / n, v = y / n, tuft = noise(u, v, n >> 1), clump = noise(u, v, n >> 2), patch = noise(u, v, n >> 4);
    light[y * n + x] = 0.5 + 0.2 * (tuft - 0.5) + 0.3 * (clump - 0.5) + 0.2 * (patch - 0.5);
  }
  const [sx, sz] = HILL.SUN;
  for (let i = 0, put = 0; i < 9000 && put < HILL.SHRUBS; i++) {
    const u = hash(i, 1), v = hash(i, 2); if (noise(u, v, 7) * 0.6 + noise(u, v, 17) * 0.4 + 0.3 * (hash(i, 3) - 0.5) < 0.52) continue; put++;   // (they stand in company)
    const r = (0.45 + 1.15 * hash(i, 4) ** 2.2) / px, cx = u * n, cy = v * n, R = Math.ceil(r * 2.6), k = 0.75 + 0.5 * hash(i, 5);
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const x = Math.round(cx) + dx, y = Math.round(cy) + dy, ex = (x - cx) / r, ey = (y - cy) / r, d = Math.hypot(ex, ey) * (0.85 + 0.3 * hash(wrap(x) + i * 7, wrap(y))), p = wrap(y) * n + wrap(x);
      const shade = clamp01((1.15 - Math.hypot(ex + sx * 0.9, ey + sz * 0.9)) * 2);                   // its shadow, away from the sun
      if (shade > 0) light[p] = Math.min(light[p], light[p] + (0.16 - light[p]) * shade * 0.8);
      const on = clamp01((1.12 - d) * 2.5); if (on > 0) { light[p] += ((0.3 + 0.24 * (ex * sx + ey * sz)) * k - light[p]) * on; shrub[p] = Math.max(shrub[p], on); }
    }
  }
  let mean = 0; for (const v of light) mean += v / light.length;
  for (let i = 0; i < light.length; i++) light[i] = clamp01(light[i] * 0.5 / mean);
  return { light, shrub };
}

const ramp = (a, b, x) => clamp01((x - a) / (b - a));   // (straight ramps: these are worked out for every pixel)
// how much of it shows on ground of this (linear) colour: open, living ground
export function growth([r, g, b]) {
  const l = r * 0.3 + g * 0.59 + b * 0.11, mx = Math.max(r, g, b), sat = ramp(HILL.SAT[0], HILL.SAT[1], mx > 0 ? (mx - Math.min(r, g, b)) / mx : 0);
  const warm = ramp(HILL.WARM[0], HILL.WARM[1], r / Math.max(b, 1e-4)), pale = ramp(HILL.PALE[0], HILL.PALE[1], l);
  return ramp(HILL.LUM[0], HILL.LUM[1], l) * warm * Math.max(sat, HILL.BURNT * pale);
}
// ... and how much of the undergrowth's colour shaded ground takes
export function shaded([r, g, b], dist) { return HILL.UNDER.SHADE * (1 - ramp(HILL.LUM[0], HILL.LUM[1], r * 0.3 + g * 0.59 + b * 0.11)) * ramp(HILL.UNDER.BLUE[0], HILL.UNDER.BLUE[1], Math.max(r, g) / Math.max(b, 1e-4)) * (1 - ramp(HILL.UNDER.TO[0], HILL.UNDER.TO[1], dist)); }
export const hillShare = (dist, down = 0) => ramp(HILL.FROM[0], HILL.FROM[1], dist) * (1 - ramp(HILL.TO[0], HILL.TO[1], dist)) * (1 - ramp(HILL.LEVEL[0], HILL.LEVEL[1], Math.abs(down)));

const f = (v) => v.toFixed(3), v3 = (a) => `vec3(${a.map(f).join(', ')})`;
// after the near ground's colour (COVER_MAP), before the cliffs; needs detailMap, vWorldP, wn, camD, meadowK, earthK
export const HILL_MAP = `
  #define RAMP(a, b, x) clamp(((x) - (a)) / ((b) - (a)), 0.0, 1.0)
  float hillK = RAMP(${f(HILL.FROM[0])}, ${f(HILL.FROM[1])}, camD) * (1.0 - RAMP(${f(HILL.TO[0])}, ${f(HILL.TO[1])}, camD));
  if (hillK > 0.0) hillK *= 1.0 - RAMP(${f(HILL.LEVEL[0])}, ${f(HILL.LEVEL[1])}, abs(cameraPosition.y - vWorldP.y) / camD);
  if (hillK > 0.0) {
    vec3 pc = diffuseColor.rgb; float lumC = dot(pc, vec3(0.3, 0.59, 0.11)), mxC = max(pc.r, max(pc.g, pc.b));
    float warm = RAMP(${f(HILL.WARM[0])}, ${f(HILL.WARM[1])}, pc.r / max(pc.b, 1e-4)), bright = RAMP(${f(HILL.PALE[0])}, ${f(HILL.PALE[1])}, lumC);
    float lit = RAMP(${f(HILL.LUM[0])}, ${f(HILL.LUM[1])}, lumC), under = lit < 1.0 ? ${f(HILL.UNDER.SHADE)} * hillK * (1.0 - lit) * RAMP(${f(HILL.UNDER.BLUE[0])}, ${f(HILL.UNDER.BLUE[1])}, max(pc.r, pc.g) / max(pc.b, 1e-4)) * (1.0 - RAMP(${f(HILL.UNDER.TO[0])}, ${f(HILL.UNDER.TO[1])}, camD)) : 0.0;
    hillK *= lit * warm * max(RAMP(${f(HILL.SAT[0])}, ${f(HILL.SAT[1])}, (mxC - min(pc.r, min(pc.g, pc.b))) / max(mxC, 1e-4)), ${f(HILL.BURNT)} * bright);
    pc = mix(pc, ${v3(HILL.UNDER.HUE)} * max(1.0 + (dn - 0.5) * ${f(HILL.UNDER.GRAIN)}, 0.3), under);
    float veg = RAMP(${COVER.VEG[0].toFixed(3)}, ${COVER.VEG[1].toFixed(3)}, pc.g / max(max(pc.r, pc.b), 1e-4)), over = max(lumC - ${f(MEADOW.PALE)}, 0.0) * ${f(MEADOW.PULL)};
    vec3 ground = mix(mix(pc, lumC * mix(earthK, moorK.rgb, moorK.w), mix(${SOILK_GLSL}, ${f(MEADOW.SOIL.K)}, moorK.w)), mix(pc, lumC * meadowK, ${f(MEADOW.K)}), veg) * (lumC > ${f(MEADOW.PALE)} ? (${f(MEADOW.PALE)} + over / (1.0 + over * ${f(1 / MEADOW.ROOM)})) / lumC : 1.0);
    pc = mix(pc, ground, ${f(HILL.TINT)} * hillK); hillK = max(hillK, under);
    float farK = RAMP(${f(HILL.OVER[0])}, ${f(HILL.OVER[1])}, camD); vec2 grown = farK > 0.0 ? texture2D(detailMap, vWorldP.xz * ${(1 / HILL.M / HILL.BIG).toFixed(6)}, ${f(HILL.SHARP)}).gb * farK : vec2(0.0);
    if (farK < 1.0) {
    // near by from above where it is flat, else from the side it faces: one look nearly everywhere, two or three along the seams
    float side = RAMP(${f(HILL.SIDE[0])}, ${f(HILL.SIDE[1])}, length(wn.xz)), east = RAMP(0.44, 0.56, abs(wn.x) / (abs(wn.x) + abs(wn.z) + 1e-4)); vec2 low = vec2(0.0);
    if (side < 1.0) low += texture2D(detailMap, vWorldP.xz * ${(1 / HILL.M).toFixed(6)}).gb * (1.0 - side);
    if (side * (1.0 - east) > 0.0) low += texture2D(detailMap, vWorldP.xy * ${(1 / HILL.M).toFixed(6)}).gb * (side * (1.0 - east));
    if (side * east > 0.0) low += texture2D(detailMap, vWorldP.zy * ${(1 / HILL.M).toFixed(6)}).gb * (side * east);
    grown += low * (1.0 - farK);
    }
    hillK *= RAMP(${f(HILL.SLANT[0])}, ${f(HILL.SLANT[1])}, dot(cameraPosition - vWorldP, wn) / camD);
    pc *= mix(1.0, 2.0 * grown.x, ${f(HILL.K)} * hillK);
    diffuseColor.rgb = mix(pc, dot(pc, vec3(0.3, 0.59, 0.11)) * ${v3(HILL.SHRUB)}, ${f(HILL.GREEN)} * hillK * grown.y);
  }
`;
