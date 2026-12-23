// Level of detail helpers. Pure (no DOM, no three.js), so they can be tested.

// Thin a trail's samples for its ground ribbon: keep a point where the line bends (turn > maxTurn rad since the
// last kept point), where the ground under it stops being straight (height off the chord > maxRise m), and at
// least every maxStep metres (the terrain is ~6 m per height sample, so a ribbon vertex every few metres still
// hugs it). Always keeps the first and the last point. pts: [{x, z, s?}], height(x, z) -> m.
// side: also check the ground that far either side of the line (a ribbon's shoulders), in metres.
export function thinRun(pts, height, { maxStep = 4.5, maxTurn = 0.06, maxRise = 0.05, side = 0 } = {}) {
  if (pts.length <= 2) return pts.slice();
  const out = [pts[0]];
  let k = 0;                                   // index of the last kept point
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[k], p = pts[i], n = pts[i + 1];
    const d = Math.hypot(n.x - a.x, n.z - a.z);
    let keep = d > maxStep + 1e-9;
    if (!keep) {
      const h1 = Math.atan2(p.x - a.x, p.z - a.z), h2 = Math.atan2(n.x - p.x, n.z - p.z);
      keep = Math.abs(Math.atan2(Math.sin(h2 - h1), Math.cos(h2 - h1))) > maxTurn;
    }
    if (!keep && height) {
      // would skipping p (chord a → n) leave any skipped point's ground off the straight line? (on the line,
      // and `side` metres either side of it)
      const px = d ? -(n.z - a.z) / d : 0, pz = d ? (n.x - a.x) / d : 0;
      for (const o of side ? [0, -side, side] : [0]) {
        const ox = px * o, oz = pz * o, ha = height(a.x + ox, a.z + oz), hn = height(n.x + ox, n.z + oz);
        for (let j = k + 1; j <= i && !keep; j++) {
          const q = pts[j], t = Math.hypot(q.x - a.x, q.z - a.z) / (d || 1);
          keep = Math.abs(height(q.x + ox, q.z + oz) - (ha + (hn - ha) * t)) > maxRise;
        }
        if (keep) break;
      }
    }
    if (keep) { out.push(p); k = i; }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

// Thin a sampled 1D profile: indices 0..n-1 of samples at positions a(i) with heights h(i). Keeps a sample where
// skipping it would leave any skipped sample more than tol metres off the straight line between kept ones, and
// at least every maxStep metres; always keeps both ends. Returns the kept indices in order.
export function thinProfile(n, a, h, { tol = 0.015, maxStep = 1.2 } = {}) {
  if (n <= 2) return Array.from({ length: n }, (_, i) => i);
  const out = [0];
  let k = 0;
  for (let i = 1; i < n - 1; i++) {
    const nx = i + 1, a0 = a(k), a1 = a(nx), h0 = h(k), h1 = h(nx);
    let keep = a1 - a0 > maxStep + 1e-9;
    for (let j = k + 1; j <= i && !keep; j++) keep = Math.abs(h(j) - (h0 + ((h1 - h0) * (a(j) - a0)) / (a1 - a0))) > tol;
    if (keep) { out.push(i); k = i; }
  }
  out.push(n - 1);
  return out;
}

// ---- dressing (trail ribbons, jumps and berms) in chunks with a near and a far version ----
// Each terrain tile (~1.6 km) is split DRESS.chunks x DRESS.chunks ways; a chunk shows its full mesh within
// DRESS.near metres of the rider and a light one beyond. Far ribbons are 3 vertices across instead of 5 and
// thin to 14 m steps; far features have fewer rows and columns. Both stay within a few cm of the true shape.
export const DRESS = {
  chunks: 2,
  near: 350,
  ribbonNear: { maxStep: 4.5, maxTurn: 0.06, maxRise: 0.05 },
  ribbonFar: { maxStep: 14, maxTurn: 0.2, maxRise: 0.15 },
};
// metres from (x, z) to the rectangle b = [x0, x1, z0, z1] (0 inside)
export function rectDist(b, x, z) {
  const dx = Math.max(b[0] - x, 0, x - b[1]), dz = Math.max(b[2] - z, 0, z - b[3]);
  return Math.hypot(dx, dz);
}
// the chunk rectangles of a tile's rectangle, row by row
export function chunkRects(b, n = DRESS.chunks) {
  const out = [], [x0, x1, z0, z1] = b;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++)
    out.push([x0 + ((x1 - x0) * i) / n, x0 + ((x1 - x0) * (i + 1)) / n, z0 + ((z1 - z0) * j) / n, z0 + ((z1 - z0) * (j + 1)) / n]);
  return out;
}
// A feature's mesh grid: na x nb vertices (row-major, rows = j), plan positions and heights above the ground.
// Jumps and rollers: a straight grid along the feature, columns kept only where the profile bends.
// Berms: a polar grid that follows the corner's arc, so every vertex sits on the banked wall itself.
// ls, as: where on the feature a vertex is, for the paint (src/world.js jumpMaterial). ls: across, 0 on the line, 1 at the
// edge of the ridden part, more on the shovelled side (a berm's low side is ridden all the way in: never past -0.5);
// as: metres along.
// profile(f, a) and height(f, x, z) are trails.js's featureProfile and featureHeight.
export function featureGrid(f, far, profile, height) {
  const xs = [], zs = [], hs = [], ls = [], as = [];
  // rows across, always through the shape's kinks (the wall's crest, the deck's edges), denser where it curves
  const span = (a, b, n) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / n);
  let na, rows;
  if (f.kind === 'berm') {
    const arc = f.len / 2 / f.R, n0 = Math.max(4, Math.ceil(f.len / (far ? 2 : 0.8)));
    rows = [...span(-f.w, f.w, far ? 2 : 6), ...span(f.w, f.w + 1.5, far ? 2 : 4), f.w + 1.5];
    na = n0 + 1;
    for (const b of rows) {
      const r = f.R + b;
      for (let i = 0; i < na; i++) {
        const th = f.a0 - arc + (2 * arc * i) / n0;
        const x = f.cx + Math.cos(th) * r, z = f.cz + Math.sin(th) * r;
        xs.push(x); zs.push(z); hs.push(height(f, x, z)); ls.push(b < 0 ? (b / f.w) * 0.5 : b / f.w); as.push((th - f.a0) * f.R);
      }
    }
    return { na, nb: rows.length, xs, zs, hs, ls, as };
  }
  // jumps and rollers: flat across the top, a smoothstep shoulder 1.6 m wide either side
  const A = f.len / 2 + 0.5, B = f.halfW + 1.6, sh = far ? 3 : 8, half = f.len / 2;
  rows = [...span(-B, -f.halfW, sh), ...(far ? [-f.halfW] : span(-f.halfW, f.halfW, 2)), ...span(f.halfW, B, sh), B];
  if (far) rows.splice(sh + 1, 0, 0);
  // columns every ≤ 0.4 m and on every break in the profile (a tabletop's lip and deck ends), then thinned
  const brk = [-A, -half, ...(f.kind === 'table' ? [-half + f.ramp, half - f.ramp] : []), half, A], pa = [];
  for (let k = 0; k < brk.length - 1; k++) { const n = Math.max(1, Math.ceil((brk[k + 1] - brk[k]) / 0.4 - 1e-9)); pa.push(...span(brk[k], brk[k + 1], n)); }
  pa.push(A);
  const at = (i) => pa[i];
  const cols = thinProfile(pa.length, at, (i) => profile(f, at(i)) || 0, far ? { tol: 0.08, maxStep: 3 } : { tol: 0.015, maxStep: 1.2 });
  na = cols.length;
  for (const bb of rows) for (const ci of cols) {
    const a = at(ci);
    const x = f.x + f.dx * a - f.dz * bb, z = f.z + f.dz * a + f.dx * bb;
    xs.push(x); zs.push(z); hs.push(height(f, x, z)); ls.push(bb / f.halfW); as.push(a);
  }
  return { na, nb: rows.length, xs, zs, hs, ls, as };
}
// The land under a hole (the coarse land beneath the detailed tiles) is cut out triangle by triangle where it lies
// wholly inside: its shader only discards what's left along the rim. Pixels thrown away after shading still cost
// their shading, and under a rider that was most of the screen. Partitions the index in place (kept ones first) and
// draws only those; run again whenever the hole moves. hole: { x, y, z, w } = x0, z0, x1, z1. Returns triangles kept.
export function cutHole(geo, hole) {
  const ix = geo.index, I = ix.array, P = geo.attributes.position.array, n = ix.count;
  const { x: x0, y: z0, z: x1, w: z1 } = hole, inside = (v) => { const x = P[v * 3], z = P[v * 3 + 2]; return x > x0 && x < x1 && z > z0 && z < z1; };
  let k = 0, moved = false;
  if (x0 < x1) {
    for (let i = 0; i < n; i += 3) {
      const a = I[i], b = I[i + 1], c = I[i + 2];
      if (inside(a) && inside(b) && inside(c)) continue;
      if (i !== k) { I[i] = I[k]; I[i + 1] = I[k + 1]; I[i + 2] = I[k + 2]; I[k] = a; I[k + 1] = b; I[k + 2] = c; moved = true; }
      k += 3;
    }
  } else k = n;
  if (moved) ix.needsUpdate = true;
  geo.setDrawRange(0, k);
  return k / 3;
}
// triangle indices for a featureGrid, offset by base; cells flat at all four corners stay under the ground
export function featureCells(g, base, out = []) {
  const { na, nb, hs } = g;
  for (let j = 0; j < nb - 1; j++) for (let i = 0; i < na - 1; i++) {
    const o = j * na + i;
    if (hs[o] < 0.02 && hs[o + 1] < 0.02 && hs[o + na] < 0.02 && hs[o + na + 1] < 0.02) continue;
    const a = base + o, b = a + 1, c = a + na, d = c + 1; out.push(a, c, b, b, c, d);
  }
  return out;
}
