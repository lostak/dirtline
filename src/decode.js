// Pixel work that runs off the main thread (in tiles.worker.js), with a main-thread fallback.
// Pure functions over RGBA arrays, so they can be tested without a browser.
import { terrarium } from './geo.js';
import { OPEN } from './fields.js';

// Terrarium RGBA (256x256) -> Float32 heights, lightly smoothed (one 3x3 pass) to calm quantisation steps.
export const decodeHeights = (rgba, size = 256) => finishHeights(rawHeights(rgba, size), size);
// as read: metres, holes and all (src/heights.js fills those)
export function rawHeights(rgba, size = 256) {
  const n = size * size, h = new Float32Array(n);
  for (let i = 0, k = 0; i < n; i++, k += 4) h[i] = terrarium(rgba[k], rgba[k + 1], rgba[k + 2]);
  return h;
}
export function finishHeights(h, size = 256) {
  const n = size * size;
  // deep sea and what is left of any hole come through as large negatives: clamp to the tile's median
  let bad = 0;
  for (let i = 0; i < n; i++) if (!(h[i] > -450 && h[i] < 9000)) { h[i] = NaN; bad++; }
  if (bad) {
    const good = Array.from(h).filter(Number.isFinite).sort((a, b) => a - b);
    const med = good.length ? good[good.length >> 1] : 0;
    for (let i = 0; i < n; i++) if (!Number.isFinite(h[i])) h[i] = med;
  }
  despike(h, size);
  const out = new Float32Array(n);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let s = 0, c = 0;
    for (let dy = -1; dy <= 1; dy++) {
      const yy = y + dy; if (yy < 0 || yy >= size) continue;
      for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx; if (xx < 0 || xx >= size) continue;
        const w = dx === 0 && dy === 0 ? 4 : dx === 0 || dy === 0 ? 2 : 1;
        s += h[yy * size + xx] * w; c += w;
      }
    }
    out[y * size + x] = s / c;
  }
  return out;
}

// A pixel far above or below all of its neighbours is not terrain: it's a corrupted read (a flipped bit in
// the red channel is 256 m). Real ground can't stand 60 m off the middle of its four neighbours in one ~7 m pixel.
// The median shrugs off a second bad neighbour; a second pass catches what's left.
export function despike(h, size = 256, limit = 60) {
  let fixed = 0;
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = y * size + x, v = h[i], nb = [];
      if (x > 0) nb.push(h[i - 1]); if (x < size - 1) nb.push(h[i + 1]);
      if (y > 0) nb.push(h[i - size]); if (y < size - 1) nb.push(h[i + size]);
      nb.sort((a, b) => a - b);
      const med = nb.length & 1 ? nb[nb.length >> 1] : (nb[nb.length / 2 - 1] + nb[nb.length / 2]) / 2;
      if (Math.abs(v - med) > limit) { h[i] = med; fixed++; }
    }
  }
  return fixed;
}

// Is this pixel tree canopy? Dark, green-leaning pixels in summer imagery.
export function canopy(r, g, b) {
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  if (lum > 105 || lum < 6) return 0;
  if (g < r * 0.98 || b > g * 1.3) return 0;
  const green = (g - (r + b) / 2) / (lum + 8);
  const dark = 1 - lum / 105;
  return Math.max(0, Math.min(1, dark * 0.9 + green * 1.5));
}

// In woods the map knows, more of the photo is trees than canopy can tell by its colour alone: crowns in a low sun are olive and bright, and the
// shade between them is black. Squamish, photographed in April, rode like a garden with a tree here and there: seven in ten metres of its trails
// had less than 0.4 of the cover they have. Only what is neither of these, a meadow, rock, a road or a ski run, is a gap then. markCrowns notes
// it in the photo's alpha (as src/fields.js does for open ground), and everything that reads the photo for trees goes by that.
export const TREE = 2;
export const CROWNS = { DARK: 50, LIGHT: 112, CLOSED: 150, GREEN: 0.96, BLUE: 1.1, TINGE: 0.02, LIKELY: 0.6 };   // lum: shade between crowns; the brightest crown; green over red, blue over green, colour it must have (asphalt has none); how sure such a pixel is a tree
// sunny: no such crowns are looked for in open pine country (src/woods.js PINES: Bend), where what is olive between the trees is brush on dry ground
// light: where the whole country is rain forest, crowns in the sun are brighter still (CROWNS.CLOSED)
export const crownIn = (r, g, b, sunny = true, light = CROWNS.LIGHT) => { const l = 0.299 * r + 0.587 * g + 0.114 * b; return l < CROWNS.DARK || (sunny && l < light && g > r * CROWNS.GREEN && b < g * CROWNS.BLUE && g - (r + b) / 2 > l * CROWNS.TINGE); };
// wood: G x G bytes, 1 = woods on the map (src/woods.js woodMask), or null. -> how many pixels it noted
export function markCrowns(px, N, wood, sunny = true, light = CROWNS.LIGHT) {
  if (!wood) return 0; const G = Math.round(Math.sqrt(wood.length)), at = new Uint16Array(N); let n = 0; for (let i = 0; i < N; i++) at[i] = Math.floor(i * G / N);
  for (let y = 0, k = 0; y < N; y++) { const row = at[y] * G; for (let x = 0; x < N; x++, k += 4) if (wood[row + at[x]] && px[k + 3] !== OPEN && crownIn(px[k], px[k + 1], px[k + 2], sunny, light)) { px[k + 3] = TREE; n++; } }
  return n;
}
const isTree = (px, k) => px[k + 3] !== OPEN && (px[k + 3] === TREE || canopy(px[k], px[k + 1], px[k + 2]) > 0.35);

