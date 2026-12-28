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
  WARM: [4, 14],     // red over blue (sRGB): snow is no warmer than the first, surely none at the second (concrete, chalk and gravel are)
  LEAST: 0.003,      // of the tile: a few white roofs are left alone
  GRASS: [124, 132, 82],   // a mown run in July, as such a photo shows it
  GREEN: 0.62,       // how far from the hill's own bare ground to that
  // high up (m under the line where snow stays), where there is sand and stone about as well (share of the tile: LIT light, and WARM redder than blue), no grass comes but more of that: how much
  STONY: { UNDER: [1300, 800], SHARE: [0.03, 0.12], LIT: [100, 190], WARM: 25, K: 0.9 },
  // thin snow and snow in the shade is no white but blue-grey: where there is white about as well, what is bluer than red by COOL (sRGB) and lighter than
  // LIT is snow too. (Left there, slopes of tan pumice were streaked with turquoise.) About: in the same CELLS-th of the tile and round it, so much white
  // (WHITE, share), or near the line where snow stays (NEAR, m under it: all .. none) so much of the two (BOTH); lower down that may be a village's roofs
  THIN: { COOL: [-4, 12], LIT: [58, 104], DARK: 0.4, CELLS: 16, WHITE: [0.05, 0.15], BOTH: [0.02, 0.08], NEAR: [600, 900], LEAST: 0.0004 },
};
export function summerSnowLine(lat) {
  const a = Math.min(90, Math.abs(lat)), L = MELT.LINE; let i = 1; while (L[i][0] < a) i++;
  const [a0, h0] = L[i - 1], [a1, h1] = L[i]; return h0 + (h1 - h0) * (a - a0) / (a1 - a0);
}
const s01 = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
// how surely a pixel is snow
export const snowy = (r, g, b) => { const m = Math.min(r, g, b); return m <= MELT.WHITE[0] ? 0 : s01(MELT.WHITE[0], MELT.WHITE[1], m) * (1 - s01(MELT.WARM[0], MELT.WARM[1], r - b)); };
// how surely it is thin snow, or snow in the shade, on a hill where there is snow about
export const thinSnow = (r, g, b) => { const T = MELT.THIN, l = 0.3 * r + 0.59 * g + 0.11 * b; return l <= T.LIT[0] ? 0 : s01(T.LIT[0], T.LIT[1], l) * s01(T.COOL[0], T.COOL[1], b - r); };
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
  const line = summerSnowLine(lat), at = (i) => Math.min(H - 1, Math.floor(i % n * H / n)) + Math.min(H - 1, Math.floor(Math.floor(i / n) * H / n)) * H, T = MELT.THIN, S = MELT.STONY, C = T.CELLS;
  // is there any to speak of, where, and what does the bare hill look like?
  let snow = 0, seen = 0, bare = 0, r = 0, g = 0, b = 0, stones = 0; const st = [0, 0, 0], cells = [0, 1, 2, 3].map(() => new Float32Array(C * C));   // (looked at, white, thin, m under the line)
  for (let y = 2; y < n; y += 5) for (let x = 2; x < n; x += 5) {
    const i = y * n + x, k = i * 4, R = px[k], G = px[k + 1], B = px[k + 2], l = 0.3 * R + 0.59 * G + 0.11 * B, c = Math.floor(y * C / n) * C + Math.floor(x * C / n), h = heights[at(i)]; seen++; cells[0][c]++; cells[3][c] += line - h;
    if (snowy(R, G, B) > 0.5) { if (melts(h, line) > 0.5) { snow++; cells[1][c]++; } } else {
      if (l > 60 && l < 165 && R >= B) { r += R; g += G; b += B; bare++; }
      if (thinSnow(R, G, B) > 0.5) cells[2][c]++;
      if (R > G && R - B > S.WARM && l > S.LIT[0] && l < S.LIT[1]) { st[0] += R; st[1] += G; st[2] += B; stones++; }
    }
  }
  const white = snow >= seen * MELT.LEAST; if (snow < Math.max(1, seen * T.LEAST)) return 0;
  // how surely the thin snow of a cell is that: by it and those round it
  const about = new Float32Array(C * C); let any = false;
  for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) {
    const s = [0, 0, 0, 0]; for (let q = Math.max(0, j - 1); q <= Math.min(C - 1, j + 1); q++) for (let p = Math.max(0, i - 1); p <= Math.min(C - 1, i + 1); p++) for (let k = 0; k < 4; k++) s[k] += cells[k][q * C + p];
    const all = s[0] || 1; about[j * C + i] = Math.max(s01(T.WHITE[0], T.WHITE[1], s[1] / all), s[1] ? s01(T.BOTH[0], T.BOTH[1], (s[1] + s[2]) / all) * (1 - s01(T.NEAR[0], T.NEAR[1], s[3] / all)) : 0); if (about[j * C + i] > 0.02) any = true;
  }
  if (!white && !any) return 0;
  const near = (x, y) => { const u = Math.min(C - 1, Math.max(0, x * C / n - 0.5)), v = Math.min(C - 1, Math.max(0, y * C / n - 0.5)), i = Math.min(C - 2, Math.floor(u)), j = Math.min(C - 2, Math.floor(v)), f = u - i, e = v - j, o = j * C + i; return (about[o] * (1 - f) + about[o + 1] * f) * (1 - e) + (about[o + C] * (1 - f) + about[o + C + 1] * f) * e; };
  const own = bare ? [r / bare, g / bare, b / bare] : MELT.GRASS, brown = s01(S.SHARE[0], S.SHARE[1], stones / seen) * S.K;
  // (the colour for a height: grass low down, the hill's own stones high up)
  const grass = MELT.GRASS.map((v, i) => own[i] + (v - own[i]) * MELT.GREEN), high = grass.map((v, i) => (stones ? v + (st[i] / stones * 0.92 - v) * brown : v)), W = MELT.WHITE[0];
  let done = 0;
  for (let i = 0, k = 0; i < n * n; i++, k += 4) {
    const R = px[k], G = px[k + 1], B = px[k + 2]; let s = R > W ? snowy(R, G, B) : 0;
    if (any && (s < 1 || !white)) { const cool = B - R > T.COOL[0] ? Math.max(s, thinSnow(R, G, B)) : s; if (cool > (white ? s : 0)) s = Math.max(white ? s : 0, cool * near(i % n, i / n | 0)); else if (!white) s = 0; } else if (!white) s = 0;
    if (!s) continue; const h = heights[at(i)], w = s * melts(h, line); if (w < 0.02) continue;
    // the snow's own light and shade stays, as the ground's
    const lit = G >= W ? 0.72 + 0.32 * (G - W) / (255 - W) : 0.72 - (0.72 - T.DARK) * Math.min(1, (W - G) / (W - T.LIT[0])), up = 1 - s01(S.UNDER[1], S.UNDER[0], line - h);
    for (let c = 0; c < 3; c++) px[k + c] += ((grass[c] + (high[c] - grass[c]) * up) * lit - px[k + c]) * w;
    done++;
  }
  return done;
}
