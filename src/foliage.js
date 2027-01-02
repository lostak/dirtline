// Real foliage: every tree and shrub wears painted needle boughs and leaf sprays with cut-out edges, instead of
// flat-shaded cones and balls. One 512 x 512 texture, painted here in code once at start (no download, no canvas
// read-back, which privacy browsers scramble), is shared by the conifers, the broadleaf trees and the shrubs:
//   top half     a strip of spruce boughs that repeats sideways: wrapped round each whorl's skirt, stems running from
//                the trunk (v 0) out to the ragged tips (v 1)
//   bottom half  a leafy spray (tree crowns and shrubs are built of these cards), a fern frond, its stem running down
//                from the crown of the fern (v 0.5) to the tip (v 1), and two bursts of pine needles, one above the other
// Channels: R light (0.5 = the leaf's own colour), G how much of the young, yellower tip colour, B which way the spray
// is turned sideways (0.5 = flat on; on the needle strip, the way each needle points: needleB), A cut-out. Mip levels keep each part's cover the same as up close, so far
// trees stay as full as near ones (plain mip-mapping thins cut-out foliage away with distance).
// All of the shape is in the cut-out, so a tree needs fewer triangles than the solid ones did.
import { SNOW, EVER_U } from './winter.js';
import { FOLIAGE, MATTER_AT } from './matter.js';
import { WET_U } from './rain.js';
import { LARCH_AIR, LARCH_GLSL, LARCH_STAND, LARCH_U } from './larch.js';
import { FALL, FALL_GLSL, TURN_GLSL, wearFall } from './autumn.js';
import * as THREE from '../vendor/three.module.min.js';

import { FOL, SPRAY, needleB, lineB, SCALES, BOUGH, PINETOP, SPRUCETOP, FROND, coverOf, foliageLevels, needleSin, SPRUCE, spruceRadius, PINE, pineRadius } from './foliage-paint.js';
import { BARKS } from './bark-paint.js';
export { FOL, SPRAY, needleB, lineB, SCALES, BOUGH, PINETOP, SPRUCETOP, FROND, coverOf, foliageLevels, needleSin, SPRUCE, spruceRadius, PINE, pineRadius };

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const hash = (i, k = 0) => { let h = (i * 374761393 + k * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// one texture for each kind of conifer, painted when a park first grows it; FOL_U is what the materials read. The tile worker
// paints it where there is one (paintBy), and until it is in there is nothing on the cards; else it is painted on the spot
const texs = {}; let painted = null, painter = null, due = 0;
export const FOL_U = { value: null };
export const paintBy = (loader) => { painter = loader && loader.worker ? loader : null; };
export const leavesOut = () => due === 0;     // is everything asked for painted?
export function foliageTexture(pines = CONIFER.pine, desert = CONIFER.desert) {
  const key = (pines ? 'pine' : 'spruce') + (desert ? '-desert' : ''); let tex = texs[key];
  if (!tex) {
    const wear = (L) => { tex.image = { data: L[0].data, width: FOL.SIZE, height: FOL.SIZE }; tex.mipmaps = L; tex.needsUpdate = true; }, here = () => wear(painted = foliageLevels(pines, painted, desert));
    tex = texs[key] = new THREE.DataTexture(null, FOL.SIZE, FOL.SIZE, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
    tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = 4; tex.colorSpace = THREE.NoColorSpace;
    if (painter) {
      wear(Array.from({ length: FOL.LEVELS }, (_, l) => ({ width: FOL.SIZE >> l, height: FOL.SIZE >> l, data: new Uint8Array((FOL.SIZE >> l) ** 2 * 4) })));
      due++; painter.request({ kind: 'leaves', urgent: true, pines, desert }).then((r) => { due--; if (r.ok) wear(r.levels); else here(); });
    } else here();
  }
  return (FOL_U.value = tex);
}

// ---------- geometry ----------
// Vertices carry aFol = (u, v, 1) into the texture, or for a solid part (metres round it, metres up, z): z 0 plain,
// a bark (src/bark-paint.js): -1 a spruce's scales, -2 white, -3 white on one tree in so many (KIN_U.uBirch) and furrowed on the others,
// -4 a gum's, -5 furrowed, -6 a pine's plates.
// m of the painted sheet that go round a trunk r thick: whole sheets, or it shows where they meet
export const wrapOf = (r) => Math.max(1, Math.round(6.28 * r / BARKS.M[0])) * BARKS.M[0];
export class Leaves {
  constructor(bark = -1) { this.bark = bark; this.pos = []; this.nor = []; this.col = []; this.fol = []; }
  get tris() { return this.pos.length / 9; }
  v(p, n, c, f) { this.pos.push(p[0], p[1], p[2]); const l = Math.hypot(n[0], n[1], n[2]) || 1; this.nor.push(n[0] / l, n[1] / l, n[2] / l); this.col.push(c[0], c[1], c[2]); this.fol.push(f[0], f[1], f[2]); }
  // a cone or tube of n sides from (y0, r0) up to (y1, r1), solid. r1 0: a point. bark: the thickness its bark is wrapped
  // round (0: not bark); the same for pieces that follow one another, or the pattern breaks off at the joint
  tube(n, x0, y0, z0, r0, x1, y1, z1, r1, c0, c1, turn = 0, bark = 0) {
    const ring = (k, x, y, z, r) => { const a = turn + (k / n) * Math.PI * 2; return [x + Math.cos(a) * r, y, z + Math.sin(a) * r]; };
    const F = (k, y) => [bark ? (k / n) * wrapOf(bark) : 0, bark ? y : 0, bark ? this.bark : 0];
    for (let k = 0; k < n; k++) {
      const a0 = turn + (k / n) * Math.PI * 2, a1 = turn + ((k + 1) / n) * Math.PI * 2, n0 = [Math.cos(a0), 0.15, Math.sin(a0)], n1 = [Math.cos(a1), 0.15, Math.sin(a1)];
      const A = ring(k, x0, y0, z0, r0), B = ring(k + 1, x0, y0, z0, r0), C = ring(k, x1, y1, z1, r1), D = ring(k + 1, x1, y1, z1, r1);
      this.v(A, n0, c0, F(k, y0)); this.v(C, n0, c1, F(k, y1)); this.v(B, n1, c0, F(k + 1, y0));
      if (r1 > 0) { this.v(B, n1, c0, F(k + 1, y0)); this.v(C, n0, c1, F(k, y1)); this.v(D, n1, c1, F(k + 1, y1)); }
    }
  }
  // a limb of n sides that curves: rings square to the way it goes, one after the other with no break between them, along
  // way(t) = [x, y, z], t 0 .. 1 in `steps`; r(t) thick, coloured c(t). bark: as for a tube, and its pattern runs on along it
  limb(n, way, r, c, steps, bark) {
    const P = Array.from({ length: steps + 1 }, (_, i) => way(i / steps)), rings = []; let u = null, s = P[0][1];
    P.forEach((p, i) => {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(steps, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), d = [0, 1, 2].map((k) => (b[k] - a[k]) / l);
      // the first side is square to the way it goes; each ring's is the last one's, laid square again: no twist
      if (!u) u = Math.abs(d[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0]; const g = u[0] * d[0] + u[1] * d[1] + u[2] * d[2], w = u.map((q, k) => q - g * d[k]), m = Math.hypot(...w); u = w.map((q) => q / m);
      const v = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]], t = i / steps, R = r(t); if (i) s += Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1], p[2] - P[i - 1][2]);
      rings.push(Array.from({ length: n + 1 }, (_, k) => { const q = (k / n) * Math.PI * 2, N = [0, 1, 2].map((j) => u[j] * Math.cos(q) + v[j] * Math.sin(q)); return [p.map((o, j) => o + N[j] * R), N, c(t), [(k / n) * wrapOf(bark), s, this.bark]]; }));
    });
    for (let i = 0; i < steps; i++) for (let k = 0; k < n; k++) for (const [a, b] of [[0, 0], [0, 1], [1, 0], [0, 1], [1, 1], [1, 0]]) this.v(...rings[i + a][k + b]);
  }
  // a whorl of boughs: a skirt from the trunk (height yt) out and down to its hem (height yh, radius r). The strip
  // wraps round it `rep` times; the hem's radius wanders a little so no two sides match. droop: a second ring
  // part way out, above the straight line, so the boughs arch.
  skirt(n, yt, yh, r, rep, turn, inner, outer, seed, droop = 0) {
    const rim = (k) => { const q = k % n, a = turn + (q / n) * Math.PI * 2, j = 0.88 + 0.24 * hash(q + seed * 17, 11); return { a, r: r * j, y: yh + (j - 1) * r * 0.5 }; };
    const N = (a) => [Math.cos(a) * 0.8, 0.62, Math.sin(a) * 0.8], u0 = hash(seed, 12);
    const mid = [inner[0] * 0.45 + outer[0] * 0.55, inner[1] * 0.45 + outer[1] * 0.55, inner[2] * 0.45 + outer[2] * 0.55];
    const VT = 0.004, VB = 0.488;
    for (let k = 0; k < n; k++) {
      const p = rim(k), q = rim(k + 1), um = u0 + ((k + 0.5) / n) * rep, ua = u0 + (k / n) * rep, ub = u0 + ((k + 1) / n) * rep, am = p.a + Math.PI / n;
      const top = [Math.cos(am) * 0.05, yt, Math.sin(am) * 0.05];
      const P = [Math.cos(p.a) * p.r, p.y, Math.sin(p.a) * p.r], Q = [Math.cos(p.a + (Math.PI * 2) / n) * q.r, q.y, Math.sin(p.a + (Math.PI * 2) / n) * q.r];
      const b = p.a + (Math.PI * 2) / n;
      if (!droop) { this.v(top, N(am), inner, [um, VT, 1]); this.v(Q, N(b), outer, [ub, VB, 1]); this.v(P, N(p.a), outer, [ua, VB, 1]); continue; }
      const f = 0.52, lift = droop * (yt - yh), vm = VT + (VB - VT) * f;
      const Pm = [P[0] * f, yt + (P[1] - yt) * f + lift, P[2] * f], Qm = [Q[0] * f, yt + (Q[1] - yt) * f + lift, Q[2] * f];
      this.v(top, N(am), inner, [um, VT, 1]); this.v(Qm, N(b), mid, [ub, vm, 1]); this.v(Pm, N(p.a), mid, [ua, vm, 1]);
      this.v(Pm, N(p.a), mid, [ua, vm, 1]); this.v(Qm, N(b), mid, [ub, vm, 1]); this.v(P, N(p.a), outer, [ua, VB, 1]);
      this.v(P, N(p.a), outer, [ua, VB, 1]); this.v(Qm, N(b), mid, [ub, vm, 1]); this.v(Q, N(b), outer, [ub, VB, 1]);
    }
  }
  // a tuft of needles at a limb's end: n upright cards crossing at its heart c (r across, h up), each a painted burst of
  // needles leaning a little its own way, so from any side it is a ragged round brush
  tuft(n, c, r, h, turn, inner, outer, heart, seed) {
    const U = FOL.BURST, m = 0.055 * (U[2] - U[0]), CROP = 0.125,   // (the empty sky round a brush, wider than high, isn't drawn)
      H2 = (U[3] - U[1]) / 2;
    for (let k = 0; k < n; k++) {
      const q = k + seed * 13, a = turn + ((k + 0.3 * (hash(q, 32) - 0.5)) / n) * Math.PI, w = r * (0.86 + 0.18 * hash(q, 37)), lean = (hash(q, 39) - 0.5) * 0.9, tip = (hash(q, 38) - 0.5) * 0.5;
      const ca = Math.cos(a), sa = Math.sin(a), cl = Math.cos(lean), sl = Math.sin(lean), v0 = U[1] + CROP * H2, v1 = v0 + (1 - 2 * CROP) * H2, flip = hash(q, 31) < 0.5 ? -1 : 1;
      const V = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => {
        const x = (i * cl - j * sl) * w, y = (i * sl + j * cl) * h, z = j * tip * h, p = [c[0] + ca * x - sa * z, c[1] + y, c[2] + sa * x + ca * z];
        // lit as part of the crown, and of its own round tuft
        const N = [(p[0] - heart[0]) * 0.35 + (p[0] - c[0]) * 0.6, (p[1] - heart[1]) * 0.25 + (p[1] - c[1]) * 0.6 + 0.75, (p[2] - heart[2]) * 0.35 + (p[2] - c[2]) * 0.6];
        return [p, N, j < 0 ? inner : outer, [i * flip < 0 ? U[0] + m : U[2] - m, j < 0 ? v0 : v1, 1]];
      });
      for (const k2 of [0, 1, 2, 0, 2, 3]) this.v(...V[k2]);
    }
  }
  // a whole crown (pinetop, sprucetop), y0 to y1 and r out: n upright cards crossing near its stem, lit as the round thing it is.
  // SHAPE [w0, KINK, w1, w2]: they narrow as it does, the empty corners would cost a phone as much as the needles. part, from:
  // its part of the texture, and how far up that the cards start (a tree's top only). They stand a little beside the stem at
  // the foot and meet at the tip: a tree has one top shoot, not one for each card
  crown(n, y0, y1, r, turn, inner, outer, seed, part, [w0, KINK, w1, TIP], from = 0) {
    const U = part, m = 0.004, v0 = U[1] + m, v1 = U[3] - m, um = (U[0] + U[2]) / 2, uw = (U[2] - U[0]) / 2 - m, past = from >= KINK, low = past ? w1 + (TIP - w1) * (from - KINK) / (1 - KINK) : w0 + (w1 - w0) * from / KINK;
    for (let k = 0; k < n; k++) {
      const a = turn + (k / n) * Math.PI, ca = Math.cos(a), sa = Math.sin(a), off = (hash(seed + k, 71) - 0.5) * 0.16 * r, flip = k % 2 ? -1 : 1;
      const V = [[-low, from], [low, from], ...(past ? [] : [[w1, KINK], [-w1, KINK]]), [TIP, 1], [-TIP, 1]].map(([i, j]) => { const s = i * r; const o = off * (1 - j); return [[ca * s - sa * o, y0 + (y1 - y0) * j, sa * s + ca * o], [ca * i * 0.8, 0.45 + j * 0.6, sa * i * 0.8], mixc(inner, outer, j), [um + uw * i * flip, v0 + (v1 - v0) * j, 1]]; });
      for (const q of past ? [0, 1, 2, 0, 2, 3] : [0, 1, 2, 0, 2, 3, 3, 2, 4, 3, 4, 5]) this.v(...V[q]);
    }
  }
  // a leaf card: a square of side s centred at c facing d (unit), spun by `spin`; lit as part of the crown round
  // `heart` (not as a flat sheet). part: its part of the texture. color(p) -> rgb
  card(c, d, s, spin, part, heart, color, squash = 1) {
    let ux = d[2], uy = 0, uz = -d[0]; let l = Math.hypot(ux, uz); if (l < 1e-3) { ux = 1; uz = 0; l = 1; } ux /= l; uz /= l;
    const wx = d[1] * uz - d[2] * uy, wy = d[2] * ux - d[0] * uz, wz = d[0] * uy - d[1] * ux, cs = Math.cos(spin), sn = Math.sin(spin), h = s / 2, m = 0.004;
    const V = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
      const p = a * cs - b * sn, q = a * sn + b * cs, x = c[0] + (ux * p + wx * q) * h, y = c[1] + (uy * p + wy * q) * h, z = c[2] + (uz * p + wz * q) * h;
      return { p: [x, y, z], n: [x - heart[0], (y - heart[1]) * squash + s * 0.12, z - heart[2]], f: [a < 0 ? part[0] + m : part[2] - m, b < 0 ? part[1] + m : part[3] - m, 1] };
    });
    for (const k of [0, 1, 2, 0, 2, 3]) this.v(V[k].p, V[k].n, color(V[k].p), V[k].f);
  }
  geometry() {
    const g = new THREE.BufferGeometry(), at = (n, a, k) => g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(a), k));
    at('position', this.pos, 3); at('normal', this.nor, 3); at('color', this.col, 3); at('aFol', this.fol, 3);
    g.computeBoundingSphere();
    return g;
  }
}

