// Where the sun of a ready-made light stands over this mountain. South of the equator the noon sun is in the north. And there are two golden
// hours a day: the evening's sun comes from the west, the morning's from the east, so the one is ridden that shines on the slope you
// ride down, not the one that leaves it in its own mountain's shade. Pure: no three.js, no DOM.
export const SIDE = { LOW: 0.35, TOO_LOW: 0.12, MORE: 0.3, R: 180, N: 12 };   // a sun lower than this (the height of its direction) can be on the wrong side of a mountain; one lower than that shines on the summits only (dusk) and stays; how much more of the slope the other one must see; m round the start its slope is felt over, and the looks taken
// which way the land falls away at (x, z), as a flat vector: m down per m. ground(x, z) -> m or null
export function fallOf(ground, x, z) {
  let gx = 0, gz = 0, n = 0;
  for (let i = 0; i < SIDE.N / 2; i++) {   // (each look with the one across from it)
    const a = i / SIDE.N * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a), p = ground(x + dx * SIDE.R, z + dz * SIDE.R), q = ground(x - dx * SIDE.R, z - dz * SIDE.R); if (p == null || q == null || !Number.isFinite(p + q)) continue;
    const down = (q - p) / (2 * SIDE.R); gx += dx * down; gz += dz * down; n++;
  }
  return n < SIDE.N / 3 ? [0, 0] : [gx * 2 / n, gz * 2 / n];
}
// dir: the light's own [x east, y up, z south], its sun in the west or the east; lat: degrees; fall: as fallOf gives it, or null while the land isn't there
export function sunOver(dir, lat = 45, fall = null) {
  let [x, y, z] = dir; if (lat < 0) z = -z; const flat = Math.hypot(x, z) || 1;
  if (fall && y / Math.hypot(flat, y) < SIDE.LOW && y / Math.hypot(flat, y) > SIDE.TOO_LOW) {
    // how the slope faces it: its normal is (fall x, 1, fall z)
    const L = Math.hypot(fall[0], 1, fall[1]) * Math.hypot(flat, y), now = (fall[0] * x + y + fall[1] * z) / L, then = (-fall[0] * x + y + fall[1] * z) / L; if (then - now > SIDE.MORE * Math.max(now, y / Math.hypot(flat, y) * 0.5)) x = -x;
  }
  return [x, y, z];
}
// the same of a whole trail, from its first point to its last. r: { pts [{ x, z }], drop: m }
export function fallAlong(r) {
  const a = r.pts[0], b = r.pts[r.pts.length - 1], x = b.x - a.x, z = b.z - a.z, L2 = x * x + z * z; return L2 < 1e4 || !(r.drop > 0) ? null : [x * r.drop / L2, z * r.drop / L2];
}
// ... and of a place's longest trail, whichever order they come in: a crew under one sky has its sun in one place, wherever each of them starts
export function mainFall(routes) {
  let best = null, f = null;
  for (const r of routes) { if (r.kind !== 'mtb' || (best && (r.len < best.len || (r.len === best.len && String(r.name) >= String(best.name))))) continue; const g = fallAlong(r); if (g) { best = r; f = g; } }
  return f;
}
