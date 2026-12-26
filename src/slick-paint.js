// Slickrock from above, painted here in code once (no download): the bare sandstone of the Colorado Plateau, dunes of an old desert turned
// to stone. The wind laid them down in sets of thin tilted layers, each set cut off by the next, and the weather has worn the soft layers
// back so the hard ones stand out as low ribs; the skin of it splits into plates, and rain has eaten potholes into it, floored with sand.
//   R    the stone: its layers, each its own tone, dark in the cracks. It averages a half, so the rock keeps its colour
//   G    potholes: 0 outside, 1 on the floor (src/slab.js fills them with sand, and with water in the rain)
//   B, A how it slopes, along x and along z: SLICK.MOST at the ends, level at 128
// It tiles. (Kept apart from three.js: the tile worker runs it, a piece at a time.)
export const SLICK = {
  SIZE: 512, M: 9,                 // m a tile is wide
  SETS: 3, ACROSS: [27, -19, 33], CURVE: 15, WAVE: 0.3,   // sets of layers to a tile, how many layers each has from side to side and up, and how they wander
  RIB: 0.017, STEP: 0.03, SWELL: 0.13,    // m: how far a hard layer stands out, one set over the next, and the long swells
  PLATES: 13, SPLIT: 0.005, WIDE: 0.034,   // the plates its skin splits into, how deep (m) and how wide the cracks are (of a plate)
  HOLES: 6, HOLE: [0.2, 0.7], DEEP: 0.07, FLAT: 0.5,  // potholes: how many, how big (m), how deep, how much of one is floor
  MOST: 0.9, SHADE: 2.6, BLUR: 5,
};
const hash = (i, k = 0) => { let h = (i * 374761393 + k * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const wrap = (v, n) => ((v % n) + n) % n, sm = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
function noise(x, y, per, seed) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), at = (a, b) => hash(wrap(a, per) * 57 + wrap(b, per) * 1013, seed);
  return (at(xi, yi) * (1 - sx) + at(xi + 1, yi) * sx) * (1 - sy) + (at(xi, yi + 1) * (1 - sx) + at(xi + 1, yi + 1) * sx) * sy;
}
// how far the second nearest of `per` x `per` scattered points is beyond the nearest
function edgeOf(x, y, per, seed) {
  const xi = Math.floor(x), yi = Math.floor(y); let a = 9, b = 9;
  for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
    const id = wrap(xi + i, per) * 57 + wrap(yi + j, per) * 1013, dx = xi + i + 0.15 + 0.7 * hash(id, seed) - x, dy = yi + j + 0.15 + 0.7 * hash(id, seed + 1) - y, d = Math.hypot(dx, dy);
    if (d < a) { b = a; a = d; } else if (d < b) b = d;
  }
  return b - a;
}
// the potholes: [x, y (0 .. 1), radius (m), seed]
export const HOLES = Array.from({ length: SLICK.HOLES }, (_, k) => [hash(k, 41), (k + 0.2 + 0.6 * hash(k, 42)) / SLICK.HOLES, SLICK.HOLE[0] + (SLICK.HOLE[1] - SLICK.HOLE[0]) * hash(k, 43) ** 1.5, k]);
// the stone at (a, b), 0 .. 1 across the tile: o.h its height (m), o.t its tone, o.g how much pothole floor
export function stoneAt(a, b, o) {
  const S = SLICK, n1 = noise(a * 3, b * 3, 3, 1), n2 = noise(a * 7, b * 7, 7, 2), n3 = noise(a * 19, b * 19, 19, 3), n4 = noise(a * 60, b * 60, 60, 4);
  // which set, and how far up in it. (Its layers lie flat at its foot and steepen upwards, as a dune's lee side does)
  const s = b * S.SETS + (n1 - 0.5) * 2 * S.WAVE + (n2 - 0.5) * S.WAVE * 0.6, k = Math.floor(s), t = s - k, across = S.ACROSS[wrap(k, S.SETS)], p = across * a + S.CURVE * t * t + S.CURVE * 0.5 * t + (n2 - 0.5) * 1.6 + (n3 - 0.5) * 0.35, li = Math.floor(p), f = p - li, id = wrap(li, Math.abs(across)) + 100 * wrap(k, S.SETS), hard = hash(id, 11) ** 1.6;
  const rib = hard * (f < 0.76 ? f / 0.76 : (1 - f) / 0.24), foot = 1 - sm(0, 0.045, Math.min(t, 1 - t));
  // (a crack opens and closes along its way, and most of the stone has none)
  const worn = sm(0.5, 0.78, noise(a * 5 + 0.5, b * 5, 5, 6)) * sm(0.3, 0.6, noise(a * 17, b * 17, 17, 7)), split = 1 - sm(S.WIDE * 0.35, S.WIDE, edgeOf((a + (n3 - 0.5) * 0.02) * S.PLATES, (b + (n2 - 0.5) * 0.05) * S.PLATES, S.PLATES, 21));
  let h = (n1 * 0.6 + n2 * 0.4) * S.SWELL + rib * S.RIB * (0.55 + 0.9 * n2) + hash(wrap(k, S.SETS), 12) * S.STEP - foot * 0.008 - split * worn * S.SPLIT + (n4 - 0.5) * 0.004 + (n3 - 0.5) * 0.01, g = 0;
  for (const [x, y, r, seed] of HOLES) {
    let dx = a - x, dy = b - y; dx -= Math.round(dx); dy -= Math.round(dy); const d = Math.hypot(dx, dy) * S.M / r; if (d > 1.7) continue;
    const th = Math.atan2(dy, dx), e = d * (1 + 0.7 * (n2 - 0.5) + 0.55 * (n3 - 0.5)) * (1 + 0.2 * Math.sin(th * 2 + seed) + 0.1 * Math.sin(th * 3 + seed * 2.3)), floor = 1 - sm(S.FLAT, 1, e); if (floor <= 0) continue;
    // (its floor is level, whatever the ribs do round it)
    h = h * (1 - floor) + floor * (0.5 * S.SWELL - S.DEEP * (0.5 + 0.9 * r)); g = Math.max(g, sm(0.55, 0.95, floor));
  }
  o.h = h; o.g = g; o.t = 0.5 + (hash(id, 13) - 0.5) * 0.3 * (1 - g) + (hash(id, 14) > 0.9 ? -0.12 * (1 - g) : 0) + (n2 - 0.5) * 0.16 + (n4 - 0.5) * 0.14 + 0.1 * (hash(Math.floor(a * 511.99) + 733 * Math.floor(b * 511.99), 5) - 0.5) - split * worn * 0.34 * (1 - g) - foot * 0.1 * (1 - g);
  return o;
}
// a piece at a time, so a ride's ground never waits for it
export function* slickPieces(N = SLICK.SIZE) {
  const n2 = N * N, H = new Float32Array(n2), T = new Float32Array(n2), out = new Uint8Array(n2 * 4), o = {}, { MOST, M } = SLICK;
  for (let y = 0; y < N; y++) { for (let x = 0; x < N; x++) { const i = y * N + x; stoneAt(x / N, y / N, o); H[i] = o.h; T[i] = o.t; out[i * 4 + 1] = Math.round(o.g * 255); } if (y % 16 === 15) yield; }
  // hollows and edges: how far each spot stands over the mean of what is round it
  const row = new Float32Array(n2), B = Math.round(SLICK.BLUR * N / 512), w = 1 / (2 * B + 1), run = (from, to, step, line) => {
    for (let j = 0; j < N; j++) { const at = (k) => j * line + wrap(k, N) * step; let s = 0; for (let k = -B; k <= B; k++) s += from[at(k)]; for (let k = 0; k < N; k++) { to[at(k)] = s * w; s += from[at(k + B + 1)] - from[at(k - B)]; } }
  };
  const mean = new Float32Array(n2); run(H, row, 1, N); yield; run(row, mean, N, 1); yield;
  for (let i = 0; i < n2; i++) T[i] *= Math.min(1.35, Math.max(0.5, 1 + SLICK.SHADE * 10 * (H[i] - mean[i])));
  let shift = 0; for (let k = 0; k < 5; k++) { let s = 0; for (let i = 0; i < n2; i++) s += Math.min(1, Math.max(0, T[i] + shift)); shift += 0.5 - s / n2; } yield;
  const lean = N / M / 2, code = (v) => Math.round(128 + Math.min(1, Math.max(-1, v / MOST)) * 127);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x; out[i * 4] = Math.round(Math.min(1, Math.max(0, T[i] + shift)) * 255);
    out[i * 4 + 2] = code((H[y * N + wrap(x + 1, N)] - H[y * N + wrap(x - 1, N)]) * lean); out[i * 4 + 3] = code((H[wrap(y + 1, N) * N + x] - H[wrap(y - 1, N) * N + x]) * lean);
  }
  return out;
}
export function paintSlick(N) { const it = slickPieces(N); let r = it.next(); while (!r.done) r = it.next(); return r.value; }
