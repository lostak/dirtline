// Summer for photos taken in winter. The satellite photo of a ski hill is now and then a spring one, with the snow still
// lying on exactly the runs the bike trails come down (Killington). Bike parks open when it has gone, so snow that no
// summer leaves is painted over with the hill's own ground, before anything else reads the photo (the trees found in it,
// the grass, the soil's colour). Where snow lies all year it stays: that goes by height and latitude, pixel by pixel.
// Runs in the tile worker on RGBA bytes; pure.
import { tileKey } from './geo.js';
export const MELT = {
  // latitude (either side of the equator) -> metres above which snow lasts through the summer
  LINE: [[0, 4800], [20, 5000], [30, 4900], [37, 3700], [45, 2900], [50, 2400], [60, 1500], [70, 700], [80, 100], [90, 0]],
  DEEP: 2600,        // m below that line there is no winter's snow to melt either: what is white there is a roof or a quarry
  EDGE: 200,         // m over which the line fades
  WHITE: [188, 222], // darkest channel (sRGB) of something that is snow: not at the first, fully at the second
  WARM: 8,           // red over blue (sRGB): snow is no warmer than this (concrete, chalk and gravel are)
  LEAST: 0.003,      // of the tile: a few white roofs are left alone
  GRASS: [124, 132, 82],   // a mown run in July, as such a photo shows it
  GREEN: 0.62,       // how far from the hill's own bare ground to that
};
export function summerSnowLine(lat) {
  const a = Math.min(90, Math.abs(lat)), L = MELT.LINE; let i = 1; while (L[i][0] < a) i++;
  const [a0, h0] = L[i - 1], [a1, h1] = L[i]; return h0 + (h1 - h0) * (a - a0) / (a1 - a0);
}
const s01 = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
// how surely a pixel is snow
export const snowy = (r, g, b) => { const m = Math.min(r, g, b); return m <= MELT.WHITE[0] || r - b > MELT.WARM ? 0 : s01(MELT.WHITE[0], MELT.WHITE[1], m); };
export function snowShare(px, n) { let s = 0, all = 0; for (let y = 2; y < n; y += 5) for (let x = 2; x < n; x += 5) { const k = (y * n + x) * 4; all++; if (snowy(px[k], px[k + 1], px[k + 2]) > 0.5) s++; } return s / all; }
// how much of the snow at this height goes
export const melts = (h, line) => (h < line - MELT.DEEP ? 0 : 1 - s01(line - MELT.EDGE, line, h));

// The heights under tile at = [z, x, y] on an n x n grid, from whatever is loaded: finer tiles inside it first, else a coarser
// one round it. (Places nobody knows get the mean of the rest.) null when there is nothing at all.
export function landUnder(stores, [z, x, y], n = 32) {
  const out = new Float32Array(n * n).fill(NaN); let sum = 0, known = 0;
  for (const s of [...stores.keys()].sort((a, b) => b - a)) {
    const f = 2 ** (s - z), tiles = stores.get(s).tiles;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      if (out[j * n + i] === out[j * n + i]) continue;
      const X = (x + (i + 0.5) / n) * f, Y = (y + (j + 0.5) / n) * f, H = tiles.get(tileKey(s, Math.floor(X), Math.floor(Y))); if (!H) continue;
      const h = H[Math.floor((Y % 1) * 256) * 256 + Math.floor((X % 1) * 256)]; out[j * n + i] = h; sum += h; known++;
    }
    if (known === n * n) break;
  }
  if (!known) return null;
  for (let i = 0; i < n * n; i++) if (out[i] !== out[i]) out[i] = sum / known;
  return out;
}

// Melt the snow in a tile's photo (n x n RGBA, changed in place). heights: the same tile's, H x H metres. Says how many
// pixels changed.
export function meltSnow(px, n, heights, lat, H = 256) {
  const line = summerSnowLine(lat), at = (i) => Math.min(H - 1, Math.floor(i % n * H / n)) + Math.min(H - 1, Math.floor(Math.floor(i / n) * H / n)) * H;
  // is there any to speak of, and what does the bare hill look like?
  let snow = 0, seen = 0, bare = 0, r = 0, g = 0, b = 0;
  for (let y = 2; y < n; y += 5) for (let x = 2; x < n; x += 5) {
    const i = y * n + x, k = i * 4, R = px[k], G = px[k + 1], B = px[k + 2], l = 0.3 * R + 0.59 * G + 0.11 * B; seen++;
    if (snowy(R, G, B) > 0.5) { if (melts(heights[at(i)], line) > 0.5) snow++; } else if (l > 60 && l < 165 && R >= B) { r += R; g += G; b += B; bare++; }
  }
  if (snow < seen * MELT.LEAST) return 0;
  const own = bare ? [r / bare, g / bare, b / bare] : MELT.GRASS, col = MELT.GRASS.map((v, i) => own[i] + (v - own[i]) * MELT.GREEN);
  let done = 0;
  for (let i = 0, k = 0; i < n * n; i++, k += 4) {
    if (px[k] <= MELT.WHITE[0]) continue;
    const s = snowy(px[k], px[k + 1], px[k + 2]); if (!s) continue;
    const w = s * melts(heights[at(i)], line); if (w < 0.02) continue;
    // the snow's own light and shade stays, as the ground's
    const lit = 0.72 + 0.32 * (px[k + 1] - MELT.WHITE[0]) / (255 - MELT.WHITE[0]);
    for (let c = 0; c < 3; c++) px[k + c] += (col[c] * lit - px[k + c]) * w;
    done++;
  }
  return done;
}
