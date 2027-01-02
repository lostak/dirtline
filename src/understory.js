// The forest's undergrowth: sword ferns on the shaded floor and leafy shrubs (huckleberry, salal, alder) at the
// forest's edges and lining the trails, as on any real singletrack through a mountain forest. Without it the
// trees stood on bare ground (a park, not a forest) and the trail had nothing brushing past it.
// Planted from the imagery's canopy cover like the forest itself (src/forest.js): ferns need shade (and give
// out up high, where the forest turns subalpine), shrubs like the light gaps: forest edges and the strip either
// side of a trail. Kept off trails, jumps, water and steep ground. Cached 16 m chunks in a ring round the camera,
// two instanced draw calls, swaying in the wind and growing out of the ground at the ring's edge (no popping).
// On every quality, phones included (a smaller ring on Low). plantUnder is pure (tested).
import * as THREE from '../vendor/three.module.min.js';
import { sent } from './sent.js';
import { wind } from './world.js';
import { BRIDGE } from './bridges.js';
import { juniperShare } from './climate.js';
import { BLOOM, bloomAt, brushy, SAGE } from './kin.js';
import { overShade } from './castshade.js';
import { coverOf, MOOR_U } from './groundcover.js';
import { leafLight, hazeOnce } from './leaflight.js';
import { dampen } from './rain.js';
import { SNOW_WHITE } from './winter.js';
import { inView, viewOf, TURN } from './grass.js';
import { lot } from './house-style.js';
import { BEDS } from './plantings.js';
import { shared, fernGeometry, shrubGeometry, wearFoliage, foliageParams } from './foliage.js';
const GARDEN = 0.4;   // the share of its wild bushes a garden keeps

