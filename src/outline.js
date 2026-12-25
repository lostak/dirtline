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
