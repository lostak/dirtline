// The shape of the land on the trail map: shaded slopes and height lines, worked out from the ground's own heights for what is in view.
// Pure (tests/drawn.accuracy.test.js); src/trailmap.js draws it.
export const RELIEF = {
  CELL: 9,                       // of the map's dots between two heights looked up
  MARGIN: 0.25,                  // of the view on every side that is worked out besides, so moving the map a little needs nothing new
  STEPS: [5, 10, 20, 50, 100, 200], APART: 11,   // m between two height lines: the least of these that keeps them so many dots apart on a 30 % slope
  BOLD: 5, SUN: [-0.5, 0.65, -0.57],   // every fifth line is a strong one; lit from the top left, as maps are
};
export const stepAt = (scale) => RELIEF.STEPS.find((s) => s / 0.3 * scale >= RELIEF.APART) || RELIEF.STEPS[RELIEF.STEPS.length - 1];
// heights on a grid of nx by nz points, cell metres apart, from (x0, z0); NaN where unknown
export function heightsOf(height, x0, z0, cell, nx, nz) { const h = new Float32Array(nx * nz); for (let j = 0, k = 0; j < nz; j++) for (let i = 0; i < nx; i++, k++) { const v = height(x0 + i * cell, z0 + j * cell); h[k] = Number.isFinite(v) ? v : NaN; } return h; }
// the height lines every `step` metres: line(x1, z1, x2, z2, strong) for each piece (marching squares)
export function contours(h, nx, nz, x0, z0, cell, step, line) {
  for (let j = 0; j + 1 < nz; j++) for (let i = 0; i + 1 < nx; i++) {
    const k = j * nx + i, a = h[k], b = h[k + 1], c = h[k + nx + 1], d = h[k + nx]; const lo = Math.min(a, b, c, d), hi = Math.max(a, b, c, d); if (!(hi > lo)) continue;   // (NaN too)
    for (let n = Math.ceil(lo / step); n * step < hi; n++) {
      const v = n * step, p = []; const cut = (p0, p1, xa, za, xb, zb) => { if ((p0 < v) !== (p1 < v)) { const t = (v - p0) / (p1 - p0); p.push(x0 + (i + xa + (xb - xa) * t) * cell, z0 + (j + za + (zb - za) * t) * cell); } };
      cut(a, b, 0, 0, 1, 0); cut(b, c, 1, 0, 1, 1); cut(c, d, 1, 1, 0, 1); cut(d, a, 0, 1, 0, 0);
      for (let q = 0; q + 3 < p.length; q += 4) line(p[q], p[q + 1], p[q + 2], p[q + 3], n % RELIEF.BOLD === 0);
    }
  }
}
// how light a slope is on the map, -1 (in the shade) .. 1; gx, gz: metres up per metre along x and z. Flat ground: 0
export function shadeOf(gx, gz) { const l = Math.sqrt(gx * gx + gz * gz + 1), [a, b, c] = RELIEF.SUN; return Math.max(-1, Math.min(1, ((-gx * a + b - gz * c) / l - b) * 1.6)); }
// which way is down, for the pen: at(x, z, dx, dz, g) for a spot every `gap` cells of the grid, (dx, dz) pointing down it, g how steep. None on the flat
export function fallLines(h, nx, nz, x0, z0, cell, gap, at) {
  for (let j = gap >> 1; j + 1 < nz; j += gap) for (let i = (gap >> 1) + (Math.floor(j / gap) % 2 ? gap >> 1 : 0); i + 1 < nx; i += gap) {
    if (i < 1 || j < 1) continue; const k = j * nx + i, gx = (h[k + 1] - h[k - 1]) / cell / 2, gz = (h[k + nx] - h[k - nx]) / cell / 2, g = Math.hypot(gx, gz); if (g > 0.03) at(x0 + i * cell, z0 + j * cell, -gx / g, -gz / g, g);
  }
}
// the slopes' light as a picture, nx by nz dots of RGBA: black or white, more or less of it
export function shades(h, nx, nz, cell, px) {
  for (let j = 0, k = 0; j < nz; j++) for (let i = 0; i < nx; i++, k++) {
    const l = h[k - (i ? 1 : 0)], r = h[k + (i + 1 < nx ? 1 : 0)], u = h[k - (j ? nx : 0)], d = h[k + (j + 1 < nz ? nx : 0)], s = shadeOf((r - l) / cell / 2, (d - u) / cell / 2), v = s > 0 ? 255 : 0;
    px[k * 4] = px[k * 4 + 1] = px[k * 4 + 2] = v; px[k * 4 + 3] = s === s ? Math.round(Math.abs(s) * (s > 0 ? 90 : 170)) : 0;
  }
  return px;
}