export const C = 16;
// R: ring radius (m), S: planting grid (m; one site per S x S, jittered)
export const UNDER = { low: { R: 30, S: 2.6 }, medium: { R: 46, S: 2.3 }, high: { R: 62, S: 2.1 } };
// heather grows on green moor as on brown: this share of what stands on bare ground, where it is moor (src/kin.js MOORS)
export const HEATH = 0.55;
export const PLANT = {
  FERN_MIN: 0.25,        // canopy under this: too sunny for ferns
  FERN: 0.6,             // share of sites with a fern under full canopy
  FERN_TOP: [1500, 2000],   // m: ferns thin out from the first height, gone by the second
  SHRUB_EDGE: 0.32,      // share of sites with a shrub at a forest edge (canopy ~EDGE_AT)
  EDGE_AT: 0.45, EDGE_W: 0.3,
  SHRUB_IN: 0.04,        // ...under full canopy
  TRAILSIDE: 0.38,       // extra share in the strip beside a trail (TRAIL_STRIP m past its edge) where trees stand
  TRAIL_STRIP: 3.5,
  TRAIL_GAP: 0.65,       // m past a trail's edge kept clear (the tread and its shoulder)
  SAGE: 0.6,             // dry country instead: share of open sites with a sagebrush, in drifts, thinning out under trees
  HEATH: 0.6, STRAY: 0.3, HEATH_TOP: 0.3,   // open ground elsewhere: share of sites with a shrub on dry, bare slopes, in drifts (STRAY of that between them, LUSH of it on green meadow); canopy over which there is none
  LUSH: 0.22,
  BRUSH: 0.9, BRUSH_TOP: 0.6, GREY: 0.34, TALL: [1.35, 1.1], SIDE: [0.55, 0.75],   // under a blanket of brush (src/kin.js BRUSH): share of sites with a shrub, canopy over which there is none, the grey ones among them, their size and how much more; right beside a trail no more than SIDE, so much more for each m from it
  LUSH_FERN: 1.4, LUSH_BUSH: 0.6,      // in rain forest (w.lush): ferns against elsewhere, and the share of the bushes that is ferns too
  THICK: 0.9,            // the most a site's odds come to in the middle of a thicket
  FLAT: 0.55,            // normal.y under this: too steep (scree, cliffs)
};
const hash = (i, j, k = 0) => { let h = (i * 374761393 + j * 668265263 + k * 2246822519) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

// Bushes grow from runners and where birds sat: in thickets some metres across, the biggest in the middle, with open ground between them, and not one
// here and one there. thicketAt: how far into one (x, z) lies, 0 .. 1, as a rank: a tenth of all ground is above 0.9. thicken: with that rank, the odds of a
// bush where `odds` of the sites have one on the whole, and how deep in its thicket it stands (0 .. 1): the same number of bushes, but together
export const THICKET = { DENSE: 0.72, STRAY: 0.1, BIG: [0.84, 0.5], HALF: 2.3 };   // the share of a thicket's sites with a bush, the share of all bushes that stand alone; a bush's size alone, and how much more in the middle; of the waves below
export function thicketAt(x, z) {
  const v = Math.sin(x * 0.44 + 1.9 * Math.sin(z * 0.19)) + Math.sin(z * 0.41 + 1.7 * Math.sin(x * 0.23 + 1)) + 0.45 * Math.sin((x + z) * 1.13 + Math.sin(x * 0.9)), t = clamp01((v + THICKET.HALF) / (2 * THICKET.HALF)); return t * t * (3 - 2 * t);
}
export function thicken(odds, rank, o = [0, 0]) {
  const T = THICKET, D = Math.max(T.DENSE, odds), part = odds * (1 - T.STRAY) / D, deep = part > 0 ? clamp01((rank - 1 + part) / part) : 0; o[0] = Math.min(0.9, odds * T.STRAY + (deep > 0 ? D : 0)); o[1] = deep; return o;
}

// odds of a fern / a shrub at a site: canopy c (0..1), height y (m), edgeDist (m past the nearest trail's edge,
// Infinity when none is near)
export function fernOdds(c, y) {
  if (!(c >= PLANT.FERN_MIN)) return 0;
  const shade = (c - PLANT.FERN_MIN) / (1 - PLANT.FERN_MIN), high = clamp01((y - PLANT.FERN_TOP[0]) / (PLANT.FERN_TOP[1] - PLANT.FERN_TOP[0]));
  return PLANT.FERN * shade * (1 - high);
}
export function shrubOdds(c, edgeDist) {
  if (!(c > 0.08)) return 0;
  const edge = PLANT.SHRUB_EDGE * Math.max(0, 1 - Math.abs(c - PLANT.EDGE_AT) / PLANT.EDGE_W);
  const side = edgeDist >= PLANT.TRAIL_GAP && edgeDist < PLANT.TRAIL_STRIP ? PLANT.TRAILSIDE * Math.min(1, c / 0.3) : 0;
  return Math.min(0.85, edge + PLANT.SHRUB_IN * c + side);
}

// ... of a sagebrush: in drifts tens of metres across with bare ground between, at (x, z)
export function sageOdds(c, x, z) {
  const drift = 0.5 + 0.28 * Math.sin(x * 0.11 + 1.7 * Math.sin(z * 0.047)) + 0.28 * Math.sin(z * 0.13 + 1.3 * Math.sin(x * 0.061));
  return PLANT.SAGE * clamp01(drift) * (1 - 0.7 * c);
}

// ... of a shrub on an open slope that is no desert (manzanita, heather, dwarf juniper). dry: 0 green meadow .. 1 bare soil
export function heathOdds(c, dry, x, z) {
  if (c >= PLANT.HEATH_TOP) return 0;
  const v = Math.sin(x * 0.071 + 1.9 * Math.sin(z * 0.033)) + Math.sin(z * 0.083 + 1.6 * Math.sin(x * 0.041)) + 0.5 * Math.sin((x - z) * 0.21);
  return PLANT.HEATH * Math.max(PLANT.STRAY, clamp01((v + 0.2) / 1.1)) * (PLANT.LUSH + (1 - PLANT.LUSH) * dry) * (1 - c / PLANT.HEATH_TOP);
}

export const shrubColor = (tone, o = []) => { o[0] = 0.8 + tone * 0.4; o[1] = 0.85 + tone * 0.3; o[2] = 0.75 + (1 - tone) * 0.3; return o; };
// A plant on a slope stands between upright and square with the ground, this share of the way: its skirt lies on the ground below as above (an
// upright bush hung over the downhill side like a jellyfish, plain to see on snow)
export const SKIRT = 0.72;
// A shrub's own shape, by a draw 0 .. 1: some shoot up, some are round, some creep along the ground: [draw below this, width, height]
export const HABIT = [[0.3, 0.8, 1.28], [0.62, 1, 1], [1.01, 1.3, 0.62]];
export const habitOf = (yaw, x, z) => { const u = (yaw * 7.13) % 1, b = bloomAt(x, z); return b >= 0 && BLOOM.LOW[b] ? HABIT[2] : HABIT.find(([k]) => u < k); };
// ... and in the brush of a dry coast: round and dense, olive and blue-green more than green
export const BRUSHY = [0, 1.12, 1.02];
export const brushColor = (tone, o = []) => { const t = (tone * 5) % 1, g = 0.72 + t * 0.34; if (tone < 0.45) { o[0] = g * 1.12; o[1] = g * 0.9; o[2] = g * 0.92; } else if (tone < 0.8) { o[0] = g * 1.36; o[1] = g * 0.98; o[2] = g * 0.8; } else { o[0] = g * 1.05; o[1] = g * 0.96; o[2] = g * 1.5; } return o; };
export const BUSHY = 1.45;   // the shrub's leaves thin out toward its edge, so one a metre wide on paper looks far smaller
// what the shrub's green is multiplied by in dry country: silver-green sagebrush, with darker blackbrush and saltbush among it
export function sageColor(tone, o = []) {
  const t = (tone * 3) % 1; if (tone < 1 / 3) { o[0] = 1.15 + t * 0.35; o[1] = 0.85 + t * 0.2; o[2] = 1.0 + t * 0.46; } else { o[0] = 2.0 + t * 0.6; o[1] = 1.45 + t * 0.4; o[2] = 2.3 + t * 0.92; }
  return o;
}

// Chunk (ci, cj): { ferns, shrubs } as [x, y, z, scale, yaw, tone (1 .. 2: a sagebrush, 2 .. 3: brush), ...] and whether a site still lacked data.
// w: { canopyAt(x, z) -> 0..1 | undefined, has(x, z), ground(x, z), normalY(x, z), trailEdge(x, z) -> m past the
//      nearest trail's edge (negative on it, Infinity none near), blocked(x, z) -> jump, lift, water, building,
//      dryAt(x, z) -> 0..1 (src/climate.js; optional), brushAt(x, z) -> 0..1, how much of the open ground is under brush (optional), sageAt(x, z) -> 0..1, where sagebrush covers the open slopes of no desert (optional), bareAt(x, z) -> 0 green .. 1 bare soil (the photo; optional) }
// only: just what grows in the open, sagebrush and heath (src/scrub.js draws those farther out)
const TH = [0, 0];
export function plantUnder(w, ci, cj, S, size = C, only = false) {
  const ferns = [], shrubs = [], tilts = [[], []];   // (tilts: which way the ground looks under each, x and z of its normal)
  const dry = w.dryAt ? juniperShare(w.dryAt((ci + 0.5) * size, (cj + 0.5) * size)) : 0;
  let incomplete = false;
  const i0 = Math.ceil((ci * size) / S), i1 = Math.ceil(((ci + 1) * size) / S), j0 = Math.ceil((cj * size) / S), j1 = Math.ceil(((cj + 1) * size) / S);
  for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
    const x = (i + 0.1 + hash(i, j, 21) * 0.8) * S, z = (j + 0.1 + hash(i, j, 22) * 0.8) * S;
    const c = w.canopyAt(x, z);
    if (c === undefined || !w.has(x, z)) { incomplete = true; continue; }
    const r = hash(i, j, 23), brush = w.brushAt && c < PLANT.BRUSH_TOP ? w.brushAt(x, z) * PLANT.BRUSH * (1 - 0.5 * c / PLANT.BRUSH_TOP) : 0, thick = r < brush; let arid = !thick && hash(i, j, 27) < dry; if (!arid && !thick && w.sageAt && c < PLANT.HEATH_TOP && r < PLANT.SAGE) { const k = w.sageAt(x, z); arid = k > 0 && hash(i, j, 29) < k * clamp01((w.bareAt(x, z) - SAGE.SOIL[0]) / (SAGE.SOIL[1] - SAGE.SOIL[0])); }
    if (only && !thick && (arid ? r >= PLANT.SAGE : c >= PLANT.HEATH_TOP || r >= PLANT.THICK)) continue;
    const y = w.ground(x, z);
    const pf = arid ? 0 : Math.min(0.85, fernOdds(c, y) * (w.lush ? PLANT.LUSH_FERN : 1));
    let kind = -1, pe = null, heath = false, deep = 0;
    if (thick) { kind = 1; heath = true; }
    else if (arid) { if (r < sageOdds(c, x, z)) kind = 1; }
    else if (r < pf) { if (only) continue; kind = 0; }
    else if (c < PLANT.HEATH_TOP && r < (w.sageAt && dry < 1 && w.sageAt(x, z) > 0 ? PLANT.SAGE : PLANT.THICK) && r < thicken(heathOdds(c, w.bareAt ? w.bareAt(x, z) : 0, x, z), thicketAt(x, z), TH)[0]) { deep = TH[1]; kind = 1; heath = true; }
    else if (only) continue;
    else {
      if (c > 0.08) pe = w.trailEdge(x, z);
      if (r < pf + thicken(shrubOdds(c, pe ?? Infinity), thicketAt(x, z), TH)[0]) { kind = 1; deep = TH[1]; }
    }
    if (kind < 0) continue; if (w.lush && kind === 1 && !arid && !heath && hash(i, j, 28) < PLANT.LUSH_BUSH) kind = 0;
    if (pe === null) pe = w.trailEdge(x, z);
    if (pe < PLANT.TRAIL_GAP) continue;                     // the trail and its shoulder stay clear
    if (w.normalY(x, z) < PLANT.FLAT || w.blocked(x, z)) continue; if (w.tilt && !only) { const n = w.tilt(x, z); tilts[kind].push(n.x, n.z); }
    const h = hash(i, j, 24), out = kind ? shrubs : ferns;
    // (the grey ones come out wider for their size: BUSHY)
    if (thick) { const grey = hash(i, j, 30) < PLANT.GREY; out.push(x, y, z, Math.min(PLANT.TALL[0] + PLANT.TALL[1] * h * h, PLANT.SIDE[0] + PLANT.SIDE[1] * pe) / (grey ? BUSHY : 1), hash(i, j, 25) * 6.283, hash(i, j, 26) + (grey ? 1 : 2)); continue; }
    out.push(x, y, z, (arid || heath ? 0.45 + h * h * 0.75 : kind ? 0.7 + h * 0.75 : 0.75 + h * 0.6) * (kind && !arid ? THICKET.BIG[0] + THICKET.BIG[1] * deep : 1), hash(i, j, 25) * 6.283, hash(i, j, 26) + (arid ? 1 : 0));
  }
  return { ferns: new Float32Array(ferns), shrubs: new Float32Array(shrubs), tilts: tilts.map((t) => new Float32Array(t)), incomplete };
}

