// Tree shadows: every tree near the rider throws its shadow on the ground, the trail, the grass and the rider, the
// way a real forest does. Midday gives pools of shade under the crowns; golden hour lays long stripes of trunk
// and crown across the trail; under a dense canopy the floor is in shade with flecks of sun coming through the
// gaps (they drift as the leaves move). Under the crowns the sky is mostly hidden too, so the forest floor gets
// less sky light than a meadow: it reads as the inside of a forest, not a lawn with trees standing on it.
//
// The game's shadow map only reaches a few metres round the rider and drawing thousands of trees into it every
// frame is too slow for phones. Instead the crowns' shadows are cast once onto the ground, on the CPU, into a
// texture round the rider (0.5 m texels, ~256 m across), and redone when the rider has travelled a stretch or
// the sun moves. Each crown is a stack of discs along its height (the drawn tree's outline); a disc's shadow
// lands where the sun's ray through it meets the ground (slopes included), and consecutive discs join as
// capsules. Edges are soft by the sun's own penumbra (0.53 degrees: wider the higher the branch). A point above
// the ground (the rider, a rock) looks up the sun's ray from its own height.
//
// Every lit material reads it through one hook beside the cloud and terrain shadows; treeShadeAt is the JS twin.
import { WET } from './rain.js';
import { EVER_U } from './winter.js';
import * as THREE from '../vendor/three.module.min.js';
import { habitOf, wideAt } from './stature.js';
import { SPRUCE, PINE, LEAFY, CONIFER, spruceRadius, pineRadius } from './foliage.js';

export const TSH = {
  CELL: 0.5,              // m per texel
  N: { low: 256, medium: 384, high: 512 },   // texels a side (128 m / 192 m / 256 m): phones (Low) get them too
  GCELL: 2,               // m per sample of the ground grid
  MOVE: 0.14,             // rebuild once the rider is this share of the width from the centre
  BUDGET: 1.5, SHARE: 0.06, MOST: 20,   // ms a frame, or this share of a long one, at most so many ms
  LEAD: 2.5,              // s: a new field is centred this far ahead along the rider's travel (it takes a moment to build)
  WAIT: 2500,             // ms: rebuild for trees that arrived since (the forest streams in), at most this often
  GROW: 0.04,             // share more (or fewer) trees than built: that's "arrived"
  MIN_SUN: 0.06,          // sun lower than this (sin of elevation, ~3.4 degrees): no tree shadows (the land is in terrain shade)
  MAX_RUN: 9,             // m of shadow per m of height at most (sun ~6 degrees): longer ones are clipped
  PEN: 0.0093,            // the sun's angular diameter (rad): penumbra width per m from the branch
  SOFT: 0.3,              // m: least softness of an edge (needles and leaves are not a hard silhouette)
  BARE: 0.6,              // a broadleaf without its leaves stops so much less
  DENSE: [0.86, 0.8],     // share of the sun a crown stops: conifer, broadleaf
  TRUNK: 0.95,
  SKY: 0.5,               // share of the sky light a full canopy overhead takes away
  SKY_DENSE: 0.75,        // one crown's share of the sky it hides (overlapping crowns hide more)
  WALL: 0.95, WALL_R: 2.8, WALL_H: 6,   // a house hides part of the sky from the ground at its foot (as a share, like a crown's): this much right by the wall, none so many m from it; and how high a wall must be for all of that
  FLECK_FAR: 40, FLECK_MEAN: 0.13, FLECK_CUT: [0.6, 0.18],   // m from the eye the flecks are drawn to, and the share they let through on average
  H_FADE: [2.5, 5],       // m above the ground: the field shades up to here, fading out (crowns and roofs are above it)
  FLECK: 0.6,             // share of a crown's shade a sun fleck takes back
  LOW: { RUN: [1.6, 4], FLECK: 0.92, MEAN: 0.2, CUT: 0.55, LONG: 0.62 },   // m a shadow runs per m of height, from where the sun counts as low: it slants in between the trunks, so its flecks are brighter, more, and as long as they are drawn out (this share of the run)
  WOODS: 2,               // cells of the ground grid the woods are felt over, each way and twice (about 8 m): how deep in them a spot lies
  EDGE: 0.08,             // share of the field's width at its rim over which it fades out
};

