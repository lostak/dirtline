// Bare rock you ride over: the slickrock of the Colorado Plateau, granite slabs on the Pacific coast. The map does not say where it comes
// to the surface, so it lies in patches a few metres to a few tens of metres long, over the ground and the trail alike (the ground
// paints it, the trail's dirt lets it show), as much of it as there is in such a place. Where: PLACES. slabAt is the JS twin of the
// shaders', so plants, wheels, dust and tyre noise go by the rock you see. Which places in it: Bedrock, below: granite comes out on
// knolls and steep ground, not on a valley floor, and no rock shows where the photo is green.
import * as THREE from '../vendor/three.module.min.js';
import { ICE_PARS } from './winter.js';
export const SLAB = {
  PER_M: [0.043, 0.17], MIX: 0.72,   // two sizes of patch, and how much the big one counts
  EDGE: 0.035,                       // of that noise, from bare rock to none
  FROM: 45, FAR: 130,                // m from the camera that it is painted: whole .. gone (the photo has it further off)
  GRIT: 0.42, BAND: 0.13, GROOVE: 0.2, PER_LAYER: 1.5, FACE: 0.31,   // the grain; the layers the wind laid sand down in: how unlike, the grooves between, how many; the boulders' painted face, times a metre
  LINE: 0.3, LEFT: [0.1, 0.6],      // how dark tyres have made the line over it, and how much dirt they leave beside that: on sandstone, on granite (the woods' black soil is never far)
  GRIP: { SAND: 1.16, GRANITE: 1.1 }, ROLL: 0.011, ROUGH: 0.12,
};
// [S, N, W, E], how much of the ground (0 .. 1), the stone's colour against its own brightness, how bright, and what it is. The first
// that a place lies in. DASH: the white dashes painted on the rock at Moab, which show the way where there is no trail to see. red: how red the land
// is at least (0 .. 1), whatever the photo makes of it (src/soil.js redRock)
export const PLACES = [
  { box: [38.3, 39.0, -110.1, -109.1], much: 0.46, hue: [1.48, 0.89, 0.55], light: 0.33, kind: 'sand', red: 0.75, dash: true },   // Moab
  { box: [34.6, 35.1, -112.1, -111.5], much: 0.36, hue: [1.55, 0.86, 0.56], light: 0.27, kind: 'sand', red: 1 },             // Sedona
  { box: [36.6, 37.6, -113.8, -112.6], much: 0.4, hue: [1.5, 0.88, 0.54], light: 0.33, kind: 'sand', red: 0.8 },               // St George, Hurricane
  { box: [38.9, 39.4, -109.2, -108.4], much: 0.2, hue: [1.18, 0.98, 0.76], light: 0.36, kind: 'sand' },               // Fruita
  { box: [49.25, 50.3, -123.6, -122.6], much: 0.22, hue: [1.02, 1.0, 0.96], light: 0.34, kind: 'granite' },             // the North Shore, Squamish, Whistler
  { box: [38.6, 39.6, -120.5, -119.7], much: 0.26, hue: [1.05, 1.0, 0.92], light: 0.4, kind: 'granite' },             // Tahoe
  { box: [37.4, 37.9, -119.3, -118.8], much: 0.2, hue: [1.05, 1.0, 0.92], light: 0.4, kind: 'granite' },            // Mammoth
  { box: [-41.3, -41.0, 147.6, 148.1], much: 0.24, hue: [1.06, 1.0, 0.93], light: 0.34, kind: 'granite' },            // Derby
];
export const slabsAt = (lat, lon) => PLACES.find(({ box: [s, n, w, e] }) => lat >= s && lat <= n && lon >= w && lon <= e) || null;

