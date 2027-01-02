// Lakes, ponds, rivers and creeks from OpenStreetMap (OpenFreeMap z14 vector tiles: layers `water` and
// `waterway`). The imagery shows water as a dark smudge; here it gets a real surface: lakes and ponds flat at
// their level (the DEM is more or less flat over water: the low quarter of the ground inside the shore is the
// surface, and src/basin.js digs the rest out from over it), rivers draped down their valley, with sky reflection (fresnel), sun glints and moving ripples; creeks are
// src/creek.js. Lakes are one mesh; rivers come in cells, finer near the rider, and those out of view aren't drawn.
// The geometry helpers are pure (tested); Water wires them to the world and three.js.
import * as THREE from '../vendor/three.module.min.js';
import { Creeks } from './creek.js';
import { WET, WET_U, WET_PARS } from './rain.js';
import { ICE, ICE_PARS, SNOW_WHITE, v3 } from './winter.js';
import { pxToLat, pxToLon, lonToPx, latToPx, segD2 } from './geo.js';
import { HEAPS_IN_GLSL } from './clouds.js';
import { VOL_U } from './cloudmarch.js';
import { Skyline, SKYLINE_GLSL, AFTER_PARS, SKY_THERE_GLSL, skyLevel } from './skyline.js';
import { POOL, isPool, onRim, poolMaterial, poolMesh } from './pools.js';
import { TreeMirror, MIRROR_GLSL, noMirror } from './mirror.js';
import { LOOK_GLSL, LOOK_U, wanted } from './lastlook.js';
import { Waves } from './waves.js';
import { FLUID_U, FLUID_PARS } from './stir.js';
import { joinParts, shoreCells, SHORE } from './basin.js';
import { clock } from './clock.js';

export const WATER = {
  FLAT: new Set(['lake', 'pond', 'ocean', 'basin', 'reservoir', 'swimming_pool', 'dock']),
  WIDTH: { river: 7, canal: 5, stream: 2.2, drain: 1.2, ditch: 1 },   // waterway line widths (m)
  OVER: 0.012,         // the shallows lie this far over the rest of a lake
  // the bottom where you see it: its colour, how fast it goes with the depth (1/m), and how far out the water laps at the land (m),
  // how much darker the land is that it has wet; how far (m) the water's edge wanders, and the silt it leaves there; a river's bed falls so much a m from its
  // bank (nobody has measured it), and its banks are wet so far up (m)
  BED: [0.17, 0.145, 0.1], MURK: 2.6, LAP: 0.22, DAMP: 0.5, RAG: 1.5, FALL: 0.16, WET: 1.8, SILT: [0.075, 0.062, 0.036],
  BANKS: [5, 0.1, 0.16, 1.2],   // a lake's banks: so many m past the shore; the share of them that may lie lower; m the water stays under the rest; and m it is lowered for that at most
  LIFT: 0.06,          // surface above the level it was measured at, so the ground never shows through
  STEP: 6,             // sampling step for lake levels (m)
  // rivers: cells of CELL m; up to EDGE[k][0] m from the rider no triangle's edge is longer than EDGE[k][1] m, and the surface is laid
  // EDGE[k][2] m above the ground at its corners (more where they are far apart, or the ground between would poke through)
  CELL: 160, EDGE: [[300, 6, 0.12], [900, 12, 0.24], [Infinity, 24, 0.5]], COARSE: 48, SLACK: 60,
  // mirrored hills: their colour as a share of the horizon haze colour (so it follows the light presets), in
  // shade and in sun, and how fast distance hazes them (x the haze edge)
  HILL_SHADE: [0.06, 0.075, 0.065],
  HILL_LIT: [0.18, 0.22, 0.16],
  HILL_HAZE: 3,
  SMEAR: 0.12,         // how far past a hill (m a m) a mirrored ray still sees some of it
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

// A pond as the map has it is eight straight lines with corners between them. No shore is: a corner is rounded off (CUT m along either side at most, and no more
// than SHARE of it), and a straight shore longer than EVERY m swings in and out by up to SWAY m. Only what nature or a digger has shaped (KEEP: what was
// built), and only where the map is coarse (a ring of MOST points and more is drawn finely already). fixed[i]: where a map tile cuts it, the next tile goes on from that very spot
export const CURVE = { CUT: 9, SHARE: 0.46, LEAST: 0.7, TURN: 0.14, STEP: 0.3, EVERY: 5, SWAY: 0.45, MOST: 160, KEEP: new Set(['ocean', 'swimming_pool', 'dock']) };
const swayAt = (x, z) => 0.6 * Math.sin(x * 0.61 + 1.7 * Math.sin(z * 0.37)) + 0.4 * Math.sin(z * 0.83 - x * 0.29 + 2.1);   // (by the place, so the same from either side)
export function roundShore(r, fixed = []) {
  const n = r.length, { CUT, SHARE, LEAST, TURN, STEP, EVERY, SWAY } = CURVE; if (n < 3 || n > CURVE.MOST) return r; const out = [];
  const side = r.map((a, i) => { const b = r[(i + 1) % n]; return Math.hypot(b[0] - a[0], b[1] - a[1]); });
  const cut = r.map((p, i) => {   // how far from the corner its curve begins, 0: it stays a corner
    const a = r[(i + n - 1) % n], b = r[(i + 1) % n], la = side[(i + n - 1) % n], lb = side[i]; if (fixed[i] || !la || !lb) return [0, 0];
    const turn = Math.abs(Math.atan2((p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0]), (p[0] - a[0]) * (b[0] - p[0]) + (p[1] - a[1]) * (b[1] - p[1]))), d = Math.min(CUT, SHARE * la, SHARE * lb); return turn < TURN || d < LEAST ? [0, 0] : [d, turn];
  });
  for (let i = 0; i < n; i++) {
    const p = r[i], a = r[(i + n - 1) % n], b = r[(i + 1) % n], la = side[(i + n - 1) % n], lb = side[i], [d, turn] = cut[i]; let from = p;
    if (!d) out.push(p); else {
      const A = [p[0] + (a[0] - p[0]) * d / la, p[1] + (a[1] - p[1]) * d / la], B = [p[0] + (b[0] - p[0]) * d / lb, p[1] + (b[1] - p[1]) * d / lb], k = Math.max(2, Math.min(7, Math.ceil(turn / STEP)));
      for (let q = 0; q <= k; q++) { const t = q / k, u = 1 - t; out.push([u * u * A[0] + 2 * u * t * p[0] + t * t * B[0], u * u * A[1] + 2 * u * t * p[1] + t * t * B[1]]); } from = B;
    }
    // the straight on from here, but not along the edge of a map tile
    const e = cut[(i + 1) % n][0], L = lb - d - e; if (L < EVERY || fixed[i] && fixed[(i + 1) % n]) continue; const k = Math.ceil(L / EVERY) , nx = (b[1] - p[1]) / lb, nz = -(b[0] - p[0]) / lb, ux = (b[0] - p[0]) / lb, uz = (b[1] - p[1]) / lb;
    for (let q = 1; q < k; q++) { const t = (L * q) / k, x = from[0] + ux * t, z = from[1] + uz * t, w = SWAY * swayAt(x, z) * Math.min(1, 2 * Math.min(q, k - q) / k + 0.3); out.push([x + nx * w * Math.sign(nx || nz || 1), z + nz * w * Math.sign(nx || nz || 1)]); }
  }
  return out;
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
      let cur = null; const shore = (c) => (CURVE.KEEP.has(cls) ? c.map(L) : roundShore(c.map(L), c.map((p) => p[0] <= 0 || p[1] <= 0 || p[0] >= E || p[1] >= E)));
      for (const ring of f.geom) {
        const a = ringArea(open(ring));
        if (Math.abs(a) < 1e-9) continue;
        const c = clipRing(ring, E);
        if (c.length < 3 || Math.abs(ringArea(c)) < 1) { if (a > 0) cur = null; continue; }
        if (a > 0) { cur = { cls, flat, outer: shore(c), holes: [] }; polys.push(cur); }
        else if (cur) cur.holes.push(shore(c));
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
      for (const g of f.geom) for (const run of clipLine(g, E)) lines.push({ cls, w, pts: run.map(L), ...(f.tags.intermittent ? { dry: true } : {}) });   // (dry: runs only after rain)
    }
  }
  return { polys, lines };
}

