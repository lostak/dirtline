// The folds of a mountainside. The height map knows a point every seven metres and is smoothed at that, and the photo of a slope half
// a kilometre off is a pale blur, so an open hillside came out as smooth as a dune. Water has cut every real one: runnels go
// down the fall line, side by side, joining as they go, damp and dark, with drier ribs between them, and here and there the slope has
// slipped into small steps. They are cut by simulated rain, once, into a square whose way down is known (scripts/bake-erosion.mjs, data/slope.bin), and laid on the photo of
// every tile in the worker, turned to the slope under each patch of it, small ones and big ones. That costs nothing to draw. Only
// on open ground that is steep enough, meadow and scree: woods and water keep their picture, and what grows near the rider
// goes over it as before. Pure.
import { canopy } from './decode.js';
import { HILL } from './hillside.js';

export const GULLY = {
  N: 256,                    // the painted square
  LAID: [{ M: 150, PATCH: 8, K: 1, TO: 11 }, { M: 460, PATCH: 32, K: 0.7, TO: 99 }],   // m its side stands for; height pixels (7 m) from one patch to the next; how much; up to so many metres a photo pixel
  RIBS: [[10, 1, 1], [25, 3, 0.55]],   // across the square, down it, how much: the runnels, and the small ones that run into them
  STEPS: 17, STEP: 0.07,     // the small steps, down the square, and how much they count
  SLOPE: [0.12, 0.34],       // rise over run: from none to all of it
  DEEP: 0.36, SUN: 0.5,      // of the photo's brightness: from rib to runnel; how much of the light on their sides
  GREEN: 0.05,               // a runnel is greener by this
  CUT: 0.0105,               // a step of the baked square, against the painted ones
  SCREE: { DULL: [0.09, 0.23], LEFT: 0.22, K: 0.34, SHORE: 14 },   // ground as grey as stones (that much of its colour is not blue) .. as grass or earth. Loose stones run down like sand: they keep no runnels
                             // (with them a stone slope was combed like fur), only so much of them, and are blocks and hollows (K, of the photo's brightness); as many as the slope has from so much of a fold on
  SPAN: 6,                   // height pixels each way that the slope is taken over
};
const G = GULLY, clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v), ramp = ([a, b], v) => { const q = clamp01((v - a) / (b - a)); return q * q * (3 - 2 * q); };
const hash = (i, j) => { let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const noise = (u, v, a, b, s) => { const X = u * a, Y = v * b, i = Math.floor(X), j = Math.floor(Y), f = X - i, g = Y - j, p = f * f * (3 - 2 * f), q = g * g * (3 - 2 * g), at = (x, y) => hash(((x % a) + a) % a + s * 613, ((y % b) + b) % b + s * 271);
  return (at(i, j) * (1 - p) + at(i + 1, j) * p) * (1 - q) + (at(i, j + 1) * (1 - p) + at(i + 1, j + 1) * p) * q; };

// the square: x across the slope, y down it, both ways without a seam. Levels like a texture's, each half the size: how high (mean 0), and its slope across and down
// cut: data/slope.bin, a byte each; without it (it did not come) the folds are painted
export function paintFolds(cut = null, n = G.N) {
  const h = new Float32Array(n * n); if (cut && cut.length === n * n) for (let i = 0; i < h.length; i++) h[i] = cut[i] * G.CUT;
  else for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x / n, v = y / n, wind = 0.035 * (noise(u, v, 4, 5, 1) - 0.5) + 0.014 * (noise(u, v, 9, 13, 2) - 0.5); let s = 0;
    G.RIBS.forEach(([a, b, k], i) => { const r = Math.abs(noise(u + wind, v, a, b, 3 + i) - 0.5) * 2; s += k * Math.min(1, r * 2.6) ** 0.75; });   // (sharp at the bottom, round on top)
    const w = v * G.STEPS + 4 * noise(u, v, 7, 5, 7), saw = w - Math.floor(w); s += G.STEP * noise(u, v, 5, 5, 8) * 2 * (saw < 0.8 ? saw / 0.8 : (1 - saw) / 0.2);
    h[y * n + x] = s;
  }
  let mean = 0; for (const v of h) mean += v / h.length; for (let i = 0; i < h.length; i++) h[i] -= mean;
  const levels = []; let a = h, m = n;
  for (;;) {
    const dx = new Float32Array(m * m), dy = new Float32Array(m * m), w = m - 1, f = m / n; for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) { dx[y * m + x] = (a[y * m + ((x + 1) & w)] - a[y * m + ((x - 1) & w)]) * f * 3; dy[y * m + x] = (a[((y + 1) & w) * m + x] - a[((y - 1) & w) * m + x]) * f * 3; }
    levels.push({ n: m, h: a, dx, dy }); if (m <= 8) return levels;
    const k = m >> 1, b = new Float32Array(k * k); for (let y = 0; y < k; y++) for (let x = 0; x < k; x++) b[y * k + x] = (a[2 * y * m + 2 * x] + a[2 * y * m + 2 * x + 1] + a[(2 * y + 1) * m + 2 * x] + a[(2 * y + 1) * m + 2 * x + 1]) / 4;
    a = b; m = k;
  }
}

