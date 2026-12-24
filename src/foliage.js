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
import { SNOW } from './winter.js';
import { WET_U } from './rain.js';
import { FALL, FALL_GLSL, TURN_GLSL, wearFall } from './autumn.js';
import * as THREE from '../vendor/three.module.min.js';

export const FOL = {
  SIZE: 512, LEVELS: 8,       // 512 .. 4 px
  BOUGHS: 5,                  // boughs across the strip
  CUT: 0.5,                   // alpha under this is cut away
  // parts of the texture: [u0, v0, u1, v1]
  NEEDLE: [0, 0, 1, 0.5], LEAF: [0, 0.5, 0.5, 1], FERN: [0.5, 0.5, 0.75, 1], BURST: [0.75, 0.5, 1, 1],   // (a park of spruces has the spruce's crown there, a park of pines two halves: tufts, and a crown)
  PINE: [0.75, 0.75, 1, 1],
};
// a broadleaf spray: CLUMPS of LEAVES at the ends of its twigs, SIZE of the spray across; a leaf is L x 2 W texels, 5 to 8 cm long times the tree's size
export const SPRAY = { CLUMPS: 46, LEAVES: 30, SIZE: 0.17, L: 10.5, W: 2.5 };
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const hash = (i, k = 0) => { let h = (i * 374761393 + k * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// A painter over an RGBA byte image: tapered strokes and leaves, each over what was there. wrap: the strip's
// left and right edges meet.
class Paint {
  constructor(n) { this.n = n; this.px = new Uint8Array(n * n * 4); this.box = [0, 0, n, n]; this.wrap = false; }
  // a tapered blade from (x0, y0) to (x1, y1), half widths w0 -> w1 (px); belly: leaf-shaped (widest in the middle)
  blade(x0, y0, x1, y1, w0, w1, r, g, b, belly = 0) {
    const { n, px, box, wrap } = this, dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy || 1e-6, W = Math.max(w0, w1, belly) + 0.7;
    const [bx0, by0, bx1, by1] = box;
    const ya = Math.max(by0, Math.floor(Math.min(y0, y1) - W)), yb = Math.min(by1 - 1, Math.ceil(Math.max(y0, y1) + W));
    let xa = Math.floor(Math.min(x0, x1) - W), xb = Math.ceil(Math.max(x0, x1) + W);
    if (!wrap) { xa = Math.max(bx0, xa); xb = Math.min(bx1 - 1, xb); }
    const bw = bx1 - bx0, iL = 1 / Math.sqrt(L2);
    for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
      const ex = x + 0.5 - x0, ey = y + 0.5 - y0;
      let t = (ex * dx + ey * dy) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = ex - dx * t, qy = ey - dy * t, d = Math.sqrt(qx * qx + qy * qy);
      const w = belly ? belly * Math.sin(Math.PI * Math.min(1, 0.08 + t * 0.92)) : w0 + (w1 - w0) * t;
      const c = clamp01(w - d + 0.5); if (c <= 0) continue;
      const k = (y * n + (wrap ? bx0 + ((((x - bx0) % bw) + bw) % bw) : x)) * 4, a0 = px[k + 3] / 255, a = c + a0 * (1 - c);
      // a leaf folds along its rib: one half lighter than the other
      const side = belly ? ((ex * dy - ey * dx) * iL > 0 ? 1.12 : 0.9) : 1, f = c / a;
      px[k] += (Math.min(255, r * side * 255) - px[k]) * f; px[k + 1] += (g * 255 - px[k + 1]) * f; px[k + 2] += (b * 255 - px[k + 2]) * f; px[k + 3] = a * 255;
    }
  }
}

// the way a needle painted at angle a off the bough's stem points, as its B (its sideways share), and back: sin a
export const needleB = (a) => 0.5 + 0.45 * Math.sin(a), needleSin = (b) => (b - 0.5) / 0.45;
// a needle that hangs lies along the same line as one that rises the other way
export const lineB = (a) => needleB(Math.cos(a) < 0 ? a + Math.PI : a);
// a spruce bough: a stem from the trunk (y0) to its tip (y1) with side twigs, each a row of needles both sides
function bough(P, x, y0, y1, half, seed) {
  const len = y1 - y0, TW = 13;
  // twigs from the trunk outward, so the outer ones lie on top like shingles; then the stem's own needles
  for (let i = 0; i < TW; i++) {
    const t = i / (TW - 1), y = y0 + len * (0.02 + t * 0.86 + (hash(seed * 97 + i, 23) - 0.5) * 0.05);
    for (const s of [-1, 1]) {
      const h = hash(seed * 97 + i * 2 + (s > 0 ? 1 : 0), 3), h2 = hash(seed * 97 + i * 2 + (s > 0 ? 1 : 0), 4);
      // longest two-thirds out, short at the tip: a spear-shaped spray
      const L = half * (0.35 + 0.95 * Math.sin(Math.PI * Math.min(1, 0.2 + t * 0.78))) * (0.8 + h * 0.4);
      const a = 0.45 + h2 * 0.75 + (1 - t) * 0.25;            // angle off the stem
      const ex = x + s * Math.sin(a) * L, ey = y + Math.cos(a) * L * 0.95;
      const lum = 0.3 + 0.24 * t + h * 0.12, N = Math.max(5, Math.round(L / 2.6)), tilt = 0.5 + s * 0.3;
      P.blade(x, y, ex, ey, 1.6, 0.8, lum * 0.55, 0, tilt);  // the twig itself
      for (let k = 0; k < N; k++) {
        const u = (k + 0.4) / N, nx = x + (ex - x) * u, ny = y + (ey - y) * u, nl = 6.4 * (1 - 0.45 * u) + 1.2;
        const ta = Math.atan2(ex - x, ey - y), j = hash(seed * 1009 + i * 53 + k * 7 + (s > 0 ? 500 : 0), 5);
        for (const q of [-1, 1]) {
          const na = ta + q * (0.62 + j * 0.3), v = lum * (0.8 + 0.35 * u + 0.3 * (j - 0.5)) + (q === s ? 0.05 : -0.03);
          P.blade(nx, ny, nx + Math.sin(na) * nl, ny + Math.cos(na) * nl, 1.15, 0.55, v, clamp01((u - 0.55) * 1.2 + (t - 0.6) * 0.6), needleB(na));
        }
      }
      P.blade(ex, ey, ex + Math.sin(a) * s * 5, ey + Math.cos(a) * 5, 1.3, 0.6, lum + 0.16, 0.8, tilt);
    }
  }
  for (let k = 0; k < 26; k++) {
    const u = (k + 0.5) / 26, y = y0 + len * u, j = hash(seed * 31 + k, 6);
    for (const q of [-1, 1]) P.blade(x, y, x + q * (4.4 - u * 1.4), y + 5.5, 1.2, 0.55, 0.42 + 0.22 * u + j * 0.1, clamp01(u * 1.3 - 0.75), needleB(q * 0.55));
  }
  P.blade(x, y0 + len * 0.9, x, y1, 1.6, 0.6, 0.7, 0.9, 0.5);
}

// a leafy spray: N leaves on twigs in a round card (centre cx, cy, radius R px), back to front, the inner ones darker
function spray(P, cx, cy, R, seed) {
  const { CLUMPS, LEAVES, L: leafL, W: leafW } = SPRAY, twig = (x0, y0, x1, y1, w) => P.blade(x0, y0, x1, y1, w, 0.7, 0.2, 0, 0.5);
  // the clumps: round the spiral, the rim lobed: some reach past the round, gaps bite into it
  const at = Array.from({ length: CLUMPS }, (_, i) => {
    const h = hash(i + seed * 1000, 8), a = i * 2.39996 + (h - 0.5) * 0.7, lobe = 0.86 + 0.14 * Math.sin(a * 5 + seed * 2.1) * Math.cos(a * 2 - seed), r = R * lobe * Math.sqrt((i + 0.5) / CLUMPS) * 0.84;
    return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, a, r, z: hash(i + seed * 1000, 9), i };
  }).sort((p, q) => p.z - q.z);     // (the deep ones first)
  for (const c of at) if (c.i % 3 === 0) twig(cx, cy, c.x, c.y, 1.7);
  at.forEach((c, o) => {
    const f = o / (CLUMPS - 1), size = R * SPRAY.SIZE * (0.8 + 0.4 * hash(c.i + seed * 1000, 10));
    for (let k = 0; k < LEAVES; k++) {
      const s = c.i * 64 + k + seed * 5000, h = hash(s, 11), h2 = hash(s, 12), h3 = hash(s, 13), a = k * 2.39996 + h, r = size * Math.sqrt(1 - k / LEAVES);     // from the rim of the clump to its middle, each over the last
      const x = c.x + Math.cos(a) * r, y = c.y + Math.sin(a) * r, dir = a + (h3 - 0.5) * 1.9, L = leafL * (0.75 + h2 * 0.5), q = k / LEAVES;
      // lit on the outer side of its clump, the deep clumps in the shade of the others
      const lum = 0.13 + 0.3 * f + 0.2 * q + 0.1 * Math.cos(a - c.a) * (r / size) + 0.08 * (c.r / R) + (h - 0.5) * 0.16;
      P.blade(x - Math.cos(dir) * L / 2, y - Math.sin(dir) * L / 2, x + Math.cos(dir) * L / 2, y + Math.sin(dir) * L / 2, 0, 0, lum, clamp01(f * 0.5 + q * 0.5 - 0.35 + h3 * 0.3), 0.5 + (h3 - 0.5) * 0.7, leafW * (0.8 + h2 * 0.4));
    }
  });
}

