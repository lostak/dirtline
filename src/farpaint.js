// The far forest's trees (src/farforest.js), painted once in a small texture: a tree on its own, and stands of a few
// crowns one behind another for where the woods are thick, of spruce, pine and broadleaf. Pure, so the tests can look at
// them. Red: how lit (a half: the leaves' own colour); green: which crown of the stand it is, as a tone (toneOf), so that neighbours
// differ in colour as trees do; alpha: tree or sky.
export const CARD = {
  PX: 256, COLS: 4, ROWS: 2,                 // the sheet: one card a cell, first row trees on their own, second row stands
  EDGE: 4,                                  // px of sky round a card, so its neighbours don't bleed in as it shrinks
  HIGH: 1 - 3 / 256,                       // how far up a cell the drawn card reaches: within that sky
  // cell of the sheet, half width (of the card's height) for each kind: [on its own, a stand]
  BARE: 2,                                 // so many cells on from a broadleaf stands the same one in winter, its leaves gone
  spruce: [[0, 0.24], [4, 0.52]], leafy: [[1, 0.46], [5, 0.62]], pine: [[2, 0.2], [6, 0.5]],
};
// crowns of each cell: [middle, foot, top, half width], shares of the card, the furthest one first. In a stand those further back are rooted higher up the
// slope, as you see them from across a valley: all on one line, a stand was a little boat with a flat bottom
const CROWNS = {
  0: ['spruce', [[0.5, 0, 1, 0.46]]],
  1: ['leafy', [[0.5, 0, 0.98, 0.47]]],
  2: ['pine', [[0.5, 0, 1, 0.46]]],
  4: ['spruce', [[0.36, 0.2, 0.86, 0.19], [0.81, 0.17, 0.8, 0.18], [0.6, 0.1, 1, 0.24], [0.17, 0.12, 0.68, 0.16], [0.41, 0, 0.6, 0.18], [0.84, 0.07, 0.5, 0.14]]],
  5: ['leafy', [[0.33, 0.16, 0.98, 0.27], [0.72, 0.14, 0.9, 0.26], [0.5, 0.04, 0.72, 0.24], [0.2, 0.09, 0.64, 0.19], [0.8, 0, 0.58, 0.18]]],
  3: ['bare', [[0.5, 0, 0.98, 0.47]]],
  7: ['bare', [[0.33, 0.16, 0.98, 0.27], [0.72, 0.14, 0.9, 0.26], [0.5, 0.04, 0.72, 0.24], [0.2, 0.09, 0.64, 0.19], [0.8, 0, 0.58, 0.18]]],
  6: ['pine', [[0.32, 0.18, 0.95, 0.17], [0.7, 0.2, 1, 0.18], [0.51, 0.12, 0.84, 0.16], [0.17, 0.08, 0.72, 0.15], [0.85, 0.1, 0.74, 0.14], [0.4, 0, 0.56, 0.13], [0.67, 0.03, 0.52, 0.13]]],
};
const hash = (i, j) => { let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const SS = 2, N = CARD.PX * SS;             // painted at twice the size, so an edge is as soft as its share of a pixel
export const PAINT = {
  DEPTH: 1.55, MEAN: 0.385,                 // how much the light differs over a crown, and how lit a card is on the whole
  // a spruce: whorls of boughs that droop to their tips, the ones towards you lighter and lower on the card
  SPRUCE: { WHORLS: 15, BOUGHS: 9, DROOP: 0.3, NEAR: 0.17, THIN: 0.85 },
  PINE: { FOOT: 0.42, LIMBS: 26, STEM: 0.036, LEAF: 0.026, LEAVES: 70 },   // where its crown begins (src/foliage.js PINE); its limbs carry flat clouds of needles, sky between them
  LEAFY: { CLUMPS: 38, FOOT: 0.12, SIZE: [0.15, 0.34], FLAT: 0.8, LEAF: 0.021, LEAVES: 150, DEEP: 1100, UNDER: 0.38, LIT: [0.3, 0.26, 0.1] },   // how many clouds of leaves, where its crown begins; their size (of its half width) and how flat; a spray of leaves, how many to a cloud, and deep inside; how lit a cloud is below; how lit: deep in it, more towards you, more on top
  BARE: { FORK: 0.27, LIMBS: 7, DEEP: 5, STEM: 0.05, SPREAD: 0.5 },   // where its trunk forks, into how many, how often each forks again, its trunk's width (of its height)
};
// One cell, painted from the back to the front: each dab hides what is behind it. lit: how lit, -1 where there is sky.
// of(u, v): the shade that lies on the crown being painted
class Card {
  constructor() { this.lit = new Float32Array(N * N).fill(-1); this.who = new Float32Array(N * N); this.of = () => 1; this.tone = 0.5; }
  // an ellipse rx by ry round (x, y), turned so that it falls `fall` a step to the right
  dab(x, y, rx, ry, fall, light) {
    const E = CARD.EDGE * SS, top = N - E, wide = Math.max(rx, 0.6), high = Math.max(ry, 0.6), reach = high + Math.abs(fall) * wide, l = Math.max(0.02, Math.min(1, (0.3 + (light - 0.3) * PAINT.DEPTH) * 1.2 * this.of(y / (N - E))));
    for (let j = Math.max(0, Math.ceil(y - reach - 0.5)); j < Math.min(top, y + reach); j++) for (let i = Math.max(E, Math.ceil(x - wide - 0.5)); i < Math.min(N - E, x + wide); i++) {
      const a = (i + 0.5 - x) / wide, b = (j + 0.5 - y - fall * (i + 0.5 - x)) / high; if (a * a + b * b < 1) { this.lit[j * N + i] = l; this.who[j * N + i] = this.tone; }
    }
  }
}
// m, y0, H, half: its stem, its foot, its height and its half width in pixels
function spruce(c, m, y0, H, half, seed) {
  const P = PAINT.SPRUCE, W = Math.max(8, Math.round(P.WHORLS * Math.sqrt(H / N) * 1.05)), rnd = (a, b) => hash(seed * 131 + a, b);
  c.dab(m, y0 + H * 0.45, Math.max(1, half * 0.05), H * 0.5, 0, 0.08);
  for (let i = 0; i < W; i++) {
    const t = (i + 0.35) / W, y = y0 + H * t, R = half * ((1 - t) ** P.THIN * 0.97 + 0.02);
    for (let k = 0; k < P.BOUGHS; k++) {
      // from the ones behind the stem to the ones before it
      const q = (k + 0.7 * rnd(i, k)) / P.BOUGHS, near = q * 2 - 1, side = (k + i) % 2 ? 1 : -1, across = side * Math.sqrt(Math.max(0, 1 - near * near)), long = R * (0.78 + 0.34 * rnd(i, k + 20)), n = 11;
      for (let s = 1; s <= n; s++) {
        const f = s / n, x = m + across * long * f, dy = -long * (P.DROOP * f ** 1.4 + P.NEAR * (near + 1) * f), w = (R * 0.1 + 0.9) * (1.05 - 0.45 * f), l = 0.1 + 0.16 * t + (0.13 + 0.25 * f) * (0.62 + 0.38 * near) + 0.17 * (rnd(i * 9 + k, s) - 0.5);
        // (its shadow, the twigs that hang from it, and the bough's own back in the light)
        c.dab(x, y + dy - w * 1.1, w * 1.3, w * 1.1, -side * 0.35, l * 0.34);
        for (let q = 0; q < 3; q++) c.dab(x + (q - 1) * w * 0.8, y + dy - w * (0.5 + 0.7 * rnd(i * 31 + k * 7 + q, s + 40)), w * 0.4, w * 0.85, side * 0.25, l * (0.55 + 0.3 * rnd(i * 17 + k * 5 + q, s + 60)));
        c.dab(x, y + dy, w * 1.05, w * 0.5, -side * 0.35, l);
      }
    }
  }
  for (let k = 0; k < 8; k++) c.dab(m, y0 + H * (0.82 + 0.022 * k), 3.6 - 0.17 * k, H * 0.02, 0, 0.34 + 0.02 * k);   // its leader, thick enough to be seen from far off
}
function clump(c, x, y, rx, ry, n, size, base, seed) {
  c.dab(x, y - ry * 0.1, rx * 0.72, ry * 0.72, 0, base * 0.45);
  for (let k = 0; k < n; k++) {
    // sprays of leaves all over it, the upper ones last and in the light
    const v = ((k + hash(seed, k)) / n) * 2 - 1, r = Math.sqrt(Math.max(0, 1 - v * v)), u = (hash(seed + 7, k) * 2 - 1) * r;
    c.dab(x + u * rx, y + v * ry, size * (0.7 + 0.7 * hash(seed + 3, k)), size * (0.45 + 0.4 * hash(seed + 5, k)), (hash(seed + 9, k) - 0.5) * 0.9, base * (0.42 + 0.62 * (v + 1) / 2 + 0.55 * (hash(seed + 11, k) - 0.4)));
  }
}
// A pine: a bare stem, and on its limbs clouds of needles, no two the same size or height, the lower ones long and drooping, closing to a rounded top
function pine(c, m, y0, H, half, seed) {
  const P = PAINT.PINE, rnd = (a, b) => hash(seed * 131 + a, b), stem = Math.max(1.1, H * P.STEM * 0.5), limbs = Math.max(12, Math.round(P.LIMBS * Math.sqrt(H / N) * 1.05)), leaf = Math.max(0.9, half * P.LEAF);
  for (let k = 0; k < 90; k++) { const t = k / 90; c.dab(m + Math.sin(t * 5 + seed) * stem * 0.35, y0 + H * t * 0.93, stem * (1.15 - t), H * 0.016, 0, 0.13 + 0.07 * rnd(k, 9)); }
  const all = Array.from({ length: limbs }, (_, i) => { const t = Math.min(1, (i + 0.9 * rnd(i, 1)) / (limbs - 0.4)), z = rnd(i, 3), a = (i * 2.39996 + rnd(i, 5)) % 6.2832; return { i, t, z: Math.sin(a), side: t > 0.93 ? 0 : Math.cos(a), h: P.FOOT + (0.965 - P.FOOT) * t, long: half * (0.3 + 0.7 * Math.sin(Math.PI * Math.min(1, 0.3 + t * 0.7))) * (0.62 + 0.5 * z) }; }).sort((p, q) => p.z - q.z || p.i - q.i);
  for (const { i, t, z, side, h, long } of all) {
    const y = y0 + H * h, out = long * 0.72 * side, sag = H * (0.03 - 0.05 * (1 - t)) * Math.abs(side), r = Math.max(half * 0.17, long * 0.34), n = Math.round(P.LEAVES * Math.min(3, Math.max(1, half / (N * 0.14)))), base = 0.36 + 0.12 * t + 0.1 * z;
    for (let s = 1; s <= 8; s++) { const f = s / 8; c.dab(m + out * f, y + sag * f * f - H * 0.02 * (1 - f), Math.max(1, Math.abs(out) / 9), stem * (0.5 - 0.3 * f), side * 0.15, 0.13); }
    // (a cloud at the limb's end, and one or two back along it)
    for (let q = 0; q < (Math.abs(side) > 0.35 ? 3 : 1); q++) clump(c, m + out * (1 - 0.36 * q) + (rnd(i, 7 + q) - 0.5) * r * 0.5, y + sag * (1 - 0.36 * q) + (rnd(i, 11 + q) - 0.4) * r * 0.45, r * (1 - 0.16 * q) * (0.8 + 0.4 * rnd(i, 15 + q)), r * (0.36 + 0.2 * rnd(i, 19 + q)), n, leaf, base, seed * 50 + i * 3 + q);
  }
}
// A broadleaf by itself out in the open has leaves low down on every side, on a stout stem with its shade about the foot: as thin as in a wood, the stem was
// less than a pixel, and the crowns hung over a bare hill like balloons. STEM: its half width at the foot (of the crown's), SKIRT: how far down boughs hang, how many, SHADE: how wide
export const ALONE = { STEM: 0.13, SKIRT: [0.05, 0.3], BOUGHS: 9, SHADE: 0.42 };
// A broadleaf's crown is limbs, each holding out its own cloud of leaves: flat below and in the shade of the one above it, humped and in the light on top,
// with dark between them and here and there the sky. (As one ball of leaves, all of it as lit, a wood across the valley was a heap of popcorn)
function leafy(c, m, y0, H, half, seed, alone = false) {
  const P = PAINT.LEAFY, rnd = (a, b) => hash(seed * 131 + a, b), foot = y0 + H * P.FOOT, mid = foot + H * (1 - P.FOOT) * 0.5, tall = H * (1 - P.FOOT) * 0.5, stem = Math.max(1.4, half * 0.06);
  if (alone) { c.dab(m, y0 + H * 0.012, half * ALONE.SHADE, H * 0.014, 0, 0.09); for (let k = 0; k < 30; k++) c.dab(m, y0 + H * 0.34 * k / 30, half * ALONE.STEM * (1.1 - 0.55 * k / 30), H * 0.016, 0, 0.12); }
  // how far out its crown reaches at an angle, a share of the round: no two sides alike
  const reach = (a) => 0.96 + 0.07 * Math.sin(a * 2 + 6.3 * rnd(1, 90)) + 0.07 * Math.sin(a * 3 + 6.3 * rnd(2, 90)) + 0.05 * Math.sin(a * 5 + 6.3 * rnd(3, 90));
  for (let k = 0; k < 24; k++) c.dab(m, y0 + H * 0.4 * k / 24, stem * (1.15 - 0.5 * k / 24), H * 0.014, 0, 0.1);
  const all = Array.from({ length: P.CLUMPS }, (_, i) => {
    // spread evenly over the round (a spiral), the far ones first: z 0 .. 1 towards you
    const q = Math.sqrt((i + 0.5) / P.CLUMPS), a = i * 2.39996 + rnd(i, 1), far = q * reach(a) * 0.88, z = Math.min(1, Math.max(0, 0.75 * Math.sqrt(1 - q * q) + 0.5 * (rnd(i, 2) - 0.35)));
    return { u: Math.cos(a) * far, v: Math.sin(a) * far, r: P.SIZE[0] + (P.SIZE[1] - P.SIZE[0]) * rnd(i, 4) * (1.15 - 0.4 * q), z, i };
  }).sort((p, q) => p.z - q.z || p.i - q.i);
  for (const { u, v } of all) { const n = 9, x1 = m + u * half * 0.9, y1 = mid + v * tall - tall * 0.12, yf = y0 + H * (0.2 + 0.12 * (v + 1)); if (y1 > yf) for (let s = 0; s <= n; s++) { const t = s / n; c.dab(m + (x1 - m) * t, yf + (y1 - yf) * (0.6 * t + 0.4 * t * t), stem * (0.62 - 0.42 * t), Math.max(1, (y1 - yf) / n * 0.7), 0, 0.12); } }
  if (alone) for (let b = 0; b < ALONE.BOUGHS; b++) {   // (the lowest boughs, those at the side longest)
    const side = (b / (ALONE.BOUGHS - 1)) * 2 - 1, x = m + side * half * 0.62, y = y0 + H * (ALONE.SKIRT[0] + (ALONE.SKIRT[1] - ALONE.SKIRT[0]) * (0.35 + 0.65 * rnd(b, 71)) * (0.6 + 0.4 * Math.abs(side))), r = half * (0.2 + 0.08 * rnd(b, 72));
    clump(c, x, y + H * 0.05, r, H * 0.075, 60, Math.max(0.9, half * P.LEAF), 0.24 + 0.05 * rnd(b, 73), seed * 90 + b);
  }
  // the leaves deep inside it, in the shade: loose at the edge, so the sky comes through there
  for (let k = 0; k < P.DEEP; k++) { const a = 6.2832 * rnd(k, 31), q = Math.sqrt(rnd(k, 32)) * reach(a) * 0.93, l = half * P.LEAF * (1 + 1.1 * rnd(k, 33)); c.dab(m + Math.cos(a) * q * half, mid + Math.sin(a) * q * tall, l, l * 0.75, (rnd(k, 34) - 0.5) * 1.1, 0.13 + 0.12 * rnd(k, 35)); }
  for (const { u, v, r, z, i } of all) {
    const x = m + u * half, y = mid + v * tall, rx = half * r, ry = tall * r * P.FLAT, base = P.LIT[0] + P.LIT[1] * z + P.LIT[2] * v, leaf = Math.max(0.9, half * P.LEAF);
    // (what is seen between its leaves is its own shade)
    c.dab(x, y - ry * 0.08, rx * 0.6, ry * 0.5, 0, base * 0.42);
    for (let k = 0; k < P.LEAVES; k++) {
      const h = (n) => hash(seed * 50 + i * 7 + n, k), w = ((k + h(1)) / P.LEAVES) * 2 - 1, out = Math.sqrt(Math.max(0, 1 - w * w)), stray = h(2) < 0.12 ? 1.28 : 1, uu = (h(3) * 2 - 1) * out;
      // (flat below, humped above) lit by how far up its hump, and a little by chance
      c.dab(x + uu * rx * stray, y + (w < 0 ? w * 0.8 : w) * ry * stray, leaf * (0.7 + 0.8 * h(4)), leaf * (0.5 + 0.4 * h(5)), (h(6) - 0.5) * 1.1, base * (P.UNDER + (1 - P.UNDER) * ((w + 1) / 2) ** 0.9 * (1 - 0.2 * Math.abs(uu)) + 0.5 * (h(7) - 0.45)));
    }
  }
}
// a broadleaf in winter: a trunk, limbs that fork again and again, and a haze of twigs with the sky in between
function bare(c, m, y0, H, half, seed) {
  const P = PAINT.BARE, mid = y0 + H * 0.56, tall = H * 0.44; let n = 0; const rnd = () => hash(seed * 977 + 13, n++);
  const limb = (x, y, a, long, w, deep) => {
    const steps = Math.max(3, Math.round(long / Math.max(1, w * 0.8))), bend = (rnd() - 0.5) * 0.9; let q = a;
    for (let s = 0; s < steps; s++) { x += Math.sin(q) * long / steps; y += Math.cos(q) * long / steps; q += bend / steps - 0.12 * q / steps; const r = w * (1 - 0.35 * s / steps); c.dab(x, y, r, Math.max(r, long / steps * 0.7), 0, 0.3 + 0.16 * (y - y0) / H + 0.12 * (x < m ? 1 : 0)); }
    // (no twig stands out of the round of the crown)
    if (deep >= P.DEEP || ((x - m) / half) ** 2 + ((y - mid) / tall) ** 2 > 0.93) return;
    const k = deep < 2 ? 3 : 2; for (let i = 0; i < k; i++) limb(x, y, q + (i - (k - 1) / 2) * P.SPREAD * (1.5 - 0.5 / k) + (rnd() - 0.5) * 0.5, long * (0.62 + 0.24 * rnd()), Math.max(0.5, w * 0.62), deep + 1);
  };
  const w = Math.max(1.3, H * P.STEM * 0.5); for (let k = 0; k < 40; k++) c.dab(m, y0 + H * P.FORK * k / 38, w * (1.25 - 0.45 * k / 40), H * 0.012, 0, 0.3);
  for (let i = 0; i < P.LIMBS; i++) limb(m, y0 + H * (P.FORK + 0.02 * i), (i - (P.LIMBS - 1) / 2) * 0.27 * (half / tall) + (rnd() - 0.5) * 0.18, H * (0.2 + 0.04 * rnd()), w * 0.6, 0);
}
// the tone of the q-th of n crowns: spread evenly over 0 .. 1, neighbours far apart; a tree on its own is a half
export const toneOf = (q, n) => (n < 2 ? 0.5 : ((q * 2) % n + (n % 2 ? 0 : Math.floor(q * 2 / n))) / (n - 1));
export const KINDS = { spruce, pine, leafy, bare };
export function paintCards() {
  const { PX, COLS, ROWS, EDGE } = CARD, W = PX * COLS, H = PX * ROWS, px = new Uint8Array(W * H * 4);
  for (let k = 0; k < W * H; k++) { px[k * 4] = 90; px[k * 4 + 1] = 128; }                     // (the sky's colour bleeds into the edges: a shaded green)
  for (const [cell, [kind, list]] of Object.entries(CROWNS)) {
    const c = new Card(), wide = (PX - 2 * EDGE) * SS, high = (PX - EDGE) * SS, cx = (cell % COLS) * PX, cy = Math.floor(cell / COLS) * PX;
    list.forEach(([m, foot, top, w], q) => {
      // the ones in front are lighter at the tip, and every foot is lost in the shade between the trees
      c.of = (v) => (list.length > 1 ? 0.35 + 0.85 * Math.min(1, Math.max(0, (v - foot) / (top - foot)) * 1.3) : 1) * (0.86 + 0.28 * q / list.length);
      c.tone = toneOf(q, list.length); KINDS[kind](c, EDGE * SS + m * wide, foot * high, (top - foot) * high, w * wide, q + 1 + Number(cell) * 10, list.length < 2);
    });
    let all = 0, sum = 0; for (const v of c.lit) if (v >= 0) { all++; sum += v; } const gain = PAINT.MEAN * all / sum;   // (so that no kind of tree darkens its hillside)
    for (let j = 0; j < PX; j++) for (let i = 0; i < PX; i++) {
      let n = 0, l = 0, w = 0; for (let k = 0; k < SS * SS; k++) { const q = (j * SS + (k >> 1)) * N + i * SS + (k & 1), v = c.lit[q]; if (v >= 0) { n++; l += v; w += c.who[q]; } }
      if (n) { const k = ((cy + j) * W + cx + i) * 4; px[k] = Math.round(255 * Math.min(1, gain * l / n)); px[k + 1] = Math.round(255 * w / n); px[k + 3] = Math.round(255 * n / (SS * SS)); }
    }
  }
  return px;
}
