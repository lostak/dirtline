// Creeks up close: a band of wet stones with the water winding down the middle of it, the bed showing through where it is
// shallow, white where it drops. OpenStreetMap has every little stream (North Shore: 750 of them, 180 km), so only the ones
// round the rider are built (FAR), as one mesh, again each time they have moved MOVE. The helpers are pure (tested).
import { AFTER_PARS, SKY_THERE_GLSL } from './skyline.js';
import * as THREE from '../vendor/three.module.min.js';
import { SWARD } from './sward-paint.js';
import { SOIL_U, ofSoil } from './soil.js';
import { WET_U } from './rain.js';
import { ICE, SNOW_WHITE } from './winter.js';
import { FLUID_U, FLUID_PARS } from './stir.js';

export const CREEK = {
  // a creek that runs only after rain (OpenStreetMap: intermittent; most of the desert's): a wash of pale sand with bars of cobbles down it. SAND: how light it
  // is, how much of the place's own hue it has, MUD: the same of the water; CUT: how steeply its banks look cut; POOL: how deep one rides through it in the rain (src/world.js poolAt)
  // where the land is green it is no sand but a run of dark stones with moss on them, the grit between them that much (GRIT) of the sand's light
  DRY: { SAND: [0.245, 0.9], MUD: [0.105, 0.9], CUT: 0.5, THIN: 1.1, POOL: 0.7, GRIT: 0.36, MOSS: [0.036, 0.052, 0.014] },
  STEP: 3.5,               // m between two stations along it
  FAR: 340, FADE: 240,     // m from the rider: none past the first, narrower and narrower from the second
  MOVE: 40,                // m the rider goes before the ones round them are built again
  BANK: 1.55,              // m of stones either side of the water, at most; its outer edge is ragged
  WANDER: 0.45,            // m the water strays from the mapped line
  WIDE: [0.78, 1.3],       // times the mapped width, along the way
  TILT: 0.4,               // m its edges may follow the ground up or down from the middle
  LIFT: 0.06,              // above the ground
  FLOW_V: 5, FLOW_MIN: 0.5, FOAM: [0.03, 0.14],   // it runs FLOW_V x sqrt(grade) m/s, at least FLOW_MIN; white water from one grade to the other
  PERIOD: 1.7,             // s a piece of the pattern is carried before it is let go for a fresh one (two take turns)
};
// how fast it runs (m/s) and how much of it is white, by its grade (the shader has the same)
export const flowSpeed = (g) => Math.max(CREEK.FLOW_MIN, CREEK.FLOW_V * Math.sqrt(Math.max(0, g)));
export const foamShare = (g) => { const t = Math.min(1, Math.max(0, (g - CREEK.FOAM[0]) / (CREEK.FOAM[1] - CREEK.FOAM[0]))); return t * t * (3 - 2 * t); };
// a trail that goes through one: its dirt thins out on the stones of the bank and is all but gone in the bed, where only the wheels' line shows. (Laid on
// the bed whole, the two went in and out of each other in long triangles.) d: m in from the water's edge, less than 0 beside it
export const FORD = { FROM: -1.3, IN: 0.1, LEFT: 0.1 };
export const fordFade = (d) => { const t = Math.min(1, Math.max(0, (d - FORD.FROM) / (FORD.IN - FORD.FROM))); return 1 - (1 - FORD.LEFT) * t * t * (3 - 2 * t); };
// slow waves over the land: where a creek strays to and how wide it is depend on the place alone, so pieces of it cut at a map tile's edge still meet
const sway = (x, z) => (Math.sin(x * 0.23 + z * 0.11) + Math.sin(z * 0.31 - x * 0.17 + 2) + 0.6 * Math.sin((x + z) * 0.53)) / 2.6;
export const strayAt = (x, z) => sway(x, z) * CREEK.WANDER;
export const wideAt = (x, z) => CREEK.WIDE[0] + (CREEK.WIDE[1] - CREEK.WIDE[0]) * (0.5 + 0.5 * sway(x * 1.4 + 50, z * 1.4 - 90));