// A juniper's spray, for desert parks: no flat leaves but cords of tiny scales, forking and forking again, so the card is made of
// short stiff twigs that all reach outward and up in dense plumes with dark gaps between them
export const SCALES = { PLUMES: 58, CORDS: 26, SIZE: 0.2, L: 9, W: 1.25, SPREAD: 0.75 };
function scaleSpray(P, cx, cy, R, seed) {
  const { PLUMES, CORDS, SIZE, L, W, SPREAD } = SCALES;
  const at = Array.from({ length: PLUMES }, (_, i) => {
    const h = hash(i + seed * 1000, 81), a = i * golden + (h - 0.5) * 0.6, lobe = 0.84 + 0.16 * Math.sin(a * 4 + seed * 1.3) * Math.cos(a * 3 - seed), r = R * lobe * Math.sqrt((i + 0.5) / PLUMES) * 0.82;
    return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, a, r, z: hash(i + seed * 1000, 82), i };
  }).sort((p, q) => p.z - q.z);
  for (const c of at) if (c.i % 4 === 0) P.blade(cx, cy, c.x, c.y, 1.5, 0.7, 0.16, 0, 0.5);
  at.forEach((c, o) => {
    const f = o / (PLUMES - 1), size = R * SIZE * (0.8 + 0.45 * hash(c.i + seed * 1000, 83)), way = c.a + (hash(c.i + seed * 1000, 84) - 0.5) * 0.8;
    for (let k = 0; k < CORDS; k++) {
      // along the plume from its foot to its tip, to either side of it: the outer ones over the inner
      const s = c.i * 64 + k + seed * 5000, h = hash(s, 85), h2 = hash(s, 86), t = k / (CORDS - 1), side = k & 1 ? 1 : -1, wide = (1 - 0.55 * t) * size * 0.62 * h, along = (t - 0.45) * size * 1.7;
      const x = c.x + Math.cos(way) * along - Math.sin(way) * wide * side, y = c.y + Math.sin(way) * along + Math.cos(way) * wide * side, dir = way + side * SPREAD * (1 - t) * (0.5 + h2), l = L * (0.8 + 0.5 * h2);
      const lum = 0.17 + 0.26 * f + 0.28 * t + 0.08 * (c.r / R) + (h2 - 0.5) * 0.14;
      P.blade(x, y, x + Math.cos(dir) * l, y + Math.sin(dir) * l, W, W * 0.55, lum, clamp01(t * 0.5 + f * 0.3 - 0.35), 0.5 + (h - 0.5) * 0.5);
    }
  });
}

// a sword fern's frond: a rib with narrow leaflets (pinnae) both sides, longest a third of the way out
function frond(P, x, y0, y1, half, seed) {
  const N = 30, len = y1 - y0;
  for (let i = 0; i < N; i++) {
    const t = (i + 0.5) / N, y = y0 + len * (0.05 + t * 0.92), bow = Math.sin(t * 3 + seed) * 2;
    for (const s of [-1, 1]) {
      const h = hash(seed * 200 + i * 2 + (s > 0 ? 1 : 0), 19), L = half * (0.3 + 0.7 * Math.min(1, t * 4)) * Math.pow(1 - t, 0.55) * (0.88 + h * 0.2) + 2;
      const v = 0.4 + 0.22 * t + (h - 0.5) * 0.14;
      P.blade(x + bow, y, x + bow + s * L, y + L * (0.24 + 0.2 * t), 0, 0, v, clamp01(t * 0.8 - 0.25 + h * 0.2), 0.5 + s * 0.3, 3.5 * (1 - t * 0.45));
    }
    P.blade(x + bow, y - len / N, x + Math.sin((t + 1 / N) * 3 + seed) * 2, y + len / N, 1.5, 1.2, 0.36 + 0.2 * t, 0.5, 0.5);
  }
}