// ---------- out of the way ----------
// A fern or bush between the camera and the rider, or right at the lens, sinks into the ground as a whole.
// WIDE: its half width for each unit of its size, HIGH: its middle; PATH: m between its edge and the line of sight, from
// gone to standing; ALONG: the share of the way to the rider over which it is let stand again; LENS: m from the camera.
export const DUCK = { WIDE: 0.6, HIGH: 0.35, PATH: [0.3, 1.3], ALONG: [0.6, 1], LENS: [0.7, 2] };
const step = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
// p: the plant's foot from the eye, s: its size -> how much of it stands, 0..1. (JS twin of the shader's)
export function standing(p, s, see) {
  if (see[3] < 0.5) return 1;
  const y = p[1] + DUCK.HIGH * s, r = DUCK.WIDE * s, t = (p[0] * see[0] + y * see[1] + p[2] * see[2]) / Math.max(see[0] ** 2 + see[1] ** 2 + see[2] ** 2, 0.01), k = clamp01(t);
  const d = Math.hypot(p[0] - see[0] * k, y - see[1] * k, p[2] - see[2] * k) - r;
  return Math.min(Math.max(step(...DUCK.PATH, d), step(...DUCK.ALONG, t)), step(...DUCK.LENS, Math.hypot(p[0], y, p[2]) - r));
}
export const DUCK_GLSL = `
uniform vec4 uSee;
float standing(vec3 p, float s) {
  if (uSee.w < 0.5) return 1.0;
  p.y += ${DUCK.HIGH.toFixed(2)} * s; float r = ${DUCK.WIDE.toFixed(2)} * s, t = dot(p, uSee.xyz) / max(dot(uSee.xyz, uSee.xyz), 0.01), d = distance(p, uSee.xyz * clamp(t, 0.0, 1.0)) - r;
  return min(max(smoothstep(${DUCK.PATH.map((v) => v.toFixed(2)).join(', ')}, d), smoothstep(${DUCK.ALONG.map((v) => v.toFixed(2)).join(', ')}, t)), smoothstep(${DUCK.LENS.map((v) => v.toFixed(2)).join(', ')}, length(p) - r));
}`;