export const inRing = (r, x, z) => {
  let ins = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i], b = r[j];
    if ((a[1] > z) !== (b[1] > z) && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) ins = !ins;
  }
  return ins;
};
export const inPoly = (p, x, z) => inRing(p.outer, x, z) && !p.holes.some((h) => inRing(h, x, z));

// The water level of a flat body: the low quarter of the ground sampled inside the shore every WATER.STEP m
// (up to ~600 samples); shore vertices when it's too thin to hold a sample. A lake cut up by the map's tiles (src/basin.js
// joinParts) has one level. And never over the land that holds it: no higher than the lowest tenth of its banks (WATER.BANKS), or it stood
// centimetres over a meadow and ended in the air, along the map's straight lines. null while no ground is in, or while ground(x, z) says undefined somewhere: that is on its way.
export function lakeLevel(p, ground) {
  const all = [];
  for (const q of p.parts || [p]) { const hs = shoreGround(q, ground); if (!hs) return null; for (const h of hs) all.push(h); }
  if (!all.length) return null;
  all.sort((a, b) => a - b); const l = all[Math.floor((all.length - 1) * 0.25)]; if (isPool(p) || p.cls === 'ocean') return l;
  const [out, share, under, most] = WATER.BANKS, by = []; for (const q of p.parts || [p]) { const hs = bankGround(q, p.parts || [p], ground, out); if (!hs) return null; by.push(...hs); } if (by.length < 3) return l;
  by.sort((a, b) => a - b); return Math.max(l - most, Math.min(l, by[Math.floor((by.length - 1) * share)] - under));
}
// the ground `out` m past a part's shore, every so often (not where another part of the lake, or an island's far side, is)
function bankGround(p, parts, ground, out) {
  const hs = [], r = p.outer, cut = (a, b) => (p.cuts || []).some(([ax, at]) => Math.abs(a[ax] - at) < 0.05 && Math.abs(b[ax] - at) < 0.05); let round = 0; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; round += Math.hypot(b[0] - a[0], b[1] - a[1]); }
  const step = Math.max(out, round / 200); let at = step / 2;
  for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!l) continue; const nx = (b[1] - a[1]) / l * out, nz = (a[0] - b[0]) / l * out, skip = cut(a, b);
    for (; at < l; at += step) { if (skip) continue; const x = a[0] + (b[0] - a[0]) * at / l, z = a[1] + (b[1] - a[1]) * at / l, s = inPoly(p, x + nx * 0.1, z + nz * 0.1) ? -1 : 1, px = x + nx * s, pz = z + nz * s; if (parts.some((q) => inPoly(q, px, pz))) continue; const h = ground(px, pz); if (h === undefined) return null; if (h != null) hs.push(h); }
    at -= l;
  }
  return hs;
}
function shoreGround(p, ground) {
  const [x0, x1, z0, z1] = boxOf(p), step = Math.max(WATER.STEP, Math.sqrt(((x1 - x0) * (z1 - z0)) / 600)), hs = [];
  for (let z = z0 + step / 2; z < z1; z += step) for (let x = x0 + step / 2; x < x1; x += step) if (inPoly(p, x, z)) { const h = ground(x, z); if (h === undefined) return null; if (h != null) hs.push(h); }
  if (hs.length < 3) for (const [x, z] of p.outer) { const h = ground(x, z); if (h === undefined) return null; if (h != null) hs.push(h); }
  return hs;
}
// [x0, x1, z0, z1] of a polygon
export function boxOf(p) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of p.outer) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  return [x0, x1, z0, z1];
}

// Triangles of a polygon (THREE.ShapeUtils), split until no edge is longer than maxEdge (so a draped surface
// can follow the valley): flat array [x, z, x, z, x, z, ...], one triangle per 6 numbers.
export function triangulate(p, maxEdge = Infinity) {
  const outer = ringArea(p.outer) > 0 ? p.outer : [...p.outer].reverse();          // ShapeUtils wants one winding
  const holes = p.holes.map((h) => (ringArea(h) < 0 ? h : [...h].reverse()));
  const verts = [...outer, ...holes.flat()].map(([x, z]) => new THREE.Vector2(x, z));
  const tris = THREE.ShapeUtils.triangulateShape(verts.slice(0, outer.length), holes.map((h, k) => verts.slice(outer.length + holes.slice(0, k).reduce((s, q) => s + q.length, 0), outer.length + holes.slice(0, k + 1).reduce((s, q) => s + q.length, 0))));
  const all = [...outer, ...holes.flat()], out = [];
  for (const t of tris) for (const k of t) out.push(all[k][0], all[k][1]);
  return maxEdge < Infinity ? finer(out, maxEdge) : out;
}
// triangles (as triangulate gives them) split until no edge is longer than maxEdge; they cover just what they covered
export function finer(tris, maxEdge) {
  const out = [];
  const push = (a, b, c, d) => {
    const ab = Math.hypot(b[0] - a[0], b[1] - a[1]), bc = Math.hypot(c[0] - b[0], c[1] - b[1]), ca = Math.hypot(a[0] - c[0], a[1] - c[1]), m = Math.max(ab, bc, ca);
    if (m <= maxEdge || d > 14) { out.push(a[0], a[1], b[0], b[1], c[0], c[1]); return; }
    // split the longest edge at its middle
    if (m === ab) { const q = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; push(a, q, c, d + 1); push(q, b, c, d + 1); }
    else if (m === bc) { const q = [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2]; push(a, b, q, d + 1); push(a, q, c, d + 1); }
    else { const q = [(c[0] + a[0]) / 2, (c[1] + a[1]) / 2]; push(a, b, q, d + 1); push(q, b, c, d + 1); }
  };
  for (let k = 0; k < tris.length; k += 6) push([tris[k], tris[k + 1]], [tris[k + 2], tris[k + 3]], [tris[k + 4], tris[k + 5]], 0);
  return out;
}