// the end of a pine's limb, a spreading twig with brushes of long needles, wider than high and lit on top (centre cx, cy, R px
// across each way; up is +y): BRUSHES of NEEDLES, each SIZE of it across, with sky between them
export const BOUGH = { BRUSHES: 11, NEEDLES: 26, SIZE: 0.27 };
function burst(P, cx, cy, R, seed) {
  const { BRUSHES: N, NEEDLES: M, SIZE } = BOUGH, h = (i, k) => hash(seed * 900 + i, k);
  // the brushes sit spread over the bough, wider than high; the lower ones first, the lit ones over them
  const heads = Array.from({ length: N }, (_, i) => { const a = i * 2.39996 + seed * 1.3, r = R * 0.72 * Math.sqrt((i + 0.3) / N) * (0.85 + 0.3 * h(i, 44)); return [cx + Math.cos(a) * r, cy - R * 0.05 + Math.sin(a) * r * 0.72 + (h(i, 40) - 0.5) * R * 0.12, h(i, 45)]; }).sort((a, b) => a[1] - b[1]);
  for (const [x, y] of heads) P.blade(cx, cy - R * 0.45, x, y, 1.6, 0.8, 0.17, 0, 0.5);
  heads.forEach(([x, y, own], i) => {
    const k = clamp01((y - cy) / R + 0.5), r = R * SIZE * (0.8 + 0.4 * own);
    for (let j = 0; j < M; j++) {
      // all round, those hanging under it first; lit where they point up
      const u = (j + h(i * 60 + j, 42)) / M, a = Math.PI + (j % 2 ? 1 : -1) * u * Math.PI, L = r * (0.75 + 0.45 * h(i * 60 + j, 43)), up = Math.cos(a);
      P.blade(x, y, x + Math.sin(a) * L, y + up * L * 0.85, 1.2, 0.5, 0.25 + 0.14 * k + 0.15 * up + 0.12 * (own - 0.5) + 0.14 * (h(i * 60 + j, 46) - 0.5), clamp01(k * 0.35 + up * 0.35 - 0.1), lineB(a));
    }
  });
}
// a whole pine's crown, for one further off, in the box x0 .. x1, y0 .. y1: limbs leave the stem all round and carry their
// brushes along their outer half, longest where the outline is widest. LIMBS of BRUSHES, each BRUSH of the height across.
export const PINETOP = { LIMBS: 36, BRUSHES: 5, NEEDLES: 17, BRUSH: 0.04, EDGE: 5, KINK: 0.52, TIP: 0.32 };
function pinetop(P, x0, y0, x1, y1) {
  const { LIMBS: N, BRUSHES: B, NEEDLES: M, BRUSH, EDGE } = PINETOP, cx = (x0 + x1) / 2, H = y1 - y0 - 2 * EDGE, W = (x1 - x0) / 2 - EDGE, b = y0 + EDGE, r0 = BRUSH * H, heads = [];
  P.blade(cx, b + H * 0.1, cx, b + H * 0.93, 2.4, 0.6, 0.16, 0, 0.5);
  for (let i = 0; i < N; i++) {
    const t = (i + 0.5) / N, y = b + H * (0.06 + 0.9 * t), side = i % 2 ? 1 : -1, near = i % 3 === 2 ? 0.35 : 0.72 + 0.34 * hash(i, 61);   // (every third comes towards you, or goes away)
    const out = Math.max(0, W * pineRadius(PINE.BASE + (PINE.TOP - PINE.BASE) * (0.06 + 0.9 * t)) / PINE.R - r0) * near * (hash(i, 62) < 0.16 ? 0.5 : 1), rise = H * 0.035 * (0.4 + t) + (hash(i, 63) - 0.5) * H * 0.03;
    P.blade(cx, y - H * 0.015, cx + side * out, y + rise, 1.3, 0.6, 0.17, 0, 0.5);
    for (let k = 0; k < B; k++) { const q = (k + 0.5 + 0.6 * (hash(i * 9 + k, 64) - 0.5)) / B; heads.push([cx + side * out * (0.25 + 0.75 * q), Math.min(b + H - r0 * 1.3, y + rise * q + (hash(i * 9 + k, 65) - 0.5) * H * 0.028), hash(i * 9 + k, 66), Math.abs(q * near)]); }
  }
  // (the last brush is the tip)
  heads.push([cx, b + H - r0 * 1.2, 0.5, 0.5]); heads.sort((p, q) => p[1] - q[1]);
  heads.forEach(([x, y, own, far], i) => {
    const r = r0 * (0.85 + 0.45 * own);
    for (let j = 0; j < M; j++) { const a = Math.PI + (j % 2 ? 1 : -1) * ((j + hash(i * 40 + j, 67)) / M) * Math.PI, L = r * (0.45 + 0.95 * hash(i * 40 + j, 68)), up = Math.cos(a);
      P.blade(x, y, x + Math.sin(a) * L * 1.15, y + up * L * 0.7, 0.9, 0.4, 0.25 + 0.17 * up + 0.12 * far + 0.14 * (own - 0.5), clamp01(up * 0.4 + 0.05), lineB(a)); }
  });
}

// a whole spruce's crown, for its top and for one further off, in the box x0 .. x1, y0 .. y1 (its foot to its tip): tiers of
// limbs all round, seen from the side. Each droops away from the stem and lifts its tip, and its twigs hang off it like a
// curtain; at the top they are short and reach up to a bare shoot. TIERS of LIMBS, each of TWIGS; WIDE: the outline's
// half width at the foot, of half the box; SHAPE: the card's [half width at the foot, height of its shoulder, half width there, at the tip]
export const SPRUCETOP = { TIERS: 21, LIMBS: 8, TWIGS: 9, WIDE: 0.86, EDGE: 3, FOOT: 0.17, SHAPE: [1, 0.5, 0.62, 0.17] };
export const FROND = 5;   // needles a side on a hanging twig
function sprucetop(P, x0, y0, x1, y1) {
  const { TIERS: N, LIMBS: M, TWIGS: K, WIDE, EDGE, FOOT } = SPRUCETOP, cx = (x0 + x1) / 2, H = y1 - y0 - 2 * EDGE, W = ((x1 - x0) / 2 - EDGE) * WIDE, b = y0 + EDGE, { BASE, TOP, R } = SPRUCE;
  P.blade(cx, b + H * 0.05, cx, b + H * 0.93, 3.2, 0.9, 0.1, 0, 0.5); P.blade(cx, b + H * 0.93, cx, b + H * 0.99, 1.3, 0.7, 0.3, 0.5, 0.5);
  for (let i = 0; i < N; i++) {
    const t = (i + 0.2) / N, tall = Math.pow(t, 0.9), up = tall * tall, r = Math.max(0.07, spruceRadius(BASE + (TOP - BASE) * tall) / R) * W * (0.86 + 0.24 * hash(i, 90)), y = b + H * (FOOT + (0.965 - FOOT) * tall);
    // those behind the stem first, then the sides, then those that come towards you
    const limbs = Array.from({ length: M }, (_, m) => { const a = ((m + hash(i * 11 + m, 91) * 0.9) / M) * Math.PI * 2; return { x: Math.sin(a), z: Math.cos(a), h: hash(i * 11 + m, 92), m }; }).sort((p, q) => p.z - q.z);
    for (const { x, z, h, m } of limbs) {
      const s0 = i * 500 + m * 40, len = r * (0.66 + 0.44 * h) * (hash(i * 11 + m, 93) < 0.15 ? 0.6 : 1), y1 = y + (hash(s0, 96) - 0.5) * H * 0.022, fall = r * (0.62 - 1.15 * up) * (0.75 + 0.5 * hash(s0, 97)) + (z > 0 ? z * r * 0.3 * (1 - up) : 0), dim = 0.55 + 0.45 * clamp01(z * 0.6 + 0.6);
      const at = (q) => [cx + x * len * q, y1 - fall * (q - 0.3 * q * q * q)];   // (the tip lifts again)
      P.blade(cx, y1, ...at(0.85), 1.1, 0.6, 0.12, 0, 0.5);
      for (let k = 0; k < K; k++) {
        const q = (k + 0.7) / K, s = s0 + k, [px, py] = at(q), j = hash(s, 94), side = x < 0 ? -1 : 1, last = k === K - 1;
        // a twig: hanging off the limb and a little outwards, longest in its middle; the last one is the limb's own tip
        const a = last ? side * (1.95 - 1.2 * up) * Math.min(1, 0.4 + Math.abs(x)) : Math.PI - side * (0.25 + 0.55 * Math.abs(x) * q + 0.7 * up) + (j - 0.5) * 0.9, L = (last ? 0.24 + 0.2 * up : 0.12 + 0.2 * Math.sin(Math.PI * Math.min(1, q + 0.15))) * (r * 0.62 + H * 0.022) * (0.75 + 0.6 * j), dx = Math.sin(a), dy = Math.cos(a);
        // (what hangs near the stem is in the shade of the tier above)
        const lit = dim * (0.14 + 0.37 * q * (0.35 + 0.65 * j) * (1 - 0.2 * up)), young = clamp01(q * 1.1 - 0.78 + 0.25 * j) * (z > -0.3 ? 1 : 0.4);
        P.blade(px, py, px + dx * L, py + dy * L, 1, 0.45, lit * 0.7, 0, 0.5 + 0.3 * dx);
        for (let n = 0; n < FROND; n++) for (const e of [-1, 1]) {
          const u = (n + 0.5) / FROND, nl = (2.7 + 1.7 * j) * (1 - 0.4 * u) * (1 - 0.55 * t), na = a + e * (0.6 + 0.35 * hash(s * 7 + n, 95)), bx = px + dx * L * u, by = py + dy * L * u;
          P.blade(bx, by, bx + Math.sin(na) * nl, by + Math.cos(na) * nl, 0.75 - 0.2 * t, 0.3, lit * (0.8 + 0.4 * u), young * (0.5 + u), lineB(na));
        }
      }
    }
  }
}

