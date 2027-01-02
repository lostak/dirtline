// Grass tufts around the rider: the satellite imagery is a blur up close, so a ring of instanced tufts
// (one draw call) gives the ground texture and movement. Tinted from the imagery's own open-ground
// colour per tile, and left out on trails, jumps, steep rock, desert and snow. Rebuilt as you move.
import * as THREE from '../vendor/three.module.min.js';
import { sent } from './sent.js';
import { grassy } from './decode.js';
import { meadow, meadowHue, coverOf, moored, hayed, shadowShare, SHADOWED } from './groundcover.js';
import { juniperShare } from './climate.js';
import { photoAlbedo } from './phototrue.js';
import { BRIDGE } from './bridges.js';
import { wind } from './world.js';
import { lightOnce, hazeOnce } from './leaflight.js';
import { SOD, SOD_GLSL, paintSod, sodCards } from './sod.js';
import { SNOW } from './winter.js';
import { dampen } from './rain.js';
import { ROCKIES } from './flora.js';
import { inView, viewOf, TURN } from './inview.js';
export { inView, viewOf, TURN };

// R: radius around the camera, S: grid spacing, bloom: share of the flowers (each costs three tufts). Built in 16 m chunks that are cached, so moving only builds
// the new chunks at the leading edge (a few per frame, on a time budget); the fade-out happens on the GPU.
const QUALITY = { low: { R: 16, S: 0.36, open: 0.52, wide: 1.6, bloom: 0.57 }, medium: { R: 25, S: 0.42, open: 0.7, wide: 1.15, bloom: 1 }, high: { R: 32, S: 0.4, open: 0.87, wide: 1, bloom: 1 } };
const C = 16;
// Beyond that ring a second one, three times as far across: a tenth as many clumps, each bigger, of fewer and broader
// blades. From the saddle the ground out there is seen edge-on, where a photo is a flat lawn and only what stands up
// shows. It comes up as the near tufts go down (IN: m over which), on the same clearings, with no flowers.
export const BEYOND = { low: { R: 48, S: 0.92, wide: 1.6, C: 24 }, medium: { R: 78, S: 0.95, wide: 1.3, C: 32 }, high: { R: 96, S: 0.9, wide: 1, C: 32 } };
// ... and a third, to where a tuft is a few pixels high: few and broad (size: times as large), so that an open slope across
// the way has something standing on it and not only its photo, a pale smear when seen edge-on
export const YONDER = { low: { R: 118, S: 2.2, wide: 2.2, size: 1.9, C: 40 }, medium: { R: 170, S: 2.2, wide: 1.8, size: 2, C: 44 }, high: { R: 210, S: 2.0, wide: 1.5, size: 2, C: 44 } };
export const RINGS = QUALITY;
// what sticks out of deep snow: where the wind keeps it low, in drifts some ten metres across, and next to nothing between them. (JS twin: stubbleAt)
const SNOW_KEEP = `${(SNOW.GRASS.KEEP * 2).toFixed(3)} * smoothstep(0.35, 0.85, 0.5 + 0.25 * (sin(instanceMatrix[3].x * 0.31 + 1.7 * sin(instanceMatrix[3].z * 0.17)) + sin(instanceMatrix[3].z * 0.37 + 1.3 * sin(instanceMatrix[3].x * 0.13))))`;
export const stubbleAt = (x, z) => { const t = Math.min(1, Math.max(0, (0.5 + 0.25 * (Math.sin(x * 0.31 + 1.7 * Math.sin(z * 0.17)) + Math.sin(z * 0.37 + 1.3 * Math.sin(x * 0.13))) - 0.35) / 0.5)); return SNOW.GRASS.KEEP * 2 * t * t * (3 - 2 * t); };
const IN = 8, LAID = [QUALITY, BEYOND, YONDER];
// under tree canopy (world.canopyAt, from the imagery) the floor is needles and shade, not meadow: tufts thin
// out to UNDER of their open-ground count at full canopy and turn toward the duff colour
// ... but a trail lets the light in: along its edges they stand at EDGE of that count, down to UNDER by OUT m from it
export const UNDER = 0.3, SUNLIT = { EDGE: 0.95, IN: 1.6, OUT: 4.5 };
// ... and how far such grass goes to a meadow's green, and its light (woods' turf is darker than the open land the photo's colour is from)
export const GLADE = { K: 0.8, LIGHT: 0.72 };
export const lightOf = (off) => Math.min(1, Math.max(0, (SUNLIT.OUT - off) / (SUNLIT.OUT - SUNLIT.IN)));
export const underTrees = (off) => UNDER + (SUNLIT.EDGE - UNDER) * lightOf(off);
// how thick the grass stands on what the photo shows: full on green ground, thin on bare soil, a few blades among stones
export const STAND = { veg: 1, moor: 0.95, soil: 0.7, stone: 0.16, litter: 0.6 };
// Grass does not stand evenly: it thins to THIN of its count and SHORT of its height in ragged patches a few metres across that
// run into each other. (It used to leave out whole 4 m squares, and beside a trail one lay there like a painted lawn.)
export const PATCHY = { THIN: 0.4, SHORT: 0.6, FROM: -0.9, FULL: 0.35 };
export function patchy(x, z) {
  const v = Math.sin(x * 0.71 + 1.8 * Math.sin(z * 0.33)) + Math.sin(z * 0.79 + 1.6 * Math.sin(x * 0.27 + 2)) + 0.5 * Math.sin((x - z) * 1.31), t = Math.min(1, Math.max(0, (v - PATCHY.FROM) / (PATCHY.FULL - PATCHY.FROM)));
  return t * t * (3 - 2 * t);
}
// the photo's mean colour round (x, z), looked at in nine places d m apart; null where there is none
export function seenHere(world, x, z, d) {
  let n = 0; const o = [0, 0, 0]; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const c = world.coverAt(x + i * d, z + j * d); if (c) { n++; for (let k = 0; k < 3; k++) o[k] += c[k]; } }
  return n ? o.map((v) => v / n) : null;
}
// Beside a trail it stands thick right down to the dirt, GAP m from its edge, and shorter there, where feet and tyres keep it
// down (LOW of its size at the edge, all of it WIDE m out). Past FROM .. TO m only `open` of the sites are planted: the verge is
// what you look down on, the meadow beyond is seen from the side and looks as full with fewer. STEEP: normal.y of the land under which none grows (rock and scree).
export const VERGE = { GAP: 0.14, LOW: 0.55, WIDE: 1.1, FROM: 0.7, TO: 2.2 }, STEEP = 0.78;
// ... and in dry country (juniperShare) most of the ground is bare between the shrubs
export const STEPPE = 0.35;
// how dried out a tuft is where the climate is dry (steppe 0..1); lot 0..1: some are greener than others
export const sunDried = (steppe, lot) => steppe * Math.min(1, 0.72 + 0.5 * lot);
const STRAW = [1.3, 1.06, 0.55];      // dried grass, times the ground's own brightness
const DUFF = [0.06, 0.04, 0.018];     // linear: sRGB ~ (70, 56, 36), dry needles in shade
// on a slope a tuft leans this far from upright to square with the ground, and so takes the sun as the ground does
export const LEAN = 0.7;
// Wildflowers: open meadows flower in patches, one species leading each patch and a few of another mixed in,
// as mountain meadows do: which ones, src/flora.js says by the place. Shade (canopy), steep ground, trails
// and water get none; dry, yellowed grass has fewer. One instanced mesh a shape (three or four draw calls in a place),
// about 60 triangles a clump. The rings beyond have them as spots of their colour.
export const FLOWERS = {
  PATCH: 7,            // m: the patch cells
  SHARE: 0.3,          // of lush meadow cells that are in flower (DRY of that where the grass is dry)
  DRY: 0.5, STEPPE: 0.03,   // ... and of that again in a desert or steppe climate
  DENSE: 0.3,          // of the tufts in a flowering patch that carry a flower
  MIX: 0.2,            // flowers of a second species in a patch
  OPEN: 0.2,           // canopy over this: too shady
  FLAT: 0.78,          // normal.y under this: too steep
  BEND: [2.6, 0.31],   // m: how far the edges of the patches wander, and how often
  FAR: { SHARE: [0, 0.3, 0.42], KEEP: 0.3, SLIM: 0.7, TALL: [1, 0.85, 0.55] },   // of the clumps of the ring beyond and of the third in a flowering patch, how many are in its colour; how much of the grass is left in that, how wide and high they are of a clump
  SHAPES: ['daisy', 'spike', 'brush', 'cup', 'globe'],
  // name, colour (sRGB), stem height (m), shape
  SPECIES: ROCKIES,    // where a world does not say (world.flora)
};
// the flowering patch a spot lies in: cells whose edges wander, so no meadow is a chequerboard
export function patchOf(x, z) { const [a, k] = FLOWERS.BEND, P = FLOWERS.PATCH; return [Math.floor((x + a * Math.sin(z * k + 1.3 * Math.sin(x * k * 0.6))) / P), Math.floor((z + a * Math.sin(x * k * 1.1 + 2 + 1.3 * Math.sin(z * k * 0.7))) / P)]; }
export const LAWN = { LEFT: 0.16, H: 0.5 };   // round the houses: the share of tufts the mower left, and how high they are
// lush: the imagery's open-ground tint is green rather than straw
const FLOWER_SWAY = '0.12';
export const lush = (tint) => !!tint && tint[1] > tint[0] * 1.02;

