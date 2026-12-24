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
  return { h, mended };
}
