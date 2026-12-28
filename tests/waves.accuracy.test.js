// The wind's waves (src/waves.js): the transform against the plain sum, the spectrum against what is known of real waves, the slopes against the waves
// they are made of, and that the picture repeats without a seam and runs at the speed its waves have.
import test from 'node:test';
import assert from 'node:assert/strict';
import { WAVES, Waves, Fft, jonswap, pace } from '../src/waves.js';
import { RUFFLE, WaveTexture } from '../src/water.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} vs ${b} (±${tol})`);
const slope = (w, c, i, j) => { const o = (((j % w.N) + w.N) % w.N * w.N + ((i % w.N) + w.N) % w.N) * 4 + c * 2; return [(w.px[o] / 127.5 - 1) * w.reach[c], (w.px[o + 1] / 127.5 - 1) * w.reach[c]]; };

test('the fast transform is the sum it stands for', () => {
  const N = 16, f = new Fft(N), re = Float32Array.from({ length: N * N }, (_, i) => Math.sin(i * 7.3)), im = Float32Array.from({ length: N * N }, (_, i) => Math.cos(i * 3.1)), a = re.slice(), b = im.slice(); f.inverse(re, im);
  for (const [x, y] of [[0, 0], [3, 5], [15, 1], [8, 8]]) { let r = 0, s = 0; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const p = 2 * Math.PI * (i * x + j * y) / N, k = j * N + i; r += a[k] * Math.cos(p) - b[k] * Math.sin(p); s += a[k] * Math.sin(p) + b[k] * Math.cos(p); } near(re[y * N + x], r, 1e-3); near(im[y * N + x], s, 1e-3); }
});

test('the sea it is taken from: as high and as long as measured seas are', () => {
  // significant height 4 sqrt(m0) under a wind U after F m (Hasselmann 1973: Hs = 1.6e-3 U sqrt(F / g)), and the longest hump where it should be
  for (const [U, F] of [[4.5, 8000], [10, 50000], [15, 100000]]) { let m0 = 0, best = 0, at = 0; for (let w = 0.2; w < 40; w += 0.005) { const s = jonswap(w, U, F); m0 += s * 0.005; if (s > best) { best = s; at = w; } } const Hs = 4 * Math.sqrt(m0), want = 1.6e-3 * U * Math.sqrt(F / 9.81); assert.ok(Hs > want * 0.8 && Hs < want * 1.25, `${U} m/s: ${Hs.toFixed(2)} m, measured ${want.toFixed(2)}`); near(at, 22 * (9.81 ** 2 / (U * F)) ** (1 / 3), at * 0.05); }
  near(pace(2 * Math.PI / 10), Math.sqrt(9.81 * 2 * Math.PI / 10), 0.001, 'ten metres long: gravity alone'); const c = (l) => pace(2 * Math.PI / l) * l / (2 * Math.PI); assert.ok(c(0.017) < c(0.005) && c(0.017) < c(0.1), 'the slowest wave there is is 1.7 cm long'); near(c(0.017), 0.232, 0.005);
});

test('two patches of slopes, no length in both, fair on both sides of flat, the bytes hardly ever cut off', () => {
  const w = new Waves(); w.step(12.3); const [long, short] = w.sets; assert.ok(long.length / 7 > 400 && short.length / 7 > 2000);
  for (const [set, lo, hi] of [[long, WAVES.SPLIT, WAVES.SIZE[0]], [short, WAVES.LEAST, WAVES.SPLIT]]) for (let q = 0; q < set.length; q += 7) { const l = 2 * Math.PI / Math.hypot(set[q + 4], set[q + 5]); assert.ok(l >= lo - 1e-3 && l <= hi + 1e-3); near(set[q + 6], pace(2 * Math.PI / l), 1e-3); }
  for (const c of [0, 1]) { let m = 0, s = 0, cut = 0; for (let i = 0; i < w.px.length; i += 4) for (const o of [0, 1]) { const v = w.px[i + c * 2 + o]; m += v / 127.5 - 1; s += (v / 127.5 - 1) ** 2; if (v === 0 || v === 255) cut++; } const n = w.px.length / 2; near(m / n, 0, 0.02); near(Math.sqrt(s / n) * WAVES.SIGMAS, 1, 0.25); assert.ok(cut / n < 0.001); }
});

test('the picture is the waves it is made of: one at a time, each where it should be at its time, across the seam too', () => {
  const w = new Waves(); for (const c of [0, 1]) {
    const L = w.size[c], dk = 2 * Math.PI / L, i0 = 3, j0 = c ? 5 : -2, kx = i0 * dk, kz = j0 * dk, om = pace(Math.hypot(kx, kz)), N = w.N, h = 0.2 * w.reach[c] / Math.hypot(kx, kz); w.sets[c] = new Float32Array([((j0 + N) % N) * N + i0, ((N - j0) % N) * N + (N - i0), h, 0, kx, kz, om]); const t = 3.7; w.lay(c, t);
    for (const [i, j] of [[0, 0], [7, 20], [63, 63], [64, 5], [-1, 70]]) { const p = kx * i * L / N + kz * j * L / N - om * t, s = -2 * h * Math.sin(p), [x, z] = slope(w, c, i, j); near(x, s * kx, w.reach[c] / 120); near(z, s * kz, w.reach[c] / 120); }
  }
});

test('everybody has the same water, and it moves on without a jump', () => {
  const a = new Waves(), b = new Waves(); a.step(100); b.step(100); assert.deepEqual(a.px, b.px); const was = a.px.slice(); a.next = 0; a.step(100 + 1 / 60); let most = 0, moved = 0; for (let i = 0; i < was.length; i++) { const d = Math.abs(a.px[i] - was[i]); most = Math.max(most, d); if (d) moved++; } assert.ok(moved > was.length * 0.4 && most < 60, `${moved} moved, ${most} at most`);
});

test('worked out only while water is in the picture, and not more often than a screen shows', () => {
  const t = new WaveTexture(); assert.equal(t.update(1000), true); assert.ok(t.tex.value && t.k.value.z > 0); assert.equal(t.update(1100), false, 'nothing drawn it since'); t.drawn = true; assert.equal(t.update(1104), true); t.drawn = true; assert.equal(t.update(1104 + 500 / RUFFLE.HZ), false); assert.equal(t.tex.value.generateMipmaps, true); t.dispose(); assert.equal(t.tex.value, null);
  let n = 0; const w = new Waves(), t0 = performance.now(); while (performance.now() - t0 < 200) { w.step(n / 60); n++; } assert.ok(200 / n < 3, `${(200 / n).toFixed(2)} ms a step`);
});
