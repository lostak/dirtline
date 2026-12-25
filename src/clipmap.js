// Geometry clipmaps: the mountains 15 to 75 km off as nested squares of one small grid. Each square round the rider is as wide again as the one inside it
// and its points stand twice as far apart, so they look equally close together from where you are. No mesh is ever built for the land: one patch of
// 16 x 16 cells is drawn a few hundred times, and each of its points looks up its height and its slope in a picture of the tile (made in the tile worker).
// Toward a square's edge every other point slides onto its neighbour, so that there it is the coarser square it meets: no cracks, nothing jumps as you ride.
// Pure, for the tile worker too (tests/clipmap.accuracy.test.js); the meshes: src/clipland.js.
import { pxToLat, pxToLon } from './geo.js';

export const CLIP = {
  N: 16,                 // cells a side of the patch
  HALF: [128, 256, 512], // height pixels (about 200 m) from the middle to each square's edge
  CELL: 1,               // pixels from point to point in the innermost; twice that in the next, and so on
  SLIDE: 0.25,           // the outer share of a square over which it turns into the next (no more: the one inside it may reach three quarters of the way out)
  TURN: Math.PI / 18,    // the way you look, to so much: the patches are laid out anew when it changes
  SKY: { RAYS: 240, FROM: 2500, STEP: 1.04, SURE: 0.015, MOVED: 60, UP: 12 },   // what nearer mountains hide (skyline): ways looked, m from where on, from one look to the next, how much lower a mountain has to be than they (as a slope), and how far one may go (m, along and up) before it is worked out again
  GRID: 257,             // points a side of a tile's picture: its corners, both edges' included
};
// where the squares' middles are for a rider at pixel (x, y): on the next square's patches, so that the patches of one always end where the other's begin
export function middles(x, y) { return CLIP.HALF.map((half, l) => { const s = CLIP.N * CLIP.CELL * 2 ** (l + 1); return [Math.round(x / s) * s, Math.round(y / s) * s, half]; }); }
// The patches to draw for a rider at global pixel (x, y): [x, y: its corner, cell, square]. tile: only those of the tile whose corner is (tx, ty) * 256; hole: [x0, y0, x1, y1], nothing that lies wholly in it; view: wedge()
export function patches(x, y, tx, ty, hole = null, view = null) {
  const M = middles(x, y), out = [];
  M.forEach(([mx, my, half], l) => {
    const c = CLIP.CELL * 2 ** l, s = c * CLIP.N, x0 = Math.max(mx - half, tx * 256), x1 = Math.min(mx + half, tx * 256 + 256), y0 = Math.max(my - half, ty * 256), y1 = Math.min(my + half, ty * 256 + 256), q = l && M[l - 1];
    for (let j = y0; j < y1; j += s) for (let i = x0; i < x1; i += s) {
      if (q && i >= q[0] - q[2] && i + s <= q[0] + q[2] && j >= q[1] - q[2] && j + s <= q[1] + q[2]) continue;
      if (hole && i > hole[0] && j > hole[1] && i + s < hole[2] && j + s < hole[3]) continue; if (view && !within(view, i + s / 2 - x, j + s / 2 - y, s * 0.7072)) continue; out.push([i, j, c, l]);
    }
  });
  return out;
}
// What a camera can see of the land round it, from above: [the way it looks, how far to each side], in steps of TURN so that it seldom changes; null: all
// round (it looks steeply up or down). m: its world matrix's sixteen numbers, tx, ty: the tangents of half its angles
export function wedge(m, tx, ty) {
  const way = Math.atan2(-m[10], -m[8]); let side = 0;
  for (const [a, b] of [[tx, ty], [tx, -ty], [-tx, ty], [-tx, -ty]]) { const x = m[0] * a + m[4] * b - m[8], y = m[1] * a + m[5] * b - m[9], z = m[2] * a + m[6] * b - m[10], h = Math.hypot(x, z); if (h < Math.abs(y) * 0.7) return null; let d = Math.abs(Math.atan2(z, x) - way); if (d > Math.PI) d = 2 * Math.PI - d; if (d > side) side = d; }
  const n = Math.ceil(side / CLIP.TURN) + 1; return n * CLIP.TURN > 2.4 ? null : [Math.round(way / CLIP.TURN) * CLIP.TURN, n * CLIP.TURN];
}
// is any of a disc of radius r round (x, y) in the wedge?
export function within([way, side], x, y, r) { const d = Math.hypot(x, y); if (d <= r) return true; let a = Math.abs(Math.atan2(y, x) - way) % (2 * Math.PI); if (a > Math.PI) a = 2 * Math.PI - a; return a <= side + Math.asin(r / d); }
// The skyline of the nearer mountains, seen from (x, z) at height eye: for each of RAYS ways round, from east over south, the steepest slope up to it. Only from FROM
// metres on, so that it stays true while you ride a little; out to where the far land begins. height(x, z): or null. A generator: a few ways at a time
export function* skyline(height, x, z, eye, to) {
  const { RAYS, FROM, STEP } = CLIP.SKY, out = new Float32Array(RAYS).fill(-9);
  for (let k = 0; k < RAYS; k++) { const a = k / RAYS * 2 * Math.PI, cx = Math.cos(a), cz = Math.sin(a); for (let s = FROM; s < to; s *= STEP) { const h = height(x + cx * s, z + cz * s); if (h != null && (h - eye) / s > out[k]) out[k] = (h - eye) / s; } if ((k & 3) === 3) yield; }
  return out;
}
// Is a patch wholly behind that skyline? (dx, dy): from the eye to its middle, r: its radius, both in pixels of mpp metres; top: its highest point
export function hidden(line, eye, dx, dy, r, mpp, top) {
  const d = Math.hypot(dx, dy); if (d < r * 1.5) return false; const { RAYS, SURE } = CLIP.SKY, up = (top - eye) / ((top > eye ? d - r : d + r) * mpp) + SURE, a = Math.atan2(dy, dx) / (2 * Math.PI) * RAYS, w = Math.asin(r / d) / (2 * Math.PI) * RAYS;
  for (let k = Math.floor(a - w) - 1; k <= Math.ceil(a + w) + 1; k++) if (line[((k % RAYS) + RAYS) % RAYS] <= up) return false; return true;
}
// how far a point d pixels from its square's middle has slid onto the coarser grid, 0..1 (JS twin of the shader)
export const slid = (d, half) => Math.max(0, Math.min(1, (d / half - (1 - CLIP.SLIDE)) / CLIP.SLIDE));
// where point (i, j) of a patch ends up, in pixels (JS twin)
export function pointAt([x, y, c, l], i, j, M) { const px = x + i * c, py = y + j * c, m = M[l], k = slid(Math.max(Math.abs(px - m[0]), Math.abs(py - m[1])), m[2]); return [px - (i & 1) * c * k, py - (j & 1) * c * k]; }

