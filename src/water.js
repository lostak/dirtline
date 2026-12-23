// Lakes, ponds, rivers and creeks from OpenStreetMap (OpenFreeMap z14 vector tiles: layers `water` and
// `waterway`). The imagery shows water as a dark smudge; here it gets a real surface: lakes and ponds flat at
// their level (the DEM is flattened over water, so the low quarter of the ground inside the shore is the
// surface), rivers draped down their valley, creeks as narrow ribbons in their channel. One draw call for the
// surfaces, one for the creeks, with sky reflection (fresnel), sun glints and moving ripples.
// The geometry helpers are pure (tested); Water wires them to the world and three.js.
import * as THREE from '../vendor/three.module.min.js';
import { WET_U, WET_PARS } from './rain.js';
import { pxToLat, pxToLon, lonToPx, latToPx } from './geo.js';

export const WATER = {
  FLAT: new Set(['lake', 'pond', 'ocean', 'basin', 'reservoir', 'swimming_pool', 'dock']),
  WIDTH: { river: 7, canal: 5, stream: 2.2, drain: 1.2, ditch: 1 },   // waterway line widths (m)
  LIFT: 0.06,          // surface above the level it was measured at, so the ground never shows through
  STEP: 6,             // sampling step for lake levels (m); and the longest edge of a draped river triangle
  // mirrored hills: their colour as a share of the horizon haze colour (so it follows the light presets), in
  // shade and in sun, and how fast distance hazes them (x the haze edge)
  HILL_SHADE: [0.06, 0.075, 0.065],
  HILL_LIT: [0.18, 0.22, 0.16],
  RIPPLE_AA: 0.5,      // a ripple set fades from 1 to 3 radians of phase across a pixel
  // creeks run downhill: ripples carried along at FLOW_V x sqrt(grade) m/s, white water from FOAM[0] to FOAM[1] grade
  FLOW_V: 9, FLOW_MIN: 0.6, FOAM: [0.04, 0.16],
  HILL_HAZE: 3,
};

// signed area of a ring of [x, y] (shoelace; > 0 = clockwise in y-down tile space = an outer ring in MVT)
export function ringArea(r) {
  let a = 0;
  for (let i = 0, n = r.length; i < n; i++) { const p = r[i], q = r[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; }
  return a / 2;
}
const open = (r) => (r.length > 1 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1] ? r.slice(0, -1) : r);

// Clip a ring to the box [0, E] x [0, E] (Sutherland-Hodgman): tiles carry a buffer past their edge, and
// neighbouring tiles' pieces would overlap there.
export function clipRing(ring, E) {
  let out = open(ring);
  const edges = [[(p) => p[0] >= 0, (a, b) => cut(a, b, 0, 0)], [(p) => p[0] <= E, (a, b) => cut(a, b, 0, E)],
    [(p) => p[1] >= 0, (a, b) => cut(a, b, 1, 0)], [(p) => p[1] <= E, (a, b) => cut(a, b, 1, E)]];
  for (const [inside, at] of edges) {
    const src = out; out = [];
    for (let i = 0; i < src.length; i++) {
      const a = src[(i + src.length - 1) % src.length], b = src[i], ia = inside(a), ib = inside(b);
      if (ib) { if (!ia) out.push(at(a, b)); out.push(b); } else if (ia) out.push(at(a, b));
    }
    if (!out.length) return out;
  }
  return out;
}
function cut(a, b, k, v) { const t = (v - a[k]) / (b[k] - a[k]); return k === 0 ? [v, a[1] + (b[1] - a[1]) * t] : [a[0] + (b[0] - a[0]) * t, v]; }