// A patch of sward: slender blades standing all over a disc (not a rosette from one root), so neighbouring patches run
// together: most of them short and lying over, a third standing, a few tall ones nodding in seed. One triangle a blade, lit
// from above on both sides. A blade's foot has the ground's own brightness, so a patch grows out of the ground instead of
// standing on it like pins; its tip catches the light. wide: blade width factor (screens without anti-aliasing need
// broader ones).
export const TUFT = { BLADES: 13, R: 0.36, FOOT: 0.62, TIP: 1.7 };
export function tuftGeometry(wide = 1) {
  const pos = [], col = [], sod = [];
  for (let i = 0; i < TUFT.BLADES; i++) {
    const a = i * 2.399 + 0.3, r = TUFT.R * Math.sqrt((i + 0.5) / TUFT.BLADES), q = i * 1.7 + a, h1 = ((i * 7) % 11) / 10, tall = i % 9 === 4, up = tall || i % 3 === 0;
    const h = tall ? 0.4 + 0.12 * h1 : up ? 0.23 + 0.13 * h1 : 0.1 + 0.1 * h1, lean = h * (up ? 0.25 + 0.5 * ((i * 5) % 7) / 6 : 0.8 + 0.9 * ((i * 5) % 7) / 6), w = (tall ? 0.0065 : up ? 0.01 : 0.013) * wide;
    const x = Math.cos(a) * r, z = Math.sin(a) * r, px = -Math.sin(q) * w, pz = Math.cos(q) * w;
    pos.push(x - px, 0, z - pz, x + px, 0, z + pz, x + Math.cos(q) * lean, h, z + Math.sin(q) * lean);
    blade(col, tall || i % 5 === 1, TUFT.FOOT, TUFT.TIP * (0.9 + 0.2 * h1)); sod.push(0, 0, 0, 0, 0, 0, 0, 0, 0);
  }
  const low = sodCards(); pos.push(...low.pos); sod.push(...low.at); for (let i = 0; i < low.pos.length; i += 3) col.push(...low.tint);
  const g = new THREE.BufferGeometry(); g.setAttribute('sod', new THREE.Float32BufferAttribute(sod, 3));
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length / 3).fill([0, 1, 0]).flat(), 3));
  return g;
}

