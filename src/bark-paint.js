// The bark of the trees, painted here in code once (no download): a sheet for each kind, W dots round a trunk (M[0] m of it) and H up it
// (M[1] m), that tiles both ways. What a trunk shows (src/foliage.js) is one look at it, near and far.
//   R    the bark: its plates, each its own tone, dark in the furrows. It averages a half, so a tree keeps its colour
//   G    what else is on it, by the kind: lichen; on a pine how much of it is a plate's orange skin; on a birch the black; on a gum
//        the old grey bark, not yet shed
//   (MEAN: how much of that there is on the whole)
//   B, A how it slopes, round the trunk and up it: BARKS.MOST at the ends, level at 128
// (Kept apart from three.js: the tile worker runs it, a piece at a time.)
export const BARKS = { W: 256, H: 512, M: [0.56, 1.12], DRAWN: 0.8, MOST: 1.4, SCALES: 0, FURROWS: 1, PLATES: 2, WHITE: 3, GUM: 4, N: 5, MEAN: [0.1, 0.08, 0.57, 0.05, 0.45], SHADE: 9, BLUR: 4 };
const hash = (i, k = 0) => { let h = (i * 374761393 + k * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const wrap = (v, n) => ((v % n) + n) % n, sm = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
// smooth noise, px by py lumps to the sheet
function noise(a, b, px, py, seed) {
  const x = a * px, y = b * py, xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), at = (i, j) => hash(wrap(i, px) * 57 + wrap(j, py) * 1013, seed);
  return (at(xi, yi) * (1 - sx) + at(xi + 1, yi) * sx) * (1 - sy) + (at(xi, yi + 1) * (1 - sx) + at(xi + 1, yi + 1) * sx) * sy;
}
// px by py scattered plates: which one this is in, the way to its middle, and how far it is to the next one's
function plates(a, b, px, py, seed, o) {
  const x = a * px, y = b * py, xi = Math.floor(x), yi = Math.floor(y); let n = 9, m = 9;
  for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
    const id = wrap(xi + i, px) * 57 + wrap(yi + j, py) * 1013, dx = xi + i + 0.1 + 0.8 * hash(id, seed) - x, dy = yi + j + 0.1 + 0.8 * hash(id, seed + 1) - y, d = Math.hypot(dx, dy);
    if (d < n) { m = n; n = d; o.id = id; o.dx = dx; o.dy = dy; } else if (d < m) m = d;
  }
  o.edge = m - n; return o;
}
const o = {};
// each kind at (a, b), 0 .. 1 across its sheet: out[0] how far it stands out (m, on a sheet DRAWN m wide), [1] its tone, [2] what else is on it
const KIND = [
  // spruce: thin round scales, loose at their lower edge
  (a, b, out) => {
    const n1 = noise(a, b, 5, 7, 1), n2 = noise(a, b, 21, 30, 2), n3 = noise(a, b, 80, 160, 3); plates(a + (n2 - 0.5) * 0.09 + (n3 - 0.5) * 0.02, b + (n1 - 0.5) * 0.05 + (n2 - 0.5) * 0.035, 14, 19, 5, o); const h = hash(o.id, 7), e = 1 - (1 - sm(0.0, 0.34, o.edge)) * (0.25 + 0.75 * sm(-0.35, 0.3, o.dy) * (0.5 + h * 0.5)), loose = o.dy * 0.9 + o.dx * (h - 0.5) * 0.8;
    out[0] = 0.010 * e + 0.009 * loose + 0.006 * n1 + 0.0025 * n3 + 0.004 * h; out[1] = 0.32 + 0.2 * e + 0.26 * (h - 0.5) + 0.16 * (n3 - 0.5) + 0.12 * (n1 - 0.5); out[2] = sm(0.56, 0.74, noise(a, b, 4, 6, 8) * 0.6 + n2 * 0.4) * e;
  },
  // oak, ash, maple: long ridges that part and meet again round deep furrows, cracked across
  (a, b, out) => {
    const n1 = noise(a, b, 4, 5, 11), n2 = noise(a, b, 13, 18, 12), n3 = noise(a, b, 70, 90, 13), n4 = noise(a, b, 60, 9, 19); plates(a + (n1 - 0.5) * 0.14 + (n2 - 0.5) * 0.03, b + (n2 - 0.5) * 0.05, 12, 3, 15, o); const h = hash(o.id, 17), e = sm(0.02, 0.42, o.edge), across = b * 26 + hash(o.id, 14) * 9 + (n3 - 0.5) * 0.25 + (n2 - 0.5) * 1.6, split = (1 - sm(0.0, 0.1, Math.abs(across - Math.round(across)))) * sm(0.55, 0.95, hash(Math.round(across) + o.id * 31, 20));
    out[0] = 0.028 * e + 0.004 * h + 0.004 * n4 * e + 0.003 * n3 - 0.006 * split * e; out[1] = 0.22 + 0.32 * e + 0.12 * (h - 0.5) + 0.16 * (n4 - 0.5) + 0.14 * (n3 - 0.5) - 0.16 * split * e; out[2] = sm(0.55, 0.72, noise(a, b, 3, 4, 18) * 0.65 + n2 * 0.35) * sm(0.35, 0.9, e);
  },
  // pine: broad flat plates like a jigsaw, flaked off in layers, black cracks between
  (a, b, out) => {
    const n1 = noise(a, b, 5, 8, 21), n2 = noise(a, b, 17, 26, 22), n3 = noise(a, b, 76, 120, 23); plates(a + (n1 - 0.5) * 0.12 + (n2 - 0.5) * 0.06, b + (n2 - 0.5) * 0.07, 5, 6, 25, o); const h = hash(o.id, 27), e = sm(0.05, 0.2, o.edge), layer = noise(a, b, 9, 12, 26) * 3 + n2 * 1.6 + h * 2, li = Math.floor(layer), lf = layer - li, flake = sm(0, 0.16, lf);
    out[0] = 0.026 * e + (0.0035 * (li + flake) + 0.002 * n3) * e; out[1] = 0.24 + 0.24 * e + (0.2 * (hash(li + 31 * o.id, 28) - 0.5) - 0.16 * (1 - flake)) * e + 0.12 * (n3 - 0.5); out[2] = e * (0.55 + 0.45 * hash(li + 17 * o.id, 29));
  },
  // birch and aspen: white, with fine dark lines across it, and black eyes under a brow where limbs fell off
  (a, b, out) => {
    const n1 = noise(a, b, 4, 5, 31), n2 = noise(a, b, 7, 110, 32) * 0.8 + 0.2 * noise(a, b, 30, 110, 40), n3 = noise(a, b, 40, 60, 33); let ink = sm(0.62, 0.76, n2) * 0.6 * sm(0.35, 0.6, noise(a, b, 5, 9, 36)), h = 0.006 * n1 + 0.0015 * n3;
    for (let k = 0; k < 3; k++) { let dx = a - hash(k, 34) + (n1 - 0.5) * 0.02, dy = b - (k + 0.1 + 0.8 * hash(k, 35)) / 3; dx -= Math.round(dx); dy -= Math.round(dy); const s = 0.35 + 0.75 * hash(k, 37), x = dx / (0.085 * s), y = dy / (0.017 * s) + (n3 - 0.5) * 0.9, r = Math.hypot(x, y) + (n3 - 0.5) * 0.7, eye = 1 - sm(0.7, 1.1, r), brow = 1 - sm(0.12, 0.5, Math.abs(y - 1.9 + (0.45 + 0.6 * hash(k, 39)) * x * x) + 0.4 * Math.max(0, Math.abs(x) - 1.3)); ink = Math.max(ink, eye * (0.7 + 0.3 * n3), brow * (0.3 + 0.7 * n3)); h += 0.012 * (1 - sm(0.8, 2.2, r)) - 0.008 * eye; }
    out[0] = h - 0.0015 * ink; out[1] = 0.5 + 0.3 * (n1 - 0.5) + 0.16 * (n3 - 0.5) + 0.1 * (noise(a, b, 3, 24, 38) - 0.5); out[2] = ink;
  },
  // gum: smooth and pale, the old grey bark coming away in long strips
  (a, b, out) => {
    const n1 = noise(a, b, 4, 3, 41), n2 = noise(a, b, 12, 7, 42), n3 = noise(a, b, 50, 24, 43), n4 = noise(a, b, 90, 130, 44), s = noise(a + (n1 - 0.5) * 0.14, b, 9, 2, 45) * 0.62 + n2 * 0.28 + n3 * 0.1, old = sm(0.5, 0.545, s), curl = old * (1 - sm(0.545, 0.6, s));
    out[0] = 0.006 * old + 0.006 * curl + 0.008 * n1 + 0.001 * n4 + 0.0015 * n3 * old; out[1] = 0.5 + 0.22 * (noise(a, b, 5, 2, 46) - 0.5) + 0.14 * (n2 - 0.5) + (0.24 * (n3 - 0.5) + 0.1 * (n4 - 0.5)) * (0.4 + 0.6 * old) + 0.1 * curl; out[2] = old * (0.75 + 0.25 * n3);
  },
];
export const barkAt = (kind, a, b, out = [0, 0, 0]) => { KIND[kind](a, b, out); return out; };
// all the sheets, one after the other
export function* barkPieces(W = BARKS.W, H = BARKS.H) {
  const n2 = W * H, out = new Uint8Array(n2 * 4 * BARKS.N), up = new Float32Array(n2), T = new Float32Array(n2), row = new Float32Array(n2), mean = new Float32Array(n2), q = [0, 0, 0], B = Math.max(1, Math.round(BARKS.BLUR * W / 256)), w = 1 / (2 * B + 1);
  for (let kind = 0; kind < BARKS.N; kind++) {
    const base = kind * n2 * 4;
    for (let y = 0; y < H; y++) { for (let x = 0; x < W; x++) { const i = y * W + x; barkAt(kind, x / W, y / H, q); up[i] = q[0]; T[i] = q[1]; out[base + i * 4 + 1] = Math.round(Math.min(1, Math.max(0, q[2])) * 255); } if (y % 24 === 23) yield; }
    // the hollows are dark: how far each spot stands over the mean of what is round it
    for (let y = 0; y < H; y++) { let s = 0; for (let k = -B; k <= B; k++) s += up[y * W + wrap(k, W)]; for (let x = 0; x < W; x++) { row[y * W + x] = s * w; s += up[y * W + wrap(x + B + 1, W)] - up[y * W + wrap(x - B, W)]; } }
    for (let x = 0; x < W; x++) { let s = 0; for (let k = -B; k <= B; k++) s += row[wrap(k, H) * W + x]; for (let y = 0; y < H; y++) { mean[y * W + x] = s * w; s += row[wrap(y + B + 1, H) * W + x] - row[wrap(y - B, H) * W + x]; } } yield;
    for (let i = 0; i < n2; i++) T[i] *= Math.min(1.5, Math.max(0.35, 1 + BARKS.SHADE * 5 * (up[i] - mean[i])));
    let shift = 0; for (let k = 0; k < 5; k++) { let s = 0; for (let i = 0; i < n2; i++) s += Math.min(1, Math.max(0, T[i] + shift)); shift += 0.5 - s / n2; }
    const lean = W / BARKS.DRAWN / 2, code = (v) => Math.round(128 + Math.min(1, Math.max(-1, v / BARKS.MOST)) * 127);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, k = base + i * 4; out[k] = Math.round(Math.min(1, Math.max(0, T[i] + shift)) * 255);
      out[k + 2] = code((up[y * W + wrap(x + 1, W)] - up[y * W + wrap(x - 1, W)]) * lean); out[k + 3] = code((up[wrap(y + 1, H) * W + x] - up[wrap(y - 1, H) * W + x]) * lean);
    } yield;
  }
  return out;
}
export function paintBark(W, H) { const it = barkPieces(W, H); let r = it.next(); while (!r.done) r = it.next(); return r.value; }