// ---- a tile's picture: height, slope east and south, one spare; half floats, one for each corner of its height pixels ----
const F32 = new Float32Array(1), U32 = new Uint32Array(F32.buffer);
export function half(v) { F32[0] = v; const b = U32[0], s = (b >>> 16) & 0x8000, e = ((b >>> 23) & 255) - 112; if (e <= 0) return s; if (e > 30) return s | 0x7bff; const m = ((b & 0x7fffff) + 0x1000) >>> 13; return s | ((e << 10) + m); }
export function clipPicture(frame, store, z, tx, ty) {
  const n = CLIP.GRID, h = new Float32Array((n + 2) * (n + 2)), px = new Uint16Array(n * n * 4), fb = store.fallback, w = n + 2, X0 = tx * 256, Y0 = ty * 256, mpp = (pxToLon(X0 + 256, z) - pxToLon(X0, z)) * frame.kx / 256;
  for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) { const v = store.atPx(X0 + i - 1, Y0 + j - 1); h[j * w + i] = v == null ? NaN : v; }
  let lo = Infinity, hi = -Infinity; const tops = new Float32Array(256).fill(-Infinity);   // (the highest of each 16 x 16 pixels)
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = (j + 1) * w + i + 1, o = h[k] === h[k] ? h[k] : fb, way = (a, b) => (a === a && b === b ? (b - a) / 2 : b === b ? b - o : a === a ? o - a : 0), gx = way(h[k - 1], h[k + 1]) / mpp, gy = way(h[k - w], h[k + w]) / mpp, q = (j * n + i) * 4;
    px[q] = half(o); px[q + 1] = half(gx); px[q + 2] = half(gy); if (o < lo) lo = o; if (o > hi) hi = o;
    for (let b = Math.max(0, j - 1) >> 4; b <= j >> 4 && b < 16; b++) for (let a = Math.max(0, i - 1) >> 4; a <= i >> 4 && a < 16; a++) if (o > tops[b * 16 + a]) tops[b * 16 + a] = o;
  }
  return { px, lo, hi, tops };
}
// where a tile's pixels are, in metres: x = X[0] + X[1] p, z = Z[0] + p (Z[1] + p (Z[2] + p Z[3])), p: from its corner (Mercator bends, but over a tile a cubic has it to the centimetre)
export function tileFit(frame, z, tx, ty) {
  const x = (p) => (pxToLon(tx * 256 + p, z) - frame.lon0) * frame.kx, y = (p) => -(pxToLat(ty * 256 + p, z) - frame.lat0) * frame.kz, s = 256 / 3, [a, b, c, d] = [0, s, 2 * s, 256].map(y);
  const f1 = (b - a) / s, f2 = (c - 2 * b + a) / (2 * s * s), f3 = (d - 3 * c + 3 * b - a) / (6 * s ** 3);   // Newton's differences, multiplied out
  return { X: [x(0), (x(256) - x(0)) / 256], Z: [a, f1 - f2 * s + 2 * f3 * s * s, f2 - 3 * f3 * s, f3] };
}

// ---- into the ground's vertex shader ----
export const CLIP_PARS = `
attribute vec4 aAt, aMid;
uniform highp sampler2D clipMap; uniform vec2 clipX; uniform vec4 clipZ;
vec2 clipP; vec3 clipAt;
`;
export const CLIP_NORMAL = `
  { vec2 g = position.xz; clipP = aAt.xy + g * aAt.z; vec2 q = abs(clipP - aMid.xy); float k = clamp((max(q.x, q.y) / aMid.z - ${(1 - CLIP.SLIDE).toFixed(3)}) / ${CLIP.SLIDE.toFixed(3)}, 0.0, 1.0);
    clipP -= step(0.5, mod(g, 2.0)) * aAt.z * k; }
  vec4 clipT = textureLod(clipMap, (clipP + 0.5) / ${CLIP.GRID.toFixed(1)}, 0.0);
  vec3 objectNormal = normalize(vec3(-clipT.y, 1.0, -clipT.z));
`;
export const CLIP_BEGIN = `
  vec3 transformed = vec3(clipX.x + clipX.y * clipP.x, clipT.x, clipZ.x + clipP.y * (clipZ.y + clipP.y * (clipZ.z + clipP.y * clipZ.w)));
  #ifdef USE_MAP
    vMapUv = clipP / 256.0;
  #endif
`;
export function clipShader(vs) { return vs.replace('#include <common>', '#include <common>' + CLIP_PARS).replace('#include <beginnormal_vertex>', CLIP_NORMAL).replace('#include <begin_vertex>', CLIP_BEGIN); }