// what the shaders read: [threshold (9: none here), 1 for granite, 1 for dashes, how bright], and the hue
export const SLAB_U = { value: new Float32Array([9, 0, 0, 0.3]) }, SLAB_HUE = { value: new Float32Array([1, 1, 1]) };
let here = null;
// the noise is not spread evenly: the threshold that leaves a share of it over, worked out once from a sample of it
let sorted = null;
export function overShare(share) {
  if (!sorted) { sorted = new Float32Array(6400); for (let i = 0; i < 6400; i++) sorted[i] = lies((i % 80) * 13.7, Math.floor(i / 80) * 13.7); sorted.sort(); }
  return sorted[Math.min(6399, Math.max(0, Math.round((1 - share) * 6399)))];
}
export function setSlabs(place) {
  if (place === here) return; here = place; bedrock.reset(); const v = SLAB_U.value;
  v[0] = place ? overShare(place.much) : 9; v[1] = place && place.kind === 'granite' ? 1 : 0; v[2] = place && place.dash ? 1 : 0; v[3] = place ? place.light : 0.3; SLAB_HUE.value.set(place ? place.hue : [1, 1, 1]);
}
const fr = (v) => v - Math.floor(v), h = (i, j) => { let a = fr(i * 0.1031), b = fr(j * 0.1167); const d = a * (b + 33.33) + b * (a + 33.33); a += d; b += d; return fr((a + b) * a * 7.13); };
const s3 = (t) => t * t * (3 - 2 * t), noise = (u, v) => { const i = Math.floor(u), j = Math.floor(v), a = s3(u - i), b = s3(v - j); return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b; };
const lies = (x, z) => noise(x * SLAB.PER_M[0], z * SLAB.PER_M[0]) * SLAB.MIX + noise(x * SLAB.PER_M[1], z * SLAB.PER_M[1]) * (1 - SLAB.MIX);
// how much bare rock there is at a spot, 0 .. 1. woods: how much forest stands there (its floor lies over the rock)
export function slabAt(x, z, woods = 0) {
  const T = SLAB_U.value[0]; if (T > 1) return 0; const t = Math.min(1, Math.max(0, (lies(x, z) - (1 - bedrock.at(x, z)) * BED.DROP - T) / SLAB.EDGE + 0.5)); return s3(t) * (1 - woods);
}