// a waterway as stations every STEP m or so: [x, z, way on x, way on z, metres along] each, corners rounded off by looking both ways
export function stations(pts, step = CREEK.STEP) {
  const at = [0]; for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const L = at[at.length - 1], n = Math.max(1, Math.round(L / step)), P = []; if (!(L > 0)) return P;
  for (let k = 0, i = 1; k <= n; k++) { const s = L * k / n; while (i < pts.length - 1 && at[i] < s) i++; const t = Math.min(1, (s - at[i - 1]) / (at[i] - at[i - 1] || 1)); P.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t, 0, 0, s]); }
  for (let k = 0; k <= n; k++) { const a = P[Math.max(0, k - 1)], b = P[Math.min(n, k + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; P[k][2] = (b[0] - a[0]) / l; P[k][3] = (b[1] - a[1]) / l; }
  return P;
}
// One creek (from station a to b) as a strip, added to out { pos, creek, idx }: across it the outer edge of the bank, the water's two edges, the
// other bank. creek: [metres along, metres across from the middle, half the water's width, grade: more than 0 where it runs on along the
// line, less where it runs back]; half its width is less than 0 where it runs only after rain. False (and nothing added) while some of its ground isn't in.
const ACROSS = [-2, -1, 1, 2];
export function strip(P, a, b, w, ground, out, dry = false) {
  const H = [], lo = Math.max(0, a - 1), hi = Math.min(P.length - 1, b + 1);
  const mid = (k) => { const [x, z, dx, dz] = P[k], s = strayAt(x, z); return [x - dz * s, z + dx * s]; };
  for (let k = lo; k <= hi; k++) { const [x, z] = mid(k), h = ground(x, z); if (h == null) return false; H[k] = h; }
  const pos = [], creek = [], idx = [], base = out.pos.length / 3;
  for (let k = a; k <= b; k++) {
    const [x, z] = mid(k), [, , dx, dz, s] = P[k], hw = w / 2 * wideAt(x, z), i = Math.max(lo, k - 1), j = Math.min(hi, k + 1), g = (H[i] - H[j]) / Math.max(0.1, P[j][4] - P[i][4]);
    for (const e of ACROSS) {
      const c = Math.abs(e) > 1 ? Math.sign(e) * (hw + CREEK.BANK) : e * hw, px = x - dz * c, pz = z + dx * c, h = ground(px, pz); if (h == null) return false;
      const T = Math.abs(e) > 1 ? 9 : CREEK.TILT, y = H[k] + Math.min(T, Math.max(-T, h - H[k])) + (Math.abs(e) > 1 ? 0.02 : CREEK.LIFT);
      pos.push(px, y, pz); creek.push(s, c, dry ? -hw : hw, g);
    }
    if (k > a) for (let q = 0; q < 3; q++) { const v = base + (k - a) * 4 + q; idx.push(v - 4, v - 3, v, v - 3, v + 1, v); }
  }
  for (const v of pos) out.pos.push(v); for (const v of creek) out.creek.push(v); for (const v of idx) out.idx.push(v);
  return true;
}

// Stones in it and along it, for the view that draws the trails' (src/rocks.js; same fields as src/detail.js rocks): a few at each station,
// always the same ones, most of them near the water's edge, where the current drops them
const hash = (x, z, k) => { const h = Math.sin(Math.round(x * 8) * 12.9898 + Math.round(z * 8) * 78.233 + k * 37.719) * 43758.5453; return h - Math.floor(h); };
export function stonesAt([x, z, dx, dz], w, out = []) {
  const s = strayAt(x, z), hw = w / 2 * wideAt(x, z);
  for (let k = 0; k < 3; k++) {
    const a = hash(x, z, k), b = hash(x, z, k + 10), e = hash(x, z, k + 20), big = hash(x, z, k + 30) ** 3; if (hash(x, z, k + 40) > 0.62) continue;
    const c = (a < 0.5 ? -1 : 1) * (hw + (b - 0.62) * 1.5) + s, l = (e - 0.5) * CREEK.STEP, r = 0.16 + 0.42 * big; if (Math.abs(c - s) > hw + CREEK.BANK - 0.7) continue;
    out.push({ kind: 'rock', x: x + dx * l - dz * c, z: z + dz * l + dx * c, r, h: 0.05 + r * (0.32 + 0.3 * a), yaw: e * 6.28, tone: b });
  }
  return out;
}

// ---------- three.js ----------
// FROM, FULL: m from the eye; SPEED: m/s the patches go; LEAN: how much higher the sky is it shows in them; WHITE: from where in a patch on it breaks, and how much
export const RUNS = { FROM: 5, FULL: 34, SPEED: 0.7, LEAN: 0.9, WHITE: [0.62, 0.84, 0.8] };
export function creekMaterial({ time, horizon, zenith, detail, sward, turf = { value: 0 } }) {
  const m = new THREE.MeshLambertMaterial({ transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), f = (v) => v.toFixed(3), C = CREEK;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { time, uHorizon: horizon, uZenith: zenith, detailMap: { value: detail }, swardMap: { value: sward }, soilK: SOIL_U, wetP: WET_U, turfy: turf }, FLUID_U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 creek;\nvarying vec4 vCreek;\nvarying vec3 vCW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCreek = creek; vCW = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec4 vCreek; varying vec3 vCW; uniform float time; uniform vec3 uHorizon, uZenith, soilK; uniform sampler2D detailMap, swardMap; uniform vec4 wetP; uniform float turfy;${FLUID_PARS}`)
      .replace('#include <color_fragment>', `
      vec3 wayV = cameraPosition - vCW; float awayV = length(wayV);
      vec4 s1 = texture2D(swardMap, vCW.xz * ${f(1 / SWARD.M)}), s2 = texture2D(swardMap, vCW.xz * ${f(0.41 / SWARD.M)} + 0.37);
      float drift = texture2D(detailMap, vCW.xz * 0.19).r;
      // metres in from the water's edge (less than 0: on the stones beside it); the edge is not a line but goes round the stones
      float dry = vCreek.z < 0.0 ? 1.0 - smoothstep(0.1, 0.9, wetP.x) : 0.0;   // 1: a wash with no water in it
      float inW = abs(vCreek.z) - abs(vCreek.y) + (drift - 0.5) * 0.9 + (s2.g - 0.5) * 0.4 - smoothstep(${f(C.FADE)}, ${f(C.FAR)}, awayV) * 3.0;
      float lip = inW + 0.3 + 0.5 * s1.g + 0.3 * (drift - 0.3); if (lip < 0.0) discard;
      // (a wash has no such line: its sand thins out over the ground beside it, in tongues. The cut edge looked like torn paper, Jan 1)
      if (vCreek.z < 0.0) diffuseColor.a = smoothstep(0.0, ${f(C.DRY.THIN)}, lip - 0.55 * s1.g + 0.5 * (drift - 0.5) + 0.25);
      // the bed: cobbles and gravel in the trail's own soil, wet at the water, dry further up
      float stony = max(s2.a, s1.a * 0.8), grit = s1.g * 0.45 + s2.g * 0.55;
      vec3 bed = mix(${ofSoil(0.096, 0.55)}, vec3(0.215, 0.205, 0.19), stony) * (0.3 + 1.4 * grit);
      float inBed = inW; if (vCreek.z < 0.0) {
        // sand, laid in long bars by the last flood, and the cobbles it left; it is dark once it is wet, and then the water comes up from the middle
        float bars = texture2D(detailMap, vec2(vCreek.x * 0.035, vCreek.y * 0.23)).r, cob = mix(smoothstep(0.42, 0.62, bars * 0.7 + drift * 0.3) * smoothstep(0.35, 0.6, stony), smoothstep(0.12, 0.34, stony), turfy);
        vec3 stones = bed * mix(1.25, 0.5 + 0.3 * bars, turfy); stones = mix(stones, vec3(${CREEK.DRY.MOSS.join(', ')}) * (0.5 + 1.2 * s2.r), turfy * smoothstep(0.42, 0.66, drift * 0.6 + s1.r * 0.4) * 0.8);
        bed = mix(mix(${ofSoil(...CREEK.DRY.SAND)} * (0.82 + 0.36 * s2.g) * (0.86 + 0.28 * bars) * mix(1.0, ${f(CREEK.DRY.GRIT)}, turfy), stones, cob), bed, 0.5 * wetP.x) * (1.0 - 0.35 * wetP.x);
        inW -= dry * (abs(vCreek.z) + 0.7);
      }
      float water = dry > 0.99 ? 0.0 : smoothstep(0.0, 0.07, inW), deep = smoothstep(0.05, 0.85, inW);
      diffuseColor.rgb = bed * mix(1.0, 0.6, smoothstep(-0.4, -0.05, inW));
      // the pattern on it is carried down by the current, two copies taking turns, so that it never winds up where fast water meets slow
      float grade = abs(vCreek.w), run = max(${f(C.FLOW_MIN)}, ${f(C.FLOW_V)} * sqrt(grade)) * (vCreek.w < 0.0 ? -${f(C.PERIOD)} : ${f(C.PERIOD)});
      float p1 = fract(time / ${f(C.PERIOD)}), p2 = fract(p1 + 0.5), turn = abs(1.0 - 2.0 * p1);
      vec4 k1 = texture2D(detailMap, vec2((vCreek.x - run * (p1 - 0.5)) * 0.21, vCreek.y * 0.42)), k2 = texture2D(detailMap, vec2((vCreek.x - run * (p2 - 0.5)) * 0.21 + 0.5, vCreek.y * 0.42 + 0.3));
      float rip = mix(k1.r, k2.r, turn), rough = smoothstep(${f(C.FOAM[0])}, ${f(C.FOAM[1])}, grade);
      // white where it drops, most below the stones it breaks on, and a little along its edges
      float drops = 0.5 + 0.5 * sin(vCreek.x * 1.15 + drift * 6.0 + vCreek.y * 0.7);   // (it goes down in small steps: white under each, smooth and dark above)
      float foam = water * smoothstep(0.54, 0.7, rip * 0.72 + s2.g * 0.28 + rough * 0.1 - 0.16 + drops * 0.18) * (0.12 + 0.88 * rough);
      vec3 stirred = water > 0.0 ? fluidAt(vCW.xz) : vec3(0.0); foam = max(foam, water * 0.85 * stirred.z * smoothstep(0.25, 0.6, rip + 0.6 * stirred.z));   // (what moves in it round the rider: src/stir.js)
      vec3 under = bed * mix(vec3(0.62, 0.7, 0.6), vec3(0.2, 0.32, 0.27), deep) * (0.8 + 0.4 * rip);
      if (vCreek.z < 0.0) under = mix(under, ${ofSoil(...CREEK.DRY.MUD)} * (0.7 + 0.6 * rip), 0.35 + 0.55 * deep);   // (a flood is thick with mud)
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(under, vCreek.z < 0.0 ? vec3(0.5, 0.43, 0.37) : vec3(0.52, 0.56, 0.55), foam * 0.85), water);
      // winter: snow on the stones, and a shelf of ice and snow in from the banks, less where it runs fast
      if (wetP.w > 0.0) {
        float shelf = ${f(ICE.SHELF)} * (1.0 - 0.6 * rough) + (drift - 0.5 + (s1.g - 0.5) * 0.4) * ${f(ICE.RAG)}, over = wetP.w * (1.0 - smoothstep(shelf - 0.05, shelf + 0.05, inW - dry * 9.0));
        float rim = wetP.w * smoothstep(shelf - 0.05, shelf + 0.04, inW) * (1.0 - smoothstep(shelf + 0.04, shelf + 0.2, inW));   // clear ice at its lip
        diffuseColor.rgb = mix(mix(diffuseColor.rgb, vec3(0.3, 0.36, 0.39), rim * 0.7), ${SNOW_WHITE} * (0.72 + 0.4 * s1.g), over); water *= 1.0 - over;
      }`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
      float lie = water * (0.25 + 0.5 * rough);
      vec3 wetN = normalize((viewMatrix * vec4((rip - 0.5) * lie - stirred.x, 1.0, (k1.r - k2.r) * lie * 0.7 - stirred.y, 0.0)).xyz);
      normal = normalize(mix(normal, wetN, water));
      if (vCreek.z < 0.0) {   // its banks are cut into the ground: they lean in towards the middle
        vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px); float det = dot(px, r1);
        vec3 out1 = (r1 * dFdx(abs(vCreek.y)) + r2 * dFdy(abs(vCreek.y))) / (abs(det) > 1e-9 ? det : 1e-9);
        normal = normalize(normal - out1 * ${f(C.DRY.CUT)} * smoothstep(-0.9, -0.4, inBed) * (1.0 - smoothstep(-0.1, 0.35, inBed)) * (1.0 - water));
      }`)
      .replace('#include <opaque_fragment>', `
      {
        // what is mirrored in it, more the flatter you look across it: low down the banks and the woods, the sky only from OPEN up
        // (higher under trees), and the sun's glint
        vec3 toEye = wayV / awayV, nW = normalize((vec4(normal, 0.0) * viewMatrix).xyz), up = reflect(-toEye, nW);
        float fr = 0.02 + 0.98 * pow(1.0 - clamp(dot(nW, toEye), 0.0, 1.0), 5.0);
        // (from a way off its ripples are finer than a pixel, and it was one flat colour, that of the woods, like a painted road: so it leans more here and less there in long
        // patches that go down with the current, and shows streaks of sky between the trees', white where it runs over stones)
        float runs = smoothstep(${f(RUNS.FROM)}, ${f(RUNS.FULL)}, awayV), going = time * (vCreek.w < 0.0 ? -${f(RUNS.SPEED)} : ${f(RUNS.SPEED)});
        float patch1 = texture2D(detailMap, vec2((vCreek.x - going) * 0.047, vCreek.y * 0.16)).r, patch2 = texture2D(detailMap, vec2((vCreek.x - going * 1.6) * 0.13 + 0.4, vCreek.y * 0.31)).r;
        float q = clamp(0.5 + 1.4 * (patch1 - 0.5) + 1.6 * (patch2 - 0.5), 0.0, 1.0); up.y += runs * ${f(RUNS.LEAN)} * q * q;
        foam = max(foam, water * runs * (0.35 + 0.65 * rough) * ${f(RUNS.WHITE[2])} * smoothstep(${f(RUNS.WHITE[0])}, ${f(RUNS.WHITE[1])}, q));
        float open = smoothstep(mix(0.55, 0.22, treeSS.y), mix(1.0, 0.62, treeSS.y), up.y);
        vec3 sky = mix(mix(uHorizon, vec3(dot(uHorizon, vec3(0.3, 0.59, 0.11))), 0.6) * (vCreek.z < 0.0 ? vec3(0.16, 0.12, 0.09) : vec3(0.075, 0.095, 0.06)), skyThere(up, uHorizon, uZenith), open);
        outgoingLight = mix(outgoingLight, sky, clamp(fr * 1.1, 0.0, 0.8) * water * (1.0 - foam)); outgoingLight = mix(outgoingLight, uHorizon * 0.8, runs * foam * 0.6);
        #if NUM_DIR_LIGHTS > 0
          outgoingLight += directionalLights[0].color * treeSS.x * water * (1.0 - foam) * 0.35 * pow(max(dot(reflect(-normalize(vViewPosition), normal), directionalLights[0].direction), 0.0), 70.0);
        #endif
      }
      #include <opaque_fragment>`)
      .replace(AFTER_PARS, AFTER_PARS + SKY_THERE_GLSL);
  };
  m.customProgramCacheKey = () => 'dirtline-creek8';
  return m;
}