// Clip a polyline to the box: the runs of it inside (Liang-Barsky per segment, consecutive pieces joined)
export function clipLine(pts, E) {
  const runs = []; let cur = null;
  for (let i = 1; i < pts.length; i++) {
    const s = clipSeg(pts[i - 1], pts[i], E);
    if (!s) { cur = null; continue; }
    if (cur && cur[cur.length - 1][0] === s[0][0] && cur[cur.length - 1][1] === s[0][1]) cur.push(s[1]);
    else { cur = [s[0], s[1]]; runs.push(cur); }
    if (s[2]) cur = null;                                   // left the box
  }
  return runs.filter((r) => r.length > 1);
}
function clipSeg(a, b, E) {
  let t0 = 0, t1 = 1; const dx = b[0] - a[0], dy = b[1] - a[1];
  for (const [p, q] of [[-dx, a[0]], [dx, E - a[0]], [-dy, a[1]], [dy, E - a[1]]]) {
    if (p === 0) { if (q < 0) return null; continue; }
    const r = q / p;
    if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r; } else { if (r < t0) return null; if (r < t1) t1 = r; }
  }
  const P = (t) => (t === 0 ? a : t === 1 ? b : [a[0] + dx * t, a[1] + dy * t]);
  return [P(t0), P(t1), t1 < 1];
}

// One decoded tile -> { polys: [{ cls, flat, outer: [[x, z]...], holes: [[[x, z]...]] }], lines: [{ cls, w, pts }] }
// in the local frame. (tx, ty): the tile at zoom z.
export function waterFromTile(layers, z, tx, ty, frame) {
  const polys = [], lines = [];
  const loc = (E) => (p) => { const l = frame.toLocal(pxToLat((ty + p[1] / E) * 256, z), pxToLon((tx + p[0] / E) * 256, z)); return [l.x, l.z]; };
  const wl = layers.water;
  if (wl) {
    const E = wl.extent, L = loc(E);
    for (const f of wl.features) {
      if (f.type !== 3) continue;
      const cls = f.tags.class || 'lake', flat = WATER.FLAT.has(cls) || cls !== 'river';
      let cur = null;
      for (const ring of f.geom) {
        const a = ringArea(open(ring));
        if (Math.abs(a) < 1e-9) continue;
        const c = clipRing(ring, E);
        if (c.length < 3 || Math.abs(ringArea(c)) < 1) { if (a > 0) cur = null; continue; }
        if (a > 0) { cur = { cls, flat, outer: c.map(L), holes: [] }; polys.push(cur); }
        else if (cur) cur.holes.push(c.map(L));
      }
    }
  }
  const ww = layers.waterway;
  if (ww) {
    const E = ww.extent, L = loc(E);
    for (const f of ww.features) {
      if (f.type !== 2) continue;
      const cls = f.tags.class || 'stream', w = WATER.WIDTH[cls];
      if (!w || f.tags.brunnel === 'tunnel') continue;               // culverts and pipes stay underground
      for (const g of f.geom) for (const run of clipLine(g, E)) lines.push({ cls, w, pts: run.map(L) });
    }
  }
  return { polys, lines };
}

const inRing = (r, x, z) => {
  let ins = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i], b = r[j];
    if ((a[1] > z) !== (b[1] > z) && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) ins = !ins;
  }
  return ins;
};
export const inPoly = (p, x, z) => inRing(p.outer, x, z) && !p.holes.some((h) => inRing(h, x, z));

// The water level of a flat body: the low quarter of the ground sampled inside the shore every WATER.STEP m
// (up to ~600 samples); shore vertices when it's too thin to hold a sample. null while the ground isn't in.
export function lakeLevel(p, ground) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of p.outer) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const step = Math.max(WATER.STEP, Math.sqrt(((x1 - x0) * (z1 - z0)) / 600)), hs = [];
  for (let z = z0 + step / 2; z < z1; z += step) for (let x = x0 + step / 2; x < x1; x += step) if (inPoly(p, x, z)) { const h = ground(x, z); if (h != null) hs.push(h); }
  if (hs.length < 3) for (const [x, z] of p.outer) { const h = ground(x, z); if (h != null) hs.push(h); }
  if (!hs.length) return null;
  hs.sort((a, b) => a - b);
  return hs[Math.floor((hs.length - 1) * 0.25)];
}