// How likely rock is to come to the surface, 0 .. 1, on a square of CELL m cells round the rider that wraps round (cell i is kept at
// i mod N), looked at again and again, a few cells a frame: heights and photos arrive bit by bit. Both shaders and slabAt read it.
export const BED = {
  N: 64, CELL: 5, TICK: 40,           // cells looked at a frame: all of them in under 2 s, long before you have ridden to the rim
  AT: 12,                                 // m to each side the ground is compared with
  SLOPE: [0.14, 0.4], KNOLL: [0.25, 0.9], // granite: from this slope, or this many m over the ground round it .. all there is
  GREEN: [0.05, 0.16],                    // how much greener than red and blue the photo is where meadow covers it .. all of it
  DROP: 0.4,                              // how far the noise falls short where there is none at all
};
const ss = (a, b, v) => s3(Math.min(1, Math.max(0, (v - a) / (b - a))));
// g: the ground there and at AT m to the east, west, south and north of it; photo: the ground's colour (sRGB 0..255) or null
export function comesOut([m, e, w, s, n], photo, granite) {
  const over = m - (e + w + s + n) / 4, slope = Math.hypot(e - w, s - n) / (2 * BED.AT);
  const land = granite ? Math.max(ss(...BED.SLOPE, slope), ss(...BED.KNOLL, over)) * (1 - ss(...BED.KNOLL, -over)) : 1;
  if (!photo) return land; const [r, g, b] = photo; return land * (1 - ss(...BED.GREEN, (g - Math.max(r, b)) / Math.max(1, (r + g + b) / 3)));
}
const mod = (a, n) => ((a % n) + n) % n;
class Bedrock {
  constructor() { this.px = new Uint8Array(BED.N * BED.N).fill(255); this.k = 0; this.on = false; this.U = { value: null }; this.texture(); }
  texture() { const t = this.U.value = new THREE.DataTexture(this.px, BED.N, BED.N, THREE.RedFormat, THREE.UnsignedByteType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; }
  reset() { this.px.fill(255); this.on = false; this.U.value.needsUpdate = true; }
  // the same as the texture gives, blended between the middles of the cells
  at(x, z) {
    if (!this.on) return 1; const N = BED.N, u = x / BED.CELL - 0.5, v = z / BED.CELL - 0.5, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, p = (q, r) => this.px[mod(r, N) * N + mod(q, N)];
    return ((p(i, j) * (1 - a) + p(i + 1, j) * a) * (1 - b) + (p(i, j + 1) * (1 - a) + p(i + 1, j + 1) * a) * b) / 255;
  }
  // ground(x, z): m, or null where not known yet; photo(x, z)
  update(x, z, ground, photo) {
    if (SLAB_U.value[0] > 1) return; const { N, CELL, AT } = BED, ci = Math.floor(x / CELL), cj = Math.floor(z / CELL), granite = SLAB_U.value[1] > 0.5; let changed = false;
    for (let left = this.on ? BED.TICK : N * N; left > 0; left--) {
      const k = this.k; this.k = (k + 1) % (N * N);
      // of the places kept in this cell, the one round the rider
      const a = k % N, i = ci - N / 2 + mod(a - ci + N / 2, N), j = cj - N / 2 + mod((k - a) / N - cj + N / 2, N), px = (i + 0.5) * CELL, pz = (j + 0.5) * CELL;
      const g = [ground(px, pz), ground(px + AT, pz), ground(px - AT, pz), ground(px, pz + AT), ground(px, pz - AT)], v = g.includes(null) ? 0 : Math.round(comesOut(g, photo(px, pz), granite) * 255);
      if (v !== this.px[k]) { this.px[k] = v; changed = true; }
    }
    this.on = true; if (changed) this.U.value.needsUpdate = true;
  }
}
export const bedrock = new Bedrock();

const f = (v) => v.toFixed(3);
export const SLAB_PARS = `
uniform vec4 slabK; uniform vec3 slabHue; uniform sampler2D bedMap;${ICE_PARS}
float slabLies(vec2 p) { return iceN(p * ${f(SLAB.PER_M[0])}) * ${f(SLAB.MIX)} + iceN(p * ${f(SLAB.PER_M[1])}) * ${f(1 - SLAB.MIX)} - (1.0 - texture2D(bedMap, p * ${(1 / BED.N / BED.CELL).toFixed(6)}).r) * ${f(BED.DROP)}; }
#define SLAB_IN(v) smoothstep(slabK.x - ${f(SLAB.EDGE / 2)}, slabK.x + ${f(SLAB.EDGE / 2)}, v)`;
// the ground: after its cover, before the photo's colours become light (so it is painted as the photo would show it).
// Needs camD, wn, sw, dn, duffK
export const SLAB_MAP = `
        if (slabK.x < 1.0 && camD < ${f(SLAB.FAR)}) {
          float lies = slabLies(vWorldP.xz), rock = SLAB_IN(lies) * (1.0 - smoothstep(${f(SLAB.FROM)}, ${f(SLAB.FAR)}, camD)) * (1.0 - duffK);
          // sand drifts up against it and the rock stands a hand over it: a line of shade round it
          float foot = smoothstep(slabK.x - ${f(SLAB.EDGE * 1.6)}, slabK.x - ${f(SLAB.EDGE * 0.3)}, lies) * (1.0 - rock) * step(camD, ${f(SLAB.FROM)});
          diffuseColor.rgb *= 1.0 - 0.28 * foot;
          if (rock > 0.0) {
            float soft = 1.0 - smoothstep(12.0, 60.0, camD), l = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)), wavy = iceN(vWorldP.xz * 0.23 + 5.0), fine = iceN(vWorldP.xz * 1.7);
            // (the painted grain without its stones: there are none on it)
            vec3 stone = mix(l, slabK.w, 0.72) * slabHue * (1.0 + ${f(SLAB.GRIT)} * (sw.g - 0.5) * (1.0 - sw.a) + 0.3 * (dn - 0.5) + 0.26 * (wavy - 0.5) + 0.14 * (fine - 0.5));
            // sandstone: the layers of an old dune, cut across, each its own tone and a groove between them. Granite: dark streaks and lichen
            float t = (vWorldP.y * 2.0 + dot(vWorldP.xz, vec2(0.62, 0.35)) + 3.4 * wavy + 0.12 * fine) * ${f(SLAB.PER_LAYER)}, ti = floor(t), tf = t - ti, tw = min(0.5, fwidth(t) + 0.02), seam = max(1.0 - smoothstep(0.0, tw + 0.05, tf), smoothstep(1.0 - tw, 1.0, tf));
            float layer = mix(iceH(vec2(ti, 3.0)), iceH(vec2(ti - 1.0, 3.0)), 0.5 * (1.0 - smoothstep(0.0, tw, tf))) - 0.5;
            stone *= mix(1.0 + soft * (${f(SLAB.BAND)} * 2.0 * layer - ${f(SLAB.GROOVE)} * seam * smoothstep(0.35, 0.6, fine)), 1.0, slabK.y);
            if (slabK.y > 0.5) {
              // (the same painted face as the boulders': chips, cracks, lichen), black where water runs down it, and moss in from the woods
              vec4 face = texture2D(rockMap, vWorldP.xz * ${f(SLAB.FACE)}), big = texture2D(rockMap, vWorldP.zx * ${f(SLAB.FACE * 0.23)} + 0.3);
              float run = smoothstep(0.5, 0.75, iceN(vec2(dot(vWorldP.xz, vec2(0.8, 0.6)) * 0.9, dot(vWorldP.xz, vec2(-0.6, 0.8)) * 0.16) + 9.0)), moss = smoothstep(0.52, 0.66, fine * 0.5 + dn * 0.5) * smoothstep(slabK.x + 0.1, slabK.x + 0.02, lies);
              stone *= mix(1.0, (0.35 + 1.3 * face.r), 0.4 + 0.6 * soft) * (0.5 + big.r) * (1.0 - 0.42 * run) * mix(vec3(1.0), vec3(1.12, 1.16, 1.0), face.g * 0.6);
              stone = mix(stone, vec3(0.13, 0.17, 0.055) * (0.5 + sw.r), moss * 0.85);
            }
            diffuseColor.rgb = mix(diffuseColor.rgb, stone, rock);
          }
        }`;
// the trail: over rock there is no dirt but what tyres leave, a dark line, and dashes of white paint. Needs vTg, vWay, lat, al, line, wide, e1
export const SLAB_TRAIL = `
          if (slabK.x < 1.0) {
            float sd = distance(vSeen, vec3(0.0)), rock = SLAB_IN(slabLies(vTg)) * (1.0 - smoothstep(${f(SLAB.FROM)}, ${f(SLAB.FAR)}, sd)) * (1.0 - woodsy) * (1.0 - wide) * (1.0 - wetP.w);   // (a gravel road is laid over it; snow lies on it)
            float paint = slabK.z * (1.0 - smoothstep(0.045, 0.06, abs(lat - 0.02))) * step(fract(al / 3.6), 0.13) * smoothstep(0.32, 0.5, e1.r + 0.12);
            float sooty = max(line * ${f(SLAB.LINE)}, mix(${SLAB.LEFT.map(f).join(', ')}, slabK.y) * (1.0 - smoothstep(0.5, 1.0, edge)) * (0.4 + 1.2 * e1.g));
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb * mix(1.0, 0.35, line), vec3(0.62, 0.6, 0.56), paint), rock);
            diffuseColor.a *= mix(1.0, max(sooty, paint * 0.85), rock);
          }`;
