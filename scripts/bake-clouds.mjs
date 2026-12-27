// Bakes the sky's fair-weather clouds into data/clouds.webp:  node scripts/bake-clouds.mjs [out.webp]
// Each heap of src/cloudpaint.js's plan is built as a volume (towers of billows on a flat base, broken up by cellular noise),
// lit from six sides with the light scattered on inside it, and looked at from the ground in true perspective. What is kept
// for every texel is how bright it gets for light from any side, so one picture does for every hour of the day.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { cpus } from 'node:os';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { writeFileSync } from 'node:fs';
import { CLOUDP, SHEET } from '../src/cloudpaint.js';

const { W, H, UP } = CLOUDP, PER = H / UP;   // texels a radian
const hash = (i, k = 0) => { let h = (i * 374761393 + k * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
// how much of the narrower of two clouds is over or under the other, 0..1 (0 too where there is clear sky between them)
export function stacked(a, b) {
  const [lo, hi] = a.y < b.y ? [a, b] : [b, a]; if (hi.y > lo.y + lo.h * 1.25 + 3) return 0;
  const d = Math.abs(((a.x - b.x + CLOUDP.W * 1.5) % CLOUDP.W) - CLOUDP.W / 2); return Math.min(1, Math.max(0, (a.w + b.w) / 2 - d) / Math.min(a.w, b.w));
}
// ... and how nearly one stands right over the other's middle with a little sky between them, 0..1: several of those are a totem pole
export function inLine(a, b) {
  const [lo, hi] = a.y < b.y ? [a, b] : [b, a], gap = hi.y - lo.y - lo.h; if (gap > 1.6 * hi.h) return 0;
  const d = Math.abs(((a.x - b.x + CLOUDP.W * 1.5) % CLOUDP.W) - CLOUDP.W / 2), near = 0.25 * (a.w + b.w); return d < near ? 1 - d / near : 0;
}
// moves cloud c along to the place nearest to x0 (0..1 of the strip) where it is over and under nobody of `all`, or the best there is
function settle(c, x0, all) {
  let best = c.x, least = Infinity; for (let q = 0; q < 96 && least > 0; q++) { c.x = ((((x0 + (q % 2 ? 1 : -1) * Math.ceil(q / 2) / 96) % 1) + 1) % 1) * CLOUDP.W; let v = 0; for (const o of all) if (o !== c) v += stacked(o, c) + 0.6 * inLine(o, c); if (v < least - 1e-9) { least = v; best = c.x; } }
  c.x = best;
}
// Fair-weather clouds do not stand about evenly: they grow in groups, over warm ground, with open sky between the groups. How
// many there are at a place (x, z: over the ground, in heights of the bases), 0..1. It comes round again after half a turn
const grows = (az, r) => { let v = 0; for (let k = 1; k < 4; k++) v += Math.sin(az * 2 * k + r * (0.9 + 0.5 * k) * (k % 2 ? 1 : -1) + hash(k, 21) * 6.28) / k; return clamp(0.5 + v * 0.42); };
// where the heaps stand, the farthest (lowest) first: { x, y: middle of the base, w, h, size, ragged }, texels; size: its width in heights of the bases
export function cloudPlan() {
  const { W, H, N, LOW, HIGH } = CLOUDP, FAR = 1 / Math.tan(LOW), NEAR = 1 / Math.tan(HIGH), out = [];
  for (let i = 0, t = 0; i < N && t < 4000; t++) {
    // as thick on the ground everywhere (so there are more of them the farther one looks; the farthest, which only fill the haze, thinned out), all bases at one height
    const r = NEAR + (FAR - NEAR) * ((t * 0.7548777 + 0.5) % 1) ** 0.95, u = (t * 0.5698403 + 0.5) % 1, e = Math.atan(1 / r); if (hash(t, 1) > grows(u * Math.PI, r) ** 2.2) continue;
    // few great ones, many small; and scraps of torn cloud that come and go
    const ragged = hash(t, 2) < 0.24, size = ragged ? 0.3 + 0.5 * hash(t, 3) : 0.45 + 2 * hash(t, 3) ** 2.3, w = Math.min(0.62, 2 * Math.atan(size / 2 / Math.hypot(r, 1))) * PER, tall = ragged ? 0.2 + 0.16 * hash(t, 4) : 0.17 + 0.25 * hash(t, 4) ** 1.3;
    const c = { x: u * W, y: e * PER, w, h: Math.min(w * tall, H - 6 - e * PER), size, ragged, seed: t };
    // high up, where each is seen for itself, none stands on another's head, or the two are a mushroom
    if (e > CLOUDP.CLEAR) settle(c, u, out.filter((o) => o.y > CLOUDP.CLEAR * PER * 0.7)); out.push(c); i++;
  }
  const high = out.filter((o) => o.y > CLOUDP.CLEAR * PER); for (let t = 0; t < 4; t++) for (const c of high) settle(c, c.x / W, high);
  return out.sort((a, b) => a.y - b.y);
}
const h3 = (x, y, z, k) => hash((x * 73856093) ^ (y * 19349663) ^ (z * 83492791), k);
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v), ss = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
// cellular noise: 1 in the middle of a billow, 0 in the crease between two
function billow(x, y, z, k) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z); let m = 9;
  for (let c = -1; c < 2; c++) for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) {
    const i = X + a, j = Y + b, l = Z + c, dx = i + h3(i, j, l, k) - x, dy = j + h3(i, j, l, k + 1) - y, dz = l + h3(i, j, l, k + 2) - z, d = dx * dx + dy * dy + dz * dz; if (d < m) m = d;
  }
  return 1 - Math.min(1, Math.sqrt(m));
}

