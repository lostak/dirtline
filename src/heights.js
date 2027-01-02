// Holes in the elevation data. A few of the world's zoom-14 Terrarium tiles hold no data at all (every pixel -32768 m:
// whole rows of them over Les 2 Alpes), and others have a row or a pit of it. Taken as they come those were walls
// hundreds of metres high across the park. The zoom level above has the same land (within about 2 m wherever both are
// good), so a hole is filled from there. Pure apart from the fetch it is handed: the tile worker and the main thread
// share it (src/tiles.worker.js, src/loader.js).
import { rawHeights, finishHeights } from './decode.js';
import { pxToLat, pxToLon } from './geo.js';
import { funTile, funHeights } from './funmaps.js';

export const HOLE = {
  VOID: -12000,     // m: below any sea floor, so never real
  LOW: -450,        // m: below any dry land (the Dead Sea's shore is at -430) ...
  DRY: -100,        // ... which is a hole when the very next pixel is dry land, and sea when it is not
  RIM: 3,           // pixels round a hole that caught some of it
  OFF: 60,          // m at zoom 14 (twice that a level up): a pixel this far off the level above is part of a hole too
  COARSE: 2.5,      // m at zoom 14: half the tile's good pixels further off than this: a poor stand-in, so all of it goes
  UP: 3,            // how many levels up to look
};
const bad = (v) => !(v > HOLE.LOW && v < 9000);

// does this tile (metres, as read) have holes in it?
export function holed(h, size = 256) {
  for (let i = 0; i < h.length; i++) {
    if (!bad(h[i])) continue;
    if (h[i] < HOLE.VOID || !(h[i] < 9000)) return true;
    const x = i % size;
    if ((x > 0 && h[i - 1] > HOLE.DRY) || (x < size - 1 && h[i + 1] > HOLE.DRY) || (i >= size && h[i - size] > HOLE.DRY) || (i + size < h.length && h[i + size] > HOLE.DRY)) return true;
  }
  return false;
}

// the quarter of the tile above that tile (tx, ty) covers, at this tile's size
export function quarter(parent, tx, ty, size = 256) {
  const o = new Float32Array(size * size), X = new Int32Array(size), F = new Float32Array(size), Y = new Int32Array(size), G = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    const at = (off) => Math.min(size - 1.001, Math.max(0, (i + 0.5) / 2 - 0.5 + off * size / 2)), u = at(tx & 1), v = at(ty & 1);
    X[i] = Math.floor(u); F[i] = u - X[i]; Y[i] = Math.floor(v); G[i] = v - Y[i];
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const k = Y[y] * size + X[x], f = F[x], g = G[y];
    o[y * size + x] = (parent[k] * (1 - f) + parent[k + 1] * f) * (1 - g) + (parent[k + size] * (1 - f) + parent[k + size + 1] * f) * g;
  }
  return o;
}

// Fill h's holes from p (the same land from the level above). Changes h; says what it did: 'all', 'part' or ''.
export function mend(h, p, z = 14, size = 256) {
  const n = h.length, k = 2 ** Math.max(0, 14 - z), off = [];
  for (let i = 0; i < n; i += 7) if (!bad(h[i])) off.push(Math.abs(h[i] - p[i]));
  off.sort((a, b) => a - b);
  if (!off.length || off[off.length >> 1] > HOLE.COARSE * k) { h.set(p); return 'all'; }
  const take = new Uint8Array(n); let some = false;
  for (let i = 0; i < n; i++) if (bad(h[i]) || Math.abs(h[i] - p[i]) > HOLE.OFF * k) {
    const x = i % size, y = (i - x) / size; some = true;
    for (let yy = Math.max(0, y - HOLE.RIM); yy <= Math.min(size - 1, y + HOLE.RIM); yy++) take.fill(1, yy * size + Math.max(0, x - HOLE.RIM), yy * size + Math.min(size - 1, x + HOLE.RIM) + 1);
  }
  if (some) for (let i = 0; i < n; i++) if (take[i]) h[i] = p[i];
  return some ? 'part' : '';
}