const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const golden = Math.PI * (3 - Math.sqrt(5));

// a trunk h m tall, r0 -> r1; with enough sides to show it, flared at the roots
export const FLARE = 1.75;
function trunk(L, n, r0, h, r1, dark, light) {
  if (!n) return;
  if (n < 5) { L.tube(n, 0, 0, 0, r0, 0, h, 0, r1, dark, light, 0, r0); return; }
  L.tube(n, 0, -0.1, 0, r0 * FLARE, 0, 0.55, 0, r0, dark, dark, 0, r0); L.tube(n, 0, 0.55, 0, r0, 0, h, 0, r1, dark, light, 0, r0);
}

// a trunk's bark: how the shader knows it, and its colour at the foot and some way up. sort: 'spruce', 'pine' or a broadleaf (KINDS)
export function barkOf(sort) {
  if (sort === 'spruce' || sort === 'pine') { const [a, b] = sort === 'pine' ? ['#6c5649', '#80654f'] : ['#5e4d3e', '#85705c'], f = lin(a); return { id: sort === 'pine' ? -6 : -1, foot: f, up: mixc(f, lin(b), 0.12) }; }
  const K = KINDS[sort], [bark, dark] = K.PAINT.map(lin); return { id: K.BARK, foot: mixc(dark, bark, 0.25), up: mixc(dark, bark, 0.4) };
}

// whorls, sides per whorl, arching boughs on the lowest `droop` whorls. whole: so many cards of the painted crown, from `from` of
// the way up it, take the place of the whorls there; stacked whorls against the sky look like paper cones
export function spruce(whorls, sides, droop, trunkSides = 4, core = 5, whole = 0, from = 0) {
  const L = new Leaves(), { BASE, TOP, R } = SPRUCE, H = TOP - BASE;
  const bark = lin('#85705c'), barkDark = lin('#5e4d3e'), heart = lin('#40362b'), inner = lin('#1f2f22'), outer = lin('#52664a');
  // the trunk goes on to the top, darker as it goes: close to the camera the boughs fold away, and what stood there was a post sawn off flat
  trunk(L, trunkSides, SPRUCE.TRUNK, TOP - 0.9, 0.02, barkDark, mixc(bark, heart, 0.7));
  // its dark heart, whose foot is seen from under the tree as the trunk going on up. It knows its place round the trunk (its last number says plain):
  // where the boughs have folded away before the camera it is trunk, bark and all (src/world.js treeMaterial)
  if (core) { L.bark = 0; L.tube(core, 0, BASE + 1.1, 0, R * 0.2, 0, TOP - 0.9, 0, 0, heart, inner, 0.4, SPRUCE.TRUNK); L.bark = -1; }
  if (whole) L.crown(whole, BASE - 0.75, TOP, R * 1.1, 0.5, mixc(inner, outer, 0.6), outer, 5, FOL.BURST, SPRUCETOP.SHAPE, from);
  for (let i = 0; i < whorls && (!whole || i / whorls < from + 0.12); i++) {
    const t = i / whorls, y = BASE + H * t * (0.97 - 0.02 * t), r = Math.max(0.42, spruceRadius(y)) * (0.93 + 0.14 * hash(i, 13)), h = r * 0.62 + (H / whorls) * 0.75;
    const lift = 0.8 + 0.3 * t;                                         // the crown lightens toward the top
    L.skirt(Math.max(4, t > 0.7 ? sides - 2 : sides), Math.min(TOP, y + h), y, r, t > 0.6 ? 1 : 2, i * golden, inner.map((v) => v * lift), outer.map((v) => v * lift), i, i < droop ? 0.16 : 0);
  }
  return L.geometry();
}

