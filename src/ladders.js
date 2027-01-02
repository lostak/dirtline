// Woodwork along a trail: the ladder bridges of the North Shore, planks on posts that wind through the woods above roots and wet
// ground, and what the map itself has built of wood (footbridges, boardwalks). Each is a deck along the trail's own curve, in lengths
// of a metre, with a ramp up to it at either end; src/bridges.js stands them in the world beside its creek bridges, and the bike rides
// on them as on those. A deck has edges: ride off one and you drop to the ground beside it.
// Which trails have ladders and where is worked out from the trail alone, so every rider has the same ones. Pure.
import { hashStr, rng } from './geo.js';
import { pointAt, polyLen } from './trails.js';
import { reach } from './drops.js';

export const LADDERS = {
  // the share of bike trails somebody built any on: on the coast that began it (British Columbia, Washington, Oregon), in other
  // wooded country; none where no big trees grow
  COAST: [42, 53, -129, -119.5], SHARE: { coast: 0.75, woods: 0.35 },
  UNSAID: 0.5, SMOOTH: /\b(road|flow|jumps?|\w*-?line|pump)\b/i,       // of trails nobody rated so many as of others; none on roads and jump lines
  FROM: 40, GAP: [420, 190], MOST: [3, 6], TRIES: 9,   // m from a trail's start; about so many m a ladder, at most so many (and on that coast); places tried for each
  FLAT: [8, 20], HIGH: [0.4, 0.95], // m long between its ramps; m high
  RAMP: [2.6, 5],                   // m long a ramp is: so much, and so many times its height more (steeper ones threw you into the air)
  HALF: [0.75, 0.7, 0.6, 0.5, 0.5], // m from its middle to its edge, by how hard the trail is
  STEP: 1, BEND: 6.5,                 // m: its lengths; the tightest bend it takes
  FREE: 5, APART: 3.5,              // m from anything else built on the trail; from another trail
  // the map's own: how high a boardwalk lies, the shortest and the longest, how far from straight a bridge may run and still be one span
  MAP: { HIGH: 0.3, MIN: 3, MAX: 260, STRAIGHT: 1.02, SPAN: 90, RAMP: 1.4 },
  SOFT: 3, CLEAR: 0.1,              // m the deck evens the ground out over; least it lies above it
  RAGGED: 0.12,                     // the ends of split boards stick out, up to this share of the half width
};
const L = LADDERS;

// the trail's own points from s0 to s1 (s past its ends: straight on), STEP apart: [{ x, z, dx, dz, s }], dx, dz the way along
export function lay(pts, s0, s1, len = polyLen(pts), step = L.STEP) {
  const n = Math.max(2, Math.ceil((s1 - s0) / step)), at = (s) => { const p = pointAt(pts, Math.max(0, Math.min(len, s))), d = s < 0 ? s : s > len ? s - len : 0; return { x: p.x + p.dx * d, z: p.z + p.dz * d }; };
  const out = []; for (let i = 0; i <= n; i++) { const s = s0 + ((s1 - s0) * i) / n; out.push(at(s)); }
  for (let i = 0, S = 0; i <= n; i++) { const a = out[Math.max(0, i - 1)], b = out[Math.min(n, i + 1)], q = Math.hypot(b.x - a.x, b.z - a.z) || 1; out[i].dx = (b.x - a.x) / q; out[i].dz = (b.z - a.z) / q; if (i) S += Math.hypot(out[i].x - out[i - 1].x, out[i].z - out[i - 1].z); out[i].s = S; }
  return out;
}
// how sharply a laid line bends at its worst: 1 / m
export const sharpest = (P) => { let k = 0; for (let i = 1; i + 1 < P.length; i++) { const a = P[i - 1], b = P[i], c = P[i + 1], u = Math.atan2(b.z - a.z, b.x - a.x), v = Math.atan2(c.z - b.z, c.x - b.x); let d = Math.abs(v - u); if (d > Math.PI) d = 2 * Math.PI - d; k = Math.max(k, d / (Math.hypot(c.x - a.x, c.z - a.z) / 2 || 1)); } return k; };
// a deck along such a line, in the shape src/bridges.js keeps its bridges in: its box, its middle, its length
export function deckAlong(path, o) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const p of path) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
  return { path, x0, x1, z0, z1, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, L: path[path.length - 1].s, river: false, ...o };
}
// the share of its full height a deck L m long has s m from its start
export function rise(s, len, ramp) { const t = Math.max(0, Math.min(1, Math.min(s, len - s) / ramp)); return t * t * (3 - 2 * t); }