// Seams. The survey of Europe comes in sheets of 5 degrees, and where two of them meet some zoom-14 and 15 tiles were mixed
// with nothing (0 m) instead of with the next sheet: a slot four or five pixels wide and a fifth of the mountain's height
// deep, dead straight from one side of the tile to the other (5 W, through the whole of Fort William; 50, 55 and 60 N).
// No land does that, so it is easy to tell: every row is down by the same share of its height.
export const SEAM = {
  REACH: 5,         // pixels to either side, where the land is whole
  SHARE: 0.9,       // of its height, or less, is what is left in the middle of a slot
  SAME: 0.07,       // the share differs by no more than this ...
  MOST: 0.85,       // ... in so much of the rows
  ROWS: 60,         // on land (above LAND m), at least
  MISS: 8,          // rows in between that are not
  LAND: 5,
  RIM: 3,           // pixels to either side of it that caught some
};
// the slots of a tile that run down it (or across it): { a, b: its first and last pixel, rim and all, from, to: the rows it is in }.
// One may begin or end inside the tile, where the survey itself does, but it comes in over an edge
export function seams(h, across = false, size = 256) {
  const { REACH: W, RIM } = SEAM, at = across ? (i, j) => i * size + j : (i, j) => j * size + i, cut = [];   // (i over the slot, j along it)
  // 1: below both its sides (a cliff is not), 0: not, -1: sea, which says nothing
  const down = (i, j) => { const lo = Math.min(h[at(i - W, j)], h[at(i + W, j)]); return lo > SEAM.LAND ? (h[at(i, j)] < lo * SEAM.SHARE ? 1 : 0) : -1; };
  // how many rows from this end on it goes, looked at every `by`
  const run = (i, end, by, miss) => { let n = 0, off = 0, last = -1; for (let j = 0; j < size; j += by) { const d = down(i, end ? size - 1 - j : j); if (d > 0) { n++; off = 0; last = j; } else if (!d && ++off > miss) break; } return [n * by, last]; };
  for (let i = W; i < size - W; i++) {
    // (a few rows tell that there is none, as good as always)
    let best = null; for (const end of [0, 1]) { if (run(i, end, 9, 1)[0] < SEAM.ROWS) continue; const [n, last] = run(i, end, 1, SEAM.MISS); if (n >= SEAM.ROWS && (!best || n > best.n)) best = { n, from: end ? size - 1 - last : 0, to: end ? size - 1 : last }; }
    if (!best) continue;
    const r = []; for (let j = best.from; j <= best.to; j++) if (down(i, j) >= 0) r.push(h[at(i, j)] * 2 / (h[at(i - W, j)] + h[at(i + W, j)]));
    const mid = r.slice().sort((a, b) => a - b)[r.length >> 1]; let same = 0; for (const q of r) if (Math.abs(q - mid) < SEAM.SAME) same++;
    if (same < r.length * SEAM.MOST) continue;
    const l = cut[cut.length - 1]; if (l && i <= l.b + 2) { l.b = i; l.from = Math.min(l.from, best.from); l.to = Math.max(l.to, best.to); } else cut.push({ a: i, b: i, from: best.from, to: best.to });
  }
  return cut.filter(({ a, b }) => b - a < 2 * W).map(({ a, b, from, to }) => ({ a: Math.max(1, a - RIM), b: Math.min(size - 2, b + RIM), from: Math.max(0, from - RIM), to: Math.min(size - 1, to + RIM) }));
}
// ...and the land laid on over them, as it comes in from either side. Changes h; says how many there were
export function closeSeams(h, size = 256) {
  let n = 0;
  for (const across of [false, true]) { const at = across ? (i, j) => i * size + j : (i, j) => j * size + i; for (const { a, b, from, to } of seams(h, across, size)) {
    n++; const i0 = a - 1, i1 = b + 1, L = i1 - i0, p0 = Math.max(0, i0 - 3), p1 = Math.min(size - 1, i1 + 3);
    for (let j = from; j <= to; j++) {
      const u = h[at(i0, j)], v = h[at(i1, j)], m0 = i0 > p0 ? (u - h[at(p0, j)]) / (i0 - p0) * L : v - u, m1 = p1 > i1 ? (h[at(p1, j)] - v) / (p1 - i1) * L : v - u;
      for (let i = a; i <= b; i++) { const t = (i - i0) / L, t2 = t * t, t3 = t2 * t; h[at(i, j)] = (2 * t3 - 3 * t2 + 1) * u + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * v + (t3 - t2) * m1; }
    }
  } }
  return n;
}

