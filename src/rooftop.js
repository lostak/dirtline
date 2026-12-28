// What stands on a flat roof: the head of the stairs, air conditioners, vent pipes, skylights. You look down on a town's roofs all the
// way to it. Laid out from the house alone, clear of its edge and of each other, square to its longest wall. Pure (tested); drawn by src/house-dress.js.
import { lot } from './house-style.js';
import { inRing, ringArea } from './water.js';

export const ROOFTOP = {
  LEAST: 70, EDGE: 0.9, GAP: 0.7, TRIES: 7,          // m2 of roof before there is anything; m to the edge, and between things; places looked at for each
  STAIRS: [2.8, 2.2, 2.3], COOLER: [1.5, 0.95, 1.05], VENT: [0.24, 0.24, 0.75], LIGHT: [2.1, 1.15, 0.32],   // m: along, across, high
  EACH: { cooler: 170, vent: 110, light: 260 }, MOST: { cooler: 6, vent: 6, light: 4 },                      // m2 of roof for each, and no more than
};
// { kind, x, z, u: the way its long side goes, a, w: half its sides, h } ...
export function onRoof(b) {
  const O = b.outer, S = b.style, area = Math.abs(ringArea(O)) - (b.holes || []).reduce((s, h) => s + Math.abs(ringArea(h)), 0), out = [], R = ROOFTOP; if (b.roof !== 'flat' || !S || S.hut || b.deck || area < R.LEAST || O.length > 60) return out;
  let u = [1, 0], L = 0, x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; O.forEach((p, i) => { const q = O[(i + 1) % O.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l > L) { L = l; u = [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; } });
  const v = [-u[1], u[0]], in2 = (x, z) => inRing(O, x, z) && !(b.holes || []).some((h) => inRing(h, x, z)); for (const p of O) { const a = p[0] * u[0] + p[1] * u[1], w = p[0] * v[0] + p[1] * v[1]; x0 = Math.min(x0, a); x1 = Math.max(x1, a); z0 = Math.min(z0, w); z1 = Math.max(z1, w); }
  const K = b.hotel && b.hotel.skirt, EDGE = K ? K.W + 0.4 : R.EDGE, under = (x, z) => !!K && b.hotel.gables.some((g) => { const X = x - g.c[0], Z = z - g.c[1], d = X * g.v[0] + Z * g.v[1]; return Math.abs(X * g.u[0] + Z * g.u[1]) < g.half + 1 && d < g.deep + 0.4 && d > -1; });   // (clear of a hotel's skirt of roof and its gables: src/hotel.js)
  let k = 0; const put = (kind, [l, d, h]) => {
    const turn = kind !== 'stairs' && lot(b.id, 60 + k) < 0.3, a = (turn ? d : l) / 2, w = (turn ? l : d) / 2, r = Math.hypot(a, w);
    for (let t = 0; t < R.TRIES; t++) {
      const A = x0 + (x1 - x0) * lot(b.id * 3 + t, 80 + k), W = z0 + (z1 - z0) * lot(b.id * 5 + t, 120 + k), x = A * u[0] + W * v[0], z = A * u[1] + W * v[1]; let ok = true;
      for (let i = -2; ok && i <= 2; i++) for (let j = -2; ok && j <= 2; j++) { const p = (a + EDGE) * i / 2, q = (w + EDGE) * j / 2, X = x + u[0] * p + v[0] * q, Z = z + u[1] * p + v[1] * q; ok = in2(X, Z) && !under(X, Z); }
      if (!ok || out.some((o) => Math.hypot(o.x - x, o.z - z) < Math.hypot(o.a, o.w) + r + R.GAP)) continue; out.push({ kind, x, z, u, a, w, h }); break;
    } k++;
  };
  if (S.hall || S.storeys > 2) put('stairs', R.STAIRS);
  for (const [kind, dims] of [['cooler', R.COOLER], ['light', R.LIGHT], ['vent', R.VENT]]) { const n = Math.min(R.MOST[kind] * (b.big ? 2 : 1), Math.floor(area / R.EACH[kind] + lot(b.id, 50 + k))); for (let i = 0; i < n; i++) put(kind, dims); }
  return out;
}