// The crowns' outlines (height, radius) as multiples of the tree's scale, from the drawn trees (src/foliage.js):
// a spruce's whorls up its cone, a broadleaf's round crown of leaf sprays. A little inside the ragged tips, which
// are mostly air.
const at = (y) => [y, spruceRadius(y) * 0.95 + 0.06];
export const CROWN = [
  { trunk: [0, SPRUCE.BASE, 0.17], disc: [at(SPRUCE.BASE), at(5), at(7.8), at(10.4), [SPRUCE.TOP, 0.06]] },
  { trunk: [0, 4.3, 0.17], disc: [[-0.85, 0.55], [-0.45, 0.9], [0, 0.95], [0.5, 0.75], [0.95, 0.35]].map(([k, r]) => [LEAFY.C[1] + k * LEAFY.R[1], r * LEAFY.R[0]]) },
  // a pine: open between its tufts, so narrower than its outline
  { trunk: [0, PINE.BASE, 0.2], disc: [5.2, 6.8, 8.4, 10, 11.4, 12.2].map((y) => [y, pineRadius(y) * 0.8]) },
];
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// Ground heights on a square grid (GCELL), bilinear between samples; NaN where unknown.
export class GroundGrid {
  constructor(n, cell, x0, z0) { this.n = n; this.cell = cell; this.x0 = x0; this.z0 = z0; this.h = new Float32Array(n * n).fill(NaN); }
  at(x, z) {
    const n = this.n, u = (x - this.x0) / this.cell, v = (z - this.z0) / this.cell;
    const i = Math.max(0, Math.min(n - 2, Math.floor(u))), j = Math.max(0, Math.min(n - 2, Math.floor(v)));
    const fu = clamp01(u - i), fv = clamp01(v - j), k = j * n + i, h = this.h;
    return (h[k] * (1 - fu) + h[k + 1] * fu) * (1 - fv) + (h[k + n] * (1 - fu) + h[k + n + 1] * fu) * fv;
  }
}

// Where the sun's ray through (x, y, z) meets the ground: [gx, gz, drop] (drop: m fallen to get there).
// dx, dz: m of ground the ray crosses per m it drops. g0: the ground under the point. Solves
// y - h = ground(x - h dx, z - h dz) for the drop h by secant steps (a slope rising behind a tree shortens its
// shadow, one falling away stretches it).
export function castPoint(x, y, z, dx, dz, ground, g0) {
  const F = (h) => { const g = ground(x - h * dx, z - h * dz); return y - h - (g === g ? g : g0); };
  let h0 = 0, f0 = y - g0;
  if (f0 <= 0) return [x, z, 0];
  let h1 = f0, f1 = F(h1);
  const hmax = 4 * f0 + 20;
  for (let k = 0; k < 6 && Math.abs(f1) > 0.02; k++) {
    let h2 = f1 === f0 ? h1 : h1 - (f1 * (h1 - h0)) / (f1 - f0);
    if (!(h2 >= 0)) h2 = 0; else if (h2 > hmax) h2 = hmax;
    h0 = h1; f0 = f1; h1 = h2; f1 = F(h1);
  }
  return [x - h1 * dx, z - h1 * dz, h1];
}

