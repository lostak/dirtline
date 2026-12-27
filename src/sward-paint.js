// The ground's own grain up close: one tiling texture, painted here in code once (no download), that the ground shader
// lays over the satellite photo near the rider (src/groundcover.js). Each channel is its own surface, and each averages
// exactly a half, so the photo's brightness is kept:
//   R  a meadow from above: tufts of blades that fan out from their roots, combed in swirls, over short growth, with clover in patches
//   G  trodden earth: crumbs, clods and gravel
//   B  which blades are green and which have dried to straw
//   A  where the gravel stones are (0 elsewhere)
// (Kept apart from three.js: the tile worker runs it.)
// The light is painted in too: every stone, clod and blade has a height, is bright on the side the sun is on, dark on the
// other, and throws its shadow. So the ground has relief up close that costs the frame nothing; when the sun moves, the
// tile worker paints it again (src/sward.js). Up in the texture is +z in the world, right is +x, and so whoever lays it
// on the ground must not turn it, or the light comes from the wrong side.
export const SWARD = { SIZE: 1024, M: 2.4, BLADES: 60000, UNDER: 0.45, TUFT: 20, CLOVER: 1300, STONES: 520, TIP: 0.5, HEAP: 0.9, STRAW: [0.12, 0.5],
  TUSSOCK: { N: 230, BLADES: 34, LONG: [15, 19], WIDE: 1, HEART: 15, DARK: 0.7 } };   // TIP: lighter than this the blades turn chalky, so it goes up slower from there; UNDER: the share of its blades that are short growth, TUFT: blades to a tuft; M: metres one tile covers; HEAP: how much lighter the turf