// tufts, cards in each, how many have their limb drawn, size: of the tufts (fewer: bigger)
// whole: so many cards of the whole crown painted on one, for a tree further off (with a few tufts round it, or none)
export function pine(tufts, cards, limbs, size = 1, trunkSides = 4, whole = 0) {
  const L = new Leaves(-6), { BASE, TOP } = PINE, H = TOP - BASE, heart = [0, BASE + H * 0.35, 0];
  const bark = lin('#a78b75'), barkDark = lin('#6c5649'), inner = lin('#33452b'), outer = lin('#61764a');
  // (in the shade of its own crown the trunk goes dark: lit to its end it looks sawn off there)
  const shade = lin('#2e2a20'), under = lin('#80654f'), into = BASE + H * 0.08, up = BASE + H * 0.45, rAt = PINE.TRUNK + (0.13 - PINE.TRUNK) * into / up;
  trunk(L, trunkSides, PINE.TRUNK, into, rAt, barkDark, under); if (trunkSides) L.tube(Math.min(trunkSides, 4), 0, into, 0, rAt, 0, up, 0, 0.13, under, shade, 0, PINE.TRUNK);
  if (trunkSides) L.tube(3, 0, BASE + H * 0.45, 0, 0.13, 0, TOP - 0.7, 0, 0, shade, shade, 0.3, PINE.TRUNK);
  if (whole) L.crown(whole, BASE - 0.55, TOP, PINE.R * 1.12, 0.4, inner.map((v) => v * 0.85), outer.map((v) => v * 1.1), 3, FOL.PINE, [1, PINETOP.KINK, 1, PINETOP.TIP]);
  for (let i = 0; i < tufts; i++) {
    // the last one is the tip, the others spiral up, every third close to the trunk; flat clouds of needles, wider than high
    const last = i === tufts - 1 && (!whole || limbs > 0), t = (i + 0.35) / tufts, r = (0.68 + 0.4 * hash(i, 33)) * size * (last ? 0.8 : 1.1 - 0.35 * t), h = r * (last ? 0.95 : 0.64 + 0.24 * hash(i, 45));
    const y = last ? TOP - h * 1.35 : BASE + 0.35 + (H - 1.7) * t + (hash(i, 34) - 0.5) * 0.7, out = last ? 0 : Math.max(0.12, pineRadius(y) - r * 0.72) * (i % 3 === 2 ? 0.3 : 0.7 + 0.45 * hash(i, 46)), a = i * golden + hash(i, 35) * 0.5;
    const c = [Math.cos(a) * out, y, Math.sin(a) * out], lift = 0.78 + 0.34 * t + (hash(i, 36) - 0.5) * 0.16;
    if (i < limbs) L.tube(3, 0, y - 0.5 - out * 0.22, 0, 0.065, c[0] * 0.9, y - h * 0.5, c[2] * 0.9, 0.025, barkDark, barkDark, a, 0.065);
    L.tuft(cards, c, r, h, a, inner.map((v) => v * lift), outer.map((v) => v * lift), heart, i);
  }
  return L.geometry();
}
// Which conifer grows in this park, for what only knows "conifer": the crown the camera and the shadows go by
// desert: it is so dry here that every tree is a juniper (JUNIPER.ONLY)
export const CONIFER = { pine: false, desert: false, broad: 'maple' };   // broad: the leafy trees' kind (src/kin.js)

// The broadleaf (alder, maple, cottonwood), scale 1: a trunk forking into limbs, each holding up its own mass of
// leaves, so the crown is lumpy and a little lopsided like a real one. LOBES: [x, y, z, radius]; C, R: the ellipsoid
// round them all (the outline that the shadows, labels and lighting use).
export const LEAFY = {
  C: [0, 6.2, 0], R: [2.35, 2.45, 2.35], CARD: 1.5,
  LOBES: [[0.1, 7.6, -0.1, 1.05], [1.15, 6.35, 0.35, 1.1], [-0.95, 6.6, 0.75, 1.0], [-0.35, 6.1, -1.2, 1.1], [0.35, 5.0, 1.2, 0.95], [-1.25, 4.9, -0.2, 0.9], [0.95, 4.95, -0.85, 0.85]],
  FEW: [[0.1, 7.3, 0, 1.35], [1.0, 5.7, 0.55, 1.45], [-0.95, 5.8, -0.4, 1.45]],   // a little way off: fewer, bigger, over the same outline
  // where it forks: the trunk's radius at the foot and at height Y, and [lobe, height it leaves the trunk] of each limb
  FORK: { Y: 2.9, R: [0.165, 0.105], LIMBS: [[5, 2.75], [4, 3.05], [1, 3.4], [3, 3.75], [2, 4.05]] },
  ONE: [0, 6.1, 0, 2.2], BARK: -5, PAINT: ['#a09585', '#75695b', '#2a3627', '#506547', '#71845f'],   // bark at the crown and at the foot, leaves deep inside, outside, on top (greyer than they come out: a warm sun and the light through the leaves turn them yellow)
};
// The others that grow in some places (src/kin.js), built the same way
// aspen: one thin stem, white with black eyes, dead straight to the top, and a small crown on its upper half
export const ASPENS = { ...LEAFY, C: [0, 6.75, 0], R: [1.75, 2.75, 1.75], CARD: 1.2, BARK: -2, PAINT: ['#d2cfc2', '#c6c3b6', '#313d26', '#627745', '#87985a'],
  LOBES: [[0.05, 8.55, 0, 0.75], [0.5, 7.6, 0.25, 0.85], [-0.5, 7.45, -0.2, 0.85], [0.1, 6.75, -0.6, 0.9], [0.55, 6.05, 0.4, 0.85], [-0.6, 5.95, 0.35, 0.85], [0.1, 5.05, -0.15, 0.75]],
  FEW: [[0.05, 8.1, 0, 1.05], [0.42, 6.7, 0.25, 1.15], [-0.42, 6.0, -0.25, 1.15]], ONE: [0, 6.7, 0, 1.75],
  FORK: { Y: 4.7, R: [0.115, 0.08], LIMBS: [[6, 4.4], [5, 5.0], [4, 5.3], [3, 5.9]] } };
// gum: a tall smooth trunk, forking high into long limbs, each with its own clump of leaves and sky between them
export const GUMS = { ...LEAFY, C: [0, 7.25, 0], R: [2.55, 2.2, 2.55], CARD: 1.35, BARK: -4, PAINT: ['#c9bca6', '#a08c76', '#29342b', '#4c6250', '#6a7e69'],   // (blue-green: a low sun turned them to autumn)
  LOBES: [[0.25, 8.6, 0.05, 0.9], [1.45, 7.75, 0.5, 0.95], [-1.3, 8.0, 0.65, 0.9], [-0.55, 7.35, -1.45, 0.95], [0.75, 6.4, 1.45, 0.75], [-1.7, 6.6, -0.45, 0.75], [1.2, 6.75, -1.1, 0.8]],
  FEW: [[0.2, 8.3, 0, 1.2], [1.2, 7.0, 0.5, 1.25], [-1.1, 7.1, -0.45, 1.3]], ONE: [0, 7.2, 0, 2.1],
  FORK: { Y: 4.0, R: [0.18, 0.12], LIMBS: [[5, 3.75], [4, 4.1], [6, 4.5], [3, 4.8], [1, 5.2], [2, 5.6]] } };
