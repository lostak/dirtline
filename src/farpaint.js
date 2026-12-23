// The far forest's trees (src/farforest.js), painted once in a small texture: a tree on its own, and stands of a few
// crowns one behind another for where the woods are thick, of spruce, pine and broadleaf. Pure, so the tests can look at
// them. Red: how lit (a half: the leaves' own colour); alpha: tree or sky.
export const CARD = {
  PX: 64, COLS: 4, ROWS: 2,                 // the sheet: one card a cell, first row trees on their own, second row stands
  EDGE: 2,                                  // px of sky round a card, so its neighbours don't bleed in as it shrinks
  // cell of the sheet, half width (of the card's height) for each kind: [on its own, a stand]
  spruce: [[0, 0.24], [4, 0.52]], leafy: [[1, 0.46], [5, 0.62]], pine: [[2, 0.2], [6, 0.5]],
};
// crowns of each cell: [middle, foot, top, half width], shares of the card, the furthest one first
const CROWNS = {
  0: ['spruce', [[0.5, 0, 1, 0.46]]],
  1: ['leafy', [[0.5, 0.06, 0.98, 0.47]]],
  2: ['pine', [[0.5, 0, 1, 0.46]]],
  4: ['spruce', [[0.36, 0, 0.8, 0.2], [0.8, 0, 0.72, 0.19], [0.6, 0, 1, 0.24], [0.17, 0, 0.66, 0.17], [0.43, 0, 0.56, 0.17], [0.86, 0, 0.46, 0.14]]],
  5: ['leafy', [[0.33, 0, 0.94, 0.27], [0.72, 0, 0.86, 0.26], [0.5, 0, 0.72, 0.24], [0.2, 0, 0.62, 0.2], [0.82, 0, 0.6, 0.18]]],
  6: ['pine', [[0.32, 0, 0.9, 0.17], [0.7, 0, 1, 0.18], [0.51, 0, 0.8, 0.16], [0.17, 0, 0.7, 0.15], [0.85, 0, 0.72, 0.14], [0.4, 0, 0.55, 0.13], [0.66, 0, 0.5, 0.13]]],
};
const hash = (i, j) => { let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, a = f * f * (3 - 2 * f), b = g * g * (3 - 2 * g); return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b; };
const PINE_FOOT = 0.36;   // where a pine's crown begins (src/foliage.js PINE)
// how lit a crown is at (x across -1..1, y up 0..1), or -1 past its outline
function crown(kind, x, y, seed) {
  const ax = Math.abs(x); if (y < 0 || y > 1 || ax > (kind === 'spruce' ? 1.25 * (1.04 - y) : 1.35)) return -1;   // (well clear of it)
  const n = noise(x * 5 + seed * 9, y * 12 + seed);
  if (kind === 'spruce') {
    // tiers of boughs: each one spreads as it droops, light on top and dark under the one above
    const tier = 9, t = ((1 - y) * tier + 0.25 * Math.sign(x) + ax * 0.6) % 1, r = (1 - y) ** 0.9 * (0.62 + 0.38 * t) + 0.03;
    return ax > r * (0.82 + 0.36 * n) ? -1 : 0.26 + 0.3 * y + 0.22 * (1 - t) + 0.18 * (n - 0.5);
  }
  if (kind === 'pine') {
    // a bare trunk, then flat clouds of needles one above the other with sky between them, widest halfway up the crown
    if (ax < 0.075 * (1.15 - y) && y < 0.9) { if (y < PINE_FOOT) return 0.1 + 0.1 * (x > 0); } else if (y < PINE_FOOT - 0.04) return -1;
    const h = (y - PINE_FOOT) / (1 - PINE_FOOT), wide = Math.sqrt(Math.max(0, 1 - Math.abs(h * 2 - 0.86) ** 2.4 / (h > 0.43 ? 1.45 : 1.15)));
    const c = h * 5.5 + 0.45 * Math.sign(x) + 0.5 * noise(seed * 7, x * 1.5 + 3), t = c - Math.floor(c), reach = 0.62 + 0.42 * hash(Math.floor(c) + seed * 11, x > 0 ? 3 : 4);   // (t: up through one cloud)
    if (ax > wide * reach * (0.55 + 0.5 * Math.sin(Math.PI * Math.min(1, t * 1.15 + 0.08))) * Math.min(1, 0.2 + (1 - y) * 9) + 0.22 * (n - 0.4) * Math.min(1, (1 - y) * 9)) return -1;
    return 0.12 + 0.18 * y + 0.3 * t + 0.24 * (n - 0.4) + 0.05 * Math.sign(x);
  }
  // clumps of leaves in a round crown
  const r = Math.sqrt(Math.max(0, 1 - (y * 2 - 1) ** 2 * (y > 0.5 ? 1 : 0.55))), rag = 0.34;
  if (ax > r * (1 - rag / 2 + rag * (n - 0.35))) return -1;
  const lump = noise(x * 3.2 + seed * 5, y * 6 - seed), up = noise(x * 3.2 + seed * 5, y * 6 - seed + 0.45);
  return 0.24 + 0.34 * y + 0.55 * (lump - up) + 0.26 * (n - 0.3);
}
export function paintCards() {
  const { PX, COLS, ROWS, EDGE } = CARD, W = PX * COLS, H = PX * ROWS, px = new Uint8Array(W * H * 4);
  for (let k = 0; k < W * H; k++) px[k * 4] = 90;                     // (the sky's colour bleeds into the edges: a shaded green)
  const S = 2;                                                          // looks a pixel each way
  for (const [cell, [kind, list]] of Object.entries(CROWNS)) {
    const cx = (cell % COLS) * PX, cy = Math.floor(cell / COLS) * PX;
    for (let j = 0; j < PX; j++) for (let i = EDGE; i < PX - EDGE; i++) {
      let a = 0, l = 0;
      for (let b = 0; b < S; b++) for (let c = 0; c < S; c++) {
        const u = (i + (c + 0.5) / S - EDGE) / (PX - 2 * EDGE), v = (j + (b + 0.5) / S) / (PX - EDGE); let lit = -1;
        list.forEach(([m, foot, top, w], q) => {
          const y = (v - foot) / (top - foot), s = crown(kind, (u - m) / w, y, q + 1 + Number(cell));
          // the ones in front are lighter at the tip, and every foot is lost in the shade between the trees
          if (s >= 0) lit = s * (list.length > 1 ? 0.35 + 0.85 * Math.min(1, y * 1.3) : 1) * (0.86 + 0.28 * q / list.length);
        });
        if (lit >= 0) { a++; l += lit; }
      }
      const k = ((cy + j) * W + cx + i) * 4;
      if (a) { px[k] = Math.round(255 * Math.min(1, Math.max(0, l / a))); px[k + 3] = Math.round(255 * a / S / S); }
    }
  }
  return px;
}
