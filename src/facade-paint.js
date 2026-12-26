// What houses are covered with, painted in code once (no download) in the tile worker, for src/buildings.js to wear:
//   coats  walls and roofs, each a tiling square of COAT.M metres. R: light (a half: as it is), G: how much of it is the other
//          stuff there (mortar between stones and bricks, lichen on slates; blossoms among the leaves, in the piece's second colour)
//   bays   windows and doors, each in the piece of wall that belongs to it: one storey high, about 3 m wide. R: light (a half:
//          as it is; on the wall round it, the shade the frame throws), G: glass, B: painted in the house's own second colour (shutters, door
//          leaves) and not in its frames' colour, A: anything but wall
// Both come as layers of one texture: a wall looks up one of each, so it can have any window without a branch.
// (Kept apart from three.js: the worker runs it.)
import { PLAN, PLANS, planLayer } from './facade-plan.js';
import { WARE, paintWare } from './ware-paint.js';
export const COAT = { N: 256, M: 2, PLASTER: 0, SIDING: 1, BOARDS: 2, STONE: 3, LOGS: 4, BRICK: 5, SLATE: 6, TILES: 7, SEAM: 8, IRON: 9, GRAVEL: 10, LEAVES: 11, FLOWERS: 12, LAWN: 13, COUNT: 14 };
export const BAY = { N: 256, W: 3, H: 2.8, SHUTTERS: 0, CASEMENT: 1, FRENCH: 2, PAIR: 3, PICTURE: 4, SASH: 5, SMALL: 6, DOOR: 7, GARAGE: 8, BARN: 9, ENTRY: 10, SHOP: 11, COUNT: 12 };   // (a wall's ground floor may say SHOP + what it sells: src/ware-paint.js WARE)
export const WARES = BAY.COUNT + 1, LAYERS = WARES + WARE.COUNT;   // after the windows the layer of the walls' plans, then what is in the shops' windows
const hash = (i, k = 0) => { let h = (Math.imul(i, 374761393) + Math.imul(k, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const mod = (a, n) => ((a % n) + n) % n, clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v), sm = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
// value noise on a torus: px, py lattice cells across
function noise(u, v, px, py, seed) {
  const x = u * px, y = v * py, xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), at = (a, b) => hash(mod(a, px) + mod(b, py) * 997, seed);
  return (at(xi, yi) * (1 - sx) + at(xi + 1, yi) * sx) * (1 - sy) + (at(xi, yi + 1) * (1 - sx) + at(xi + 1, yi + 1) * sx) * sy;
}
// A course of boards, slates or tiles: n to the square; f 0 (its lower edge) .. 1 (its upper), k which one. Light from above: each
// laps over the one below it, so its lower edge stands out and the top of the next lies in its shade
const COATS = {
  [COAT.PLASTER]: (u, v) => [0.5 + 0.05 * (noise(u, v, 6, 6, 1) - 0.5) + 0.07 * (noise(u, v, 90, 90, 2) - 0.5) + 0.05 * (noise(u, v, 24, 24, 3) - 0.5), 0],
  [COAT.SIDING]: (u, v) => { const n = 12, k = Math.floor(v * n), f = v * n - k, tone = 0.95 + 0.1 * hash(k, 4) + 0.06 * (noise(u, v, 5, 192, 5) - 0.5), end = Math.abs(mod(u - hash(k, 6), 1)) < 0.004 ? 0.75 : 1; return [0.5 * tone * end * (f < 0.1 ? 1.04 : f > 0.86 ? 0.76 + 0.3 * (1 - f) : 1), 0]; },
  [COAT.BOARDS]: (u, v) => { const n = 14, k = Math.floor(u * n), f = u * n - k, tone = 0.82 + 0.36 * hash(k, 7) + 0.28 * (noise(u, v, 168, 5, 8) - 0.5), knot = hash(k, 9) < 0.5 ? sm(0.05, 0.02, Math.hypot(f - 0.5, (v - hash(k, 10)) * 9)) : 0; return [0.5 * tone * (f < 0.07 || f > 0.95 ? 0.42 : 1) * (1 - 0.4 * knot), 0]; },
  [COAT.LOGS]: (u, v) => { const n = 8, k = Math.floor(v * n), f = v * n - k, knot = hash(k, 34) < 0.75 ? sm(1, 0.25, Math.hypot((mod(u - hash(k, 35) + 0.5, 1) - 0.5) * 34, (f - 0.35 - 0.4 * hash(k, 36)) * 5)) : 0, split = hash(k, 37) < 0.6 ? sm(0.05, 0.015, Math.abs(f - 0.3 - 0.4 * hash(k, 38) - 0.07 * Math.sin(u * 6.2832 + k))) * sm(0.45, 0.6, noise(u, v, 5, 8, 39)) : 0, tone = (0.86 + 0.28 * hash(k, 11) + 0.2 * (noise(u, v, 4, 128, 12) - 0.5) + 0.2 * (noise(u, v, 13, 86, 40) - 0.5)) * (1 - 0.34 * knot) * (1 - 0.42 * split), round = 0.7 + 0.45 * Math.sqrt(clamp(1 - (f * 2 - 1.12) ** 2)); return [0.5 * tone * round, f < 0.07 ? 0.7 : 0]; },
  [COAT.BRICK]: (u, v) => { const n = 26, m = 9, k = Math.floor(v * n), f = v * n - k, x = u * m + (k & 1) * 0.5, j = Math.floor(x), g = x - j, mortar = f < 0.14 || g < 0.05 ? 1 : 0; return [0.5 * (mortar ? 0.92 : 0.78 + 0.44 * hash(k * 31 + mod(j, m), 13)) * (f > 0.88 ? 0.95 : 1), mortar]; },
  [COAT.SLATE]: (u, v) => { const n = 14, m = 9, k = Math.floor(v * n), f = v * n - k, x = u * m + hash(k, 14) * 0.6 + (k & 1) * 0.5, j = Math.floor(x), g = x - j, t = 0.76 + 0.44 * hash(k * 57 + mod(j, m), 15) + 0.14 * (noise(u, v, 60, 60, 16) - 0.5); return [0.5 * t * (f < 0.12 ? 1.1 : f > 0.84 ? 0.64 : 1) * (g < 0.06 ? 0.66 : 1), 0.3 * sm(0.5, 0.95, noise(u, v, 14, 14, 17) * 0.6 + noise(u, v, 50, 50, 27) * 0.5)]; },
  [COAT.TILES]: (u, v) => { const n = 7, m = 9, k = Math.floor(v * n), f = v * n - k, x = u * m, j = Math.floor(x), g = x - j, wave = 0.84 + 0.28 * Math.sin(Math.PI * g) ** 0.7, t = 0.8 + 0.38 * hash(k * 91 + mod(j, m), 18); return [0.5 * t * wave * (f < 0.1 ? 1.08 : f > 0.86 ? 0.7 : 1), 0.3 * sm(0.5, 0.95, noise(u, v, 12, 12, 19) * 0.6 + noise(u, v, 44, 44, 28) * 0.5)]; },
  [COAT.SEAM]: (u, v) => { const n = 4, f = u * n - Math.floor(u * n), t = 0.97 + 0.06 * hash(Math.floor(u * n), 20) + 0.08 * (noise(u, v, 8, 3, 21) - 0.5); return [0.5 * t * (f < 0.05 ? 1.14 : f < 0.08 ? 0.84 : 1), 0]; },
  [COAT.IRON]: (u, v) => { const lap = v < 0.012 ? 0.6 : 1; return [0.5 * lap * (0.98 + 0.14 * Math.sin(u * 26 * 2 * Math.PI) + 0.2 * (noise(u, v, 7, 5, 22) - 0.5)), 0.3 * sm(0.6, 1, noise(u, v, 9, 6, 23))]; },
  // a clipped hedge: small leaves in clumps, dark where one looks in between them
  [COAT.LEAVES]: (u, v) => { const n = 40, x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y); let best = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const k = mod(i + a, n) + mod(j + b, n) * n, t = hash(k, 61) * 6.283, dx = x - i - a - hash(k, 62), dy = y - j - b - hash(k, 63), p = dx * Math.cos(t) + dy * Math.sin(t), q = dy * Math.cos(t) - dx * Math.sin(t), d = Math.hypot(p, q * 2.1); if (d < 0.85) best = Math.max(best, (0.55 + 0.75 * hash(k, 64)) * (1 - 0.35 * d)); } return [0.5 * Math.max(0.36, best) * (0.6 + 0.8 * noise(u, v, 9, 9, 65)), 0]; },
  // geraniums in a box: small leaves, and round heads of blossom
  [COAT.FLOWERS]: (u, v) => {
    const spots = (n, seed, share, r0) => { const x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y); let best = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const k = mod(i + a, n) + mod(j + b, n) * n; if (hash(k, seed) > share) continue; const d = Math.hypot(x - i - a - hash(k, seed + 1), y - j - b - hash(k, seed + 2)) / (r0 * (0.75 + 0.5 * hash(k, seed + 3))); best = Math.max(best, 1 - d); } return best; };
    // (a head is 5 cm across. Three times that they ran together into the blotches of a soldier's coat)
    const leaf = spots(62, 71, 1, 0.8), deep = noise(u, v, 13, 13, 83), head = spots(37, 76, 0.2 + 0.5 * sm(0.35, 0.65, noise(u, v, 9, 9, 84)), 0.52), g = sm(0, 0.12, head); return [0.5 * (g > 0.5 ? 1.2 + 0.5 * head + 0.5 * (hash(Math.floor(u * 190) + 997 * Math.floor(v * 190), 81) - 0.5) : (0.3 + 0.95 * Math.max(0, leaf)) * (0.65 + 0.7 * deep)), g];
  },
  [COAT.GRAVEL]: (u, v) => [0.5 * (0.8 + 0.4 * noise(u, v, 128, 128, 24)) * (0.94 + 0.12 * noise(u, v, 5, 5, 25)), 0.4 * noise(u, v, 7, 7, 26)],
};
// How a coat's surface stands out, metres, at (u, v): what its slopes are worked out from. RELIEF.MOST: the steepest a byte can say.
// JOINT: how deep the joints of brick and rubble are, over how wide (what of them the sun can't reach: src/skins.js)
export const RELIEF = { MOST: 1.5, STONE: 0.012, BRICK: 0.007, TILT: 0.36, JOINT: { [COAT.STONE]: 0.55, [COAT.BRICK]: 0.5 } };
const HEIGHTS = {
  [COAT.PLASTER]: (u, v) => 0.004 * noise(u, v, 9, 9, 101) + 0.0035 * noise(u, v, 26, 22, 102) + 0.0016 * noise(u, v, 80, 80, 103),   // (put on with a trowel)
  // (each brick lies a little out of true, its own way)
  [COAT.BRICK]: (u, v) => { const n = 26, m = 9, k = Math.floor(v * n), f = v * n - k, x = u * m + (k & 1) * 0.5, j = Math.floor(x), g = x - j, b = k * 31 + mod(j, m), W = COAT.M / m, H = COAT.M / n; return Math.min(sm(0.02, 0.2, f), sm(1.08, 0.94, f), sm(0, 0.07, g)) * (RELIEF.BRICK + 0.08 * ((hash(b, 104) - 0.5) * (g - 0.5) * W + 2 * (hash(b, 105) - 0.5) * (f - 0.5) * H)) + 0.0012 * noise(u, v, 100, 100, 106); },
  [COAT.LEAVES]: (u, v) => 0.05 * noise(u, v, 17, 17, 107) + 0.02 * noise(u, v, 45, 45, 108),
};
// the slopes of a height field that comes again every M metres: [along, up] in bytes, 128 level
function slopes(H, N, put) {
  const d = COAT.M / N * 2, b = (g) => Math.round(128 + 127 * Math.max(-1, Math.min(1, g / RELIEF.MOST)));
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) put(i, j, b((H[j * N + (i + 1) % N] - H[j * N + (i + N - 1) % N]) / d), b((H[(j + 1) % N * N + i] - H[(j + N - 1) % N * N + i]) / d));
}
// rubble: stones set close, big ones and small, squarish and longer than high as a mason lays them, each with a tone of its own, in mortar
function paintStone(put, N) {
  const H = new Float32Array(N * N);
  const n = 10, P = []; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) P.push([(x + 0.2 + 0.6 * hash(y * n + x, 31) + (y & 1) * 0.5) / n, (y + 0.32 + 0.36 * hash(y * n + x, 32)) / n, 0.34 * (hash(y * n + x, 38) - 0.5)]);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = (i + 0.5) / N, v = (j + 0.5) / N, cy = Math.floor(v * n), cx = Math.floor(u * n); let a = 9, b = 9, best = 0, up = 0, side = 0;
    for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 2; x <= cx + 1; x++) {
      const k = mod(y, n) * n + mod(x, n), dx = u - (P[k][0] + Math.floor(x / n)), dy = v - (P[k][1] + Math.floor(y / n)), d = Math.sqrt(Math.sqrt((dx * 0.7) ** 4 + dy ** 4)) * n - P[k][2]; if (d < a) { b = a; a = d; best = k; up = dy * n; side = dx * n; } else if (d < b) b = d;
    }
    const gap = b - a, mortar = sm(0.13, 0.05, gap); put(i, j, 0.5 * (mortar > 0.5 ? 0.8 : (0.7 + 0.55 * hash(best, 33)) * (0.92 + 0.16 * sm(0.05, 0.3, gap)) * (1 + 0.08 * up)) * (0.94 + 0.12 * noise(u, v, 80, 80, 34)), mortar);
    // (hewn by hand: rounded towards the joints, each face lying its own way, and rough)
    H[j * N + i] = sm(0.03, 0.3, gap) * (RELIEF.STONE + RELIEF.TILT * COAT.M / n * ((hash(best, 35) - 0.5) * side + (hash(best, 36) - 0.5) * up) * 0.6) + 0.004 * noise(u, v, 48, 48, 37);
  }
  return H;
}
// a mown lawn (src/lawns.js): cut blades lying every way, each with a light side and its shade beside it, thicker here and thinner there, and the
// stripes of the mower, there and back, a metre each
function paintLawn(put, N) {
  const L = new Float32Array(N * N).fill(0.42), all = Math.round(N * N * 0.3);
  for (let b = 0; b < all; b++) {
    // (the first ones lie deepest and are darkest)
    const top = b / all, x = hash(b, 95) * N, y = hash(b, 96) * N, a = hash(b, 97) * 6.283, l = N / 256 * (2.5 + 4.5 * hash(b, 98)), t = (0.4 + 0.62 * top) * (0.78 + 0.5 * hash(b, 99)), c = Math.cos(a), s = Math.sin(a), n = Math.ceil(l * 1.6);
    for (let k = 0; k <= n; k++) { const q = k / n, px = x + c * l * q, py = y + s * l * q, i = mod(Math.round(px), N), j = mod(Math.round(py), N), v = t * (0.8 + 0.4 * q); L[j * N + i] += (v - L[j * N + i]) * 0.85; const d = mod(Math.round(py - c * 1.1), N) * N + mod(Math.round(px + s * 1.1), N); L[d] *= 0.9; }
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const u = (i + 0.5) / N, v = (j + 0.5) / N; put(i, j, 0.62 * L[j * N + i] * (0.84 + 0.32 * noise(u, v, 21, 16, 92)), sm(0.44, 0.56, Math.abs(v * 2 - 1) + 0.09 * (noise(u, v, 16, 40, 93) - 0.5)) * (0.7 + 0.3 * noise(u, v, 9, 9, 94))); }
}
export function* coatSteps(N = COAT.N) {
  const px = new Uint8Array(N * N * 4 * COAT.COUNT), b = (v) => Math.round(clamp(v) * 255);
  for (let l = 0; l < COAT.COUNT; l++) {
    yield; const o = l * N * N * 4, put = (i, j, r, g) => { const p = o + (j * N + i) * 4; px[p] = b(r); px[p + 1] = b(g); }; let H = null;
    if (l === COAT.STONE) H = paintStone(put, N); else if (l === COAT.LAWN) paintLawn(put, N); else for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const [r, g] = COATS[l]((i + 0.5) / N, (j + 0.5) / N); put(i, j, r, g); }
    // every coat averages a half: a wall keeps its colour
    let s = 0; for (let i = 0; i < N * N; i++) s += px[o + i * 4]; const k = 127.5 / (s / N / N); for (let i = 0; i < N * N; i++) px[o + i * 4] = Math.min(255, Math.round(px[o + i * 4] * k));
    // and says how it leans: as the picture is made smaller for afar those run into one another, and it is even
    if (HEIGHTS[l]) { H = new Float32Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) H[j * N + i] = HEIGHTS[l]((i + 0.5) / N, (j + 0.5) / N); }
    if (H) slopes(H, N, (i, j, x, y) => { const p = o + (j * N + i) * 4; px[p + 2] = x; px[p + 3] = y; }); else for (let i = 0; i < N * N; i++) px[o + i * 4 + 2] = px[o + i * 4 + 3] = 128;
  }
  return px;
}

