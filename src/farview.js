// Far view: the mountains out to 50-75 km, the way a summit really looks on a clear day, instead of a haze wall at
// 14 km. A 3x3 ring of z9 terrain tiles (each ~50 km across at 50° N) is drawn in its own pass before the main
// scene, with its own camera (near plane 1 km, so depth precision holds out to 250 km), then the depth buffer is
// cleared and the nearer world draws over it. The nearer backdrop (3x3 z11 tiles) covers the middle and the far
// ring discards that square. Its mesh is adaptive (RTIN) with a tolerance that grows with distance (~1.5 px at
// 1080p). It is meshed under the backdrop too, within 30 m (only ~10% more triangles), so the hole can follow
// the backdrop as the rider moves without ever exposing a coarse patch.
import { pxToLat, pxToLon } from './geo.js';

export const FARV = {
  Z: 9,              // far ring zoom
  BZ: 11,            // the nearer backdrop's zoom (its 3x3 square is the far ring's hole)
  TOL: 30,           // m: mesh tolerance floor
  PER_M: 0.002,      // m per m of distance: ~1.5 px at 1080p and a 56° view (it is all behind haze); ~77k triangles at Whistler
  INSET: 300,        // m: the hole is this much smaller than the backdrop square, so the two overlap (no gap)
  EDGE_MIN: 14000,   // m: haze edge with no far view (scene.js HAZE_EDGE)
  EDGE_MAX: 70000,   // m: farthest the haze ever lets you see
  EDGE_K: 0.92,      // the haze closes just inside the ring's outer border, so its edge never shows
  NEAR: 1000, FAR: 250000,   // the far pass camera's planes
  REVEAL: 2.5,       // s: the haze recedes this smoothly once the far ring is in
};

// a tile-pixel corner at zoom z, in local metres
export function pxToLocal(frame, px, py, z) {
  return { x: (pxToLon(px, z) - frame.lon0) * frame.kx, z: -(pxToLat(py, z) - frame.lat0) * frame.kz };
}

// The square covered by the 3x3 tiles at zoom z around tile c, in local metres, shrunk by inset: { x0, z0, x1, z1 }.
// North is -z, so the top row of tiles (smallest ty) has the smallest z.
export function ringSquare(frame, c, z, inset = 0) {
  const a = pxToLocal(frame, (c.tx - 1) * 256, (c.ty - 1) * 256, z), b = pxToLocal(frame, (c.tx + 2) * 256, (c.ty + 2) * 256, z);
  return { x0: a.x + inset, z0: a.z + inset, x1: b.x - inset, z1: b.z - inset };
}

// How far the haze may let you see from (x, z): just inside the far ring's nearest outer border, never past
// EDGE_MAX, never nearer than the old 14 km edge.
export function farEdge(frame, fc, x, z, fz = FARV.Z) {
  const s = ringSquare(frame, fc, fz);
  const d = Math.min(x - s.x0, s.x1 - x, z - s.z0, s.z1 - z);
  return Math.max(FARV.EDGE_MIN, Math.min(FARV.EDGE_MAX, d * FARV.EDGE_K));
}

// Move the haze edge toward its target without a jump: an exponential ease that reaches ~95% in REVEAL seconds.
export const easeEdge = (cur, target, dt) => cur + (target - cur) * (1 - Math.exp((-3 * Math.max(0, dt)) / FARV.REVEAL));
