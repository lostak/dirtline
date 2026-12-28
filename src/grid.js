// Terrain tile grid arrays (positions, analytic normals, uvs, indices, skirt). Pure: used by the tile worker
// and, where workers can't run, by the main thread.
import { pxToLat, pxToLon } from './geo.js';
import { rtinErrors, rtinMesh, tolerance, distanceField } from './rtin.js';

// How the land falls across a tile's border, per pixel: [east, south]. Beyond it there may be no land yet, and round the last
// tiles never: then only the side there is counts. (Taken as fb there, that land stood like a wall: a dark band all along the rim.)
export function fallAt(store, px, py) {
  // (the outermost half pixel of a tile whose neighbour is missing is level: with one side only, from a pixel further in)
  const o = store.atPx(px, py), way = (dx, dy) => { const at = (k) => store.atPx(px + dx * k, py + dy * k), a = at(-1), b = at(1); if (a != null && b != null) return (b - a) / 2; if (o == null || (a == null && b == null)) return 0; const s = b != null ? 1 : -1, one = b ?? a, two = at(2 * s); return s * (two != null ? two - one : one - o); };
  return [way(1, 0), way(0, 1)];
}
export function buildGrid(frame, store, z, tx, ty, seg, drop = 0) {
  const n = seg + 1, vCount = n * n + 4 * n;
  const pos = new Float32Array(vCount * 3), nor = new Float32Array(vCount * 3), uv = new Float32Array(vCount * 2);
  const xs = new Float32Array(n), zs = new Float32Array(n), pxs = new Float64Array(n), pys = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    pxs[i] = tx * 256 + (i * 256) / seg; pys[i] = ty * 256 + (i * 256) / seg;
    xs[i] = (pxToLon(pxs[i], z) - frame.lon0) * frame.kx;
    zs[i] = -(pxToLat(pys[i], z) - frame.lat0) * frame.kz;
  }
  const mpp = (xs[n - 1] - xs[0]) / 256;
  const fb = store.fallback;
  const H = (px, py) => { const h = store.atPx(px, py); return h == null ? fb : h; };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i, px = pxs[i], py = pys[j];
    pos[k * 3] = xs[i]; pos[k * 3 + 1] = H(px, py) - drop; pos[k * 3 + 2] = zs[j];
    uv[k * 2] = i / seg; uv[k * 2 + 1] = j / seg;
  }
  // normals from the grid itself where possible (cheap), from the source at the borders
  const step = 256 / seg;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i;
    let hx, hz;
    if (i > 0 && i < n - 1 && j > 0 && j < n - 1) {
      hx = (pos[(k + 1) * 3 + 1] - pos[(k - 1) * 3 + 1]) / (2 * step);
      hz = (pos[(k + n) * 3 + 1] - pos[(k - n) * 3 + 1]) / (2 * step);
    } else {
      [hx, hz] = fallAt(store, pxs[i], pys[j]);
    }
    const nx = -hx, ny = mpp, nz = -hz, L = Math.hypot(nx, ny, nz);
    nor[k * 3] = nx / L; nor[k * 3 + 1] = ny / L; nor[k * 3 + 2] = nz / L;
  }
  const idx = new Uint32Array(seg * seg * 6 + 4 * seg * 6);
  let q = 0;
  for (let j = 0; j < seg; j++) for (let i = 0; i < seg; i++) {
    const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
    idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d;
  }
  // skirt: the border repeated 25 m lower hides cracks between detail levels
  const border = new Uint32Array(4 * n);
  for (let i = 0; i < n; i++) { border[i] = i; border[n + i] = i * n + n - 1; border[2 * n + i] = (n - 1) * n + (n - 1 - i); border[3 * n + i] = (n - 1 - i) * n; }
  let v = n * n;
  for (let e = 0; e < 4; e++) {
    for (let s = 0; s < n; s++) {
      const src = border[e * n + s], k = v + s;
      pos[k * 3] = pos[src * 3]; pos[k * 3 + 1] = pos[src * 3 + 1] - 25; pos[k * 3 + 2] = pos[src * 3 + 2];
      nor[k * 3] = nor[src * 3]; nor[k * 3 + 1] = nor[src * 3 + 1]; nor[k * 3 + 2] = nor[src * 3 + 2];
      uv[k * 2] = uv[src * 2]; uv[k * 2 + 1] = uv[src * 2 + 1];
      if (s) { const a = border[e * n + s - 1], b = src, c = k - 1, d = k; idx[q++] = a; idx[q++] = b; idx[q++] = c; idx[q++] = b; idx[q++] = d; idx[q++] = c; }
    }
    v += n;
  }
  return { pos, nor, uv, idx };
}

