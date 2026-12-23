// Shadows in the photo, off the ground. A satellite photo shows every tree as a dark blob: its crown and its shadow, seen from
// above. From the saddle a hillside is seen nearly edge-on, and those blobs, lying flat on it, smear into dark streaks. The
// trees themselves stand there as models, so the ground under them takes most of its darkness back from the land around it.
// Runs in the tile worker on RGBA bytes, once everything that looks for trees has read the photo; pure.
export const LIFT = {
  REACH: 26,   // m: the land around a pixel, that it is compared with
  K: 0.85,      // how much of a dark pixel's difference goes
};
// px: n x n RGBA, changed in place; m: metres a pixel. Only pixels darker than their surroundings change, and all alpha ends at 255
export function liftShadows(px, n, m, { REACH, K } = LIFT) {
  const c = Math.max(2, Math.round(REACH / m)), g = Math.max(1, Math.ceil(n / c)), sum = new Float32Array(g * g * 4);
  for (let y = 0; y < n; y++) { const row = Math.floor(y / c) * g; for (let x = 0; x < n; x++) { const o = (row + Math.floor(x / c)) * 4, k = (y * n + x) * 4; sum[o] += px[k]; sum[o + 1] += px[k + 1]; sum[o + 2] += px[k + 2]; sum[o + 3]++; } }
  for (let i = 0; i < g * g; i++) { const w = 1 / sum[i * 4 + 3]; sum[i * 4] *= w; sum[i * 4 + 1] *= w; sum[i * 4 + 2] *= w; }
  // each pixel against the four cells round it, by nearness (no edges between cells)
  const i0 = new Int32Array(n), i1 = new Int32Array(n), f = new Float32Array(n);
  for (let x = 0; x < n; x++) { const u = (x + 0.5) / c - 0.5, a = Math.floor(u); i0[x] = Math.min(g - 1, Math.max(0, a)); i1[x] = Math.min(g - 1, a + 1); f[x] = u - a; }
  const line = new Float32Array(g * 3);
  for (let y = 0; y < n; y++) {
    const A = i0[y] * g * 4, B = i1[y] * g * 4, t = f[y];
    for (let i = 0; i < g; i++) for (let q = 0; q < 3; q++) line[i * 3 + q] = sum[A + i * 4 + q] * (1 - t) + sum[B + i * 4 + q] * t;
    for (let x = 0; x < n; x++) {
      const k = (y * n + x) * 4, a = i0[x] * 3, b = i1[x] * 3, s = f[x], R = line[a] + (line[b] - line[a]) * s, G = line[a + 1] + (line[b + 1] - line[a + 1]) * s, H = line[a + 2] + (line[b + 2] - line[a + 2]) * s;
      if (0.3 * (R - px[k]) + 0.59 * (G - px[k + 1]) + 0.11 * (H - px[k + 2]) > 0) { px[k] += (R - px[k]) * K; px[k + 1] += (G - px[k + 1]) * K; px[k + 2] += (H - px[k + 2]) * K; }
      px[k + 3] = 255;
    }
  }
}
