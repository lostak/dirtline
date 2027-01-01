// Trees that died standing: in any real mountain forest a few in a hundred are grey poles among the green ones, their needles
// and twigs gone years ago, the top broken off in some storm. Without them a wood looks planted. Beetles took far more in the
// Rockies, and none stand where a forest is cleared of them, so how many there are goes by the place.
import * as THREE from '../vendor/three.module.min.js';
import { Leaves, shared } from './foliage.js';

export const SNAG = {
  SHARE: 0.035, WOODS: 0.35,         // of the conifers in the woods; canopy round it under which there is none (a park, a lone tree)
  DYING: 0.3,                        // for every dead one, so many still wear their needles, rust red
  // the Rockies' beetle years: [lat, lat, lon, lon, share]
  BEETLE: [[36, 45.5, -114, -104, 0.1], [48, 56, -128, -115, 0.07]],
  TALL: 8.6, TRUNK: 0.2, TOP: 0.1,   // m at scale 1 to where it broke; its thickness at the foot and there (radius)
  SIDES: 6, BARK: '#5f5348',
  RUN: [[-0.4, 1.3, 0, 0], [0.5, 1, 0, 0], [3.2, 0.86, 0.1, -0.06], [6, 0.7, -0.05, 0.1], [8.6, 0.5, 0.16, 0.03]],   // [up, thickness, out of line x, z]
  // what is left of its branches: [height, way round (radians), how far out, how much it rises or hangs]
  STUBS: [[2.3, 0.4, 0.5, -0.1], [2.9, 2.9, 0.85, -0.22], [3.6, 5.1, 0.6, 0.05], [4.2, 1.5, 1.25, -0.3], [4.7, 3.9, 0.75, -0.12], [5.3, 0.1, 1.1, -0.2], [5.8, 2.3, 0.6, 0.1], [6.4, 4.8, 1.0, -0.15], [6.9, 1.2, 0.7, 0.12], [7.5, 3.3, 0.8, 0.02], [8, 5.6, 0.45, 0.2]],
  SPLINTERS: [[0.3, 0.95, 0.055], [2.6, 0.45, 0.05], [4.5, 0.62, 0.05]],   // the broken top: [way round, how far it stands up, how thick]
};
// the share of the conifers at (lat, lon) that are dead on their feet
export const snagShare = (lat, lon) => { const b = SNAG.BEETLE.find(([a, c, d, e]) => lat >= a && lat <= c && lon >= d && lon <= e); return b ? b[4] : SNAG.SHARE; };

const mix = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t);
export function snagGeometry() {
  const L = new Leaves(), S = SNAG, lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
  const bark = lin(S.BARK), grey = lin('#847b70'), pale = lin('#958c80'), raw = lin('#97794f');
  // the bark holds on longest at the foot; above it the wood is bare and silver
  const tone = (y) => mix(bark, y > 5 ? pale : grey, Math.min(1, Math.max(0, (y - 0.4) / 3.2)));
  for (let i = 0; i < S.RUN.length - 1; i++) { const [y0, w0, x0, z0] = S.RUN[i], [y1, w1, x1, z1] = S.RUN[i + 1]; L.tube(S.SIDES, x0, y0, z0, w0 * S.TRUNK, x1, y1, z1, w1 * S.TRUNK, tone(y0), tone(y1), 0, S.TRUNK); }
  const at = (y) => { let i = 0; while (i < S.RUN.length - 2 && y > S.RUN[i + 1][0]) i++; const a = S.RUN[i], b = S.RUN[i + 1], t = (y - a[0]) / (b[0] - a[0]); return [1, 2, 3].map((k) => a[k] + (b[k] - a[k]) * t); };
  const [, tx, tz] = at(S.TALL);
  for (const [a, up, r] of S.SPLINTERS) L.tube(3, tx + Math.cos(a) * S.TOP * 0.5, S.TALL - 0.06, tz + Math.sin(a) * S.TOP * 0.5, r, tx + Math.cos(a) * S.TOP * 0.75, S.TALL + up, tz + Math.sin(a) * S.TOP * 0.75, 0, pale, raw, a);
  for (const [y, a, out, rise] of S.STUBS) {
    const [, x, z] = at(y), ca = Math.cos(a), sa = Math.sin(a), r = 0.03 + out * 0.014, c = tone(y), tip = mix(c, pale, 0.6);
    // three flat sides from the trunk to a point (a tube of the trunk's kind stands upright, these stick out)
    const foot = [0, 1, 2].map((k) => { const q = (k / 3) * Math.PI * 2 + a; return [x - sa * Math.cos(q) * r, y + Math.sin(q) * r, z + ca * Math.cos(q) * r]; }), end = [x + ca * out, y + rise * out, z + sa * out];
    for (let k = 0; k < 3; k++) { const p = foot[k], q = foot[(k + 1) % 3], n = [(p[0] + q[0]) / 2 - x, (p[1] + q[1]) / 2 - y + 0.01, (p[2] + q[2]) / 2 - z]; L.v(p, n, c, [0, 0, 0]); L.v(end, n, tip, [0, 0, 0]); L.v(q, n, c, [0, 0, 0]); }
  }
  return shared(L.geometry());
}