// Woods on a slope that lies in its own shade are nearly black in some photos: too dark to tell a tree by its colour
// (canopy), so half the trees of Queenstown's shaded side were missing. There a pixel goes by the ones round it that can
// be told: where most of those are trees it gets the darkest green that still reads as one. Changes px; -> how many.
export const GLOOM = {
  LUM: 12,                  // darker than this is too dark to tell
  G: 64,                    // cells across the tile, each looked at with the eight round it
  FAR: 4,                   // cells to one of the wider look
  KNOWN: 0.08,              // so much of them must be told at least (a black lake stays one)
  WOOD: [0.4, 0.62],        // share of trees among those: none .. all of the dark pixels are trees too
  GREEN: [8, 13, 7], CROWN: 256, MIXED: [0.65, 1.5],   // what is added; its crowns, that many across the tile, are lighter and darker: one even tone would be a field (src/fields.js)
};
export function outOfGloom(px, N) {
  const { LUM, G, KNOWN, WOOD, GREEN, CROWN, MIXED } = GLOOM, wood = new Float32Array(G * G), told = new Float32Array(G * G), all = new Float32Array(G * G), cell = new Uint8Array(N); let dark = 0;
  for (let i = 0; i < N; i++) cell[i] = Math.floor(i * G / N);
  const dim = (k) => px[k] * 0.299 + px[k + 1] * 0.587 + px[k + 2] * 0.114 < LUM && !(canopy(px[k], px[k + 1], px[k + 2]) > 0.35);
  for (let y = 0; y < N; y += 2) for (let x = (y >> 1) & 1; x < N; x += 2) {
    const k = (y * N + x) * 4, c = cell[y] * G + cell[x]; all[c]++;
    if (dim(k)) { dark++; continue; }
    told[c]++; if (canopy(px[k], px[k + 1], px[k + 2]) > 0.35) wood[c]++;
  }
  if (dark < N * N / 4 * 0.002) return 0;
  // (a cell with next to nothing to go by, in the middle of a black patch, looks four times as far)
  const F = GLOOM.FAR, H = G / F, big = [wood, told, all].map((of) => { const o = new Float32Array(H * H); of.forEach((v, c) => { o[Math.floor(Math.floor(c / G) / F) * H + Math.floor((c % G) / F)] += v; }); return o; });
  const round = ([W, T, A], n, i, j) => { let w = 0, t = 0, a = 0; for (let q = Math.max(0, j - 1); q <= Math.min(n - 1, j + 1); q++) for (let p = Math.max(0, i - 1); p <= Math.min(n - 1, i + 1); p++) { const c = q * n + p; w += W[c]; t += T[c]; a += A[c]; } return t < a * KNOWN ? -1 : w / t; };
  const share = new Float32Array(G * G);
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    let s = round([wood, told, all], G, i, j); if (s < 0) s = round(big, H, Math.floor(i / F), Math.floor(j / F));
    share[j * G + i] = Math.max(0, Math.min(1, (s - WOOD[0]) / (WOOD[1] - WOOD[0])));
  }
  let n = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const s = share[cell[y] * G + cell[x]]; if (!s) continue;
    const k = (y * N + x) * 4; if (!dim(k) || ((x * 73 + y * 151 + ((x * y) & 63)) & 127) / 128 >= s) continue;
    const l = px[k] * 0.299 + px[k + 1] * 0.587 + px[k + 2] * 0.114, u = Math.imul(Math.floor(x * CROWN / N) * 7919 + Math.floor(y * CROWN / N) * 104729 + 1, 0x9e3779b1) >>> 24, h = MIXED[0] + (MIXED[1] - MIXED[0]) * u / 255; for (let a = 0; a < 3; a++) px[k + a] = GREEN[a] * h + l * 0.8; n++;
  }
  return n;
}

