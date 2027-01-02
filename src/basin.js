// Lake beds. The height maps are rough over water: noise, trees on the far shore, the pit of the next valley smeared across
// it. A lake is drawn flat at its own level (src/water.js lakeLevel), so half of it and more used to lie under the ground. Here the
// ground gives way: a bed inside the shore, and banks that rise from the water at no more than SLOPE. Where the map has the land by
// the shore under the water (every other metre of it does), it is raised to a low bank that holds it. Not where a trail runs. Pure (tested); the same numbers go to the worker that builds the ground's mesh.
import { lonToPx, latToPx, pxToLon, pxToLat } from './geo.js';

export const BASIN = {
  DEEP: 1.0, SHORE: 0.35,      // m under the water: the bed, and the last pixel before the shore
  LIP: 0.3, SLOPE: 0.42,       // the shore over the water (m), and how steeply the banks may rise from there
  REACH: 28, CUT: 4,           // m from the water that banks are cut, and at most how much is taken off there (none at REACH)
  KEEP: [3, 0.6, 20],          // m from a trail's edge that nothing changes; past that, so many metres down for each further off; from there on free
  RIM: [3, 2.5, 0.3],          // the bank that holds the water: m it raises the land at most; pixels wide; and how it falls away behind
  POOL: [0.06, 1.5],           // a swimming pool stands on a level piece: m over its level (the water is at 0.14), and as many pixels round it
  MIN: 0.3,                    // share of a height pixel that must be water for it to be bed
};

const BLOCK = 4;

// { x0, y0, w, h, cover } of a lake on the pixel grid of zoom z: the share of each pixel under water (0 .. 9 of its nine points),
// with `pad` pixels round it, cut to the box [bx0, by0, bx1, by1). Null when it lies outside
export function coverOfLake(lake, frame, z, box, pad) {
  const rings = [lake.outer, ...lake.holes].map((r) => r.map(([x, zz]) => [lonToPx(frame.lon0 + x / frame.kx, z), latToPx(frame.lat0 - zz / frame.kz, z)]));
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const [x, y] of rings[0]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  x0 = Math.max(box[0], Math.floor(x0) - pad); y0 = Math.max(box[1], Math.floor(y0) - pad); x1 = Math.min(box[2], Math.ceil(x1) + pad); y1 = Math.min(box[3], Math.ceil(y1) + pad);
  const w = x1 - x0, h = y1 - y0; if (!(w > 0 && h > 0)) return null;
  // where the shore crosses each of three lines a pixel
  const rows = Array.from({ length: h * 3 }, () => []);
  for (const r of rings) for (let i = 0; i < r.length; i++) {
    let [ax, ay] = r[i], [bx, by] = r[(i + 1) % r.length]; if (ay === by) continue; if (ay > by) [ax, ay, bx, by] = [bx, by, ax, ay];
    const k0 = Math.max(0, Math.ceil((ay - y0) * 3 - 0.5)), k1 = Math.min(rows.length - 1, Math.ceil((by - y0) * 3 - 0.5) - 1);
    for (let k = k0; k <= k1; k++) rows[k].push(ax + (bx - ax) * ((y0 + (k + 0.5) / 3 - ay) / (by - ay)));
  }
  const cover = new Uint8Array(w * h); let any = false;
  rows.forEach((xs, k) => {
    xs.sort((a, b) => a - b); const at = Math.floor(k / 3) * w;
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const s0 = Math.max(0, Math.ceil((xs[i] - x0) * 3 - 0.5)), s1 = Math.min(w * 3 - 1, Math.ceil((xs[i + 1] - x0) * 3 - 0.5) - 1);
      for (let s = s0; s <= s1; s++) { cover[at + Math.floor(s / 3)]++; any = true; }
    }
  });
  return any ? { x0, y0, w, h, cover } : null;
}