// a shrub's flowers: so many across the texture (one is about 2 cm), how wide in its cell, and from how many of them to a pixel on only their share of the leaves is drawn
export const FLOWER = { PER: 62, R: 0.4, FADE: [0.45, 1.1], COVER: 0.33 };
// flowers in clusters at the ends of the leafy sprays
function bloom(sh) {
  sh.uniforms.uBloomA = BLOOM.A; sh.uniforms.uBloomB = BLOOM.B; const f = (a, d) => a.map((v) => v.toFixed(d)).join(', ');
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec4 uBloomA, uBloomB;\nvarying vec4 vBloom;').replace('#include <begin_vertex>', `#include <begin_vertex>
        vBloom = vec4(0.0);
        #ifdef USE_INSTANCING
          { vec2 w = fract(instanceMatrix[3].xz * vec2(${f(BLOOM.PER_M, 4)})); float h = fract(dot(vec3(w, w.x * w.y), vec3(${f(BLOOM.MIX, 1)})));
            if (instanceColor.b < 1.06) vBloom = h < uBloomA.w ? vec4(uBloomA.rgb, 1.0) : h < uBloomA.w + uBloomB.w ? vec4(uBloomB.rgb, 1.0) : vBloom; vBloom.a *= 1.0 - wetP.w; }
        #endif`);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vBloom;').replace('#include <normal_fragment_begin>', `
      if (vBloom.a > 0.5 && leafy > 0.5) {
        // (the young leaves in the middle of each clump are its flowers: the texture has them already, at every distance)
        float on = smoothstep(${f(BLOOM.TIPS, 2)}, fol.g) * (0.35 + 0.65 * smoothstep(0.02, 0.12, vColor.g));
        // (small ones in clusters, each round its own eye; where one is less than a pixel, the share of the leaves they hide)
        vec2 bq = vFol.xy * ${FLOWER.PER.toFixed(1)}, bi = floor(bq), bo = fract(bq) - 0.5 - 0.5 * (vec2(fvh(bi), fvh(bi + 17.3)) - 0.5); float ba = atan(bo.y, bo.x), br = length(bo), bw = max(fwidth(bq.x), fwidth(bq.y)), bh = fvh(bi + 41.7);
        float petal = ${FLOWER.R.toFixed(2)} * (0.82 + 0.18 * cos(5.0 * ba + bh * 6.28)) * (0.75 + 0.4 * bh), dot_ = 1.0 - smoothstep(petal - bw * 0.5, petal + bw * 0.5 + 0.02, br), far_ = smoothstep(${FLOWER.FADE.map((v) => v.toFixed(2)).join(', ')}, bw);
        float shade = mix((0.72 + 0.5 * bh) * (1.0 - 0.45 * (1.0 - smoothstep(0.05, 0.13, br))), 0.9, far_);
        diffuseColor.rgb = mix(diffuseColor.rgb, vBloom.rgb * shade * (0.65 + 0.7 * fol.r), on * mix(dot_, ${FLOWER.COVER.toFixed(2)}, far_));
      }
      #include <normal_fragment_begin>`);
}
// a bare shrub in deep snow: it lies in clumps on the upper twigs, thicker towards the top (CAP: from where up it to where; HOLD: how much of a clump's leafy shape it fills)
export const CAPPED = { CAP: [0.05, 0.62], HOLD: [0.34, 0.5], SINK: 0.22 };
function capped(sh) {
  const f = (v) => v.toFixed(2);
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vCap;').replace('#include <begin_vertex>', `#include <begin_vertex>
        vCap = wetP.w * smoothstep(${f(CAPPED.CAP[0])}, ${f(CAPPED.CAP[1])}, position.y); transformed.y -= ${f(CAPPED.SINK)} * wetP.w;`);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vCap;').replace('#include <alphatest_fragment>', `
      if (vCap > 0.0 && vSnow < 0.0) { float held = smoothstep(${f(CAPPED.HOLD[0])}, ${f(CAPPED.HOLD[1])}, vCap * (0.35 + 0.8 * fol.r)); diffuseColor.rgb = mix(diffuseColor.rgb, ${SNOW_WHITE}, held); diffuseColor.a = max(diffuseColor.a, fol.a * held); }
      #include <alphatest_fragment>`);
}
// how much wider the shrub is along one line, and higher to one side of it
export const LOOSE = [0.24, 0.22];
// loose: it is a shrub that stands by itself (and no sprig, nor ivy on a wall)
export function plantMaterial(radius, fern, loose = false) {
  const m = new THREE.MeshLambertMaterial(foliageParams(false));
  m.onBeforeCompile = (sh) => {
    wearFoliage(sh, false); leafLight(sh); hazeOnce(sh, true); dampen(sh);
    sh.uniforms.uWind = wind; sh.uniforms.uR = radius;
    if (!fern) { bloom(sh); capped(sh); }
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWind;\nuniform float uR;' + DUCK_GLSL)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float ph = instanceMatrix[3].x * 0.61 + instanceMatrix[3].z * 0.47;
          // fronds bob at their tips, shrubs stir: sway grows with the height (and reach) of the vertex
          float k = (transformed.y * transformed.y + ${fern ? '0.25 * dot(transformed.xz, transformed.xz)' : '0.0'}) * ${fern ? '0.09' : '0.05'};
${loose ? `// no two alike: fuller and higher on one side, which one by where it stands
          { vec2 to = vec2(cos(ph * 5.3), sin(ph * 5.3)); float side = dot(transformed.xz, to); transformed.xz += to * side * ${LOOSE[0].toFixed(2)}; transformed.y *= 1.0 + ${LOOSE[1].toFixed(2)} * clamp(side * 2.0, -1.0, 1.0); }` : ''}
          transformed.x += sin(uWind * 1.9 + ph) * k;
          transformed.z += cos(uWind * 1.4 + ph * 1.2) * k * 0.7;
          // grow out of the ground toward the ring's edge, so the ring never shows
          float gd = distance(instanceMatrix[3].xz, cameraPosition.xz);
          transformed *= clamp((uR - gd) / 8.0, 0.0, 1.0) * ${fern ? '(1.0 - wetP.w) * ' : ''}standing(instanceMatrix[3].xyz - cameraPosition, length(instanceMatrix[0].xyz));
        #endif`);
  };
  m.customProgramCacheKey = () => (fern ? 'dirtline-fern11' : loose ? 'dirtline-shrub-loose1' : 'dirtline-shrub14');
  return m;
}

