// Log rides: a big tree that came down beside the trail, its top hewn flat, with a ramp of split boards up to it at either end. A harder line
// you choose: the trail itself goes on beside it. Each is a deck like a ladder bridge (src/ladders.js), only that it is a straight trunk and no wider
// than a tyre likes, so the bike is helped to stay on it. Where they lie is worked out from the trail alone, so every rider has the same ones; on
// ground too rough or too steep for one there is none. Pure; src/bridges.js stands them in the world.
import { hashStr, rng } from './geo.js';
import { pointAt } from './trails.js';
import { deckAlong, wooden, LADDERS } from './ladders.js';
import { reach } from './drops.js';

export const LOGS = {
  SHARE: 0.85, FROM: 50, EACH: 420, MOST: 5, TRIES: 16,   // of the trails that might have ladders; m from a trail's start; m of trail for each; at most; places tried
  LONG: [8, 13], HALF: 0.27, RAMP: 4.4,  // m: the trunk; from the middle of its flat top to the edge; each ramp
  R: [0.42, 0.34], SINK: 0.12,           // m: how thick it is (its radius) at its butt and at its thin end; how far it has sunk into the ground
  BESIDE: 0.35, OFF: 0.22, APART: 12,      // m between the trail's edge and the trunk; how far the trail may bend off beside it; m from a ladder, a see-saw or another
  // what the ground there may do: m the trunk may hang over it, be sunk into it; m across it; m its foot lies over or under the trail; 1/m a ramp may bend
  GROUND: { HANG: 0.16, BURY: 0.2, ACROSS: 0.34, BY: 0.4, BEND: 0.34 },
  GRIP: 1, ROLL: 0.014,
  // riding it: m beside its line and before its ends from which you are helped onto it; 1/s² with which its middle draws you
  CATCH: 0.62, LEAD: 5, HOLD: 15,
  TIP: [8, 34],                          // m before one that the hint comes
};
const K = LOGS, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), ease = (t) => { const v = clamp(t, 0, 1); return v * v * (3 - 2 * v); };
// how high the flat of a trunk so thick is over its middle
export const flatOf = (r) => Math.sqrt(r * r - K.HALF * K.HALF);
export const thickAt = (b, s) => { const t = clamp((s - b.ramp) / b.trunk, 0, 1), k = b.butt ? 1 - t : t; return K.R[0] + (K.R[1] - K.R[0]) * k; };   // (b.butt: its thick end is the far one)
// how high its top is there over the ground it lies on
const tall = (b, s) => { const r = thickAt(b, s); return r + flatOf(r) - K.SINK; };

// One that begins s m along the trail, beside it on that side (-1, 1), or null: the trail doesn't run straight enough there
export function logOn(t, s, trunk, side, butt) {
  const L = trunk + 2 * K.RAMP, a = pointAt(t.pts, s), b = pointAt(t.pts, s + L), l = Math.hypot(b.x - a.x, b.z - a.z); if (l < L * 0.985) return null;
  const dx = (b.x - a.x) / l, dz = (b.z - a.z) / l, off = ((t.width || 1.3) / 2 + K.BESIDE + K.R[0]) * side, bends = []; let mx = 0;
  for (let q = 0; q <= L; q += 1) { const p = pointAt(t.pts, s + q), w = (p.z - a.z) * dx - (p.x - a.x) * dz; bends.push(w); mx += w; } mx /= bends.length; if (bends.some((w) => Math.abs(w - mx) > K.OFF)) return null;
  const ox = (a.x + b.x) / 2, oz = (a.z + b.z) / 2, at = (q) => ({ x: ox + dx * q - dz * (off + mx), z: oz + dz * q + dx * (off + mx), dx, dz, s: q + L / 2 }), m = Math.round(L / 0.55), path = []; for (let i = 0; i <= m; i++) path.push(at(-L / 2 + L * i / m));
  return deckAlong(path, { hw: K.HALF, high: 0.55, ramp: K.RAMP, trunk, butt, side, off: Math.abs(off), trail: t.name || null, id: t.id, ladder: true, log: true });
}
// The log rides of these trails. wood: the ladders and see-saws planned there, share: src/ladders.js shareAt
export function planLogs(trails, features, index, share, wood = []) {
  const out = []; if (!(share > 0)) return out;
  for (const t of trails) {
    if (t.kind !== 'mtb' || t.build || t.lane || t.len < 160 || t.diff === 0) continue; const g = t.tags || {};
    if (wooden(g) || (g.highway && g.highway !== 'path') || LADDERS.SMOOTH.test(t.name || '')) continue;
    const r = rng(hashStr(`log/${t.id}`)); if (r() >= share * K.SHARE * (t.diff < 0 ? LADDERS.UNSAID : 1)) continue;
    const n = clamp(Math.floor(t.len / K.EACH), 1, K.MOST), part = (t.len - 2 * K.FROM) / n, mine = wood.filter((b) => b.id === t.id);
    for (let k = 0; k < n; k++) {
      const trunk = K.LONG[0] + (K.LONG[1] - K.LONG[0]) * r(), L = trunk + 2 * K.RAMP, side = r() < 0.5 ? -1 : 1, butt = r() < 0.5, u = r(); if (part < L + 4) continue;
      for (let j = 0; j < K.TRIES; j++) {
        const s = K.FROM + part * k + (part - L) * ((u + j / K.TRIES) % 1), e = logOn(t, s, trunk, side, butt); if (!e) continue;
        const path = e.path, a = pointAt(t.pts, s), b = pointAt(t.pts, s + L), ox = (a.x + b.x) / 2, oz = (a.z + b.z) / 2; let ok = true;
        if (mine.some((o) => o.path.some((p) => Math.hypot(p.x - ox, p.z - oz) < L / 2 + K.APART))) continue;
        if (features) for (let q = -3; q <= L + 3 && ok; q += 1.5) { const p = pointAt(t.pts, s + q); if (features.at(p.x, p.z).some((f) => Math.hypot(f.x - p.x, f.z - p.z) < reach(f) + (f.kind === 'berm' ? f.halfW : 0) + 1)) ok = false; }
        if (!ok) continue;
        if (features && path.some((p) => features.height(p.x, p.z) > 0)) continue;
        if (index && path.some((p) => index.nearest(p.x, p.z, 2.6, (o) => o !== t && o.kind !== 'run'))) continue;
        out.push(e); mine.push(e); break;
      }
    }
  }
  return out;
}

