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
  trails.forEach((t, i) => { t.pts = lines[i]; });
  return trails;
}