// how far (in pixels) each cell is from the nearest one that is set: two sweeps, a few per cent long at most
export function reachOf(set, w, h, far = 1e4) {
  const d = new Float32Array(w * h), D = Math.SQRT2; for (let i = 0; i < d.length; i++) d[i] = set[i] ? 0 : far;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    let v = d[i]; if (!v) continue;
    if (x) v = Math.min(v, d[i - 1] + 1); if (y) { v = Math.min(v, d[i - w] + 1); if (x) v = Math.min(v, d[i - w - 1] + D); if (x < w - 1) v = Math.min(v, d[i - w + 1] + D); } d[i] = v;
  }
  for (let y = h - 1, i = w * h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--, i--) {
    let v = d[i]; if (!v) continue;
    if (x < w - 1) v = Math.min(v, d[i + 1] + 1); if (y < h - 1) { v = Math.min(v, d[i + w] + 1); if (x < w - 1) v = Math.min(v, d[i + w + 1] + D); if (x) v = Math.min(v, d[i + w - 1] + D); } d[i] = v;
  }
  return d;
}

// Tile (tx, ty) of zoom z as `lake` lies in it: which pixels are wet, and how far the others are from those. Null where it is not
// room(x, z, max): m to the nearest trail's edge, Infinity when none is within max
function plot(lake, frame, z, tx, ty, room, free) {
  const m = 360 / (256 * 2 ** z) * frame.kx, pad = Math.ceil(BASIN.REACH / m) + 1, X = tx * 256, Y = ty * 256;   // m: metres a pixel
  const C = coverOfLake(lake, frame, z, [X - pad, Y - pad, X + 256 + pad, Y + 256 + pad], pad); if (!C) return null;
  const pool = lake.cls === 'swimming_pool', wet = C.cover.map((n) => (n >= (pool ? 0.01 : BASIN.MIN * 9) ? 1 : 0)), out = reachOf(wet, C.w, C.h);
  // most of a lake is far from any trail: asked once for every BLOCK x BLOCK pixels, and one by one only where there is one (free: the answers, for the next lake)
  const half = BLOCK * m * Math.SQRT1_2, xOf = (gx) => (pxToLon(gx, z) - frame.lon0) * frame.kx, zOf = (gy) => -(pxToLat(gy, z) - frame.lat0) * frame.kz;
  const roomAt = (gx, gy) => {
    const bx = Math.floor(gx / BLOCK), by = Math.floor(gy / BLOCK), key = (by - Math.floor(Y / BLOCK)) * 512 + bx - Math.floor(X / BLOCK); let f = free.get(key);
    if (f === undefined) free.set(key, f = room(xOf((bx + 0.5) * BLOCK), zOf((by + 0.5) * BLOCK), BASIN.KEEP[2] + half) === Infinity);
    return f ? Infinity : room(xOf(gx + 0.5), zOf(gy + 0.5), BASIN.KEEP[2]);
  };
  // (no shore where the map's own tiles cut the lake: it goes on there, under another name)
  const cuts = (lake.cuts || []).map(([ax, at, lo, hi]) => { const px = ax ? (v) => latToPx(frame.lat0 - v / frame.kz, z) : (v) => lonToPx(frame.lon0 + v / frame.kx, z), pa = ax ? (v) => lonToPx(frame.lon0 + v / frame.kx, z) : (v) => latToPx(frame.lat0 - v / frame.kz, z), a = pa(lo), b = pa(hi); return [ax, px(at), Math.min(a, b) - 1, Math.max(a, b) + 1]; });
  const goesOn = (gx, gy) => cuts.some(([ax, at, lo, hi]) => { const u = (ax ? gy : gx) + 0.5, v = (ax ? gx : gy) + 0.5; return Math.abs(u - at) < 1.6 && v > lo && v < hi; });
  return { m, X, Y, C, pool, wet, out, xOf, zOf, roomAt, goesOn, cut: cuts.length > 0 };
}
const cells = ({ C, X, Y }, f) => { for (let y = Math.max(0, Y - C.y0); y < Math.min(C.h, Y + 256 - C.y0); y++) for (let x = Math.max(0, X - C.x0); x < Math.min(C.w, X + 256 - C.x0); x++) f(y * C.w + x, C.x0 + x, C.y0 + y, x, y); };
const list = (idx, hs) => (idx.length ? { idx: Uint32Array.from(idx), h: Float32Array.from(hs) } : null);

