// A mountainside from across the valley, painted once by the tile worker (src/farslope.js lays it on): a slope that rain has
// run down. Water starts everywhere, each spot sends its own on to the lowest of the spots below it, and where much of it
// passes the ground is cut deeper, which brings in more: gullies that meet on the way down, with sharp ribs between them.
// The sheet has no seams, neither across nor from its foot to its top. Red: light and dark (a half: as the photo has it);
// green: how much of a hollow it is; blue: how stony (scree under the ribs, outcrops on them). Pure: no three.js.
export const RIBSHEET = {
  N: 256, WIDE: 1500, HIGH: 2000,      // px a side, and the metres they cover, across and down
  TURNS: 26, CUT: 0.085, FROM: 14, POW: 0.8, KEEP: 0.985,  // rounds of rain, how deep one cuts, from how much water on (spots' worth: less only wets the grass), how much more a big stream does, and how much of the water goes on from row to row (the rest seeps away: a gully has a beginning)
  CREEP: 0.16,                        // how much the ground evens out between two rounds: ribs are round-shouldered
  LIGHT: 0.55, DEEP: 0.42, GRIT: 0.4,  // the sheet's contrast: a rib's lit and shaded side, a hollow's gloom, scree and outcrops
};
const hash = (i, j) => { let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const noise = (x, y, sx, sy) => { const X = x * sx, Y = y * sy, i = Math.floor(X), j = Math.floor(Y), f = X - i, g = Y - j, a = f * f * (3 - 2 * f), b = g * g * (3 - 2 * g), at = (p, q) => hash(((p % sx) + sx) % sx + sx * 977, ((q % sy) + sy) % sy + sy * 31);
  return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b; };

// the ground (px units of height, on top of the slope itself) and the water that runs over it
export function carve(n = RIBSHEET.N, turns = RIBSHEET.TURNS) {
  const h = new Float32Array(n * n), w = new Float32Array(n * n), t = new Float32Array(n * n), at = (x) => (x + n) % n;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) h[y * n + x] = 26 * noise(x / n, y / n, 5, 2) + 12 * noise(x / n, y / n, 11, 5) + 4 * noise(x / n, y / n, 29, 15) + 1.2 * hash(x, y + 999);
  for (let k = 0; k < turns; k++) {
    // two laps down the sheet, so that what leaves its foot comes in again at its top
    w.fill(1);
    for (let lap = 0; lap < 2; lap++) for (let y = 0; y < n; y++) {
      const r = y * n, d = ((y + 1) % n) * n; for (let x = 0; x < n; x++) w[d + x] = 1;
      for (let x = 0; x < n; x++) { let to = x, low = h[d + x]; const a = at(x - 1), b = at(x + 1); if (h[d + a] + 0.25 < low) { low = h[d + a] + 0.25; to = a; } if (h[d + b] + 0.25 < low) to = b; w[d + to] += w[r + x] * RIBSHEET.KEEP; }
    }
    for (let i = 0; i < h.length; i++) t[i] = h[i] - RIBSHEET.CUT * Math.min(26, Math.max(0, w[i] - RIBSHEET.FROM) ** RIBSHEET.POW) * (1 - k / turns * 0.5);
    let mean = 0;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * n + x, side = (t[y * n + at(x - 1)] + t[y * n + at(x + 1)]) / 2, down = (t[at(y - 1) * n + x] + t[at(y + 1) * n + x]) / 2; h[i] = t[i] + (side - t[i]) * RIBSHEET.CREEP * 2 + (down - t[i]) * RIBSHEET.CREEP; mean += h[i] / h.length; }
    for (let i = 0; i < h.length; i++) h[i] -= mean;
  }
  return { h, w };
}
export function paintRibs(n = RIBSHEET.N) {
  const { h, w } = carve(n), px = new Uint8Array(n * n * 4), at = (x) => (x + n) % n, S = RIBSHEET, light = new Float32Array(n * n);
  let mean = 0; const deep = new Float32Array(n * n), stony = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, across = (h[y * n + at(x + 1)] - h[y * n + at(x - 1)]) / 2, u = x / n, v = y / n;
    let round = 0; for (let d = 2; d <= 6; d += 2) round += (h[y * n + at(x - d)] + h[y * n + at(x + d)]) / 6;
    const hollow = Math.max(-1, Math.min(1, (round - h[i]) / 9)); deep[i] = hollow;
    const calm = 0.3 + 0.7 * Math.min(1, Math.max(0, (noise(u, v, 4, 3) * 0.6 + noise(u, v, 10, 7) * 0.4 - 0.36) * 4));   // (here a slope is cut to pieces, there it is a smooth alp)
    // stones lie on the ribs and in fans, in patches; each a px or two
    const patch = Math.min(1, Math.max(0, (noise(u, v, 9, 6) * 0.7 + noise(u, v, 23, 17) * 0.5 - 0.35 * hollow - 0.52) * 4)); stony[i] = patch;
    light[i] = S.LIGHT * Math.tanh(across * 0.3) * calm - S.DEEP * hollow * calm + S.GRIT * (0.35 + 0.65 * patch) * (hash(x + 7, y * 3 + 1) * 0.6 + noise(u, v, n >> 1, n >> 1) * 0.6 - 0.6);
    mean += light[i] / light.length;
  }
  for (let i = 0; i < light.length; i++) { const c = (v) => Math.round(255 * Math.min(1, Math.max(0, v))); px[i * 4] = c(0.5 + light[i] - mean); px[i * 4 + 1] = c(0.5 + 0.5 * deep[i]); px[i * 4 + 2] = c(stony[i]); px[i * 4 + 3] = 255; }
  return px;
}