export class Understory {
  constructor(scene) {
    this.scene = scene; this.q = null; this.radius = { value: 30 };
    this.geos = [shared(fernGeometry()), shared(shrubGeometry())];
    this.mats = [plantMaterial(this.radius, true), plantMaterial(this.radius, false, true)];
    this.meshes = []; this.chunks = new Map(); this.cx = this.cz = Infinity; this.dirty = false; this.turn = 0; this.counts = [0, 0];
  }
  // smooth: the frame has MSAA (src/foliage.js foliageParams)
  setQuality(name, smooth = false) {
    const q = UNDER[name] || null;
    if (q === this.q) return;
    this.clear(); this.q = q;
    if (!q) return;
    for (const m of this.mats) if (m.alphaToCoverage !== smooth) { m.alphaToCoverage = smooth; m.needsUpdate = true; }
    this.radius.value = q.R;
    const sites = Math.PI * ((q.R + C) / q.S) ** 2;
    this.meshes = [0.62, 0.4].map((share, k) => {
      const im = new THREE.InstancedMesh(this.geos[k], this.mats[k], Math.ceil(sites * share) + 32);
      im.name = k ? 'shrubs' : 'ferns'; if (k) overShade(im, smooth);
      im.count = 0; im.frustumCulled = false; im.castShadow = false; im.receiveShadow = false;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.setColorAt(0, new THREE.Color(1, 1, 1)); im.instanceColor.setUsage(THREE.DynamicDrawUsage);
      this.scene.add(im);
      return im;
    });
  }
  clear() { for (const im of this.meshes) { this.scene.remove(im); im.dispose(); } this.meshes = []; this.reset(); }
  reset() { this.chunks.clear(); this.cx = this.cz = Infinity; this.toPlant = 0; for (const im of this.meshes) im.count = 0; this.counts = [0, 0]; }
  // the planting interface over the world
  static view(world) {
    return {
      lush: !!world.lush, canopyAt: (x, z) => world.canopyAt(x, z), dryAt: world.dryAt ? (x, z) => world.dryAt(x, z) : null, sageAt: world.sagy ? (x, z) => world.sageAt(x, z) : null, brushAt: world.brushK > 0 ? (x, z) => world.brushAt(x, z) : null,
      bareAt: (x, z) => { const o = world.coverAt && world.coverAt(x, z); if (!o) return 0; const w = coverOf(...o.map((v) => ((v / 255 + 0.055) / 1.055) ** 2.4)); return Math.min(1, w.soil + w.litter * 0.5 + w.stone * 0.3 + w.veg * HEATH * MOOR_U.value[3]); },
      has: (x, z) => world.terrain.has(x, z),
      ground: (x, z) => world.ground(x, z),
      normalY: (x, z) => world.normal(x, z).y, tilt: (x, z) => world.normal(x, z),
      trailEdge: (x, z) => { const n = world.index.nearest(x, z, PLANT.TRAIL_STRIP + 4, (t) => t.kind !== 'run'); return n ? n.dist - n.trail.width / 2 : Infinity; },
      blocked: (x, z) => (world.features && world.features.height(x, z) > 0.01) || world.wet(x, z) || (world.bareRock && world.bareRock(x, z) > 0.35) || (world.barren && world.barren(x, z, lot(Math.round(x * 3), Math.round(z * 3)))) || world.nearLift(x, z, 6) || (world.tableNear && world.tableNear(x, z)) || !!(world.bridges && world.bridges.on(x, z, BRIDGE.RAMP + 0.4))
        || (!!world.lawn && world.lawn(x, z) && lot(Math.round(x * 3), Math.round(z * 3)) > GARDEN * 0.25)   // (a bed here and there)
        || (!!world.mown && world.mown(x, z) && lot(Math.round(x * 3), Math.round(z * 3)) > GARDEN),
    };
  }
  // camera: only what may show in its view is drawn, and gone over again once it has turned
  update(world, x, z, budgetMs = 1.5, camera = null) {
    if (!this.q || !world || !world.index) return;
    const t0 = performance.now(), { R, S } = this.q, reach = R + C * 0.75;
    const ci0 = Math.floor((x - reach) / C), ci1 = Math.floor((x + reach) / C), cj0 = Math.floor((z - reach) / C), cj1 = Math.floor((z + reach) / C);
    const want = [];
    for (let cj = cj0; cj <= cj1; cj++) for (let ci = ci0; ci <= ci1; ci++) {
      const d = Math.hypot(ci * C + C / 2 - x, cj * C + C / 2 - z);
      if (d < reach) want.push([d, ci, cj]);
    }
    want.sort((a, b) => a[0] - b[0]);
    let w = null;
    let begun = false;
    for (const [, ci, cj] of want) {
      const key = ci * 100003 + cj, ch = this.chunks.get(key);
      if (ch && !(ch.incomplete && t0 - ch.at > 1500)) continue;
      if (begun && performance.now() - t0 > budgetMs) break; begun = true;   // (something every frame, however slow the phone)
      w = w || Understory.view(world);
      this.chunks.set(key, { ...plantUnder(w, ci, cj, S), at: performance.now() }); this.dirty = true; this.turn++;
    }
    const view = camera && viewOf(camera), was = this.view, turned = !view !== !was || (view && (view.fx * was.fx + view.fz * was.fz < Math.cos(TURN) || view.tan > was.tan * 1.02));
    // (the bushes by the houses' walls: looked for again now and then until all those near are planned)
    if (this.toPlant && t0 - this.toPlant > 600) { this.toPlant = 0; this.dirty = true; }
    if (!this.dirty && !turned && (x - this.cx) ** 2 + (z - this.cz) ** 2 < 16) return;
    this.cx = x; this.cz = z; this.dirty = false; this.view = view;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), tq = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), nv = new THREE.Vector3(), p = new THREE.Vector3(), s = new THREE.Vector3(), col = new THREE.Color();
    const n = [0, 0], R2 = (R + 2) * (R + 2);
    for (const [, ci, cj] of want) {
      const ch = this.chunks.get(ci * 100003 + cj); if (!ch || (view && !inView(ci * C + C / 2 - x, cj * C + C / 2 - z, C * 0.71 + 6, view))) continue;
      for (let k = 0; k < 2; k++) {
        const a = k ? ch.shrubs : ch.ferns, T = ch.tilts[k], im = this.meshes[k], cap = im.instanceMatrix.count;
        for (let i = 0; i < a.length && n[k] < cap; i += 6) {
          const px = a[i], pz = a[i + 2]; if ((px - x) ** 2 + (pz - z) ** 2 > R2 || (view && !inView(px - x, pz - z, 5.5, view))) continue;
          const sage = k && a[i + 5] >= 1 && a[i + 5] < 2, brush = k && a[i + 5] >= 2, tone = a[i + 5] % 1, sc = a[i + 3] * (sage ? BUSHY : 1);
          q.setFromAxisAngle(up, a[i + 4]); if (T.length) { const nx = T[i / 3] * SKIRT, nz = T[i / 3 + 1] * SKIRT; q.premultiply(tq.setFromUnitVectors(up, nv.set(nx, Math.sqrt(Math.max(0.1, 1 - nx * nx - nz * nz)), nz))); }
          const [, wide, high] = brush ? BRUSHY : k && !sage ? habitOf(a[i + 4], px, pz) : HABIT[1];
          s.set(sc * wide, sc * high * (k ? 0.75 + tone * 0.5 : 0.85 + tone * 0.3), sc * wide); p.set(px, a[i + 1] - (k ? 0.08 : 0.02), pz);
          m.compose(p, q, s); im.setMatrixAt(n[k], m);
          // ferns: lusher or a little yellowed; shrubs: a range of greens (salal dark, huckleberry and alder light)
          if (sage) col.setRGB(...sageColor(tone)); else if (brush) col.setRGB(...brushColor(tone));
          else if (k) col.setRGB(...shrubColor(tone)); else col.setRGB(0.88 + tone * 0.25, 0.9 + tone * 0.2, 0.8 + (1 - tone) * 0.15);
          im.setColorAt(n[k], col);
          n[k]++;
        }
      }
    }
    // what people planted along their walls (src/plantings.js): shrubs like the others, but as high as they were cut
    if (world.gardens && world.gardens.planted) {
      const im = this.meshes[1], cap = im.instanceMatrix.count, left = world.gardens.planted(x, z, R, t0 + budgetMs, (px, y, pz, size, yaw, tone, high) => {
        if (n[1] >= cap || (view && !inView(px - x, pz - z, 5.5, view))) return; q.setFromAxisAngle(up, yaw); s.set(size, high / BEDS.TALL, size); m.compose(p.set(px, y - 0.04, pz), q, s);
        im.setMatrixAt(n[1], m); im.setColorAt(n[1]++, col.setRGB(...shrubColor(tone)));
      });
      this.toPlant = left ? performance.now() : 0;
    }
    this.meshes.forEach((im, k) => { im.count = n[k]; sent(n[k], im.instanceMatrix, im.instanceColor); });
    this.counts = n;
    if (this.chunks.size > want.length * 3) for (const [key] of this.chunks) {
      const ci = Math.round(key / 100003), cj = key - ci * 100003;
      if (Math.hypot(ci * C - x, cj * C - z) > reach * 2) this.chunks.delete(key);
    }
  }
}