// which share of a park's trails have any: lat, lon where it is, region: src/woods.js regionAt's
export const shareAt = (lat, lon, treeless = false) => (treeless ? 0 : lat > L.COAST[0] && lat < L.COAST[1] && lon > L.COAST[2] && lon < L.COAST[3] ? L.SHARE.coast : L.SHARE.woods);

// The ladders of these trails. features: what else is built on them (src/trails.js FeatureIndex), index: the TrailIndex
export function planLadders(trails, features, index, share) {
  const out = [], coast = +(share >= L.SHARE.coast); if (!(share > 0)) return out;
  for (const t of trails) {
    if (t.kind !== 'mtb' || t.build || t.lane || t.len < 120) continue; const g = t.tags || {}, d = Math.max(0, Math.min(4, t.diff < 0 ? 1 : t.diff));
    if (wooden(g) || (g.highway && g.highway !== 'path') || L.SMOOTH.test(t.name || '')) continue;
    const r = rng(hashStr(`ladder/${t.id}`)); if (r() >= share * (t.diff < 0 ? L.UNSAID : 1)) continue;
    const half = L.HALF[d], high = L.HIGH[0] + (L.HIGH[1] - L.HIGH[0]) * Math.max(0.15, Math.min(1, d / 3)), n = Math.min(L.MOST[coast], 1 + Math.floor(t.len / L.GAP[coast] * r()));
    // each in its own share of the trail, somewhere there where it fits
    for (let k = 0; k < n; k++) {
      const h = L.HIGH[0] + (high - L.HIGH[0]) * r(), ramp = L.RAMP[0] + L.RAMP[1] * h, len = 2 * ramp + L.FLAT[0] + (L.FLAT[1] - L.FLAT[0]) * r(), a = L.FROM + (t.len - 1.5 * L.FROM) * k / n, room = (t.len - 1.5 * L.FROM) / n - len - 2 * L.FREE; if (room < 0) continue;
      for (let j = 0, u = r(); j < L.TRIES; j++) {
        const s = a + L.FREE + room * ((u + j / L.TRIES) % 1), e = s + len, path = lay(t.pts, s, e, t.len); let ok = sharpest(path) < 1 / L.BEND;
        // nothing else built within reach, and no other trail across it
        if (ok && features) for (let q = s - L.FREE; q <= e + L.FREE && ok; q += 1.5) { const p = pointAt(t.pts, q); if (features.at(p.x, p.z).some((f) => Math.hypot(f.x - p.x, f.z - p.z) < reach(f) + (f.kind === 'berm' ? f.halfW : 0) + 1)) ok = false; }
        if (ok && index) for (const p of path) if (index.nearest(p.x, p.z, L.APART, (o) => o !== t && o.kind !== 'run')) { ok = false; break; }
        if (ok) { out.push(deckAlong(path, { hw: half, high: h, ramp, trail: t.name || null, id: t.id, ladder: true, ragged: L.RAGGED })); break; }
      }
    }
  }
  return out;
}

// What the map says is built of wood or spans something: ways tagged as bridges, and ways of planks
export const wooden = (tags) => (tags.bridge && tags.bridge !== 'no' ? (tags.bridge === 'boardwalk' ? 'boardwalk' : 'bridge') : tags.surface === 'wood' || tags.surface === 'boardwalk' ? 'boardwalk' : null);
// over(t, trails, hw): the deck of a bridge with another trail under it (src/overpass.js overDeck), if that is wanted
export function planMapped(trails, over = null) {
  const out = [], M = L.MAP, SKIP = new Set(['run', 'aerialway', 'lift']);
  for (const t of trails) {
    const kind = t.tags && !SKIP.has(t.kind) && wooden(t.tags); if (!kind || !t.pts || t.pts.length < 2 || t.len < M.MIN || t.len > M.MAX) continue;
    const a = t.pts[0], b = t.pts[t.pts.length - 1], chord = Math.hypot(b.x - a.x, b.z - a.z), hw = (t.width || 1.3) / 2 + 0.35;
    if (chord < 1) continue;
    if (over && kind === 'bridge') { const b = over(t, trails, hw); if (b) out.push(b); if (b !== undefined) continue; }
    if (kind === 'bridge' && t.len < M.SPAN && t.len / chord < M.STRAIGHT) out.push({ x0: a.x, z0: a.z, x1: b.x, z1: b.z, L: chord, hw, cx: (a.x + b.x) / 2, cz: (a.z + b.z) / 2, creek: 0, river: t.len > 12, trail: t.name || null, mapped: true });
    else out.push(deckAlong(lay(t.pts, -M.RAMP, t.len + M.RAMP, t.len), { hw, high: M.HIGH, ramp: M.RAMP, trail: t.name || null, mapped: true, rails: kind === 'bridge' }));
  }
  return out;
}

