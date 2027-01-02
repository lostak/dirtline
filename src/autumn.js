// Fall: the season you can ride in. Broadleaf trees turn, each kind of place in its own colours: aspen groves in the
// Rockies go gold all at once, New England burns red and orange, Europe's woods go copper, and the Alps' larches, which
// are conifers, turn yellow among the dark spruces. Australia's gums and New Zealand's bush stay as they are.
// Near trees and bushes turn in their shader (GLSL below, by where each stands), the far forest the same way, and the
// photo under them in the tile worker (paintAutumn). Pure (tested); knows nothing of three.js.
import { ASPEN, aspenShare, groves } from './kin.js';
import { leafyShare } from './woods.js';
import { OPEN } from './fields.js';

export const FALL = {
  LIGHT: 6.4,                  // a turned leaf against the green it was: its colour x the green's brightness x this
  LITTER: { MORE: 1.8, SIZE: 1.25, SPOT: 5, DULL: 0.62, IN: 0.75 },   // fallen leaves: how many more lie about, how wide a handful is, m across the patch under one tree, their light, m they blow in over the tread
  VARY: 0.55,                  // how far a tree's colour may lean toward the next one's
  UPRIGHT: 1.4,                // bushes this much taller than wide are junipers, and stay green
  LARCH: '#c9a23c',
  PER_M: [0.0713, 0.0937], MIX: [31.3, 17.9, 23],   // which tree turns how: read off where it stands
  PHOTO: { REF: 58, LEAST: 0.5, MOST: 1.55, GAIN: 0.74, TREE: 8, GROVE: 75, FROM: [0.34, 0.5] },   // brightness (sRGB) of green woods in a photo; its own light and shade stay, within these; m across a tree, a grove; how sure it must be of trees
  NORTH: [[9, 20], [11, 5]], SOUTH: [[3, 25], [5, 20]],   // month, day: from .. to
};
const inside = ([s, n, w, e], lat, lon) => lat >= s && lat <= n && lon >= w && lon <= e;
// of: the trees' colours and each one's share (what is left over is still green); low: the bushes' and ferns'. grove: neighbours turn
// alike. larch: the share of the conifers that are larches. The first box that fits; of null: evergreen country
export const FALLS = [
  { id: 'gums', box: [-44, -10, 112, 154], of: null },
  { id: 'bush', box: [-41.8, -34, 172, 179], of: null },
  { id: 'cape', box: [-35, -33, 18, 20], of: null },             // fynbos and pines
  { id: 'live oaks', box: [32.4, 34.6, -119.6, -117.1], of: null },   // the coast of southern California
  { id: 'arrowtown', box: [-47.5, -41.8, 166, 174.5], of: [['#d9a021', 0.42], ['#c9761f', 0.2], ['#a99b35', 0.16]], low: [['#a5642b', 0.4]] },
  { id: 'aspen', box: ASPEN.BOX, grove: true, of: [['#dba628', 0.52], ['#cf8a2a', 0.18], ['#c4b142', 0.22]], low: [['#91503a', 0.24], ['#b28a3d', 0.26]] },
  { id: 'new-england', box: [40.5, 52, -96, -57], of: [['#a5402c', 0.24], ['#c4692f', 0.26], ['#cf9c38', 0.24], ['#855136', 0.1]], low: [['#86402f', 0.34], ['#a5713c', 0.28]] },
  { id: 'smokies', box: [28, 40.5, -97, -75], of: [['#ab5c30', 0.24], ['#c39539', 0.27], ['#8f4530', 0.15], ['#7c5d38', 0.14]], low: [['#85412f', 0.28], ['#9d6d3a', 0.28]] },
  { id: 'japan', box: [30, 46, 120, 146], of: [['#a33a2c', 0.3], ['#c46d30', 0.24], ['#cd9f3a', 0.24]], low: [['#8b3d30', 0.34]] },
  { id: 'alps', box: [44, 48, 5, 16.5], of: [['#cd9726', 0.32], ['#b0632a', 0.24], ['#a39a38', 0.16]], low: [['#8f4436', 0.34], ['#9b713a', 0.2]], larch: 0.3 },
  { id: 'europe', box: [36, 71, -11, 40], of: [['#cc9727', 0.32], ['#b0632a', 0.24], ['#8c672d', 0.14], ['#a39a38', 0.12]], low: [['#9a5a2a', 0.42]] },
  { id: 'northwest', box: [41.5, 60, -140, -114], of: [['#d7a128', 0.44], ['#b87e2b', 0.18], ['#a79b3a', 0.14]], low: [['#9a5038', 0.32], ['#b28a3d', 0.2]] },
  { id: 'elsewhere', box: [-90, 90, -180, 180], of: [['#d3a02b', 0.4], ['#b67b2c', 0.2], ['#a2973a', 0.14]], low: [['#a1652c', 0.3]] },
];
export const fallAt = (lat, lon) => { const f = FALLS.find((x) => inside(x.box, lat, lon)); return f.of ? f : null; };
// country whose trees never turn, nor drop their leaves for the winter
export const leavesStay = (lat, lon) => !fallAt(lat, lon);
// is it fall there now? (d: a Date)
export function fallNow(lat, d = new Date()) { const [[m0, d0], [m1, d1]] = lat >= 0 ? FALL.NORTH : FALL.SOUTH, t = (d.getMonth() + 1) * 100 + d.getDate(); return t >= m0 * 100 + d0 && t <= m1 * 100 + d1; }
// season: the setting: 'summer', 'fall' or 'live' (what it is there now)
export const seasonFall = (season, lat, lon, d) => (season === 'fall' || (season === 'live' && fallNow(lat, d)) ? fallAt(lat, lon) : null);