const regions = (n) => [FOL.NEEDLE, FOL.LEAF, FOL.FERN, FOL.BURST].map(([u0, v0, u1, v1]) => [Math.round(u0 * n), Math.round(v0 * n), Math.round(u1 * n), Math.round(v1 * n)]);
// share of a part's texels that survive the cut at alpha x k
export function coverOf(px, n, [x0, y0, x1, y1], k = 1) {
  let c = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (px[(y * n + x) * 4 + 3] * k >= FOL.CUT * 255) c++;
  return c / ((x1 - x0) * (y1 - y0));
}
// fill the cut-away texels with the colour of the foliage near them, so filtering never drags in black edges
function bleed(px, n, [x0, y0, x1, y1]) {
  const T = new Float64Array(3); let m = 0; const each = (f) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) f((y * n + x) * 4); };
  each((i) => { if (px[i + 3] > 127) { T[0] += px[i]; T[1] += px[i + 1]; T[2] += px[i + 2]; m++; } });
  each((i) => { if (px[i + 3] < 8 && m) for (let c = 0; c < 3; c++) px[i + c] = T[c] / m; });
}
// The levels: [{ width, height, data }], each half the last, alpha scaled part by part to the cover of the first. pines: with
// their needles in the last part, else the spruce's crown. from: the other kind's levels, so that only that part is painted
// desert: with a juniper's scaly sprays where the leaves are
export function foliageLevels(pines = false, from = null, desert = false) {
  const n = FOL.SIZE, P = new Paint(n), R = regions(n), parts = from ? (!!from.desert === desert ? [3] : [1, 3]) : [0, 1, 2, 3];
  if (from) { P.px.set(from[0].data); for (const [x0, y0, x1, y1] of parts.map((i) => R[i])) for (let y = y0; y < y1; y++) P.px.fill(0, (y * n + x0) * 4, (y * n + x1) * 4); } else common(P, n, R);
  if (parts.includes(1)) { P.box = R[1]; (desert ? scaleSpray : spray)(P, n * 0.25, n * 0.75, n * 0.238, 1); }
  P.box = R[3];
  if (pines) { P.box = [n * 0.75, n * 0.5, n, n * 0.75]; burst(P, n * 0.875, n * 0.625, n * 0.114, 0); P.box = [n * 0.75, n * 0.75, n, n]; pinetop(P, ...P.box); } else sprucetop(P, ...P.box);
  for (const i of parts) bleed(P.px, n, R[i]);
  const want = R.map((r) => coverOf(P.px, n, r)), out = [{ width: n, height: n, data: P.px }];
  let src = P.px, sn = n;
  for (let l = 1; l < FOL.LEVELS; l++) {
    const m = sn >> 1, d = from ? from[l].data.slice() : new Uint8Array(m * m * 4), plain = new Uint8Array(m * m * 4), rs = regions(m);
    for (const i of parts) {
      const [x0, y0, x1, y1] = rs[i];
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const k = (y * m + x) * 4; let a = 0, r = 0, g = 0, b = 0;
        for (let q = 0; q < 4; q++) { const s = ((y * 2 + (q >> 1)) * sn + x * 2 + (q & 1)) * 4, A = src[s + 3] + 1; a += src[s + 3]; r += src[s] * A; g += src[s + 1] * A; b += src[s + 2] * A; }
        const A = a + 4; plain[k] = d[k] = r / A; plain[k + 1] = d[k + 1] = g / A; plain[k + 2] = d[k + 2] = b / A; plain[k + 3] = d[k + 3] = a / 4;
      }
      // the next level is averaged from the plain alpha; this one is drawn with its cover put right
      let lo = 0.25, hi = 8; for (let k = 0; k < 14; k++) { const mid = (lo + hi) / 2; if (coverOf(d, m, rs[i], mid) < want[i]) lo = mid; else hi = mid; }
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const k = (y * m + x) * 4 + 3; d[k] = Math.min(255, d[k] * hi); }
    }
    out.push({ width: m, height: m, data: d });
    src = plain; sn = m;
  }
  return Object.assign(out, { desert });
}
// what every park's texture has: the boughs and the fern
function common(P, n, R) {
  // the strip: a dim understorey of boughs (seen between the front ones), then the front row
  // near the trunk the boughs overlap into a solid dark mass, ragged where it ends
  P.box = R[0]; P.wrap = true;
  for (let y = 0; y < n * 0.17; y++) for (let x = 0; x < n; x++) { const k = (y * n + x) * 4; P.px[k] = 36; P.px[k + 1] = 0; P.px[k + 2] = 128; P.px[k + 3] = 255; }
  for (let i = 0; i < 520; i++) { const x = hash(i, 24) * n, y = n * (0.02 + 0.2 * hash(i, 25)), a = (hash(i, 26) - 0.5) * 2.2, l = 14 + 20 * hash(i, 27); P.blade(x, y, x + Math.sin(a) * l, y + Math.cos(a) * l, 2.6, 0.8, 0.16 + 0.14 * hash(i, 28), 0, 0.5 + a * 0.2); }
  const w = n / FOL.BOUGHS, H = n / 2;
  for (let i = 0; i < FOL.BOUGHS; i++) bough(P, (i + 0.98) * w, -8, H * (0.76 + hash(i, 1) * 0.1), w * 0.5, 50 + i);
  for (let y = 0; y < H; y++) for (let x = 0; x < n; x++) P.px[(y * n + x) * 4] *= 0.66;   // the back row is in the front one's shade
  for (let i = 0; i < FOL.BOUGHS; i++) bough(P, (i + 0.42 + hash(i, 2) * 0.16) * w, -8, H * (0.88 + hash(i, 1) * 0.1), w * 0.52, i);
  P.wrap = false;
  P.box = [n * 0.5, n / 2, n * 0.75, n]; frond(P, n * 0.625, n / 2 + 1, n - 4, n * 0.115, 0);
}

