// The map gives a trail as points some metres apart; joined by straight lines, every bend is a row of hard corners, seen in the
// edge of the dirt and felt at the bars. Here a curve runs through the same points (centripetal Catmull-Rom: no loops, no
// overshoot), and on across the joint where one way ends and the next begins. Pure module.
export const BEND = {
  ARM: 9,        // m either side of a point that bend with it: a long straight stays straight up to there
  LONG: 24,      // m: a stretch longer than this is straight in the middle
  STEP: 0.8,     // m between points of the curve at the least
  TURN: 0.2,     // rad the curve turns from one point to the next (about 11 degrees)
  STILL: 0.05,   // rad: a stretch that turns less at both its ends is a straight line
  SHARP: 0.6,    // rad: a corner sharper than this is cut a little,
  CUT: [1.1, 0.3],   // m along either side of it (at most this share of the side)
  JOINT: 0.05,   // m: ends this close are one point
  // a hairpin as a trail builder lays it: no tighter than a bike can turn. The map's own are corners, 1.5 m round and less
  ROUND: [2.6, 2.2, 1.8],   // m, its middle line's radius: the widest of these there is room for
  TIGHT: 2.1,    // m: a bend rounder than this is left as it is
  REACH: 8,      // m before and after it that bow out for it
  GRAIN: 0.6, TURNS: 260, GO: 0.9,   // m between the points it is worked out on, how often they are gone over, and how much of each step goes on into the next
  SHIFT: 1.9,    // m the line moves at the most
  ROOM: 1.7,     // m to any other line, where there were that many before
  KINDS: new Set(['mtb']),
};
const len = (a, b) => { const x = b.x - a.x, z = b.z - a.z; return Math.sqrt(x * x + z * z); };
const past = (p, q) => ({ x: 2 * p.x - q.x, z: 2 * p.z - q.z });   // beyond the end p of a line, as if it ran straight on
const along = (p, q, m) => { const k = m / len(p, q); return { x: p.x + (q.x - p.x) * k, z: p.z + (q.z - p.z) * k }; };
// how far the line turns at b (0: straight on)
export const turn = (a, b, c) => { const x = b.x - a.x, z = b.z - a.z, u = c.x - b.x, v = c.z - b.z; return Math.abs(Math.atan2(x * v - z * u, x * u + z * v)); };

// one stretch b..c of the curve through a, b, c, d: the n - 1 points between b and c go to out
function stretch(a, b, c, d, n, out) {
  const t1 = Math.sqrt(len(a, b)), t2 = t1 + Math.sqrt(len(b, c)), t3 = t2 + Math.sqrt(len(c, d));
  const mix = (p, q, s, e, t) => (p * (e - t) + q * (t - s)) / (e - s);
  const at = (k, t) => { const A = mix(a[k], b[k], 0, t1, t), B = mix(b[k], c[k], t1, t2, t), C = mix(c[k], d[k], t2, t3, t); return mix(mix(A, B, 0, t2, t), mix(B, C, t1, t3, t), t1, t2, t); };
  for (let i = 1; i < n; i++) { const t = t1 + (t2 - t1) * i / n; out.push({ x: at('x', t), z: at('z', t) }); }
}

