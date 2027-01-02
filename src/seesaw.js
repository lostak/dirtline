// See-saws (teeter-totters): a plank on a pivot across a woodland trail, as on the North Shore. You ride up it, it tips under your weight once you
// are past the middle, and you roll down the other side. Each is a deck like a ladder bridge (src/ladders.js), only that its boards turn: the
// bike, a friend, whoever is on it weighs it down where they are, and every game works that out from where it sees them. Nothing is sent.
// Where they stand is worked out from the trail alone, so every rider has the same ones. Pure; src/bridges.js stands them in the world.
import { hashStr, rng } from './geo.js';
import { pointAt } from './trails.js';
import { lay, sharpest, deckAlong, wooden, LADDERS } from './ladders.js';
import { reach } from './drops.js';

export const SEESAW = {
  SHARE: 0.8, FROM: 60, EACH: 900, MOST: 2, TRIES: 14,   // of the trails that might have ladders; m from a trail's start; m of trail for each; at most; places tried
  LONG: 4.8, HALF: 0.42, HIGH: 0.62,   // m: the plank, from its middle to its edge, its pivot over the ground
  LIP: 0.04,                           // m its low end lies over the ground
  TILT: [0.1, 0.4], BURY: 0.03,        // rad it has to tip to either side (steeper ground has none); m of ground it may touch in between
  STRAIGHT: 1 / 30, RUN: 7, APART: 14, // 1 / m: how straight the trail runs there, and m before and after; m from a ladder
  // kg m² of the plank, kg of a rider and bike, N m with which it falls back to where it is ridden from, 1/s lost in the pivot, what is left of a knock
  INERTIA: 125, RIDER: 92, HOME: 130, DRAG: 0.55, KNOCK: 0.18, G: 9.81,
  NEAR: 13, AHEAD: 2, TOLD: 0.5,       // m, and s of their speed, from which it turns to who comes; rad/s from which its end is heard to hit the ground
  TIP: [5, 32],                        // m before one that the hint comes
};
const S = SEESAW, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// One s m along the trail: a straight plank, whatever little bend the trail has there
export function sawOn(t, s) {
  const a = pointAt(t.pts, s), b = pointAt(t.pts, s + S.LONG), l = Math.hypot(b.x - a.x, b.z - a.z) || 1, dx = (b.x - a.x) / l, dz = (b.z - a.z) / l, at = (q) => ({ x: (a.x + b.x) / 2 + dx * q, z: (a.z + b.z) / 2 + dz * q, dx, dz, s: q + S.LONG / 2 });
  return deckAlong([at(-S.LONG / 2), at(0), at(S.LONG / 2)], { hw: S.HALF, high: S.HIGH, ramp: 0.5, trail: t.name || null, id: t.id, ladder: true, saw: true });
}
// The see-saws of these trails; ladders: what src/ladders.js planned there, share: its shareAt
export function planSeesaws(trails, features, index, share, ladders = []) {
  const out = []; if (!(share > 0)) return out;
  for (const t of trails) {
    if (t.kind !== 'mtb' || t.build || t.lane || t.len < 200 || t.diff === 0) continue; const g = t.tags || {};   // (none on a beginners' trail)
    if (wooden(g) || (g.highway && g.highway !== 'path') || LADDERS.SMOOTH.test(t.name || '')) continue;
    const r = rng(hashStr(`seesaw/${t.id}`)); if (r() >= share * S.SHARE * (t.diff < 0 ? LADDERS.UNSAID : 1)) continue;
    const n = clamp(Math.floor(t.len / S.EACH), 1, S.MOST), part = (t.len - 2 * S.FROM) / n, mine = ladders.filter((b) => b.id === t.id);
    for (let k = 0; k < n; k++) for (let j = 0, u = r(); j < S.TRIES; j++) {
      const s = S.FROM + part * k + (part - S.LONG) * ((u + j / S.TRIES) % 1), e = s + S.LONG; if (sharpest(lay(t.pts, s - S.RUN, e + S.RUN, t.len)) > S.STRAIGHT) continue;
      let ok = true; const m = pointAt(t.pts, (s + e) / 2);
      if (mine.some((b) => b.path.some((p) => Math.hypot(p.x - m.x, p.z - m.z) < S.APART))) continue;
      if (features) for (let q = s - S.RUN; q <= e + S.RUN && ok; q += 1.5) { const p = pointAt(t.pts, q); if (features.at(p.x, p.z).some((f) => Math.hypot(f.x - p.x, f.z - p.z) < reach(f) + (f.kind === 'berm' ? f.halfW : 0) + 1)) ok = false; }
      if (ok && index) for (let q = s - 1; q <= e + 1 && ok; q += 1.5) { const p = pointAt(t.pts, q); if (index.nearest(p.x, p.z, LADDERS.APART, (o) => o !== t && o.kind !== 'run')) ok = false; }
      if (!ok) continue;
      out.push(sawOn(t, s)); break;
    }
  }
  return out;
}