// a blade's colours, foot and tip, times the ground's: green ones greener than it, dry ones straw
function blade(col, dry, lo, hi) {
  const F = dry ? [1.08, 0.98, 0.82] : [0.96, 1.04, 0.9], T = dry ? [1.16, 1.0, 0.7] : [0.9, 1.06, 0.72], f = F.map((v) => v * lo);
  col.push(...f, ...f, ...T.map((v) => v * hi));
}
// A clump for the ring beyond: as many metres of ground, a third of the triangles.
export const CLUMP = { BLADES: 8, R: 0.6 };
export function clumpGeometry(wide = 1) {
  const pos = [], col = [];
  for (let i = 0; i < CLUMP.BLADES; i++) {
    const a = i * 2.399 + 0.9, r = CLUMP.R * Math.sqrt((i + 0.4) / CLUMP.BLADES), q = i * 1.9 + a, h1 = ((i * 7) % 11) / 10, h = 0.24 + 0.28 * h1, lean = h * (0.2 + 0.4 * ((i * 5) % 7) / 6), w = 0.034 * wide;
    const x = Math.cos(a) * r, z = Math.sin(a) * r, px = -Math.sin(q) * w, pz = Math.cos(q) * w;
    pos.push(x - px, 0, z - pz, x + px, 0, z + pz, x + Math.cos(q) * lean, h, z + Math.sin(q) * lean);
    blade(col, i % 4 === 1, 0.78, 1.45);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length / 3).fill([0, 1, 0]).flat(), 3));
  return g;
}