// How high its boards lie at each of its points: over the ground evened out (base: the trail's), as high as it is built, down into the
// trail at either end (sink m under it, so that the two don't flicker through each other). false while that ground isn't in
export function resolveDeck(b, base, sink = 0.06) {
  const P = b.path, n = P.length, top = new Float64Array(n), mid = new Float64Array(n), w = Math.max(1, Math.round(L.SOFT / (b.L / (n - 1))));
  for (let i = 0; i < n; i++) { const p = P[i]; let m = -Infinity; for (const s of [-1, 0, 1]) { const y = base(p.x - p.dz * b.hw * s, p.z + p.dx * b.hw * s); if (y == null) return false; m = Math.max(m, y); if (!s) mid[i] = y; } top[i] = m; }
  // the highest within half that reach, then the mean over it: a deck runs straight over dips, and never into a bump
  const hull = top.map((_, i) => { let m = -Infinity; for (let k = Math.max(0, i - (w >> 1)); k <= Math.min(n - 1, i + (w >> 1)); k++) m = Math.max(m, top[k]); return m; });
  const y = b.y = new Float64Array(n), up = b.up = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0, c = 0; for (let k = -w; k <= w; k++) { const j = i + k, q = w + 1 - Math.abs(k); s += q * (j < 0 ? hull[0] + (hull[0] - hull[Math.min(n - 1, -j)]) : j >= n ? hull[n - 1] + (hull[n - 1] - hull[Math.max(0, 2 * n - 2 - j)]) : hull[j]); c += q; }
    const k = rise(P[i].s, b.L, b.ramp), even = Math.max(s / c, top[i]), near = rise(P[i].s, b.L, Math.min(b.ramp, 1.5));
    y[i] = mid[i] + (even - mid[i]) * near + b.high * k - sink * (1 - near);
  }
  // (one over a dip spans it straight from end to end)
  if (b.span) { const at = (s) => Math.max(0, Math.min(n - 1, Math.round(s / b.L * (n - 1)))), i0 = at(b.span[0]), i1 = at(b.span[1]), a = y[i0], c = y[i1]; for (let i = i0 + 1; i < i1; i++) y[i] = Math.max(y[i], a + (c - a) * (P[i].s - P[i0].s) / (P[i1].s - P[i0].s)); }
  for (let i = 0; i < n; i++) up[i] = (y[Math.min(n - 1, i + 1)] - y[Math.max(0, i - 1)]) / (P[Math.min(n - 1, i + 1)].s - P[Math.max(0, i - 1)].s);
  b.ya = y[0]; b.yb = y[n - 1]; b.arch = 0; return true;
}
// (x, z) on the length i .. i + 1 of a deck: how far along it (0 .. 1, a little more: the lengths meet at an angle) and across, m
export function onLength(b, i, x, z, out) {
  const p = b.path[i], q = b.path[i + 1], ex = q.x - p.x, ez = q.z - p.z, l2 = ex * ex + ez * ez, l = Math.sqrt(l2), dx = x - p.x, dz = z - p.z;
  out.t = (dx * ex + dz * ez) / l2; out.s = (dz * ex - dx * ez) / l; return out;
}

// Over a ladder from one end to the other, without a wheel off it: whoever does that hears about it. step() after every step of the
// ride: here is where the rider is on one (Bridges.ladderAt) or null -> { b, len, time } once, at the far end
export class Crossing {
  constructor() { this.on = null; this.over = null; }   // on: the one being ridden, from which end (from), how far (s), how long (t)
  step(here, crashed, dt) {
    const C = CROSSING, o = this.on; if (crashed) { this.on = null; this.over = here && here.b; return null; }
    if (!here) { this.over = null; if (!o) return null; this.on = null; const from = o.from ? 1 - o.s / o.b.L : o.s / o.b.L; return from > 1 - C.END / o.b.L ? { b: o.b, len: o.b.L, time: o.t } : null; }
    if (o && o.b === here.b) { o.s = here.s; o.t += dt; return null; }
    if (this.over === here.b) return null; this.over = here.b;   // (on it from the side, or after a fall: not from its end)
    this.on = here.s < C.END ? { b: here.b, from: 0, s: here.s, t: 0 } : here.s > here.b.L - C.END ? { b: here.b, from: 1, s: here.s, t: 0 } : null; return null;
  }
}
export const CROSSING = { END: 1.5 };   // m from its end that count as the end of it
