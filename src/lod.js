// Level of detail helpers. Pure (no DOM, no three.js), so they can be tested.

// Thin a trail's samples for its ground ribbon: keep a point where the line bends (turn > maxTurn rad since the
// last kept point), where the ground under it stops being straight (height off the chord > maxRise m), and at
// least every maxStep metres (the terrain is ~6 m per height sample, so a ribbon vertex every few metres still
// hugs it). Always keeps the first and the last point. pts: [{x, z, s?}], height(x, z) -> m.
// side: also check the ground that far either side of the line (a ribbon's shoulders), in metres.
import { spotOn } from './hips.js';
export function thinRun(pts, height, opt) { const job = thinning(pts, height, opt); let s; while (!(s = job.next()).done); return s.value; }
// the same a point at a time, for whoever has a frame to keep (src/world.js dressing)
export function* thinning(pts, height, { maxStep = 4.5, maxTurn = 0.06, maxRise = 0.05, side = 0 } = {}) {
  if (pts.length <= 2) return pts.slice();
  const out = [pts[0]], line = new Float64Array(pts.length).fill(NaN), on = (j) => (line[j] === line[j] ? line[j] : (line[j] = height(pts[j].x, pts[j].z)));   // (heights on the line itself are asked for over and over)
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
        const ox = px * o, oz = pz * o, ha = o ? height(a.x + ox, a.z + oz) : on(k), hn = o ? height(n.x + ox, n.z + oz) : on(i + 1);
        for (let j = k + 1; j <= i && !keep; j++) {
          const q = pts[j], t = Math.hypot(q.x - a.x, q.z - a.z) / (d || 1);
          keep = Math.abs((o ? height(q.x + ox, q.z + oz) : on(j)) - (ha + (hn - ha) * t)) > maxRise;
        }
        if (keep) break;
      }
    }
    if (keep) { out.push(p); k = i; }
    yield;
  }
  out.push(pts[pts.length - 1]);
  return out;
}