// Triangles of a polygon (THREE.ShapeUtils), split until no edge is longer than maxEdge (so a draped surface
// can follow the valley): flat array [x, z, x, z, x, z, ...], one triangle per 6 numbers.
export function triangulate(p, maxEdge = Infinity) {
  const outer = ringArea(p.outer) > 0 ? p.outer : [...p.outer].reverse();          // ShapeUtils wants one winding
  const holes = p.holes.map((h) => (ringArea(h) < 0 ? h : [...h].reverse()));
  const verts = [...outer, ...holes.flat()].map(([x, z]) => new THREE.Vector2(x, z));
  const tris = THREE.ShapeUtils.triangulateShape(verts.slice(0, outer.length), holes.map((h, k) => verts.slice(outer.length + holes.slice(0, k).reduce((s, q) => s + q.length, 0), outer.length + holes.slice(0, k + 1).reduce((s, q) => s + q.length, 0))));
  const out = [];
  const push = (a, b, c, d) => {
    const ab = Math.hypot(b[0] - a[0], b[1] - a[1]), bc = Math.hypot(c[0] - b[0], c[1] - b[1]), ca = Math.hypot(a[0] - c[0], a[1] - c[1]), m = Math.max(ab, bc, ca);
    if (m <= maxEdge || d > 12) { out.push(a[0], a[1], b[0], b[1], c[0], c[1]); return; }
    // split the longest edge at its middle
    if (m === ab) { const q = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; push(a, q, c, d + 1); push(q, b, c, d + 1); }
    else if (m === bc) { const q = [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2]; push(a, b, q, d + 1); push(a, q, c, d + 1); }
    else { const q = [(c[0] + a[0]) / 2, (c[1] + a[1]) / 2]; push(a, b, q, d + 1); push(q, b, c, d + 1); }
  };
  const all = [...outer, ...holes.flat()];
  for (const [i, j, k] of tris) push(all[i], all[j], all[k], 0);
  return out;
}

// Grid (CELL m) of the polygons whose bounding box touches each cell, for quick wet(x, z) lookups.
export class WaterIndex {
  constructor(polys, cell = 32) {
    this.cell = cell; this.map = new Map();
    for (const p of polys) {
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const [x, z] of p.outer) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
      for (let cx = Math.floor(x0 / cell); cx <= Math.floor(x1 / cell); cx++) for (let cz = Math.floor(z0 / cell); cz <= Math.floor(z1 / cell); cz++) {
        const k = cx * 73856093 ^ cz * 19349663;
        let a = this.map.get(k); if (!a) this.map.set(k, (a = [])); a.push(p);
      }
    }
  }
  wet(x, z) { return this.at(x, z) !== null; }
  // the polygon (x, z) is in, or null
  at(x, z) {
    const a = this.map.get(Math.floor(x / this.cell) * 73856093 ^ Math.floor(z / this.cell) * 19349663);
    if (a) for (const p of a) if (inPoly(p, x, z)) return p;
    return null;
  }
}

// The colour a mirrored hill takes (JS twin of the water shader's): a share of the horizon haze colour, darker in
// the hill's own shade, hazing back to the horizon colour with its distance t (m) against the haze edge (m).
export function hillMirror(t, lit, horizon, edge = 14000) {
  const k = 1 - Math.exp((-WATER.HILL_HAZE * t) / edge);
  return [0, 1, 2].map((c) => { const h = horizon[c] * (WATER.HILL_SHADE[c] + (WATER.HILL_LIT[c] - WATER.HILL_SHADE[c]) * lit); return h + (horizon[c] - h) * k; });
}