// Grid (CELL m) of the polygons whose bounding box touches each cell, for quick wet(x, z) lookups.
export class WaterIndex {
  constructor(polys, cell = 32) {
    this.cell = cell; this.map = new Map();
    for (const p of polys) {
      const e = isPool(p) ? POOL.RIM * 2 : 0, [x0, x1, z0, z1] = boxOf(p).map((v, i) => v + (i % 2 ? e : -e));
      for (let cx = Math.floor(x0 / cell); cx <= Math.floor(x1 / cell); cx++) for (let cz = Math.floor(z0 / cell); cz <= Math.floor(z1 / cell); cz++) {
        const k = cx * 73856093 ^ cz * 19349663;
        let a = this.map.get(k); if (!a) this.map.set(k, (a = [])); a.push(p);
      }
    }
  }
  wet(x, z) { return this.at(x, z) !== null; }
  near(x, z) { return this.map.get(Math.floor(x / this.cell) * 73856093 ^ Math.floor(z / this.cell) * 19349663) || []; }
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

// Waves need room for the wind to raise them: a pond lies nearly still. 1: a pond, 0: a lake wide enough for all there are (m across)
export const CALM = { POND: 25, LAKE: 420, RIPPLE: 0.62 };       // RIPPLE: how much less of the small ones a pond has; the long ones it hasn't at all
export function calmOf(p) {
  if (p.calm != null) return p.calm; let A = 0; for (const q of p.parts || [p]) { A += Math.abs(ringArea(q.outer)); for (const h of q.holes) A -= Math.abs(ringArea(h)); }
  const t = Math.min(1, Math.max(0, (Math.sqrt(Math.max(0, A)) - CALM.POND) / (CALM.LAKE - CALM.POND))); return (p.calm = 1 - Math.sqrt(t));
}
// ---------- three.js ----------
// The open sea from afar. Its waves are finer than a pixel there, but it is no mirror: what you see are the faces of waves
// tipped towards you, so it shows sky from higher up (LIFT, the ray's height) and less of it (TIP, added to how steeply you
// look down): darker and bluer than the haze on the horizon, which is what draws the line between them.
// A lake is a mirror near by, and the hills stand on their heads in it; from STILL[0] m on its waves blur them, past STILL[1] m it looks as the sea does
export const SEA_LOOK = { TIP: 0.13, LIFT: 0.3, BODY: [0.03, 0.075, 0.1], FROM: 120, FULL: 900, LAKE: 0.7, STILL: [110, 560],
  EDGE: [0.03, 0.12], TILT: 0.07, RIM: 0.07, UPPER: 0.6247, OVER: [1.3, 0.12] };
// OVER: a ray this much steeper than the skyline (times, and sine more) meets nothing
// RIM, UPPER: how high up (sine) the sky is looked at for its colour by the horizon and further up
// EDGE, TILT: how soft (sine) a mountain's outline is in the mirror, near and far; how much higher up the waves far off look
// JS twin of the shader's: down = how steeply you look down on it (sine), hz and zn the sky's colours at the horizon and overhead
// hill, on: the colour of the mountain behind it, and how much of what it mirrors that is
export function farSea(down, hz, zn, hill = hz, on = 0) {
  const L = SEA_LOOK, fr = 0.02 + 0.98 * (1 - Math.min(1, Math.max(0, down + L.TIP))) ** 5, t = Math.min(1, Math.max(0, (down + L.LIFT - 0.1) / 0.5)), s = t * t * (3 - 2 * t);
  return hz.map((h, i) => { const sky = h + (zn[i] - h) * s; return h * L.BODY[i] * (1 - fr) + (sky + (hill[i] - sky) * on) * fr; });
}
export const SEA_GLSL = `
vec3 farSea(float down, vec3 hz, vec3 zn, vec3 hill, float on) {
  float fr = 0.02 + 0.98 * pow(1.0 - clamp(down + ${SEA_LOOK.TIP.toFixed(2)}, 0.0, 1.0), 5.0);
  return mix(hz * vec3(${SEA_LOOK.BODY.join(', ')}), mix(mix(hz, zn, smoothstep(0.1, 0.6, down + ${SEA_LOOK.LIFT.toFixed(2)})), hill, on), fr);
}
vec3 farSea(float down, vec3 hz, vec3 zn) { return farSea(down, hz, zn, hz, 0.0); }`;
const PEBBLES = (at) => `float peb = smoothstep(0.3, 0.72, iceN(${at} * 3.1)) * 0.6 + iceN(${at} * 9.7) * 0.4;`;
const SILTY = (at) => `vec3(${WATER.SILT.join(', ')}) * (0.4 + 0.65 * peb + 0.6 * iceN(${at} * 27.0))`;
// How much of the wind's waves (src/waves.js) there is on a lake, of the short ones and the long, and of the long on the open sea; ANGLE: rad between the two patches
export const RUFFLE = { SHORT: 0.62, LONG: 0.35, SEA: 1, ANGLE: 0.47, HZ: 62 };   // HZ: times a second they are worked out, at most
// Running water is never a mirror. Seen low over it from a way off its ripples are too fine to draw, and it was one flat colour, that of the hill across the valley, like a painted
// road. So a river's surface leans more here and less there, in patches that go down with it: streaks of sky between the hill's, and white where it runs over stones.
// FROM, FULL: m from the eye; PATCH: a m (of the waves' own picture, long and short); LEAN: how much higher the sky is it shows; WHITE: from where in the patches on it breaks, and how much; LAND: the hill's own colour
const BANK = [-1.222, 0, 0.3, 0.62, 1];   // how far up from the water's edge (of WATER.WET) a river's damp strip has its corners
export const RUNS = { FROM: 5, FULL: 38, PATCH: [0.031, 0.19], LEAN: 0.75, WHITE: [0.66, 0.86, 0.5], LAND: [0.5, 0.6, 0.4] };
const TURNED = (v, way = 1) => { const c = Math.cos(RUFFLE.ANGLE).toFixed(4), n = (way * Math.sin(RUFFLE.ANGLE)).toFixed(4); return `vec2(${v}.x * ${c} + ${v}.y * ${n}, ${v}.y * ${c} - ${v}.x * ${n})`; };
// The waves as a texture, worked out only while there is water in the picture (Water.lay says when some is drawn)
export class WaveTexture {
  constructor() { this.tex = { value: null }; this.k = { value: new THREE.Vector4() }; this.waves = null; this.drawn = true; this.at = -1e9; }
  get uniforms() { return { waveT: this.tex, waveK: this.k }; }
  // now: ms
  update(now) {
    if (!this.drawn || now - this.at < 1000 / RUFFLE.HZ - 2) return false; this.drawn = false; this.at = now;
    if (!this.waves) {
      const w = this.waves = new Waves(), t = new THREE.DataTexture(w.px, w.N, w.N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.colorSpace = THREE.NoColorSpace;
      this.tex.value = t; this.k.value.set(1 / w.size[0], 1 / w.size[1], w.reach[0], w.reach[1]);
    }
    this.waves.step(now / 1000); this.tex.value.needsUpdate = true; return true;
  }
  dispose() { if (this.tex.value) this.tex.value.dispose(); this.tex.value = this.waves = null; this.drawn = true; }
}
// Water: dark, clear-ish body colour; the sky reflected at grazing angles (Schlick fresnel); the sun's glint on
// small moving ripples (two scrolling wave sets in the normal). Fog/haze and the post pass apply as usual.
export function waterMaterial(time, horizon = { value: new THREE.Color(0.66, 0.74, 0.82) }, zenith = { value: new THREE.Color(0.25, 0.45, 0.75) }, skyline = { ringT: { value: null }, ringC: { value: new THREE.Vector4() }, byYou: { value: new THREE.Vector4() }, ...noMirror(), waveT: { value: null }, waveK: { value: new THREE.Vector4() } }) {
  const m = new THREE.MeshPhongMaterial({ color: 0x1d3a40, specular: 0xffffff, shininess: 180, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.time = time; sh.uniforms.uHorizon = horizon; sh.uniforms.uZenith = zenith; sh.uniforms.wetP = WET_U; Object.assign(sh.uniforms, skyline, FLUID_U, VOL_U, LOOK_U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;\nattribute float sea;\nvarying float vSea;\nattribute vec2 deep;\nvarying vec2 vDeep;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvSea = sea; vDeep = deep;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vWP;
varying vec2 vDeep;   // near a lake's shore: m to the bottom, and how fast it falls away
varying float vSea;   // 1 on the sea, a quarter on a river, 0 on a lake, down to -1 on a pond (calmOf)
uniform float time; uniform vec4 byYou;
${WET_PARS}
${SEA_GLSL}${SKYLINE_GLSL}${ICE_PARS}${FLUID_PARS}
uniform vec3 uHorizon, uZenith;
uniform sampler2D waveT; uniform vec4 waveK;   // src/waves.js: the slopes of the long waves and of the short ones; 1/m of either patch, and how steep a byte is`)
      // (a lake as the map has it ends where the shallows are laid: they are all of it there, src/basin.js)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      if (vDeep.x > 7.0 && vSea < 0.1 && vWP.x > byYou.x && vWP.x < byYou.y && vWP.z > byYou.z && vWP.z < byYou.w) discard;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      vec2 wp = vWP.xz;
      vec2 wg = vec2(0.0); vec3 stirred = vec3(0.0); float eyeD = distance(cameraPosition, vWP), blur = 0.0;
      blur = vSea > 0.1 ? 0.0 : smoothstep(${SEA_LOOK.STILL[0].toFixed(1)}, ${SEA_LOOK.STILL[1].toFixed(1)}, eyeD);
      if (vSea > 0.1 || wetP.w < 1.0) {   // (none on ice)
      // the wind's waves (the picture's own smaller copies smooth out those finer than a pixel), and a breeze that ruffles one stretch more than the next.
      // The short ones are laid at an angle to the long: where one patch repeats the other does not
      float gust = 0.95 + 0.55 * sin(dot(wp, vec2(0.031, 0.017)) + 2.0 * sin(dot(wp, vec2(-0.012, 0.023)) + time * 0.05));
      vec2 fine = texture2D(waveT, ${TURNED('wp')} * waveK.y).ba * 2.0 - 1.0, swell = texture2D(waveT, wp * waveK.x).rg * 2.0 - 1.0;
      wg = ${TURNED('fine', -1)} * waveK.w * ${RUFFLE.SHORT.toFixed(2)} * gust * (1.0 - ${CALM.RIPPLE.toFixed(2)} * max(0.0, -vSea)) + swell * waveK.z * mix(${RUFFLE.LONG.toFixed(2)} * (1.0 - blur) * (1.0 - blur) * min(1.0, 1.0 + vSea), ${RUFFLE.SEA.toFixed(2)}, max(0.0, vSea));
      wg += wetRings(wp) * 0.45;   // rain: rings where the drops land
      stirred = fluidAt(wp); wg += stirred.xy;   // and what the wheels do to it (src/stir.js)
      }
      // the shallows: stones and silt show through, wavering, and the edge laps up and down
      float land = 0.0, bottom = max(0.0, exp(-vDeep.x * ${WATER.MURK.toFixed(2)}) * 1.08 - 0.08);
      if (bottom > 0.0) {
        vec2 bp = wp + wg * 1.2; ${PEBBLES('bp')}
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${WATER.BED.join(', ')}) * (0.45 + 1.0 * peb), bottom);
        // the edge itself is ragged: silt just out of the water, and then the foam
        float off = vDeep.x / max(vDeep.y, 0.02);
        if (off < ${(WATER.RAG + WATER.LAP * 1.6 + 0.1).toFixed(2)}) {
          off -= ${WATER.RAG.toFixed(2)} * (0.65 * iceN(wp * 0.9) + 0.35 * iceN(wp * 3.7)); float soft = 0.03 + 0.5 * (fwidth(wp.x) + fwidth(wp.y)); land = 1.0 - smoothstep(-soft, soft, off);
          float lap = ${WATER.LAP.toFixed(2)} * (1.0 + 0.6 * sin(time * 1.1 + 0.6 * wp.x + 0.9 * sin(wp.y * 0.5)));
          diffuseColor.rgb = mix(mix(diffuseColor.rgb, vec3(0.42, 0.45, 0.44), 0.55 * (1.0 - smoothstep(lap * 0.3, lap, off)) * smoothstep(0.2, 0.7, peb)), ${SILTY('wp')}, land);
        }
        specularStrength *= (1.0 - 0.8 * bottom) * (1.0 - land); wg *= 1.0 - land;
      }
      if (stirred.z > 0.0) { float froth = stirred.z * (1.0 - land) * smoothstep(0.3, 0.75, iceN(wp * 9.7) + 0.5 * stirred.z); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.53, 0.52), 0.75 * froth); specularStrength *= 1.0 - froth; }
      // a lake in winter (src/winter.js ICE)
      float ice = vSea < 0.1 ? wetP.w : 0.0; vec2 drift = ice > 0.0 ? iceAt(wp) : vec2(0.0);
      if (ice > 0.0) drift.x = max(drift.x, 1.0 - smoothstep(0.5, 3.0, vDeep.x / max(vDeep.y, 0.02) - 3.0 * drift.y));   // snow blown up against the banks
      float snowed = ice * drift.x; wg *= 1.0 - ice;
      if (ice > 0.0) { diffuseColor.rgb = mix(diffuseColor.rgb, mix(${v3(ICE.DARK)} * (0.8 + 0.4 * drift.y), ${SNOW_WHITE} * (0.8 + 0.24 * drift.y), drift.x), ice); specularStrength *= 1.0 - 0.96 * snowed; }
      vec3 nW = normalize(vec3(-wg.x, 1.0, -wg.y));
      normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);`)
      .replace('#include <opaque_fragment>', `
      {
        // the sky reflected off the rippled surface: horizon haze to zenith blue by the reflected ray's
        // height, more of it at grazing angles (Schlick, water's F0 = 0.02)
        vec3 V = normalize(cameraPosition - vWP), Rf = reflect(-V, nW);
        float runs = vSea > 0.1 && vSea < 0.5 ? smoothstep(${RUNS.FROM.toFixed(1)}, ${RUNS.FULL.toFixed(1)}, eyeD) : 0.0, white = 0.0;
        if (runs > 0.0) {
          vec2 wide = texture2D(waveT, wp * ${RUNS.PATCH[0].toFixed(3)} + time * vec2(0.006, -0.004)).rg, tight = texture2D(waveT, wp * ${RUNS.PATCH[1].toFixed(3)} - time * vec2(0.021, 0.013)).ba;
          float q = clamp(0.5 + 1.5 * (wide.x - 0.5) + 1.7 * (tight.x - 0.5), 0.0, 1.0); Rf.y += runs * ${RUNS.LEAN.toFixed(2)} * q * q; Rf = normalize(Rf);
          white = runs * ${RUNS.WHITE[2].toFixed(2)} * smoothstep(${RUNS.WHITE[0].toFixed(2)}, ${RUNS.WHITE[1].toFixed(2)}, 0.5 + 1.1 * (wide.y - 0.5) + 1.5 * (tight.y - 0.5));
        }
        vec3 away = normalize(vec3(Rf.x, 0.0, Rf.z)), low = ${skyLevel('away', SEA_LOOK.RIM)};
        // the real hills round the water, mirrored: the reflected ray traced over the land's height fields
        // (src/terrainshade.js; Medium/High). A hit takes the hill's colour, sunlit or in its shadow, hazed by
        // its distance as the hills themselves are; a miss is open sky. Without the fields: low rays darken.
        // (looked for only where they show: far off a hill narrower than the ray's step was there in one pixel and gone in the next)
        // what stands on the skyline over there (src/skyline.js), on Low too. It shows where no ray went, or where one left the land it knows,
        // and it spares a ray that goes well over everything there is
        vec2 ridge = skylineAt(vWP, Rf.xz); float ringed = ringC.w;
        // (what the last picture shows of the shore comes first: src/lastlook.js. Where that is sure, no ray is sent over the land and no sky is painted)
        vec2 hit = vec2(-2.0, 0.0); float fr = 0.02 + 0.98 * pow(1.0 - clamp(dot(nW, V), 0.0, 1.0), 5.0), much = (1.0 - blur) * min(1.0, (fr - 0.04) * 40.0); vec4 seen = vec4(0.0); if (blur < 1.0 && vSea < 0.1 && fr > 0.04) seen = seenIn(vWP, Rf);
        #ifdef TERRAIN_RAY
        if (seen.a * much >= 1.0) hit = vec2(1.0, 0.5); else if (blur < 1.0) hit = ringed > 0.5 && Rf.y > ridge.x * ${SEA_LOOK.OVER[0].toFixed(2)} + ${SEA_LOOK.OVER[1].toFixed(2)} ? vec2(-1.0, 1.0) : terrainRay(vWP, Rf);
        #endif
        float edge = mix(${SEA_LOOK.EDGE[0].toFixed(3)}, ${SEA_LOOK.EDGE[1].toFixed(3)}, blur), behind = ringed * smoothstep(0.004, 0.03, ridge.x) * smoothstep(-edge, edge, ridge.x - mix(Rf.y, max(V.y, 0.0) + ${SEA_LOOK.TILT.toFixed(2)}, blur));
        // (a hill's outline is soft in it: the ripples too fine to draw smear it)
        float onHill = hit.x > 0.0 ? 1.0 : hit.x > -1.5 ? 1.0 - smoothstep(0.0, ${WATER.SMEAR.toFixed(2)}, hit.y) : 0.0;
        vec3 mount = max(behind, onHill) > 0.0 ? airOver(uHorizon * mix(vec3(${WATER.HILL_SHADE.join(', ')}), vec3(${WATER.HILL_LIT.join(', ')}), 0.5), 1.0 / max(ridge.y, 1e-5), low) : low;
        // the sea from afar; a lake too, where the hills are not mirrored in it (Low)
        float asSea = vSea > 0.5 ? 1.0 : hit.x < -1.5 ? ${SEA_LOOK.LAKE.toFixed(2)} * (1.0 - ice) : 0.0;
        asSea = max(asSea * smoothstep(${SEA_LOOK.FROM.toFixed(1)}, ${SEA_LOOK.FULL.toFixed(1)}, eyeD), blur * (1.0 - ice));
        if (asSea < 1.0) {
          vec3 sky = onHill < 1.0 ? skyThere(Rf, uHorizon, uZenith) : low; if (onHill < 1.0 && behind < 1.0 && fr > 0.03) sky = heapsIn(sky, Rf);   // (and the clouds in it)
          if (onHill > 0.0) {
            vec3 hill = uHorizon * mix(vec3(${WATER.HILL_SHADE.join(', ')}), vec3(${WATER.HILL_LIT.join(', ')}), hit.x > 0.0 ? hit.y : 0.5);
            if (runs > 0.0) hill = mix(hill, vec3(dot(hill, vec3(0.3, 0.59, 0.11))), 0.6) * vec3(${RUNS.LAND.join(', ')});   // (woods take less of a red evening than the sky)
            sky = mix(sky, mix(airOver(hill, hit.x > 0.0 ? hit.x : 900.0, low), mount, ringed * (hit.x > 0.0 ? smoothstep(500.0, 1500.0, hit.x) : 1.0)), onHill);   // (a mountain far off is one colour, whichever way it was found)
          } else if (hit.x < -1.5 && ringed < 0.5) {
            sky = mix(mix(vec3(0.035, 0.06, 0.04), uHorizon, 0.35), sky, smoothstep(0.03, 0.2, Rf.y));
          }
          if (hit.x <= 0.0) sky = mix(sky, mount, behind);
          // the trees and houses round it (src/mirror.js)
          if (blur < 1.0 && vSea < 0.1 && fr > 0.04) {
            if (seen.a >= 0.0 && seen.a < 1.0) { vec4 by = standing(vWP, Rf, uHorizon, low); sky = mix(sky, by.rgb, by.a * much); }
            sky = mix(sky, seen.rgb, max(seen.a, 0.0) * much);
          }
          outgoingLight = mix(outgoingLight, sky, clamp(fr * 1.15, 0.0, 0.9) * (1.0 - 0.85 * land) * mix(1.0, ${ICE.SHEEN.toFixed(2)} * (1.0 - drift.x), ice));
        }
        outgoingLight = mix(outgoingLight, uHorizon * 0.85, white);
        if (asSea > 0.0) outgoingLight = mix(outgoingLight, farSea(V.y, low, ${skyLevel('away', SEA_LOOK.UPPER)}, mount, behind), asSea);
      }
      #include <opaque_fragment>`)
      .replace(AFTER_PARS, AFTER_PARS + SKY_THERE_GLSL + HEAPS_IN_GLSL + MIRROR_GLSL + LOOK_GLSL);
  };
  return m;
}