// ---- adaptive version (src/rtin.js): the same surface, with triangles only where the ground needs them ----
// lod: { fx, fy: focus in grid units (the rider), floor, perM: tolerance (see rtin.js tolerance()),
//        trails: Float32Array of polyline points in grid units, NaN, NaN between lines (cells near a trail keep
//        a quarter of the tolerance, so ribbons never sink into a coarse triangle),
//        cache: {} kept per tile by the caller: heights, errors and the trail distance field are reused while
//        the tile's edges and trails don't change }
// Returns the same arrays as buildGrid, holding only the vertices the mesh uses (+ their skirt).
export function buildAdaptive(frame, store, z, tx, ty, seg, drop, lod) {
  const n = seg + 1, c = lod.cache || {};
  if (c.seg !== seg || c.drop !== drop) { for (const k of Object.keys(c)) delete c[k]; c.seg = seg; c.drop = drop; }
  if (!c.xs) {
    c.xs = new Float32Array(n); c.zs = new Float32Array(n); c.pxs = new Float64Array(n); c.pys = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      c.pxs[i] = tx * 256 + (i * 256) / seg; c.pys[i] = ty * 256 + (i * 256) / seg;
      c.xs[i] = (pxToLon(c.pxs[i], z) - frame.lon0) * frame.kx;
      c.zs[i] = -(pxToLat(c.pys[i], z) - frame.lat0) * frame.kz;
    }
  }
  const { xs, zs, pxs, pys } = c, fb = store.fallback;
  const H = (px, py) => { const h = store.atPx(px, py); return h == null ? fb : h; };
  // heights: all of them the first time; after that only the last row and column (they come from the
  // neighbouring tiles, which may have loaded since) and the errors only if those changed
  let fresh = !c.h;
  if (fresh) {
    c.h = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) c.h[j * n + i] = H(pxs[i], pys[j]) - drop;
  } else {
    for (let k = 0; k < n; k++) for (const idx of [k * n + n - 1, (n - 1) * n + k]) {
      const i = idx % n, j = (idx - i) / n, v = H(pxs[i], pys[j]) - drop;
      if (Math.fround(v) !== c.h[idx]) { c.h[idx] = v; fresh = true; }
    }
  }
  const h = c.h;
  if (fresh || !c.err) c.err = rtinErrors(h, n);
  let near = null;
  if (lod.trails && lod.trails.length) {
    if (c.trailsRef !== lod.trailsKey || !c.D) {
      const mask = new Uint8Array(n * n), T = lod.trails;
      for (let k = 0; k + 3 < T.length; k += 2) {
        const ax = T[k], ay = T[k + 1], bx = T[k + 2], by = T[k + 3];
        if (Number.isNaN(ax) || Number.isNaN(bx)) continue;
        const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) * 2));
        for (let s = 0; s <= steps; s++) {
          const x = Math.round(ax + ((bx - ax) * s) / steps), y = Math.round(ay + ((by - ay) * s) / steps);
          if (x >= 0 && y >= 0 && x < n && y < n) mask[y * n + x] = 1;
        }
      }
      c.D = distanceField(mask, n); c.trailsRef = lod.trailsKey;
    }
    const D = c.D, reach = lod.trailReach || 1;
    near = (mx, my, r) => D[my * n + mx] <= r + reach;
  }
  const unit = (xs[n - 1] - xs[0]) / seg;
  const tri = rtinMesh(c.err, n, tolerance({ fx: lod.fx, fy: lod.fy, unit, floor: lod.floor, perM: lod.perM, near, nearTol: (d) => Math.max(lod.floor, d * lod.perM * 0.25) }));
  // compact: only the vertices in use, then a skirt under every used border vertex (in edge order)
  const map = new Int32Array(n * n).fill(-1), used = [];
  for (const g of tri) if (map[g] < 0) { map[g] = used.length; used.push(g); }
  const border = [];
  for (let e = 0; e < 4; e++) {
    const edge = [];
    for (let s = 0; s < n; s++) {
      const g = e === 0 ? s : e === 1 ? s * n + n - 1 : e === 2 ? (n - 1) * n + (n - 1 - s) : (n - 1 - s) * n;
      if (map[g] >= 0) edge.push(g);
    }
    border.push(edge);
  }
  const nv = used.length + border.reduce((a, e) => a + e.length, 0);
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
  const mpp = (xs[n - 1] - xs[0]) / 256, step = 256 / seg;
  const put = (k, g, dy) => {
    const i = g % n, j = (g - i) / n;
    pos[k * 3] = xs[i]; pos[k * 3 + 1] = h[g] - dy; pos[k * 3 + 2] = zs[j];
    uv[k * 2] = i / seg; uv[k * 2 + 1] = j / seg;
    let hx, hz;
    if (i > 0 && i < n - 1 && j > 0 && j < n - 1) { hx = (h[g + 1] - h[g - 1]) / (2 * step); hz = (h[g + n] - h[g - n]) / (2 * step); }
    else [hx, hz] = fallAt(store, pxs[i], pys[j]);
    const nx = -hx, ny = mpp, nz = -hz, L = Math.hypot(nx, ny, nz);
    nor[k * 3] = nx / L; nor[k * 3 + 1] = ny / L; nor[k * 3 + 2] = nz / L;
  };
  used.forEach((g, k) => put(k, g, 0));
  let nq = 0; for (const e of border) nq += Math.max(0, e.length - 1);
  const idx = nv < 65536 ? new Uint16Array(tri.length + nq * 6) : new Uint32Array(tri.length + nq * 6);
  for (let q = 0; q < tri.length; q++) idx[q] = map[tri[q]];
  let q = tri.length, v = used.length;
  for (const e of border) {
    for (let s = 0; s < e.length; s++) {
      put(v + s, e[s], 25);
      if (s) { const a = map[e[s - 1]], b = map[e[s]], cc = v + s - 1, d = v + s; idx[q++] = a; idx[q++] = b; idx[q++] = cc; idx[q++] = b; idx[q++] = d; idx[q++] = cc; }
    }
    v += e.length;
  }
  return { pos, nor, uv, idx };
}
