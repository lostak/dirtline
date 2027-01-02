// Larches: the one conifer that turns. In summer a lighter, fresher green than the spruces round it, in October gold (and no two
// quite the same gold), in winter bare. Its boughs stand out level where a spruce's hang, and the sky shows through them.
// Which conifer is one is read off where it stands, by the same draw in the shaders, the far forest and here. Pure (tested).
import { FALL, drawAt, hash } from './autumn.js';
import { OPEN } from './fields.js';

export const LARCH = {
  // [south, north, west, east, share of the conifers low down, share high up, from .. to (m)], the first box that fits
  BOXES: [
    [46.2, 46.95, 9.5, 10.8, 0.25, 0.68, 1300, 1900],     // Engadine and Livigno: larch and stone pine up to the last trees
    [44.4, 47.3, 5.6, 11.5, 0.1, 0.5, 1100, 1900],        // the inner Alps
    [46, 48, 11.5, 16, 0.1, 0.36, 1000, 1800],            // and the eastern ones
    [35.3, 37.2, 137.4, 139.2, 0.5, 0.5, 0, 1],           // Nagano's planted karamatsu woods
    [51.4, 58.5, -6.5, -1.8, 0.16, 0.02, 250, 550],       // plantations in Wales and Scotland
    [50, 52.5, 6, 11, 0.07, 0.04, 400, 800],              // and in Germany
    [46, 50, -119.5, -113.4, 0.26, 0.2, 900, 1900],       // western larch, from Montana to the Kootenays
    [50, 51.7, -118, -114.5, 0, 0.3, 1850, 2200],         // the Rockies' larches, only under the last rocks
  ],
  GREEN: '#7e9c58', GOLD: ['#cf9a2c', '#b9802a', '#a89c3e'],   // a young needle's green; gold, copper, and one that is late
  TURN: [0.55, 0.85],          // up to here the draw gives gold to copper, and from here on the late ones
  SUMMER: 5.9, FALL: 5.2,      // how light it is, of the green it was (as FALL.LIGHT)
  LEVEL: 0.3, HEART: 0.42,     // m a bough's tip stands higher for each m out; how thick the dark in its middle is, of a spruce's
  PHOTO: { TREE: 8, REF: 58, LEAST: 0.5, MOST: 1.6, GAIN: 0.8, FROM: [0.34, 0.5] },   // in the photo under them (as FALL.PHOTO)
  AIR: 0.42, BARE: 0.1, GAPS: [23, 15], FROM: [0.38, 0.72],    // how much the gaps between its tufts take away, and the lost needles; gaps across and along a painted bough
};
const lin = (hex) => [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const ss = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); }, fr = (v) => v - Math.floor(v), f = (v, d = 4) => v.toFixed(d), v3 = (c) => `vec3(${c.map((v) => f(v)).join(', ')})`;
export const larchesAt = (lat, lon) => { const b = LARCH.BOXES.find(([s, n, w, e]) => lat >= s && lat <= n && lon >= w && lon <= e); return b ? b.slice(4) : [0, 0, 0, 1]; };
// the share of the conifers at height y that are larches; of: larchesAt's
export const larchShare = ([low, high, from, to], y) => low + (high - low) * ss(from, to, y);
export const LARCH_U = { value: new Float32Array([0, 0, 0, 1]) };
export const setLarches = (of) => LARCH_U.value.set(of);
// the JS twin of larchOf: its colour (linear) in fall or in summer, or null: no larch
export function larchLook(x, y, z, fall, of = LARCH_U.value) {
  const h = drawAt(x, z); if (h >= larchShare(of, y)) return null; if (!fall) return lin(LARCH.GREEN);
  const k = fr(h * 53), [a, b, late] = LARCH.GOLD.map(lin), t = ss(0, LARCH.TURN[0], k), u = ss(...LARCH.TURN, k); return a.map((v, i) => { const m = v + (b[i] - v) * t; return m + (late[i] - m) * u; });
}
// The larches in a tile's photo (n x n RGBA, changed in place) turn. leafy: the share of broadleaf trees in each cell (autumn.js turningShare),
// which have turned already; heights: m, square, or null; box: [north, south, west, east]; the rest as paintAutumn's
export function paintLarches(px, n, box, heights, leafy, mpp, ox, oy, trees) {
  const of = larchesAt((box[0] + box[1]) / 2, (box[2] + box[3]) / 2), P = LARCH.PHOTO; if (!heights || !(of[0] + of[1])) return;
  const G = Math.round(Math.sqrt(leafy.length)), H = Math.round(Math.sqrt(heights.length)), share = new Float32Array(G * G), at = (v) => Math.min(H - 1, Math.floor((v + 0.5) / G * H));
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) share[j * G + i] = (1 - leafy[j * G + i]) * larchShare(of, heights[at(j) * H + at(i)]);
  const gold = LARCH.GOLD.map(rgb), mean = [0, 1, 2].map((c) => gold[0][c] * 0.4 + gold[1][c] * 0.35 + gold[2][c] * 0.25), one = 1 - ss(P.TREE * 0.75, P.TREE * 3, mpp), cell = P.TREE / mpp, g = G / n;
  for (let y = 0, k = 0; y < n; y++) for (let x = 0; x < n; x++, k += 4) {
    const s = share[Math.floor((y + 0.5) * g) * G + Math.floor((x + 0.5) * g)]; if (px[k + 3] === OPEN || s < 0.02) continue;
    const r = px[k], gr = px[k + 1], b = px[k + 2], t = ss(...P.FROM, trees(r, gr, b)); if (!t) continue;
    // (a pixel that holds many trees shows their mean, a small one the tree's own colour)
    const h = hash(Math.floor((ox + x) / cell) + 17, Math.floor((oy + y) / cell) + 5), q = gold[h < s * 0.4 ? 0 : h < s * 0.75 ? 1 : 2], w = t * (one * (h < s ? 1 : 0) + (1 - one) * s), l = Math.min(P.MOST, Math.max(P.LEAST, (0.299 * r + 0.587 * gr + 0.114 * b) / P.REF)) * P.GAIN;
    for (let c = 0; c < 3; c++) px[k + c] += ((q[c] * one + mean[c] * (1 - one)) * l - px[k + c]) * w;
  }
}
// larchOf(where it stands): the colour of its needles, or x < 0: no larch
export const LARCH_GLSL = `
uniform vec4 uLarch;
vec3 larchOf(vec3 at) {
  vec2 w = fract(at.xz * vec2(${FALL.PER_M.map((v) => f(v)).join(', ')})); float h = fract(dot(vec3(w, w.x * w.y), vec3(${FALL.MIX.map((v) => f(v, 1)).join(', ')})));
  if (h >= mix(uLarch.x, uLarch.y, smoothstep(uLarch.z, uLarch.w, at.y))) return vec3(-1.0);
  float k = fract(h * 53.0);
  return uFallOn.x < 0.5 ? ${v3(lin(LARCH.GREEN))} * ${f(LARCH.SUMMER / FALL.LIGHT)} : mix(mix(${v3(lin(LARCH.GOLD[0]))}, ${v3(lin(LARCH.GOLD[1]))}, smoothstep(0.0, ${f(LARCH.TURN[0])}, k)), ${v3(lin(LARCH.GOLD[2]))}, smoothstep(${f(LARCH.TURN[0])}, ${f(LARCH.TURN[1])}, k)) * ${f(LARCH.FALL / FALL.LIGHT)};
}`;
// in the vertex shader, for a part of a tree at 'at' (needles: 1 a bough, 2 a whole painted crown, 0 the dark heart); vFol.z tells the fragment shader: 2 with its needles, 3 without
export const LARCH_STAND = (needle) => `
        if (uLarch.x + uLarch.y > 0.0 && aFol.z > -0.5) { vec3 larch = larchOf(instanceMatrix[3].xyz);
          if (larch.x > 0.0) {
            if (aFol.z < 0.5) transformed.xz *= wetP.w > 0.5 ? 0.0 : ${f(LARCH.HEART)};   // (bare it has none: the trunk goes on up to the top)
            else if (${needle}) { vFall = wetP.w > 0.5 ? vec3(-1.0) : larch; vFol.z = wetP.w > 0.5 ? 3.0 : 2.0; if (aFol.y < 0.5) transformed.y += ${f(LARCH.LEVEL)} * length(position.xz); vSnow *= wetP.w > 0.5 ? 0.45 : 1.0; } } }`;
// in the fragment shader, after the leaf has its colour (needs fvn). twig: the bare bough's colour
export const LARCH_AIR = (twig) => `
      if (vFol.z > 1.5) { float gaps = smoothstep(${LARCH.FROM.map((v) => f(v)).join(', ')}, fvn(vFol.xy * vec2(${LARCH.GAPS.map((v) => f(v, 1)).join(', ')})) * 0.7 + 0.3 * fvn(vFol.xy * ${f(LARCH.GAPS[0] * 3.1, 1)}));
        diffuseColor.rgb *= 1.12 - 0.34 * gaps; diffuseColor.a = max(0.0, diffuseColor.a - ${f(LARCH.AIR)} * gaps);
        if (vFol.z > 2.5) { diffuseColor.rgb = ${twig} * (0.6 + 0.8 * fol.r); diffuseColor.a = max(0.0, diffuseColor.a - ${f(LARCH.BARE)}); } }`;