// The occlusion field: n x n texels of cell m from (x0, z0) (texel centres at x0 + (i + 0.5) cell).
// sun: share of the sun blocked (0..1), sky: share of the sky (0..1). Built tree by tree (stamp).
export class OccField {
  // scratch: { tmp, touched } of an earlier field to reuse (tmp is left all zero after every fold)
  constructor(n, cell, x0, z0, scratch = null) {
    this.n = n; this.cell = cell; this.x0 = x0; this.z0 = z0;
    this.sun = new Float32Array(n * n); this.sky = new Float32Array(n * n);
    const ok = scratch && scratch.tmp.length === n * n;
    this.tmp = ok ? scratch.tmp : new Float32Array(n * n); this.touched = ok ? scratch.touched : new Int32Array(1 << 16); this.nt = 0;
  }
  // one capsule (ax, az, ra) -> (bx, bz, rb) with soft edges wa / wb into tmp (max: the tree's own parts overlap)
  capsule(ax, az, ra, wa, bx, bz, rb, wb) {
    const { n, cell, x0, z0, tmp } = this;
    const R = Math.max(ra, rb) + Math.max(cell, wa, wb);
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - R - x0) / cell)), i1 = Math.min(n - 1, Math.ceil((Math.max(ax, bx) + R - x0) / cell));
    const j0 = Math.max(0, Math.floor((Math.min(az, bz) - R - z0) / cell)), j1 = Math.min(n - 1, Math.ceil((Math.max(az, bz) + R - z0) / cell));
    if (i0 > i1 || j0 > j1) return;
    const ex = bx - ax, ez = bz - az, L2 = ex * ex + ez * ez, iL = L2 > 1e-9 ? 1 / L2 : 0, dr = rb - ra, dw = wb - wa;
    for (let j = j0; j <= j1; j++) {
      const pz = z0 + (j + 0.5) * cell;
      // the row's span: where the segment's z is within R of the row (the capsule's x then lies within R of it)
      let ta = 0, tb = 1;
      if (Math.abs(ez) > 1e-6) {
        const t0 = (pz - R - az) / ez, t1 = (pz + R - az) / ez;
        ta = Math.max(0, Math.min(t0, t1)); tb = Math.min(1, Math.max(t0, t1));
        if (ta > tb) continue;
      } else if (Math.abs(pz - az) > R) continue;
      const xa = ax + ex * ta, xb = ax + ex * tb, rz = pz - az, row = j * n;
      const ci0 = Math.max(i0, Math.floor((Math.min(xa, xb) - R - x0) / cell)), ci1 = Math.min(i1, Math.ceil((Math.max(xa, xb) + R - x0) / cell));
      for (let i = ci0; i <= ci1; i++) {
        const rx = x0 + (i + 0.5) * cell - ax;
        let t = (rx * ex + rz * ez) * iL; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const qx = ex * t - rx, qz = ez * t - rz, d2 = qx * qx + qz * qz;
        // an edge never sharper than a texel; a part thinner than that (a trunk) covers its share of one
        const r = ra + dr * t, w0 = wa + dw * t, w = w0 > cell ? w0 : cell, out = r + w / 2;
        if (d2 >= out * out) continue;
        const inn = r - w / 2;
        let v;
        if (inn > 0 && d2 <= inn * inn) v = 1;   // well inside: no square root
        else { v = (out - Math.sqrt(d2)) / w; const cap = (2 * r) / w; if (v > cap) v = cap; if (v > 1) v = 1; }
        const k = row + i;
        if (tmp[k] === 0 && this.nt < this.touched.length) this.touched[this.nt++] = k;
        if (v > tmp[k]) tmp[k] = v;
      }
    }
  }
  // fold the tree's coverage (tmp) into a channel: o = 1 - (1 - o)(1 - dense * cover)
  fold(dst, dense) {
    const { tmp, touched } = this;
    for (let q = 0; q < this.nt; q++) { const k = touched[q], c = tmp[k]; if (c > 0) { dst[k] = 1 - (1 - dst[k]) * (1 - dense * c); tmp[k] = 0; } }
    this.nt = 0;
  }
  // a tree at (x, y, z) (y: ground at its foot), scale s, kind 0 conifer / 1 broadleaf, under sun (unit, toward it)
  // (crownOnly: no trunk's line, for a tree that is only felt, not drawn: unseen)
  stamp(x, y, z, s, kind, sun, ground, crownOnly = false) {
    const C = CROWN[kind === 0 && CONIFER.pine ? 2 : kind] || CROWN[0];
    // sky: the crown seen from straight below, a soft disc of its widest radius
    let rmax = 0; for (const [, r] of C.disc) if (r > rmax) rmax = r;
    const own = habitOf(x, z); rmax *= own.wide;   // as slim as it is drawn
    this.capsule(x, z, rmax * s, 1.2, x, z, rmax * s, 1.2);
    this.fold(this.sky, TSH.SKY_DENSE);
    if (!(sun.y > TSH.MIN_SUN)) return;
    const run = Math.min(TSH.MAX_RUN, Math.hypot(sun.x, sun.z) / sun.y), hl = Math.hypot(sun.x, sun.z) || 1;
    const dx = (sun.x / hl) * run, dz = (sun.z / hl) * run;
    const cast = (h) => castPoint(x, y + h * s, z, dx, dz, ground, y);
    const soft = (hgt, base = TSH.SOFT) => base + TSH.PEN * hgt * Math.hypot(1, run);
    // trunk: a thin line from the foot to the crown
    const [ty0, ty1, tr] = C.trunk, a = cast(ty0), b = cast(ty1);
    if (!crownOnly) { this.capsule(a[0], a[1], tr * s, soft(a[2], 0), b[0], b[1], tr * s, soft(b[2], 0)); this.fold(this.sun, TSH.TRUNK); }
    let p = null;
    for (const [h, r] of C.disc) {
      const q = cast(h), w = soft(q[2]), rs = r * s * wideAt(own, h);
      if (p) this.capsule(p[0], p[1], p[2], p[3], q[0], q[1], rs, w);
      p = [q[0], q[1], rs, w];
    }
    this.fold(this.sun, (TSH.DENSE[kind] ?? TSH.DENSE[0]) * (kind === 1 ? 1 - TSH.BARE * WET[3] * (1 - EVER_U.value) : 1));
  }
  // the foot of a house (r: its outline, high: m to its eaves): less sky the nearer the wall. Without it houses seem to float on their lawns
  foot(r, high) {
    const { n, cell, x0, z0, tmp } = this, R = TSH.WALL_R, dense = TSH.WALL * Math.min(1, high / TSH.WALL_H);
    for (let e = 0; e < r.length; e++) {
      const [ax, az] = r[e], [bx, bz] = r[(e + 1) % r.length], ex = bx - ax, ez = bz - az, i2 = 1 / (ex * ex + ez * ez || 1);
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - R - x0) / cell)), i1 = Math.min(n - 1, Math.ceil((Math.max(ax, bx) + R - x0) / cell)), j0 = Math.max(0, Math.floor((Math.min(az, bz) - R - z0) / cell)), j1 = Math.min(n - 1, Math.ceil((Math.max(az, bz) + R - z0) / cell));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const px = x0 + (i + 0.5) * cell - ax, pz = z0 + (j + 0.5) * cell - az, t = clamp01((px * ex + pz * ez) * i2), d = Math.hypot(px - ex * t, pz - ez * t); if (d >= R) continue;
        const v = (1 - d / R) ** 2, k = j * n + i; if (tmp[k] === 0) { if (this.nt >= this.touched.length) continue; this.touched[this.nt++] = k; } if (v > tmp[k]) tmp[k] = v;
      }
    }
    this.fold(this.sky, dense);
  }
  // bilinear like the texture (texel centres)
  sample(arr, x, z) {
    const { n, cell } = this, u = (x - this.x0) / cell - 0.5, v = (z - this.z0) / cell - 0.5;
    const i = Math.max(0, Math.min(n - 2, Math.floor(u))), j = Math.max(0, Math.min(n - 2, Math.floor(v)));
    const fu = clamp01(u - i), fv = clamp01(v - j), k = j * n + i;
    return (arr[k] * (1 - fu) + arr[k + 1] * fu) * (1 - fv) + (arr[k + n] * (1 - fu) + arr[k + n + 1] * fu) * fv;
  }
}