// one texture for each kind of conifer, painted when a park first grows it; FOL_U is what the materials read
const texs = {}; let painted = null;
export const FOL_U = { value: null };
export function foliageTexture(pines = CONIFER.pine, desert = CONIFER.desert) {
  const key = (pines ? 'pine' : 'spruce') + (desert ? '-desert' : ''); let tex = texs[key];
  if (!tex) {
    const L = painted = foliageLevels(pines, painted, desert);
    tex = texs[key] = new THREE.DataTexture(L[0].data, FOL.SIZE, FOL.SIZE, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.mipmaps = L; tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
    tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = 4; tex.colorSpace = THREE.NoColorSpace; tex.needsUpdate = true;
  }
  return (FOL_U.value = tex);
}

// ---------- geometry ----------
// Vertices carry aFol = (u, v, 1) into the texture, or for a solid part (metres round it, metres up, z): z 0 plain,
// -1 furrowed bark, -2 white bark, -3 white bark on one tree in so many (KIN_U.uBirch), -4 a gum's.
export class Leaves {
  constructor(bark = -1) { this.bark = bark; this.pos = []; this.nor = []; this.col = []; this.fol = []; }
  get tris() { return this.pos.length / 9; }
  v(p, n, c, f) { this.pos.push(p[0], p[1], p[2]); const l = Math.hypot(n[0], n[1], n[2]) || 1; this.nor.push(n[0] / l, n[1] / l, n[2] / l); this.col.push(c[0], c[1], c[2]); this.fol.push(f[0], f[1], f[2]); }
  // a cone or tube of n sides from (y0, r0) up to (y1, r1), solid. r1 0: a point. bark: the thickness its bark is wrapped
  // round (0: not bark); the same for pieces that follow one another, or the pattern breaks off at the joint
  tube(n, x0, y0, z0, r0, x1, y1, z1, r1, c0, c1, turn = 0, bark = 0) {
    const ring = (k, x, y, z, r) => { const a = turn + (k / n) * Math.PI * 2; return [x + Math.cos(a) * r, y, z + Math.sin(a) * r]; };
    const F = (k, y) => [bark ? (k / n) * 6.28 * Math.max(bark, 0.12) : 0, bark ? y : 0, bark ? this.bark : 0];
    for (let k = 0; k < n; k++) {
      const a0 = turn + (k / n) * Math.PI * 2, a1 = turn + ((k + 1) / n) * Math.PI * 2, n0 = [Math.cos(a0), 0.15, Math.sin(a0)], n1 = [Math.cos(a1), 0.15, Math.sin(a1)];
      const A = ring(k, x0, y0, z0, r0), B = ring(k + 1, x0, y0, z0, r0), C = ring(k, x1, y1, z1, r1), D = ring(k + 1, x1, y1, z1, r1);
      this.v(A, n0, c0, F(k, y0)); this.v(C, n0, c1, F(k, y1)); this.v(B, n1, c0, F(k + 1, y0));
      if (r1 > 0) { this.v(B, n1, c0, F(k + 1, y0)); this.v(C, n0, c1, F(k, y1)); this.v(D, n1, c1, F(k + 1, y1)); }
    }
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
  // its part of the texture, and how far up that the cards start (a tree's top only)
  crown(n, y0, y1, r, turn, inner, outer, seed, part, [w0, KINK, w1, TIP], from = 0) {
    const U = part, m = 0.004, v0 = U[1] + m, v1 = U[3] - m, um = (U[0] + U[2]) / 2, uw = (U[2] - U[0]) / 2 - m, past = from >= KINK, low = past ? w1 + (TIP - w1) * (from - KINK) / (1 - KINK) : w0 + (w1 - w0) * from / KINK;
    for (let k = 0; k < n; k++) {
      const a = turn + (k / n) * Math.PI, ca = Math.cos(a), sa = Math.sin(a), off = (hash(seed + k, 71) - 0.5) * 0.16 * r, flip = k % 2 ? -1 : 1;
      const V = [[-low, from], [low, from], ...(past ? [] : [[w1, KINK], [-w1, KINK]]), [TIP, 1], [-TIP, 1]].map(([i, j]) => { const s = i * r; return [[ca * s - sa * off, y0 + (y1 - y0) * j, sa * s + ca * off], [ca * i * 0.8, 0.45 + j * 0.6, sa * i * 0.8], mixc(inner, outer, j), [um + uw * i * flip, v0 + (v1 - v0) * j, 1]]; });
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
function trunk(L, n, r0, h, r1, dark, light) {
  if (!n) return;
  if (n < 5) { L.tube(n, 0, 0, 0, r0, 0, h, 0, r1, dark, light, 0, r0); return; }
  L.tube(n, 0, -0.1, 0, r0 * 1.75, 0, 0.55, 0, r0, dark, dark, 0, r0); L.tube(n, 0, 0.55, 0, r0, 0, h, 0, r1, dark, light, 0, r0);
}

// The spruce, scale 1: a bare lower trunk (the shaded lower branches of a forest tree die off), then a slim
// crown of overlapping whorls. radius(y): the crown's outline; the camera, the peak labels and the shadows use it too.
export const SPRUCE = { BASE: 2.2, TOP: 12.6, R: 2.05, POW: 0.8, TRUNK: 0.2 };
export const spruceRadius = (y) => (y < SPRUCE.BASE || y > SPRUCE.TOP ? 0 : SPRUCE.R * Math.pow(1 - (y - SPRUCE.BASE) / (SPRUCE.TOP - SPRUCE.BASE), SPRUCE.POW));
// whorls, sides per whorl, arching boughs on the lowest `droop` whorls. whole: so many cards of the painted crown, from `from` of
// the way up it, take the place of the whorls there; stacked whorls against the sky look like paper cones
export function spruce(whorls, sides, droop, trunkSides = 4, core = 5, whole = 0, from = 0) {
  const L = new Leaves(), { BASE, TOP, R } = SPRUCE, H = TOP - BASE;
  const bark = lin('#85705c'), barkDark = lin('#5e4d3e'), heart = lin('#40362b'), inner = lin('#1f2f22'), outer = lin('#52664a');
  trunk(L, trunkSides, SPRUCE.TRUNK, BASE + (whorls ? 1.8 : 0.7), whorls ? 0.13 : 0.16, barkDark, bark);   // (no whorls to hide its end: it stops where the painted boughs are thick)
  if (core) L.tube(core, 0, BASE + 1.1, 0, R * 0.2, 0, whole ? BASE + H * (from + 0.1) : TOP - 1.2, 0, 0, heart, inner, 0.4);   // (its foot is seen from under the tree: the trunk going on up)
  if (whole) L.crown(whole, BASE - 0.75, TOP, R * 1.1, 0.5, mixc(inner, outer, 0.6), outer, 5, FOL.BURST, SPRUCETOP.SHAPE, from);
  for (let i = 0; i < whorls && (!whole || i / whorls < from + 0.12); i++) {
    const t = i / whorls, y = BASE + H * t * (0.97 - 0.02 * t), r = Math.max(0.42, spruceRadius(y)) * (0.93 + 0.14 * hash(i, 13)), h = r * 0.62 + (H / whorls) * 0.75;
    const lift = 0.8 + 0.3 * t;                                         // the crown lightens toward the top
    L.skirt(Math.max(4, t > 0.7 ? sides - 2 : sides), Math.min(TOP, y + h), y, r, t > 0.6 ? 1 : 2, i * golden, inner.map((v) => v * lift), outer.map((v) => v * lift), i, i < droop ? 0.16 : 0);
  }
  return L.geometry();
}

// The pine (ponderosa, Jeffrey, stone, radiata), as tall as the spruce at scale 1: a long bare trunk with orange plates of
// bark, then an open crown of needle tufts at the ends of a few heavy limbs, widest in its upper half and round on top.
// SHAPE: the outline's radius from BASE to TOP, as shares of R
export const PINE = { BASE: 4.7, TOP: 12.6, R: 2.15, TRUNK: 0.23, SHAPE: [0.62, 0.95, 1, 0.86, 0.5, 0.12] };
export const pineRadius = (y) => { if (y < PINE.BASE || y > PINE.TOP) return 0; const t = (y - PINE.BASE) / (PINE.TOP - PINE.BASE) * (PINE.SHAPE.length - 1), i = Math.min(PINE.SHAPE.length - 2, Math.floor(t)); return PINE.R * (PINE.SHAPE[i] + (PINE.SHAPE[i + 1] - PINE.SHAPE[i]) * (t - i)); };
// tufts, cards in each, how many have their limb drawn, size: of the tufts (fewer: bigger)
// whole: so many cards of the whole crown painted on one, for a tree further off (with a few tufts round it, or none)
export function pine(tufts, cards, limbs, size = 1, trunkSides = 4, whole = 0) {
  const L = new Leaves(), { BASE, TOP } = PINE, H = TOP - BASE, heart = [0, BASE + H * 0.35, 0];
  const bark = lin('#ab8a70'), barkDark = lin('#735646'), inner = lin('#33452b'), outer = lin('#61764a');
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
  FORK: { Y: 2.9, R: [0.2, 0.135], LIMBS: [[5, 2.75], [4, 3.05], [1, 3.4], [3, 3.75], [2, 4.05]] },
  ONE: [0, 6.1, 0, 2.2], BARK: -1, PAINT: ['#a09585', '#75695b', '#2a3627', '#506547', '#71845f'],   // bark at the crown and at the foot, leaves deep inside, outside, on top (greyer than they come out: a warm sun and the light through the leaves turn them yellow)
};
// The others that grow in some places (src/kin.js), built the same way
// aspen: one thin stem, white with black eyes, dead straight to the top, and a small crown on its upper half
export const ASPENS = { ...LEAFY, C: [0, 6.75, 0], R: [1.75, 2.75, 1.75], CARD: 1.2, BARK: -2, PAINT: ['#d2cfc2', '#c6c3b6', '#313d26', '#627745', '#87985a'],
  LOBES: [[0.05, 8.55, 0, 0.75], [0.5, 7.6, 0.25, 0.85], [-0.5, 7.45, -0.2, 0.85], [0.1, 6.75, -0.6, 0.9], [0.55, 6.05, 0.4, 0.85], [-0.6, 5.95, 0.35, 0.85], [0.1, 5.05, -0.15, 0.75]],
  FEW: [[0.05, 8.1, 0, 1.05], [0.42, 6.7, 0.25, 1.15], [-0.42, 6.0, -0.25, 1.15]], ONE: [0, 6.7, 0, 1.75],
  FORK: { Y: 4.7, R: [0.135, 0.095], LIMBS: [[6, 4.4], [5, 5.0], [4, 5.3], [3, 5.9]] } };
// gum: a tall smooth trunk, forking high into long limbs, each with its own clump of leaves and sky between them
export const GUMS = { ...LEAFY, C: [0, 7.25, 0], R: [2.55, 2.2, 2.55], CARD: 1.35, BARK: -4, PAINT: ['#c9bca6', '#a08c76', '#2c3526', '#56664a', '#76825f'],
  LOBES: [[0.25, 8.6, 0.05, 0.9], [1.45, 7.75, 0.5, 0.95], [-1.3, 8.0, 0.65, 0.9], [-0.55, 7.35, -1.45, 0.95], [0.75, 6.4, 1.45, 0.75], [-1.7, 6.6, -0.45, 0.75], [1.2, 6.75, -1.1, 0.8]],
  FEW: [[0.2, 8.3, 0, 1.2], [1.2, 7.0, 0.5, 1.25], [-1.1, 7.1, -0.45, 1.3]], ONE: [0, 7.2, 0, 2.1],
  FORK: { Y: 4.0, R: [0.215, 0.145], LIMBS: [[5, 3.75], [4, 4.1], [6, 4.5], [3, 4.8], [1, 5.2], [2, 5.6]] } };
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
export function leafyTree(cards, { lobes = LEAFY.LOBES.length, size = 1, trunkSides = 4, limbs = true, kind = 'maple' } = {}) {
  const K = KINDS[kind], L = new Leaves(K.BARK), { C, R } = K, [bark, barkDark, deep, leaf, top] = K.PAINT.map(lin);
  // the trunk narrows all the way up into the top lobe; limbs leave it one above the other, out first and then up
  if (limbs) {
    const F = K.FORK, [tx, ty, tz] = K.LOBES[0];
    trunk(L, trunkSides, F.R[0], F.Y, F.R[1], barkDark, bark);
    L.tube(trunkSides, 0, F.Y, 0, F.R[1], tx, ty - 0.2, tz, 0.03, bark, barkDark, 0, F.R[0]);
    for (const [i, y0] of F.LIMBS) {
      const [x, y, z] = K.LOBES[i], r = F.R[1] * 0.68, k = 0.5, ky = y0 + (y - y0) * 0.36;
      L.tube(3, 0, y0 - 0.12, 0, r, x * k, ky, z * k, r * 0.68, bark, bark, i, r); L.tube(3, x * k, ky, z * k, r * 0.68, x * 0.85, y + 0.1, z * 0.85, 0.02, bark, barkDark, i, r);
    }
  } else if (lobes > 1 && trunkSides) {
    // a little way off it forks as well, three limbs into its three lobes, each a plain spike: a bare pole under a crown looks like a lollipop
    const F = K.FORK; trunk(L, trunkSides, F.R[0], F.Y, F.R[1], barkDark, bark);
    K.FEW.forEach(([x, y, z], i) => L.tube(3, 0, F.Y - 0.25 + (i === 0 ? 0 : 0.15 * i), 0, F.R[1] * (i ? 0.72 : 0.95), x * 0.8, y + 0.2, z * 0.8, 0, bark, barkDark, i, F.R[0]));
  } else trunk(L, trunkSides, K.FORK.R[0], 5.6, 0.07, barkDark, bark);
  const tint = (p, k) => { const up = (p[1] - C[1]) / R[1]; return mixc(deep, up > 0 ? mixc(leaf, top, Math.min(1, up)) : leaf, clamp01(k)); };
  // few lobes: bigger ones, over the same outline
  const list = lobes >= K.LOBES.length ? K.LOBES : lobes > 1 ? K.FEW : [K.ONE];
  list.forEach(([lx, ly, lz, lr], q) => {
    // far away: an eight-faced lump
    const hr = lr, X = [[1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1]], at = (d) => [lx + d[0] * hr, ly + d[1] * hr, lz + d[2] * hr], tone = 0.86 + 0.28 * hash(q, 29);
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
  const L = new Leaves(), { FOOT, STEMS, SIZE } = JUNIPER, { C, R } = LEAFY, T = JUNIPER.TINT, un = (hex) => lin(hex).map((v, i) => v / T[i]);   // (the tint is for the broadleaf's green)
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
export function shrubGeometry() {
  const L = new Leaves(), deep = lin('#1f2b19'), leaf = lin('#4a5f37'), lit = lin('#738354'), heart = [0, 0.05, 0];
  const tint = (p) => mixc(deep, mixc(leaf, lit, clamp01((p[1] - 0.4) * 1.1)), clamp01(0.1 + p[1] * 1.2 + Math.hypot(p[0], p[2]) * 0.12));
  let i = 0;
  SHRUB_TIERS.forEach(([n, y, r, up, s], t) => {
    for (let k = 0; k < n; k++, i++) {
      const h = hash(i, 17), h2 = hash(i, 18), h3 = hash(i, 20), a = ((k + 0.5 * h) / n) * Math.PI * 2 + t * golden, u = up * (0.7 + 0.6 * h3), l = Math.hypot(1, u), out = r * (t ? 0.6 + 0.8 * h2 : 0.85 + 0.3 * h2);
      L.card([Math.cos(a) * out, y + (h - 0.5) * (t ? 0.2 : 0.05), Math.sin(a) * out], [Math.cos(a) / l, u / l, Math.sin(a) / l], s * (0.88 + 0.3 * h2), h3 * 6.28, FOL.LEAF, heart, tint, 0.8);
    }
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
export const TREE_FERN = { TALL: 2.3, TRUNK: 0.13, FRONDS: 17, SEG: 4, LEN: 2.6, WIDTH: 0.4, YOUNG: 3, DEAD: 4, SUNK: 0.35 };
export function treeFernGeometry() {
  const T = TREE_FERN, L = new Leaves(), base = lin('#32491f'), tip = lin('#6b8743'), dry = [lin('#4a3826'), lin('#806444')], m = 0.004, U = FOL.FERN;
  L.tube(5, 0, -T.SUNK, 0, T.TRUNK * 1.5, 0, 0.7, 0, T.TRUNK, lin('#5b4836'), lin('#7a6248'), 0, 0.16); L.tube(5, 0, 0.7, 0, T.TRUNK, 0, T.TALL, 0, T.TRUNK * 1.15, lin('#7a6248'), lin('#5e4a34'), 0, 0.16);
  const N = T.FRONDS + T.YOUNG + T.DEAD;
  for (let f = 0; f < N; f++) {
    const young = f >= T.FRONDS && f < T.FRONDS + T.YOUNG, dead = f >= T.FRONDS + T.YOUNG, a = f * golden, ca = Math.cos(a), sa = Math.sin(a), h = hash(f, 121), h2 = hash(f, 122);
    const len = T.LEN * (young ? 0.45 : dead ? 0.55 : 0.82 + 0.3 * h), up = young ? 1.25 : dead ? -0.7 : 0.5 + 0.6 * h2, fall = young ? 0.5 : dead ? 0.8 : 1.35 + 0.35 * h, wide = T.WIDTH * (young ? 0.6 : dead ? 0.55 : 1), SEG = young || dead ? 2 : T.SEG;
    // along a curve that leaves the crown at angle up and turns down by fall on its way
    const at = (t) => { let x = 0.05, y = T.TALL - (dead ? 0.12 : 0); const n = 12; for (let i = 0; i < n * t - 1e-6; i++) { const e = up - fall * ((i + 0.5) / n); x += Math.cos(e) * len / n; y += Math.sin(e) * len / n; } return [ca * x, y, sa * x]; };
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
// HEART: how much of the way the dark heart of a spruce goes.
export const FOLD = { FAT: 0.45, CROWN: 7, HEART: 0.66 };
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

export const LOOK = { GAIN: 2.4, TIP: [1.4, 1.22, 0.8], TURN: 1.1, EDGE_ON: [0.14, 0.42], LENS: [2.6, 5] };   // LENS: m from the camera over which a spruce's boughs come in
// how far a corner of a tree's leaves at p (from the eye) is folded back to the trunk, 0..1. A spruce's bough goes sooner:
// right at the camera it is a sheaf of green streaks across the sky. (JS twin of the shader's)
export const folded = (p, needles, S = SEE) => S[3] < 0.5 ? 0 : Math.max(seeHole(p, S, FOLD.FAT) / (1 - WINDOW.KEEP), needles ? 1 - ss(...LOOK.LENS, Math.hypot(...p)) : 0);
export const foldReach2 = (S = SEE) => 2 * (S[0] ** 2 + S[1] ** 2 + S[2] ** 2 + FOLD.CROWN ** 2);   // (R + CROWN)^2 <= 2 R^2 + 2 CROWN^2
export const FOLD_GLSL = `
float foldReach2() { return 2.0 * dot(uSee.xyz, uSee.xyz) + ${f2(2 * FOLD.CROWN ** 2)}; }
float folded(vec3 p, bool needles) { return uSee.w < 0.5 ? 0.0 : max(seeHole(p, ${f2(FOLD.FAT)}) / ${f2(1 - WINDOW.KEEP)}, needles ? 1.0 - smoothstep(${LOOK.LENS.map(f2).join(', ')}, length(p)) : 0.0); }`;

// ---------- the material's part ----------
// m from the eye: bark detail fades out by BARK
export const BARK = 32;
// and where a pixel covers this much of the way from one furrow to the next: on a thin limb they broke up into the rungs of a ladder
export const FURROW = { A: 12, FADE: [0.3, 0.7] };
// Up close a painted needle is a blade 3 cm wide, like a maple leaf's lobe. Where one of its texels covers more than a
// pixel (FADE: texels a pixel, gone by the second), it splits along its own way into STRANDS a texel, SHORT as long;
// CUT: how deep the gaps bite, LIT: from the shade between two needles to a needle's lit side.
export const NEEDLES = { FADE: [0.95, 1.5], STRANDS: 0.85, SHORT: 0.12, CUT: 1.5, LIT: [0.4, 1.35] };
// White bark (birch, aspen) and a gum's. Both fade to their plain mean like the furrows do; the light and shade the
// geometry gives the trunk stays (its own colour, over what its bark is on average)
export const WHITE = { BARK: [0.6, 0.585, 0.52], INK: [0.045, 0.04, 0.035], EYES: [2.6, 1.35], FOOT: [0.25, 1.5] };
export const GUM = { CREAM: [0.6, 0.53, 0.42], GREY: [0.3, 0.27, 0.23], RUST: [0.33, 0.2, 0.12], FOOT: [0.7, 2.1] };
const v3 = (a) => `vec3(${a.map((v) => v.toFixed(3)).join(', ')})`;
export const SMOOTH_BARK = `
        float sd = dot(vFogV, vFogV), near = (1.0 - smoothstep(${(BARK * BARK * 0.5).toFixed(1)}, ${(BARK * BARK * 2).toFixed(1)}, sd)) * (1.0 - smoothstep(0.35, 0.9, fwidth(vFol.x) * 7.0)), tone = clamp(dot(diffuseColor.rgb, vec3(0.333)) * 1.9, 0.62, 1.12);
        vec2 sp = vFol.xy;
        if (vFol.z > -3.0) {
          vec3 white = ${v3(WHITE.BARK)}; float ink = 0.1;
          if (near > 0.0) {
            // fine lines across it, and where limbs fell off, black eyes with a brow
            float line = smoothstep(0.7, 0.86, fvn(vec2(sp.x * 7.0, sp.y * 34.0))) * 0.45;
            vec2 e = sp * vec2(${WHITE.EYES.map(f2).join(', ')}), c = floor(e), o = vec2(fvh(c + 3.7), fvh(c + 9.1)) * 0.5 + 0.25, d = (e - c - o) / vec2(0.27, 0.085);
            float has = step(0.42, fvh(c + 1.3)), eye = 1.0 - smoothstep(0.55, 1.05, length(d)), brow = 1.0 - smoothstep(0.1, 0.42, abs(d.y - 1.5 + 0.75 * d.x * d.x) + 0.35 * max(0.0, abs(d.x) - 1.2));
            ink = mix(ink, max(line, max(eye, brow * 0.75) * has), near); white *= mix(1.0, 0.86 + 0.28 * fvn(sp * vec2(3.0, 1.1)), near);
          }
          // the foot of an old one is black and cracked
          ink = max(ink, (1.0 - smoothstep(${WHITE.FOOT.map(f2).join(', ')}, sp.y + (fvn(sp * vec2(5.0, 2.2)) - 0.5) * 1.1)) * (0.55 + 0.4 * fvn(sp * vec2(14.0, 2.0))));
          diffuseColor.rgb = mix(white, ${v3(WHITE.INK)}, ink) * tone;
        } else {
          // strips of old bark hang on to a smooth cream trunk, rust-coloured where they have just gone
          float a = fvn(vec2(sp.x * 5.0 + sin(sp.y * 0.9) * 0.5, sp.y * 0.55)), b = fvn(vec2(sp.x * 11.0, sp.y * 0.9) + 17.0);
          vec3 own = mix(${v3(GUM.CREAM)}, ${v3(GUM.GREY)}, mix(0.4, smoothstep(0.48, 0.6, a), max(near, 0.35)));
          own = mix(own, ${v3(GUM.RUST)}, 0.7 * smoothstep(0.66, 0.8, b) * near);
          float foot = 1.0 - smoothstep(${GUM.FOOT.map(f2).join(', ')}, sp.y + (a - 0.5) * 1.6);
          own = mix(own, ${v3(GUM.RUST)} * (0.45 + 0.75 * mix(0.5, fvn(sp * vec2(13.0, 1.2)), near)), foot * 0.85);
          diffuseColor.rgb = own * tone;
        }`;
// Cuts and colours the foliage of a lit, vertex-coloured material (call inside onBeforeCompile). Both faces of a
// spray are lit alike, by the crown's soft normal, turned a little by the way each twig faces.
// window: false for what gets out of the way as a whole (src/understory.js)
export function wearFoliage(sh, window = true) {
  foliageTexture(); sh.uniforms.uFol = FOL_U; sh.uniforms.uSee = SEE_U; sh.uniforms.uBirch = KIN_U.uBirch; wearFall(sh, !window); sh.uniforms.wetP = WET_U;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aFol;\nvarying vec3 vFol, vFall;\nvarying float vSnow;\nuniform float uBirch;\nuniform vec4 wetP;' + FALL_GLSL)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      vFol = aFol; vFall = vec3(-1.0); vSnow = 0.0;
      // in winter: snow on the upper side of a bough and in the forks (> 0), and leaves are gone but for the twigs (-1)
      if (wetP.w > 0.0) { vec3 up = objectNormal; float lift = 0.0;   // (a few big cards stand for a tree further off, and they stand upright)
        #ifdef USE_INSTANCING
          up = mat3(instanceMatrix) * up; lift = ${f2(SNOW.LIFT[2])} * smoothstep(${SNOW.LIFT.slice(0, 2).map((v) => v.toFixed(1)).join(', ')}, distance(instanceMatrix[3].xyz, cameraPosition));
        #endif
        vSnow = wetP.w * (aFol.z > 0.5 && aFol.y > ${FOL.NEEDLE[3].toFixed(2)} && aFol.x < ${FOL.BURST[0].toFixed(2)}${window ? '' : ' && length(instanceMatrix[1]) < ' + FALL.UPRIGHT.toFixed(2) + ' * length(instanceMatrix[0])'} ? -1.0 : smoothstep(-0.2, 0.9, normalize(up).y + lift) + lift * 0.4); }
      #ifdef USE_INSTANCING
        #ifdef USE_INSTANCING_COLOR
          // in fall: which colour has this one turned? (src/autumn.js; junipers and sagebrush, known by their tint, never do)
          if (aFol.z > 0.5) { bool needles = aFol.y < ${FOL.NEEDLE[3].toFixed(2)} || aFol.x > ${FOL.BURST[0].toFixed(2)}; if (needles || ${window ? 'instanceColor.b > instanceColor.r * 0.76' : `instanceColor.b < 1.06 && length(instanceMatrix[1]) < ${FALL.UPRIGHT.toFixed(2)} * length(instanceMatrix[0])`}) vFall = fallOf(instanceMatrix[3].xz, needles); }
        #endif
        // is this one of the birches? (by where it stands)
        if (aFol.z < -2.5 && aFol.z > -3.5) { vec2 w = fract(instanceMatrix[3].xz * vec2(${BIRCH_DRAW.PER_M.map((v) => v.toFixed(4)).join(', ')})); vFol.z = fract(dot(vec3(w, w.x * w.y), vec3(${BIRCH_DRAW.MIX.map((v) => v.toFixed(1)).join(', ')}))) < uBirch ? -2.0 : -1.0; }
      #endif`);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vFol, vFall; varying float vSnow; uniform sampler2D uFol; vec4 fol; float leafy;
      ${TURN_GLSL}
      float fvh(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
      float fvn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(fvh(i), fvh(i + vec2(1, 0)), f.x), mix(fvh(i + vec2(0, 1)), fvh(i + vec2(1, 1)), f.x), f.y); }` + SEE_GLSL)
    .replace('#include <color_fragment>', `#include <color_fragment>
      fol = texture2D(uFol, vFol.xy); leafy = step(0.5, vFol.z);
      diffuseColor.rgb *= mix(vec3(1.0), fol.r * ${f2(LOOK.GAIN)} * mix(vec3(1.0), vec3(${LOOK.TIP.map(f2).join(', ')}), fol.g), leafy);
      if (leafy > 0.5) diffuseColor.rgb = turnLeaf(diffuseColor.rgb, vFall);
      diffuseColor.a = mix(1.0, fol.a, leafy);
      if (vSnow < 0.0) { 
        // twigs: crooked lines fanning out along the spray, side twigs between them; none thinner than half a pixel, and where
        // they stand closer than a few pixels every other one is left out (a haze of dots is what it would be)
        vec2 tp = vFol.xy * ${SNOW.TWIGS.toFixed(1)}; float tn1 = 0.5 + 0.5 * sin(tp.y * 1.9 + 2.0 * sin(tp.x * 0.7)), tn2 = 0.5 + 0.5 * sin(tp.x * 1.7 + 2.0 * sin(tp.y * 0.8 + 1.0)); vec2 tq = vec2(tp.x + tp.y * 0.3 + tn1 * 1.4, tp.y * 0.9 - tp.x * 0.75 + tn2 * 1.6), tw = fwidth(tq);
        float coarse = tw.x > 0.22 ? 0.5 : 1.0; tq *= coarse; tw *= coarse; vec2 tl = abs(fract(tq) - 0.5);
        float twig = max(step(tl.x, max(0.05, tw.x * 0.5)), step(tl.y, max(0.035, tw.y * 0.42)) * step(0.5, tn1)) * (1.0 - step(0.45, max(tw.x, tw.y)));
        diffuseColor.rgb = mix(diffuseColor.rgb, ${v3(SNOW.TWIG)} * (0.75 + 0.6 * fol.r) * mix(1.0, ${f2(SNOW.HAZE)}, smoothstep(0.12, 0.34, max(tw.x, tw.y) / coarse)), -vSnow); diffuseColor.a *= mix(1.0, twig, -vSnow); if (vSnow < -0.5) leafy = 0.0; }
      else if (vSnow > 0.0 && leafy > 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, ${v3(SNOW.WHITE)}, ${f2(SNOW.NEEDLES)} * smoothstep(0.42, 0.95, vSnow * (0.3 + 0.95 * fol.r + 0.35 * fol.g)));
      if (leafy > 0.5 && (vFol.y < ${FOL.NEEDLE[3].toFixed(2)} || vFol.x > ${FOL.BURST[0].toFixed(2)})) {
        vec2 folP = vFol.xy * ${FOL.SIZE.toFixed(1)}, folW = fwidth(folP); float fineN = dot(folW, folW);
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
      float barkW = fwidth(vFol.x) * ${FURROW.A.toFixed(1)};
      if (vFol.z < -1.5) {
        ${SMOOTH_BARK}
      } else if (vFol.z < -0.5) {
        // bark: long plates with dark furrows winding up between them, a little moss low down
        // (past BARK metres it is finer than a pixel: the plain mean of it)
        float bk = 0.5, bd = dot(vFogV, vFogV);
        if (bd < ${(BARK * BARK).toFixed(1)} && barkW < ${f2(FURROW.FADE[1])}) {
          vec2 bp = vFol.xy * vec2(${FURROW.A.toFixed(1)}, 0.75); bp.x += sin(vFol.y * 1.9) * 0.4;
          float ba = abs(fvn(bp) * 2.0 - 1.0), bb = fvn(bp * vec2(1.9, 4.6) + 5.0);   // (a furrow where the first passes a half)
          bk = mix(smoothstep(-0.12, 0.5, ba) * 0.5 + (bb - 0.5) * 0.6 + 0.2, 0.5, max(smoothstep(${(BARK * BARK * 0.3).toFixed(1)}, ${(BARK * BARK).toFixed(1)}, bd), smoothstep(${FURROW.FADE.map(f2).join(', ')}, barkW)));
        }
        diffuseColor.rgb *= 0.5 + 0.95 * smoothstep(0.2, 0.8, bk);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.06, 0.085, 0.025), 0.55 * smoothstep(0.55, 0.8, bk) * (1.0 - smoothstep(0.2, 1.6, vFol.y)));
      }${window ? `
      #ifdef USE_FOG
        if (leafy < 0.5 && dot(vFogV, vFogV) < seeReach2() && seeHole(vFogV, 0.0) > seeDots(gl_FragCoord.xy)) diffuseColor.a = 0.0;
      #endif` : ''}`)
    .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
      normal = normalize(vNormal);
      normal = normalize(normal + normalize(cross(normal, viewMatrix[1].xyz) + vec3(1e-5)) * (fol.b - 0.5) * ${f2(LOOK.TURN)} * leafy);`);
}
// smooth: the frame has MSAA (Medium and up), so the cut-out edges are smoothed by it; without, a hard cut
export const foliageParams = (smooth) => ({ vertexColors: true, side: THREE.DoubleSide, alphaTest: FOL.CUT, alphaToCoverage: !!smooth });