// A creek's flow over one stretch: OSM draws waterways downstream, but the ground decides (a line drawn the wrong
// way still runs downhill). h0, h1: ground at the stretch's ends; (dx, dz): its unit direction; L: length (m).
// Returns [dx, dz, grade] pointing downstream, grade = drop per metre (>= 0).
export function flowOf(h0, h1, dx, dz, L) {
  const g = (h0 - h1) / Math.max(L, 1e-6);
  return g >= 0 ? [dx, dz, g] : [-dx, -dz, -g];
}
// how fast the surface pattern moves (m/s) and how much of it is white water, by grade (JS twins of the shader)
export const flowSpeed = (g) => WATER.FLOW_V * Math.max(WATER.FLOW_MIN / WATER.FLOW_V, Math.sqrt(g));
export const foamShare = (g) => { const t = Math.min(1, Math.max(0, (g - WATER.FOAM[0]) / (WATER.FOAM[1] - WATER.FOAM[0]))); return t * t * (3 - 2 * t); };

// ---------- three.js ----------
// The open sea from afar. Its waves are finer than a pixel there, but it is no mirror: what you see are the faces of waves
// tipped towards you, so it shows sky from higher up (LIFT, the ray's height) and less of it (TIP, added to how steeply you
// look down): darker and bluer than the haze on the horizon, which is what draws the line between them.
export const SEA_LOOK = { TIP: 0.13, LIFT: 0.3, BODY: [0.03, 0.075, 0.1], FROM: 120, FULL: 900, LAKE: 0.7 };
// JS twin of the shader's: down = how steeply you look down on it (sine), hz and zn the sky's colours at the horizon and overhead
export function farSea(down, hz, zn) {
  const L = SEA_LOOK, fr = 0.02 + 0.98 * (1 - Math.min(1, Math.max(0, down + L.TIP))) ** 5, t = Math.min(1, Math.max(0, (down + L.LIFT - 0.1) / 0.5)), s = t * t * (3 - 2 * t);
  return hz.map((h, i) => h * L.BODY[i] * (1 - fr) + (h + (zn[i] - h) * s) * fr);
}
export const SEA_GLSL = `
vec3 farSea(float down, vec3 hz, vec3 zn) {
  float fr = 0.02 + 0.98 * pow(1.0 - clamp(down + ${SEA_LOOK.TIP.toFixed(2)}, 0.0, 1.0), 5.0);
  return mix(hz * vec3(${SEA_LOOK.BODY.join(', ')}), mix(hz, zn, smoothstep(0.1, 0.6, down + ${SEA_LOOK.LIFT.toFixed(2)})), fr);
}`;
// Water: dark, clear-ish body colour; the sky reflected at grazing angles (Schlick fresnel); the sun's glint on
// small moving ripples (two scrolling wave sets in the normal). Fog/haze and the post pass apply as usual.
export function waterMaterial(time, horizon = { value: new THREE.Color(0.66, 0.74, 0.82) }, zenith = { value: new THREE.Color(0.25, 0.45, 0.75) }) {
  const m = new THREE.MeshPhongMaterial({ color: 0x1d3a40, specular: 0xffffff, shininess: 180, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.time = time; sh.uniforms.uHorizon = horizon; sh.uniforms.uZenith = zenith; sh.uniforms.wetP = WET_U;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;\nattribute vec3 flow;\nvarying vec3 vFlow;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvFlow = flow;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vWP;
varying vec3 vFlow;   // creeks: downstream direction (x, z) and grade; zero on still water, grade -1 on the sea
uniform float time;
${WET_PARS}
${SEA_GLSL}
float wh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float wn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(wh(i), wh(i + vec2(1, 0)), f.x), mix(wh(i + vec2(0, 1)), wh(i + vec2(1, 1)), f.x), f.y); }
uniform vec3 uHorizon, uZenith;
// a ripple set's slope, faded out where it is finer than a pixel (far, grazing water): an unfiltered wave
// aliases into moire bands there, and the average of many tiny ripples is a smooth mirror anyway
vec2 wave(vec2 p, vec2 d, float f, float s) { float ph = dot(p, d) * f + time * s; return d * cos(ph) * f * clamp(1.5 - fwidth(ph) * ${WATER.RIPPLE_AA.toFixed(2)}, 0.0, 1.0); }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      vec2 wp = vWP.xz;
      vec2 wg = wave(wp, vec2(0.8, 0.6), 1.7, 1.3) * 0.035 + wave(wp, vec2(-0.5, 0.86), 3.1, 2.1) * 0.02 + wave(wp, vec2(0.95, -0.3), 5.3, 2.9) * 0.012
        + wave(wp, vec2(0.2, -0.98), 0.45, 0.6) * 0.05;
      // a creek: ripples carried downstream (steeper: faster, choppier), standing across the current
      float fl = length(vFlow.xy), fspd = 0.0, fu = 0.0, fv = 0.0;
      if (fl > 0.5) {
        vec2 fd = vFlow.xy / fl, fp = vec2(-fd.y, fd.x);
        fspd = ${WATER.FLOW_V.toFixed(1)} * max(${(WATER.FLOW_MIN / WATER.FLOW_V).toFixed(4)}, sqrt(vFlow.z));
        fu = dot(wp, fd) - time * fspd; fv = dot(wp, fp);
        float chop = 1.0 + min(vFlow.z * 12.0, 2.0);
        wg = (fd * cos(fu * 2.3 + wn(vec2(fu * 0.7, fv * 2.0)) * 3.0) * 0.06 + fp * (wn(vec2(fu * 1.3, fv * 3.1)) - 0.5) * 0.08) * chop;
      }
      wg += wetRings(wp) * 0.45;   // rain: rings where the drops land
      vec3 nW = normalize(vec3(-wg.x, 1.0, -wg.y));
      normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);`)
      .replace('#include <opaque_fragment>', `
      {
        // the sky reflected off the rippled surface: horizon haze to zenith blue by the reflected ray's
        // height, more of it at grazing angles (Schlick, water's F0 = 0.02)
        vec3 V = normalize(cameraPosition - vWP), Rf = reflect(-V, nW);
        float fr = 0.02 + 0.98 * pow(1.0 - clamp(dot(nW, V), 0.0, 1.0), 5.0);
        vec3 sky = mix(uHorizon, uZenith, smoothstep(0.1, 0.6, Rf.y));
        // the real hills round the water, mirrored: the reflected ray traced over the land's height fields
        // (src/terrainshade.js; Medium/High). A hit takes the hill's colour, sunlit or in its shadow, hazed by
        // its distance as the hills themselves are; a miss is open sky. Without the fields: low rays darken.
        vec2 hit = vec2(-2.0, 0.0);
        #ifdef TERRAIN_RAY
        hit = terrainRay(vWP, Rf);
        #endif
        if (hit.x > 0.0) {
          vec3 hill = uHorizon * mix(vec3(${WATER.HILL_SHADE.join(', ')}), vec3(${WATER.HILL_LIT.join(', ')}), hit.y);
          #ifdef USE_FOG
          float hzEdge = hazeParams.x > 0.0 ? hazeParams.x : 14000.0;
          #else
          float hzEdge = 14000.0;
          #endif
          sky = mix(hill, uHorizon, 1.0 - exp(-${WATER.HILL_HAZE.toFixed(1)} * hit.x / hzEdge));
        } else if (hit.x < -1.5) {
          sky = mix(mix(vec3(0.035, 0.06, 0.04), uHorizon, 0.35), sky, smoothstep(0.03, 0.2, Rf.y));
        }
        outgoingLight = mix(outgoingLight, sky, clamp(fr * 1.15, 0.0, 0.9));
        // the sea from afar; a lake too, where the hills are not mirrored in it (Low)
        float asSea = vFlow.z < -0.5 ? 1.0 : hit.x < -1.5 && fl < 0.5 ? ${SEA_LOOK.LAKE.toFixed(2)} : 0.0;
        if (asSea > 0.0) outgoingLight = mix(outgoingLight, farSea(V.y, uHorizon, uZenith), asSea * smoothstep(${SEA_LOOK.FROM.toFixed(1)}, ${SEA_LOOK.FULL.toFixed(1)}, distance(cameraPosition, vWP)));
        // white water where a creek drops steeply: streaks of foam carried down with the current
        if (fl > 0.5) {
          float fo = smoothstep(${WATER.FOAM[0].toFixed(3)}, ${WATER.FOAM[1].toFixed(3)}, vFlow.z);
          float streak = smoothstep(0.52, 0.8, wn(vec2(fu * 0.45, fv * 3.0 + wn(vec2(fu * 0.15, fv)) * 1.5)) * 0.6 + wn(vec2(fu * 1.4, fv * 6.0)) * 0.4);   // long thin streaks along the current
          outgoingLight = mix(outgoingLight, uHorizon * 0.95 + vec3(0.05), fo * streak * 0.85);
        }
      }
      #include <opaque_fragment>`);
  };
  return m;
}