// heights: 256 x 256 of a tile (tx, ty), m: metres between two. At the corners of its patches, P height pixels apart (an edge's are the same as the
// neighbour's, but for what the slope differs over a few metres): which way is down, how much there is to be of this, and where on the square it begins
function patches(heights, m, tx, ty, P) {
  const n = 256 / P + 1, X = new Float32Array(n * n), Y = new Float32Array(n * n), K = new Float32Array(n * n), A = new Float32Array(n * n), D = new Float32Array(n * n), S = G.SPAN; let any = false;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = Math.min(255, i * P), y = Math.min(255, j * P), xa = Math.max(0, x - S), xb = Math.min(255, x + S), ya = Math.max(0, y - S), yb = Math.min(255, y + S), o = j * n + i, wi = i + tx * (n - 1), wj = j + ty * (n - 1);
    const gx = (heights[y * 256 + xb] - heights[y * 256 + xa]) / ((xb - xa) * m), gy = (heights[yb * 256 + x] - heights[ya * 256 + x]) / ((yb - ya) * m), l = Math.hypot(gx, gy), u = l || 1;
    X[o] = -gx / u; Y[o] = -gy / u; K[o] = ramp(G.SLOPE, l); any ||= K[o] > 0; A[o] = hash(wi, wj + P); D[o] = hash(wj, wi + P);
  }
  return { n, P, X, Y, K, A, D, any };
}

// How the folds of a tile lighten and darken its photo, F x F points: 127 is by half as much again, -127 to half. null where all of it is flat.
// A piece at a time: yields after some rows. levels: paintFolds()
export function* foldsOf(heights, m, tx, ty, F, levels) {
  const per = 256 / F, res = m * per, [sx, sz] = HILL.SUN, out = new Int8Array(F * F);
  const sets = G.LAID.filter((s) => res <= s.TO).map((s) => { let k = 0; while (k < levels.length - 1 && levels[k].n > s.M / res * 1.4) k++;   // (none of the painted ones is skipped)
    return { ...patches(heights, m, tx, ty, s.PATCH), much: s.K, lv: levels[k], scale: levels[k].n / s.M * m }; }).filter((s) => s.any);
  if (!sets.length) return null;
  const pull = new Float32Array(F), cell = new Int32Array(F), sum = new Float32Array(F);
  for (let y = 0; y < F; y++) {
    if (y % 48 === 47) yield; const hy = (y + 0.5) * per; sum.fill(0);
    for (const s of sets) {
      const { n, P, X, Y, K, A, D } = s, L = s.lv, w = L.n - 1, v = hy / P, j = v | 0, g = v - j, H = g * g * g / (g * g * g + (1 - g) * (1 - g) * (1 - g)), one = per * s.scale;
      for (let x = 0; x < F; x++) { const u = (x + 0.5) * per / P, i = u | 0, f = u - i; cell[x] = i; pull[x] = f * f * f / (f * f * f + (1 - f) * (1 - f) * (1 - f)); }
      // each corner of a patch lays its own, turned its own way down; the nearest counts by far the most
      for (let c = 0; c < 2; c++) {
        const V = c ? H : 1 - H; if (V < 0.05) continue; const cj = j + c, dy = (hy - cj * P) * s.scale;
        for (let i = 0; i < n; i++) {
          const o = cj * n + i, k = K[o]; if (k <= 0.02) continue; const dx = X[o], dz = Y[o], lx = s.much * k * G.SUN * (dz * sx - dx * sz) * V, ly = -s.much * k * G.SUN * (dx * sx + dz * sz) * V, deep = s.much * k * G.DEEP * V;
          const from = Math.max(0, Math.ceil((i - 0.73) * P / per - 0.5)), to = Math.min(F - 1, Math.floor((i + 0.73) * P / per - 0.5)), X0 = ((from + 0.5) * per - i * P) * s.scale;   // (beyond that it is under a twentieth)
          let across = X0 * dz - dy * dx + A[o] * L.n + 4096 * L.n, down = X0 * dx + dy * dz + D[o] * L.n + 4096 * L.n;
          for (let x = from; x <= to; x++, across += one * dz, down += one * dx) { const t = (down & w) * L.n + (across & w), W = cell[x] === i ? 1 - pull[x] : pull[x]; sum[x] += W * (deep * L.h[t] + lx * L.dx[t] + ly * L.dy[t]); }
        }
      }
    }
    for (let x = 0, o = y * F; x < F; x++, o++) { const t = sum[x]; out[o] = (t < -0.45 ? -0.45 : t > 0.4 ? 0.4 : t) * 254; }
  }
  return out;
}

