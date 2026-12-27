// A house's outline, a little larger or smaller.
import { ringArea } from './water.js';

// The ring pushed out by d metres (mitred corners, capped on sharp ones): roof eaves.
export function offsetRing(r, d) {
  const s = ringArea(r) > 0 ? 1 : -1, n = r.length, out = [];
  const nrm = (a, b) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [s * (b[1] - a[1]) / L, -s * (b[0] - a[0]) / L]; };
  for (let i = 0; i < n; i++) {
    const p = r[(i + n - 1) % n], q = r[i], nx = r[(i + 1) % n], n1 = nrm(p, q), n2 = nrm(q, nx);
    const k = Math.min(2, 1 / Math.max(0.5, (1 + n1[0] * n2[0] + n1[1] * n2[1]) / 2));
    out.push([q[0] + (n1[0] + n2[0]) / 2 * d * k, q[1] + (n1[1] + n2[1]) / 2 * d * k]);
  }
  return out;
}

// A roof that rises from every eave to one point, high above the middle c of the outline r, its eaves O out (ring): over(x, z) is how
// far up it one of its slopes is there, 0 at the eaves .. 1 at the point; foot: what is left of that over the lowest corner of the walls
export function coneOver(r, O) {
  const c = [0, 0], ring = offsetRing(r, O), n = ring.length; for (const [x, z] of r) { c[0] += x / r.length; c[1] += z / r.length; }
  let half = Infinity; for (const [x, z] of r) half = Math.min(half, Math.hypot(x - c[0], z - c[1]));
  const off = (i, x, z) => { const A = ring[i], B = ring[(i + 1) % n], L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1; return Math.abs((x - A[0]) * (B[1] - A[1]) - (z - A[1]) * (B[0] - A[0])) / L; }, D = ring.map((_, i) => off(i, ...c) || 1);
  const over = (x, z) => { let y = Infinity; for (let i = 0; i < n; i++) y = Math.min(y, off(i, x, z) / D[i]); return y; };
  return { c, half, ring, over, foot: Math.min(...r.map((q) => over(...q))) };
}
// where its eaves hang, for walls that end at top and a point at high: no wall comes through it
export const coneEave = (k, top, high) => (top - k.foot * high) / (1 - k.foot);
// ... of a built house b (roof 'pyramid'); at(x, z): how high it is there
export function coneOf(b) { const k = coneOver(b.ring, b.style.eave), eave = coneEave(k, b.top, b.roofY); return { ...k, eave, at: (x, z) => eave + (b.roofY - eave) * k.over(x, z) }; }
