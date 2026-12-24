// The clouds, painted here in code once (no download) and only looked up while you ride. Pure, so the tile worker can run
// it and the tests can look at it; src/clouds.js wears it, src/scene.js draws the sky with it. Two pictures in one job:
//   puffs  the heaps of fair weather as you see them from the ground, in a strip half way round the sky (it repeats behind
//          you): flat grey bases, billows on top, many small ones low over the horizon and a few big ones above.
//          R, G  which way the billow faces, right and up (a half: straight at you), so any sun can light it
//          B     how open to the sky it is: dark at the base and in the folds, 1 on top
//          A     how far inside the edge, 0 outside: the sky's shader cuts it off crisply, frayed by the veil
//   veil   thin high cloud, the grey deck of a dull day and the fraying of the puffs' edges: tiling noise. R: the veil; G: a finer one
export const CLOUDP = { W: 1024, H: 256, UP: Math.PI / 4, N: 44, LOW: 0.035, HIGH: 0.5, EDGE: 7, VEIL: 256, UNITS: 16 };
const hash = (i, k = 0) => { let h = (i * 374761393 + k * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// value noise of four octaves, 0..1, repeating every UNITS of its own units
export function paintVeil(N = CLOUDP.VEIL) {
  const px = new Uint8Array(N * N * 2), sum = new Float32Array(N * N * 2);
  for (let o = 0; o < 4; o++) {
    const per = CLOUDP.UNITS << o;
    const lat = new Float32Array(per * per); for (let i = 0; i < per * per; i++) lat[i] = hash(i, 60 + o);
    const amp = 0.53 / (1 << o), fine = o ? 0.57 / (1 << (o - 1)) : 0;
    for (let y = 0; y < N; y++) {
      const v = (y / N) * per, yi = Math.floor(v), fy = v - yi, sy = fy * fy * (3 - 2 * fy), a = yi * per, b = ((yi + 1) % per) * per;
      for (let x = 0; x < N; x++) {
        const u = (x / N) * per, xi = Math.floor(u), fx = u - xi, sx = fx * fx * (3 - 2 * fx), x1 = (xi + 1) % per;
        const v0 = (lat[a + xi] * (1 - sx) + lat[a + x1] * sx) * (1 - sy) + (lat[b + xi] * (1 - sx) + lat[b + x1] * sx) * sy, i = (y * N + x) * 2;
        sum[i] += amp * v0; sum[i + 1] += fine * v0;
      }
    }
  }
  for (let i = 0; i < px.length; i++) px[i] = Math.round(Math.min(1, sum[i]) * 255);
  return px;
}

// how much of the narrower of two clouds is over or under the other, 0..1 (0 too where there is clear sky between them)
export function stacked(a, b) {
  const [lo, hi] = a.y < b.y ? [a, b] : [b, a]; if (hi.y > lo.y + lo.h * 1.25 + 3) return 0;
  const d = Math.abs(((a.x - b.x + CLOUDP.W * 1.5) % CLOUDP.W) - CLOUDP.W / 2); return Math.min(1, Math.max(0, (a.w + b.w) / 2 - d) / Math.min(a.w, b.w));
}
// where the heaps stand, the farthest (lowest) first: { x, y: middle of the base, w, h }, texels
export function cloudPlan() {
  const { W, H, UP, N, LOW, HIGH } = CLOUDP, per = H / UP, out = [];
  for (let i = 0; i < N; i++) {
    const k = i / (N - 1), e = LOW + (HIGH - LOW) * k ** 2.1, far = Math.sin(e);
    // all the bases are at one height, so a cloud lower in the sky is farther off and smaller
    const w = Math.min(0.5, far * (0.7 + 1.5 * hash(i, 1) ** 2) + 0.03) * per, h = Math.min(w * (0.34 + 0.3 * hash(i, 2)), H - 4 - e * per);
    // ... and none stands on another's head, or the two are a mushroom: moved along to the nearest gap, the smallest overlap if there is none
    const c = { x: 0, y: e * per, w, h }, x0 = (i * 0.618034 + (hash(i, 3) - 0.5) * 0.12) % 1; let best = 0, least = Infinity;
    for (let q = 0; q < 48 && least > 0; q++) { const at = (((x0 + (q % 2 ? 1 : -1) * Math.ceil(q / 2) / 48) % 1) + 1) % 1; c.x = at * W; let v = 0; for (const o of out) v += stacked(o, c); if (v < least - 1e-9) { least = v; best = c.x; } }
    c.x = best; out.push(c);
  }
  return out;
}
export function paintPuffs() {
  const { W, H, EDGE } = CLOUDP, px = new Uint8Array(W * H * 4);
  for (let i = 0; i < px.length; i += 4) { px[i] = px[i + 1] = 128; px[i + 2] = 255; }
  cloudPlan().forEach((c, q) => {
    // billows: heaps stacked under a lumpy outline, each with smaller ones breaking out of its upper side
    const balls = [], n = Math.max(6, Math.round(9 * c.w / c.h * 0.8)), lump = hash(q, 4) * 6.28;
    for (let i = 0; i < n; i++) {
      const u = (i + hash(q * 64 + i, 5)) / n * 2 - 1, env = Math.max(0.12, (1 - u * u) ** 0.8 * (0.72 + 0.28 * Math.sin(u * 4.6 + lump)));
      const r = c.h * (0.17 + 0.15 * hash(q * 64 + i, 6)) * (0.55 + 0.45 * env), top = Math.max(r * 0.5, env * c.h - r), y = top * Math.sqrt(hash(q * 64 + i, 7)), x = u * (c.w / 2 - r);
      for (const [bx, by, br, bz] of [[x, y, r, 0], [x * 0.96, y * 0.45, r * 1.05, -r * 0.2]]) {
        balls.push([bx, by, br, bz]);
        for (let j = 0; j < 6; j++) { const a = -0.35 + 3.84 * (j + hash(q * 512 + i * 8 + j, 8)) / 6, s = br * (0.3 + 0.25 * hash(q * 512 + i * 8 + j, 9)); balls.push([bx + Math.cos(a) * br * 0.86, by + Math.sin(a) * br * 0.86, s, bz + br * (0.1 + 0.5 * hash(q * 512 + i * 8 + j, 10))]); }
      }
    }
    // the nearest ball at every texel of the box round it
    const x0 = Math.floor(-c.w / 2 - 6), y0 = Math.max(0, Math.floor(c.y - 2)), bw = Math.ceil(c.w + 12), bh = Math.min(H - 1, Math.ceil(c.y + c.h * 1.15 + 4)) - y0, Z = new Float32Array(bw * bh).fill(-1e9), I = new Int16Array(bw * bh), E = new Float32Array(bw * bh);
    balls.forEach(([bx, by, r, bz], b) => {
      const cx = bx - x0, cy = by + c.y - y0;
      for (let y = Math.max(0, Math.ceil(cy - r)); y < Math.min(bh, cy + r); y++) for (let x = Math.max(0, Math.ceil(cx - r)); x < Math.min(bw, cx + r); x++) {
        const d2 = (x - cx) ** 2 + (y - cy) ** 2; if (d2 >= r * r) continue;
        const i = y * bw + x, z = bz + Math.sqrt(r * r - d2), e = r - Math.sqrt(d2); if (z > Z[i]) { Z[i] = z; I[i] = b; } if (e > E[i]) E[i] = e;
      }
    });
    // which way each texel faces and how open it is, softened: the folds between billows are not seams
    const F = new Float32Array(bw * bh * 3), T = new Float32Array(bw * bh * 3), R = Math.max(1, Math.round(c.h * 0.045));
    for (let i = 0; i < I.length; i++) if (E[i]) { const [bx, by, r, bz] = balls[I[i]], x = i % bw, y = (i - x) / bw; F[i * 3] = (x + x0 - bx) / r; F[i * 3 + 1] = (y + y0 - c.y - by) / r; F[i * 3 + 2] = Math.min(1, Math.max(0, (Z[i] - bz) / r)); }
    for (const [from, to, step, len] of [[F, T, 1, bw], [T, F, bw, bh]]) for (let i = 0; i < I.length; i++) {
      if (!E[i]) continue; const at = step === 1 ? i % bw : Math.floor(i / bw); let n = 0, a = 0, b = 0, d = 0;
      for (let k = Math.max(-R, -at); k <= R && at + k < len; k++) { const j = i + k * step; if (E[j]) { n++; a += from[j * 3]; b += from[j * 3 + 1]; d += from[j * 3 + 2]; } }
      to[i * 3] = a / n; to[i * 3 + 1] = b / n; to[i * 3 + 2] = d / n;
    }
    const soft = Math.min(EDGE, c.h * 0.2);
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
      const i = y * bw + x; if (!E[i]) continue;
      const up = y + y0 - c.y, a = Math.min(1, E[i] / soft) * Math.min(1, Math.max(0, (up + 1.5) / Math.max(1.5, c.h * 0.08))); if (a <= 0) continue;   // (flat underneath)
      const nx = F[i * 3], ny = F[i * 3 + 1], fold = F[i * 3 + 2], open = Math.min(1, Math.max(0, up / c.h)) ** 0.7 * (0.72 + 0.28 * fold);
      const X = ((Math.round(c.x) + x + x0) % W + W) % W, k = ((y + y0) * W + X) * 4, t = Math.min(1, a * 1.6);
      px[k] += (128 + nx * 120 - px[k]) * t; px[k + 1] += (128 + ny * 120 - px[k + 1]) * t; px[k + 2] += (open * 255 - px[k + 2]) * t; px[k + 3] = Math.max(px[k + 3], a * 255);
    }
  });
  return px;
}
