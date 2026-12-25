// A hillside that rain has run down, baked once for the folds of mountainsides (src/gullies.js): 256 x 256 heights, a byte each, joining at every edge.
// First whole streams cut it (src/ribs-paint.js carve: water gathers and cuts deeper where there is more of it), then single drops run down what
// that leaves (src/erosion.js): they round the ribs, cut the small runnels and leave their silt flat on the floor of the gullies.
// Run: node scripts/bake-erosion.mjs   (tests/gullies.accuracy.test.js checks that the file is what this makes)
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { carve } from '../src/ribs-paint.js';
import { erode } from '../src/erosion.js';

export const SLOPE = { N: 256, CELL: 0.6, HIGH: 6, TILT: 0.35, EVEN: 14, RAIN: { seed: 7, wrap: true, drops: 0.3, pull: 0.1, carry: 3, take: 0.05, leave: 0.1, wide: 2.4, life: 200, dry: 0.004, keep: 0.1 } };   // m from point to point; m the streams' ribs stand high; the slope it all lies on; points over which it is made even: what is wider belongs to the real land
export function slope() {
  const { N, CELL, HIGH, TILT, EVEN, RAIN } = SLOPE, g = carve(N).h; let top = 0; for (const v of g) top = Math.max(top, Math.abs(v)); for (let i = 0; i < g.length; i++) g[i] *= HIGH / top;
  erode(g, N, N, CELL, { ...RAIN, tilt: [0, -TILT] });
  // less its own mean round about
  const R = Math.ceil(EVEN * 2.5), w = Array.from({ length: 2 * R + 1 }, (_, k) => Math.exp(-((k - R) ** 2) / 2 / EVEN / EVEN)), all = w.reduce((a, b) => a + b), t = new Float32Array(N * N), out = new Float32Array(N * N), at = (v) => (v + 4 * N) % N;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let s = 0; for (let k = 0; k <= 2 * R; k++) s += w[k] * g[y * N + at(x + k - R)]; t[y * N + x] = s / all; }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let s = 0; for (let k = 0; k <= 2 * R; k++) s += w[k] * t[at(y + k - R) * N + x]; out[y * N + x] = g[y * N + x] - s / all; }
  let sq = 0; for (const v of out) sq += v * v; const k = 34 / Math.sqrt(sq / out.length); return Int8Array.from(out, (v) => Math.max(-127, Math.min(127, Math.round(v * k))));
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) writeFileSync(new URL('../data/slope.bin', import.meta.url), slope());