// one cloud, in its own axes: x right, y up from its base, z toward us, its width 1. `cells` voxels across.
// size: how wide it is in heights of the bases. A billow is as big on a small cloud as on a great one, so the great one has more of them
export function buildCloud(q, tall, cells, size = 1.2, ragged = false) {
  const S = 1 / cells, deep = 0.56, pad = 0.1;
  const nx = Math.ceil((1 + 2 * pad) * cells), ny = Math.ceil((tall * 1.12 + pad * 0.6) * cells), nz = Math.ceil((deep + 2 * pad) * cells), ox = -0.5 - pad, oy = -pad * 0.5, oz = -deep / 2 - pad;
  // towers under a lumpy outline, each a stack of billows that gets narrower
  const many = clamp(Math.sqrt(size / 1.2), 0.62, 1.4), balls = [], n = Math.max(6, Math.round(3.4 / tall * many)), lump = hash(q, 4) * 6.28;
  for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) {
    const u = (i + hash(q * 64 + i * 3 + j, 5)) / n * 2 - 1, w = (j - 1) * 0.62 + (hash(q * 64 + i * 3 + j, 11) - 0.5) * 0.4, in2 = u * u + w * w; if (in2 > 1) continue;
    const env = Math.min(1, (1 - in2) ** 0.4 * (0.68 + 0.32 * Math.sin(u * (3 + 4 * hash(q, 16)) + lump + w * 2)) * (1 + 0.6 * (hash(q, 17) - 0.5) * u) * (0.76 + 0.3 * hash(q * 64 + i * 3 + j, 12)) * (j === 1 ? 1.1 : 0.85)), top = Math.max(0.05, env * tall), R = Math.min(0.15, tall * 0.42) / many ** 0.6 * (0.5 + 0.5 * env) * (0.85 + 0.3 * hash(q * 64 + i * 3 + j, 13));
    for (let y = R * 0.35, r = R, s = 0; s < 12; s++) {
      if (y + r > top && s) r = Math.max(R * 0.6, top - y);
      balls.push([u * (0.5 - R) + (hash(q * 999 + i * 97 + j * 31 + s, 14) - 0.5) * R * 0.7, y, w * (deep / 2 - R * 0.6) + (hash(q * 999 + i * 97 + j * 31 + s, 15) - 0.5) * R * 0.7, r]);
      y += r * 0.75; r = Math.max(R * 0.55, r * 0.86); if (y > top) break;
    }
  }
  const D = new Float32Array(nx * ny * nz), k = 0.035, amp = (ragged ? 0.15 : 0.115) / many, f0 = (ragged ? 6 : 8.5) * many;
  const near = balls.map((b) => [...b, (b[3] + amp + 0.09) ** 2]);
  for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    const px = ox + x * S, py = oy + y * S, pz = oz + z * S; let d = 1;
    for (const b of near) { const dx = px - b[0], dy = py - b[1], dz = pz - b[2], l2 = dx * dx + dy * dy + dz * dz; if (l2 > b[4]) continue; const e = Math.sqrt(l2) - b[3], h = clamp(0.5 + 0.5 * (d - e) / k); d = d + (e - d) * h - k * h * (1 - h); }
    if (d > amp * (ragged ? 0.9 : 0.55)) continue; const own = d;
    // billows on billows; the flat base wavers a little
    if (d > -amp * 1.3) {
      let v = 0, a = 0.5, f = f0, t = 0; for (let o = 0; o < 5 && f * S < 0.6; o++) { v += a * billow(px * f + o * 7.3 + q, py * f + o * 3.1, pz * f + o * 5.7, 20 + o * 3); t += a; a *= 0.56; f *= 2.07; }
      d -= (v / t - 0.42) * 2 * amp;
    }
    const flat = ss(-0.012, 0.03, py + (billow(px * 9 + 3, q, pz * 9, 50) - 0.45) * 0.03); if (d >= 0 || flat <= 0) continue;
    // (what the billows throw out past the heap itself is thin: wisps, not pebbles)
    D[(z * ny + y) * nx + x] = ss(0, ragged ? 0.07 : 0.03, -d) * flat * (0.1 + 0.9 * ss(amp * 0.35, -amp * 0.5, own)) * (ragged ? 26 : 115 * clamp(size / 1.2, 0.8, 2)) * (0.45 + 0.55 * ss(0, tall * 0.5, py));   // extinction a width
  }
  return { D, nx, ny, nz, ox, oy, oz, S };
}