// How deep in the woods each spot of the ground grid lies: the crowns' cover (the field's sky channel) round it, 0..1. Between
// the trees no crown hangs overhead, yet the needles and leaves lie there too (src/groundcover.js LITTER).
export function woodsOf(F, gn, x0, z0, R = TSH.WOODS) {
  const m = Math.round(TSH.GCELL / F.cell), n = F.n; let a = new Float32Array(gn * gn);
  for (let j = 0; j < gn; j++) for (let i = 0; i < gn; i++) {   // the mean of the texels round the sample
    const ci = Math.round((x0 + i * TSH.GCELL - F.x0) / F.cell), cj = Math.round((z0 + j * TSH.GCELL - F.z0) / F.cell); let s = 0, k = 0;
    for (let q = Math.max(0, cj - m / 2); q < Math.min(n, cj + m / 2); q++) for (let p = Math.max(0, ci - m / 2); p < Math.min(n, ci + m / 2); p++) { s += F.sky[q * n + p]; k++; }
    a[j * gn + i] = k ? s / k : 0;
  }
  return roundAbout(a, gn, R);
}
// each spot's mean with those up to R cells round it, twice over
function roundAbout(a, gn, R) {
  for (const [du, dv] of [[1, gn], [gn, 1], [1, gn], [gn, 1]]) {   // a running mean along the rows, along the columns, and again
    const b = new Float32Array(gn * gn);
    for (let v = 0; v < gn; v++) { let s = 0, k = 0; for (let u = 0; u < gn + R; u++) { if (u < gn) { s += a[v * dv + u * du]; k++; } if (u > 2 * R) { s -= a[v * dv + (u - 2 * R - 1) * du]; k--; } if (u >= R) b[v * dv + (u - R) * du] = s / k; } }
    a = b;
  }
  return a;
}

// The same by what the photo knows of the forest. In a tall wood the trunks drawn stand ten metres apart, and by their crowns alone the floor between
// them was a lawn: where the cover round about is closed (SHUT: from the first share of it on, all by the second) it is forest floor as well (AS deep).
// Deepens W and gives that share by itself (null: no closed wood here). cover(x, z): 0..1, undefined where it isn't known; green: how much of it is a wood with grass and flowers under it (aspens), 0..1
export const KNOWN = { SHUT: [0.55, 0.92], AS: 0.46, R: 2 };
export function* woodsKnown(W, cover, gn, x0, z0, green = 0) {
  const a = new Float32Array(gn * gn), { SHUT: [from, to], AS, R } = KNOWN; let any = false; if (green >= 1) return null;
  for (let j = 0; j < gn; j++) { for (let i = 0; i < gn; i++) { const c = cover(x0 + i * TSH.GCELL, z0 + j * TSH.GCELL) || 0; a[j * gn + i] = c; if (c > from) any = true; } if (j % 4 === 3) yield; }
  if (!any) return null; const m = roundAbout(a, gn, R); yield;
  for (let i = 0; i < m.length; i++) { const t = Math.max(0, Math.min(1, (m[i] - from) / (to - from))); m[i] = AS * (1 - green) * t * t * (3 - 2 * t); W[i] = Math.max(W[i], m[i]); } return m;
}

