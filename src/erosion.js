// Rain on made land (hydraulic erosion): drops fall on a height map, run downhill, take soil where they run fast and steep and
// leave it where they slow down. After some tens of thousands of them there are gullies in the slopes, valleys that join on their
// way down, and fans of gravel at their feet, where there was only noise. Then what stands too steep crumbles.
// Pure: a grid of numbers in, a grid out, the same on every device (sums and square roots only). Real places never get this:
// their land has had its rain. Shared with Dirtline. tests/erosion.accuracy.test.js.
// After Hans Theobald Beyer's drops (2015), with the brush made once and drops in a fixed order.
export const RAIN = {
  drops: 0.9,          // for each point of the grid
  life: 42,            // steps, of one point each
  keep: 0.06,          // of the way it was going, a drop keeps
  carry: 5, least: 0.012,     // how much soil it can carry, and on what slope (rise for each point) it still carries some
  take: 0.32, leave: 0.28,    // of what it could still carry, or has too much of, at each step
  dry: 0.022, pull: 4,        // of its water lost at each step; how fast it falls
  wide: 2.4,           // points: how far round it soil is taken from
  crumble: 0, slope: 1.1,     // passes of that afterwards, and the steepest that stays (rise for each metre)
};
/** The same run of numbers for a seed on every device, 0 to 1 */
const chance = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

/**
 * grid: Float32Array of width x height metres, changed in place; cell: metres from point to point; hard(i, j): 0 (sand) to 1 (rock
 * that gives nothing), if some of it is; wrap: the edges join, so the result can be laid side by side;
 * tilt: [rise for each metre along x, along y] of the whole land under the grid, which then holds only what stands above or below that slope: with wrap, a hillside without an end. A generator: it hands over
 * every few hundred drops, and returns { grid, water, soil }: how many drops ran through each point, and metres left there.
 */
export function* rain(grid, width, height, cell, { seed = 1, wrap = false, hard = null, tilt = null, ...how } = {}) {
  const O = { ...RAIN, ...how }, W = width, H = height, n = W * H, r = chance(seed), water = new Float32Array(n), soil = new Float32Array(n), G = new Float32Array(n), rock = new Float32Array(n), [tx, ty] = tilt || [0, 0];
  for (let k = 0; k < n; k++) { G[k] = grid[k] / cell; rock[k] = hard ? 1 - hard(k % W, (k / W) | 0) : 1; }
  // the brush: what share is taken from each point round about
  const B = [], R = Math.ceil(O.wide); let all = 0; for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) { const w = O.wide - Math.sqrt(a * a + b * b); if (w > 0) { B.push([a, b, w]); all += w; } } for (const b of B) b[2] /= all;
  const X = wrap ? (i) => (i < 0 ? i + W : i >= W ? i - W : i) : (i) => i, Y = wrap ? (j) => (j < 0 ? j + H : j >= H ? j - H : j) : (j) => j, drops = Math.round(n * O.drops);
  for (let q = 0; q < drops; q++) {
    if (q % 400 === 399) yield;
    let x = r() * (wrap ? W : W - 1.001), y = r() * (wrap ? H : H - 1.001), dx = 0, dy = 0, speed = 1, wet = 1, load = 0, out = false;
    for (let s = 0; s < O.life; s++) {
      const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, i1 = X(i + 1), j1 = Y(j + 1), a = j * W + i, b = j * W + i1, c = j1 * W + i, d = j1 * W + i1, h00 = G[a], h10 = G[b], h01 = G[c], h11 = G[d];
      const gx = (h10 - h00) * (1 - v) + (h11 - h01) * v + tx, gy = (h01 - h00) * (1 - u) + (h11 - h10) * u + ty, was = (h00 * (1 - u) + h10 * u) * (1 - v) + (h01 * (1 - u) + h11 * u) * v;
      dx = dx * O.keep - gx * (1 - O.keep); dy = dy * O.keep - gy * (1 - O.keep); const l = Math.sqrt(dx * dx + dy * dy); if (l < 1e-7) break; dx /= l; dy /= l; water[a] += wet;
      let nx = x + dx, ny = y + dy; if (wrap) { nx = nx < 0 ? nx + W : nx >= W ? nx - W : nx; ny = ny < 0 ? ny + H : ny >= H ? ny - H : ny; } else if (nx < 0 || ny < 0 || nx >= W - 1.001 || ny >= H - 1.001) { out = true; break; }
      const p = Math.floor(nx), t = Math.floor(ny), e = nx - p, f = ny - t, p1 = X(p + 1), t1 = Y(t + 1), now = (G[t * W + p] * (1 - e) + G[t * W + p1] * e) * (1 - f) + (G[t1 * W + p] * (1 - e) + G[t1 * W + p1] * e) * f, rise = now - was + dx * tx + dy * ty;
      const can = Math.max(-rise, O.least) * speed * wet * O.carry;
      if (load > can || rise > 0) {
        // too much of it, or a hollow to fill: it stays here
        const put = rise > 0 ? Math.min(rise, load) : (load - can) * O.leave; load -= put; G[a] += put * (1 - u) * (1 - v); G[b] += put * u * (1 - v); G[c] += put * (1 - u) * v; G[d] += put * u * v; soil[a] += put;
      } else {
        const want = Math.min((can - load) * O.take, -rise);
        for (const [ox, oy, w] of B) { let bi = i + ox, bj = j + oy; if (wrap) { bi = X(bi); bj = Y(bj); } else if (bi < 0 || bj < 0 || bi >= W || bj >= H) continue; const k = bj * W + bi, m = want * w * rock[k]; G[k] -= m; load += m; soil[k] = soil[k] > m ? soil[k] - m : 0; }
      }
      speed = Math.sqrt(Math.max(0, speed * speed - rise * O.pull)); wet *= 1 - O.dry; x = nx; y = ny;
    }
    // dried up: what it still carried stays round there (what runs over the edge is gone)
    if (load > 0 && !out) { const i = Math.floor(x), j = Math.floor(y); let got = 0; const put = (each) => { for (const [ox, oy, w] of B) { let bi = i + ox, bj = j + oy; if (wrap) { bi = X(bi); bj = Y(bj); } else if (bi < 0 || bj < 0 || bi >= W || bj >= H) continue; each(bj * W + bi, w); } }; put((k, w) => { got += w; }); put((k, w) => { const m = load * w / got; G[k] += m; soil[k] += m; }); }
  }
  // what stands too steep comes down onto the next point
  for (let q = 0; q < O.crumble; q++) { for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = j * W + i; for (let s = 0; s < 4; s++) { let a = i + (s === 0 ? 1 : s === 1 ? -1 : 0), b = j + (s === 2 ? 1 : s === 3 ? -1 : 0); if (wrap) { a = X(a); b = Y(b); } else if (a < 0 || b < 0 || a >= W || b >= H) continue; const o = b * W + a, over = G[k] - G[o] - O.slope; if (over > 0) { const m = over * 0.2 * rock[k]; G[k] -= m; G[o] += m; soil[o] += m; } } } yield; }
  for (let k = 0; k < n; k++) { grid[k] = G[k] * cell; soil[k] *= cell; }
  return { grid, water, soil };
}
/** All of it at once */
export function erode(grid, width, height, cell, o) { const g = rain(grid, width, height, cell, o); let q; do q = g.next(); while (!q.done); return q.value; }