// how much light reaches every voxel from one side: the depth of cloud before it, let in ever more softly by each scattering.
// The depth is carried from slice to slice and spreads a little on the way, as light in a cloud does.
const SCATTER = [[0.42, 0.8], [0.3, 0.2], [0.28, 0.035]];
export function light(V, axis, dir) {
  const { D, nx, ny, nz, S } = V, N = [nx, ny, nz], st = [1, nx, nx * ny], [a, b] = [0, 1, 2].filter((i) => i !== axis), na = N[a], nb = N[b], out = new Float32Array(D.length);
  let T = new Float32Array(na * nb), U = new Float32Array(na * nb);
  for (let s = 0; s < N[axis]; s++) {
    const at = (dir > 0 ? s : N[axis] - 1 - s) * st[axis];
    for (let j = 0; j < nb; j++) for (let i = 0; i < na; i++) {
      const c = j * na + i, w = (T[i ? c - 1 : c] + T[i < na - 1 ? c + 1 : c] + T[j ? c - na : c] + T[j < nb - 1 ? c + na : c]) * 0.1 + T[c] * 0.6, v = at + i * st[a] + j * st[b], half = D[v] * S * 0.5, t = w + half;
      let e = 0; for (const [p, m] of SCATTER) e += p * Math.exp(-t * m); out[v] = e; U[c] = t + half;
    }
    [T, U] = [U, T];
  }
  return out;
}