const lin = (hex) => [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }), srgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
// What the shaders read: four colours (linear) and, with each, the draw below which a tree has it. TREES.value[0..15], LOW the
// same for the bushes; ON: [has it turned, share of larches]
export const FALL_U = { TREES: { value: new Float32Array(16) }, LOW: { value: new Float32Array(16) }, ON: { value: new Float32Array(2) } };
export function setFall(f) {
  for (const [u, of] of [[FALL_U.TREES.value, f ? f.of : []], [FALL_U.LOW.value, f ? f.low : []]]) { let k = 0; for (let i = 0; i < 4; i++) { const [hex, share] = of[i] || ['#000000', 0]; k += share; u.set([...lin(hex), k], i * 4); } }
  FALL_U.ON.value.set([f ? 1 : 0, f ? f.larch || 0 : 0]);
}
const fr = (v) => v - Math.floor(v);
export const drawAt = (x, z) => { const u = fr(x * FALL.PER_M[0]), v = fr(z * FALL.PER_M[1]); return fr(u * FALL.MIX[0] + v * FALL.MIX[1] + u * v * FALL.MIX[2]); };
// A thicket is one kind of bush, and turns as one, but for a few (OWN of them) of another: where the draw of the bush at (x, z) is made. (JS twin of the shader's)
export const THICKET = { M: 5.5, BEND: [5, 0.083], OWN: 0.22 };
export function thicketOf(x, z) { const T = THICKET, c = (v, o) => (Math.floor((v + T.BEND[0] * Math.abs(fr(o * T.BEND[1]) - 0.5)) / T.M) + 0.5) * T.M; return fr(drawAt(x, z) * 7) < T.OWN ? [x, z] : [c(x, z), c(z, x)]; }
// the colour (linear) of the tree or bush at (x, z), or null: still green. (JS twin of the shader's fallOf)
export function turnedAt(x, z, low = false) {
  if (!FALL_U.ON.value[0]) return null; const u = (low ? FALL_U.LOW : FALL_U.TREES).value, h = low ? drawAt(...thicketOf(x, z)) : drawAt(x, z);
  for (let i = 0; i < 4; i++) if (h < u[i * 4 + 3]) { const j = i ? i - 1 : u[7] > u[3] ? 1 : 0, k = fr(h * 37) * FALL.VARY; return [0, 1, 2].map((c) => u[i * 4 + c] + (u[j * 4 + c] - u[i * 4 + c]) * k); }
  return null;
}
// what a handful of leaves on the ground at (x, z) looks like, linear, or null: last year's brown ones. t: its tone, 0 .. 1
export function fallenAt(x, z, t) {
  if (!FALL_U.ON.value[0]) return null; const S = FALL.LITTER.SPOT, c = turnedAt(Math.round(x / S) * S, Math.round(z / S) * S); if (!c) return null;
  return c.map((v) => v * FALL.LITTER.DULL * (0.75 + 0.5 * t));
}
const f = (a, d) => a.map((v) => v.toFixed(d)).join(', '), LARCH = lin(FALL.LARCH);
// fallOf(where it stands, a conifer): its colour, or x < 0: as it was. turnLeaf(leaf's green, colour): the leaf
export const FALL_GLSL = `
uniform vec4 uFall[4]; uniform vec2 uFallOn;
vec2 thicketOf(vec2 at) {
  vec2 w = fract(at * vec2(${f(FALL.PER_M, 4)})); float h = fract(dot(vec3(w, w.x * w.y), vec3(${f(FALL.MIX, 1)})));
  return fract(h * 7.0) < ${THICKET.OWN.toFixed(2)} ? at : (floor((at + ${THICKET.BEND[0].toFixed(2)} * abs(fract(at.yx * ${THICKET.BEND[1].toFixed(3)}) - 0.5)) / ${THICKET.M.toFixed(2)}) + 0.5) * ${THICKET.M.toFixed(2)};
}
vec3 fallOf(vec2 at, bool needles) {
  if (uFallOn.x < 0.5) return vec3(-1.0);
  vec2 w = fract(at * vec2(${f(FALL.PER_M, 4)})); float h = fract(dot(vec3(w, w.x * w.y), vec3(${f(FALL.MIX, 1)})));
  if (needles) return h < uFallOn.y ? vec3(${f(LARCH, 4)}) : vec3(-1.0);
  if (h >= uFall[3].a) return vec3(-1.0);
  vec3 one = uFall[0].rgb, next = uFall[1].a > uFall[0].a ? uFall[1].rgb : one;
  if (h >= uFall[2].a) { one = uFall[3].rgb; next = uFall[2].rgb; } else if (h >= uFall[1].a) { one = uFall[2].rgb; next = uFall[1].rgb; } else if (h >= uFall[0].a) { one = uFall[1].rgb; next = uFall[0].rgb; }
  return mix(one, next, fract(h * 37.0) * ${FALL.VARY.toFixed(2)});
}`;
export const TURN_GLSL = `vec3 turnLeaf(vec3 c, vec3 t) { return t.x < 0.0 ? c : t * min(dot(c, vec3(0.3, 0.59, 0.11)) * ${FALL.LIGHT.toFixed(2)}, 1.6); }`;
export const turnLeaf = (c, t) => { if (!t) return c; const l = Math.min((c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) * FALL.LIGHT, 1.6); return t.map((v) => v * l); };
export const wearFall = (sh, low = false) => { sh.uniforms.uFall = low ? FALL_U.LOW : FALL_U.TREES; sh.uniforms.uFallOn = FALL_U.ON; };