// a thinned line with rows of its samples S put back where a stretch [{ a, b }] begins, rises and ends, so that what is laid on between them stays there
export function withRows(line, S, Z, step = 2.5) {
  const a = line[0].s, b = line[line.length - 1].s; if (!(b > a)) return line; const has = new Set(line), add = [];
  for (const z of Z) { if (z.b < a || z.a > b) continue; let last = -1e9; for (const p of S) { if (p.s < z.a - 1.6 || p.s > z.b + 1.6 || p.s <= a || p.s >= b) continue; if (p.s - last < step && p.s < z.b - 1.6 && p.s > z.a + 1.6) continue; last = p.s; if (!has.has(p)) { has.add(p); add.push(p); } } }
  return add.length ? [...line, ...add].sort((p, q) => p.s - q.s) : line;
}
// A trail's ribbon gives way to a jump between two heights (`rib`, m) of its built dirt. With points metres apart that fade reached
// back over the flat run-up, and grass showed through the dirt there: so a point is put in where the fade begins and where
// it is done, on either side of a jump. line: [{ x, z, s? }], built(x, z) -> metres of built dirt; step: m between looks.
export function atFeet(line, built, [from, to], step = 0.4) {
  const zone = (h) => (h <= from ? 0 : h < to ? 1 : 2), out = line.slice(0, 1);
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], L = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(L / step)), S = a.s !== undefined && b.s !== undefined;
    const at = (t) => built(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t), put = (t) => { const q = out[out.length - 1], x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t; if (Math.hypot(x - q.x, z - q.z) > 0.03 && Math.hypot(x - b.x, z - b.z) > 0.03) out.push(S ? { x, z, s: a.s + (b.s - a.s) * t } : { x, z }); };
    let t0 = 0, z0 = zone(at(0));
    for (let k = 1; k <= n; k++) {
      const t1 = k / n, z1 = zone(at(t1));
      // from the ground up (or down again): the edge of each zone passed on the way, to a few cm
      const edges = z0 === z1 ? [] : z0 < z1 ? [0, 1].filter((e) => e >= z0 && e < z1) : [1, 0].filter((e) => e >= z1 && e < z0);
      for (const e of edges) { let lo = t0, hi = t1; for (let q = 0; q < 6; q++) { const m = (lo + hi) / 2; if ((zone(at(m)) > e) === (z1 > z0)) hi = m; else lo = m; } put(z1 > z0 ? (e ? hi : lo) : (e ? lo : hi)); }
      t0 = t1; z0 = z1;
    }
    out.push(b);
  }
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
  first: 200,   // m each way round the start that are dressed behind the loading screen, as one piece; the chunks follow (src/world.js lodDress)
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
    rows = [...span(-(f.low ?? f.w), f.w, far ? 2 : f.wall ? 12 : 6), ...span(f.w, f.w + 1.5, far ? 2 : 4), f.w + 1.5];
    na = n0 + 1;
    for (const b of rows) {
      const r = f.R + b;
      for (let i = 0; i < na; i++) {
        const th = f.a0 - arc + (2 * arc * i) / n0;
        const x = f.cx + Math.cos(th) * r, z = f.cz + Math.sin(th) * r;
        xs.push(x); zs.push(z); hs.push(height(f, x, z)); ls.push(b < 0 ? (b / (f.low ?? f.w)) * 0.5 : b / f.w); as.push((th - f.a0) * f.R);
      }
    }
    return { na, nb: rows.length, xs, zs, hs, ls, as, under: true };
  }
  // jumps and rollers: flat across the top, a smoothstep shoulder 1.6 m wide either side
  const A = f.len / 2 + 0.5, B = f.halfW + 1.6, sh = far ? 3 : 8, half = f.len / 2;
  rows = [...span(-B, -f.halfW, sh), ...(far ? [-f.halfW] : span(-f.halfW, f.halfW, 2)), ...span(f.halfW, B, sh), B];
  if (far) rows.splice(sh + 1, 0, 0);
  // columns every ≤ 0.4 m and on every break in the profile (a tabletop's lip and deck ends), then thinned
  const deck = half - (f.ramp || 0), brk = [-A, -half, ...(f.kind === 'drop' ? [f.run - half - 0.35, f.run - half] : f.gap ? [-deck, 0.3 - deck, 0, deck - 0.3, deck] : f.ex !== undefined ? [-deck, 0, deck] : f.kind === 'table' ? [-deck, half - (f.land || f.ramp)] : []), half, A], pa = [];   // (0.3: GAP.LIP)
  for (let k = 0; k < brk.length - 1; k++) { const n = Math.max(1, Math.ceil((brk[k + 1] - brk[k]) / (f.kind === 'drop' && k === 3 ? 0.12 : f.gap && Math.abs(brk[k] + brk[k + 1]) < deck * 2 ? 0.2 : 0.4) - 1e-9)); pa.push(...span(brk[k], brk[k + 1], n)); }
  pa.push(A);
  const at = (i) => pa[i];
  const cols = thinProfile(pa.length, at, (i) => profile(f, at(i)) || 0, far ? { tol: 0.08, maxStep: 3 } : { tol: 0.015, maxStep: 1.2 });
  // (a hip bends in its middle: src/hips.js. Level as it is there, the row across it stays)
  const mid = f.ex !== undefined ? pa.indexOf(0) : -1; if (mid >= 0 && !cols.includes(mid)) { cols.push(mid); cols.sort((p, q) => p - q); }
  na = cols.length;
  for (const bb of rows) for (const ci of cols) {
    const a = at(ci);
    const [x, z] = spotOn(f, a, bb);
    xs.push(x); zs.push(z); hs.push(height(f, x, z)); ls.push(bb / f.halfW); as.push(a);
  }
  return { na, nb: rows.length, xs, zs, hs, ls, as, mid: cols.indexOf(mid) };
}
// The rows and columns of a full grid that say the same from further off (within COARSE.tol metres): no corners of its own, only fewer of
// the grid's, so one mesh can show each of its jumps either way (src/world.js featDetail).
export const COARSE = { tol: 0.06, maxStep: 2.4, BERM: 1.7, BANK: 0.05 };
export function coarsePick(g) {
  const { na, nb, hs, ls, as, under } = g; let top = 0; for (let k = 0; k < hs.length; k++) if (hs[k] > hs[top]) top = k;
  // along its highest row, across at its highest column
  const mid = Math.floor(top / na), rows = thinProfile(nb, (j) => ls[j * na], (j) => hs[j * na + top % na], { tol: COARSE.BANK, maxStep: 99 });
  const cols = thinProfile(na, (i) => as[mid * na + i], (i) => hs[mid * na + i], { tol: COARSE.tol, maxStep: under ? COARSE.BERM : COARSE.maxStep }); if (g.mid > 0 && !cols.includes(g.mid)) { cols.push(g.mid); cols.sort((p, q) => p - q); }
  return { rows, cols };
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
// triangle indices for a featureGrid, offset by base; cells flat at all four corners stay under the ground. hid(k): is its
// corner k under planks (src/woodjump.js)? A cell with all four there is left out
// pick: { rows, cols } to go by some of the grid's rows and columns only (coarsePick)
export function featureCells(g, base, out = [], hid = null, pick = null) {
  const { na, nb, hs, under } = g, R = pick && pick.rows, C = pick && pick.cols, J = R ? R.length : nb, I = C ? C.length : na;
  for (let j = 0; j < J - 1; j++) for (let i = 0; i < I - 1; i++) {
    const j0 = (R ? R[j] : j) * na, j1 = (R ? R[j + 1] : j + 1) * na, i0 = C ? C[i] : i, i1 = C ? C[i + 1] : i + 1, p = j0 + i0, q = j0 + i1, s = j1 + i0, t = j1 + i1;
    if (hs[p] < 0.02 && hs[q] < 0.02 && hs[s] < 0.02 && hs[t] < 0.02) continue;
    if (hid && hid(p) && hid(q) && hid(s) && hid(t)) continue;
    const a = base + p, b = base + q, c = base + s, d = base + t; if (under) out.push(a, b, c, b, d, c); else out.push(a, c, b, b, c, d);
  }
  return out;
}