// ---------- windows and doors: rectangles in metres, x from the middle of the bay, y up from its floor ----------
const FRAME = 0, LEAF = 1;
// one opening: glass between bars. w x h, y0 its foot; cols, rows of panes; f: the frame's width; bar: the bars'
function opening(P, x, y0, w, h, cols, rows, { f = 0.08, bar = 0.035, trim = 0, sill = true, drawn = 0.3 } = {}) {
  if (trim) P.box(x, y0 + h / 2, w + 2 * trim, h + 2 * trim, FRAME, 0.52);
  P.shade(x, y0 + h / 2, w + 2 * trim, h + 2 * trim);
  P.box(x, y0 + h / 2, w, h, FRAME, 0.5);
  const iw = w - 2 * f, ih = h - 2 * f; P.glass(x, y0 + h / 2, iw, ih, drawn);
  for (let c = 1; c < cols; c++) P.box(x - iw / 2 + iw * c / cols, y0 + h / 2, bar, ih, FRAME, 0.47);
  for (let r = 1; r < rows; r++) P.box(x, y0 + f + ih * r / rows, iw, bar, FRAME, 0.47);
  if (sill) P.box(x, y0 - trim - 0.04, w + 2 * trim + 0.14, 0.08, FRAME, 0.56);
}
const leaf = (P, x, y, w, h, slats) => { P.box(x, y, w, h, LEAF, 0.5); if (slats) for (let q = -h / 2 + 0.12; q < h / 2 - 0.08; q += 0.075) P.box(x, y + q, w - 0.12, 0.03, LEAF, 0.36); else P.box(x, y, w - 0.18, h - 0.2, LEAF, 0.45); };
// a shop's front in its own colour: pillars, a panelled foot, a board over it all; what is in the window stands behind it (src/ware-paint.js)
const front = (P) => { P.shade(0, 1.4, 2.8, 2.6); P.box(0, 1.32, 2.9, 2.64, LEAF, 0.5); P.box(0, 2.42, 2.9, 0.36, LEAF, 0.54); P.box(0, 2.625, 2.93, 0.05, LEAF, 0.62); P.box(0, 2.21, 2.9, 0.05, LEAF, 0.3); for (const s of [-1, 1]) P.box(s * 1.385, 1.2, 0.05, 1.86, LEAF, 0.42); };
const foot = (P, x, w) => { const n = Math.round(w / 0.8); for (let i = 0; i < n; i++) { const X = x + w * ((i + 0.5) / n - 0.5); P.box(X, 0.24, w / n - 0.12, 0.27, LEAF, 0.4); P.box(X, 0.24, w / n - 0.17, 0.22, LEAF, 0.48); } P.box(x, 0.46, w + 0.04, 0.05, LEAF, 0.6); };
const BAYS = {
  [BAY.SHUTTERS]: (P) => { opening(P, 0, 0.92, 1.0, 1.25, 2, 2); for (const s of [-1, 1]) leaf(P, s * 0.79, 1.545, 0.52, 1.3, true); },
  [BAY.CASEMENT]: (P) => opening(P, 0, 0.9, 1.5, 1.3, 2, 1, { bar: 0.1, trim: 0.09 }),
  [BAY.FRENCH]: (P) => opening(P, 0, 0.08, 1.7, 2.15, 2, 1, { bar: 0.13, sill: false, drawn: 0.5 }),
  [BAY.PAIR]: (P) => { for (const s of [-1, 1]) opening(P, s * 0.5, 0.82, 0.84, 1.45, 1, 2, { f: 0.055, bar: 0.07, trim: 0.09 }); },
  [BAY.PICTURE]: (P) => { opening(P, 0, 0.72, 2.3, 1.55, 1, 1, { f: 0.07, sill: true }); for (const s of [-1, 1]) P.box(s * 0.62, 1.495, 0.07, 1.42, FRAME, 0.47); },
  [BAY.SASH]: (P) => opening(P, 0, 0.78, 1.0, 1.6, 2, 4, { f: 0.06, bar: 0.03, trim: 0.13 }),
  [BAY.SMALL]: (P) => opening(P, 0, 1.25, 0.75, 0.7, 2, 1),
  [BAY.DOOR]: (P) => { P.shade(0, 1.12, 1.3, 2.3); P.box(0, 1.14, 1.26, 2.28, FRAME, 0.52); P.box(0, 1.04, 1.0, 2.08, LEAF, 0.5); for (const y of [0.45, 1.05]) P.box(0, y, 0.7, 0.46, LEAF, 0.4); P.glass(0, 1.68, 0.66, 0.5, 0); P.box(0.38, 1.02, 0.05, 0.16, FRAME, 0.3); P.box(0.92, 1.95, 0.13, 0.24, FRAME, 0.2); P.box(0, 0.03, 1.6, 0.12, FRAME, 0.36); },
  [BAY.GARAGE]: (P) => { P.shade(0, 1.12, 2.56, 2.26); P.box(0, 1.14, 2.6, 2.28, FRAME, 0.52); for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) { P.box(-0.9 + c * 0.6, 0.29 + r * 0.54, 0.59, 0.53, FRAME, 0.44); if (r === 3) P.glass(-0.9 + c * 0.6, 0.29 + r * 0.54, 0.44, 0.3, 0); else P.box(-0.9 + c * 0.6, 0.29 + r * 0.54, 0.44, 0.36, FRAME, 0.48); } },
  // the window of a shop
  [BAY.SHOP]: (P) => { front(P); foot(P, 0, 2.66); P.glass(0, 1.33, 2.64, 1.68, 0); P.box(0, 1.33, 0.045, 1.68, LEAF, 0.44); P.box(0, 1.98, 2.64, 0.035, LEAF, 0.44); },
  // its door, a smaller window beside it
  [BAY.ENTRY]: (P) => {
    front(P); foot(P, -0.5, 1.66); P.glass(-0.5, 1.33, 1.64, 1.68, 0); P.box(-0.5, 1.98, 1.64, 0.035, LEAF, 0.44); P.box(0.85, 1.1, 1.0, 2.2, LEAF, 0.36); P.box(0.85, 1.02, 0.88, 2.04, LEAF, 0.52); P.glass(0.85, 1.2, 0.64, 1.5, 0);
    P.box(0.85, 0.22, 0.66, 0.24, LEAF, 0.42); P.box(0.49, 1.05, 0.045, 0.34, FRAME, 0.75); P.box(0.9, 1.62, 0.26, 0.16, FRAME, 0.86); P.box(0.9, 1.62, 0.17, 0.03, LEAF, 0.4); P.box(0.85, 0.03, 1.06, 0.08, FRAME, 0.36);
  },
  [BAY.BARN]: (P) => { P.shade(0, 1.15, 2.3, 2.3); P.box(0, 1.15, 2.3, 2.3, LEAF, 0.42); for (const s of [-1, 1]) { for (let k = 0; k < 6; k++) P.box(s * (0.12 + k * 0.185), 1.15, 0.16, 2.24, LEAF, 0.44 + 0.12 * hash(k + (s > 0 ? 9 : 0), 41)); for (const y of [0.3, 1.15, 2.0]) P.box(s * 0.57, y, 1.08, 0.13, LEAF, 0.56); } P.box(0, 1.15, 0.02, 2.3, LEAF, 0.15); },
};
export function* baySteps(N = BAY.N) {
  const px = new Uint8Array(N * N * 4 * LAYERS), W = BAY.W, H = BAY.H; if (N >= PLANS.length * PLAN.H) planLayer(px, BAY.COUNT * N * N * 4, N);   // (this layer is no picture: which bay has which)
  for (let l = 0; l < BAY.COUNT; l++) {
    yield; const F = new Float32Array(N * N * 4); for (let i = 0; i < N * N; i++) F[i * 4] = 0.5;
    // paint(k: how much of the dot, X, Y in metres) over a box, with soft edges a dot wide
    const over = (x, y, w, h, fn) => {
      const i0 = Math.max(0, Math.floor((x - w / 2 + W / 2) / W * N - 1)), i1 = Math.min(N - 1, Math.ceil((x + w / 2 + W / 2) / W * N + 1)), j0 = Math.max(0, Math.floor((y - h / 2) / H * N - 1)), j1 = Math.min(N - 1, Math.ceil((y + h / 2) / H * N + 1));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const X = (i + 0.5) / N * W - W / 2, Y = (j + 0.5) / N * H, k = clamp((w / 2 - Math.abs(X - x)) / W * N + 0.5) * clamp((h / 2 - Math.abs(Y - y)) / H * N + 0.5); if (k > 0) fn((j * N + i) * 4, k, X, Y); }
    };
    const P = {
      box: (x, y, w, h, what, v) => over(x, y, w, h, (o, k, X, Y) => { const edge = Y > y + h / 2 - 0.02 ? 0.06 : Y < y - h / 2 + 0.02 ? -0.08 : 0; F[o] += (v + edge - F[o]) * k; F[o + 1] *= 1 - k; F[o + 2] += (what - F[o + 2]) * k; F[o + 3] = Math.max(F[o + 3], k); }),
      // glass lies back from the frame, which shades its top; behind it: curtains to both sides, a room getting darker upwards
      glass: (x, y, w, h, drawn) => over(x, y, w, h, (o, k, X, Y) => { const s = Math.abs(X - x) / (w / 2), top = (y + h / 2 - Y), curtain = drawn && s > 1 - drawn * 1.1 ? 0.62 + 0.13 * Math.sin(X * 70) : 0.34 - 0.1 * (Y - y + h / 2) / h, v = curtain * (0.45 + 0.55 * sm(0, 0.14, top)); F[o] += (v - F[o]) * k; F[o + 1] += (1 - F[o + 1]) * k; F[o + 2] *= 1 - k; F[o + 3] = Math.max(F[o + 3], k); }),
      // the shade an opening and its frame throw down on the wall, and the damp streaks under a sill
      shade: (x, y, w, h) => over(x + 0.03, y - 0.09, w + 0.16, h + 0.18, (o, k, X, Y) => { const d = Math.min(w / 2 + 0.08 - Math.abs(X - x - 0.03), 0.12) / 0.12, low = clamp((Y - (y - h / 2 - 0.18)) / 0.12); F[o] *= 1 - 0.34 * k * clamp(d) * low * (1 - F[o + 3]); }),
    };
    BAYS[l](P); const o = l * N * N * 4; for (let i = 0; i < F.length; i++) px[o + i] = Math.round(clamp(F[i]) * 255);
  }
  for (let k = 0; k < WARE.COUNT; k++) { yield; paintWare(k, px, (WARES + k) * N * N * 4, N); }
  return px;
}
const run = (it) => { let r; do r = it.next(); while (!r.done); return r.value; };
export const paintCoats = (N) => run(coatSteps(N)), paintBays = (N) => run(baySteps(N));
