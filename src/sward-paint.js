// The ground's own grain up close: one tiling texture, painted here in code once (no download), that the ground shader
// lays over the satellite photo near the rider (src/groundcover.js). Each channel is its own surface, and each averages
// exactly a half, so the photo's brightness is kept:
//   R  a mown-over meadow from above: thousands of blades lying across one another, combed in swirls, dark between them
//   G  trodden earth: crumbs, clods and gravel, lit from one side
//   B  which blades are green and which have dried to straw
//   A  where the gravel stones are (0 elsewhere)
// (Kept apart from three.js: the tile worker runs it.)
export const SWARD = { SIZE: 512, M: 2.4, BLADES: 9000, STONES: 520 };   // M: metres one tile covers
const hash = (i, k = 0) => { let h = (i * 374761393 + k * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
// smooth noise that repeats every `per` cells
function noise(x, y, per, seed) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const at = (a, b) => hash((((a % per) + per) % per) * 57 + (((b % per) + per) % per) * 1013, seed);
  return (at(xi, yi) * (1 - sx) + at(xi + 1, yi) * sx) * (1 - sy) + (at(xi, yi + 1) * (1 - sx) + at(xi + 1, yi + 1) * sx) * sy;
}
export function paintSward(N = SWARD.SIZE, blades = SWARD.BLADES, stones = SWARD.STONES) {
  const n2 = N * N, R = new Float32Array(n2), G = new Float32Array(n2), B = new Float32Array(n2), A = new Float32Array(n2), w = (v) => ((v % N) + N) % N, u = N / 512;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, a = x / N, b = y / N;
    R[i] = 0.12 + 0.1 * noise(a * 64, b * 64, 64, 1); B[i] = 0.35;
    G[i] = 0.18 * noise(a * 12, b * 12, 12, 2) + 0.24 * noise(a * 48, b * 48, 48, 3) + 0.3 * noise(a * 128, b * 128, 128, 4);
  }
  // blades, the lower ones first: each brightens from its shaded root to its tip
  for (let k = 0; k < blades; k++) {
    let x = hash(k, 11) * N, y = hash(k, 12) * N;
    const over = k / blades, comb = noise(x / N * 4, y / N * 4, 4, 5) * 4.5, turn = (hash(k, 13) - 0.5) * 3.4, len = (13 + hash(k, 14) * 20) * u;
    let q = comb + turn; const bend = (hash(k, 15) - 0.5) * 0.06, lum = 0.2 + 0.42 * over + 0.24 * hash(k, 16), dry = hash(k, 17) < 0.4 ? 0.75 + 0.25 * hash(k, 18) : 0.3 * hash(k, 18);
    for (let s = 0; s < len; s++) {
      const t = s / len, wide = (1.15 - t * 0.75) * u, v = lum * (0.5 + 0.75 * t), xi = Math.floor(x), yi = Math.floor(y);
      for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
        const cx = xi + dx, cy = yi + dy, c = Math.min(1, Math.max(0, wide - Math.hypot(cx - x, cy - y) + 0.45)); if (c <= 0) continue;
        const i = w(cy) * N + w(cx); R[i] += (v - R[i]) * c; B[i] += (dry - B[i]) * c;
      }
      x += Math.cos(q); y += Math.sin(q); q += bend;
    }
  }
  // gravel: rounded stones of mixed size, bright on one side, a dark line under the other
  for (let k = 0; k < stones; k++) {
    const x = hash(k, 21) * N, y = hash(k, 22) * N, r = (1.6 + 6.5 * hash(k, 23) ** 3) * u, sq = 0.65 + 0.35 * hash(k, 24), a = hash(k, 25) * 3.14, ca = Math.cos(a), sa = Math.sin(a), lum = 0.55 + 0.35 * hash(k, 26);
    const e = Math.ceil(r + 2);
    for (let dy = -e; dy <= e; dy++) for (let dx = -e; dx <= e; dx++) {
      const px = (dx * ca + dy * sa) / r, py = (dy * ca - dx * sa) / (r * sq), d = Math.hypot(px, py), i = w(Math.floor(y) + dy) * N + w(Math.floor(x) + dx);
      const c = Math.min(1, Math.max(0, (1 - d) * r + 0.5)), sh = Math.min(1, Math.max(0, (1.35 - Math.hypot(px - 0.4 * ca, py + 0.4 * sa)) * r * 0.5)) * (1 - c);
      G[i] *= 1 - 0.55 * sh; G[i] += (lum * (0.82 - 0.4 * (dx + dy) / (r * 1.6)) - G[i]) * c; A[i] = Math.max(A[i], c);
    }
  }
  const out = new Uint8Array(n2 * 4);
  [[R, 0], [G, 1], [B, 2]].forEach(([F, c]) => {   // each channel averages a half after clipping (a few rounds settle it)
    let shift = 0; for (let k = 0; k < 6; k++) { let s = 0; for (let i = 0; i < n2; i++) s += Math.min(1, Math.max(0, F[i] + shift)); shift += 0.5 - s / n2; }
    for (let i = 0; i < n2; i++) out[i * 4 + c] = Math.round(Math.min(1, Math.max(0, F[i] + shift)) * 255);
  });
  for (let i = 0; i < n2; i++) out[i * 4 + 3] = Math.round(A[i] * 255);
  return out;
}
