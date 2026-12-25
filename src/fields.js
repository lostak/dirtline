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
  // Aerial photos are patchworks, and some patches are so soft that a forest has hardly a crown in it (Pisgah, Snowshoe: bare green hills). A field has
  // hedges, tracks and woods round it that are rough; round a smooth spot in a soft forest it is nearly as smooth. Of what is tree-coloured RING cells
  // away from a smooth patch (at least SHARE of all that is there, the second number for what follows), the middle and the roughest fifth: 343 tiles of the eastern US and Quebec
  // That patch must look like them, too, more or less (a lawn is brighter). And once a photo has shown itself to be soft (TILE of it), a patch of the same tone and hue as the trees round it (LIKE) is forest too, roads and tracks or not
  SOFT: { RING: 10, SHARE: [0.6, 0.35], MID: 0.072, HIGH: 0.09, TILE: 0.0025, LIKE: [0.12, 0.1], ROUGH: 0.17 },
  LUM: [6, 105],   // only what canopy (src/decode.js) could take for a forest matters
};
export const OPEN = 1;   // the alpha byte of a pixel that is open ground whatever its colour (photos are 255 all over)

// 1 where the photo (n x n RGBA) is one even tone: Uint8Array(G * G), or null when n is not a multiple of G.
// woods: masks ([G * G bytes, wood from this value up]) that know better, such as the map's woods and src/woods.js's bare ones.
// Last, where the map leaves much forest out: tree(r, g, b), is it tree-coloured? Then a smooth patch in a soft photo of a forest is not taken for a field
export function smoothGround(px, n, ...woods) {
  const tree = typeof woods[woods.length - 1] === 'function' ? woods.pop() : null;
  const G = FIELD.G, q = n / G; if (q < 1 || n % G) return null;
  const C = G * G, l = new Float32Array(C), out = new Uint8Array(C), m = new Float32Array(C), even = new Uint8Array(C), rough = tree && new Float32Array(C);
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
    if (rough) rough[c] = Math.sqrt(Math.max(0, t / N - M * M)) / (M + 8);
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
  if (rough) unveil(out, rough, G, (c) => { let r = 0, g = 0, b = 0; for (let v = 0, k0 = (Math.floor(c / G) * q * n + (c % G) * q) * 4; v < q; v++) for (let u = 0, k = k0 + v * n * 4; u < q; u++, k += 4) { r += px[k]; g += px[k + 1]; b += px[k + 2]; } return [r / q / q, g / q / q, b / q / q]; }, tree);
  return out;
}
const COMPASS = [[1, 0], [0.7, 0.7], [0, 1], [-0.7, 0.7], [-1, 0], [-0.7, -0.7], [0, -1], [0.7, -0.7]];
// takes the smooth patches out of `out` that lie in a soft photo of a forest (FIELD.SOFT)
function unveil(out, rough, G, colour, tree) {
  const { RING, SHARE, MID, HIGH, TILE, LIKE, ROUGH } = FIELD.SOFT, middle = (a) => a.sort((x, y) => x - y)[a.length >> 1], maybe = [];
  // how bright, and how red and blue against green: the middle of some cells
  const tone = (cells) => { const c = cells.map(colour), l = c.map(([r, g, b]) => 0.299 * r + 0.587 * g + 0.114 * b); return [middle([...l]), middle(c.map(([r, g], i) => (r - g) / (l[i] + 1))), middle(c.map(([, g, b], i) => (b - g) / (l[i] + 1)))]; };
  const some = (a) => { const s = Math.ceil(a.length / 200); return a.filter((_, i) => i % s === 0); }; let soft = 0;
  const alike = (patch, trees, k) => { const a = tone(some(patch)), b = tone(some(trees)); return Math.abs(Math.log((a[0] + 1) / (b[0] + 1))) < LIKE[0] * k && Math.hypot(a[1] - b[1], a[2] - b[2]) < LIKE[1] * k; };
  const seen = new Uint8Array(out.length), ringed = new Int32Array(out.length).fill(-1);
  for (let c = 0; c < out.length; c++) {
    if (!out[c] || seen[c]) continue;
    const patch = [c]; seen[c] = 1;
    for (let k = 0; k < patch.length; k++) { const p = patch[k], x = p % G; for (const o of [x ? p - 1 : -1, x < G - 1 ? p + 1 : -1, p - G, p + G]) if (o >= 0 && o < out.length && out[o] && !seen[o]) { seen[o] = 1; patch.push(o); } }
    const round = [], trees = []; let all = 0;
    for (const p of patch) for (const [dx, dy] of COMPASS) {
      const x = (p % G) + Math.round(dx * RING), y = Math.floor(p / G) + Math.round(dy * RING), o = y * G + x; if (x < 2 || y < 2 || x >= G - 2 || y >= G - 2 || out[o] || ringed[o] === c) continue;
      ringed[o] = c; all++; if (tree(...colour(o))) { trees.push(o); round.push(rough[o]); }
    }
    if (!all || round.length < SHARE[1] * all) continue; round.sort((a, b) => a - b);
    if (round.length > SHARE[0] * all && round[round.length >> 1] < MID && round[Math.floor(round.length * 0.8)] < HIGH) { if (!alike(patch, trees, 1.6)) continue; soft += patch.length; for (const p of patch) out[p] = 2; }   // (2: taken out below, so that a patch beside it is still judged with it there)
    else if (round[round.length >> 1] < ROUGH) maybe.push([patch, trees]);
  }
  if (soft > TILE * out.length) for (const [patch, trees] of maybe) if (alike(patch, trees, 1)) for (const p of patch) out[p] = 2;
  for (let c = 0; c < out.length; c++) if (out[c] === 2) out[c] = 0;
}
// Marks the photo's smooth ground OPEN (in its alpha: do it after the picture itself has been taken from px). Gives the mask
export function markFields(px, n, ...woods) {
  const F = smoothGround(px, n, ...woods); if (!F) return null;
  const G = FIELD.G, q = n / G;
  for (let j = 0, k = 3; j < n; j++) { const r = Math.floor(j / q) * G; for (let i = 0; i < n; i++, k += 4) if (F[r + Math.floor(i / q)]) px[k] = OPEN; }
  return F;
}