// Laid on the ground there (base: the trail's): its top a straight line, each ramp from the ground up to it. false while that ground isn't in;
// b.none: nobody could have laid one there
export function resolveLog(b, base) {
  const P = b.path, n = P.length, G = K.GROUND, low = new Float64Array(n), high = new Float64Array(n), mid = new Float64Array(n), by = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const p = P[i]; let lo = Infinity, hi = -Infinity; for (const o of [-1, 0, 1]) { const y = base(p.x - p.dz * o * 0.35, p.z + p.dx * o * 0.35); if (y == null) return false; lo = Math.min(lo, y); hi = Math.max(hi, y); if (!o) mid[i] = y; }
    const y = base(p.x + p.dz * b.off * b.side, p.z - p.dx * b.off * b.side); if (y == null) return false; low[i] = lo; high[i] = hi; by[i] = y;
  }
  const s0 = b.ramp, s1 = b.L - b.ramp, on = (i) => P[i].s >= s0 - 1e-6 && P[i].s <= s1 + 1e-6, yAt = (s) => { let i = 0; while (i + 2 < n && P[i + 1].s < s) i++; const t = (s - P[i].s) / (P[i + 1].s - P[i].s); return mid[i] * (1 - t) + mid[i + 1] * t; };
  let ta = yAt(s0) + tall(b, s0), tb = yAt(s1) + tall(b, s1); const top = (s) => ta + (tb - ta) * (s - s0) / (s1 - s0);
  // where the ground rises between its ends it lies that much higher
  let up = 0; for (let i = 0; i < n; i++) if (on(i)) up = Math.max(up, mid[i] + tall(b, P[i].s) - G.BURY - top(P[i].s)); ta += up; tb += up;
  const y = b.y = new Float64Array(n), g = b.up = new Float64Array(n); let bad = false;
  for (let i = 0; i < n; i++) {
    const s = P[i].s, k = ease(Math.min(s, b.L - s) / b.ramp); y[i] = (mid[i] - 0.06) * (1 - k) + top(s) * k;
    if (high[i] - low[i] > G.ACROSS || Math.abs(by[i] - mid[i]) > G.BY || on(i) && (top(s) - tall(b, s) - mid[i] > G.HANG || high[i] > top(s) - 0.2)) bad = true;
  }
  for (let i = 0; i < n; i++) g[i] = (y[Math.min(n - 1, i + 1)] - y[Math.max(0, i - 1)]) / (P[Math.min(n - 1, i + 1)].s - P[Math.max(0, i - 1)].s);
  const d = b.L / (n - 1); for (let i = 1; i + 1 < n; i++) if (Math.abs(y[i - 1] - 2 * y[i] + y[i + 1]) / (d * d) > G.BEND) bad = true;
  b.none = bad; b.arch = 0; if (bad) { b.ya = null; return true; } b.ya = y[0]; b.yb = y[n - 1]; return true;
}

// where (x, z) is from its near end: [m along it, m across]
export const onLog = (b, x, z) => { const p = b.path[0], X = x - p.x, Z = z - p.z; return [X * p.dx + Z * p.dz, Z * p.dx - X * p.dz]; };
// How a log draws the bike to its middle at (x, z), 0 .. 1: all of it on the trunk, coming on over the last metres before a ramp and close to its line.
// -> { b, k, on (are the tyres on it?), c (m across), dir } or null
export function holdOf(b, x, z) {
  const [u, c] = onLog(b, x, z), a = Math.abs(c), out = Math.max(-u, u - b.L); if (a > K.CATCH || out > K.LEAD) return null;
  return { b, k: ease(1 - Math.max(0, out) / K.LEAD) * ease((K.CATCH - a) / (K.CATCH - b.hw)), on: out <= 0 && a <= b.hw, c, dir: { x: b.path[0].dx, z: b.path[0].dz } };
}
// the log ride you come to, along `dir` from p: { b, left } (left: on your left), or null (for the hint)
export function logAhead(logs, p, dir, [from, to] = K.TIP) {
  for (const b of logs) {
    if (b.ya == null) continue; const q = b.path[0], [u, c] = onLog(b, p.x, p.z), along = dir.x * q.dx + dir.z * q.dz, d = along > 0 ? -u : u - b.L;
    if (d > from && d < to && Math.abs(c) < 4 && Math.abs(along) > 0.8) return { b, left: c * along > 0 };
  }
  return null;
}