// The sea. At the levels the far land is drawn from (z 11 and up) the data has the sea floor in it, thousands of metres
// down; what you see is the surface, at 0. Land below the sea stays as it is: polders and marshes (down to MARSH m), and
// the deep dry basins (BASINS: south, north, west, east).
export const SEA = {
  Z: 11, MARSH: -8,
  BASINS: [[29.8, 33.2, 35, 36.1], [32.3, 37.2, -117.3, -114.9], [36.3, 48.5, 45.5, 55.5], [42, 43.6, 87.5, 91], [28.5, 30.6, 24.8, 31.2], [11, 15, 39.8, 42.8], [-29.6, -27.4, 136.4, 138.6], [51.3, 53.4, 4.3, 6], [-49.8, -48.9, -68.7, -67.9]],
};
export function seaAt0(h, z, tx, ty) {
  if (z > SEA.Z) return h;
  const la0 = pxToLat(ty * 256 + 256, z), la1 = pxToLat(ty * 256, z), lo0 = pxToLon(tx * 256, z), lo1 = pxToLon(tx * 256 + 256, z);
  if (SEA.BASINS.some(([s, n, w, e]) => la0 < n && la1 > s && lo0 < e && lo1 > w)) return h;
  for (let i = 0; i < h.length; i++) if (h[i] < SEA.MARSH && h[i] > HOLE.VOID) h[i] = 0;
  return h;
}

// is there sea in this tile? Its surface is level to the last bit, which no land is
export function coastal(h) { let n = 0; for (let i = 0; i < h.length; i += 11) if (Math.abs(h[i]) < 0.01) n++; return n * 11 > h.length * 0.03; }

const ZXY = /\/(\d+)\/(\d+)\/(\d+)(\.\w+)(?=$|\?)/;
// the tile above, as its URL; null at the top
export function above(url) {
  const m = ZXY.exec(url); if (!m || !(+m[1] > 0)) return null;
  return url.replace(ZXY, `/${m[1] - 1}/${m[2] >> 1}/${m[3] >> 1}${m[4]}`);
}
// the tiles above, for the four (or more) below them that ask
const KEEP = 8, kept = new Map();
export const forgetAbove = () => kept.clear();

// A height tile ready to use: { heights, mended }. read(url) -> its RGBA. check: hold it against the level above though it
// has no holes itself (its neighbour turned out to be one).
export async function loadHeights(url, read, { check = false } = {}) {
  const m = ZXY.exec(url);
  if (m && funTile(+m[1], +m[2], +m[3])) return { heights: funHeights(+m[1], +m[2], +m[3]), mended: '' };   // made up, not downloaded
  const { h, mended } = await whole(url, read, check, HOLE.UP);
  return { heights: finishHeights(m ? seaAt0(h, +m[1], +m[2], +m[3]) : h), mended };
}
async function whole(url, read, check, up) {
  const h = rawHeights(await read(url)); let mended = '';
  if (up > 0 && (check || holed(h))) {
    const u = above(url);
    if (u) {
      let p = kept.get(u);
      if (!p) { p = whole(u, read, false, up - 1); kept.set(u, p); p.catch(() => kept.delete(u)); while (kept.size > KEEP) kept.delete(kept.keys().next().value); }
      const m = ZXY.exec(url);
      // (without the level above, what there is gets by as before: finishHeights)
      try { mended = mend(h, quarter((await p).h, +m[2], +m[3]), +m[1]); } catch { /* offline */ }
    }
  }
  if (up > 0) closeSeams(h);
  return { h, mended };
}
