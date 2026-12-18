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