// A flower clump, by the shape its species grows in: 'daisy' a ring of petals round a raised disc, 'spike' whorls of
// florets thinning up the stem over the buds at its tip, 'brush' ragged bracts dipped in colour, 'cup' five broad petals round
// a yellow heart, 'globe' a round head. Two or three stems of
// uneven height out of a few leaves. Unit height, scaled per instance; across it is in metres. petal: 1 where the
// species' colour goes, 0 on green parts and a daisy's disc. Everything is lit from above on both sides, like the grass.
const STEMS = { daisy: [[0, 0, 1], [0.075, 0.035, 0.8], [-0.04, 0.07, 0.66]], spike: [[0, 0, 1], [0.07, -0.05, 0.78]], brush: [[0, 0, 1], [0.05, 0.03, 0.86], [-0.035, 0.05, 0.72]], cup: [[0, 0, 1], [0.08, 0.03, 0.84], [-0.05, 0.07, 0.7]], globe: [[0, 0, 1], [0.065, -0.045, 0.82], [-0.05, 0.06, 0.68]] };
export function flowerGeometry(shape) {
  const pos = [], col = [], petal = [], GREEN = [0.16, 0.28, 0.1], DARK = [0.08, 0.15, 0.05], TAU = Math.PI * 2;
  const tri = (a, b, c, ca, cb = ca, cc = ca, p = 1) => { pos.push(...a, ...b, ...c); col.push(...ca, ...cb, ...cc); petal.push(p, p, p); };
  const grey = (v) => [v, v, v];
  STEMS[shape].forEach(([ox, oz, top], si) => {
    const turn = si * 2.1 + 0.4, w = 0.0045, at = (r, a, y) => [ox + Math.cos(a) * r, y, oz + Math.sin(a) * r];
    for (const a of [turn, turn + Math.PI / 2]) tri(at(w, a, 0), at(w, a + Math.PI, 0), [ox, top, oz], DARK, DARK, GREEN, 0);
    if (shape === 'daisy') {
      // the head leans over to one side, so it shows its face to a rider as well as to the sky
      const N = 9, R = 0.038, lx = Math.cos(turn) * 0.9, lz = Math.sin(turn) * 0.9, head = (r, a, up) => { const x = Math.cos(a) * r, z = Math.sin(a) * r; return [ox + x, top + up - (x * lx + z * lz) * 2.6, oz + z]; };
      for (let i = 0; i < N; i++) { const a = i * TAU / N; const l = head(R * 0.68, a + 0.3, 0.02), k = head(R * 0.68, a - 0.3, 0.02); tri(head(0.004, a, 0), l, k, grey(0.6), grey(0.95), grey(0.86)); tri(k, l, head(R * (0.94 + 0.12 * (i % 2)), a, 0.01), grey(0.86), grey(0.95), grey(1.05)); }
      const gold = [0.75, 0.42, 0.04], rust = [0.4, 0.18, 0.02];
      for (let i = 0; i < 4; i++) tri(head(0.011, i * TAU / 4, 0.02), head(0, 0, 0.065), head(0.011, (i + 1) * TAU / 4, 0.02), rust, gold, rust, 0);
    } else if (shape === 'spike') {
      const W = 8, P = 4;
      for (let k = 0; k < W; k++) {
        const f = k / (W - 1), y = top * (0.46 + 0.5 * f), r = 0.03 * (1 - 0.78 * f), h = 0.075 * (1 - 0.45 * f);
        for (let i = 0; i < P; i++) { const a = turn + i * TAU / P + k * 0.8; tri(at(0.003, a, y + h * 0.9), at(r, a + 0.6, y + h * 0.15), at(r, a - 0.6, y - h * 0.1), grey(0.55), grey(1.15 - 0.35 * f), grey(0.95 - 0.35 * f)); }
      }
    } else if (shape === 'cup') {
      // open to the sky and a little to one side, its petals standing up round the heart
      const N = 5, lx = Math.cos(turn) * 0.5, lz = Math.sin(turn) * 0.5, head = (r, a, up) => { const x = Math.cos(a) * r, z = Math.sin(a) * r; return [ox + x, top + up - (x * lx + z * lz) * 2.2, oz + z]; };
      for (let i = 0; i < N; i++) { const a = turn + i * TAU / N, l = head(0.032, a + 0.52, 0.06), k = head(0.032, a - 0.52, 0.06), t = head(0.037, a, 0.085); tri(head(0.003, a, -0.02), l, k, grey(0.55), grey(0.95), grey(0.84)); tri(k, l, t, grey(0.84), grey(0.95), grey(1.1)); }
      for (let i = 0; i < 3; i++) tri(head(0.008, i * TAU / 3, 0.015), head(0, 0, 0.05), head(0.008, (i + 1) * TAU / 3, 0.015), [0.5, 0.34, 0.03], [0.7, 0.5, 0.06], [0.5, 0.34, 0.03], 0);
    } else if (shape === 'globe') {
      // a ball of florets: two rings of points and a tip, darker below
      const N = 6, R = 0.026, h = 0.075, y0 = top - 0.03, ring = (r, a, y) => at(r, a, y0 + y * h);
      for (let i = 0; i < N; i++) { const a = turn + i * TAU / N, b = a + TAU / N, m = a + TAU / N / 2; tri(ring(0.004, m, 0), ring(R, b, 0.45), ring(R, a, 0.45), grey(0.42), grey(0.8), grey(0.72)); tri(ring(R, a, 0.45), ring(R, b, 0.45), ring(R * 0.62, m, 0.9), grey(0.72), grey(0.8), grey(1.05)); tri(ring(R * 0.62, m, 0.9), ring(R * 0.62, m + TAU / N, 0.9), ring(0, 0, 1.12), grey(1), grey(1), grey(1.15)); }
    } else {
      for (let i = 0; i < 14; i++) {
        const a = turn + i * 2.4, up = (i % 7) / 6, y = top * (0.6 + 0.24 * up), r = 0.03 - 0.018 * up;
        tri(at(0.009, a + 1.3, y + 0.03), at(0.009, a - 1.3, y + 0.03), at(r, a, y + 0.17), grey(0.42), grey(0.5), grey(1.1));
      }
    }
  });
  // leaves at the foot
  for (let i = 0; i < 6; i++) { const a = i * 1.05 + 0.2, c = Math.cos(a), z = Math.sin(a), l = 0.07 + 0.03 * (i % 3); tri([c * 0.01 - z * 0.012, 0.06, z * 0.01 + c * 0.012], [c * 0.01 + z * 0.012, 0.06, z * 0.01 - c * 0.012], [c * l, 0.3 + 0.07 * (i % 2), z * l], DARK, DARK, GREEN, 0); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('petal', new THREE.Float32BufferAttribute(petal, 1));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length / 3).fill([0, 1, 0]).flat(), 3));
  return g;
}