// blocks of stone among smaller ones, from over it: BLOCKS x BLOCKS without a seam, mean 0, a photo pixel each: pale on the side of the sun, dark on the other
const BLOCKS = 128; let blocks = null;
export function paintBlocks(n = BLOCKS) {
  const h = new Float32Array(n * n), out = new Float32Array(n * n), w = n - 1; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = x / n, v = y / n, big = noise(u, v, n / 5 | 0, n / 5 | 0, 21), mid = noise(u, v, n >> 1, n >> 1, 22); h[y * n + x] = big * big * 1.3 + mid * mid * 0.9 + hash(x + 91, y + 17) * 0.35; }
  let mean = 0, most = 0; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) mean += (out[y * n + x] = (h[y * n + x] - h[((y - 1) & w) * n + ((x + 1) & w)]) * 0.9 + h[y * n + x] * 0.5) / (n * n);
  for (let i = 0; i < out.length; i++) most = Math.max(most, Math.abs(out[i] -= mean)); return out.map((v) => v / most);
}

// into the photo, a piece at a time too: px: N x N RGBA, changed in place; folds: F x F of the same tile
export function* layFolds(px, N, folds, F) {
  const s = F / N, i0 = new Int32Array(N), i1 = new Int32Array(N), f = new Float32Array(N); for (let x = 0; x < N; x++) { const u = Math.max(0, (x + 0.5) * s - 0.5); i0[x] = u; i1[x] = Math.min(F - 1, i0[x] + 1); f[x] = u - i0[x]; }
  const S = G.SCREE; blocks ||= paintBlocks();
  for (let y = 0; y < N; y++) {
    if (y % 128 === 127) yield; const a = i0[y] * F, b = i1[y] * F, g = f[y];
    for (let x = 0; x < N; x++) {
      const l = i0[x], r = i1[x], q = f[x], e = (folds[a + l] * (1 - q) + folds[a + r] * q) * (1 - g) + (folds[b + l] * (1 - q) + folds[b + r] * q) * g; if (e < 3 && e > -3) continue;
      const o = (y * N + x) * 4, R = px[o], V = px[o + 1], B = px[o + 2], mx = R > V ? R : V, dull = (mx - B) / (mx + 1); if (dull < -0.06) continue;   // (water, deep shade)
      const open = (1 - clamp01(canopy(R, V, B) * 2.5)) * clamp01((dull + 0.06) / 0.06); if (open <= 0) continue;
      const soft = clamp01((dull - S.DULL[0]) / (S.DULL[1] - S.DULL[0])), k = S.LEFT + (1 - S.LEFT) * soft, size = e < 0 ? -e : e;
      const t = 1 + open * (e * k / 254 + (soft < 1 ? (1 - soft) * S.K * (size < S.SHORE ? size / S.SHORE : 1) * blocks[(y & (BLOCKS - 1)) * BLOCKS + (x & (BLOCKS - 1))] : 0)), gr = e < 0 ? -e / 127 * open * G.GREEN * soft : 0; px[o] = R * t * (1 - gr); px[o + 1] = V * t; px[o + 2] = B * t * (1 - gr * 0.6);
    }
  }
}