// A closed forest has three or four trees for each one that is drawn, and their crowns are what makes its floor dim with spots of sun. They cast their
// shade without being there: [x, z, scale, kind, ...], one in each GAP m of closed cover (W: what woodsKnown gave) with no drawn tree within NEAR m.
// trees: what is drawn, [x, y, z, scale, kind, ...]; each takes after one of those
export const UNSEEN = { GAP: 6.5, NEAR: 4.2, SIZE: 0.95 };
const h2 = (i, j, k) => { let h = (i * 374761393 + j * 668265263 + k * 1274126177) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function* unseen(W, gn, x0, z0, trees) {
  const { GAP, NEAR, SIZE } = UNSEEN, out = [], bins = new Map(), key = (x, z) => Math.floor(x / NEAR) * 73856093 + Math.floor(z / NEAR), like = [];
  for (let q = 0; q < trees.length; q += 5) { const k = key(trees[q], trees[q + 2]), b = bins.get(k); if (b) b.push(q); else bins.set(k, [q]); if (trees[q + 4] < 2) like.push(q); if (q % 2000 === 1995) yield; }
  if (!like.length) return out; const span = (gn - 1) * TSH.GCELL;
  for (let j = Math.ceil(z0 / GAP); j * GAP < z0 + span; j++) { for (let i = Math.ceil(x0 / GAP); i * GAP < x0 + span; i++) {
    const x = (i + 0.1 + h2(i, j, 1) * 0.8) * GAP, z = (j + 0.1 + h2(i, j, 2) * 0.8) * GAP, u = Math.round((x - x0) / TSH.GCELL), v = Math.round((z - z0) / TSH.GCELL); if (u < 0 || v < 0 || u >= gn || v >= gn) continue;
    if (h2(i, j, 3) * KNOWN.AS >= W[v * gn + u]) continue; let by = false;
    for (let a = -1; a <= 1 && !by; a++) for (let b = -1; b <= 1 && !by; b++) for (const q of bins.get(key(x + a * NEAR, z + b * NEAR)) || []) if (Math.hypot(trees[q] - x, trees[q + 2] - z) < NEAR) { by = true; break; }
    if (by) continue; const q = like[Math.floor(h2(i, j, 4) * like.length)]; out.push(x, z, trees[q + 3] * SIZE, trees[q + 4]);
  } yield; }
  return out;
}

// How much sun and sky reach (x, y, z): [sun 0..1, sky 0..1]. JS twin of the shader's treeShade (no flecks:
// fleck = 0 gives the crowns' full shade). sunDir: unit toward the sun.
export function treeShadeAt(f, grid, x, y, z, sunDir, fleck = 0) {
  if (!f) return [1, 1];
  const w = f.n * f.cell, u = (x - f.x0) / w, v = (z - f.z0) / w;
  if (!(u > 0 && v > 0 && u < 1 && v < 1)) return [1, 1];
  const edge = sstep(0, TSH.EDGE, Math.min(u, v, 1 - u, 1 - v));
  const h = Math.max(0, y - grid.at(x, z)), hf = 1 - sstep(TSH.H_FADE[0], TSH.H_FADE[1], h), k = edge * hf;
  if (k <= 0) return [1, 1];
  let gx = x, gz = z;
  if (sunDir.y > TSH.MIN_SUN) { const run = Math.min(TSH.MAX_RUN, Math.hypot(sunDir.x, sunDir.z) / sunDir.y), hl = Math.hypot(sunDir.x, sunDir.z) || 1; gx = x - h * (sunDir.x / hl) * run; gz = z - h * (sunDir.z / hl) * run; }
  const so = f.sample(f.sun, gx, gz), sk = f.sample(f.sky, x, z);
  return [1 - so * (1 - TSH.FLECK * fleck) * k, 1 - TSH.SKY * sk * k];
}

// ---- the GLSL side: an RG8 occlusion texture (sun, sky) and an RG16F ground texture (height, woods), shared by every material ----
export const TREE_GLSL = `
uniform highp sampler2DArray tTreeOcc; uniform highp sampler2DArray tTreeGround;   // (layer 0; layer 1: the houses', src/houseshade.js)
uniform vec4 treeR;     // occ: x0, z0, 1 / width, on (0 / 1)
uniform vec4 treeG;     // ground: x0, z0, 1 / width, base (heights stored relative to it)
uniform vec4 treeS;     // sun run: dx, dz (m of ground per m of height), time (s), span (share of the texture the field fills)
float tsHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float tsNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(tsHash(i), tsHash(i + vec2(1.0, 0.0)), f.x), mix(tsHash(i + vec2(0.0, 1.0)), tsHash(i + vec2(1.0, 1.0)), f.x), f.y); }
float tsWoods = 0.0;    // how deep in the woods the last spot looked up lies (woodsOf)
float tsGround = -1e5;  // how high the ground lies under it, where that was read (the houses' shadows need it too)
// (sun, sky) reaching wp: 1 = open
vec2 treeShade(vec3 wp) {
  if (treeR.w <= 0.0) return vec2(1.0);
  vec2 u = (wp.xz - treeR.xy) * treeR.z;
  float sp = treeS.w;
  if (u.x <= 0.0 || u.y <= 0.0 || u.x >= sp || u.y >= sp) return vec2(1.0);
  float edge = smoothstep(0.0, ${TSH.EDGE.toFixed(3)}, min(min(u.x, u.y), min(sp - u.x, sp - u.y)) / sp);
  vec2 gr = texture(tTreeGround, vec3((wp.xz - treeG.xy) * treeG.z, 0.0)).rg; tsWoods = gr.g * edge; tsGround = gr.r + treeG.w;
  float h = max(wp.y - gr.r - treeG.w, 0.0);
  float k = edge * (1.0 - smoothstep(${TSH.H_FADE[0].toFixed(2)}, ${TSH.H_FADE[1].toFixed(2)}, h));
  if (k <= 0.0) return vec2(1.0);
  vec2 g = wp.xz - h * treeS.xy;   // the ground spot whose sun ray passes through this point
  float so = texture(tTreeOcc, vec3((g - treeR.xy) * treeR.z, 0.0)).r, sk = texture(tTreeOcc, vec3(u, 0.0)).g;
  // sun flecks: gaps between the leaves let small spots of sun through; they shimmer as the crowns move (worked out
  // only where there is shade to break up)
  // (and near enough to tell them apart; further off, their mean)
  float run = length(treeS.xy), low = smoothstep(${TSH.LOW.RUN.map((v) => v.toFixed(1)).join(', ')}, run);
  float fl = mix(${TSH.FLECK_MEAN.toFixed(2)}, ${TSH.LOW.MEAN.toFixed(2)}, low), ed = dot(wp - cameraPosition, wp - cameraPosition);
  if (so > 0.004 && ed < ${(TSH.FLECK_FAR ** 2).toFixed(1)}) {
    vec2 sd = treeS.xy / max(run, 1e-3), q = vec2(dot(g, sd) / max(1.0, run * ${TSH.LOW.LONG.toFixed(2)}), dot(g, vec2(-sd.y, sd.x))) * 1.1;   // (a round gap throws a long spot when the sun is low)
    float cut = mix(${TSH.FLECK_CUT[0].toFixed(2)}, ${TSH.LOW.CUT.toFixed(2)}, low); fl = mix(smoothstep(cut, cut + ${TSH.FLECK_CUT[1].toFixed(2)}, tsNoise(q + vec2(treeS.z * 0.35, 0.0)) * 0.6 + tsNoise(q * 2.3 - vec2(0.0, treeS.z * 0.5)) * 0.4), fl, smoothstep(${(TSH.FLECK_FAR ** 2 * 0.4).toFixed(1)}, ${(TSH.FLECK_FAR ** 2).toFixed(1)}, ed));
  }
  return vec2(1.0 - so * (1.0 - mix(${TSH.FLECK.toFixed(2)}, ${TSH.LOW.FLECK.toFixed(2)}, low) * fl) * k, 1.0 - ${TSH.SKY.toFixed(2)} * sk * k);
}
`;
// (three layers: the trees', the houses' (src/houseshade.js) and the evening's light (src/lightfield.js))
const layered = (px, n, type) => { const t = new THREE.DataArrayTexture(px, n, n, 3); t.format = THREE.RGFormat; t.type = type; return t; };
function occTex(n) {
  const t = layered(new Uint8Array(n * n * 6), n, THREE.UnsignedByteType);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
  return t;
}
function groundTex(n) {
  const t = layered(new Uint16Array(n * n * 6), n, THREE.HalfFloatType);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
  return t;
}
export const NMAX = TSH.N.high; const GN = Math.ceil((NMAX * TSH.CELL) / TSH.GCELL) + 1;
// one texture of the largest size; a smaller field uses its corner (the rect uniform says how much)
export const TREE_TEX = { occ: occTex(NMAX), ground: groundTex(GN) };
export const TREE_R = new Float32Array([0, 0, 0, 0]), TREE_G = new Float32Array([0, 0, 0, 0]), TREE_S = new Float32Array([0, 0, 0, 0]);
export const TREE_STATS = { ms: 0, builds: 0, lastMs: 0, maxFrame: 0, trees: 0 };

export function installTreeShade(T = THREE) {
  if (T.ShaderChunk.lights_pars_begin.includes('treeShade(')) return false;
  const top = 'IncidentLight directLight;', sun = /directLight\.color \*= terrainShade\(([^;]*)\);/;
  const sky = '#if NUM_LIGHT_PROBE_GRIDS > 0';
  const L = T.ShaderChunk.lights_fragment_begin;
  if (!L.includes(top) || !sun.test(L) || !L.includes(sky)) throw new Error('three lights chunk changed: tree shadows need new hooks (install terrain shadows first)');
  T.ShaderChunk.lights_pars_begin += TREE_GLSL;
  T.ShaderChunk.lights_fragment_begin = L
    .replace(top, `vec3 treeWP = ( vec4( geometryPosition - viewMatrix[ 3 ].xyz, 0.0 ) * viewMatrix ).xyz; vec2 treeSS = treeShade( treeWP );\n${top}`)
    .replace(sun, (m) => `${m}\n\t\tdirectLight.color *= treeSS.x;`)
    .replace(sky, `irradiance *= treeSS.y;\n\t${sky}`);
  for (const k of ['lambert', 'phong', 'standard', 'physical', 'toon']) {
    const u = T.ShaderLib[k] && T.ShaderLib[k].uniforms;
    if (!u) continue;
    u.tTreeOcc = { value: TREE_TEX.occ }; u.tTreeGround = { value: TREE_TEX.ground };
    u.treeR = { value: TREE_R }; u.treeG = { value: TREE_G }; u.treeS = { value: TREE_S };
  }
  return true;
}

// ---- the driver: keeps the field current round the rider, a slice per frame ----
// world: ground(x, z), eachTree(x0, x1, z0, z1, fn(x, y, z, s, kind)), treeCount()
// at how many of nine places over the field the photo's forest is known
const knownAt = (world, x, z, w) => { let n = 0; if (world.canopyAt) for (const a of [-0.45, 0, 0.45]) for (const b of [-0.45, 0, 0.45]) if (world.canopyAt(x + a * w, z + b * w) !== undefined) n++; return n; };
export class TreeShade {
  constructor(renderer) { this.r = renderer; this.job = null; this.field = null; this.grid = null; this.on = true; this.n = 0; }
  update(world, x, z, sun, quality, now = performance.now()) {
    const n = TSH.N[quality] || 0;
    if (!this.on || !world || !n) { if (this.field || this.job) this.off(); return; }
    TREE_S[2] = (now / 1000) % 600;
    this.now = now;
    const f = this.field, w = n * TSH.CELL;
    // the rider's travel (m/s, smoothed): a rebuild is centred ahead, where the rider will be when it's done
    if (this.lx !== undefined && now > this.lt) {
      const dt = (now - this.lt) / 1000; this.took = Math.min(now - this.lt, 1000); const k = Math.min(1, dt / 0.5), vx = (x - this.lx) / dt, vz = (z - this.lz) / dt;
      if (Math.hypot(vx, vz) < 60) { this.vx += (vx - this.vx) * k; this.vz += (vz - this.vz) * k; } else { this.vx = this.vz = 0; }   // a teleport is not travel
    } else { this.vx = this.vz = 0; }
    this.lx = x; this.lz = z; this.lt = now;
    const sunKey = `${sun.x.toFixed(3)},${sun.y.toFixed(3)},${sun.z.toFixed(3)}`;
    if (!this.job) {
      const moved = !f || Math.max(Math.abs(x - f.cx), Math.abs(z - f.cz)) > w * TSH.MOVE;
      const count = world.treeCount ? world.treeCount() : 0;
      const built = world.buildings ? world.buildings.built || 0 : 0, grew = now - (this.doneAt || 0) > TSH.WAIT && (built !== this.built || Math.abs(count - (this.count || 0)) > Math.max(20, (this.count || 0) * TSH.GROW));
      if (moved || grew) this.built = built;
      const knows = !moved && !grew && f && now - (this.doneAt || 0) > TSH.WAIT && knownAt(world, f.x0 + w / 2, f.z0 + w / 2, w) > this.knew;   // (more of the forest's photo has come in)
      if (moved || grew || knows || this.sunKey !== sunKey || this.world !== world || this.n !== n) {
        const lead = Math.min(w * 0.25, Math.hypot(this.vx, this.vz) * TSH.LEAD), sp = Math.hypot(this.vx, this.vz) || 1;
        this.start(world, x + (this.vx / sp) * lead, z + (this.vz / sp) * lead, sun, sunKey, n, count);
      }
    }
    if (this.job) {
      const t0 = performance.now();
      const most = Math.max(TSH.BUDGET, Math.min(TSH.MOST, (this.took || 0) * TSH.SHARE));   // (a machine that draws few frames would take half a minute over it)
      while (performance.now() - t0 < most) { if (this.job.it.next().done) { this.finish(); break; } }
      const ms = performance.now() - t0;
      TREE_STATS.ms += ms; if (ms > TREE_STATS.maxFrame) TREE_STATS.maxFrame = ms;
      if (!this.job) TREE_STATS.lastMs = TREE_STATS.ms - this.msAtStart;
    }
  }
  start(world, x, z, sun, sunKey, n, count) {
    this.world = world; this.sunKey = sunKey; this.n = n; this.count = count; this.msAtStart = TREE_STATS.ms;
    const cell = TSH.CELL, w = n * cell, s = { x: sun.x, y: sun.y, z: sun.z };
    const x0 = Math.round((x - w / 2) / TSH.GCELL) * TSH.GCELL, z0 = Math.round((z - w / 2) / TSH.GCELL) * TSH.GCELL;
    const gn = Math.ceil(w / TSH.GCELL) + 1; this.knew = knownAt(world, x0 + w / 2, z0 + w / 2, w);
    const self = this;
    const it = (function* () {
      const G = new GroundGrid(gn, TSH.GCELL, x0, z0);
      for (let j = 0; j < gn; j++) { for (let i = 0; i < gn; i++) { const v = world.ground(x0 + i * TSH.GCELL, z0 + j * TSH.GCELL); G.h[j * gn + i] = v == null ? NaN : v; } yield; }
      let sum = 0, k = 0; for (const v of G.h) if (v === v) { sum += v; k++; }
      const base = k ? Math.round(sum / k) : 0;
      for (let q = 0; q < G.h.length; q++) if (!(G.h[q] === G.h[q])) G.h[q] = base;   // unknown: level (no tree stands there yet)
      yield;
      const F = new OccField(n, cell, x0, z0, self.scratch);
      self.scratch = { tmp: F.tmp, touched: F.touched };
      yield;
      // trees whose shadow can reach the field: within it, or up to a long shadow's run beyond it
      const run = sun.y > TSH.MIN_SUN ? Math.min(TSH.MAX_RUN, Math.hypot(sun.x, sun.z) / sun.y) : 0, M = Math.min(90, 12 + run * 10);
      const trees = [];
      // gathered a strip at a time (tens of thousands of tile trees are looked at)
      for (let k = 0; k < 4; k++) { const za = z0 - M + ((w + 2 * M) * k) / 4, zb = z0 - M + ((w + 2 * M) * (k + 1)) / 4; world.eachTree(x0 - M, x0 + w + M, za, zb, (tx, ty, tz, ts, kind) => { if (tz < zb || k === 3) trees.push(tx, ty, tz, ts, kind); }); yield; }
      const ground = (px, pz) => G.at(px, pz);
      for (let q = 0; q < trees.length; q += 5) { F.stamp(trees[q], trees[q + 1], trees[q + 2], trees[q + 3], trees[q + 4], s, ground); yield; }
      TREE_STATS.trees = trees.length / 5;
      const woods = woodsOf(F, gn, x0, z0); yield; F.woods = woods; const deep = world.canopyAt ? yield* woodsKnown(woods, (px, pz) => world.canopyAt(px, pz), gn, x0, z0, world.kin === 'aspen' ? 1 : 0) : null; yield; TREE_STATS.unseen = 0;
      if (deep) { const more = yield* unseen(deep, gn, x0, z0, trees); for (let q = 0; q < more.length; q += 4) { const y = G.at(more[q], more[q + 1]); F.stamp(more[q], y, more[q + 1], more[q + 2], more[q + 3], s, ground, true); yield; } TREE_STATS.unseen = more.length / 4; }
      // (the woods are known by now: a house's foot is no forest floor)
      const near = world.buildings && world.buildings.list || []; let seen = 0;
      for (const b of near) { if ((++seen & 511) === 0) yield; if (b.top == null) continue; const [bx, bz] = b.outer[0]; if (bx < x0 - 60 || bx > x0 + w + 60 || bz < z0 - 60 || bz > z0 + w + 60) continue; F.foot(b.outer, b.top - b.base); yield; }
      // pack: occlusion to bytes, ground to half floats (relative to base)
      const occ = new Uint8Array(NMAX * NMAX * 2);
      for (let j = 0; j < n; j++) { for (let i = 0, a = j * n, b = j * NMAX; i < n; i++) { occ[2 * (b + i)] = Math.round(F.sun[a + i] * 255); occ[2 * (b + i) + 1] = Math.round(F.sky[a + i] * 255); } if (j % 16 === 15) yield; }
      const gh = new Uint16Array(GN * GN * 2);
      for (let j = 0; j < gn; j++) { for (let i = 0; i < gn; i++) { gh[2 * (j * GN + i)] = THREE.DataUtils.toHalfFloat(Math.max(-60000, Math.min(60000, G.h[j * gn + i] - base))); gh[2 * (j * GN + i) + 1] = THREE.DataUtils.toHalfFloat(woods[j * gn + i]); } if (j % 32 === 31) yield; }
      F.tmp = null; F.touched = null;
      self.pending = { F, G, base, occ, gh, cx: x, cz: z, run, sun: s };
    })();
    this.job = { it };
  }
  finish() {
    this.job = null; this.doneAt = this.now ?? performance.now(); TREE_STATS.builds++;
    const p = this.pending; this.pending = null;
    if (!p) return;
    const { F, G } = p;
    TREE_TEX.occ.image.data.set(p.occ); TREE_TEX.occ.addLayerUpdate(0); TREE_TEX.occ.needsUpdate = true;
    TREE_TEX.ground.image.data.set(p.gh); TREE_TEX.ground.addLayerUpdate(0); TREE_TEX.ground.needsUpdate = true;
    if (this.r) { this.r.initTexture(TREE_TEX.occ); this.r.initTexture(TREE_TEX.ground); }
    // the field may fill only a corner of the texture: the rect maps world metres to that corner's uv
    const W = NMAX * TSH.CELL;
    TREE_R[0] = F.x0; TREE_R[1] = F.z0; TREE_R[2] = 1 / W; TREE_R[3] = 1;
    // ground texel centres sit on the grid samples
    const GW = GN * TSH.GCELL;
    TREE_G[0] = G.x0 - TSH.GCELL / 2; TREE_G[1] = G.z0 - TSH.GCELL / 2; TREE_G[2] = 1 / GW; TREE_G[3] = p.base;
    const hl = Math.hypot(p.sun.x, p.sun.z) || 1;
    TREE_S[0] = (p.sun.x / hl) * p.run; TREE_S[1] = (p.sun.z / hl) * p.run;
    TREE_S[3] = F.n / NMAX;
    F.cx = p.cx; F.cz = p.cz; F.sunDir = p.sun;
    this.field = F; this.grid = G;
  }
  // (sun, sky) at a point (JS twin of the shader, flecks off), for tests and the F3 overlay
  at(x, y, z) { return this.field ? treeShadeAt(this.field, this.grid, x, y, z, this.field.sunDir) : [1, 1]; }
  off() { this.job = null; this.field = null; this.grid = null; this.world = null; this.n = 0; TREE_R[3] = 0; }
}
