// Old asphalt from above, painted in code once (no download) for the road shader (src/roads.js), which looks at it twice:
// close up for the stone chips, and stretched over many metres for the rest. Each channel is its own surface:
//   R  stone chips in tar, averaging a half
//   G  cracks: long wandering ones down the road (across x), short ones over it, crazed patches where it gave way. A dot is 2 cm wide,
//      so not the crack is painted but how near one is: 1 on it, falling to 0 in RAMP dots. The shader draws the line where it is over
//      CRACK[0], as sharp as the screen from however near, and from afar takes the average
//   B  how worn it is, in soft blotches, averaging a half
//   A  where it was dug up and patched
// It repeats without a seam. (Kept apart from three.js: the tile worker runs it.)
export const TAR = { SIZE: 1024, M: 1.25, FAR: 15.7, GRAVEL: 2.8, CHIPS: 15000, RAMP: 3, CRACK: [0.74, 0.84] };   // M: metres one tile covers close up (chips of 4 to 12 mm); FAR: times wider the second look; GRAVEL: M on a gravel road, whose stones are bigger
const hash = (i, k = 0) => { let h = (i * 374761393 + k * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function noise(x, y, per, seed) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const at = (a, b) => hash((((a % per) + per) % per) * 57 + (((b % per) + per) % per) * 1013, seed);
  return (at(xi, yi) * (1 - sx) + at(xi + 1, yi) * sx) * (1 - sy) + (at(xi, yi + 1) * (1 - sx) + at(xi + 1, yi + 1) * sx) * sy;
}
// A bit at a time: a phone's worker reads the ground's heights in between.
export function* tarSteps(N = TAR.SIZE, chips = TAR.CHIPS) {
  const n2 = N * N, u = N / 512, w = (v) => ((v % N) + N) % N, R = new Float32Array(n2), G = new Float32Array(n2), B = new Float32Array(n2), A = new Float32Array(n2);
  for (let y = 0; y < N; y++) { if (y % 64 === 63) yield; for (let x = 0; x < N; x++) {
    const i = y * N + x, a = x / N, b = y / N;
    R[i] = 0.32 + 0.16 * noise(a * 128, b * 128, 128, 1);
    B[i] = 0.55 * noise(a * 4, b * 4, 4, 2) + 0.3 * noise(a * 11, b * 11, 11, 3) + 0.15 * noise(a * 40, b * 40, 40, 4);
  } }
  // chips of stone, some pale, some dark
  for (let k = 0; k < chips; k++) {
    if (k % 5000 === 0) yield;
    const x = hash(k, 11) * N, y = hash(k, 12) * N, r = (0.9 + 1.5 * hash(k, 13) ** 2) * u, lum = 0.35 + 0.5 * hash(k, 14), e = Math.ceil(r + 1);
    for (let dy = -e; dy <= e; dy++) for (let dx = -e; dx <= e; dx++) {
      const c = Math.min(1, Math.max(0, r - Math.hypot(dx, dy) + 0.5)); if (c > 0) { const i = w(Math.floor(y) + dy) * N + w(Math.floor(x) + dx); R[i] += (lum - R[i]) * c; }
    }
  }
  // a crack's dot at (x, y), wide px across; v: under CRACK[1] it gets thinner and is gone
  yield; const ramp = TAR.RAMP; const dot = (x, y, wide, v) => {
    const e = Math.ceil(wide / 2 + ramp), xi = Math.floor(x), yi = Math.floor(y);
    for (let dy = -e; dy <= e; dy++) for (let dx = -e; dx <= e; dx++) { const c = v * Math.min(1, Math.max(0, 1 + (wide / 2 - 0.5 * u - Math.hypot(xi + dx + 0.5 - x, yi + dy + 0.5 - y)) / ramp)), i = w(yi + dy) * N + w(xi + dx); if (c > G[i]) G[i] = c; }
  };
  // down the road: three that wander and close on themselves, so they run on from tile to tile
  for (let k = 0; k < 3; k++) for (let s = 0; s < N * 2; s++) {
    const a = s / (N * 2), y = N * ((k + 0.5) / 3 + 0.1 * (noise(a * 3, k, 3, 31) - 0.5) + 0.05 * (noise(a * 13, k, 13, 32) - 0.5) + 0.02 * (noise(a * 60, k, 60, 33) - 0.5) + 0.007 * (noise(a * 170, k, 170, 36) - 0.5)), on = noise(a * 5, k, 5, 34);
    if (on > 0.38) dot(a * N, y, (0.7 + 0.8 * noise(a * 9, k, 9, 35)) * u, Math.min(1, 0.6 + (on - 0.38) * 5));
  }
  // over it, and branching off: jagged, but keeping their way
  for (let k = 0; k < 9; k++) {
    let x = hash(k, 41) * N, y = hash(k, 42) * N, q = (hash(k, 43) < 0.6 ? Math.PI / 2 : 0.6) + (hash(k, 44) - 0.5) * 0.7; const way = q, len = (60 + 190 * hash(k, 45)) * u;
    for (let s = 0; s < len; s += 0.6) { const jag = 3.2 * u * (noise(s / (4 * u), k, 4096, 47) - 0.5); dot(x - Math.sin(q) * jag, y + Math.cos(q) * jag, (1.6 - s / len) * u, 1 - 0.18 * s / len); q += ((hash(k * 997 + Math.floor(s / (7 * u)), 46) - 0.5) * 0.12 + (way - q) * 0.02) / u; x += Math.cos(q) * 0.6; y += Math.sin(q) * 0.6; }
  }
  // crazed: cells of a hand's width or two, their edges cracked, some more and some not at all, and none of them straight
  for (const [cx, cy, r] of [[0.24, 0.3, 0.1], [0.7, 0.78, 0.075]]) {
    const pts = []; for (let k = 0; k < 640; k++) pts.push([(cx + (hash(k, cx * 100 | 0) - 0.5) * r * 2.6) * N, (cy + (hash(k, cy * 100 | 0) - 0.5) * r * 2.6) * N]);
    yield; const e = Math.ceil(r * N);
    for (let dy = -e; dy <= e; dy++) for (let dx = -e; dx <= e; dx++) {
      const f = 1 - Math.hypot(dx, dy) / e - 0.55 * noise((dx + e) / e * 2.5, (dy + e) / e * 2.5, 50, cx * 100 | 0); if (f <= 0) continue;
      const x = Math.floor(cx * N) + dx, y = Math.floor(cy * N) + dy, wx = x + 3.4 * u * (noise(x / N * 64, y / N * 64, 64, 51) - 0.5), wy = y + 3.4 * u * (noise(x / N * 64, y / N * 64, 64, 52) - 0.5); let a = 1e9, b = 1e9, P = 0, Q = 0;
      for (let k = 0; k < pts.length; k++) { const X = pts[k][0] - wx, Y = pts[k][1] - wy, d = X * X + Y * Y; if (d < a) { b = a; Q = P; a = d; P = k; } else if (d < b) { b = d; Q = k; } }
      // (how far off the edge between its two nearest cells is)
      const off = (b - a) / (2 * Math.max(1, Math.hypot(pts[P][0] - pts[Q][0], pts[P][1] - pts[Q][1]))), much = hash(Math.min(P, Q) * 997 + Math.max(P, Q), 53) < 0.2 ? 0.6 : 1, v = Math.min(1, much, 0.7 + f * 1.1) * Math.min(1, Math.max(0, 1 - off / ramp)), i = w(y) * N + w(x); if (v > G[i]) G[i] = v;
    }
  }
  // patches: cut with a saw, so straight, their corners a little round, and sealed with a brush of tar: a band that wanders, now wide, now thin, and
  // here and there has gone
  for (const [k, [x0, y0, x1, y1]] of [[0.52, 0.12, 0.78, 0.27], [0.06, 0.62, 0.2, 0.86], [0.86, 0.5, 0.95, 0.58]].entries()) for (let y = Math.floor(y0 * N); y < y1 * N; y++) for (let x = Math.floor(x0 * N); x < x1 * N; x++) {
    const i = y * N + x, dx = Math.min(x - x0 * N, x1 * N - x), dy = Math.min(y - y0 * N, y1 * N - y), r = 7 * u, d = dx < r && dy < r ? r - Math.hypot(r - dx, r - dy) : Math.min(dx, dy); A[i] = Math.min(1, Math.max(0, d)); if (d < 0) continue;
    const a = x / N, b = y / N, off = (noise(a * 46, b * 46, 46, 61 + k) - 0.5) * 2.4 * u, much = noise(a * 21, b * 21, 21, 64 + k) * 1.3 - 0.3, band = Math.max(0, Math.abs(d - 1.5 * u - off) - (0.05 + 0.85 * Math.max(0, much)) * u); G[i] = Math.max(Math.min(1, 0.86 + much * 0.3 - 0.86 * Math.max(0, 0.12 - much) * 4) - band / ramp, 0);
  }
  yield; const out = new Uint8Array(n2 * 4);
  [[R, 0], [B, 2]].forEach(([F, c]) => {   // these average a half after clipping
    let shift = 0; for (let k = 0; k < 6; k++) { let s = 0; for (let i = 0; i < n2; i++) s += Math.min(1, Math.max(0, F[i] + shift)); shift += 0.5 - s / n2; }
    for (let i = 0; i < n2; i++) out[i * 4 + c] = Math.round(Math.min(1, Math.max(0, F[i] + shift)) * 255);
  });
  for (let i = 0; i < n2; i++) { out[i * 4 + 1] = Math.round(G[i] * 255); out[i * 4 + 3] = Math.round(A[i] * 255); }
  return out;
}
export function paintTar(N, chips) { const it = tarSteps(N, chips); let r; do r = it.next(); while (!r.done); return r.value; }
