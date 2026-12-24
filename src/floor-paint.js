// The floor of a wood up close, painted here in code once (no download) as a tiling sheet M metres across, which the
// ground wears under the trees (src/groundcover.js LITTER_MAP):
//   R  under conifers: fallen needles lying every way over dark mould, with cones
//   G  under broad-leaved trees: fallen leaves over one another, flat, curled and rotted
//   B  which leaf: tan (0) to red-brown (1)
//   A  twigs and strips of bark, grey (0 elsewhere)
// R and G each average a half, so the floor keeps its colour. Both are heaped and thin in places a step or two wide: that is
// what still shows some way ahead, where single needles are long lost. No light is painted in, only what lies over what.
// (Kept apart from three.js: the tile worker runs it.)
export const FLOOR = { SIZE: 512, M: 3.2, NEEDLES: 15000, LEAVES: 3400, CONES: 26, TWIGS: 70, HEAP: 0.75 };
const hash = (i, k = 0) => { let h = (i * 374761393 + k * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const wrap = (v, n) => ((v % n) + n) % n;
function noise(x, y, per, seed) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), at = (a, b) => hash(wrap(a, per) * 57 + wrap(b, per) * 1013, seed);
  return (at(xi, yi) * (1 - sx) + at(xi + 1, yi) * sx) * (1 - sy) + (at(xi, yi + 1) * (1 - sx) + at(xi + 1, yi + 1) * sx) * sy;
}
export function paintFloor(N = FLOOR.SIZE) {
  const n2 = N * N, u = N / 512, R = new Float32Array(n2), G = new Float32Array(n2), B = new Float32Array(n2), A = new Float32Array(n2), heap = new Float32Array(n2);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, a = x / N, b = y / N, h = 0.36 * noise(a * 5, b * 5, 5, 1) + 0.34 * noise(a * 11, b * 11, 11, 2) + 0.3 * noise(a * 23, b * 23, 23, 3), g = noise(a * 128, b * 128, 128, 4);
    heap[i] = h; R[i] = 0.1 + 0.14 * g; G[i] = 0.1 + 0.12 * g; B[i] = 0.5;
  }
  // a line from (x, y), bending a little, `wide` dots across; put(i, k: 0 .. 1 how much of the dot it covers, t: along it)
  const line = (x, y, len, a, bend, wide, put) => {
    const n = Math.ceil(len), e = Math.ceil(wide / 2);
    for (let s = 0; s <= n; s++) {
      const X = Math.floor(x), Y = Math.floor(y);
      for (let dy = -e; dy <= e; dy++) for (let dx = -e; dx <= e; dx++) { const d = Math.abs((X + dx + 0.5 - x) * -Math.sin(a) + (Y + dy + 0.5 - y) * Math.cos(a)), k = Math.min(1, wide / 2 + 0.5 - d); if (k > 0) put(wrap(Y + dy, N) * N + wrap(X + dx, N), k, s / n); }
      x += Math.cos(a); y += Math.sin(a); a += bend;
    }
  };
  // needles: most where they have heaped up
  for (let k = 0; k < FLOOR.NEEDLES; k++) {
    const x = hash(k, 11) * N, y = hash(k, 12) * N, h = heap[wrap(Math.floor(y), N) * N + wrap(Math.floor(x), N)]; if (hash(k, 13) > (h - 0.22) * 2.6) continue;
    const v = 0.3 + 0.55 * hash(k, 14) ** 1.4 + (k / FLOOR.NEEDLES - 0.5) * 0.2;
    line(x, y, (5 + 8 * hash(k, 15)) * u, hash(k, 16) * 6.283, (hash(k, 17) - 0.5) * 0.06, 1.1 * u, (i, c) => { R[i] += (v - R[i]) * c * 0.85; });
  }
  // leaves: an oval with a tip, a rib down its middle, darker underneath along one side where it stands off the ground
  for (let k = 0; k < FLOOR.LEAVES; k++) {
    const x = hash(k, 21) * N, y = hash(k, 22) * N, r = (4.2 + 4.8 * hash(k, 23)) * u, thin = 0.42 + 0.3 * hash(k, 24), a = hash(k, 25) * 6.283, ca = Math.cos(a), sa = Math.sin(a), curl = (hash(k, 26) - 0.5) * 0.7, old = 1 - k / FLOOR.LEAVES, e = Math.ceil(r * 1.3), hue = hash(k, 27);
    const h = heap[wrap(Math.floor(y), N) * N + wrap(Math.floor(x), N)]; if (hash(k, 28) > (h - 0.16) * 2.9) continue;
    const v = (0.34 + 0.5 * hash(k, 29)) * (1 - 0.35 * old);
    for (let dy = -e; dy <= e; dy++) for (let dx = -e; dx <= e; dx++) {
      const i = wrap(Math.floor(y) + dy, N) * N + wrap(Math.floor(x) + dx, N), px = (dx * ca + dy * sa) / r, py = (dy * ca - dx * sa) / r + curl * px * px, w = thin * Math.max(0, 1 - px * px) ** 0.75, d = (w - Math.abs(py)) * r;
      if (Math.abs(px) < 1.05 && d > -1.6 * u && d < 0) G[i] *= 0.78;      // its shade on what lies under it
      if (d <= 0) continue; const c = Math.min(1, d);
      G[i] += (v * (1 + 0.35 * py / thin) * (Math.abs(py) * r < 0.55 * u ? 1.22 : 1) - G[i]) * c; B[i] += (hue - B[i]) * c;
    }
  }
  // cones: scales across a short thick body
  for (let k = 0; k < FLOOR.CONES; k++) {
    const x = hash(k, 31) * N, y = hash(k, 32) * N, r = (4.5 + 3 * hash(k, 33)) * u, a = hash(k, 34) * 6.283, ca = Math.cos(a), sa = Math.sin(a), e = Math.ceil(r + 2);
    for (let dy = -e; dy <= e; dy++) for (let dx = -e; dx <= e; dx++) {
      const i = wrap(Math.floor(y) + dy, N) * N + wrap(Math.floor(x) + dx, N), px = (dx * ca + dy * sa) / r, py = (dy * ca - dx * sa) / (r * 0.55), d = (1 - Math.hypot(px, py)) * r * 0.55; if (d < -1.6 * u) continue;
      if (d < 0) { R[i] *= 0.6; continue; } R[i] = 0.26 + 0.4 * wrap(px * 3.2 + Math.abs(py) * 0.8 + (Math.floor(py * 2) & 1) * 0.5, 1);
    }
  }
  // twigs and bark, over both
  for (let k = 0; k < FLOOR.TWIGS; k++) {
    const v = 0.36 + 0.4 * hash(k, 41), wide = (1.2 + 2.4 * hash(k, 42) ** 3) * u, x = hash(k, 43) * N, y = hash(k, 44) * N, a = hash(k, 45) * 6.283, len = (12 + 60 * hash(k, 46) ** 2) * u, bend = (hash(k, 47) - 0.5) * 0.03;
    line(x + 1.2 * u, y + 1.2 * u, len, a, bend, wide, (i, c) => { R[i] *= 1 - 0.35 * c / Math.max(1, wide); G[i] *= 1 - 0.35 * c / Math.max(1, wide); });
    line(x, y, len, a, bend, wide, (i, c, t) => { c *= t > 0.9 ? 0.5 : 1; R[i] += (v - R[i]) * c; G[i] += (v - G[i]) * c; A[i] = Math.max(A[i], c); });
  }
  // heaped and thin
  for (let i = 0; i < n2; i++) { const k = Math.max(0.3, 1 + FLOOR.HEAP * 4 * (heap[i] - 0.5)); R[i] *= k; G[i] *= k; }
  const out = new Uint8Array(n2 * 4);
  [[R, 0], [G, 1], [B, 2]].forEach(([F, c]) => {
    let gain = 1; for (let k = 0; k < 8; k++) { let s = 0; for (let i = 0; i < n2; i++) s += Math.min(1, Math.max(0, F[i] * gain)); gain *= 0.5 / (s / n2); }
    for (let i = 0; i < n2; i++) out[i * 4 + c] = Math.round(Math.min(1, Math.max(0, F[i] * gain)) * 255);
  });
  for (let i = 0; i < n2; i++) out[i * 4 + 3] = Math.round(A[i] * 255);
  return out;
}