// The tile's 256 x 256 heights H (not changed): what `lake` (with its level) makes of it, as { idx, h } or null.
export function digLake(H, lake, frame, z, tx, ty, room = null, free = new Map(), P = plot(lake, frame, z, tx, ty, room, free)) {
  if (!P) return null; const { m, X, Y, C, pool, wet, out, roomAt, goesOn } = P, [OVER, ROUND] = BASIN.POOL, idx = [], hs = [], L = lake.level;
  cells(P, (i, gx, gy, x, y) => {
    const d = out[i] * m; if (d > BASIN.REACH) return;
    const k = (gy - Y) * 256 + gx - X, h = H[k];
    // (a pixel at the box's rim counts as in the middle of the lake: it goes on there)
    const shore = d === 0 && ((x > 0 && !wet[i - 1]) || (x < C.w - 1 && !wet[i + 1]) || (y > 0 && !wet[i - C.w]) || (y < C.h - 1 && !wet[i + C.w])) && !(P.cut && goesOn(gx, gy));
    let to = pool ? L + OVER + Math.max(0, d - ROUND * m) * BASIN.SLOPE : d === 0 ? L - (shore ? BASIN.SHORE : BASIN.DEEP) : L + BASIN.LIP + Math.max(0, d - m) * BASIN.SLOPE; if (pool ? d > ROUND * m : d > 0) to = Math.max(to, h - BASIN.CUT * (1 - d / BASIN.REACH)); if (h <= to) return;
    if (room) { const r = roomAt(gx, gy); to = Math.max(to, h - Math.max(0, r - BASIN.KEEP[0]) * BASIN.KEEP[1]); if (h <= to) return; }
    idx.push(k); hs.push(to);
  });
  return list(idx, hs);
}

// ... and the bank round it, where the land there lies under the water. held(x, z): where nothing may stand in the way (a river runs in or out)
export function rimLake(H, lake, frame, z, tx, ty, room = null, held = null, free = new Map(), P = plot(lake, frame, z, tx, ty, room, free)) {
  if (!P) return null; const { m, X, Y, pool, out, xOf, zOf, roomAt, goesOn } = P, [UP, RIM, FALL] = BASIN.RIM, WIDE = pool ? BASIN.POOL[1] : RIM, top = lake.level + (pool ? BASIN.POOL[0] : BASIN.LIP), far = WIDE + (UP + BASIN.LIP) / FALL / m, idx = [], hs = [];
  cells(P, (i, gx, gy) => {
    const d = out[i]; if ((!d && !pool) || d > far) return; const k = (gy - Y) * 256 + gx - X, h = H[k]; let to = Math.min(top - Math.max(0, d - WIDE) * m * FALL, h + UP); if (to <= h || (P.cut && goesOn(gx, gy))) return;
    if (room) { to = Math.min(to, h + Math.max(0, roomAt(gx, gy) - BASIN.KEEP[0]) * BASIN.KEEP[1]); if (to <= h) return; }
    if (held && held(xOf(gx + 0.5), zOf(gy + 0.5))) return;
    idx.push(k); hs.push(to);
  });
  return list(idx, hs);
}

// all of `lakes` (each with its level and box) in one tile: { idx, h }, or null. First the banks that hold them, the highest where
// two of them meet; then the beds and the slopes, the lowest
export function digTile(H, lakes, frame, z, tx, ty, room = null, held = null) {
  const at = new Map(), free = new Map(), plots = lakes.map((l) => plot(l, frame, z, tx, ty, room, free)); let G = H;
  lakes.forEach((l, i) => { const d = plots[i] && rimLake(H, l, frame, z, tx, ty, room, held, free, plots[i]); if (!d) return; if (G === H) G = H.slice(); d.idx.forEach((k, j) => { if (d.h[j] > G[k]) { G[k] = d.h[j]; at.set(k, G[k]); } }); });
  const low = new Map(); lakes.forEach((l, i) => { const d = plots[i] && digLake(G, l, frame, z, tx, ty, room, free, plots[i]); if (d) d.idx.forEach((k, j) => { const was = low.get(k); if (was === undefined || d.h[j] < was) low.set(k, d.h[j]); }); });
  for (const [k, h] of low) at.set(k, h);
  return at.size ? { idx: Uint32Array.from(at.keys()), h: Float32Array.from(at.values()) } : null;
}

