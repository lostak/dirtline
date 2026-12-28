// The sky's clouds, as the tile worker makes them ready (src/clouds.js wears them, src/scene.js draws the sky with them):
//   billow what the heaps of fair weather are made of: src/cloudmarch.js ray marches them while you ride. Painted here
//   veil   thin high cloud and the grey deck of a dull day: tiling noise, painted here. R: the veil; G: a finer one
export const CLOUDP = { CUBE: 64, VEIL: 256, UNITS: 16 };
const hash = (i, k = 0) => { let h = (i * 374761393 + k * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// value noise of four octaves, 0..1, repeating every UNITS of its own units
export function paintVeil(N = CLOUDP.VEIL) {
  const px = new Uint8Array(N * N * 2), sum = new Float32Array(N * N * 2);
  for (let o = 0; o < 4; o++) {
    const per = CLOUDP.UNITS << o;
    const lat = new Float32Array(per * per); for (let i = 0; i < per * per; i++) lat[i] = hash(i, 60 + o);
    const amp = 0.53 / (1 << o), fine = o ? 0.57 / (1 << (o - 1)) : 0;
    for (let y = 0; y < N; y++) {
      const v = (y / N) * per, yi = Math.floor(v), fy = v - yi, sy = fy * fy * (3 - 2 * fy), a = yi * per, b = ((yi + 1) % per) * per;
      for (let x = 0; x < N; x++) {
        const u = (x / N) * per, xi = Math.floor(u), fx = u - xi, sx = fx * fx * (3 - 2 * fx), x1 = (xi + 1) % per;
        const v0 = (lat[a + xi] * (1 - sx) + lat[a + x1] * sx) * (1 - sy) + (lat[b + xi] * (1 - sx) + lat[b + x1] * sx) * sy, i = (y * N + x) * 2;
        sum[i] += amp * v0; sum[i + 1] += fine * v0;
      }
    }
  }
  for (let i = 0; i < px.length; i++) px[i] = Math.round(Math.min(1, sum[i]) * 255);
  return px;
}

// The billows, for clouds that are ray marched (src/cloudmarch.js): a cube of n x n x n, tiling every way, two numbers a texel. R: how near you are to the
// middle of a ball, balls in three sizes one on another (4, 8 and 16 to the cube), so that what is cut out of it is round and lumpy like a cauliflower.
// G: the same with small ones, 8 and 16, to fray the edges with. Both evened out to use the whole of 0..1.
export function paintBillow(n = CLOUDP.CUBE) {
  const balls = (cells, seed) => {
    const out = new Float32Array(n * n * n), per = n / cells, at = new Float32Array(cells ** 3 * 3); for (let i = 0; i < at.length; i++) at[i] = hash(i, seed);
    // (every ball's own dots, not every dot's balls: only those near enough to be in it)
    out.fill(9); const r = per * 1.05, R2 = r * r;
    for (let c = 0, q = 0; c < cells; c++) for (let b = 0; b < cells; b++) for (let a = 0; a < cells; a++, q += 3) {
      const x = (a + at[q]) * per, y = (b + at[q + 1]) * per, z = (c + at[q + 2]) * per;
      for (let k = Math.ceil(z - r); k <= z + r; k++) { const dz = (k - z) ** 2, kk = ((k % n) + n) % n * n * n; for (let j = Math.ceil(y - r); j <= y + r; j++) { const dy = dz + (j - y) ** 2; if (dy > R2) continue; const jj = kk + ((j % n) + n) % n * n; for (let i = Math.ceil(x - r); i <= x + r; i++) { const d = (dy + (i - x) ** 2) / R2, o = jj + ((i % n) + n) % n; if (d < out[o]) out[o] = d; } } }
    }
    for (let i = 0; i < out.length; i++) out[i] = 1 - Math.min(1, Math.sqrt(out[i])); return out;
  };
  const a = balls(4, 11), b = balls(8, 12), c = balls(16, 13), px = new Uint8Array(n * n * n * 2), even = (f, o) => {
    const v = new Float32Array(n * n * n), hist = new Uint32Array(256); let lo = Infinity, hi = -Infinity; for (let i = 0; i < v.length; i++) { const w = v[i] = f(i); if (w < lo) lo = w; if (w > hi) hi = w; }
    for (let i = 0; i < v.length; i++) hist[Math.floor((v[i] - lo) / (hi - lo) * 255)]++; const at = (share) => { let s = 0, q = 0; while (q < 255 && s < share * v.length) s += hist[q++]; return lo + q / 255 * (hi - lo); }, x = at(0.01), y = at(0.99);
    for (let i = 0; i < v.length; i++) px[i * 2 + o] = Math.round(Math.max(0, Math.min(1, (v[i] - x) / (y - x))) * 255);
  };
  even((i) => a[i] * 0.55 + b[i] * 0.29 + c[i] * 0.16, 0); even((i) => b[i] * 0.55 + c[i] * 0.45, 1); return px;
}