// is in its tufts, a hand wide, than between them (which still shows where single blades are too fine to); STRAW: the share of dry blades in a tuft, and how many more between
// STONE: how much of a pebble stands out (of its radius), CRUMBS: how many crumbs of earth to a stone, CLOD: [20 cm, 5 cm, 2 cm lumps], BLADE: the turf's depth, TUFT: and how much
// higher it stands in tufts (all m);
// SUN: the share of a clear day's light that comes straight from it, LOW: how low it may stand for the paint (its tangent),
// MAX: the brightest a side turned to it gets, against flat ground; STEPS: how far a shadow is followed (pixels)
export const RELIEF = { STONE: 0.75, CRUMBS: 6, CLOD: [0.022, 0.015, 0.005], BLADE: 0.011, TUFT: 0.09, SUN: 0.62, LOW: 0.36, MAX: 1.9, STEPS: 14 };
export const NOON = [-0.45, 0.62, 0.64, 1];   // the light it is painted in unless told: to the sun, and how sharp its shadows are
const hash = (i, k = 0) => { let h = (i * 374761393 + k * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
// smooth noise that repeats every `per` cells
function noise(x, y, per, seed) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const g = lattice(per, seed), x0 = ((xi % per) + per) % per, x1 = x0 + 1 === per ? 0 : x0 + 1, y0 = (((yi % per) + per) % per) * per, y1 = y0 + per === per * per ? 0 : y0 + per;
  return (g[y0 + x0] * (1 - sx) + g[y0 + x1] * sx) * (1 - sy) + (g[y1 + x0] * (1 - sx) + g[y1 + x1] * sx) * sy;
}
const kept = new Map();   // the same lattice is read a million times: worked out once
function lattice(per, seed) {
  const k = per * 64 + seed; let g = kept.get(k); if (!g) { g = new Float64Array(per * per); for (let b = 0; b < per; b++) for (let a = 0; a < per; a++) g[b * per + a] = hash(a * 57 + b * 1013, seed); kept.set(k, g); }
  return g;
}
// what each surface is made of (no light yet), and how high it stands: [grass, soil] in metres
let made = null;
function matter(N, blades, stones) {
  if (made && made.N === N && made.blades === blades && made.stones === stones) return made;
  const n2 = N * N, R = new Float32Array(n2), G = new Float32Array(n2), B = new Float32Array(n2), A = new Float32Array(n2), HG = new Float32Array(n2), HS = new Float32Array(n2), TU = new Float32Array(n2), w = N & (N - 1) ? (v) => ((v % N) + N) % N : (v) => v & (N - 1), u = N / 512, [c1, c2, c3] = RELIEF.CLOD, M = SWARD.M / N;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, a = x / N, b = y / N, n1 = noise(a * 12, b * 12, 12, 2), n2 = noise(a * 48, b * 48, 48, 3), n3 = noise(a * 128, b * 128, 128, 4);
    R[i] = 0.12 + 0.1 * noise(a * 64, b * 64, 64, 1); B[i] = 0.35; { const t = noise(a * 9, b * 9, 9, 6) * 0.4 + noise(a * 20, b * 20, 20, 7) * 0.6, q = Math.min(1, Math.max(0, (t - 0.28) / 0.44)); TU[i] = q * q * (3 - 2 * q); } HG[i] = RELIEF.TUFT * TU[i];
    G[i] = 0.12 + 0.12 * n1 + 0.14 * n2 + 0.14 * n3; HS[i] = c1 * n1 + c2 * n2 + c3 * n3;
  }
  // one blade from (x, y) the way q points: darker at its root, lighter to its tip, with a light middle and thin at the end
  const blade = (x, y, q, len, wide0, bend, lum, dry, low) => {
    const heap = lum * (1 - SWARD.HEAP / 2 + SWARD.HEAP * TU[w(Math.floor(y)) * N + w(Math.floor(x))]);
    for (let s = 0; s < len; s++) {
      const t = s / len, wide = wide0 * (t < 0.3 ? 0.75 + t * 0.83 : 1 - (t - 0.3) * 1.15) * u + 0.2, out = (wide + 0.5) * (wide + 0.5), v = heap * (0.32 + 0.95 * t), high = low + RELIEF.BLADE * (0.3 + 2.8 * t * (1.15 - t)), x1 = Math.floor(x + wide + 0.5), y1 = Math.floor(y + wide + 0.5);
      for (let cy = Math.ceil(y - wide - 0.5); cy <= y1; cy++) for (let cx = Math.ceil(x - wide - 0.5); cx <= x1; cx++) {
        const dd = (cx - x) * (cx - x) + (cy - y) * (cy - y); if (dd >= out) continue;
        const d = Math.sqrt(dd), c = Math.min(1, wide - d + 0.5), i = w(cy) * N + w(cx); R[i] += (v * (1 - 0.35 * Math.min(1, d / wide)) - R[i]) * c; B[i] += (dry - B[i]) * c; HG[i] += (high + RELIEF.TUFT * TU[i] - HG[i]) * c;
      }
      x += Math.cos(q); y += Math.sin(q); q += bend;
    }
  };
  const comb = (x, y) => noise(x / N * 4, y / N * 4, 4, 5) * 4.5, straw = (k, x, y) => (hash(k, 17) < SWARD.STRAW[0] + SWARD.STRAW[1] * (1 - TU[w(Math.floor(y)) * N + w(Math.floor(x))]) ? 0.7 + 0.3 * hash(k, 18) : 0.34 * hash(k, 18));
  // short growth over all of it first, lying every way ...
  const under = Math.round(blades * SWARD.UNDER); for (let k = 0; k < under; k++) { const x = hash(k, 11) * N, y = hash(k, 12) * N; blade(x, y, hash(k, 13) * 6.28, (4 + hash(k, 14) * 7) * u, 0.5, (hash(k, 15) - 0.5) * 0.12, 0.3 + 0.3 * hash(k, 16), straw(k, x, y), 0); }
  // ... then the tufts, the lower ones first: blades that fan out from one root, all leaning over the same way
  const tufts = Math.round((blades - under) / SWARD.TUFT); for (let j = 0; j < tufts; j++) {
    const x0 = hash(j, 41) * N, y0 = hash(j, 42) * N, over = j / tufts, way = comb(x0, y0) + (hash(j, 43) - 0.5) * 2, big = 0.65 + 0.7 * hash(j, 44), tone = 0.85 + 0.3 * hash(j, 45), old = straw(j + 7919, x0, y0);
    for (let k = 0; k < SWARD.TUFT; k++) {
      const id = j * SWARD.TUFT + k + 50021, a = way + (hash(id, 13) + hash(id, 19) - 1) * 2.6, r = hash(id, 20) * 5 * u, b = hash(id, 21) * 6.28, dry = hash(id, 22) < 0.75 ? old : straw(id, x0, y0);
      blade(x0 + Math.cos(b) * r, y0 + Math.sin(b) * r, a, (8 + hash(id, 14) * 17) * big * u, 0.62, (hash(id, 15) - 0.5) * 0.09, tone * (0.4 + 0.3 * over + 0.3 * hash(id, 16)), dry, RELIEF.BLADE * (0.3 + 0.5 * over));
    }
  }
  // ... and here and there a tussock of broad blades (cocksfoot, sedge) over a dark heart: from the saddle a pixel is wider than a fine blade, and
  // these still show
  const T = SWARD.TUSSOCK, many = Math.round(T.N * blades / SWARD.BLADES); for (let j = 0, k0 = 0; k0 < many * 6 && j < many; k0++) {
    const x0 = hash(k0, 61) * N, y0 = hash(k0, 62) * N; if (TU[w(Math.floor(y0)) * N + w(Math.floor(x0))] < hash(k0, 63)) continue; j++;
    const way = comb(x0, y0) + (hash(k0, 64) - 0.5) * 2, big = 0.7 + 0.6 * hash(k0, 65), tone = 0.8 + 0.4 * hash(k0, 66), old = straw(k0 + 91009, x0, y0), e = Math.ceil(T.HEART * big * u);
    for (let dy = -e; dy <= e; dy++) for (let dx = -e; dx <= e; dx++) { const q = 1 - (dx * dx + dy * dy) / (e * e); if (q > 0) R[w(Math.floor(y0) + dy) * N + w(Math.floor(x0) + dx)] *= 1 - T.DARK * q; }
    for (let k = 0; k < T.BLADES; k++) {
      const id = k0 * T.BLADES + k + 700001, over = k / T.BLADES, a = way + (hash(id, 13) + hash(id, 19) - 1) * 3.4, r = hash(id, 20) * 4 * u, b = hash(id, 21) * 6.28;
      blade(x0 + Math.cos(b) * r, y0 + Math.sin(b) * r, a, (T.LONG[0] + hash(id, 14) * T.LONG[1]) * big * u, T.WIDE, (hash(id, 15) - 0.5) * 0.045, tone * (0.34 + 0.34 * over + 0.3 * hash(id, 16)), hash(id, 22) < 0.8 ? old : straw(id, x0, y0), RELIEF.BLADE * (0.9 + 0.9 * over));
    }
  }
  // and clover in patches: three round leaves on a stalk, a paler mark on each
  for (let k = 0; k < SWARD.CLOVER; k++) {
    const x = hash(k, 51) * N, y = hash(k, 52) * N; if (noise(x / N * 6, y / N * 6, 6, 9) < 0.6) continue; const q0 = hash(k, 53) * 6.28, r = (1.5 + 1.5 * hash(k, 54)) * u, lum = 0.34 + 0.3 * hash(k, 55);
    for (let l = 0; l < 3; l++) { const q = q0 + l * 2.094, ox = x + Math.cos(q) * r * 0.95, oy = y + Math.sin(q) * r * 0.95, e = Math.ceil(r + 1); for (let dy = -e; dy <= e; dy++) for (let dx = -e; dx <= e; dx++) {
      const cx = Math.floor(ox) + dx, cy = Math.floor(oy) + dy, px = cx - ox, py = cy - oy, d = Math.hypot(px, py), along = px * Math.cos(q) + py * Math.sin(q), across = Math.abs(py * Math.cos(q) - px * Math.sin(q)), c = Math.min(1, Math.max(0, r * (1 - 0.22 * Math.max(0, along / r) * (1 - Math.min(1, across / r * 3))) - d + 0.5)); if (c <= 0) continue;
      const i = w(cy) * N + w(cx), mark = Math.max(0, 1 - Math.abs(d / r - 0.5) * 6) * 0.1; R[i] += (lum * (0.72 + 0.28 * Math.min(1, across / r * 2.5)) + mark - R[i]) * c; B[i] += (0.06 - B[i]) * c; HG[i] += (RELIEF.BLADE * 1.25 - 0.002 * Math.max(0, 1 - across / r * 4) + RELIEF.TUFT * TU[i] - HG[i]) * c;
    } }
  }
  // crumbs of the same earth first, then gravel: worn stones of mixed size and shape, set in the ground, a little dirt
  // gathered dark round the foot
  for (let k = -Math.round(stones * RELIEF.CRUMBS); k < stones; k++) {
    const crumb = k < 0, x = hash(k, 21) * N, y = hash(k, 22) * N, big = hash(k, 23) ** 3, r = (crumb ? 1.5 + 4 * big : 1.8 + 11 * big) * u, sq = 0.65 + 0.35 * hash(k, 24), a = hash(k, 25) * 3.14, ca = Math.cos(a), sa = Math.sin(a), lum = crumb ? 0.24 + 0.2 * hash(k, 26) : 0.5 + 0.3 * hash(k, 26), t3 = hash(k, 27) * 6.28, t5 = hash(k, 28) * 6.28;
    const e = Math.ceil(r * 1.25 + 2), foot = Math.min(c1, HS[w(Math.floor(y)) * N + w(Math.floor(x))]);
    for (let dy = -e; dy <= e; dy++) for (let dx = -e; dx <= e; dx++) {
      const px = (dx * ca + dy * sa) / r, py = (dy * ca - dx * sa) / (r * sq), th = Math.atan2(py, px), d = Math.hypot(px, py) * (1 + 0.1 * Math.sin(th * 3 + t3) + 0.05 * Math.sin(th * 5 + t5)), i = w(Math.floor(y) + dy) * N + w(Math.floor(x) + dx);
      const c = Math.min(1, Math.max(0, (1 - d) * r + 0.5)), rim = Math.min(1, Math.max(0, (1.3 - d) * r * 0.5)) * (1 - c);
      if (!crumb) G[i] *= 1 - 0.3 * rim; if (c <= 0) continue;
      G[i] += (lum - G[i]) * c; if (!crumb) A[i] = Math.max(A[i], c); HS[i] += (Math.max(HS[i] * (crumb ? 1 : 0), foot + r * M * RELIEF.STONE * Math.sqrt(Math.max(0, 1 - d * d))) - HS[i]) * c;
    }
  }
  return made = { N, blades, stones, R, G, B, A, HG, HS };
}
// how much light each spot of a relief gets from the sky and the sun, against flat ground (1)
export function relight(H, N, light = NOON) {
  const [lx, ly, lz, sharp] = light, flat = Math.hypot(lx, lz) || 1e-6, tan = Math.max(RELIEF.LOW, Math.max(0, ly) / flat), l = Math.hypot(1, tan), X = lx / flat / l, Z = lz / flat / l, Y = tan / l, M = SWARD.M / N, sun = RELIEF.SUN * sharp, sky = 1 - sun;
  const S = new Float32Array(N * N), m = N - 1, two = !(N & m), w = two ? (v) => v & m : (v) => ((v % N) + N) % N, way = [];
  let top = 0; for (let i = 0; i < H.length; i++) if (H[i] > top) top = H[i];
  for (let q = 1, u = Math.max(1, N / 512); q <= RELIEF.STEPS * Math.min(1, N / 512); q++) { const k = q * u, x = Math.round(lx / flat * k), y = Math.round(lz / flat * k); if (x || y) way.push(x, y, Math.hypot(x, y) * M * tan); }
  const W = Float64Array.from(way);
  for (let y = 0; y < N; y++) { const up = w(y + 1) * N, dn = w(y - 1) * N, row = y * N; for (let x = 0; x < N; x++) {
    const i = row + x, h = H[i], gx = (H[row + w(x + 1)] - H[row + w(x - 1)]) / (2 * M), gy = (H[up + x] - H[dn + x]) / (2 * M), n = 1 / Math.sqrt(1 + gx * gx + gy * gy);
    let d = Math.min(RELIEF.MAX, Math.max(0, (Y - gx * X - gy * Z) * n / Y)), hid = 0;
    if (d > 0) for (let k = 0; k < W.length && h + W[k + 2] < top; k += 3) { const over = H[w(y + W[k + 1]) * N + w(x + W[k])] - h - W[k + 2]; if (over > hid) hid = over; }
    d *= 1 - Math.min(1, hid / (M * 0.6)); S[i] = sky * (0.5 + 0.5 * n) + sun * d;   // (hid: soft over half a pixel's height)
  } }
  return S;
}
export function paintSward(N = SWARD.SIZE, blades = SWARD.BLADES, stones = SWARD.STONES, light = NOON) {
  const { R, G, B, A, HG, HS } = matter(N, blades, stones), n2 = N * N, SG = relight(HG, N, light), SS = relight(HS, N, light);
  const out = new Uint8Array(n2 * 4), RL = new Float32Array(n2), GL = new Float32Array(n2); for (let i = 0; i < n2; i++) { const v = R[i] * SG[i]; RL[i] = v < SWARD.TIP ? v : SWARD.TIP + (v - SWARD.TIP) * 0.6; GL[i] = G[i] * SS[i]; }
  [[RL, 0], [GL, 1], [B, 2]].forEach(([F, c]) => {   // each channel averages a half after clipping (a few rounds settle it)
    let shift = 0; for (let k = 0; k < 6; k++) { const by = k < 4 ? 7 : 1; let s = 0, n = 0; for (let i = 0; i < n2; i += by) { const v = F[i] + shift; s += v < 0 ? 0 : v > 1 ? 1 : v; n++; } shift += 0.5 - s / n; }
    for (let i = 0; i < n2; i++) out[i * 4 + c] = Math.round(Math.min(1, Math.max(0, F[i] + shift)) * 255);
  });
  for (let i = 0; i < n2; i++) out[i * 4 + 3] = Math.round(A[i] * 255);
  return out;
}
