// What a house wears has a shape: logs are round, roof tiles arch, a tin roof has its ribs, every other plank of a chalet stands proud, boards and slates lap over the ones below. Its
// light and its shade come from where the sun stands: a rib's shadow falls to the other side at noon, a wall out of the sun has none, and
// a metal roof mirrors the sky and flashes as you ride by. All worked out in the houses' shader (src/buildings.js) from the numbers the
// paint is laid out by (src/facade-paint.js), to a dot's exact share, so nothing flickers from afar; no triangle and no picture more.
// What no rule describes (each stone of a rubble wall, bricks, a trowel's marks, a hedge) has its slopes in the paint itself, in the two channels it had to spare.
// The numbers, the JS twin (tests/skins.accuracy.test.js) and the shader text.
import { COAT, RELIEF } from './facade-paint.js';

const M = COAT.M;
export const SKIN = {
  FAR: 110, NEAR: 32, FINE: 0.45,             // m: not looked for past this (plaster past NEAR); the waves nor where a dot is this share of one across (from half of that on they fade)
  SEAM: { EVERY: M / 4, WIDE: 0.026, HIGH: 0.034, EDGE: 0.013, LEAN: 1.1 },   // m: from rib to rib, how wide and how high, how wide a flank; how much those lean
  BOARDS: { EVERY: M / 7, WIDE: M / 14, HIGH: 0.02, EDGE: 0.007, LEAN: 0.8 }, // every other plank is nailed over the joint of the two behind it
  IRON: { EVERY: M / 26, HIGH: 0.009 },       // m: from wave to wave, half its height
  TILES: { EVERY: M / 9, HIGH: 0.034, COURSE: M / 7, THICK: 0.026 },   // m: across a tile, how high it arches, from course to course, a tile's thickness
  SLATE: { COURSE: M / 14, THICK: 0.009, LOOSE: 0.16 },    // (LOOSE: how far out of true the slates lie, each its own way)
  SIDING: { COURSE: M / 12, THICK: 0.015 },
  LOGS: { EVERY: M / 8, FLAT: 1.22, ROUND: 0.75 },     // how flat a log's face is, and how round it is all told
  LIP: 0.8, MOST: 0.85,             // how much the lower edge of a lapped one leans down; how dark the deepest shade is
  SHEEN: { LOW: 0.03, HIGH: 0.13, GREY: 0.75, SUN: 9, TIGHT: 70 },     // metal: how much of the sky it mirrors looked at straight and along it, and how grey that is; the sun's flash, and how small it is
};
const fr = (x) => x - Math.floor(x), clamp = (v) => Math.min(1, Math.max(0, v));
// the share of a dot w across, its middle at x, that lies between a and b of a pattern that comes again every E: exact for a dot of any
// size, so from afar there is the pattern's mean and nothing crawls
export const share = (x, a, b, w, E) => { const F = (y) => Math.floor(y / E) * (b - a) + Math.min(b - a, Math.max(0, fr(y / E) * E - a)); return (F(x + w / 2) - F(x - w / 2)) / w; };
// how the skin leans u metres along and v up, looked at in dots w and h metres across: [rise per metre along, up]; and how much of the
// sun it keeps from itself there. sun: the way to it, [along, up, out of the face]
export function skinAt(coat, u, v, [lu, lv, ln], w = 1e-4, h = 1e-4) {
  const K = SKIN, dim = (T) => T / Math.max(ln, 0.05), fine = (d, e) => clamp(2 - 2 * d / e / K.FINE); let gu = 0, gv = 0, dark = 0;
  const lap = (E, T) => { const L = Math.min(Math.max(lv, 0) * dim(T), E - T); gv += K.LIP * share(v, 0, T, h, E); dark = share(v, E - L, E, h, E); };
  if (coat === COAT.SEAM || coat === COAT.BOARDS) { const { EVERY: E, WIDE: W, HIGH: H, EDGE: C, LEAN } = coat === COAT.SEAM ? K.SEAM : K.BOARDS, L = Math.min(Math.abs(lu) * dim(H), E - W); gu = LEAN * clamp(1.5 - w / C / 2) * (share(u, 0, C, w, E) - share(u, W - C, W, w, E));    // (a dot as wide as both flanks would see the two cancel, or half of one be left: it sparkled)
    dark = lu > 0 ? share(u, E - L, E, w, E) : share(u, W, W + L, w, E); }
  else if (coat === COAT.IRON) { const { EVERY: E, HIGH: H } = K.IRON; gu = 2 * Math.PI * H / E * Math.cos(2 * Math.PI * u / E) * fine(w, E); }
  else if (coat === COAT.TILES) { const { EVERY: E, HIGH: H, COURSE, THICK } = K.TILES; gu = Math.PI * H / E * Math.cos(Math.PI * fr(u / E)) * fine(w, E); lap(COURSE, THICK); }
  else if (coat === COAT.SLATE) lap(K.SLATE.COURSE, K.SLATE.THICK); else if (coat === COAT.SIDING) lap(K.SIDING.COURSE, K.SIDING.THICK);
  else if (coat === COAT.LOGS) { const x = fr(v / K.LOGS.EVERY) * 2 - 1; gv = -K.LOGS.ROUND * x / Math.sqrt(K.LOGS.FLAT - x * x) * fine(h, K.LOGS.EVERY); }
  return { gu, gv, dark: dark * K.MOST };
}