// Builds and holds the water meshes for an area. world: { ground(x, z) | null-able }. Surfaces whose ground
// isn't in yet are retried by refresh() (call it when terrain tiles arrive).
export class Water {
  constructor(root) {
    this.root = root; this.time = { value: 0 }; this.horizon = { value: new THREE.Color(0.66, 0.74, 0.82) }; this.zenith = { value: new THREE.Color(0.25, 0.45, 0.75) };
    this.mat = waterMaterial(this.time, this.horizon, this.zenith);
    this.polys = []; this.lines = []; this.mesh = null; this.pending = 0; this.bodies = 0; this.creeks = 0; this.index = null;
  }
  set(data) {
    this.polys = data.polys.map((p) => ({ ...p, level: null, tris: null })); this.lines = data.lines; this.dirty = true;
    this.index = new WaterIndex(this.polys);
  }
  // is (x, z) on open water (a lake, pond or river polygon)? Trees, grass and scatter stay out.
  wet(x, z) { return !!this.index && this.index.wet(x, z); }
  // (re)build everything whose ground is now known; cheap when nothing changed
  build(ground) {
    if (!this.dirty) return;
    const pos = [], flow = [], g = (x, z) => ground(x, z);
    let pending = 0, bodies = 0, lpend = 0;
    for (const p of this.polys) {
      if (p.flat) {
        if (p.level == null) p.level = lakeLevel(p, g);
        if (p.level == null) { pending++; continue; }
        p.tris = p.tris || triangulate(p);
        for (let k = 0; k < p.tris.length; k += 2) { pos.push(p.tris[k], p.level + WATER.LIFT, p.tris[k + 1]); flow.push(0, 0, p.cls === 'ocean' ? -1 : 0); }
      } else {
        p.tris = p.tris || triangulate(p, WATER.STEP);
        const hs = [];
        for (let k = 0; k < p.tris.length; k += 2) { const h = ground(p.tris[k], p.tris[k + 1]); if (h == null) break; hs.push(h); }
        if (hs.length * 2 < p.tris.length) { pending++; continue; }
        for (let k = 0; k < p.tris.length; k += 2) { pos.push(p.tris[k], hs[k / 2] + WATER.LIFT * 2, p.tris[k + 1]); flow.push(0, 0, 0); }
      }
      bodies++;
    }
    // creeks: a ribbon down the channel, a little above the ground under its centre line
    for (const l of this.lines) {
      const P = l.pts, hw = l.w / 2;
      if (P.some(([x, z]) => ground(x, z) == null)) { pending++; lpend++; continue; }
      for (let i = 1; i < P.length; i++) {
        const [ax, az] = P[i - 1], [bx, bz] = P[i], L = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / L * hw, nz = (bx - ax) / L * hw;
        const n = Math.max(1, Math.ceil(L / WATER.STEP));
        const hs = [];
        for (let k = 0; k <= n; k++) hs.push((ground(ax + (bx - ax) * k / n, az + (bz - az) * k / n) ?? 0) + WATER.LIFT);
        // each stretch flows downhill; a station's grade is the mean of the stretches either side, so white
        // water fades in and out along the creek instead of switching at stretch ends
        const fs = []; for (let k = 0; k < n; k++) fs.push(flowOf(hs[k], hs[k + 1], (bx - ax) / L, (bz - az) / L, L / n));
        const gAt = (k) => (k === 0 ? fs[0][2] : k === n ? fs[n - 1][2] : (fs[k - 1][2] + fs[k][2]) / 2);
        for (let k = 0; k < n; k++) {
          const t0 = k / n, t1 = (k + 1) / n, x0 = ax + (bx - ax) * t0, z0 = az + (bz - az) * t0, x1 = ax + (bx - ax) * t1, z1 = az + (bz - az) * t1;
          const h0 = hs[k], h1 = hs[k + 1], [dx, dz] = fs[k], g0 = gAt(k), g1 = gAt(k + 1);
          pos.push(x0 - nx, h0, z0 - nz, x0 + nx, h0, z0 + nz, x1 + nx, h1, z1 + nz, x0 - nx, h0, z0 - nz, x1 + nx, h1, z1 + nz, x1 - nx, h1, z1 - nz);
          flow.push(dx, dz, g0, dx, dz, g0, dx, dz, g1, dx, dz, g0, dx, dz, g1, dx, dz, g1);
        }
      }
    }
    faceUp(pos);
    if (this.mesh) { this.root.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh = null; }
    if (pos.length) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
      geo.setAttribute('flow', new THREE.Float32BufferAttribute(flow, 3));
      this.mesh = new THREE.Mesh(geo, this.mat); this.mesh.receiveShadow = true; this.mesh.name = 'water';
      this.root.add(this.mesh);
    }
    this.pending = pending; this.bodies = bodies; this.creeks = this.lines.length - lpend; this.dirty = pending > 0;
  }
  // sky: the scene's haze colour at the horizon (follows the light presets), deepening to blue overhead
  update(fog) {
    this.time.value = performance.now() / 1000;
    if (fog) { this.horizon.value.copy(fog); this.zenith.value.setRGB(fog.r * 0.42, fog.g * 0.6, fog.b * 0.95); }
  }
  dispose() { if (this.mesh) { this.root.remove(this.mesh); this.mesh.geometry.dispose(); } this.mat.dispose(); this.mesh = null; }
}

