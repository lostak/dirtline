// Woods as they are in summer. Two things a satellite photo gets wrong about broadleaf country:
// - It is often taken in winter, when hardwoods stand bare. Whole hillsides of forest then read as brown dirt and the game
//   left them empty (Pisgah, Kingdom Trails, Killington, Thunder Mountain). Gum trees are bronze all year, with the same
//   result (Thredbo, Derby). leafOut paints such woods green before anything else reads the photo, so the trees, the forest
//   floor and the far hills all follow from it, as src/melt.js does for snow.
// - It doesn't say which trees they are. REGIONS does, roughly: hardwoods up to the height where spruce takes over.
// The map (OpenStreetMap woods, in the vector tiles) says where the forest is. In the eastern US much of it was never
// drawn: there the photo alone decides, more strictly. Runs in the tile worker on RGBA bytes; pure.
export const REGIONS = [
  // box: south, north, west, east. share: broadleaf trees low down. line(lat): m, where conifers take over (they start to
  // mix in BLEND below). photo: woods missing from the map are found in the photo alone
  // green: a summer crown from above (sRGB). tint: on the drawn crowns. pines: how much of what is green among bare woods is evergreen
  // (Appalachian spruce line: about 1680 m at 35 N, coming down 100 m a degree)
  { id: 'east-america', box: [28, 48, -97, -60], share: 0.86, line: (lat) => 1680 - 100 * (lat - 35), photo: true, green: [49, 66, 33], pines: 0.7 },
  // closed: forest wherever the photo is as dark and green as one and no lawn: the map knows a tenth of the rain forest round Cairns
  { id: 'wet-tropics', box: [-19.2, -15.5, 144.9, 146.6], share: 1, line: () => 9000, photo: false, closed: true, green: [44, 62, 32], pines: 0 },
  { id: 'australia', box: [-44, -10, 112, 154], share: 1, line: () => 9000, photo: false, green: [70, 77, 46], tint: [1.22, 1.0, 0.92], pines: 0 },
  // the wet coast of the north-west: fir, hemlock and cedar, with alder and maple among them in the valleys and where it was logged. Its photo is from April over Squamish
  { id: 'north-west', box: [41.8, 60, -136, -121.7], share: 0.22, line: () => 1000, photo: false, green: [46, 62, 33], pines: 0.7 },
  { id: 'europe', box: [36, 60, -11, 32], share: 0.5, line: () => 1450, photo: false, green: [54, 74, 42], pines: 0.7 },
  { id: 'east-asia', box: [30, 46, 120, 146], share: 0.7, line: (lat) => 1600 - 100 * (lat - 36), photo: false, green: [56, 76, 42], pines: 0.7 },
];
export const regionAt = (lat, lon) => REGIONS.find(({ box: [s, n, w, e] }) => lat >= s && lat <= n && lon >= w && lon <= e) || null;
// Where the conifers are pines and not spruce or fir: box as above, below line(lat) m. Dry western slopes under the spruce
// (ponderosa, Jeffrey pine), the Sierra Nevada, the Mediterranean coast, New Zealand's radiata plantations, the US South.
// broad: at most this share of broadleaf trees among them
export const PINES = [
  { id: 'live oaks', box: [32.4, 34.6, -119.6, -117.1], line: () => 1000, broad: 0.5 },
  { id: 'cape', box: [-35, -33, 18, 20], line: () => 1600, broad: 0.25 },
  { id: 'west slope', box: [42, 49, -122.6, -121.75], line: () => 0, broad: 0, none: true },   // of the Cascades: wet fir woods, no pines
  { id: 'sierra', box: [35, 41.5, -122.6, -118], line: () => 3400, broad: 0.05 },
  // dry: at most this dry for the trees (src/climate.js): the map has steppe up to the foot of the Front Range, and above it stand ponderosas, with a juniper here and there
  { id: 'front range', box: [38.6, 41, -105.5, -105], line: () => 2650, broad: 0.08, dry: 0.42 },
  { id: 'west', box: [31, 49, -122.6, -103], line: (lat) => 2400 - 110 * (lat - 37), broad: 0.08 },
  { id: 'mediterranean', box: [34, 44.9, -9.6, 30], line: () => 900, broad: 0.5 },
  { id: 'new-zealand', box: [-39.6, -34, 172, 179], line: () => 900, broad: 0.3 },
  { id: 'canterbury', box: [-44.2, -40.4, 172.3, 174.5], line: () => 900, broad: 0.5 },   // Nelson, Marlborough and the Port Hills: pines again, and bush
  { id: 'south', box: [28, 37.6, -97, -75], line: () => 1100, broad: 1 },
];
export const pinesAt = (lat, lon, y) => { const p = PINES.find(({ box: [s, n, w, e], line, none }) => lat >= s && lat <= n && lon >= w && lon <= e && (none || y < line(lat))); return p && !p.none ? p : null; };
export const dryMost = (lat, lon) => { const p = pinesAt(lat, lon, 0); return p && p.dry !== undefined ? p.dry : 1; };
const BLEND = 500;
// the share of broadleaf trees at a height (m); elsewhere: they mix in in the valleys, conifers own the high slopes
export function leafyShare(y, lat = null, lon = null) {
  const R = lat === null ? null : regionAt(lat, lon);
  return R ? Math.max(0, Math.min(R.share, (R.line(lat) - y) / BLEND * R.share)) : Math.max(0, Math.min(0.5, (1450 - y) / 900));
}
export const LEAF = {
  G: 256,                // the grid it is judged on, whatever the photo's size, so a tile keeps its woods as it sharpens
  WARM: [0.08, 0.14],    // red over blue, of the brightness: bare wood and bronze leaves are warm
  RED: [-0.01, 0.025],   // red over green: and not green
  MAPPED: { LUM: [112, 134], ROUGH: [0.025, 0.05] },     // woods on the map: only smooth or bright ground is a clearing
  PHOTO: { LUM: [106, 126], ROUGH: [0.075, 0.11], SHARE: [0.05, 0.2] },   // none on the map (less than SHARE of the tile is)
  FILL: [0.55, 0.75],    // of the neighbourhood wooded: a dark gap in it is wood too
  PALE: [128, 150],      // pixels this bright (roads, tracks, roofs) keep their colour
  LEAST: 0.004,          // of the tile
  LIGHT: [0.55, 1.12],    // the photo's own light and shade stay, within this
};
// how much of a tile's photo was taken in winter, from leafOut's bytes: 1 when a seventh of it is bare woods
export const winterOf = (leaf) => { let n = 0; for (const v of leaf) if (v > 127) n++; return Math.min(1, 7 * n / leaf.length); };
const s01 = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const lum = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;