export const BIRCHES = { ...LEAFY, BARK: -3 };
export const KINDS = { maple: LEAFY, birch: BIRCHES, aspen: ASPENS, gum: GUMS };
export const KIN_U = { uBirch: { value: 0 } };
// is the tree at (x, z) one of the birches, where a share of the trees are? The vertex shader asks the same (no sine: of big numbers it is noise on a phone's GPU)
export const BIRCH_DRAW = { PER_M: [0.1031, 0.1173], MIX: [17.3, 29.7, 31] };
export const isBirch = (x, z, share) => { const fr = (v) => v - Math.floor(v), u = fr(x * BIRCH_DRAW.PER_M[0]), v = fr(z * BIRCH_DRAW.PER_M[1]); return fr(u * BIRCH_DRAW.MIX[0] + v * BIRCH_DRAW.MIX[1] + u * v * BIRCH_DRAW.MIX[2]) < share; };
export function sphereDirs(n) {
  const out = [];
  for (let i = 0; i < n; i++) { const y = n < 2 ? 0.6 : 0.95 - (i / (n - 1)) * 1.6, r = Math.sqrt(1 - y * y), a = i * golden; out.push([Math.cos(a) * r, y, Math.sin(a) * r]); }
  return out;
}
// cards: leaf sprays per lobe (0: solid lumps, the far version); lobes: how many of them; size: the sprays' size
export const AFAR = { STEM: 0.45, UNDER: 0.62, FOOT: 0.1 };   // half a far tree's stem at its foot (m), how wide it is in the middle of the crown (of that), and how high over the ground the farthest ones end
export function leafyTree(cards, { lobes = LEAFY.LOBES.length, size = 1, trunkSides = 4, limbs = true, kind = 'maple' } = {}) {
  const K = KINDS[kind], L = new Leaves(K.BARK), { C, R } = K, [bark, barkDark, deep, leaf, top] = K.PAINT.map(lin);
  const tint = (p, k) => { const up = (p[1] - C[1]) / R[1]; return mixc(deep, up > 0 ? mixc(leaf, top, Math.min(1, up)) : leaf, clamp01(k)); };
  // its limbs go dark into the crown's own shade (white bark less so): lit to their ends, a wood a little way off is a row of bare forks
  const fair = K.BARK < -1 && K.BARK > -5, shade = mixc(deep.map((v) => v * 0.8), bark, fair ? 0.22 : 0.08), under = mixc(shade, bark, fair ? 0.6 : 0.42);
  // the trunk narrows all the way up into the top lobe; limbs leave it one above the other, out first and then up
  if (limbs) {
    const F = K.FORK, [tx, ty, tz] = K.LOBES[0];
    trunk(L, trunkSides, F.R[0], F.Y, F.R[1], mixc(barkDark, bark, 0.4), under);
    L.tube(trunkSides, 0, F.Y, 0, F.R[1], tx, ty - 0.2, tz, 0.03, under, shade, 0, F.R[0]);
    for (const [i, y0] of F.LIMBS) {
      // out first and then up, in a bow, a little to one side; and half way along a bough leaves it for the other
      const [x, y, z] = K.LOBES[i], r = Math.min(0.62 * F.R[1], 0.8 * (y0 < F.Y ? F.R[1] : F.R[1] + (0.03 - F.R[1]) * (y0 - F.Y) / (ty - 0.2 - F.Y))), lean = clamp01((y0 - 0.12 - F.Y) / (ty - 0.2 - F.Y)), side = hash(i, 61) < 0.5 ? -1 : 1, off = side * (0.1 + 0.12 * hash(i, 62)), tone = (t) => mixc(under, shade, t < 0.5 ? 0.8 * t : 0.4 + 1.2 * (t - 0.5));
      const way = (t) => { const a = 2 * t * (1 - t), b = t * t, w = Math.sin(t * Math.PI) * off + Math.sin(t * Math.PI * 2) * 0.05 * side; return [tx * lean * (1 - t) * (1 - t) + x * (0.66 * a + 0.85 * b) - z * w, (y0 - 0.12) * (1 - t) * (1 - t) + (y0 + (y - y0) * 0.36) * a + (y + 0.1) * b, tz * lean * (1 - t) * (1 - t) + z * (0.66 * a + 0.85 * b) + x * w]; };
      L.limb(4, way, (t) => r * (1 - t) ** 0.7 * 0.8 + 0.2 * r * (1 - t) + 0.014 * t, tone, 4, r);
      const f = 0.42 + 0.2 * hash(i, 63), p = way(f), g = [C[0] + (p[0] * 1.5 + z * side * 0.75 - C[0]) * 0.8, p[1] + 0.75 + 0.5 * hash(i, 64), C[2] + (p[2] * 1.5 - x * side * 0.75 - C[2]) * 0.8], thick = (r * (1 - f) ** 0.7) * 0.62;
      const far = (l) => Math.hypot(g[0] - l[0], g[1] - l[1], g[2] - l[2]), into = K.LOBES.reduce((a, l) => (far(l) - l[3] < far(a) - a[3] ? l : a)), pull = Math.min(1, 0.7 * into[3] / far(into)), e = [0, 1, 2].map((k) => into[k] + (g[k] - into[k]) * pull);   // (its end, in the leaves nearest to there)
      L.limb(3, (t) => [p[0] + (e[0] - p[0]) * t, p[1] + (e[1] - p[1]) * (0.55 * t + 0.45 * t * t), p[2] + (e[2] - p[2]) * t], (t) => thick * (1 - t) + 0.008, (t) => tone(f + (1 - f) * t), 2, r);
    }
  } else if (lobes > 1 && trunkSides) {
    // a little way off it forks as well, three limbs into its three lobes, each a plain spike: a bare pole under a crown looks like a lollipop
    const F = K.FORK; trunk(L, trunkSides, F.R[0], F.Y, F.R[1], mixc(barkDark, bark, 0.4), under);
    K.FEW.forEach(([x, y, z], i) => L.tube(3, 0, F.Y - 0.25 + (i === 0 ? 0 : 0.15 * i), 0, F.R[1] * (i ? 0.72 : 0.95), x * 0.8, y + 0.2, z * 0.8, 0, under, shade, i, F.R[0]));
    // and a spray hangs low round each, so the leaves end raggedly, not all at one height
    K.FEW.forEach(([x, y, z, r], i) => { const h = hash(i, 51), f = 0.5 + 0.25 * h, a = i * golden + 0.6, c = [x * f + Math.cos(a) * 0.45, y - r * (i ? 0.95 : 1.9), z * f + Math.sin(a) * 0.45]; if (cards) L.card(c, [Math.cos(a), 0.35, Math.sin(a)], K.CARD * size * 0.8, h * 6.28, FOL.LEAF, C, (p) => tint(p, 0.45)); });
  } else if (trunkSides) trunk(L, trunkSides, K.FORK.R[0], 5.6, 0.07, barkDark, bark);
  // farther off still a stem as thick as it is would be less than a pixel wide, and a tree by itself on a hillside a balloon over it: a stout one, that widens into the shade under its crown
  else if (cards) L.tube(3, 0, -0.1, 0, AFAR.STEM, 0, K.ONE[1] - 0.4, 0, K.ONE[3] * AFAR.UNDER, mixc(barkDark, deep, 0.5), deep);
  // few lobes: bigger ones, over the same outline
  const list = lobes >= K.LOBES.length ? K.LOBES : lobes > 1 ? K.FEW : [K.ONE];
  list.forEach(([lx, ly, lz, lr], q) => {
    // far away: an eight-faced lump, drawn in below down to the ground
    const hr = lr, X = [[1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1]], at = (d) => (d[1] < 0 ? [0, AFAR.FOOT, 0] : [lx + d[0] * hr, ly + d[1] * hr, lz + d[2] * hr]), tone = 0.86 + 0.28 * hash(q, 29);
    if (!cards) for (let k = 0; k < 4; k++) for (const s of [1, -1]) for (const d of s > 0 ? [[0, 1, 0], X[(k + 1) % 4], X[k]] : [[0, -1, 0], X[k], X[(k + 1) % 4]]) L.v(at(d), d, tint(at(d), 0.75), [0, 0, 0]);
    if (cards) sphereDirs(cards).forEach(([dx, dy, dz], i) => {
      // every third one deep inside and dark: what shows through the gaps
      const j = i + q * 20, h = hash(j, 14), h2 = hash(j, 15), h3 = hash(j, 16), at = i % 3 === 1 ? 0.2 : 0.62 + 0.4 * h;
      // turned off square to the lobe, so its outline is ragged and no card shows its edge as a line
      const tx = dx + (h2 - 0.5) * 1.1, ty = dy + (h3 - 0.5) * 0.8 + 0.15, tz = dz + (h - 0.5) * 1.1, l = Math.hypot(tx, ty, tz) || 1;
      const c = [lx + dx * lr * at, ly + dy * lr * at, lz + dz * lr * at];
      // lit half as its own lump, half as the whole crown
      L.card(c, [tx / l, ty / l, tz / l], K.CARD * size * (0.8 + h2 * 0.4), h3 * 6.28, FOL.LEAF, [(lx + C[0]) / 2, (ly + C[1] - 0.8) / 2, (lz + C[2]) / 2], (p) => tint(p, (0.4 + 0.45 * (dy * 0.5 + 0.5)) * (0.35 + 0.8 * at)).map((v) => v * tone));
    });
  });
  return L.geometry();
}

// A juniper: the broadleaf tree at SIZE, sunk (SINK, of its scale) until its crown sits on the ground, so it is a low round
// evergreen of 3 to 5 m. TINT: its duller, greyer green against the broadleaf's
// Where the climate leaves room for nothing else (ONLY: juniperShare) the broadleaf's place is taken by a tree of its own, built round the same
// outline: several grey twisted stems that lean apart from one foot, and dense plumes in lumps down to the ground, taller than wide. FOOT: where the ground is on it
export const JUNIPER = {
  SIZE: 0.72, SINK: 3.6, TINT: [1.25, 1.12, 0.87], ONLY: 0.97, FOOT: 3.6,
  LOBES: [[0.05, 7.75, 0, 0.8], [0.55, 6.85, 0.35, 0.95], [-0.6, 6.75, 0.1, 0.95], [0, 6.3, -0.75, 0.95], [1.15, 5.5, -0.3, 1], [-1.15, 5.45, -0.35, 1], [0.3, 5.3, 1.15, 1], [-0.85, 4.4, 1.0, 0.85], [0.6, 4.35, -1.25, 0.85], [1.45, 4.35, 0.75, 0.8]],
  FEW: [[0, 7.1, 0, 1.3], [0.85, 5.3, 0.5, 1.5], [-0.85, 5.35, -0.45, 1.5]],
  STEMS: [[0.55, 5.6, 0.2, 1], [-0.6, 5.7, 0.15, 2], [0, 5.3, -0.55, 3], [0.15, 6.2, 0.05, 0]],   // [x, y, z at the elbow, the lobe it ends in]
};
// cards, lobes, size as leafyTree
export function juniperTree(cards, { lobes = JUNIPER.LOBES.length, size = 1, stems = 4, sides = 4 } = {}) {
  const L = new Leaves(-5), { FOOT, STEMS, SIZE } = JUNIPER, { C, R } = LEAFY, T = JUNIPER.TINT, un = (hex) => lin(hex).map((v, i) => v / T[i]);   // (the tint is for the broadleaf's green)
  const bark = un('#a39a8d'), barkDark = un('#6d6358'), deep = un('#363c2c'), leaf = un('#767b5b'), top = un('#a6a581');
  const list = lobes >= JUNIPER.LOBES.length ? JUNIPER.LOBES : lobes > 1 ? JUNIPER.FEW : [[0, 6.1, 0, 2.2]];
  if (stems) L.tube(3, 0, 0, 0, 0.17, 0, FOOT, 0, 0.15, barkDark, barkDark, 0, 0.2);   // (under the ground, but for the odd one that stands as tall as a broadleaf)
  STEMS.slice(0, stems).forEach(([x, y, z, to], i) => {
    const [lx, ly, lz] = list[to % list.length], r = 0.13 - i * 0.012;
    L.tube(sides, x * 0.12, FOOT - 0.5, z * 0.12, r, x, y, z, r * 0.62, barkDark, bark, i, 0.2); L.tube(3, x, y, z, r * 0.62, lx * 0.9, ly + 0.25, lz * 0.9, 0, bark, bark, i, 0.2);
  });
  const tint = (p, k) => { const up = clamp01((p[1] - 4.4) / 4); return mixc(deep, mixc(leaf, top, up * up), clamp01(k)); };
  list.forEach(([lx, ly, lz, lr], q) => sphereDirs(cards).forEach(([dx, dy, dz], i) => {
    const j = i + q * 20, h = hash(j, 14), h2 = hash(j, 15), h3 = hash(j, 16), at = i % 3 === 1 ? 0.2 : 0.55 + 0.42 * h, tone = 0.84 + 0.32 * hash(q, 29);
    const tx = dx + (h2 - 0.5) * 1.1, ty = dy + (h3 - 0.5) * 0.8 + 0.1, tz = dz + (h - 0.5) * 1.1, l = Math.hypot(tx, ty, tz) || 1;
    L.card([lx + dx * lr * at, ly + dy * lr * at * 1.12, lz + dz * lr * at], [tx / l, ty / l, tz / l], LEAFY.CARD * 0.92 * size * (0.8 + h2 * 0.4), h3 * 6.28, FOL.LEAF, [(lx + C[0]) / 2, (ly + C[1] - 0.8) / 2, (lz + C[2]) / 2],
      (p) => tint(p, (0.3 + 0.5 * (dy * 0.5 + 0.5)) * (0.35 + 0.85 * at)).map((v) => v * tone));
  }));
  return L.geometry();
}