// pts -> the curve through them. before, after: where the line comes from and goes on to, if it does
export function bend(pts, before = null, after = null) {
  const own = pts.filter((p, i) => !i || len(p, pts[i - 1]) > 0.02), m = own.length; if (m < 2 || (m < 3 && !before && !after)) return pts;
  // (no further along the neighbour than an arm, or a long one would pull the end about)
  const beyond = (p, q, o) => { const L = q ? len(p, q) : 0; return L < 0.02 ? past(p, o) : L > BEND.ARM ? along(p, q, BEND.ARM) : q; };
  const Q = []; let last = beyond(own[0], before, own[1]); const first = last, end = beyond(own[m - 1], after, own[m - 2]);
  for (let i = 0; i < m; i++) {
    const p = own[i], a = own[i - 1], b = own[i + 1];
    if (a) { const L = len(a, p); if (L > BEND.LONG) Q.push(along(a, p, BEND.ARM), along(p, a, BEND.ARM)); }
    if (a && b && turn(a, p, b) > BEND.SHARP) { const [M, K] = BEND.CUT; const u = along(p, a, Math.min(M, K * len(a, p))), v = along(p, b, Math.min(M, K * len(p, b))); if (len(u, v) > 0.05) Q.push(u, v); else Q.push(p); } else Q.push(p);   // (one that goes straight back on itself keeps its tip)
  }
  const out = [], n = Q.length; let t0 = turn(first, Q[0], Q[1]);
  for (let i = 0; i < n - 1; i++) {
    const b = Q[i], c = Q[i + 1], d = Q[i + 2] || end, t1 = turn(b, c, d); out.push(b);
    if (t0 > BEND.STILL || t1 > BEND.STILL) stretch(last, b, c, d, Math.min(Math.ceil((t0 + t1) / 2 / BEND.TURN) + 1, Math.ceil(len(b, c) / BEND.STEP)), out);
    last = b; t0 = t1;
  }
  out.push(Q[n - 1]);
  return out;
}

// every trail of an area. Where exactly two ends meet the two are one trail; a fork keeps each as it comes
export function bendAll(trails) {
  const ends = new Map(), key = (p) => `${Math.round(p.x / BEND.JOINT)},${Math.round(p.z / BEND.JOINT)}`;
  for (const t of trails) for (const e of [0, 1]) { const P = t.pts, p = e ? P[P.length - 1] : P[0], k = key(p); if (!ends.has(k)) ends.set(k, []); ends.get(k).push({ t, e, next: e ? P[P.length - 2] : P[1] }); }
  const on = (t, e) => { const m = ends.get(key(e ? t.pts[t.pts.length - 1] : t.pts[0])); return m.length === 2 ? m.find((o) => o.t !== t || o.e !== e).next : null; };
  const lines = trails.map((t) => bend(t.pts, on(t, 0), on(t, 1)));
  trails.forEach((t, i) => { t.pts = lines[i]; }); if (BEND.ROUND.length) widenAll(trails, ends);
  return trails;
}