export class Creeks {
  constructor(root, mat) { this.root = root; this.mat = mat; this.lines = []; this.mesh = null; this.at = null; this.grid = null; }
  // wet(x, z): on a lake or a wide river, which is drawn as such: a waterway's line runs on through the middle of those, a creek stops
  set(lines, wet = () => false) {
    this.lines = []; this.at = null;
    for (const l of lines) if (l.w > 0) { let run = []; for (const p of stations(l.pts)) if (wet(p[0], p[1])) { if (run.length) run.push(p); if (run.length > 1) this.lines.push({ w: l.w, P: run, dry: !!l.dry }); run = []; } else run.push(p); if (run.length > 1) this.lines.push({ w: l.w, P: run, dry: !!l.dry }); }
    // cells of 32 m with the stations in each, for near()
    this.grid = new Map(); this.cells = new Map(); this.lines.forEach((l) => l.P.forEach((p) => { const k = Math.floor(p[0] / 32) * 73856093 ^ Math.floor(p[1] / 32) * 19349663; let a = this.grid.get(k); if (!a) this.grid.set(k, (a = [])); a.push(p[0], p[1], l.w); let c = this.cells.get(k); if (!c) this.cells.set(k, (c = [])); c.push([p, l.w, l.dry]); }));
  }
  // is (x, z) in a creek's water (or within `m` of it)? Trees and shrubs keep out.
  near(x, z, m = 0) {
    if (!this.grid) return false; const cx = Math.floor(x / 32), cz = Math.floor(z / 32), R = CREEK.STEP / 2 + 3 + m;
    for (let i = Math.floor((x - R) / 32); i <= Math.floor((x + R) / 32); i++) for (let j = Math.floor((z - R) / 32); j <= Math.floor((z + R) / 32); j++) {
      const a = this.grid.get(i * 73856093 ^ j * 19349663); if (a) for (let k = 0; k < a.length; k += 3) { const r = a[k + 2] / 2 + m, dx = a[k] - x, dz = a[k + 1] - z; if (dx * dx + dz * dz < r * r + (CREEK.STEP / 2) ** 2) return true; }
    }
    return false;
  }
  // how far (x, z) is in from the edge of one that runs only after rain (m; 0: not in one). all: of any creek, and less than 0 that far (m) out of it
  washAt(x, z, all = 0) {
    if (!this.cells) return 0 - all; const R = CREEK.STEP + 3; let best = 0 - all;
    for (let i = Math.floor((x - R) / 32); i <= Math.floor((x + R) / 32); i++) for (let j = Math.floor((z - R) / 32); j <= Math.floor((z + R) / 32); j++) for (const [p, w, dry] of this.cells.get(i * 73856093 ^ j * 19349663) || []) {
      if (!dry && !all) continue; const ex = x - p[0], ez = z - p[1]; if (Math.abs(ex * p[2] + ez * p[3]) > CREEK.STEP * 0.6) continue;
      best = Math.max(best, w / 2 * wideAt(p[0], p[1]) - Math.abs(ez * p[2] - ex * p[3] - strayAt(p[0], p[1])));
    }
    return best;
  }
  // the water at (x, z), for src/fluid.js: how deep it is and which way it runs (out: depth in m, m/s along x and z); 0 beside it, and where a stone lies.
  // ground(x, z): height or null; wet: as in around()
  flowAt(x, z, ground, wet, out) {
    out[0] = out[1] = out[2] = 0; if (!this.cells) return 0; const R = CREEK.STEP + 3; let best = 0, on = null;
    for (let i = Math.floor((x - R) / 32); i <= Math.floor((x + R) / 32); i++) for (let j = Math.floor((z - R) / 32); j <= Math.floor((z + R) / 32); j++) for (const c of this.cells.get(i * 73856093 ^ j * 19349663) || []) {
      const [p, w, dry] = c; if (dry && !(wet > 0.5)) continue; const ex = x - p[0], ez = z - p[1]; if (Math.abs(ex * p[2] + ez * p[3]) > CREEK.STEP * 0.6) continue;
      const d = w / 2 * wideAt(p[0], p[1]) - Math.abs(ez * p[2] - ex * p[3] - strayAt(p[0], p[1])); if (d > best) { best = d; on = c; }
    }
    if (!on) return 0; const [p, w] = on, s = CREEK.STEP;
    if (on.grade == null) { const a = ground(p[0] - p[2] * s, p[1] - p[3] * s), b = ground(p[0] + p[2] * s, p[1] + p[3] * s); if (a == null || b == null) return 0; on.grade = (a - b) / (2 * s); on.stones = stonesAt(p, w); }
    for (const q of on.stones) if ((q.x - x) ** 2 + (q.z - z) ** 2 < q.r * q.r) return 0;
    const t = Math.min(1, best / 0.8), v = flowSpeed(Math.abs(on.grade)) * (0.45 + 0.55 * t) * (on.grade < 0 ? -1 : 1); out[0] = 0.06 + 0.24 * t; out[1] = p[2] * v; out[2] = p[3] * v; return out[0];
  }
  // the pieces of them within R m, with the grade each has there: { x, z, w, g }; the ones whose ground isn't in are left out
  // wet: how wet the land is (0..1): those that run only after rain are left out until it is
  around(x, z, R, ground, wet = 1) {
    const out = []; if (!this.grid) return out;
    for (let i = Math.floor((x - R) / 32); i <= Math.floor((x + R) / 32); i++) for (let j = Math.floor((z - R) / 32); j <= Math.floor((z + R) / 32); j++) for (const [p, w, dry] of this.cells.get(i * 73856093 ^ j * 19349663) || []) {
      if (dry && !(wet > 0.5)) continue;
      if ((p[0] - x) ** 2 + (p[1] - z) ** 2 > R * R) continue; const s = CREEK.STEP, a = ground(p[0] - p[2] * s, p[1] - p[3] * s), b = ground(p[0] + p[2] * s, p[1] + p[3] * s); if (a != null && b != null) out.push({ x: p[0], z: p[1], w, g: (a - b) / (2 * s) });
    }
    return out;
  }
  // the stones within R m; free(x, z): may one lie there (not where a trail goes through)?
  stones(x, z, R, free) {
    const out = []; for (const { w, P } of this.lines) { const [ax, az] = P[0], L = P[P.length - 1][4] - P[0][4]; if (Math.hypot(ax - x, az - z) > L + R) continue; for (const p of P) if (Math.abs(p[0] - x) < R && Math.abs(p[1] - z) < R) stonesAt(p, w, out); }
    return out.filter((q) => (q.x - x) ** 2 + (q.z - z) ** 2 < R * R && free(q.x, q.z));
  }
  // build the ones round (x, z), when the rider has moved on or (fresh) their ground has come in
  update(x, z, ground, fresh = false) {
    if (!this.lines.length || (this.at && !(fresh && this.at.waits) && Math.hypot(x - this.at.x, z - this.at.z) < CREEK.MOVE)) return false;
    const R = CREEK.FAR + CREEK.MOVE, out = { pos: [], creek: [], idx: [] }; let waits = 0;
    for (const { w, P, dry } of this.lines) for (let k = 0, a = -1; k <= P.length; k++) {
      const inside = k < P.length && Math.hypot(P[k][0] - x, P[k][1] - z) < R; if (inside && a < 0) a = k;
      // (a piece at a time, so ground that isn't in yet holds back only its own)
      if (a >= 0 && (!inside || k - a === 24)) { const b = inside ? k : k - 1; if (b > a && !strip(P, a, b, w, ground, out, dry)) waits++; a = inside ? k : -1; }
    }
    this.at = { x, z, waits }; this.drop();
    if (out.pos.length) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3)); g.setAttribute('creek', new THREE.Float32BufferAttribute(out.creek, 4)); g.setIndex(out.idx); g.computeVertexNormals();
      this.mesh = new THREE.Mesh(g, this.mat); this.mesh.receiveShadow = true; this.mesh.name = 'creeks'; this.root.add(this.mesh);
    }
    return true;
  }
  drop() { if (this.mesh) { this.root.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh = null; } }
  dispose() { this.drop(); this.mat.dispose(); }
}