// is (x, y, z), from the foot of a tree of scale 1, inside its drawn crown? Either kind's (a cell of the world's
// tree grid doesn't say which): the spruce's cone with its ragged tips (or the park's pines), or the broadleaf's round crown.
export const CROWN_PAD = { spruce: 1.18, leafy: 0.45 };
export function inCrown(x, y, z) {
  const e2 = x * x + z * z, r = (CONIFER.pine ? pineRadius(y) : spruceRadius(y)) * CROWN_PAD.spruce, { C, R } = LEAFY, p = CROWN_PAD.leafy;
  return e2 < r * r || e2 / (R[0] + p) ** 2 + ((y - C[1]) / (R[1] + p)) ** 2 < 1;
}

// A shrub (huckleberry, salal, alder), about 1 m at scale 1, in three tiers of leaf sprays: a skirt that stands on the ground
// all the way round, shoulders over it, and a loose top. No two sprays alike, so it reads as a bush and not a clipped ball;
// without the skirt a small one was an umbrella over bare earth. A tier: [cards, height, how far out, how far they look up, size]
export const SHRUB_TIERS = [[5, 0.27, 0.32, 0.4, 0.74], [4, 0.42, 0.38, 0.8, 0.66], [3, 0.54, 0.2, 1.1, 0.6]];
// its shoots: [which way, how far out and how high the tip is, size of the sprig on it]
export const SHRUB_SHOOTS = [[0.4, 0.38, 0.74, 0.34], [1.9, 0.58, 0.56, 0.34], [3.2, 0.2, 0.79, 0.32], [4.3, 0.54, 0.66, 0.36], [5.5, 0.52, 0.44, 0.32]];
export function shrubGeometry() {
  const L = new Leaves(), deep = lin('#1f2b19'), leaf = lin('#4a5f37'), lit = lin('#738354'), heart = [0, 0.05, 0];
  const tint = (p) => mixc(deep, mixc(leaf, lit, clamp01(Math.min(p[1] - 0.4, 0.3) * 1.1)), clamp01(0.1 + p[1] * 1.2 + Math.hypot(p[0], p[2]) * 0.12));
  let i = 0;
  SHRUB_TIERS.forEach(([n, y, r, up, s], t) => {
    for (let k = 0; k < n; k++, i++) {
      const h = hash(i, 17), h2 = hash(i, 18), h3 = hash(i, 20), a = ((k + 0.5 * h) / n) * Math.PI * 2 + t * golden, u = up * (0.7 + 0.6 * h3), l = Math.hypot(1, u), out = r * (t ? 0.6 + 0.8 * h2 : 0.85 + 0.3 * h2);
      L.card([Math.cos(a) * out, y + (h - 0.5) * (t ? 0.2 : 0.05), Math.sin(a) * out], [Math.cos(a) / l, u / l, Math.sin(a) / l], s * (0.88 + 0.3 * h2), h3 * 6.28, FOL.LEAF, heart, tint, 0.8);
    }
  });
  // shoots that stand out of it, each bending its own way: a bare stem to a sprig at its tip, so the outline is a shrub's and not a ball's
  const wood = lin('#4b3f31'), twig = lin('#6b5a44');
  SHRUB_SHOOTS.forEach(([a, r, y, s], k) => {
    const ca = Math.cos(a), sa = Math.sin(a), x = ca * r, z = sa * r, h = hash(k, 23); L.tube(3, ca * 0.05, -0.06, sa * 0.05, 0.011, x * 0.45, y * 0.62, z * 0.45, 0.008, wood, twig, k); L.tube(3, x * 0.45, y * 0.62, z * 0.45, 0.008, x, y, z, 0, twig, twig, k);
    for (const [q, w] of [[0.97, s], [0.74, s * 0.8]]) { const u = (1 - h) * 0.9 + 0.2, l = Math.hypot(1, u), b = a + (q < 0.9 ? 1.9 : -0.6); L.card([x * q, y * q, z * q], [Math.cos(b) / l, u / l, Math.sin(b) / l], w, (h + q) * 6.28, FOL.LEAF, heart, tint, 0.8); }
  });
  return L.geometry();
}

// The same shape with every corner that several triangles meet at worked out once: undergrowth is hundreds of small plants,
// and each corner looks up its shade.
export function shared(g) {
  if (g.index) return g;
  const at = Object.entries(g.attributes), seen = new Map(), keep = [], idx = [];
  for (let i = 0; i < g.attributes.position.count; i++) {
    const key = at.map(([, a]) => a.array.subarray(i * a.itemSize, (i + 1) * a.itemSize).join()).join(';'); let k = seen.get(key);
    if (k === undefined) { seen.set(key, k = keep.length); keep.push(i); } idx.push(k);
  }
  for (const [name, a] of at) { const out = new Float32Array(keep.length * a.itemSize); keep.forEach((i, k) => out.set(a.array.subarray(i * a.itemSize, (i + 1) * a.itemSize), k * a.itemSize)); g.setAttribute(name, new THREE.BufferAttribute(out, a.itemSize)); }
  g.setIndex(idx); return g;
}

// A sprig of the forest's low carpet (bilberry, clover, seedlings), ankle high: a few leaf sprays crossing at one foot and
// leaning back a little, each its own way, so it is a full tuft from every side and its foot is in the ground.
export const SPRIG = { CARDS: 3, SIZE: 0.47, HIGH: 0.085, OUT: 0.09, UP: 0.55 };
export function sprigGeometry() {
  const L = new Leaves(), deep = lin('#1c2816'), lit = lin('#5f784a'), tint = (p) => mixc(deep, lit, clamp01((p[1] + 0.04) * 2.9));
  for (let i = 0; i < SPRIG.CARDS; i++) {
    const h = hash(i, 41), a = ((i + 0.3 * h) / SPRIG.CARDS) * Math.PI * 2, up = SPRIG.UP * (0.7 + 0.6 * h), l = Math.hypot(1, up);
    L.card([Math.cos(a) * SPRIG.OUT, SPRIG.HIGH * (0.9 + 0.2 * h), Math.sin(a) * SPRIG.OUT], [Math.cos(a) / l, up / l, Math.sin(a) / l], SPRIG.SIZE * (0.85 + 0.3 * h), hash(i, 42) * 6.28, FOL.LEAF, [0, -0.2, 0], tint, 1);
  }
  return shared(L.geometry());
}

// A sword fern: fronds arching up and out from a crown and drooping at the tips, unit size.
export const FERN = { FRONDS: 9, SEG: 3, LEN: 0.86, RISE: 0.42, WIDTH: 0.15 };
export function fernGeometry() {
  const L = new Leaves(), base = lin('#33471f'), tip = lin('#6f8a45'), m = 0.004, U = FOL.FERN;
  for (let f = 0; f < FERN.FRONDS; f++) {
    const a = f * golden + 0.4, ca = Math.cos(a), sa = Math.sin(a), len = FERN.LEN * (0.72 + 0.32 * hash(f, 21)), rise = FERN.RISE * (0.75 + 0.6 * hash(f, 22));
    const flip = f % 2, u0 = flip ? U[2] - m : U[0] + m, u1 = flip ? U[0] + m : U[2] - m;   // (every other one mirrored)
    const at = (t) => [ca * len * t, rise * Math.sin(Math.PI * 0.66 * t) * (1.15 - 0.45 * t), sa * len * t];
    const row = (k) => { const t = k / FERN.SEG, p = at(t), v = U[1] + m + (U[3] - U[1] - 2 * m) * t, c = mixc(base, tip, t);
      return [-1, 1].map((s) => ({ p: [p[0] - sa * FERN.WIDTH * s, p[1] - 0.03, p[2] + ca * FERN.WIDTH * s], n: [-sa * s * 0.3 + ca * 0.2, 1, ca * s * 0.3 + sa * 0.2], c, f: [s < 0 ? u0 : u1, v, 1] })); };
    for (let k = 0; k < FERN.SEG; k++) { const [A, B] = row(k), [C, D] = row(k + 1); for (const q of [A, B, C, B, D, C]) L.v(q.p, q.n, q.c, q.f); }
  }
  return L.geometry();
}