// Wind every triangle of a flat [x, y, z, ...] list counter-clockwise seen from above, so its front face (the one
// drawn) looks up at the sky.
export function faceUp(pos) {
  for (let k = 0; k < pos.length; k += 9) {
    const ax = pos[k], az = pos[k + 2], bx = pos[k + 3], bz = pos[k + 5], cx = pos[k + 6], cz = pos[k + 8];
    if ((bz - az) * (cx - ax) - (bx - ax) * (cz - az) < 0) for (let j = 0; j < 3; j++) { const t = pos[k + 3 + j]; pos[k + 3 + j] = pos[k + 6 + j]; pos[k + 6 + j] = t; }
  }
  return pos;
}

// the z14 tiles covering a radius (m) around (lat, lon)
export function tilesAround(lat, lon, radius, z = 14) {
  const mPerPx = (40075016.7 * Math.cos((lat * Math.PI) / 180)) / (256 * 2 ** z), r = radius / mPerPx;
  const px = lonToPx(lon, z), py = latToPx(lat, z), out = [];
  for (let ty = Math.floor((py - r) / 256); ty <= Math.floor((py + r) / 256); ty++)
    for (let tx = Math.floor((px - r) / 256); tx <= Math.floor((px + r) / 256); tx++) out.push({ z, x: tx, y: ty });
  return out;
}