// Set it down on the ground there (base: the trail's): its pivot, and how far it tips to either side: ends[0] with its near end down, ends[1] its far
// one. false while that ground isn't in; b.none: too steep or too rough there, and nobody has built one
export function resolveSaw(b, base) {
  const [A, M, B] = b.path, half = b.L / 2, under = []; for (let i = -4; i <= 4; i++) { const q = half * i / 4; let m = -Infinity; for (const o of [-1, 0, 1]) { const y = base(M.x + M.dx * q - M.dz * b.hw * o, M.z + M.dz * q + M.dx * b.hw * o); if (y == null) return false; m = Math.max(m, y); } under.push([q, m]); }
  const ya = under[0][1], yb = under[8][1], top = Math.max((ya + yb) / 2, under[4][1]) + b.high, ends = [Math.atan((top - ya - S.LIP) / half), -Math.atan((top - yb - S.LIP) / half)];
  b.none = ends.some((e) => Math.abs(e) < S.TILT[0] || Math.abs(e) > S.TILT[1] || under.some(([q, y]) => y > top + q * Math.tan(e) + S.BURY)) || !(ends[1] < 0 && ends[0] > 0);
  if (b.none) { b.ya = null; return true; }
  b.pivot = top; b.ends = ends; b.home = ya >= yb ? 0 : 1; b.y = new Float64Array(3); b.up = new Float64Array(3); b.rate = 0; b.arch = 0; turn(b, ends[b.home]); b.was = b.tilt; return true;
}
// its boards at this tilt (rad, + with its far end up)
export function turn(b, tilt) { b.tilt = tilt; const k = Math.tan(tilt); for (let i = 0; i < 3; i++) { b.y[i] = b.pivot + (b.path[i].s - b.L / 2) * k; b.up[i] = k; } b.ya = b.y[0]; b.yb = b.y[2]; }

// where (x, z) is from its pivot: [m along it, m across]
export const spotOf = (b, x, z) => { const p = b.path[1], X = x - p.x, Z = z - p.z; return [X * p.dx + Z * p.dz, Z * p.dx - X * p.dz]; };
// dt s on. riders: [{ x, z, vx, vz, air, y }]. exact: a replay: it lies as it did, under who rode over it (y: their height). -> the speed (rad/s) its end hit the ground with, or 0
export function stepSaw(b, riders, dt, exact = false) {
  b.was = b.tilt; let turnBy = 0, mass = S.INERTIA, on = false, comes = null, near = Infinity;
  for (const r of riders) {
    const [u, c] = spotOf(b, r.x, r.z), out = Math.abs(u) - b.L / 2, far = S.NEAR + S.AHEAD * Math.hypot(r.vx, r.vz); if (out > far || Math.abs(c) > far) continue;
    if (out <= 0 && Math.abs(c) <= b.hw) {
      if (exact && r.y != null) { if (Math.abs(u) < 0.5) return 0; const k = Math.atan((r.y - b.pivot) / u), t = clamp(k, b.ends[1], b.ends[0]); if (Math.abs(k - t) * Math.abs(u) > 0.15) continue; b.rate = 0; turn(b, t); return 0; }
      if (r.air) continue;
      on = true; turnBy -= S.RIDER * S.G * u * Math.cos(b.tilt); mass += S.RIDER * u * u; continue;
    }
    // somebody beside it or before it: it lies with its end down for who comes nearest, not for who has just left it
    const d = Math.hypot(Math.max(0, out), c), away = (r.vx * b.path[1].dx + r.vz * b.path[1].dz) * Math.sign(u); if (out > 0 && away < 0.5 && d < near) { near = d; comes = u < 0 ? 0 : 1; }
  }
  const [hi, lo] = b.ends, home = comes ?? b.home;
  if (!on) { if (!b.rate && b.tilt === b.ends[home]) return 0; turnBy += home === 0 ? S.HOME : -S.HOME; }
  b.rate += turnBy / mass * dt; b.rate *= Math.exp(-S.DRAG * dt); let t = b.tilt + b.rate * dt, hit = 0;
  if (t >= hi || t <= lo) { hit = Math.abs(b.rate); t = t >= hi ? hi : lo; b.rate = hit > 0.25 ? -b.rate * S.KNOCK : 0; }
  turn(b, t); return hit > S.TOLD ? hit : 0;
}
// the see-saw you are riding at, its near end `from` .. `to` m on, or null (for the hint)
export function sawAhead(saws, p, dir, [from, to]) {
  for (const b of saws) { if (b.ya == null) continue; const [u, c] = spotOf(b, p.x, p.z), q = b.path[1], along = dir.x * q.dx + dir.z * q.dz, d = Math.abs(u) - b.L / 2; if (d > from && d < to && Math.abs(c) < 3 && along * Math.sign(u) < -0.85) return b; }
  return null;
}