// The land a lake has just washed over: silt by the water, and above it whatever grows there, darker, up to a ragged line. Gone under snow
function dampMaterial() {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.wetP = WET_U;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float wet;\nvarying float vWet;\nvarying vec2 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWet = wet; vAt = position.xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform vec4 wetP; varying float vWet; varying vec2 vAt;${ICE_PARS}`).replace('#include <color_fragment>', `
      float dn = iceN(vAt * 0.9) * 0.6 + iceN(vAt * 3.7) * 0.4, silt = smoothstep(0.3, 0.62, vWet - 0.6 * dn);
      ${PEBBLES('vAt')}
      diffuseColor = vec4(${SILTY('vAt')} * mix(0.35, 1.0, silt), (1.0 - wetP.w) * mix(${WATER.DAMP.toFixed(2)} * smoothstep(0.0, 0.3, vWet - 0.55 * dn), 1.0, silt));`);
  };
  m.customProgramCacheKey = () => 'dirtline-damp1';
  return m;
}

// Builds and holds the water meshes for an area. Lakes whose ground isn't in yet are retried by build() (call it when
// terrain tiles arrive); rivers and creeks follow the rider (follow()). creekMat(uniforms) -> their material.
export class Water {
  constructor(root, creekMat = null) {
    this.root = root; this.time = { value: 0 }; this.horizon = { value: new THREE.Color(0.66, 0.74, 0.82) }; this.zenith = { value: new THREE.Color(0.25, 0.45, 0.75) };
    this.skyline = new Skyline(); this.byYou = { value: new THREE.Vector4() }; this.mirror = new TreeMirror(); this.waves = new WaveTexture();   // (the box laid by shallows(): x0, x1, z0, z1)
    this.mat = waterMaterial(this.time, this.horizon, this.zenith, { ...this.skyline.uniforms, byYou: this.byYou, ...this.mirror.uniforms, ...this.waves.uniforms });
    this.creeks = new Creeks(root, creekMat ? creekMat({ time: this.time, horizon: this.horizon, zenith: this.zenith }) : new THREE.MeshLambertMaterial());
    this.polys = []; this.lines = []; this.mesh = null; this.pending = 0; this.bodies = 0; this.cells = []; this.index = null;
  }
  set(data) {
    this.polys = joinParts(data.polys.map((p) => ({ ...p, level: null, tris: null, box: boxOf(p) }))); this.lines = data.lines; this.dirty = true;
    this.index = new WaterIndex(this.polys); this.creeks.set(this.lines, (x, z) => this.index.wet(x, z));
    this.cells.forEach((c) => { this.empty(c); if (c.land) this.empty(c.land); }); this.cells = riverCells(this.polys.filter((p) => !p.flat));
  }
  // is (x, z) on open water (a lake, pond or river polygon)? Trees, grass and scatter stay out.
  // (nor do they stand on the stone round a pool)
  wet(x, z) { return !!this.index && (this.index.wet(x, z) || this.index.near(x, z).some((p) => isPool(p) && onRim(p, x, z))); }
  // the lake (x, z) is on, once its level is known; null elsewhere, and on rivers and the sea
  lakeAt(x, z) { const p = this.index && this.index.at(x, z); return p && p.flat && p.cls !== 'ocean' && p.level != null ? p : null; }
  inRiver(x, z) { const p = this.index && this.index.at(x, z); return !!p && !p.flat; }
  // is a lake within d m of (x, z), and the ground there (h m) under its water? The water ends where the land comes out of it
  drowned(x, z, h, d = 14) {
    if (!this.index) return false;
    for (const p of this.index.near(x, z)) if (p.flat && !isPool(p) && p.level != null && p.cls !== 'ocean' && h < p.level + WATER.LIFT + 0.03 && h > p.level - 3 && [p.outer, ...p.holes].some((r) => r.some((a, i) => { const b = r[(i + 1) % r.length]; return segD2(x, z, a[0], a[1], b[0], b[1]) < d * d; }))) return true;
    return false;
  }
  // (re)build the lakes whose ground is now known; cheap when nothing changed. Gives the ones whose level it has just found
  build(ground) {
    if (!this.dirty) return []; const found = [];
    const pos = [], sea = [], pools = []; let pending = 0, bodies = 0;
    for (const p of this.polys) {
      if (!p.flat) continue;
      if (p.level == null) { const l = lakeLevel(p, ground); if (l != null) for (const q of p.parts || [p]) { q.level = l; found.push(q); } }
      if (p.level == null) { pending++; continue; }
      bodies++; if (isPool(p)) { pools.push(p); continue; }
      p.tris = p.tris || triangulate(p);
      for (let k = 0; k < p.tris.length; k += 2) { pos.push(p.tris[k], p.level + WATER.LIFT, p.tris[k + 1]); sea.push(p.cls === 'ocean' ? 1 : -calmOf(p)); }
    }
    if (this.mesh) { this.root.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh = null; }
    if (pos.length) this.mesh = this.lay(faceUp(pos), sea);
    if (this.pools) { this.root.remove(this.pools); this.pools.geometry.dispose(); this.pools = null; }
    if (pools.length && (this.pools = poolMesh(pools, ground, this.poolMat ||= poolMaterial(this.time)))) this.root.add(this.pools);
    this.pending = pending; this.bodies = bodies; this.dirty = pending > 0; return found;
  }
  // the shallows of the lakes round the rider at (x, z), laid anew when they have moved on or the ground has changed
  shallows(x, z, terrain) {
    const s = this.shore ||= { x: Infinity, z: 0, key: '', mesh: null }, key = `${terrain.epoch}/${this.bodies}`;
    if (Math.hypot(x - s.x, z - s.z) < SHORE.STEP && key === s.key) return false;
    s.x = x; s.z = z; s.key = key; this.empty(s); this.byYou.value.set(0, 0, 0, 0); this.empty(this.damp ||= { mesh: null });
    const R = SHORE.R, by = this.polys.filter((p) => p.flat && p.cls !== 'ocean' && !isPool(p) && p.level != null && p.box[0] < x + R && p.box[1] > x - R && p.box[2] < z + R && p.box[3] > z - R); if (!by.length) return true;
    const { pos, deep, damp, box, each } = shoreCells(by, terrain, x, z, WATER.LIFT + WATER.OVER), e = 0.15; this.byYou.value.set(box[0] + e, box[1] - e, box[2] + e, box[3] - e); if (pos.length) s.mesh = this.lay(pos, each.flatMap(([l, n]) => new Array(n).fill(-calmOf(l))), deep);
    if (damp.length) this.damp.mesh = this.wetLand(damp);
    return true;
  }
  // the damp strip by the water: [x, y, z, how wet 0 .. 1] a corner
  wetLand(damp) {
    const g = new THREE.BufferGeometry(), n = damp.length / 4, pos = new Float32Array(n * 3), up = new Float32Array(n * 3), wet = new Float32Array(n);
    for (let i = 0; i < n; i++) { pos[i * 3] = damp[i * 4]; pos[i * 3 + 1] = damp[i * 4 + 1]; pos[i * 3 + 2] = damp[i * 4 + 2]; up[i * 3 + 1] = 1; wet[i] = damp[i * 4 + 3]; }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(up, 3)); g.setAttribute('wet', new THREE.BufferAttribute(wet, 1));
    const m = new THREE.Mesh(g, this.dampMat ||= dampMaterial()); m.name = 'damp'; m.receiveShadow = true; m.renderOrder = 0.5; m.matrixAutoUpdate = false; this.root.add(m); return m;
  }
  // a river cell's banks: the stretches [ax, az, bx, bz, and the way out of the water] of the map's outline in it, but not where
  // the map's tiles cut it or where one piece of water runs on into the next. Worked out once, when a rider first comes near
  banks(c) {
    if (c.banks) return c.banks; const out = c.banks = [], R = c.r + 12, by = new Set(); for (const o of this.cells) if (Math.hypot(o.x - c.x, o.z - c.z) < R + o.r) for (const p of o.polys) by.add(p);
    for (const p of by) for (const ring of [p.outer, ...p.holes]) for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz); if (L < 0.05 || segD2(c.x, c.z, a[0], a[1], b[0], b[1]) > R * R) continue;
      if (L > 6 && (Math.abs(dx) < 0.02 || Math.abs(dz) < 0.02)) continue;   // (a tile's cut; a short one is the bank)
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, nx = -dz / L, nz = dx / L, l = this.wet(mx + nx * 0.4, mz + nz * 0.4), r = this.wet(mx - nx * 0.4, mz - nz * 0.4);
      if (l !== r) out.push([a[0], a[1], b[0], b[1], l ? -nx : nx, l ? -nz : nz]);
    }
    return out;
  }
  lay(pos, sea, deep) {
    const geo = new THREE.BufferGeometry(), n = pos.length / 3, up = new Float32Array(n * 3); for (let i = 1; i < up.length; i += 3) up[i] = 1;
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(up, 3)); geo.setAttribute('sea', new THREE.Float32BufferAttribute(sea || new Float32Array(n), 1)); geo.setAttribute('deep', new THREE.Float32BufferAttribute(deep || new Float32Array(n * 2).map((_, i) => (i & 1 ? 0.02 : 9)), 2));
    const m = new THREE.Mesh(geo, this.mat); m.receiveShadow = true; m.name = 'water'; m.onBeforeRender = () => { this.waves.drawn = true; }; m.renderOrder = deep ? 0.04 : 0.05;   // (the shallows hide what is under them)
    this.root.add(m); return m;
  }
  // the ground in the box [x0, x1, z0, z1] has changed: rivers there are laid anew (the old ones stay until then)
  touch([x0, x1, z0, z1]) { for (const c of this.cells) if (c.x + c.r > x0 && c.x - c.r < x1 && c.z + c.r > z0 && c.z - c.r < z1) { c.k = -1; c.tried = -1; } }
  empty(c) { if (c.mesh) { this.root.remove(c.mesh); c.mesh.geometry.dispose(); c.mesh = null; } }
  // the rider is at (x, z): the creeks round them, and one river cell a call that wants finer or coarser triangles, or whose ground
  // wasn't in the last time (epoch: changes whenever ground comes in)
  follow(x, z, ground, epoch = 0) {
    this.creeks.update(x, z, ground, epoch !== this.creekEpoch); this.creekEpoch = epoch;
    let best = null, bd = Infinity;
    for (const c of this.cells) {
      const d = Math.max(0, Math.hypot(c.x - x, c.z - z) - c.r), k = riverLevel(d, c.k); c.want = k;
      if ((k !== c.k || !c.mesh) && c.tried !== epoch * 8 + k && d < bd) { bd = d; best = c; }
    }
    if (!best) return false; const c = best, [, edge, lift] = WATER.EDGE[c.want], tris = finer(c.tris, edge), pos = []; c.tried = epoch * 8 + c.want;
    // most corners are shared by several triangles: each is worked out once
    const seen = new Map(), once = (x, z, f) => { const key = x + ',' + z; let v = seen.get(key); if (v === undefined) seen.set(key, (v = f(x, z))); return v; };
    for (let k = 0; k < tris.length; k += 2) { const h = once(tris[k], tris[k + 1], ground); if (h == null) return false; pos.push(tris[k], h + lift, tris[k + 1]); }
    faceUp(pos); const near = c.want === 0 && this.banks(c); let deep = null; this.empty(c); this.empty(c.land ||= { mesh: null });
    if (near && near.length) {
      // close by a river has shallows too: as deep as it is far from its banks (WATER.FALL m a m)
      deep = new Float32Array(pos.length / 3 * 2); const F = WATER.FALL, damp = [], W = WATER.WET;
      // each piece of bank belongs to one cell, the one it lies deepest in, so no strip is laid twice
      const by = this.cells.filter((o) => o !== c && Math.hypot(o.x - c.x, o.z - c.z) < c.r + o.r + 12), mine = (x, z) => { const d = Math.hypot(c.x - x, c.z - z) - c.r; return d < 12 && !by.some((o) => { const e = Math.hypot(o.x - x, o.z - z) - o.r; return e < d || (e === d && this.cells.indexOf(o) < this.cells.indexOf(c)); }); };
      const off = (x, z) => { let d2 = 900; for (const e of near) { const q = segD2(x, z, e[0], e[1], e[2], e[3]); if (q < d2) d2 = q; } return Math.sqrt(d2) * F; }; seen.clear();
      for (let k = 0; k < pos.length / 3; k++) { deep[k * 2] = once(pos[k * 3], pos[k * 3 + 2], off); deep[k * 2 + 1] = F; }
      for (const [ax, az, bx, bz, nx, nz] of near) {
        // (in short pieces, up the bank too: one that spanned it from the water to the grass went through the ground on the way, and that cut it off along a straight line)
        const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 3), P = (t, w) => { const x = ax + (bx - ax) * t + nx * w, z = az + (bz - az) * t + nz * w, h = ground(x, z); return h == null ? null : [x, h + 0.02, z, 1 - Math.max(0, w) / W]; };
        for (let i = 0; i < n; i++) {
          const m = (i + 0.5) / n; if (!mine(ax + (bx - ax) * m, az + (bz - az) * m)) continue; const L = BANK.map((w) => P(i / n, w * W)), R = BANK.map((w) => P((i + 1) / n, w * W)); if (L.includes(null) || R.includes(null)) continue;
          for (let j = 1; j < BANK.length; j++) { const q = [L[j - 1], R[j - 1], R[j], L[j]], T = [q[0], q[1], q[2], q[0], q[2], q[3]], up = (q[1][2] - q[0][2]) * (q[2][0] - q[0][0]) - (q[1][0] - q[0][0]) * (q[2][2] - q[0][2]) > 0; for (const v of up ? T : T.reverse()) damp.push(...v); }
        }
      }
      if (damp.length) c.land.mesh = this.wetLand(damp);
    }
    c.mesh = this.lay(pos, new Float32Array(pos.length / 3).fill(0.25), deep); c.k = c.want; return true;
  }
  look(x, z, ground, epoch) { const now = performance.now(); this.skyline.update(Math.min(0.1, (now - (this.looked ?? now)) / 1000), x, z, this.polys, ground, epoch, isPool, now); this.looked = now; }
  // the trees and houses by the water, mirrored in it, for this camera (once a frame, just before it is drawn)
  reflect(world, camera) { const e = camera.matrixWorld.elements, did = this.mirror.update(world, this.polys, camera.position, Math.atan2(e[8], e[10]), 1 - WET[3], isPool); wanted.on = this.mirror.uniforms.mirC.value.w > 0; return did; }
  // sky: the scene's haze colour at the horizon (follows the light presets), deepening to blue overhead
  update(fog) {
    this.time.value = clock.now() / 1000; if (this.polys.length) this.waves.update(clock.now());
    if (fog) { this.horizon.value.copy(fog); this.zenith.value.setRGB(fog.r * 0.42, fog.g * 0.6, fog.b * 0.95); }
  }
  dispose() { this.mirror.dispose(); this.waves.dispose(); for (const m of [this.mesh, this.pools]) if (m) { this.root.remove(m); m.geometry.dispose(); } this.pools = null; if (this.poolMat) this.poolMat.dispose(); this.cells.forEach((c) => { this.empty(c); if (c.land) this.empty(c.land); }); this.cells = []; if (this.shore) { this.empty(this.shore); this.empty(this.damp); } if (this.dampMat) this.dampMat.dispose(); this.creeks.dispose(); this.mat.dispose(); this.mesh = null; }
}
// how fine a river cell d m away wants to be (an index into WATER.EDGE); one that is k already stays so for SLACK m more
export function riverLevel(d, k = -1) { const at = WATER.EDGE.findIndex(([m]) => d <= m); return k >= 0 && at > k && d <= WATER.EDGE[k][0] + WATER.SLACK ? k : at; }
// river polygons in cells: [{ x, z, r (a circle round its triangles), tris, k: -1, mesh: null }]
export function riverCells(polys) {
  const at = new Map();
  for (const p of polys) {
    const T = triangulate(p, WATER.COARSE);
    for (let k = 0; k < T.length; k += 6) { const key = Math.floor((T[k] + T[k + 2] + T[k + 4]) / 3 / WATER.CELL) + ',' + Math.floor((T[k + 1] + T[k + 3] + T[k + 5]) / 3 / WATER.CELL); let c = at.get(key); if (!c) at.set(key, (c = { tris: [], polys: new Set() })); c.polys.add(p); for (let i = 0; i < 6; i++) c.tris.push(T[k + i]); }
  }
  return [...at.values()].map(({ tris, polys }) => {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (let k = 0; k < tris.length; k += 2) { x0 = Math.min(x0, tris[k]); x1 = Math.max(x1, tris[k]); z0 = Math.min(z0, tris[k + 1]); z1 = Math.max(z1, tris[k + 1]); }
    return { x: (x0 + x1) / 2, z: (z0 + z1) / 2, r: Math.hypot(x1 - x0, z1 - z0) / 2, tris, polys, k: -1, want: 0, tried: -1, mesh: null };
  });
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