let sward = null;
function sodTexture() {
  if (sward) return sward; sward = new THREE.DataTexture(paintSod(), SOD.W, SOD.H); sward.wrapS = THREE.RepeatWrapping; sward.colorSpace = THREE.NoColorSpace;
  sward.magFilter = THREE.LinearFilter; sward.minFilter = THREE.LinearMipmapLinearFilter; sward.generateMipmaps = true; sward.needsUpdate = true; return sward;
}
function grassMaterial(radius, flower = false, from = null) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    // a blade or petal is lit from above whichever side you see
    if (flower) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
    sh.uniforms.uWind = wind; sh.uniforms.uR = radius; if (from) sh.uniforms.uIn = from;
    if (flower) {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float petal;')
        .replace('#include <color_vertex>', THREE.ShaderChunk.color_vertex.replace('vColor.rgb *= instanceColor.rgb;', 'vColor.rgb *= mix(vec3(1.0), instanceColor.rgb, petal);'));
    }
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWind;\nuniform float uR;' + (from ? '\nuniform float uIn;' : ''))
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float ph = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.53;
          float k = transformed.y * transformed.y * 0.9;
          transformed.x += sin(uWind * 2.2 + ph) * k;
          transformed.z += cos(uWind * 1.7 + ph * 1.3) * k * 0.6;
          // shrink into the distance so the ring never shows an edge
          float gd = distance(instanceMatrix[3].xz, cameraPosition.xz);
          transformed *= clamp((uR - gd) / 6.0, 0.0, 1.0)${from ? ` * clamp((gd - uIn) / ${IN.toFixed(1)}, 0.0, 1.0)` : ''};
        #endif`);
    if (!flower && !from) {
      sh.uniforms.sodMap = { value: sodTexture() };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 sod; varying vec3 vSod;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSod = sod;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSod; uniform sampler2D sodMap;')
        .replace('#include <color_fragment>', `#include <color_fragment>\nif (vSod.z > 0.5) { ${SOD_GLSL} if (sw.a < ${SOD.CUT.toFixed(2)}) discard; diffuseColor.rgb *= sw.r * 2.0; }`);
    }
    // a flower's geometry is unit height (the instance scales it), so its sway is set for a ~12 cm nod at the head
    if (flower) sh.vertexShader = sh.vertexShader.replace('transformed.y * transformed.y * 0.9', `transformed.y * transformed.y * ${FLOWER_SWAY}`);
    // in winter: a few dead tufts stick out of the snow, and no flowers
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec4 wetP;').replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          if (wetP.w > 0.0) { ${flower ? 'transformed *= 1.0 - wetP.w;' : `transformed *= mix(vec3(1.0), vec3(${SNOW.GRASS.THIN.toFixed(2)}, ${SNOW.GRASS.LOW.toFixed(2)}, ${SNOW.GRASS.THIN.toFixed(2)}), wetP.w) * (fract(instanceMatrix[3].x * 0.73 + instanceMatrix[3].z * 0.41) < ${SNOW_KEEP} ? 1.0 : 1.0 - wetP.w);${from ? '' : ' if (sod.z > 0.5) transformed *= 1.0 - wetP.w;'}`} }
        #endif`);
    dampen(sh);
    if (!flower) sh.fragmentShader = sh.fragmentShader.replace('#include <alphamap_fragment>', `diffuseColor.rgb = mix(diffuseColor.rgb, dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)) * vec3(${SNOW.GRASS.STRAW.map((v) => v.toFixed(2)).join(', ')}), wetP.w);\n#include <alphamap_fragment>`);
    if (!flower) { lightOnce(sh, true); hazeOnce(sh); }   // (a blade is a few pixels: one light, one haze a corner)
  };
  m.customProgramCacheKey = () => (flower ? 'dirtline-flower3' : from ? 'dirtline-grass-beyond5' : 'dirtline-grass7');
  return m;
}

