// The ground's detail, a tile of 256 dots: in red smooth noise that breaks up what a photo has as one flat colour, in green and blue the low
// growth on open hillsides (src/hillside.js). Pure: the tile worker paints it (0.1 s of a slow phone the loading screen used to wait for).
import { paintHill, DETAIL_N } from './hillside.js';
export { DETAIL_N };

// rows from the bottom up, as a texture has them
export function paintDetail(N = DETAIL_N) {
  const hill = paintHill(N), px = new Uint8Array(N * N * 4);
  const rnd = (x, y, s) => { const h = Math.sin(((x % s) + s) % s * 127.1 + (((y % s) + s) % s) * 311.7 + s * 17.3) * 43758.5453; return h - Math.floor(h); };
  // (each octave's lattice worked out once: a corner is asked for by hundreds of dots)
  const nets = new Map(), net = (s) => { let g = nets.get(s); if (!g) { nets.set(s, (g = new Float64Array(s * s))); for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) g[y * s + x] = rnd(x, y, s); } return g; };
  const noise = (x, y, s) => { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi; const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const G = net(s), x1 = (xi + 1) % s, y0 = yi * s, y1 = ((yi + 1) % s) * s, a = G[y0 + xi], b = G[y0 + x1], c = G[y1 + xi], d = G[y1 + x1]; return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy; };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let v = 0, amp = 0.5, tot = 0;
    for (const s of [8, 16, 32, 64]) { v += noise((x / N) * s, (y / N) * s, s) * amp; tot += amp; amp *= 0.55; }
    const k = ((N - 1 - y) * N + x) * 4, i = y * N + x; px[k] = Math.round(v / tot * 255); px[k + 1] = Math.round(hill.light[i] * 255); px[k + 2] = Math.round(hill.shrub[i] * 255); px[k + 3] = 255;
  }
  return px;
}