// ---- hairpins ----
// the line's points GRAIN m apart between s0 and s1 (S: how far along each of its points is)
function grains(P, S, s0, s1) { const n = Math.max(2, Math.round((s1 - s0) / BEND.GRAIN)), out = []; let j = 0; for (let i = 0; i <= n; i++) { const s = s0 + (s1 - s0) * i / n; while (j + 2 < P.length && S[j + 1] < s) j++; const k = S[j + 1] > S[j] ? Math.min(1, (s - S[j]) / (S[j + 1] - S[j])) : 0; out.push({ x: P[j].x + (P[j + 1].x - P[j].x) * k, z: P[j].z + (P[j + 1].z - P[j].z) * k }); } return out; }
const lengths = (P) => { const S = [0]; for (let i = 1; i < P.length; i++) S.push(S[i - 1] + len(P[i - 1], P[i])); return S; };
// the tightest radius of a line of evenly spaced points, over 3 m of it (a corner in the points is none in the dirt)
const SPAN = 2; export const radiusAt = (G, i) => { const a = G[i - SPAN], b = G[i], c = G[i + SPAN]; return a && c ? (len(a, b) + len(b, c)) / 2 / Math.max(1e-9, turn(a, b, c)) : Infinity; };
// where a line turns tighter than a bike: [from, to] in m, those that are near each other as one
export function tight(P, S = lengths(P)) {
  const L = S[S.length - 1], out = []; if (L < 6) return out; let last = null, any = false; for (let i = 1; i + 1 < P.length && !any; i++) any = S[i + 1] - S[i - 1] < 14 && turn(P[i - 1], P[i], P[i + 1]) > 0.1; if (!any) return out;
  const G = grains(P, S, 0, L), h = L / (G.length - 1); for (let i = SPAN; i + SPAN < G.length; i++) if (radiusAt(G, i) < BEND.TIGHT) { const s = i * h; if (last && s - last[1] < BEND.REACH) last[1] = s; else out.push(last = [s, s]); }
  return out;
}
// points that keep their distance and turn no tighter than radius R; hold[i]: that one stays where it is
export function relax(G, R, hold) {
  const n = G.length, X = new Float64Array(n), Z = new Float64Array(n), OX = new Float64Array(n), OZ = new Float64Array(n), w = new Float64Array(n), h = new Float64Array(n), most = BEND.GRAIN * BEND.GRAIN / (2 * R), most2 = most * most, over = (most * 1.1) ** 2, go = BEND.GO;
  for (let i = 0; i < n; i++) { OX[i] = X[i] = G[i].x - G[0].x; OZ[i] = Z[i] = G[i].z - G[0].z; w[i] = hold[i] ? 0 : 1; if (i) h[i] = len(G[i - 1], G[i]); }
  for (let k = 0; k < BEND.TURNS; k++) {
    for (let i = 0; i < n; i++) { const x = X[i], z = Z[i]; if (w[i] && k > 2) { X[i] += go * (x - OX[i]); Z[i] += go * (z - OZ[i]); } OX[i] = x; OZ[i] = z; }
    const d0 = k & 1 ? -1 : 1, i0 = k & 1 ? n - 2 : 1; let off = 0;
    for (let j = 2, i = i0; j < n; j++, i += d0) {
      const x = X[i] - (X[i - 1] + X[i + 1]) / 2, z = Z[i] - (Z[i - 1] + Z[i + 1]) / 2, d2 = x * x + z * z; if (d2 <= most2) continue; const q = w[i - 1] / 4 + w[i] + w[i + 1] / 4; if (!q) continue; if (d2 > off) off = d2;
      const f = (1 - most / Math.sqrt(d2)) / q, u = x * f, v = z * f; X[i] -= u * w[i]; Z[i] -= v * w[i]; X[i - 1] += u * w[i - 1] / 2; Z[i - 1] += v * w[i - 1] / 2; X[i + 1] += u * w[i + 1] / 2; Z[i + 1] += v * w[i + 1] / 2;
    }
    for (let j = 1, i = k & 1 ? n - 1 : 1; j < n; j++, i += d0) { const W = w[i - 1] + w[i]; if (!W) continue; const x = X[i] - X[i - 1], z = Z[i] - Z[i - 1], d = Math.sqrt(x * x + z * z) || 1e-9, f = (d - h[i]) / d / W; X[i - 1] += x * f * w[i - 1]; Z[i - 1] += z * f * w[i - 1]; X[i] -= x * f * w[i]; Z[i] -= z * f * w[i]; }
    if (off < over) break;
  }
  return G.map((p, i) => ({ x: X[i] + G[0].x, z: Z[i] + G[0].z }));
}
function widenAll(trails, ends) {
  const C = 8, grid = new Map(), want = new Set(), ck = (x, z) => x * 100003 + z, put = (i, P) => { for (let j = 0; j + 1 < P.length; j++) { const a = P[j], b = P[j + 1], n = Math.ceil(len(a, b) / C) || 1; for (let m = 0; m <= n; m++) { const k = ck(Math.floor((a.x + (b.x - a.x) * m / n) / C), Math.floor((a.z + (b.z - a.z) * m / n) / C)); if (!want.has(k)) continue; let l = grid.get(k); if (!l) grid.set(k, l = []); const o = l[l.length - 1]; if (!o || o.i !== i || o.a !== a) l.push({ i, a, b, j }); } } };
  const jobs = []; trails.forEach((t, i) => { if (!BEND.KINDS.has(t.kind) || t.pts.length < 3) return; const S = lengths(t.pts), T = tight(t.pts, S); if (T.length) jobs.push({ t, i, S, T }); }); if (!jobs.length) return;
  for (const { t, S, T } of jobs) for (const [a, b] of T) for (let j = 0; j < S.length; j++) if (S[j + 1] > a - BEND.REACH - 1 && S[j] < b + BEND.REACH + 1) { const p = t.pts[j], q = t.pts[j + 1], n = Math.ceil(len(p, q) / 4) || 1; for (let m = 0; m <= n; m++) { const cx = Math.floor((p.x + (q.x - p.x) * m / n) / C), cz = Math.floor((p.z + (q.z - p.z) * m / n) / C); for (let x = cx - 1; x <= cx + 1; x++) for (let z = cz - 1; z <= cz + 1; z++) want.add(ck(x, z)); } }
  trails.forEach((t, i) => { if (t.kind !== 'run') put(i, t.pts); });
  const near = (p, skip) => { let m = Infinity; const cx = Math.floor(p.x / C), cz = Math.floor(p.z / C); for (let x = cx - 1; x <= cx + 1; x++) for (let z = cz - 1; z <= cz + 1; z++) for (const e of grid.get(ck(x, z)) || []) { if (skip(e)) continue; const u = e.b.x - e.a.x, v = e.b.z - e.a.z, t = Math.max(0, Math.min(1, ((p.x - e.a.x) * u + (p.z - e.a.z) * v) / (u * u + v * v || 1))), X = e.a.x + u * t - p.x, Z = e.a.z + v * t - p.z; m = Math.min(m, X * X + Z * Z); } return Math.sqrt(m); };
  const joins = []; for (const m of ends.values()) for (const o of m) joins.push(o.e ? o.t.pts[o.t.pts.length - 1] : o.t.pts[0]);
  const at = new Map(); for (const p of joins) { const k = ck(Math.floor(p.x / C), Math.floor(p.z / C)); let l = at.get(k); if (!l) at.set(k, l = []); l.push(p); }
  for (const { t, i, S, T } of jobs) {
    const P = t.pts, L = S[S.length - 1], out = []; let from = 0;   // (from: the first of its points not yet given out)
    const spans = []; for (const [a, b] of T) { const s0 = Math.max(0, a - BEND.REACH), s1 = Math.min(L, b + BEND.REACH), l = spans[spans.length - 1]; if (l && s0 < l[1] + 1) l[1] = s1; else spans.push([s0, s1]); }
    for (const [s0, s1] of spans) {
      const G = grains(P, S, s0, s1), n = G.length, hold = new Array(n).fill(false); hold[0] = hold[1] = hold[n - 1] = hold[n - 2] = true;
      // where another trail joins it stays
      for (let k = 0; k < n; k++) { const cx = Math.floor(G[k].x / C), cz = Math.floor(G[k].z / C); for (let x = cx - 1; x <= cx + 1; x++) for (let z = cz - 1; z <= cz + 1; z++) for (const p of at.get(ck(x, z)) || []) if (len(p, G[k]) < 0.8 && p !== P[0] && p !== P[P.length - 1]) hold[k] = true; }
      const skip = (e) => e.i === i && S[e.j + 1] > s0 - 2 && S[e.j] < s1 + 2, was = G.map((p) => near(p, skip)); let best = null;
      for (const R of BEND.ROUND) { const W = relax(G, R, hold); if (W.every((p, k) => len(p, G[k]) <= BEND.SHIFT && near(p, skip) >= Math.min(BEND.ROOM, was[k] - 0.01))) { best = W; break; } }
      if (!best) continue;
      while (from < P.length && S[from] < s0 - 0.01) out.push(P[from++]); for (const p of best) out.push(p); while (from < P.length && S[from] <= s1 + 0.01) from++;
    }
    while (from < P.length) out.push(P[from++]); if (out.length > 2) { out[0] = P[0]; if (len(out[out.length - 1], P[P.length - 1]) < 0.02) out[out.length - 1] = P[P.length - 1]; t.pts = out; }
  }
}