const hash = (i, j) => { let h = (i * 374761393 + j * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// Grass `off` m from a trail's edge, where the clearings leave it `thick` (0..1): how far out of the verge it is (0 at the dirt, 1 outside),
// how full it stands, and the share of the planting sites that hold a tuft. `open`: the ring's own share for ground away from a trail.
export function standing(thick, off, open = 1) {
  const clamp = (v) => Math.min(1, Math.max(0, v)), verge = clamp((off - VERGE.GAP) / VERGE.WIDE), full = Math.max(thick, 1 - verge);
  return { verge, full, share: (PATCHY.THIN + (1 - PATCHY.THIN) * full) * (open + (1 - open) * clamp((VERGE.TO - off) / (VERGE.TO - VERGE.FROM))) };
}
// how level the land lies round a spot, 4 m across: normal.y
const landNormal = (world, x, z) => { const a = world.ground(x + 2, z) - world.ground(x - 2, z), b = world.ground(x, z + 2) - world.ground(x, z - 2); return 4 / Math.hypot(a, 4, b); };
export class Grass {
  // far: 1 the ring beyond, 2 the third (each made by the one before, which hands on whatever it is told)
  constructor(scene, far = 0) {
    this.scene = scene; this.mesh = null; this.q = null; this.geos = {}; this.geo = null; this.far = far; this.radius = { value: 20 }; this.from = { value: 0 }; this.mat = grassMaterial(this.radius, false, far ? this.from : null);
    this.beyond = far < 2 ? new Grass(scene, far + 1) : null;
    this.fgeos = far ? [] : FLOWERS.SHAPES.map(flowerGeometry); this.fmat = grassMaterial(this.radius, true); this.flowers = null;
    this.chunks = new Map(); this.cx = Infinity; this.cz = Infinity; this.dirty = false; this.view = null;
  }
  setQuality(name) {
    const q = LAID[this.far][name] || null;
    if (q === this.q) return;
    this.q = q; this.clear();
    if (this.beyond) this.beyond.setQuality(name);
    if (!q) return;
    this.radius.value = q.R; this.geo = this.geos[name] || (this.geos[name] = (this.far ? clumpGeometry : tuftGeometry)(q.wide));
    if (this.far) { this.from.value = LAID[this.far - 1][name].R - IN; }
    const max = Math.ceil(Math.PI * ((q.R + (q.C || C)) / q.S) ** 2 * 0.72);
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, max); this.mesh.name = ['grass', 'grass beyond', 'grass yonder'][this.far];
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.castShadow = false; this.mesh.receiveShadow = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(this.mesh);
    if (this.far) return;
    this.flowers = this.fgeos.map((g) => {
      const fm = new THREE.InstancedMesh(g, this.fmat, Math.ceil(max * FLOWERS.SHARE * FLOWERS.DENSE * 1.5) + 64);
      fm.name = 'flowers'; fm.count = 0; fm.frustumCulled = false; fm.castShadow = false; fm.receiveShadow = false;
      fm.instanceMatrix.setUsage(THREE.DynamicDrawUsage); fm.setColorAt(0, new THREE.Color(1, 1, 1)); fm.instanceColor.setUsage(THREE.DynamicDrawUsage);
      this.scene.add(fm); return fm;
    });
  }
  clear() {
    if (this.beyond) { this.beyond.clear(); this.beyond.q = null; }
    if (this.mesh) { this.scene.remove(this.mesh); this.mesh.dispose(); this.mesh = null; }
    if (this.flowers) { for (const fm of this.flowers) { this.scene.remove(fm); fm.dispose(); } this.flowers = null; }
    this.reset();
  }
  reset() { if (this.beyond) this.beyond.reset(); this.chunks.clear(); this.job = null; this.cx = this.cz = Infinity; if (this.mesh) this.mesh.count = 0; if (this.flowers) for (const fm of this.flowers) fm.count = 0; }
  // one 16 m chunk: the tufts' matrices and colours, independent of where the camera is
  // (planting: the same, a row of tufts at a time, for update)
  buildChunk(world, ci, cj) { const job = this.planting(world, ci, cj); let r; while (!(r = job.next()).done); return r.value; }
  *planting(world, ci, cj) {
    const { S, C: size } = this.q, C = size || 16, m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), nv = new THREE.Vector3(), tq = new THREE.Quaternion();
    const p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
    const i0 = Math.ceil((ci * C) / S), i1 = Math.ceil(((ci + 1) * C) / S), j0 = Math.ceil((cj * C) / S), j1 = Math.ceil(((cj + 1) * C) / S);
    const mat = [], col = [], fmat = [], fcol = [], fc = new THREE.Color(), fq = new THREE.Quaternion();
    // wait: a spot whose own colour is not in yet (the photo came without it first: a hill far off, then the ground you ride). Its grass has
    // the whole tile's colour until then, which can be as green as the fields beyond on a brown, cleared hill
    let incomplete = false, wait = null, tint = world.tintAt(ci * C + C / 2, cj * C + C / 2);
    if (tint === undefined) { incomplete = true; tint = false; }
    // a tile that is woods nearly all over has no open ground to take a colour from: what the photo shows right here, then
    // (such tiles had no grass at all, along the trails neither)
    if (tint === null && world.coverAt) tint = seenHere(world, ci * C + C / 2, cj * C + C / 2, C / 3);
    if (!grassy(tint)) return { mat: new Float32Array(0), col: new Float32Array(0), n: 0, fmat: new Float32Array(0), fcol: new Float32Array(0), fn: 0, incomplete, wait: null, at: performance.now() };
    const cx = ci * C + C / 2, cz = cj * C + C / 2, steppe = world.dryAt ? juniperShare(world.dryAt(cx, cz)) : 0, straw = world.strawAt ? world.strawAt(cx, cz) : steppe, hue = meadowHue(straw);
    const share = FLOWERS.SHARE * (lush(tint) ? 1 : FLOWERS.DRY) * (1 + (FLOWERS.STEPPE - 1) * steppe) * (world.flora ? world.flora.much : 1), SP = world.flora ? world.flora.species : FLOWERS.SPECIES;
    for (let j = j0; j < j1; j++) { if (j > j0) yield; for (let i = i0; i < i1; i++) {
      const h1 = hash(i, j), h2 = hash(j + 7, i - 3);
      if (h1 > 0.78) continue;
      const gx = (i + h2) * S, gz = (j + hash(i - 11, j + 5)) * S, thick = patchy(gx, gz), lot = hash(i + 19, j + 23);
      if (!world.terrain.has(gx, gz)) { incomplete = true; continue; }
      const tr = world.index.nearest(gx, gz, SUNLIT.OUT + 1.2, (t) => t.kind !== 'run');
      const off = tr ? tr.dist - tr.trail.width / 2 : 9; if (off < (this.far ? 0.6 : VERGE.GAP)) continue;         // the trail itself stays bare
      const { verge, full, share: stand } = standing(thick, this.far ? 9 : off, this.q.open); if (lot > stand) continue;
      // (what is quick to ask comes first: under dense crowns most spots end here)
      const cv = (world.canopyAt && world.canopyAt(gx, gz)) || 0;
      if (cv > 0 && hash(i + 31, j - 17) < cv * (1 - underTrees(this.far ? 9 : off))) continue;
      // steep ground is rock and scree: the land's own steepness, not that of the bank the trail is cut into
      const nr = world.normal(gx, gz); if (nr.y < STEEP && !(off < 2.5 && landNormal(world, gx, gz) >= STEEP)) continue;
      if (world.features && !world.features.grown(gx, gz)) continue;     // (jumps have it on their sides)
      if (world.bridges && world.bridges.on(gx, gz, BRIDGE.RAMP + 0.2)) continue;     // nor up through a deck or its ramps
      if (world.wet && world.wet(gx, gz)) continue;                     // no meadow on a lake
      if (world.bareRock && world.bareRock(gx, gz) > 0.35) continue;    // nor on bare rock
      if (world.barren && world.barren(gx, gz, hash(i + 17, j - 71))) continue;   // nor on ash
      if (world.lawn && world.lawn(gx, gz)) continue;                   // (a lawn of its own: src/lawns.js)
      const mown = !!world.mown && world.mown(gx, gz); if (mown && hash(i - 83, j + 41) > LAWN.LEFT) continue;   // a lawn: a tuft left standing here and there
      // the ground's own colour here: how thick the grass is, and what colour
      const own = world.coverAt && world.coverAt(gx, gz); let dry = 0; if (own === undefined && !wait) wait = [gx, gz];
      c.setRGB(...(own || tint).map((v) => v / 255), THREE.SRGBColorSpace);
      if (own) { const w = hayed(moored(coverOf(c.r, c.g, c.b), c.r * 0.3 + c.g * 0.59 + c.b * 0.11), [c.r, c.g, c.b], 1 - straw); if (hash(i - 47, j + 83) > (w.moor || 0) * STAND.moor + w.veg * STAND.veg + w.soil * STAND.soil + w.stone * STAND.stone + w.litter * STAND.litter) continue; dry = Math.max(1 - w.veg, sunDried(steppe, h2)) * 0.8; }
      if (steppe > 0 && hash(i + 61, j - 29) < steppe * (1 - STEPPE)) continue;
      const sc = (0.75 + h1 * 0.6) * (this.q.size || 1) * (VERGE.LOW + (1 - VERGE.LOW) * verge);
      q.setFromAxisAngle(up, h2 * 6.283).premultiply(tq.setFromUnitVectors(up, nv.set(nr.x * LEAN, 1 + (nr.y - 1) * LEAN, nr.z * LEAN).normalize()));
      s.set(sc, sc * (0.8 + h2 * 0.6) * (PATCHY.SHORT + (1 - PATCHY.SHORT) * full) * (mown ? LAWN.H : 1), sc); p.set(gx, world.ground(gx, gz) - 0.03, gz);
      m.compose(p, q, s); mat.push(...m.elements);
      const v = 0.85 + h2 * 0.3;
      { const k = shadowShare(c.r * 0.3 + c.g * 0.59 + c.b * 0.11), G = SHADOWED.GRASS; if (k > 0) c.setRGB(c.r + (G[0] - c.r) * k, c.g + (G[1] - c.g) * k, c.b + (G[2] - c.b) * k); }
      const glade = cv * (this.far ? 0 : lightOf(off)); dry *= 1 - glade * (1 - steppe);   // (the ground there wears the crowns' green in the photo, whatever the open land round it looks like, and so does its grass)
      c.setRGB(...meadow([c.r, c.g, c.b], hue)); if (glade > 0) { const u = (c.r * 0.3 + c.g * 0.59 + c.b * 0.11) * (1 - glade * (1 - GLADE.LIGHT)), k = glade * GLADE.K; c.setRGB(c.r + (u * hue[0] - c.r) * k, c.g + (u * hue[1] - c.g) * k, c.b + (u * hue[2] - c.b) * k); } const l = c.r * 0.3 + c.g * 0.59 + c.b * 0.11;
      c.setRGB(...[c.r, c.g, c.b].map((u, k) => u + (l * STRAW[k] - u) * dry));
      if (cv > 0) { const k = (cv - glade) * 0.42; c.setRGB(c.r + (DUFF[0] - c.r) * k, c.g + (DUFF[1] - c.g) * k, c.b + (DUFF[2] - c.b) * k); }
      // that is the photo's colour: now what has to be lit to look like it, as the ground itself does (src/phototrue.js)
      col.push(...photoAlbedo([c.r, c.g, c.b]).map((u) => u * v));
      // farther off a clump in flower is a spot of its colour among the green ones
      if (this.far && share > 0 && !mown && cv <= FLOWERS.OPEN && nr.y >= FLOWERS.FLAT && hash(i + 53, j + 29) < FLOWERS.FAR.SHARE[this.far]) {
        const [px, pz] = patchOf(gx, gz); if (hash(px + 101, pz - 77) < share) {
          let k = Math.floor(hash(px - 5, pz + 9) * SP.length); if (hash(i - 71, j + 3) < FLOWERS.MIX) k = Math.floor(hash(i + 13, j - 41) * SP.length);
          const { KEEP, SLIM, TALL } = FLOWERS.FAR, at = col.length - 3; fc.set(SP[k][1]); col[at] = col[at] * KEEP + fc.r * (1 - KEEP); col[at + 1] = col[at + 1] * KEEP + fc.g * (1 - KEEP); col[at + 2] = col[at + 2] * KEEP + fc.b * (1 - KEEP);
          s.set(sc * SLIM, s.y * TALL[this.far], sc * SLIM); m.compose(p, q, s); mat.length -= 16; mat.push(...m.elements);
        }
      }
      // a flower beside this tuft, in a flowering patch on open, gentle ground
      if (!this.far && cv <= FLOWERS.OPEN && nr.y >= FLOWERS.FLAT && off > 0.35) {
        const [px, pz] = patchOf(gx, gz);
        if (hash(px + 101, pz - 77) < share && hash(i + 53, j + 29) < FLOWERS.DENSE * (this.q.bloom || 1)) {
          let k = Math.floor(hash(px - 5, pz + 9) * SP.length);
          if (hash(i - 71, j + 3) < FLOWERS.MIX) k = Math.floor(hash(i + 13, j - 41) * SP.length);
          const sp = SP[k], h3 = hash(i - 29, j + 61), fx = gx + (h3 - 0.5) * 0.25, fz = gz + (h2 - 0.5) * 0.25;
          if (world.wet && world.wet(fx, fz)) continue;                 // (it stands a hand's breadth off: not in the pavement's side)
          fq.setFromAxisAngle(up, h3 * 6.283);
          s.set(1, sp[2] * (0.8 + h3 * 0.4), 1); p.set(fx, world.ground(fx, fz) - 0.02, fz);
          m.compose(p, fq, s); fmat.push(...m.elements);
          fc.set(sp[1]).multiplyScalar(0.9 + h1 * 0.2); fcol.push(fc.r, fc.g, fc.b, k + 32 * FLOWERS.SHAPES.indexOf(sp[3]));
        }
      }
    } }
    return { mat: new Float32Array(mat), col: new Float32Array(col), n: col.length / 3, fmat: new Float32Array(fmat), fcol: new Float32Array(fcol), fn: fcol.length / 4, incomplete, wait, at: performance.now() };
  }
  // world: needs ground, normal, tintAt, terrain.has, index, features. (x, z): where the camera is.
  // camera: tufts behind it are not drawn (all of them are without one).
  update(world, x, z, budgetMs = 2.5, camera = null) {
    if (!this.mesh || !world) return;
    if (this.beyond) this.beyond.update(world, x, z, budgetMs * 0.5, camera);
    const t0 = performance.now(), { R, C: size } = this.q, C = size || 16, reach = R + C * 0.75;
    const ci0 = Math.floor((x - reach) / C), ci1 = Math.floor((x + reach) / C), cj0 = Math.floor((z - reach) / C), cj1 = Math.floor((z + reach) / C);
    const want = [];
    for (let cj = cj0; cj <= cj1; cj++) for (let ci = ci0; ci <= ci1; ci++) {
      const d = Math.hypot(ci * C + C / 2 - x, cj * C + C / 2 - z);
      if (d < reach) want.push([d, ci, cj]);
    }
    want.sort((a, b) => a[0] - b[0]);
    const on = this.job && want.find(([, ci, cj]) => ci * 100003 + cj === this.job.key);   // what is begun is finished first
    let begun = false;
    for (const [, ci, cj] of on ? [on, ...want] : want) {
      const key = ci * 100003 + cj;
      const ch = this.chunks.get(key);
      if (ch && !(ch.incomplete && t0 - ch.at > 1500) && !(ch.wait && world.coverAt && world.coverAt(...ch.wait))) continue;
      if (begun && performance.now() - t0 > budgetMs) break; begun = true;   // the rest next frame, but something every frame, however slow the phone
      // begun, and gone on with next frame where it does not fit: a whole square in one go is a hitch
      if (!this.job || this.job.key !== key || this.job.world !== world) this.job = { key, world, it: this.planting(world, ci, cj) };
      let r; while (!(r = this.job.it.next()).done && performance.now() - t0 <= budgetMs);
      if (!r.done) break;
      this.job = null; this.chunks.set(key, r.value); this.dirty = true;
    }
    const view = camera && viewOf(camera), was = this.view;
    const turned = !view !== !was || (view && (view.fx * was.fx + view.fz * was.fz < Math.cos(TURN) || view.tan > was.tan * 1.02));
    if (!this.dirty && !turned && (x - this.cx) ** 2 + (z - this.cz) ** 2 < 4) return;
    this.cx = x; this.cz = z; this.dirty = false; this.view = view;
    const shown = view ? want.filter(([, ci, cj]) => inView(ci * C + C / 2 - x, cj * C + C / 2 - z, C * 0.71 + 2, view)) : want;
    // tuft by tuft: only those standing in the ring (2.5 m to spare: it is laid out again every 2 m) and in view
    const im = this.mesh, M = im.instanceMatrix.array, K = im.instanceColor.array, max = im.instanceMatrix.count, out2 = (R + 2.5) ** 2, in2 = this.far ? Math.max(0, this.from.value - 2.5) ** 2 : -1;
    let n = 0;
    for (const [, ci, cj] of shown) {
      const ch = this.chunks.get(ci * 100003 + cj); if (!ch) continue;
      const A = ch.mat, B = ch.col;
      for (let i = 0, k = 0; i < ch.n && n < max; i++, k += 16) {
        const dx = A[k + 12] - x, dz = A[k + 14] - z, d2 = dx * dx + dz * dz;
        if (d2 > out2 || d2 < in2 || (view && !inView(dx, dz, 3, view))) continue;
        const o = n * 16; for (let e = 0; e < 16; e++) M[o + e] = A[k + e];
        K[n * 3] = B[i * 3]; K[n * 3 + 1] = B[i * 3 + 1]; K[n * 3 + 2] = B[i * 3 + 2]; n++;
      }
    }
    im.count = n;
    sent(n, im.instanceMatrix, im.instanceColor);
    // flowers, each into its shape's mesh (fcol: rgb, and which of the place's species it is, with 32 times its shape)
    if (this.flowers) {
      const F = this.flowers, count = F.map(() => 0);
      for (const [, ci, cj] of shown) {
        const ch = this.chunks.get(ci * 100003 + cj); if (!ch) continue;
        for (let k = 0; k < ch.fn; k++) {
          const o = ch.fcol[k * 4 + 3] >> 5, at = count[o]; if (at >= F[o].instanceMatrix.count) continue;
          const FM = F[o].instanceMatrix.array, FK = F[o].instanceColor.array;
          for (let e = 0; e < 16; e++) FM[at * 16 + e] = ch.fmat[k * 16 + e];
          for (let e = 0; e < 3; e++) FK[at * 3 + e] = ch.fcol[k * 4 + e];
          count[o]++;
        }
      }
      F.forEach((fm, o) => { fm.count = count[o]; sent(count[o], fm.instanceMatrix, fm.instanceColor); });
    }
    // forget chunks well behind us
    if (this.chunks.size > want.length * 3) for (const [key] of this.chunks) {
      const ci = Math.round(key / 100003), cj = key - ci * 100003;
      if (Math.hypot(ci * C - x, cj * C - z) > reach * 2) this.chunks.delete(key);
    }
  }
}