// Vector tiles cut a lake into parts, one a tile. Which parts are one lake: those whose straight cuts lie on the same line and
// overlap. Gives every polygon the list of its lake's parts (p.parts, itself among them), and where it runs on into another one
// (p.cuts: [0 for x or 1 for z, where, from, to] each)
export function joinParts(polys) {
  const cuts = new Map(), up = polys.map((_, i) => i), root = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (const p of polys) p.cuts = [];
  polys.forEach((p, i) => {
    for (let k = 0; k < p.outer.length; k++) {
      const a = p.outer[k], b = p.outer[(k + 1) % p.outer.length];
      for (const ax of [0, 1]) if (Math.abs(a[ax] - b[ax]) < 0.02 && Math.abs(a[1 - ax] - b[1 - ax]) > 0.5) {
        const lo = Math.min(a[1 - ax], b[1 - ax]), hi = Math.max(a[1 - ax], b[1 - ax]), at = Math.round(a[ax] * 4);
        for (let n = at - 1; n <= at + 1; n++) for (const c of cuts.get(ax + '/' + n) || []) if (c.i !== i && Math.min(hi, c.hi) - Math.max(lo, c.lo) > 0.5) { up[root(i)] = root(c.i); for (const q of [p, polys[c.i]]) q.cuts.push([ax, a[ax], Math.max(lo, c.lo), Math.min(hi, c.hi)]); }
        const key = ax + '/' + at; if (!cuts.has(key)) cuts.set(key, []); cuts.get(key).push({ i, lo, hi });
      }
    }
  });
  const of = new Map(); polys.forEach((p, i) => { const r = root(i); if (!of.has(r)) of.set(r, []); of.get(r).push(p); p.parts = of.get(r); });
  return polys;
}

// Cells outside a lake (C: coverOfLake, near: reachOf it) that are low enough to be wet, and from where the water would run on out past
// SHORE.OUT: 1 each, and so are the cells on the shore beside them (there the map's own outline is where the water ends)
export function spillOf(C, near, low) {
  const { w, h, cover } = C, out = new Uint8Array(w * h), Q = []; let any = false;
  for (let k = 0; k < out.length; k++) if (!cover[k] && near[k] > SHORE.OUT - 1 && near[k] <= SHORE.OUT && low(k % w, Math.floor(k / w))) { out[k] = 1; Q.push(k); any = true; }
  const by = (k, f) => { const i = k % w, j = (k - i) / w; for (let b = Math.max(0, j - 1); b <= Math.min(h - 1, j + 1); b++) for (let a = Math.max(0, i - 1); a <= Math.min(w - 1, i + 1); a++) f(b * w + a, a, b); };
  while (Q.length) by(Q.pop(), (n, a, b) => { if (!out[n] && !cover[n] && near[n] <= SHORE.OUT && low(a, b)) { out[n] = 1; Q.push(n); } });
  if (any) for (let k = 0; k < out.length; k++) if (out[k] === 1) by(k, (n) => { if (cover[n] && cover[n] < 9 && !out[n]) out[n] = 2; });
  return out;
}

