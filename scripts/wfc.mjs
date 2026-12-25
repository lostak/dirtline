// Wave function collapse: fill a grid with tiles so that every side fits its neighbor's. To begin with every cell could be anything;
// the cell with the fewest tiles left is settled first, by chance and weight, and what that rules out next to it is ruled out,
// and next to that, until all are settled. If a cell runs out of tiles it starts over with other numbers.
// Pure, whole numbers but for the dice, so a seed gives the same grid on every device. From Kickline (its new town every day).
import { rng } from '../src/geo.js';

/** A tile and its quarter turns: sides [north, east, south, west] go round clockwise. of: how many different ones there are (1, 2 or 4) */
export const turns = (tile, of = 4) => Array.from({ length: of }, (_, k) => ({ ...tile, turn: k, sides: tile.sides.map((_, i) => tile.sides[(i - k + 4) % 4]), weight: (tile.weight ?? 1) / of }));

/**
 * w x h cells, tiles: [{ sides: [n, e, s, w], weight }], sides fit where they are the same (or fits(a, b, down) says so).
 * only(x, y, tile, index): may it stand there at all; weigh(x, y, tile): how likely there (whole-number or simple products of weights);
 * good(cells): a last look at a finished one, false to try again. Returns { cells (index of the tile, row by row), tries } or null.
 */
export function collapse({ w, h, tiles, seed = 1, only = null, weigh = null, fits = (a, b) => a === b, good = null, tries = 60 }) {
  const T = tiles.length, N = w * h, DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];
  // which tiles go on each side of which
  const next = DX.map((_, d) => tiles.map((a) => { const l = []; tiles.forEach((b, i) => { if (fits(a.sides[d], b.sides[(d + 2) % 4], d)) l.push(i); }); return l; }));
  const first = new Uint8Array(N * T); for (let c = 0; c < N; c++) for (let t = 0; t < T; t++) first[c * T + t] = !only || only(c % w, (c / w) | 0, tiles[t], t) ? 1 : 0;
  for (let go = 1; go <= tries; go++) {
    const r = rng((seed * 7919 + go * 104729) >>> 0), can = first.slice(), left = new Int32Array(N), stack = [], held = new Uint8Array(N); let dead = false;
    for (let c = 0; c < N; c++) { for (let t = 0; t < T; t++) left[c] += can[c * T + t]; if (!left[c]) return null; stack.push(c); held[c] = 1; }
    const spread = () => {
      while (stack.length) {
        const c = stack.pop(), x = c % w, y = (c / w) | 0; held[c] = 0;
        for (let d = 0; d < 4; d++) {
          const x1 = x + DX[d], y1 = y + DY[d]; if (x1 < 0 || y1 < 0 || x1 >= w || y1 >= h) continue; const n = y1 * w + x1, ok = new Uint8Array(T); let lost = 0;
          for (let t = 0; t < T; t++) if (can[c * T + t]) for (const i of next[d][t]) ok[i] = 1;
          for (let t = 0; t < T; t++) if (can[n * T + t] && !ok[t]) { can[n * T + t] = 0; lost++; }
          if (lost) { left[n] -= lost; if (!left[n]) return false; if (!held[n]) { held[n] = 1; stack.push(n); } }
        }
      }
      return true;
    };
    if (!spread()) return null;      // (what was asked for can't be)
    for (;;) {
      let few = T + 1, at = []; for (let c = 0; c < N; c++) if (left[c] > 1) { if (left[c] < few) { few = left[c]; at = [c]; } else if (left[c] === few) at.push(c); }
      if (!at.length) break;
      const c = at[Math.floor(r() * at.length)], x = c % w, y = (c / w) | 0, W = []; let sum = 0; for (let t = 0; t < T; t++) { const v = can[c * T + t] ? (tiles[t].weight ?? 1) * (weigh ? weigh(x, y, tiles[t]) : 1) : 0; W.push(v); sum += v; }
      let q = r() * sum, one = -1; for (let t = 0; t < T; t++) if (can[c * T + t]) { one = t; q -= W[t]; if (q < 0) break; }
      for (let t = 0; t < T; t++) can[c * T + t] = t === one ? 1 : 0; left[c] = 1; stack.push(c); held[c] = 1;
      if (!spread()) { dead = true; break; }
    }
    if (dead) continue; const cells = new Int32Array(N); for (let c = 0; c < N; c++) for (let t = 0; t < T; t++) if (can[c * T + t]) cells[c] = t;
    if (!good || good(cells)) return { cells, tries: go };
  }
  return null;
}