// A tree fern (Tasmania's gullies, New Zealand's forests), scale 1: a shaggy brown trunk as tall as TALL (m) under a wheel of long fronds
// that arch out and down, the youngest still standing up in its middle, and a skirt of last year's dead ones hanging below
export const TREE_FERN = { TALL: 2.3, TRUNK: 0.13, FRONDS: 17, SEG: 4, LEN: 2.6, WIDTH: 0.4, YOUNG: 3, DEAD: 7, SUNK: 0.35, HEAD: 0.13, LOW: 0.42 };
// far: the same from a way off, a quarter of the triangles: half the fronds, wider, in two pieces each
export function treeFernGeometry(far = false) {
  const T = far ? { ...TREE_FERN, FRONDS: 9, SEG: 2, WIDTH: TREE_FERN.WIDTH * 1.45, YOUNG: 0, DEAD: 1 } : TREE_FERN, L = new Leaves(), base = lin('#32491f'), tip = lin('#6b8743'), dry = [lin('#4a3826'), lin('#806444')], m = 0.004, U = FOL.FERN;
  // (its head: thick with the stubs of old fronds, in the shade of the new ones, and round on top: cut off flat it is a post with leaves stuck on)
  const neck = T.TALL - 0.75, head = T.TALL - T.HEAD, dim = lin('#2c2317'), heart = lin('#2a3418'), wide0 = T.TRUNK * 1.3;
  if (far) L.tube(3, 0, -T.SUNK, 0, T.TRUNK * 1.3, 0, head, 0, T.TRUNK * 1.15, lin('#6a5540'), dim, 0, 0.16), L.tube(3, 0, head, 0, T.TRUNK * 1.15, 0, T.TALL, 0, 0, dim, heart, 0, 0.16);
  else L.tube(5, 0, -T.SUNK, 0, T.TRUNK * 1.5, 0, 0.7, 0, T.TRUNK, lin('#5b4836'), lin('#7a6248'), 0, 0.16), L.tube(5, 0, 0.7, 0, T.TRUNK, 0, neck, 0, T.TRUNK * 1.05, lin('#7a6248'), lin('#5e4a34'), 0, 0.16), L.tube(5, 0, neck, 0, T.TRUNK * 1.05, 0, head, 0, wide0, lin('#5e4a34'), dim, 0, 0.16), L.tube(5, 0, head, 0, wide0, 0, T.TALL, 0, 0, dim, heart, 0, 0.16);
  const N = T.FRONDS + T.YOUNG + T.DEAD;
  for (let f = 0; f < N; f++) {
    const young = f >= T.FRONDS && f < T.FRONDS + T.YOUNG, dead = f >= T.FRONDS + T.YOUNG, a = f * golden, ca = Math.cos(a), sa = Math.sin(a), h = hash(f, 121), h2 = hash(f, 122);
    const len = T.LEN * (young ? 0.45 : dead ? 0.55 : 0.82 + 0.3 * h), up = young ? 1.25 : dead ? -0.7 : 0.5 + 0.6 * h2, fall = young ? 0.5 : dead ? 0.8 : 1.35 + 0.35 * h, wide = T.WIDTH * (young ? 0.6 : dead ? 0.55 : 1), SEG = young || dead ? 2 : T.SEG;
    // along a curve that leaves the crown at angle up and turns down by fall on its way
    const at = (t) => { let x = 0.05, y = T.TALL - (dead ? 0.3 : young ? 0.1 : T.LOW);   // (out of the sides of its head: a frond is a bare stalk at first)
      const n = 12; for (let i = 0; i < n * t - 1e-6; i++) { const e = up - fall * ((i + 0.5) / n); x += Math.cos(e) * len / n; y += Math.sin(e) * len / n; } return [ca * x, y, sa * x]; };
    const flip = f % 2, u0 = flip ? U[2] - m : U[0] + m, u1 = flip ? U[0] + m : U[2] - m, [c0, c1] = dead ? dry : [base, tip];
    const row = (k) => { const t = k / SEG, p = at(t), v = U[1] + m + (U[3] - U[1] - 2 * m) * t, c = mixc(c0, c1, t), e = up - fall * t;
      return [-1, 1].map((s) => ({ p: [p[0] - sa * wide * s, p[1] - 0.05, p[2] + ca * wide * s], n: [-sa * s * 0.3 - ca * Math.sin(e) * 0.7, 1, ca * s * 0.3 - sa * Math.sin(e) * 0.7], c, f: [s < 0 ? u0 : u1, v, 1] })); };
    for (let k = 0; k < SEG; k++) { const [A, B] = row(k), [C, D] = row(k + 1); for (const q of [A, B, C, B, D, C]) L.v(q.p, q.n, q.c, q.f); }
  }
  return L.geometry();
}

// ---------- keeping the rider in sight ----------
// Branches between the camera and the rider dissolve (a round window along the line of sight), and so does
// foliage right against the lens, instead of filling the screen with a dark wall.
// SEE: the rider's chest seen from the camera (world axes, m), w 1 = on. Set each frame (setSee).
export const SEE = new Float32Array([0, 0, 0, 0]);
export const SEE_U = { value: SEE };
export const WINDOW = { IN: 0.75, OUT: 1.5, END: [0.8, 0.98], LENS: [1.2, 2.6], KEEP: 0.06 };
export function setSee(eye, at) { if (!at) { SEE[3] = 0; return; } SEE[0] = at.x - eye.x; SEE[1] = at.y - eye.y; SEE[2] = at.z - eye.z; SEE[3] = 1; }
const f2 = (v) => v.toFixed(2);
// Boughs do not go in dots: what leaves of a tree would be in the way fold back to its trunk (treeMaterial). FAT: m a corner
// of a spray keeps clear of the window, since the leaves between two corners are in the way before the corners are.
// CROWN: m a crown and the window round the way to the rider reach together; a tree further off than the rider and that,
// along the ground, is left alone.
// HEART: how much of the way the dark heart of a spruce goes. BARE: with the boughs folded
// so far it is the trunk already, and bark, this much lighter than the heart (BARK).
export const FOLD = { FAT: 0.45, CROWN: 7, HEART: 0.66, BARE: 0.35, BARK: lin('#85705c').map((v, i) => v / lin('#40362b')[i]) };
// JS twin of seeReach2: squared m from the eye past which seeHole is always 0
export const SEE_NEAR2 = Math.max(2 * WINDOW.OUT ** 2, WINDOW.LENS[1] ** 2);
export const seeReach2 = (S = SEE) => 2 * (S[0] ** 2 + S[1] ** 2 + S[2] ** 2) + SEE_NEAR2;
// share of the foliage dissolved at p (its offset from the eye, world axes)
export const SEE_GLSL = `
uniform vec4 uSee;
// nothing further than the rider and WINDOW.OUT dissolves: (s + 1.5)^2 <= 2 s^2 + 4.5, and the lens' own reach
float seeReach2() { return 2.0 * dot(uSee.xyz, uSee.xyz) + ${f2(SEE_NEAR2)}; }
// fat: m the thing at p reaches round it
float seeHole(vec3 p, float fat) {
  if (uSee.w < 0.5) return 0.0;
  float t = dot(p, uSee.xyz) / max(dot(uSee.xyz, uSee.xyz), 0.01);
  float d = length(p - uSee.xyz * clamp(t, 0.0, 1.0)) - fat;
  float hole = (1.0 - smoothstep(${f2(WINDOW.IN)}, ${f2(WINDOW.OUT)}, d)) * (1.0 - smoothstep(${f2(WINDOW.END[0])}, ${f2(WINDOW.END[1])}, t));
  return max(hole, 1.0 - smoothstep(${f2(WINDOW.LENS[0])}, ${f2(WINDOW.LENS[1])}, length(p) - fat)) * ${f2(1 - WINDOW.KEEP)};
}
float seeDots(vec2 c) { return fract(52.9829189 * fract(dot(c, vec2(0.06711056, 0.00583715)))); }`;
const ss = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
// JS twin of seeHole
export function seeHole(p, S = SEE, fat = 0) {
  if (S[3] < 0.5) return 0;
  const t = (p[0] * S[0] + p[1] * S[1] + p[2] * S[2]) / Math.max(S[0] ** 2 + S[1] ** 2 + S[2] ** 2, 0.01), k = clamp01(t);
  const d = Math.hypot(p[0] - S[0] * k, p[1] - S[1] * k, p[2] - S[2] * k) - fat;
  return Math.max((1 - ss(WINDOW.IN, WINDOW.OUT, d)) * (1 - ss(WINDOW.END[0], WINDOW.END[1], t)), 1 - ss(WINDOW.LENS[0], WINDOW.LENS[1], Math.hypot(...p) - fat)) * (1 - WINDOW.KEEP);
}

export const LOOK = { GAIN: 2.4, TIP: [1.4, 1.22, 0.8], TURN: 1.1, EDGE_ON: [0.14, 0.42], LENS: [3.4, 6.8] };   // LENS: m from the camera over which a spruce's boughs come in (nearer, one bough smears over half the sky)
// how far a corner of a tree's leaves at p (from the eye) is folded back to the trunk, 0..1. A spruce's bough goes sooner:
// right at the camera it is a sheaf of green streaks across the sky. (JS twin of the shader's)
export const folded = (p, needles, S = SEE) => S[3] < 0.5 ? 0 : Math.max(seeHole(p, S, FOLD.FAT) / (1 - WINDOW.KEEP), needles ? 1 - ss(...LOOK.LENS, Math.hypot(...p)) : 0);
export const foldReach2 = (S = SEE) => 2 * (S[0] ** 2 + S[1] ** 2 + S[2] ** 2 + FOLD.CROWN ** 2);   // (R + CROWN)^2 <= 2 R^2 + 2 CROWN^2
export const FOLD_GLSL = `
float foldReach2() { return 2.0 * dot(uSee.xyz, uSee.xyz) + ${f2(2 * FOLD.CROWN ** 2)}; }
float folded(vec3 p, bool needles) { return uSee.w < 0.5 ? 0.0 : max(seeHole(p, ${f2(FOLD.FAT)}) / ${f2(1 - WINDOW.KEEP)}, needles ? 1.0 - smoothstep(${LOOK.LENS.map(f2).join(', ')}, length(p)) : 0.0); }`;