// Tree positions (normalized u,v in [0,1], + a size factor) from an RGBA image of one terrain tile.
// spacingPx: grid spacing; max: cap on count. Seeded so a tile always gets the same forest.
export function findTrees(rgba, w, h, spacingPx, max, seed = 1) {
  let a = seed >>> 0 || 1;
  const rnd = () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; };
  const out = [];
  for (let y = spacingPx / 2; y < h - 1; y += spacingPx) {
    for (let x = spacingPx / 2; x < w - 1; x += spacingPx) {
      const px = Math.min(w - 2, Math.max(1, Math.round(x + (rnd() - 0.5) * spacingPx * 0.9)));
      const py = Math.min(h - 2, Math.max(1, Math.round(y + (rnd() - 0.5) * spacingPx * 0.9)));
      let r = 0, g = 0, b = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const k = ((py + dy) * w + px + dx) * 4; r += rgba[k]; g += rgba[k + 1]; b += rgba[k + 2];
      }
      const note = rgba[(py * w + px) * 4 + 3], c = note === OPEN ? 0 : Math.max(note === TREE ? CROWNS.LIKELY : 0, canopy(r / 9, g / 9, b / 9));
      if (c > 0.35 && rnd() < c) out.push(px / w, py / h, 0.75 + rnd() * 0.6);
    }
  }
  // too many: thin out evenly across the whole tile (not just the first rows)
  const n = out.length / 3;
  if (n <= max) return new Float32Array(out);
  const keep = new Float32Array(max * 3), p = max / n;
  let k = 0;
  for (let i = 0; i < n && k < max; i++) if (rnd() < p) { keep[k * 3] = out[i * 3]; keep[k * 3 + 1] = out[i * 3 + 1]; keep[k * 3 + 2] = out[i * 3 + 2]; k++; }
  return keep.slice(0, k * 3);
}

// The tile's typical open-ground colour (canopy pixels left out), sRGB 0..255, for tinting grass.
// null when too little open ground shows.
export function groundTint(rgba, w, h, step = 4) {
  let r = 0, g = 0, b = 0, n = 0, all = 0;
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) {
    const k = (y * w + x) * 4, R = rgba[k], G = rgba[k + 1], B = rgba[k + 2];
    all++;
    if (isTree(rgba, k)) continue;
    r += R; g += G; b += B; n++;
  }
  return n > all * 0.08 ? [Math.round(r / n), Math.round(g / n), Math.round(b / n)] : null;
}
// grass belongs on green-ish open ground: not desert, rock, snow or water
export function grassy(t) {
  if (!t) return false;
  const [r, g, b] = t, lum = 0.299 * r + 0.587 * g + 0.114 * b;
  return lum > 25 && lum < 185 && g >= r * 0.86 && g >= b * 1.08;   // green meadows and dry, yellow-brown grass
}

// Canopy cover of one terrain tile as a G x G grid (0..255 = share of canopy pixels in each cell), from the
// imagery's RGBA (w x h). The forest near the rider is planted from it at full density (src/forest.js),
// where the tile's own tree list is thinned to a budget. Samples a 3 x 3 spread of pixels per cell.
export function canopyGrid(rgba, w, h, G = 256) {
  const out = new Uint8Array(G * G), sx = w / G, sy = h / G;
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    let s = 0;
    for (let b = 0; b < 3; b++) for (let a = 0; a < 3; a++) {
      const px = Math.min(w - 1, Math.floor((i + (a + 0.5) / 3) * sx)), py = Math.min(h - 1, Math.floor((j + (b + 0.5) / 3) * sy));
      const k = (py * w + px) * 4;
      s += isTree(rgba, k) ? 1 : 0;
    }
    out[j * G + i] = Math.round((s / 9) * 255);
  }
  return out;
}

// The open ground's own colour (sRGB bytes) on a G x G grid, tree canopy left out: grass takes the colour of the ground
// it stands on (src/grass.js). A cell that is all canopy takes the tile's typical open ground; in a tile that is woods all over, the green of its own
// crowns, which is what the ground is drawn with there (it was black, and no grass grew along the trails through deep woods).
export const COVER_G = 128;
export function coverGrid(rgba, w, h, G = COVER_G) {
  const out = new Uint8Array(G * G * 3), sx = w / G, sy = h / G, tint = groundTint(rgba, w, h, Math.max(2, w >> 7));
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    let r = 0, g = 0, b = 0, n = 0, R = 0, V = 0, B = 0;
    for (let q = 0; q < 3; q++) for (let p = 0; p < 3; p++) {
      const k = (Math.min(h - 1, Math.floor((j + (q + 0.5) / 3) * sy)) * w + Math.min(w - 1, Math.floor((i + (p + 0.5) / 3) * sx))) * 4;
      if (isTree(rgba, k)) { R += rgba[k]; V += rgba[k + 1]; B += rgba[k + 2]; continue; }
      r += rgba[k]; g += rgba[k + 1]; b += rgba[k + 2]; n++;
    }
    const o = (j * G + i) * 3; const t = tint || [R / 9, V / 9, B / 9]; out[o] = n ? r / n : t[0]; out[o + 1] = n ? g / n : t[1]; out[o + 2] = n ? b / n : t[2];
  }
  return out;
}
