// The floor of a wood up close, painted here in code once (no download) as a tiling sheet M metres across, which the
// ground wears under the trees (src/groundcover.js LITTER_MAP):
//   R  under conifers: fallen needles lying every way over dark mould, with cones
//   G  under broad-leaved trees: fallen leaves over one another, flat, curled and rotted
//   B  which leaf: tan (0) to red-brown (1)
//   A  twigs and strips of bark, grey (0 elsewhere)
// R and G each average a half, so the floor keeps its colour. Both are heaped and thin in places a step or two wide: that is
// what still shows some way ahead, where single needles are long lost. No light is painted in, only what lies over what.
// (Kept apart from three.js: the tile worker runs it.)
export const FLOOR = { SIZE: 1024, M: 3.2, NEEDLES: 42000, LEAVES: 8000, SCRAPS: 0.4, LOBED: 0.35, SHADE: 0.5, CONES: 26, TWIGS: 70, HEAP: 0.75 };
const hash = (i, k = 0) => { let h = (i * 374761393 + k * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const wrap = (v, n) => ((v % n) + n) % n;
function noise(x, y, per, seed) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), at = (a, b) => hash(wrap(a, per) * 57 + wrap(b, per) * 1013, seed);
  return (at(xi, yi) * (1 - sx) + at(xi + 1, yi) * sx) * (1 - sy) + (at(xi, yi + 1) * (1 - sx) + at(xi + 1, yi + 1) * sx) * sy;
}
// (a piece at a time: the worker answers a ride's ground in between)
export function paintFloor(N) { const it = floorSteps(N); let r; do r = it.next(); while (!r.done); return r.value; }
export function* floorSteps(N = FLOOR.SIZE) {
  const n2 = N * N, u = N / 512, R = new Float32Array(n2), G = new Float32Array(n2), B = new Float32Array(n2), A = new Float32Array(n2), heap = new Float32Array(n2);
  for (let y = 0; y < N; y++) { if (y % 64 === 0) yield; for (let x = 0; x < N; x++) {
    const i = y * N + x, a = x / N, b = y / N, h = 0.36 * noise(a * 5, b * 5, 5, 1) + 0.34 * noise(a * 11, b * 11, 11, 2) + 0.3 * noise(a * 23, b * 23, 23, 3), g = noise(a * 128, b * 128, 128, 4);
    heap[i] = h; R[i] = 0.1 + 0.14 * g; G[i] = 0.05 + 0.1 * g; B[i] = 0.5;
  }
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
    if (k % 4000 === 0) yield;
    const x = hash(k, 11) * N, y = hash(k, 12) * N, h = heap[wrap(Math.floor(y), N) * N + wrap(Math.floor(x), N)]; if (hash(k, 13) > (h - 0.22) * 2.6) continue;
    const v = 0.16 + 0.78 * hash(k, 14) ** 1.5 + (k / FLOOR.NEEDLES - 0.5) * 0.2;
    line(x, y, (3 + 6.5 * hash(k, 15) ** 1.5) * u, hash(k, 16) * 6.283, (hash(k, 17) - 0.5) * 0.06, 0.68 * u, (i, c) => { R[i] += (v - R[i]) * c * 0.85; });
  }
  // leaves, the oldest first: small dark scraps all over, rotting into the mould, and on them the whole ones, each year's
  // paler than the last. An oval with a tip, or (LOBED of them) wavy-edged like an oak's; a rib down the middle; cupped, so
  // one half is lighter than the other; and its shade on what lies under it, all to one side: that is what lifts it off the ground
  for (let k = 0; k < FLOOR.LEAVES; k++) {
    if (k % 600 === 0) yield;
    const old = 1 - k / FLOOR.LEAVES, scrap = old > 1 - FLOOR.SCRAPS, x = hash(k, 21) * N, y = hash(k, 22) * N, h = heap[wrap(Math.floor(y), N) * N + wrap(Math.floor(x), N)]; if (!scrap && hash(k, 28) > (h - 0.12) * 2.6) continue;
    const r = (scrap ? 1.8 + 2.4 * hash(k, 23) : 3 + 4.6 * hash(k, 23) ** 1.6) * u, lobed = !scrap && hash(k, 30) < FLOOR.LOBED, thin = (lobed ? 0.52 : 0.34) + 0.26 * hash(k, 24), a = hash(k, 25) * 6.283, ca = Math.cos(a), sa = Math.sin(a), curl = (hash(k, 26) - 0.5) * 0.8, e = Math.ceil(r * 1.2 + 2.5 * u);
    const hue = Math.min(1, Math.max(0, 0.5 + (hash(k, 27) - 0.5) * 1.5)), v = scrap ? 0.07 + 0.2 * hash(k, 29) : (0.15 + 0.68 * hash(k, 29) ** 1.45) * (1 - 0.4 * old), cup = (0.25 + 0.35 * hash(k, 33)) * (hash(k, 34) < 0.5 ? -1 : 1);
    const long = scrap ? r : r + 1.7 * u, half = (thin + Math.abs(curl)) * r + 2.3 * u;
    // how far inside its outline a spot is (dots; below 0: outside); across: where it lies from the rib to the edge
    let across = 0; const inside = (dx, dy) => { const px = (dx * ca + dy * sa) / r; if (px <= -1 || px >= 1) return -1; across = (dy * ca - dx * sa) / r + curl * px * px; return (thin * (1 - px * px) ** 0.75 * (lobed ? 0.78 + 0.26 * Math.cos(px * 8.5 + 0.6) : 1) - Math.abs(across)) * r; };
    for (let dy = -e; dy <= e; dy++) for (let dx = -e; dx <= e; dx++) {
      if (Math.abs(dy * ca - dx * sa) > half || Math.abs(dx * ca + dy * sa) > long) continue;
      const i = wrap(Math.floor(y) + dy, N) * N + wrap(Math.floor(x) + dx, N), d = inside(dx, dy), py = across;
      if (d <= 0) { if (!scrap && d > -2.4 * u) { const ds = inside(dx - 1.6 * u, dy - 1.6 * u); if (ds > 0) G[i] *= 1 - FLOOR.SHADE * Math.min(1, ds); } continue; }
      const c = Math.min(1, d), rib = Math.abs(py) * r < 0.5 * u ? 1.25 : 1;
      G[i] += (v * (1 + cup * py / thin) * rib - G[i]) * c; B[i] += (hue - B[i]) * c;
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
  for (let i = 0; i < n2; i++) { const k = Math.max(0.3, 1 + FLOOR.HEAP * 4 * (heap[i] - 0.5)); R[i] *= k; G[i] *= 0.3 + 0.7 * k; }
  const out = new Uint8Array(n2 * 4);
  // (needles and leaves: the palest closer together, or whole heaps of them came out one flat tone)
  for (const [F, c] of [[R, 0], [G, 1], [B, 2]]) {
    yield;
    const to = c < 2 ? (v) => 1 - Math.exp(-v) : (v) => Math.min(1, Math.max(0, v));
    let gain = 1; for (let k = 0; k < 8; k++) { let s = 0, n = 0; for (let i = 0; i < n2; i += 7, n++) s += to(F[i] * gain); gain *= 0.5 / (s / n); }
    for (let i = 0; i < n2; i++) out[i * 4 + c] = Math.round(to(F[i] * gain) * 255);
  }
  for (let i = 0; i < n2; i++) out[i * 4 + 3] = Math.round(A[i] * 255);
  return out;
}
