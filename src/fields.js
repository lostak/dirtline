// Crops, paddocks and hay meadows that a satellite photo shows as dark green as a forest. Colour can't tell them apart, but
// a crown from above is a lit top beside its own shadow, while a crop or a lawn is one even tone. So whatever is smooth is
// open ground: no trees stand on it, and it keeps its own colour. Measured on 22 tiles against OpenStreetMap: crops vary by
// about 3% from one 9 m cell to the next, woods by 8% or more, and under 2% of woods are as smooth as SMOOTH.
// Runs in the tile worker on RGBA bytes; pure.
export const FIELD = {
  G: 256,          // the grid it is judged on, whatever the photo's size, so a tile keeps its fields as it sharpens
  SMOOTH: 0.045,   // the spread of brightness over 5 x 5 cells, of its mean
  EDGE: 0.12,      // a cell beside a smooth patch and this near its brightness is part of it: a field reaches its own edge, a hedge doesn't join it
  SIZE: [4, 24],   // and at least this many of the smooth patches within 4 cells either way: a field, not a gap between crowns
  LUM: [6, 105],   // only what canopy (src/decode.js) could take for a forest matters
};
export const OPEN = 1;   // the alpha byte of a pixel that is open ground whatever its colour (photos are 255 all over)

// 1 where the photo (n x n RGBA) is one even tone: Uint8Array(G * G), or null when n is not a multiple of G.
// woods: masks ([G * G bytes, wood from this value up]) that know better, such as the map's woods and src/woods.js's bare ones
export function smoothGround(px, n, ...woods) {
  const G = FIELD.G, q = n / G; if (q < 1 || n % G) return null;
  const C = G * G, l = new Float32Array(C), out = new Uint8Array(C), m = new Float32Array(C), even = new Uint8Array(C);
  for (let j = 0, c = 0; j < G; j++) for (let i = 0; i < G; i++, c++) {
    let s = 0; for (let v = 0; v < q; v++) for (let u = 0, k = ((j * q + v) * n + i * q) * 4; u < q; u++, k += 4) s += 0.299 * px[k] + 0.587 * px[k + 1] + 0.114 * px[k + 2];
    l[c] = s / (q * q);
  }
  // sums over the 5 cells of a row first, then over 5 rows (at the border, over the cells there are)
  const a = new Float32Array(C), b = new Float32Array(C), w = (i) => Math.min(G - 1, i + 2) - Math.max(0, i - 2) + 1;
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { let s = 0, t = 0; for (let u = Math.max(0, i - 2); u <= Math.min(G - 1, i + 2); u++) { const v = l[j * G + u]; s += v; t += v * v; } a[j * G + i] = s; b[j * G + i] = t; }
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    let s = 0, t = 0; for (let v = Math.max(0, j - 2); v <= Math.min(G - 1, j + 2); v++) { s += a[v * G + i]; t += b[v * G + i]; }
    const N = w(i) * w(j), c = j * G + i, M = m[c] = s / N;
    if (M > FIELD.LUM[0] && M < FIELD.LUM[1] * 1.2 && Math.sqrt(Math.max(0, t / N - M * M)) < FIELD.SMOOTH * (M + 8)) even[c] = 1;
  }
  // how many smooth cells there are around each one (a summed table)
  const T = new Uint32Array((G + 1) * (G + 1)), K = FIELD.SIZE[0];
  for (let j = 0; j < G; j++) for (let i = 0, s = 0; i < G; i++) { s += even[j * G + i]; T[(j + 1) * (G + 1) + i + 1] = T[j * (G + 1) + i + 1] + s; }
  const around = (i, j) => { const x0 = Math.max(0, i - K), x1 = Math.min(G, i + K + 1), y0 = Math.max(0, j - K) * (G + 1), y1 = Math.min(G, j + K + 1) * (G + 1); return T[y1 + x1] - T[y0 + x1] - T[y1 + x0] + T[y0 + x0]; };
  const full = (2 * K + 1) ** 2, cells = (i, j) => (Math.min(G, i + K + 1) - Math.max(0, i - K)) * (Math.min(G, j + K + 1) - Math.max(0, j - K));
  for (let j = 0, c = 0; j < G; j++) for (let i = 0; i < G; i++, c++) if (even[c] && around(i, j) * full >= FIELD.SIZE[1] * cells(i, j)) {
    const near = FIELD.EDGE * (m[c] + 8);
    for (let v = Math.max(0, j - 2); v <= Math.min(G - 1, j + 2); v++) for (let u = Math.max(0, i - 2); u <= Math.min(G - 1, i + 2); u++) if (Math.abs(l[v * G + u] - m[c]) < near) out[v * G + u] = 1;
  }
  for (const [w1, on] of woods) if (w1) for (let c = 0; c < C; c++) if (w1[c] >= on) out[c] = 0;
  return out;
}
// Marks the photo's smooth ground OPEN (in its alpha: do it after the picture itself has been taken from px). Gives the mask
export function markFields(px, n, ...woods) {
  const F = smoothGround(px, n, ...woods); if (!F) return null;
  const G = FIELD.G, q = n / G;
  for (let j = 0, k = 3; j < n; j++) { const r = Math.floor(j / q) * G; for (let i = 0; i < n; i++, k += 4) if (F[r + Math.floor(i / q)]) px[k] = OPEN; }
  return F;
}