// the cloud seen from the ground: { x0, y0, bw, bh, px: [alpha, then for the light from each side: right, left, above, below, before, behind] } (premultiplied)
export function seeCloud(c, q) {
  const e = c.y / PER, wide = c.w / PER, r = 1 / (2 * Math.tan(wide / 2)), base = r * Math.tan(e), cells = Math.min(230, Math.max(40, Math.round(c.w * 1.05)));   // (its width is 1, so it stands r widths away)
  const V = buildCloud(c.seed ?? q, c.h / c.w * 1.05, cells, c.size, c.ragged), L = [[0, -1], [0, 1], [1, -1], [1, 1], [2, -1], [2, 1]].map(([a, d]) => light(V, a, d)), { D, nx, ny, nz, ox, oy, oz, S } = V;
  const x0 = Math.floor(c.x - c.w * 0.75), bw = Math.ceil(c.w * 1.5), y0 = Math.max(0, Math.floor(c.y - c.h * 0.6 - 4)), bh = Math.min(H, Math.ceil(c.y + c.h * 1.7 + 6)) - y0, px = new Float32Array(bw * bh * 7), acc = new Float64Array(6);
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
    const az = (x + x0 + 0.5 - c.x) / PER, el = (y + y0 + 0.5) / PER, dx = Math.sin(az) * Math.cos(el), dy = Math.sin(el), dz = -Math.cos(az) * Math.cos(el);
    // from (0, -base, r) into the box
    let t0 = 0, t1 = 1e9; for (const [o, d, lo, hi] of [[0, dx, ox, ox + (nx - 1) * S], [-base, dy, oy, oy + (ny - 1) * S], [r, dz, oz, oz + (nz - 1) * S]]) { if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) t1 = -1; continue; } const a = (lo - o) / d, b = (hi - o) / d; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b)); }
    if (t1 <= t0) continue;
    const step = S * 0.8; let T = 1; acc.fill(0);
    for (let t = t0 + step * hash(y * bw + x, 77); t < t1 && T > 0.004; t += step) {
      const gx = (dx * t - ox) / S, gy = (-base + dy * t - oy) / S, gz = (r + dz * t - oz) / S, X = Math.min(nx - 2, Math.floor(gx)), Y = Math.min(ny - 2, Math.floor(gy)), Z = Math.min(nz - 2, Math.floor(gz)); if (X < 0 || Y < 0 || Z < 0) continue;
      const fx = gx - X, fy = gy - Y, fz = gz - Z, i = (Z * ny + Y) * nx + X, w = [(1 - fx) * (1 - fy) * (1 - fz), fx * (1 - fy) * (1 - fz), (1 - fx) * fy * (1 - fz), fx * fy * (1 - fz), (1 - fx) * (1 - fy) * fz, fx * (1 - fy) * fz, (1 - fx) * fy * fz, fx * fy * fz], o = [i, i + 1, i + nx, i + nx + 1, i + nx * ny, i + nx * ny + 1, i + nx * ny + nx, i + nx * ny + nx + 1];
      let d = 0; for (let n = 0; n < 8; n++) d += w[n] * D[o[n]]; if (d <= 0) continue;
      const a = 1 - Math.exp(-d * step), g = T * a; T -= g; for (let s = 0; s < 6; s++) { const F = L[s]; let v = 0; for (let n = 0; n < 8; n++) v += w[n] * F[o[n]]; acc[s] += g * v; }
    }
    const k = (y * bw + x) * 7; px[k] = 1 - T; for (let s = 0; s < 6; s++) px[k + 1 + s] = acc[s];
  }
  return { x0, y0, bw, bh, px };
}

// all of them, the farthest first: Float32Array of 7 a texel, premultiplied
export async function bake() {
  const plan = cloudPlan(), seen = new Array(plan.length), todo = plan.map((_, i) => i).sort((a, b) => plan[b].w - plan[a].w), N = cpus().length;
  await Promise.all(Array.from({ length: N }, () => new Promise((done, fail) => { const w = new Worker(fileURLToPath(import.meta.url), { workerData: 'cloud' }), next = () => { if (!todo.length) { w.terminate(); return done(); } const q = todo.shift(); w.postMessage({ q, c: plan[q] }); }; w.on('message', (m) => { seen[m.q] = m; next(); }); w.on('error', fail); next(); })));
  const out = new Float32Array(W * H * 7);
  for (const { x0, y0, bw, bh, px } of seen) for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const i = (y * bw + x) * 7, a = px[i]; if (a <= 0) continue; const o = ((y + y0) * W + (((x + x0) % W) + W) % W) * 7; for (let k = 0; k < 7; k++) out[o + k] = out[o + k] * (1 - a) + px[i + k]; }
  return out;
}