// how much of a joint the sun does not reach: more the lower it stands over the wall. joint: how much of the dot is joint
export const jointShade = (coat, joint, [lu, lv, ln]) => (RELIEF.JOINT[coat] ? SKIN.MOST * joint * Math.min(1, Math.hypot(lu, lv) / Math.max(ln, 0.05) * RELIEF.JOINT[coat]) : 0);
// the slope two bytes of the paint say
export const leanOf = (b, a) => [(b - 128) / 127 * RELIEF.MOST, (a - 128) / 127 * RELIEF.MOST];

const f = (v) => v.toFixed(5), is = (c) => `abs(vSty.x - ${c}.0) < 0.5`;
export const SKIN_PARS = `
float skinBare = 1.0, skinSun = 1.0;   // how much of this dot is the skin itself (no window, no footing); how much of the sun the skin lets on to itself
float skinShare(float x, float a, float b, float w, float E) { vec2 y = (x + vec2(0.5, -0.5) * w) / E, n = floor(y), s = n * (b - a) + clamp((y - n) * E - a, 0.0, b - a); return (s.x - s.y) / w; }
`;
const lap = (E, T) => `{ float L = min(max(l.y, 0.0) * ${f(T)} / l.z, ${f(E - T)}); g.y += ${f(SKIN.LIP)} * skinShare(vFac.y, 0.0, ${f(T)}, w.y, ${f(E)}); dark = skinShare(vFac.y, ${f(E)} - L, ${f(E)}, w.y, ${f(E)}); }`;
const rib = ({ EVERY: E, WIDE: W, HIGH: H, EDGE: C, LEAN }) => `{ float L = min(abs(l.x) * ${f(H)} / l.z, ${f(E - W)}), a = l.x > 0.0 ? ${f(E)} - L : ${f(W)}; g.x = ${f(LEAN)} * clamp(1.5 - w.x * ${f(0.5 / C)}, 0.0, 1.0) * (skinShare(vFac.x, 0.0, ${f(C)}, w.x, ${f(E)}) - skinShare(vFac.x, ${f(W - C)}, ${f(W)}, w.x, ${f(E)})); dark = skinShare(vFac.x, a, a + L, w.x, ${f(E)}); }`;
const { SEAM, BOARDS, IRON, TILES, SLATE, SIDING, LOGS } = SKIN;
// after three's own normal: `normal` leans as the skin does, skinSun says what is in its shade
export const SKIN_NORMAL = `
#if NUM_DIR_LIGHTS > 0
float skinFar = vSty.x > 0.5 ? ${f(SKIN.FAR)} : ${f(SKIN.NEAR)};
if (skinBare > 0.02 && vSty.x < ${COAT.FLOWERS + 0.5} && dot(vViewPosition, vViewPosition) < skinFar * skinFar) {
  // the ways along the face and up it, as the paint lies on it (a roof's far slope is laid the other way round)
  vec3 px = -dFdx(vViewPosition), py = -dFdy(vViewPosition); vec2 ux = dFdx(vFac.xy), uy = dFdy(vFac.xy), w = max(abs(ux) + abs(uy), vec2(1e-4)), g = vec2(0.0); float turn = ux.x * uy.y - ux.y * uy.x < 0.0 ? -1.0 : 1.0, dark = 0.0;
  vec3 U = normalize((px * uy.y - py * ux.y) * turn + vec3(1e-9)), V = normalize((py * ux.x - px * uy.x) * turn + vec3(1e-9)), S = directionalLights[0].direction, l = vec3(dot(S, U), dot(S, V), max(dot(S, normal), 0.05));
  if (${is(COAT.SEAM)}) ${rib(SEAM)}
  else if (${is(COAT.BOARDS)}) ${rib(BOARDS)}
  else if (${is(COAT.IRON)}) g.x = ${f(2 * Math.PI * IRON.HIGH / IRON.EVERY)} * cos(vFac.x * ${f(2 * Math.PI / IRON.EVERY)}) * clamp(2.0 - w.x * ${f(2 / IRON.EVERY / SKIN.FINE)}, 0.0, 1.0);
  else if (${is(COAT.TILES)}) { g.x = ${f(Math.PI * TILES.HIGH / TILES.EVERY)} * cos(3.14159 * fract(vFac.x * ${f(1 / TILES.EVERY)})) * clamp(2.0 - w.x * ${f(2 / TILES.EVERY / SKIN.FINE)}, 0.0, 1.0); ${lap(TILES.COURSE, TILES.THICK)} }
  else if (${is(COAT.SLATE)}) { ${lap(SLATE.COURSE, SLATE.THICK)} g.x += (coat.r - 0.5) * ${f(SLATE.LOOSE)}; }
  else if (${is(COAT.SIDING)}) ${lap(SIDING.COURSE, SIDING.THICK)}
  else if (${is(COAT.LOGS)}) { float x = fract(vFac.y * ${f(1 / LOGS.EVERY)}) * 2.0 - 1.0; g.y = -${f(LOGS.ROUND)} * x / sqrt(${f(LOGS.FLAT)} - x * x) * clamp(2.0 - w.y * ${f(2 / LOGS.EVERY / SKIN.FINE)}, 0.0, 1.0); }
  else if (${is(COAT.STONE)} || ${is(COAT.BRICK)}) dark = coat.g * min(1.0, length(l.xy) / l.z * (vSty.x < ${COAT.STONE + 0.5} ? ${f(RELIEF.JOINT[COAT.STONE])} : ${f(RELIEF.JOINT[COAT.BRICK])}));
  g += (coat.ba * 255.0 - 128.0) * ${f(RELIEF.MOST / 127)};
  float on = smoothstep(0.5, 1.0, skinBare) * (1.0 - 0.8 * wetP.w) * (1.0 - smoothstep(0.7 * skinFar, skinFar, length(vViewPosition)));   // (snow lies over it; the rim of a window is no stone)
  skinSun = 1.0 - ${f(SKIN.MOST)} * dark * on; normal = normalize(normal - on * (g.x * U + g.y * V));
}
#endif
`;
export const skinNormal = (chunk) => chunk + SKIN_NORMAL;
export const skinLights = (chunk) => chunk.replace(/(vec2 treeSS = treeShade\([^;]*;)/, '$1\ntreeSS.x *= skinSun;\n');
// a roof of metal: the sky in it, more the flatter you look along it, and the sun
export const SKIN_SHEEN = `
#if defined(USE_FOG) && NUM_DIR_LIGHTS > 0
if (vSty.x > ${COAT.SEAM - 0.5} && vSty.x < ${COAT.IRON + 0.5} && skinBare > 0.02) {
  vec3 eye = normalize(vViewPosition), rv = reflect(-eye, normal), rw = (vec4(rv, 0.0) * viewMatrix).xyz; float up = 1.0 - max(dot(normal, eye), 0.0), k = (${f(SKIN.SHEEN.LOW)} + ${f(SKIN.SHEEN.HIGH - SKIN.SHEEN.LOW)} * up * up * up * up) * skinBare * (1.0 - wetP.w);
  vec3 sky = rw.y > 0.0 ? skyThere(rw, fogColor * vec3(0.78, 0.86, 0.96), fogColor * vec3(0.42, 0.58, 0.92)) : fogColor * vec3(0.16, 0.19, 0.14);
  sky = mix(sky, vec3(dot(sky, vec3(0.3, 0.55, 0.15))), ${f(SKIN.SHEEN.GREY)});   // (painted metal is no mirror: clouds and blue run into one another)
  outgoingLight = mix(outgoingLight, sky, k) + directionalLights[0].color * treeSS.x * k * ${f(SKIN.SHEEN.SUN)} * pow(max(dot(rv, directionalLights[0].direction), 0.0), ${f(SKIN.SHEEN.TIGHT)});
}
#endif
`;