// ---------- the photo ----------
// How much of the trees in each cell of a tile are broadleaf ones that turn, G x G (0 .. 1). heights: H x H metres or null; pale: what
// the photo says of its woods where aspens grow (kin.js paleWoods), bare: woods out of leaf in it (woods.js leafOut), bytes or null
export function turningShare(id, box, heights, pale = null, bare = null, G = 64) {
  const out = new Float32Array(G * G), [n, s, w, e] = box, H = heights ? Math.round(Math.sqrt(heights.length)) : 0;
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const lat = n + (s - n) * (j + 0.5) / G, lon = w + (e - w) * (i + 0.5) / G, k = Math.floor((j + 0.5) / G * H) * H + Math.floor((i + 0.5) / G * H), y = heights ? heights[k] : null, b = Math.floor((j + 0.5) / G * 256) * 256 + Math.floor((i + 0.5) / G * 256);
    const own = y === null ? 0.4 : leafyShare(y, lat, lon);
    out[j * G + i] = id === 'aspen' ? Math.max(own, y === null ? 0 : aspenShare(lat, lon, y, pale ? pale[b] / 255 : null)) : Math.max(own, bare ? bare[b] / 255 : 0);
  }
  return out;
}
const hash = (i, j) => { let h = (i * 374761393 + j * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const s01 = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
// The trees in a tile's photo (n x n RGBA, changed in place) turn. id: which fall; share: turningShare; mpp: m a pixel; ox, oy: the
// tile's corner in pixels, so that the pattern runs on over its edge; trees(r, g, b): how surely a pixel is a tree's
export function paintAutumn(px, n, id, share, mpp, ox, oy, trees) {
  const F = FALLS.find((x) => x.id === id), P = FALL.PHOTO, G = Math.round(Math.sqrt(share.length)), cols = F.of.map(([hex, k]) => [srgb(hex), k]), all = cols.reduce((a, c) => a + c[1], 0), mean = [0, 1, 2].map((c) => cols.reduce((a, [v, k]) => a + v[c] * k, 0) / all);
  // (a pixel that holds many trees shows their mean, a small one the tree's own colour)
  const one = 1 - s01(P.TREE * 0.75, P.TREE * 3, mpp), cell = P.TREE / mpp, g = G / n, B = Math.max(1, Math.round(P.TREE / mpp / 2)), clone = F.grove ? new Float32Array(Math.ceil(n / B) + 1) : null;   // (clone: the groves along a row, worked out every few metres)
  let last = NaN;
  for (let y = 0, k = 0; y < n; y++) {
    const row = Math.floor((oy + y) / B), c0 = Math.floor(ox / B); if (clone && row !== last) { last = row; for (let i = 0; i < clone.length; i++) clone[i] = groves((c0 + i) * B * mpp * 1.4 + 900, row * B * mpp * 1.4) * 0.75; }
    for (let x = 0; x < n; x++, k += 4) {
      if (px[k + 3] === OPEN) continue; const r = px[k], gr = px[k + 1], b = px[k + 2], t = s01(...P.FROM, trees(r, gr, b)); if (!t) continue;
      const u = Math.max(0, (x + 0.5) * g - 0.5), v = Math.max(0, (y + 0.5) * g - 0.5), i = Math.floor(u), j = Math.floor(v), i1 = Math.min(G - 1, i + 1), j1 = Math.min(G - 1, j + 1), fu = u - i, fv = v - j;
      let w = t * ((share[j * G + i] * (1 - fu) + share[j * G + i1] * fu) * (1 - fv) + (share[j1 * G + i] * (1 - fu) + share[j1 * G + i1] * fu) * fv); if (w < 0.02) continue;
      const X = ox + x, Y = oy + y, h = F.grove ? clone[Math.floor(X / B) - c0] + hash(Math.floor(X / cell), Math.floor(Y / cell)) * 0.25 : hash(Math.floor(X / cell), Math.floor(Y / cell));
      let c = null, a = 0; for (const [col, share_] of cols) if (h < (a += share_)) { c = col; break; }
      const own = c ? 1 : 0, l = Math.min(P.MOST, Math.max(P.LEAST, (0.299 * r + 0.587 * gr + 0.114 * b) / P.REF)) * P.GAIN;
      w *= one * own + (1 - one) * all; const q = c || mean;
      for (let m = 0; m < 3; m++) px[k + m] += ((q[m] * one + mean[m] * (1 - one)) * l - px[k + m]) * w;
    }
  }
}