// The shallows: the height cells round (x, z) where a lake's water meets the ground, as triangles at the water's height, cut
// off where the land comes out of it (so the water ends there, not along the map's outline). Two numbers a corner: how deep it is
// there (m), and how fast the bottom falls round there (m a m). The ground is drawn from the same corners (src/grid.js), so both are right.
// Past DEEP the bottom does not show: there it is simply OPEN water, in long strips. All of a lake that lies in `box` ([x0, x1, z0, z1])
// is among them, so the map's own outline is not drawn there at all: it lies metres out over a beach, and the land, drawn a little
// further off than it is (SINK in src/world.js), did not hide it
export const SHORE = { R: 260, STEP: 60, DEEP: 1, OPEN: 5, OUT: 2.5, DAMP: 0.16, EDGE: [0.35, 6, 2.5] };   // m round the rider; m they ride before it is laid anew; depth it goes down to; pixels past the map's shore; m over the water that the land is damp; EDGE: where the map's outline is the shore the bottom falls so many m a m, looked for so many m off, and no triangle has a longer side than that (m)
// Gives { pos, deep, damp, box }; damp: the strip of wet land over it, draped on the ground, [x, y, z, how wet 0 .. 1] a corner
export function shoreCells(lakes, terrain, x, z, lift, R = SHORE.R) {
  const pos = [], deep = [], damp = [], S = SHORE, f = terrain.frame, Zm = terrain.z, m = 1 / terrain.pxPerM, [px, py] = terrain.toPx(x, z), n = Math.ceil(R / m), xs = (gx) => (pxToLon(gx, Zm) - f.lon0) * f.kx, zs = (gy) => -(pxToLat(gy, Zm) - f.lat0) * f.kz;
  const B = [Math.floor(px) - n, Math.floor(py) - n, Math.ceil(px) + n, Math.ceil(py) + n], box = [xs(B[0]), xs(B[2]), Math.min(zs(B[1]), zs(B[3])), Math.max(zs(B[1]), zs(B[3]))];
  const flat = (P, y) => { let A = 0; for (let k = 2; k < P.length; k++) A += (P[k - 1][0] - P[0][0]) * (P[k][1] - P[0][1]) - (P[k][0] - P[0][0]) * (P[k - 1][1] - P[0][1]); if (A > 0) P.reverse();   // (face up)
    for (let k = 2; k < P.length; k++) for (const p of [P[0], P[k - 1], P[k]]) { pos.push(p[0], y, p[1]); deep.push(S.OPEN, 0.02); } };
  const each = [];   // how many corners each lake has
  for (const l of lakes) {
    const from0 = pos.length; each.push([l, 0]);
    const pad = Math.ceil(SHORE.OUT), C = coverOfLake(l, f, Zm, B, pad); if (!C) continue;
    const near = reachOf(C.cover, C.w, C.h), W = C.w + 1, D = new Float32Array(W * (C.h + 1)).fill(NaN), y = l.level + lift;
    const at = (i, j) => { const k = j * W + i; if (D[k] !== D[k]) { const h = terrain.atPx(C.x0 + i, C.y0 + j); D[k] = h == null ? 99 : y - h; } return D[k]; };
    // (a corner's own, not a triangle's, so what goes by it has no seams)
    const rim = (i, j) => at(Math.min(C.w, Math.max(0, i)), Math.min(C.h, Math.max(0, j))), fall = (i, j) => Math.hypot(rim(i + 1, j) - rim(i - 1, j), rim(i, j + 1) - rim(i, j - 1)) / (2 * m);
    // Land past the shore that is lower than the water and falls on away from it stays dry: only what the land holds in is water
    const spill = spillOf(C, near, (i, j) => Math.max(at(i, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1)) > 0);
    // is the shore followed on all sides of a corner?
    const goesOn = (i, j) => { for (let b = j - 1; b <= j; b++) for (let a = i - 1; a <= i; a++) if (a < 0 || b < 0 || a >= C.w || b >= C.h || near[b * C.w + a] > SHORE.OUT || spill[b * C.w + a]) return 0; return 1; };
    for (let j = 0; j < C.h; j++) for (let i = 0, from = -1; i <= C.w; i++) {
      const o = j * C.w + i, on = i < C.w && near[o] <= SHORE.OUT && !spill[o], a = on ? at(i, j) : 0, b = on ? at(i + 1, j) : 0, c = on ? at(i, j + 1) : 0, d = on ? at(i + 1, j + 1) : 0;
      // (a strip a row; a hair wider than its row, or the ground would sparkle through where two of them meet)
      const open = on && Math.min(a, b, c, d) >= SHORE.DEEP && (C.cover[o] || Math.max(a, b, c, d) < 50); if (open) { if (from < 0) from = i; continue; }
      if (from >= 0) { const x0 = xs(C.x0 + from), x1 = xs(C.x0 + i), z0 = zs(C.y0 + j), z1 = zs(C.y0 + j + 1), e = Math.sign(z1 - z0) * 0.02; flat([[x0, z0 - e], [x0, z1 + e], [x1, z1 + e], [x1, z0 - e]], y); from = -1; }
      // where the water would run off, it ends as the map has it
      // (and it is as shallow there as anywhere by the land: it was open water up to its edge, a dark triangle beside the pale rest of a pond)
      if (i < C.w && spill[o] === 2) {
        const x0 = xs(C.x0 + i), x1 = xs(C.x0 + i + 1), z0 = zs(C.y0 + j), z1 = zs(C.y0 + j + 1), A = at(i, j), B_ = at(i + 1, j), C_ = at(i, j + 1), D_ = at(i + 1, j + 1), edge = outlineBy(l, x0, x1, z0, z1, S.EDGE[1]);
        const under = (px, pz) => { const u = (px - x0) / (x1 - x0), v = (pz - z0) / (z1 - z0); return u + v <= 1 ? A + (B_ - A) * u + (C_ - A) * v : D_ + (C_ - D_) * (1 - u) + (B_ - D_) * (1 - v); };
        const deepAt = (px, pz, h) => { let d = S.EDGE[1]; for (const e of edge) d = Math.min(d, Math.sqrt(segD2(px, pz, ...e))); const w = Math.max(0, Math.min(h, S.DEEP * 1.5, d * S.EDGE[0])); return [w, Math.max(0.02, w / Math.max(d, 0.05))]; };
        for (let t = 0; t < (l.tris || []).length; t += 6) {
          const P = within(l.tris, t, x0, x1, z0, z1); let area = 0; for (let k = 2; k < P.length; k++) area += (P[k - 1][0] - P[0][0]) * (P[k][1] - P[0][1]) - (P[k][0] - P[0][0]) * (P[k - 1][1] - P[0][1]); if (area > 0) P.reverse();
          for (let k = 2; k < P.length; k++) split([P[0], P[k - 1], P[k]], S.EDGE[2], (q) => { const W = over(q.map((c) => [c[0], c[1], under(c[0], c[1]), 0]), 0); for (let n = 2; n < W.length; n++) for (const c of [W[0], W[n - 1], W[n]]) { pos.push(c[0], y, c[1]); deep.push(...deepAt(c[0], c[1], c[2])); } });   // (and no water on land that lies over it: brown corners showed through the grass)
        }
      }
      if (!on || Math.max(a, b, c, d) <= -SHORE.DAMP || Math.min(a, b, c, d) >= SHORE.DEEP) continue;
      const fa = fall(i, j), fb = fall(i + 1, j), fc = fall(i, j + 1), fd = fall(i + 1, j + 1), x0 = xs(C.x0 + i), x1 = xs(C.x0 + i + 1), z0 = zs(C.y0 + j), z1 = zs(C.y0 + j + 1);
      const K = [[x0, z0, a, fa], [x1, z0, b, fb], [x0, z1, c, fc], [x1, z1, d, fd]], goes = [goesOn(i, j), goesOn(i + 1, j), goesOn(i, j + 1), goesOn(i + 1, j + 1)];
      for (const at3 of [[0, 2, 1], [1, 2, 3]]) {
        const T = at3.map((k) => K[k]);
        const P = over(T, 0); for (let k = 2; k < P.length; k++) for (const p of [P[0], P[k - 1], P[k]]) { pos.push(p[0], y, p[1]); deep.push(p[2], p[3]); }
        // (the land's side: turned over, what is under the water is what is cut off)
        // (and where it is not followed any further it has faded: it ended in a dark corner on the grass)
        const Q = over(over(T.map(([px, pz, v], k) => [px, pz, v, goes[at3[k]]]), -SHORE.DAMP).map((p) => [p[0], p[1], -p[2], p[3]]), 0); for (let k = 2; k < Q.length; k++) for (const p of [Q[0], Q[k - 1], Q[k]]) damp.push(p[0], y + p[2], p[1], (1 - p[2] / SHORE.DAMP) * p[3]);
      }
    }
    each[each.length - 1][1] = (pos.length - from0) / 3;
  }
  return { pos, deep, damp, box, each };
}
const segD2 = (px, pz, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz, t = l ? Math.min(1, Math.max(0, ((px - ax) * dx + (pz - az) * dz) / l)) : 0; return (px - ax - dx * t) ** 2 + (pz - az - dz * t) ** 2; };
// the stretches [ax, az, bx, bz] of a lake's outline within d m of the box; not the cuts of the map's own tiles, where the lake goes on
function outlineBy(l, x0, x1, z0, z1, d) {
  const out = [], lo = Math.min(z0, z1) - d, hi = Math.max(z0, z1) + d, cut = (a, b) => (l.cuts || []).some(([ax, at]) => Math.abs(a[ax] - at) < 0.05 && Math.abs(b[ax] - at) < 0.05);
  for (const r of [l.outer, ...(l.holes || [])]) for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; if (Math.max(a[0], b[0]) < x0 - d || Math.min(a[0], b[0]) > x1 + d || Math.max(a[1], b[1]) < lo || Math.min(a[1], b[1]) > hi || cut(a, b)) continue; out.push([a[0], a[1], b[0], b[1]]); }
  return out;
}
// a triangle cut in two at its longest side until none is longer than `most`
function split(T, most, put, n = 0) {
  let k = 0, l = 0; for (let i = 0; i < 3; i++) { const a = T[i], b = T[(i + 1) % 3], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (d > l) { l = d; k = i; } } if (l <= most || n > 9) { put(T); return; }
  const a = T[k], b = T[(k + 1) % 3], c = T[(k + 2) % 3], q = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; split([a, q, c], most, put, n + 1); split([q, b, c], most, put, n + 1);
}
// the part of triangle t of T (x, z, x, z ...) inside the box from (x0, z0) to (x1, z1), as [x, z] corners
function within(T, t, x0, x1, z0, z1) {
  const lo = Math.min(z0, z1), hi = Math.max(z0, z1), a = T[t], b = T[t + 1], c = T[t + 2], d = T[t + 3], e = T[t + 4], g = T[t + 5];
  if ((a < x0 && c < x0 && e < x0) || (a > x1 && c > x1 && e > x1) || (b < lo && d < lo && g < lo) || (b > hi && d > hi && g > hi)) return [];
  let P = [[a, b], [c, d], [e, g]];
  for (const [ax, at, s] of [[0, x0, 1], [0, x1, -1], [1, lo, 1], [1, hi, -1]]) {
    const Q = []; for (let k = 0; k < P.length; k++) { const p = P[k], q = P[(k + 1) % P.length], a = (p[ax] - at) * s, b = (q[ax] - at) * s; if (a >= 0) Q.push(p); if (a >= 0 !== b >= 0) { const u = a / (a - b); Q.push([p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u]); } }
    if (Q.length < 3) return []; P = Q;
  }
  return P;
}
// the part of a polygon of [x, z, v, w] where v is more than `min`
function over(T, min) {
  const P = []; for (let k = 0; k < T.length; k++) { const p = T[k], q = T[(k + 1) % T.length]; if (p[2] > min) P.push(p); if (p[2] > min !== q[2] > min) { const t = (p[2] - min) / (p[2] - q[2]); P.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, min, p[3] + (q[3] - p[3]) * t]); } }
  return P;
}
