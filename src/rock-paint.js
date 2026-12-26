// The face of a rock up close, painted here in code once (no download) as a tiling texture that every stone, boulder and
// crag wears (src/rocks.js stoneLook):
//   R  the stone: chipped into facets and split by cracks, speckled with its minerals, dark in the hollows and worn pale on
//      the edges. It averages a half, so the rock keeps its colour
//   G  crusts of lichen, ragged rounds with a paler rim (0 elsewhere)
//   B  weathering: broad blotches, averaging a half
//   A  how far it stands out: the deepest crack 0, the highest edge 1
// No light is painted in, only hollows and edges: a stone has sides facing every way, and the shader lights A. (Kept apart from three.js: the tile
// worker runs it.)
export const ROCK = { SIZE: 512, PLATES: 4, CHIPS: 13, LICHEN: 34, CRACK: 0.035, DEEP: 0.2, HOLLOW: 3.4, BLUR: 3 };
const hash = (i, k = 0) => { let h = (i * 374761393 + k * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const wrap = (v, n) => ((v % n) + n) % n;
function noise(x, y, per, seed) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), at = (a, b) => hash(wrap(a, per) * 57 + wrap(b, per) * 1013, seed);
  return (at(xi, yi) * (1 - sx) + at(xi + 1, yi) * sx) * (1 - sy) + (at(xi, yi + 1) * (1 - sx) + at(xi + 1, yi + 1) * sx) * sy;
}
// the nearest of `per` x `per` scattered points: how much farther the second nearest is, which it is, and the way to it
function cells(x, y, per, seed, o) {
  const xi = Math.floor(x), yi = Math.floor(y); let a = 9, b = 9;
  for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
    const id = wrap(xi + i, per) * 57 + wrap(yi + j, per) * 1013, dx = xi + i + 0.15 + 0.7 * hash(id, seed) - x, dy = yi + j + 0.15 + 0.7 * hash(id, seed + 1) - y, d = Math.hypot(dx, dy);
    if (d < a) { b = a; a = d; o.id = id; o.dx = dx; o.dy = dy; } else if (d < b) b = d;
  }
  o.edge = b - a; return o;
}
export function paintRock(N = ROCK.SIZE) {
  const n2 = N * N, H = new Float32Array(n2), T = new Float32Array(n2), L = new Float32Array(n2), W = new Float32Array(n2), o = {}, { PLATES, CHIPS } = ROCK;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, a = x / N, b = y / N, n1 = noise(a * 5, b * 5, 5, 1), n2 = noise(a * 11, b * 11, 11, 2), n3 = noise(a * 28, b * 28, 28, 3), n4 = noise(a * 70, b * 70, 70, 4), wx = (n2 - 0.5) * 0.09 + (n3 - 0.5) * 0.03, wy = (n1 - 0.5) * 0.12 + (n4 - 0.5) * 0.015;
    // big plates with cracks between some of them; on them, small chipped facets, each tilted its own way
    cells((a + wx) * PLATES, (b + wy) * PLATES, PLATES, 11, o); const plate = hash(o.id, 13), slope = o.dx * (hash(o.id, 14) - 0.5) + o.dy * (hash(o.id, 15) - 0.5);
    // (a crack opens and closes along its way: most of a plate's edge is only a change of slope, no line)
    const open = Math.min(1, Math.max(0, (noise(a * 9, b * 9, 9, 9) - 0.52) * 5)), split = 1 - Math.min(1, o.edge / (ROCK.CRACK * (0.4 + plate)));
    cells((a + wy * 0.7) * CHIPS, (b + wx * 0.7) * CHIPS, CHIPS, 21, o); const chip = o.dx * (hash(o.id, 23) - 0.5) + o.dy * (hash(o.id, 24) - 0.5);
    H[i] = slope * 0.5 + chip * 0.6 + n3 * 0.2 + n4 * 0.17 - split ** 2 * open * ROCK.DEEP;
    // minerals: pale grains and a few dark ones, two dots across, between the finest dust
    const m = hash((y >> 1) * N + (x >> 1), 6); T[i] = 0.34 + 0.16 * n1 + 0.12 * n2 + 0.16 * slope + 0.1 * plate + 0.05 * hash(o.id, 25) + 0.16 * (hash(i, 5) - 0.5) + (m > 0.93 ? 0.13 : m < 0.05 ? -0.12 : 0);
    W[i] = 0.5 * noise(a * 3, b * 3, 3, 6) + 0.3 * noise(a * 8, b * 8, 8, 7) + 0.2 * n3;
  }
  for (let k = 0; k < ROCK.LICHEN; k++) {
    const x = hash(k, 31) * N, y = hash(k, 32) * N, r = (4 + 16 * hash(k, 33) ** 2) * N / 256, e = Math.ceil(r * 1.4), t = hash(k, 34) * 6.28;
    for (let dy = -e; dy <= e; dy++) for (let dx = -e; dx <= e; dx++) {
      const px = Math.floor(x) + dx, py = Math.floor(y) + dy, th = Math.atan2(dy, dx), d = Math.hypot(dx, dy) / r * (1 + 0.12 * Math.sin(th * 3 + t) + 0.45 * (noise(wrap(px, N) / N * 32, wrap(py, N) / N * 32, 32, 8) - 0.5)), i = wrap(py, N) * N + wrap(px, N);
      const c = Math.min(1, Math.max(0, (1 - d) * r * 0.6)); L[i] = Math.max(L[i], c * (0.55 + 0.45 * Math.min(1, d * d * 1.2)));
    }
  }
  // hollows and edges: how far each spot stands over the mean of what is round it
  const row = new Float32Array(n2), mean = new Float32Array(n2), B = Math.round(ROCK.BLUR * N / 256), w = 1 / (2 * B + 1);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let s = 0; for (let k = -B; k <= B; k++) s += H[y * N + wrap(x + k, N)]; row[y * N + x] = s * w; }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let s = 0; for (let k = -B; k <= B; k++) s += row[wrap(y + k, N) * N + x]; mean[y * N + x] = s * w; }
  for (let i = 0; i < n2; i++) T[i] *= Math.min(1.7, Math.max(0.42, 1 + ROCK.HOLLOW * (H[i] - mean[i])));
  const out = new Uint8Array(n2 * 4);
  [[T, 0], [W, 2]].forEach(([F, c]) => {
    let shift = 0; for (let k = 0; k < 6; k++) { let s = 0; for (let i = 0; i < n2; i++) s += Math.min(1, Math.max(0, F[i] + shift)); shift += 0.5 - s / n2; }
    for (let i = 0; i < n2; i++) out[i * 4 + c] = Math.round(Math.min(1, Math.max(0, F[i] + shift)) * 255);
  });
  let lo = 1e9, hi = -1e9; for (const h of H) { lo = Math.min(lo, h); hi = Math.max(hi, h); }
  for (let i = 0; i < n2; i++) { out[i * 4 + 1] = Math.round(L[i] * 255); out[i * 4 + 3] = Math.round((H[i] - lo) / (hi - lo) * 255); }
  return out;
}