// ---------- the material's part ----------
// The bark: one look at a painted sheet (src/bark-paint.js), near and far (its smaller copies take over with the distance). DEEP: how much of
// its slope the light sees; TONE: how light the darkest of it is, and how much lighter the lightest; what else is on it: LICHEN, and how
// much of it shows; a pine's cracks and plates against its colour; MOSS low down on the ridges. UNDER: m up a pine at which its own crown's
// shade begins and is as deep as it gets (DIM: what is left of the light): lit to the first needles, it looks sawn off there
export const BARK = { DEEP: 0.85, TONE: [0.28, 1.44], LICHEN: [0.27, 0.3, 0.21, 0.4], CRACK: [0.72, 0.7, 0.72], PLATE: [1.5, 1.2, 0.95], MOSS: [0.06, 0.085, 0.025], MOSSY: 0.6, WIND: 0.13, UNDER: [PINE.BASE - 2.4, PINE.BASE + 0.5], DIM: [0.34, 0.36, 0.4] };
export const underCrown = (y) => { const [a, b] = BARK.UNDER, t = Math.min(1, Math.max(0, (y - a) / (b - a))), k = t * t * (3 - 2 * t); return BARK.DIM.map((d) => 1 + (d - 1) * k); };   // (JS twin)
const sheets = (W, H, px) => { const t = new THREE.DataArrayTexture(px, W, H, BARKS.N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true; return t; };
// (until it is painted: a half, level, and as much of everything else as there is on the whole)
export const BARK_U = { value: sheets(1, 1, new Uint8Array(BARKS.MEAN.flatMap((g) => [128, Math.round(g * 255), 128, 128]))) };
let barkAsked = false;
export function growBark(loader, up = (fn) => fn()) {
  if (barkAsked) return; barkAsked = true;
  loader.request({ kind: 'bark', urgent: true }).then((r) => { if (!r.ok) { barkAsked = false; return; } up(() => { BARK_U.value.dispose(); BARK_U.value = sheets(BARKS.W, BARKS.H, r.px); }); });
}
// Up close a painted needle is a blade 3 cm wide, like a maple leaf's lobe. Where one of its texels covers more than a
// pixel (FADE: texels a pixel, gone by the second), it splits along its own way into STRANDS a texel, SHORT as long;
// CUT: how deep the gaps bite, LIT: from the shade between two needles to a needle's lit side. FUZZ: the alpha from which a
// twig begins to cover a pixel, and covers all of it, where the frame is smoothed: a brush of needles has no outline
export const NEEDLES = { FADE: [0.95, 1.5], STRANDS: 0.85, SHORT: 0.12, CUT: 1.5, LIT: [0.4, 1.35], FUZZ: [0.3, 0.85] };
// White bark (birch, aspen) and a gum's have a colour of their own; the light and shade the geometry gives the trunk stays
export const WHITE = { BARK: [0.6, 0.585, 0.52], INK: [0.045, 0.04, 0.035], FOOT: [0.25, 1.5] };
export const GUM = { CREAM: [0.6, 0.53, 0.42], GREY: [0.3, 0.27, 0.23], RUST: [0.33, 0.2, 0.12], FOOT: [0.7, 2.1] };
const v3 = (a) => `vec3(${a.map((v) => v.toFixed(3)).join(', ')})`;
export const BARK_MAP = `
        float kind = vFol.z > -1.5 ? ${BARKS.SCALES}.0 : vFol.z > -3.5 ? ${BARKS.WHITE}.0 : vFol.z > -4.5 ? ${BARKS.GUM}.0 : vFol.z > -5.5 ? ${BARKS.FURROWS}.0 : ${BARKS.PLATES}.0;
        // (all of a triangle is one kind of bark or none, so how far two dots are apart on the sheet is known in here too)
        vec4 bark = texture(barkMap, vec3(vFol.xy * vec2(${BARKS.M.map((v) => (1 / v).toFixed(4)).join(', ')}), kind)); barkLean = (bark.ba * 255.0 - 128.0) * ${(BARKS.MOST / 127).toFixed(6)};
        float grain = ${f2(BARK.TONE[0])} + ${f2(BARK.TONE[1])} * bark.r;
        if (kind < ${f2(BARKS.WHITE - 0.5)}) {
          diffuseColor.rgb *= grain;
          if (kind > ${f2(BARKS.PLATES - 0.5)}) diffuseColor.rgb *= mix(${v3(BARK.CRACK)}, ${v3(BARK.PLATE)}, bark.g) * mix(vec3(1.0), ${v3(BARK.DIM)}, smoothstep(${BARK.UNDER.map(f2).join(', ')}, vFall.y));
          else diffuseColor.rgb = mix(diffuseColor.rgb, ${v3(BARK.LICHEN.slice(0, 3))} * grain, ${f2(BARK.LICHEN[3])} * bark.g);
          diffuseColor.rgb = mix(diffuseColor.rgb, ${v3(BARK.MOSS)} * grain, ${f2(BARK.MOSSY)} * smoothstep(0.42, 0.62, bark.r) * (1.0 - smoothstep(0.2, 1.6, vFall.y)));
        } else {
          float tone = clamp(dot(diffuseColor.rgb, vec3(0.333)) * 1.9, 0.14, 1.12), low = vFall.y + (bark.r - 0.5) * 2.4;
          if (kind < ${f2(BARKS.GUM - 0.5)}) {
            // (the foot of an old one is black and cracked)
            float foot = 1.0 - smoothstep(${WHITE.FOOT.map(f2).join(', ')}, low);
            diffuseColor.rgb = mix(${v3(WHITE.BARK)} * (0.6 + 0.8 * bark.r), ${v3(WHITE.INK)} * (0.5 + bark.r), max(bark.g, foot * 0.8)) * tone;
          } else {
            // strips of old bark hang on to a smooth cream trunk, rust-coloured where they have just gone
            vec3 own = mix(${v3(GUM.CREAM)}, ${v3(GUM.GREY)}, bark.g); own = mix(own, ${v3(GUM.RUST)}, 0.6 * max(0.0, 1.0 - abs(bark.g - 0.5) * 3.0));
            own = mix(own, ${v3(GUM.RUST)} * 0.8, 0.8 * (1.0 - smoothstep(${GUM.FOOT.map(f2).join(', ')}, low)));
            diffuseColor.rgb = own * (0.45 + 1.1 * bark.r) * tone;
          }
        }`;
// Cuts and colours the foliage of a lit, vertex-coloured material (call inside onBeforeCompile). Both faces of a
// spray are lit alike, by the crown's soft normal, turned a little by the way each twig faces.
// window: false for what gets out of the way as a whole (src/understory.js)
export const EVERGREEN = 1.05;   // a broadleaf tinted bluer than this (blue over red) keeps its leaves
export function wearFoliage(sh, window = true) {
  foliageTexture(); sh.uniforms.uFol = FOL_U; sh.uniforms.barkMap = BARK_U; sh.uniforms.uSee = SEE_U; sh.uniforms.uBirch = KIN_U.uBirch; sh.uniforms.uEver = EVER_U; wearFall(sh, !window); sh.uniforms.uLarch = LARCH_U; sh.uniforms.wetP = WET_U;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aFol;\nvarying vec3 vFol, vFall;\nvarying float vSnow;\nuniform float uBirch, uEver;\nuniform vec4 wetP;' + FALL_GLSL + LARCH_GLSL)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      vFol = aFol; vFall = vec3(-1.0, aFol.y, 0.0); vSnow = 0.0;   // (for bark the second is how far up the trunk it is)
      // in winter: snow on the upper side of a bough and in the forks (> 0), and leaves are gone but for the twigs (-1)
      float evergreen = uEver;   // (an olive tree, known by its tint: src/grove-at.js, tests/grove.accuracy.test.js)
      ${window ? `#if defined(USE_INSTANCING) && defined(USE_INSTANCING_COLOR)
        if (instanceColor.b > instanceColor.r * ${f2(EVERGREEN)}) evergreen = 1.0;
      #endif` : ''}
      if (wetP.w > 0.0) { vec3 up = objectNormal; float lift = 0.0;   // (a few big cards stand for a tree further off, and they stand upright)
        #ifdef USE_INSTANCING
          up = mat3(instanceMatrix) * up; lift = ${f2(SNOW.LIFT[2])} * smoothstep(${SNOW.LIFT.slice(0, 2).map((v) => v.toFixed(1)).join(', ')}, distance(instanceMatrix[3].xyz, cameraPosition));
          ${window ? `if (aFol.z > 0.5) lift += ${f2(SNOW.TOP[2])} * smoothstep(${SNOW.TOP.slice(0, 2).map((v) => v.toFixed(1)).join(', ')}, position.y);` : ''}   // (nothing stands over a tree's top: most of it lies there)
        #endif
        vSnow = wetP.w * (evergreen < 0.5 && aFol.z > 0.5 && aFol.y > ${FOL.NEEDLE[3].toFixed(2)} && aFol.x < ${FOL.BURST[0].toFixed(2)}${window ? '' : ' && length(instanceMatrix[1]) < ' + FALL.UPRIGHT.toFixed(2) + ' * length(instanceMatrix[0])'} ? -1.0 : smoothstep(-0.2, 0.9, normalize(up).y + lift) + lift * 0.4) * (1.0 - ${f2(1 - SNOW.EVER)} * evergreen);
        if (aFol.z < -0.5) vSnow = wetP.w * smoothstep(${SNOW.BARK.map(f2).join(', ')}, normalize(up).y); }   // (on a root or a bough, never on a trunk)
      #ifdef USE_INSTANCING
        #ifdef USE_INSTANCING_COLOR
          // in fall: which colour has this one turned? (src/autumn.js; junipers and sagebrush, known by their tint, never do)
          if (aFol.z > 0.5 && !(aFol.y < ${FOL.NEEDLE[3].toFixed(2)} || aFol.x > ${FOL.BURST[0].toFixed(2)}) && (${window ? `instanceColor.b > instanceColor.r * 0.76 && instanceColor.b <= instanceColor.r * ${f2(EVERGREEN)}` : `instanceColor.b < 1.06 && length(instanceMatrix[1]) < ${FALL.UPRIGHT.toFixed(2)} * length(instanceMatrix[0])`})) vFall = fallOf(${window ? 'instanceMatrix[3].xz' : 'thicketOf(instanceMatrix[3].xz)'});
        #endif${window ? LARCH_STAND(`aFol.y < ${FOL.NEEDLE[3].toFixed(2)} || aFol.x > ${FOL.BURST[0].toFixed(2)}`) : ''}
        // no two trunks are turned the same way, and the bark winds a little as it goes up, or the same knot would stand over itself all the way
        if (vFol.z < -0.5) vFol.xy += vec2(aFol.y * ${f2(BARK.WIND)}, 0.0) + ${f2(BARKS.M[0])} * fract(instanceMatrix[3].xz * vec2(0.731, 0.417));
        // is this one of the birches? (by where it stands)
        if (aFol.z < -2.5 && aFol.z > -3.5) { vec2 w = fract(instanceMatrix[3].xz * vec2(${BIRCH_DRAW.PER_M.map((v) => v.toFixed(4)).join(', ')})); vFol.z = fract(dot(vec3(w, w.x * w.y), vec3(${BIRCH_DRAW.MIX.map((v) => v.toFixed(1)).join(', ')}))) < uBirch ? -2.0 : -5.0; }
      #endif`);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vFol, vFall; varying float vSnow; uniform sampler2D uFol; uniform mediump sampler2DArray barkMap; vec4 fol; float leafy; vec2 barkLean = vec2(0.0);
      ${TURN_GLSL}
      float fvh(vec2 p) { vec3 q = fract(p.xyx * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }   // (no sine: it is slow, and of big numbers noise on a phone)
      float fvn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(fvh(i), fvh(i + vec2(1, 0)), f.x), mix(fvh(i + vec2(0, 1)), fvh(i + vec2(1, 1)), f.x), f.y); }` + SEE_GLSL)
    .replace('#include <color_fragment>', `#include <color_fragment>
      fol = texture2D(uFol, vFol.xy); leafy = step(0.5, vFol.z);
      diffuseColor.rgb *= mix(vec3(1.0), fol.r * ${f2(LOOK.GAIN)} * mix(vec3(1.0), vec3(${LOOK.TIP.map(f2).join(', ')}), fol.g), leafy);
      if (leafy > 0.5) diffuseColor.rgb = turnLeaf(diffuseColor.rgb, vFall);
      diffuseColor.a = mix(1.0, fol.a, leafy);${window ? LARCH_AIR(v3(SNOW.TWIG)) : ''}
      if (vSnow < 0.0) { 
        // the same spray without its leaves (src/foliage-paint.js twigs), paler where a twig is thinner than a pixel
        vec2 tw = fwidth(vFol.xy) * ${FOL.UNIT.toFixed(1)};
        diffuseColor.rgb = mix(diffuseColor.rgb, ${v3(SNOW.TWIG)} * (0.75 + 0.6 * fol.r) * mix(1.0, ${f2(SNOW.HAZE)}, smoothstep(1.0, 3.5, max(tw.x, tw.y))), -vSnow); diffuseColor.a = mix(fol.a, fol.b, -vSnow); if (vSnow < -0.5) leafy = 0.0; }
      else if (vSnow > 0.0 && leafy > 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, ${v3(SNOW.WHITE)}, ${f2(SNOW.NEEDLES)} * smoothstep(0.42, 0.95, vSnow * (0.3 + 0.95 * fol.r + 0.35 * fol.g)));
      if (leafy > 0.5 && (vFol.y < ${FOL.NEEDLE[3].toFixed(2)} || vFol.x > ${FOL.BURST[0].toFixed(2)})) {
        // (a spruce's boughs have their needles painted at the texture's full size; the crowns and the pines' tufts are drawn coarser, and split from further off)
        vec2 folP = vFol.xy * (vFol.y < ${FOL.NEEDLE[3].toFixed(2)} ? ${FOL.SIZE.toFixed(1)} : ${FOL.UNIT.toFixed(1)}), folW = fwidth(folP); float fineN = dot(folW, folW);
        if (fineN < ${f2(NEEDLES.FADE[1] ** 2)}) {
          fineN = 1.0 - smoothstep(${NEEDLES.FADE.map((v) => f2(v * v)).join(', ')}, fineN);
          // (the needle under this texel, unblended: its neighbour points another way)
          float sn = clamp((texelFetch(uFol, ivec2(fract(vFol.xy) * ${FOL.SIZE.toFixed(1)}), 0).b - 0.5) / 0.45, -1.0, 1.0), cn = sqrt(1.0 - sn * sn);
          float strand = smoothstep(0.2, 0.75, fvn(vec2((folP.x * cn - folP.y * sn) * ${f2(NEEDLES.STRANDS)}, (folP.x * sn + folP.y * cn) * ${f2(NEEDLES.SHORT)})));
          diffuseColor.a = clamp(diffuseColor.a + (strand - 0.55) * ${f2(NEEDLES.CUT)} * fineN * (vFol.y < ${FOL.NEEDLE[3].toFixed(2)} ? 1.0 : 0.6 * fol.a), 0.0, 1.0);   // (a crown has the open sky round it)
          diffuseColor.rgb *= mix(1.0, mix(${NEEDLES.LIT.map(f2).join(', ')}, strand), fineN);
        }
      }
      #ifdef USE_FOG
        // a flat spray seen edge-on would be a green stick in the sky: it thins away as it turns
        vec3 cardX = dFdx(vFogV), cardY = dFdy(vFogV);
        if (leafy > 0.5 && (vFol.x < ${FOL.LEAF[2].toFixed(3)} || vFol.x > ${FOL.BURST[0].toFixed(3)}) && vFol.y > ${FOL.LEAF[1].toFixed(3)}) {
          vec3 cardN = cross(cardX, cardY); float turnV = abs(dot(cardN, vFogV)) * inversesqrt(max(dot(cardN, cardN) * dot(vFogV, vFogV), 1e-18));
          diffuseColor.a *= smoothstep(${LOOK.EDGE_ON.map(f2).join(', ')}, turnV);
        }
      #endif
      if (vFol.z < -0.5) {${BARK_MAP}
        if (vSnow > 0.0 || vFall.z > 0.0) {   // (a root runs out under the snow, or under soil and needles: src/treefoot.js)
          float lies = fvn(vFol.xy * ${f2(SNOW.CLODS)}) * 0.65 + 0.35 * fvn(vFol.xy * ${f2(SNOW.CLODS * 3)} + 7.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, ${v3(SNOW.WHITE)} * mix(${f2(SNOW.LOW)}, ${f2(SNOW.HEAP)}, smoothstep(1.0, 1.7, vSnow)), mix(${f2(SNOW.NEEDLES)}, 1.0, smoothstep(1.0, 1.4, vSnow)) * smoothstep(0.4, 0.6, vSnow * (0.55 + 0.9 * lies)));   // (over 1: heaped round the foot of a trunk)
          diffuseColor.a = 1.0 - smoothstep(-0.06, 0.06, vFall.z - 0.3 - 0.5 * lies); }
      }${window ? `
      #ifdef USE_FOG
        if (leafy < 0.5 && dot(vFogV, vFogV) < seeReach2() && seeHole(vFogV, 0.0) > seeDots(gl_FragCoord.xy)) diffuseColor.a = 0.0;
      #endif` : ''}`)
    .replace('#include <alphatest_fragment>', `
      #ifdef ALPHA_TO_COVERAGE
        // needles too small to be seen one by one: what they cover of a pixel, not a leaf-like lobe with a hard edge
        bool fuzz = leafy > 0.5 && (vFol.y < ${FOL.NEEDLE[3].toFixed(2)} || vFol.x > ${FOL.BURST[0].toFixed(2)}); float fuzzW = fwidth(diffuseColor.a);
        diffuseColor.a = fuzz ? smoothstep(${NEEDLES.FUZZ.map(f2).join(', ')}, diffuseColor.a) : smoothstep(alphaTest, alphaTest + fuzzW, diffuseColor.a); if (diffuseColor.a == 0.0) discard;
      #else
        #include <alphatest_fragment>
      #endif`)
    .replace(MATTER_AT, `${FOLIAGE(`vFol.y < ${FOL.NEEDLE[3].toFixed(2)} || vFol.x > ${FOL.BURST[0].toFixed(2)}`)}\n${MATTER_AT}`)
    .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
      normal = normalize(vNormal);
      if (vFol.z < -0.5) { vec3 barkUp = viewMatrix[1].xyz; normal = normalize(normal - ${f2(BARK.DEEP)} * (barkLean.x * cross(normal, barkUp) + barkLean.y * barkUp)); }
      normal = normalize(normal + normalize(cross(normal, viewMatrix[1].xyz) + vec3(1e-5)) * ((vFol.y > ${FOL.NEEDLE[3].toFixed(2)} && vFol.x < ${FOL.FERN[0].toFixed(2)} ? fol.r : fol.b) - 0.5) * ${f2(LOOK.TURN)} * leafy);`);
}
// smooth: the frame has MSAA (Medium and up), so the cut-out edges are smoothed by it; without, a hard cut
export const foliageParams = (smooth) => ({ vertexColors: true, side: THREE.DoubleSide, alphaTest: FOL.CUT, alphaToCoverage: !!smooth });