// Woods in a vector tile's landcover layer -> G x G bytes, 1 = wood (even-odd fill at the cell centres)
export function woodMask(layer, G = LEAF.G) {
  const out = new Uint8Array(G * G); if (!layer) return out;
  const E = layer.extent;
  for (const f of layer.features) {
    if (f.type !== 3 || f.tags.class !== 'wood') continue;
    let y0 = Infinity, y1 = -Infinity; for (const r of f.geom) for (const p of r) { if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
    for (let j = Math.max(0, Math.floor(y0 / E * G)); j < Math.min(G, Math.ceil(y1 / E * G)); j++) {
      const Y = (j + 0.5) / G * E, xs = [];
      for (const r of f.geom) for (let k = 0, q = r.length - 1; k < r.length; q = k++) { const a = r[q], b = r[k]; if ((a[1] > Y) !== (b[1] > Y)) xs.push(a[0] + (Y - a[1]) / (b[1] - a[1]) * (b[0] - a[0])); }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) for (let i = Math.max(0, Math.ceil(xs[k] / E * G - 0.5)); i < G && (i + 0.5) / G * E < xs[k + 1]; i++) out[j * G + i] = 1;
    }
  }
  return out;
}
// mean over a (2k + 1) square, edges clamped
function box(a, G, k) {
  const t = new Float32Array(G * G), o = new Float32Array(G * G), n = 2 * k + 1, c = (i) => (i < 0 ? 0 : i >= G ? G - 1 : i);
  for (let y = 0; y < G; y++) { let s = 0; const r = y * G; for (let i = -k; i <= k; i++) s += a[r + c(i)]; for (let x = 0; x < G; x++) { t[r + x] = s / n; s += a[r + c(x + k + 1)] - a[r + c(x - k)]; } }
  for (let x = 0; x < G; x++) { let s = 0; for (let i = -k; i <= k; i++) s += t[c(i) * G + x]; for (let y = 0; y < G; y++) { o[y * G + x] = s / n; s += t[c(y + k + 1) * G + x] - t[c(y - k) * G + x]; } }
  return o;
}
// How surely each cell of the photo (n x n RGBA, n >= G) is woods out of leaf: Float32Array(G * G), or null if there are none.
// wood: woodMask, or null when the map is not known. green(r, g, b): is it trees in leaf already (decode.js canopy)
export function leafless(px, n, wood, region, green) {
  if (n % LEAF.G) return null;
  const G = LEAF.G, q = n / G, m = q * q, C = G * G, r = new Float32Array(C), g = new Float32Array(C), b = new Float32Array(C), l = new Float32Array(C), l2 = new Float32Array(C), leaf = new Float32Array(C);
  let brown = 0, mapped = 0;
  for (let j = 0, c = 0; j < G; j++) for (let i = 0; i < G; i++, c++) {
    let R = 0, Gr = 0, B = 0; for (let v = 0; v < q; v++) for (let u = 0, k = ((j * q + v) * n + i * q) * 4; u < q; u++, k += 4) { R += px[k]; Gr += px[k + 1]; B += px[k + 2]; }
    r[c] = R /= m; g[c] = Gr /= m; b[c] = B /= m; const L = l[c] = lum(R, Gr, B); l2[c] = L * L;
    if (green(R, Gr, B)) leaf[c] = 1; else if (L < LEAF.MAPPED.LUM[1] && R >= Gr) brown++;
    if (wood && wood[c]) mapped++;
  }
  if (brown < C * LEAF.LEAST) return null;
  const known = mapped / C, wild = region.photo ? 1 - s01(...LEAF.PHOTO.SHARE, known) : 0; if (!mapped && !wild) return null;
  const br = box(r, G, 1), bg = box(g, G, 1), bb = box(b, G, 1), L = box(l, G, 2), L2 = box(l2, G, 2), w = mapped ? box(Float32Array.from(wood), G, 1) : null, out = new Float32Array(C);
  for (let c = 0; c < C; c++) {
    const Y = lum(br[c], bg[c], bb[c]), tone = s01(...LEAF.WARM, (br[c] - bb[c]) / (Y + 1)) * s01(...LEAF.RED, (br[c] - bg[c]) / (Y + 1)); if (!tone) continue;
    const rough = Math.sqrt(Math.max(0, L2[c] - L[c] * L[c])) / (L[c] + 8);
    const on = w ? w[c] * (1 - s01(...LEAF.MAPPED.LUM, Y)) * s01(...LEAF.MAPPED.ROUGH, rough) : 0, off = wild ? wild * (1 - s01(...LEAF.PHOTO.LUM, Y)) * s01(...LEAF.PHOTO.ROUGH, rough) : 0;
    out[c] = tone * Math.max(on, off);
  }
  // dark gaps inside it
  const near = new Float32Array(C); for (let c = 0; c < C; c++) near[c] = Math.max(leaf[c], out[c]);
  const T = box(near, G, 4), O = box(out, G, 4); let sum = 0;
  for (let c = 0; c < C; c++) { if (!leaf[c] && O[c] > 0.1 && r[c] >= g[c] * 0.98) out[c] = Math.max(out[c], s01(...LEAF.FILL, T[c]) * (1 - s01(...LEAF.PHOTO.LUM, l[c])) * (w && known > LEAF.PHOTO.SHARE[1] ? w[c] : 1)); sum += out[c]; }
  return sum < C * LEAF.LEAST ? null : out;
}
// Woods out of leaf in a tile's photo (n x n RGBA, changed in place) turn green. Gives what leafless found, as bytes (null: nothing)
export function leafOut(px, n, wood, region, green) {
  const W = leafless(px, n, wood, region, green); if (!W) return null;
  const G = LEAF.G, f = G / n; let S = 0, N = 0;
  for (let j = 0; j < n; j += 3) for (let i = 0; i < n; i += 3) { const w = W[Math.floor(j * f) * G + Math.floor(i * f)]; if (w > 0.5) { const k = (j * n + i) * 4; S += lum(px[k], px[k + 1], px[k + 2]); N++; } }
  const mean = N ? S / N : 80, [cr, cg, cb] = region.green;
  for (let j = 0, k = 0; j < n; j++) {
    const v = Math.max(0, (j + 0.5) * f - 0.5), y0 = Math.floor(v), y1 = Math.min(G - 1, y0 + 1), fy = v - y0;
    for (let i = 0; i < n; i++, k += 4) {
      const u = Math.max(0, (i + 0.5) * f - 0.5), x0 = Math.floor(u), x1 = Math.min(G - 1, x0 + 1), fx = u - x0;
      let w = (W[y0 * G + x0] * (1 - fx) + W[y0 * G + x1] * fx) * (1 - fy) + (W[y1 * G + x0] * (1 - fx) + W[y1 * G + x1] * fx) * fy; if (w < 0.02) continue;
      const r = px[k], g = px[k + 1], b = px[k + 2], l = lum(r, g, b); if (green(r, g, b)) continue;
      w = s01(0, 0.6, w) * (1 - s01(...LEAF.PALE, l)); const t = Math.min(LEAF.LIGHT[1], Math.max(LEAF.LIGHT[0], l / mean));
      px[k] += (cr * t - r) * w; px[k + 1] += (cg * t - g) * w; px[k + 2] += (cb * t - b) * w;
    }
  }
  return Uint8Array.from(W, (w) => Math.round(w * 255));
}
