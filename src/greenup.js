// Green summers. The aerial photo of a rainy country is often taken before the grass has grown: its ski runs and pastures are the brown of
// last year's hay, and a ride down Killington or Fort William looked like one in the desert. Here such ground is given the green it has when
// there is riding, at its own brightness, so every fold and path in it stays. In the tile worker, in the photo itself: near and far alike, for
// the ground, the grass on it (which takes the photo's colour) and the map, and at no cost while you ride. Pure (tests/greenup.accuracy.test.js).
export const GREENUP = {
  // [south, north, west, east, how far it goes]; the first box that fits
  BOXES: [
    [41.4, 49.5, -76, -57, 0.85],        // New England, Quebec
    [34.4, 41.4, -85, -74, 0.75],        // the Appalachians
    [49.8, 61, -11, 2, 0.65],            // Britain, Ireland (what is left of the brown is heather and moor grass: src/kin.js MOORS)
    [50, 55, 5.5, 13.5, 0.8],            // Germany's uplands, Denmark
    [-41.8, -34, 172, 179, 0.8],         // New Zealand's North Island
    [-41.9, -40.5, 144.5, 148.6, 0.55],  // the north of Tasmania
    [46.75, 47.2, 10.1, 11.3, 0.7],      // the west of Tyrol: its high pastures were photographed in September
    [47.25, 47.5, 13.4, 14.1, 0.7],      // ... and those round Schladming
    [35.6, 37, 137.3, 139, 0.75],        // the mountains of Nagano, in October
    [38.82, 38.98, -107.1, -106.85, 0.75], // Crested Butte, in October: in July it is the wildflower capital of Colorado
    [39.8, 39.95, -105.86, -105.7, 0.6],  // Winter Park, as the snow went
    [39.5, 39.64, -106.05, -105.86, 0.5], // Keystone
    [36.3, 36.45, -105.35, -105.2, 0.45], // Angel Fire: greened by the rains of July
  ],
  HUE: [0.965, 1.062, 0.72],             // of its own brightness (sRGB bytes): a meadow in June
  GREEN: [0.99, 1.05],                   // green / the larger of red and blue: brown up to the first, grass already from the second
  WARM: [1.05, 1.16],                    // red / blue: tarmac and rock are grey up to the first
  LIGHT: [38, 62, 150, 186],             // brightness: shadows and burnt out gravel stay as they are
  SAT: [0.38, 0.5],                      // a roof's red, a turned leaf, ploughed red earth: too much colour for hay
};
const s01 = (a, b, v) => { const t = v <= a ? 0 : v >= b ? 1 : (v - a) / (b - a); return t * t * (3 - 2 * t); };
export const greenAt = (lat, lon) => { const b = GREENUP.BOXES.find(([s, n, w, e]) => lat >= s && lat <= n && lon >= w && lon <= e); return b ? b[4] : 0; };
// how much of a colour is that of hay, 0 .. 1
export function hayOf(r, g, b) {
  const G = GREENUP, l = 0.299 * r + 0.587 * g + 0.114 * b; if (l <= G.LIGHT[0] || l >= G.LIGHT[3] || r <= b * G.WARM[0]) return 0;
  const m = r > b ? r : b, q = g / m; if (q >= G.GREEN[1]) return 0;
  return (1 - s01(G.GREEN[0], G.GREEN[1], q)) * s01(G.WARM[0], G.WARM[1], r / b) * s01(G.LIGHT[0], G.LIGHT[1], l) * (1 - s01(G.LIGHT[2], G.LIGHT[3], l)) * (1 - s01(G.SAT[0], G.SAT[1], (m - Math.min(r, g, b)) / m));
}
// colours, `step` bytes each, changed in place; k: how far (greenAt)
export function greenUp(px, k, step = 4) {
  if (!(k > 0) || !px) return px; const [R, G, B] = GREENUP.HUE;
  for (let i = 0; i < px.length; i += step) {
    const r = px[i], g = px[i + 1], b = px[i + 2], w = hayOf(r, g, b) * k; if (w < 0.02) continue;
    const l = 0.299 * r + 0.587 * g + 0.114 * b; px[i] = r + (l * R - r) * w; px[i + 1] = g + (l * G - g) * w; px[i + 2] = b + (l * B - b) * w;
  }
  return px;
}
