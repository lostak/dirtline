// The painter of the foliage texture (src/foliage.js says what is on it). Kept apart from three.js: the tile worker runs it, so
// that a phone starting a ride does not stand still for it.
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
const golden = Math.PI * (3 - Math.sqrt(5));
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const hash = (i, k = 0) => { let h = (i * 374761393 + k * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// The spruce, scale 1: a bare lower trunk (the shaded lower branches of a forest tree die off), then a slim
// crown of overlapping whorls. radius(y): the crown's outline; the camera, the peak labels and the shadows use it too.
export const SPRUCE = { BASE: 2.2, TOP: 12.6, R: 2.05, POW: 0.8, TRUNK: 0.17 };
export const spruceRadius = (y) => (y < SPRUCE.BASE || y > SPRUCE.TOP ? 0 : SPRUCE.R * Math.pow(1 - (y - SPRUCE.BASE) / (SPRUCE.TOP - SPRUCE.BASE), SPRUCE.POW));

// The pine (ponderosa, Jeffrey, stone, radiata), as tall as the spruce at scale 1: a long bare trunk with orange plates of
// bark, then an open crown of needle tufts at the ends of a few heavy limbs, widest in its upper half and round on top.
// SHAPE: the outline's radius from BASE to TOP, as shares of R
export const PINE = { BASE: 4.7, TOP: 12.6, R: 2.15, TRUNK: 0.19, SHAPE: [0.62, 0.95, 1, 0.86, 0.5, 0.12] };
export const pineRadius = (y) => { if (y < PINE.BASE || y > PINE.TOP) return 0; const t = (y - PINE.BASE) / (PINE.TOP - PINE.BASE) * (PINE.SHAPE.length - 1), i = Math.min(PINE.SHAPE.length - 2, Math.floor(t)); return PINE.R * (PINE.SHAPE[i] + (PINE.SHAPE[i + 1] - PINE.SHAPE[i]) * (t - i)); };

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
    const bw = bx1 - bx0, iL = 1 / Math.sqrt(L2), far = (Math.max(w0, w1, belly) + 0.5) ** 2;
    for (let y = ya; y <= yb; y++) {
      // of this row, only what lies near enough to the blade's line: the box round a slanting blade is mostly empty
      let x0r = xa, x1r = xb; if (dy > 1e-3 || dy < -1e-3) { const m = x0 - 0.5 + (y + 0.5 - y0) * dx / dy, r = W * Math.sqrt(L2) / Math.abs(dy) + 0.01; x0r = Math.max(xa, Math.floor(m - r)); x1r = Math.min(xb, Math.ceil(m + r)); }
      for (let x = x0r; x <= x1r; x++) {
        const ex = x + 0.5 - x0, ey = y + 0.5 - y0;
        let t = (ex * dx + ey * dy) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const qx = ex - dx * t, qy = ey - dy * t, d2 = qx * qx + qy * qy; if (d2 >= far) continue;     // (most of the box round a slanting blade)
        const d = Math.sqrt(d2);
        const w = belly ? belly * Math.sin(Math.PI * Math.min(1, 0.08 + t * 0.92)) : w0 + (w1 - w0) * t;
        const c = clamp01(w - d + 0.5); if (c <= 0) continue;
        const k = (y * n + (wrap ? bx0 + ((((x - bx0) % bw) + bw) % bw) : x)) * 4, a0 = px[k + 3] / 255, a = c + a0 * (1 - c);
        // a leaf folds along its rib: one half lighter than the other
        const side = belly ? ((ex * dy - ey * dx) * iL > 0 ? 1.12 : 0.9) : 1, f = c / a;
        px[k] += (Math.min(255, r * side * 255) - px[k]) * f; px[k + 1] += (g * 255 - px[k + 1]) * f; px[k + 2] += (b * 255 - px[k + 2]) * f; px[k + 3] = a * 255;
      }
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
export function foliageLevels(...a) { const it = foliageSteps(...a); let r; do r = it.next(); while (!r.done); return r.value; }
// ... a piece at a time: in the tile worker the ground of a ride about to start goes between them
export function* foliageSteps(pines = false, from = null, desert = false) {
  const n = FOL.SIZE, P = new Paint(n), R = regions(n), parts = from ? (!!from.desert === desert ? [3] : [1, 3]) : [0, 1, 2, 3];
  if (from) { P.px.set(from[0].data); for (const [x0, y0, x1, y1] of parts.map((i) => R[i])) for (let y = y0; y < y1; y++) P.px.fill(0, (y * n + x0) * 4, (y * n + x1) * 4); } else yield* common(P, n, R);
  yield;
  if (parts.includes(1)) { P.box = R[1]; (desert ? scaleSpray : spray)(P, n * 0.25, n * 0.75, n * 0.238, 1); yield; }
  P.box = R[3];
  if (pines) { P.box = [n * 0.75, n * 0.5, n, n * 0.75]; burst(P, n * 0.875, n * 0.625, n * 0.114, 0); P.box = [n * 0.75, n * 0.75, n, n]; pinetop(P, ...P.box); } else sprucetop(P, ...P.box);
  yield;
  for (const i of parts) { bleed(P.px, n, R[i]); yield; }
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
      yield;
    }
    out.push({ width: m, height: m, data: d });
    src = plain; sn = m;
  }
  return Object.assign(out, { desert });
}
// what every park's texture has: the boughs and the fern
function* common(P, n, R) {
  // the strip: a dim understorey of boughs (seen between the front ones), then the front row
  // near the trunk the boughs overlap into a solid dark mass, ragged where it ends
  P.box = R[0]; P.wrap = true;
  for (let y = 0; y < n * 0.17; y++) for (let x = 0; x < n; x++) { const k = (y * n + x) * 4; P.px[k] = 36; P.px[k + 1] = 0; P.px[k + 2] = 128; P.px[k + 3] = 255; }
  for (let i = 0; i < 520; i++) { const x = hash(i, 24) * n, y = n * (0.02 + 0.2 * hash(i, 25)), a = (hash(i, 26) - 0.5) * 2.2, l = 14 + 20 * hash(i, 27); P.blade(x, y, x + Math.sin(a) * l, y + Math.cos(a) * l, 2.6, 0.8, 0.16 + 0.14 * hash(i, 28), 0, 0.5 + a * 0.2); }
  const w = n / FOL.BOUGHS, H = n / 2;
  for (let i = 0; i < FOL.BOUGHS; i++) { bough(P, (i + 0.98) * w, -8, H * (0.76 + hash(i, 1) * 0.1), w * 0.5, 50 + i); yield; }
  for (let y = 0; y < H; y++) for (let x = 0; x < n; x++) P.px[(y * n + x) * 4] *= 0.66;   // the back row is in the front one's shade
  for (let i = 0; i < FOL.BOUGHS; i++) { bough(P, (i + 0.42 + hash(i, 2) * 0.16) * w, -8, H * (0.88 + hash(i, 1) * 0.1), w * 0.52, i); yield; }
  P.wrap = false;
  P.box = [n * 0.5, n / 2, n * 0.75, n]; frond(P, n * 0.625, n / 2 + 1, n - 4, n * 0.115, 0);
}