// the light taken out of the premultiplied sum, and carried on past the clouds' edges, so that they have no dark rim
function carryOn(C, A, w, h, n) {
  const lv = [{ C, A, w, h }];
  while (lv[lv.length - 1].h > 1) {
    const p = lv[lv.length - 1], q = { w: p.w / 2, h: p.h / 2 }; q.C = new Float32Array(q.w * q.h * n); q.A = new Float32Array(q.w * q.h);
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const i = y * p.w + x, o = (y >> 1) * q.w + (x >> 1); q.A[o] += p.A[i] / 4; for (let k = 0; k < n; k++) q.C[o * n + k] += p.C[i * n + k] / 4; }
    lv.push(q);
  }
  let up = null; for (let l = lv.length - 1; l >= 0; l--) {
    const { C, A, w, h } = lv[l], out = new Float32Array(w * h * n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, a = A[i], t = up ? Math.min(1, a * 4) : 1, o = (y >> 1) * (w >> 1) + (x >> 1); for (let k = 0; k < n; k++) out[i * n + k] = (C[i * n + k] / Math.max(a, 1e-6)) * t + (t < 1 ? up[o * n + k] * (1 - t) : 0); }
    up = out;
  }
  return up;
}
// the six pictures of the file, one grey byte a texel (src/cloudpaint.js openClouds reads them back)
export function sheet(all) {
  const A = new Float32Array(W * H), C = new Float32Array(W * H * 6), out = new Uint8Array(SHEET.W * SHEET.H), b = (v) => Math.round(clamp(v) * 255);
  for (let i = 0; i < W * H; i++) { A[i] = all[i * 7]; for (let k = 0; k < 6; k++) C[i * 6 + k] = all[i * 7 + 1 + k]; }
  const L = carryOn(C, A, W, H, 6), [RIGHT, LEFT, ABOVE, , OURS, BEHIND] = [0, 1, 2, 3, 4, 5], half = new Float32Array(W * H / 2);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, r = (H - 1 - y) * W + x, l = (k) => L[i * 6 + k]; out[r] = b(A[i]); out[W * H + r] = b(l(ABOVE)); out[2 * W * H + r] = b((l(RIGHT) - l(LEFT)) / 2 + 0.5); out[3 * W * H + r] = b(l(OURS));
    const o = ((y >> 1) * W / 2 + (x >> 1)) * 2; half[o] += (l(RIGHT) + l(LEFT)) / 8; half[o + 1] += l(BEHIND) / 4;
  }
  for (let y = 0; y < H / 2; y++) for (let x = 0; x < W / 2; x++) for (let c = 0; c < 2; c++) out[4 * W * H + (H / 2 - 1 - y) * W + x + c * W / 2] = b(half[(y * W / 2 + x) * 2 + c]);
  return out;
}

if (!isMainThread && workerData === 'cloud') parentPort.on('message', ({ q, c }) => { const s = seeCloud(c, q); parentPort.postMessage({ q, ...s }, [s.px.buffer]); });
else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const t = Date.now(), grey = sheet(await bake()), { chromium } = createRequire(import.meta.url)('playwright'), br = await chromium.launch(), page = await br.newPage();   // (its browser packs the webp)
  const webp = await page.evaluate(async ([s, w, h]) => {
    const g = Uint8Array.from(atob(s), (c) => c.charCodeAt(0)), cv = new OffscreenCanvas(w, h), x = cv.getContext('2d'), im = x.createImageData(w, h); for (let i = 0; i < g.length; i++) { im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = g[i]; im.data[i * 4 + 3] = 255; }
    x.putImageData(im, 0, 0); const b = new Uint8Array(await (await cv.convertToBlob({ type: 'image/webp', quality: 0.84 })).arrayBuffer()); let o = ''; for (let i = 0; i < b.length; i += 8192) o += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(o);
  }, [Buffer.from(grey).toString('base64'), SHEET.W, SHEET.H]); await br.close();
  const out = process.argv[2] || fileURLToPath(new URL('../data/clouds.webp', import.meta.url)); writeFileSync(out, Buffer.from(webp, 'base64')); console.log(`${out}: ${(webp.length * 0.75 / 1024).toFixed(0)} KB, ${((Date.now() - t) / 1000).toFixed(0)} s`);
}
