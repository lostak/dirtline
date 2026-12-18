// Adaptive terrain meshes: a right-triangulated irregular network (RTIN) over a (2^k + 1)² height grid.
// Pure (no DOM, no three.js): used by the tile worker and, where workers can't run, by the main thread.
//
// Every triangle splits at the midpoint of its long edge; errors[m] is the most any part of the surface below
// m (m itself and everything its children would add) is off the straight edge. A triangle splits when
// errors[m] is over the tolerance at m, and both triangles that share a long edge look at the same m, so the
// mesh never cracks. The tolerance may grow with distance (screen-space error), as long as a triangle's
// tolerance is never above its children's: tolAt gets m and the long edge's length to keep that promise.

// the long-edge endpoints (a, b) of every triangle in the hierarchy, biggest first; cached per grid size
const coordCache = new Map();
function coords(size) {
  let c = coordCache.get(size);
  if (c) return c;
  const t = size - 1, nTri = t * t * 2 - 2;
  c = new Uint16Array(nTri * 4);
  for (let i = 0; i < nTri; i++) {
    let id = i + 2, ax = 0, ay = 0, bx = 0, by = 0, cx = 0, cy = 0;
    if (id & 1) { bx = by = cx = t; } else { ax = ay = cy = t; }
    while ((id >>= 1) > 1) {
      const mx = (ax + bx) >> 1, my = (ay + by) >> 1;
      if (id & 1) { bx = ax; by = ay; ax = cx; ay = cy; } else { ax = bx; ay = by; bx = cx; by = cy; }
      cx = mx; cy = my;
    }
    c[i * 4] = ax; c[i * 4 + 1] = ay; c[i * 4 + 2] = bx; c[i * 4 + 3] = by;
  }
  coordCache.set(size, c);
  return c;
}

// h: heights, row-major (y * size + x), size = 2^k + 1. Returns, at each long-edge midpoint m, the most any
// grid point under either triangle that splits at m (or under any of their descendants) is off that triangle's
// plane, in metres: an exact bound, so a triangle kept whole is never further off the ground than err[m].
export function rtinErrors(h, size) {
  const t = size - 1;
  if (t & (t - 1)) throw new Error(`rtin: grid size ${size} is not 2^k + 1`);
  const c = coords(size), nTri = t * t * 2 - 2, nParent = nTri - t * t, err = new Float32Array(size * size);
  for (let i = nTri - 1; i >= 0; i--) {
    const k = i * 4, ax = c[k], ay = c[k + 1], bx = c[k + 2], by = c[k + 3];
    const mx = (ax + bx) >> 1, my = (ay + by) >> 1, cx = mx + my - ay, cy = my + ax - mx;
    const m = my * size + mx;
    let v = err[m];
    if (i < nParent) {
      v = Math.max(v, err[((ay + cy) >> 1) * size + ((ax + cx) >> 1)], err[((by + cy) >> 1) * size + ((bx + cx) >> 1)]);
      // the whole triangle against its plane (children only bound their own, smaller planes)
      const ha = h[ay * size + ax], hb = h[by * size + bx], hc = h[cy * size + cx];
      const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      const x0 = Math.min(ax, bx, cx), x1 = Math.max(ax, bx, cx), y0 = Math.min(ay, by, cy), y1 = Math.max(ay, by, cy);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const w1 = (by - cy) * (x - cx) + (cx - bx) * (y - cy), w2 = (cy - ay) * (x - cx) + (ax - cx) * (y - cy), w3 = det - w1 - w2;
        if (det > 0 ? (w1 < 0 || w2 < 0 || w3 < 0) : (w1 > 0 || w2 > 0 || w3 > 0)) continue;
        const e = Math.abs((w1 * ha + w2 * hb + w3 * hc) / det - h[y * size + x]);
        if (e > v) v = e;
      }
    } else {
      // smallest triangles: the only grid point under them besides corners is m itself
      v = Math.max(v, Math.abs((h[ay * size + ax] + h[by * size + bx]) / 2 - h[m]));
    }
    err[m] = v;
  }
  return err;
}

// The mesh: triangles as grid indices (y * size + x), counter-clockwise seen from above when +y on the grid
// runs south (as tile pixels do). tolAt(mx, my, len) -> metres allowed at midpoint (mx, my) of a long edge
// len grid units long; must never grow from a triangle to its children (see tolerance()).
export function rtinMesh(err, size, tolAt) {
  const t = size - 1, out = [];
  const tri = (ax, ay, bx, by, cx, cy) => {
    const mx = (ax + bx) >> 1, my = (ay + by) >> 1;
    if (Math.abs(ax - cx) + Math.abs(ay - cy) > 1 && err[my * size + mx] > tolAt(mx, my, Math.hypot(bx - ax, by - ay))) {
      tri(cx, cy, ax, ay, mx, my);
      tri(bx, by, cx, cy, mx, my);
    } else {
      // upward-facing in three.js (x east, z south = grid y): (b - a) x (c - a) must point to +y
      if ((bx - ax) * (cy - ay) - (by - ay) * (cx - ax) > 0) out.push(ay * size + ax, cy * size + cx, by * size + bx);
      else out.push(ay * size + ax, by * size + bx, cy * size + cx);
    }
  };
  tri(0, 0, t, t, t, 0);
  tri(t, t, 0, 0, 0, t);
  return out;
}

// Screen-space tolerance: `floor` metres within reach, then `perM` metres per metre of distance from the focus
// (fx, fy in grid units), measured from the edge of a disc of 1.5 long edges around m. That disc holds every
// child's disc, so a child is never nearer the focus than its parent and its tolerance is never lower.
// near(mx, my, r) -> true if something that needs full detail (a trail) is within r grid units of m: then the
// tolerance is capped at `nearTol` (metres, or a function of the distance that never falls as it grows); the
// parent's disc holds the child's and is no farther, so this keeps the promise too.
export function tolerance({ fx, fy, unit, floor, perM, near = null, nearTol = floor }) {
  return (mx, my, len) => {
    const r = 1.5 * len, d = Math.max(0, Math.hypot(mx - fx, my - fy) - r) * unit;
    let tol = Math.max(floor, d * perM);
    if (near) { const cap = typeof nearTol === 'function' ? nearTol(d) : nearTol; if (tol > cap && near(mx, my, r)) tol = cap; }
    return tol;
  };
}

// Distance (grid units, 8-neighbour chamfer) from every grid point to the nearest marked one; Infinity-free:
// unmarked grids return size * 2 everywhere. mask: Uint8Array(size * size).
export function distanceField(mask, size) {
  const D = new Float32Array(size * size), BIG = size * 2, S2 = Math.SQRT2;
  for (let i = 0; i < D.length; i++) D[i] = mask[i] ? 0 : BIG;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const k = y * size + x; let v = D[k];
    if (x > 0) v = Math.min(v, D[k - 1] + 1);
    if (y > 0) { v = Math.min(v, D[k - size] + 1); if (x > 0) v = Math.min(v, D[k - size - 1] + S2); if (x < size - 1) v = Math.min(v, D[k - size + 1] + S2); }
    D[k] = v;
  }
  for (let y = size - 1; y >= 0; y--) for (let x = size - 1; x >= 0; x--) {
    const k = y * size + x; let v = D[k];
    if (x < size - 1) v = Math.min(v, D[k + 1] + 1);
    if (y < size - 1) { v = Math.min(v, D[k + size] + 1); if (x < size - 1) v = Math.min(v, D[k + size + 1] + S2); if (x > 0) v = Math.min(v, D[k + size - 1] + S2); }
    D[k] = v;
  }
  return D;
}
