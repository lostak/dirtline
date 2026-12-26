// The painted ground grain (src/sward-paint.js): brightness-neutral, seamless, and really blades and stones.
import test from 'node:test';
import assert from 'node:assert/strict';
import { paintSward, relight, SWARD, RELIEF, NOON } from '../src/sward-paint.js';
import { swardTexture, setGrain, growSward, lightSward, relit, TURN } from '../src/sward.js';

const N = SWARD.SIZE, px = paintSward();
const stat = (c) => { let s = 0, q = 0; for (let i = c; i < px.length; i += 4) { s += px[i]; q += px[i] ** 2; } const n = N * N, m = s / n; return { mean: m / 255, sd: Math.sqrt(q / n - m * m) / 255 }; };

test('grass, soil and dryness each average a half, so the ground keeps the photo\'s brightness', () => {
  for (const c of [0, 1, 2]) { const { mean, sd } = stat(c); assert.ok(Math.abs(mean - 0.5) < 0.003, `channel ${c}: ${mean}`); assert.ok(sd > 0.08 && sd < 0.3, `channel ${c} has contrast: ${sd}`); }
  const stones = stat(3).mean; assert.ok(stones > 0.03 && stones < 0.2, `gravel covers ${(stones * 100).toFixed(1)}%`);
});

test('grass still has its tufts where single blades are too fine to see: some way ahead, and on a small screen', () => {
  // the picture made smaller, as the graphics chip does: 32 pixels to the tile, 7.5 cm each
  const small = (c, of = px) => { const k = N / 32, o = []; for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) { let s = 0; for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) s += of[((y * k + j) * N + x * k + i) * 4 + c]; o.push(s / k / k / 255); } return o; };
  const g = small(0), dry = small(2), sd = (a) => Math.sqrt(a.reduce((s, v) => s + (v - 0.5) ** 2, 0) / a.length); assert.ok(sd(g) > 0.07, `light and dark: ${sd(g).toFixed(3)}`);
  // the tufts are green and what lies between them has dried
  const hi = g.map((v, i) => [v, dry[i]]).sort((a, b) => a[0] - b[0]), mean = (l) => l.reduce((s, v) => s + v[1], 0) / l.length; assert.ok(mean(hi.slice(0, 256)) > mean(hi.slice(-256)) + 0.08, `${mean(hi.slice(0, 256)).toFixed(2)} between, ${mean(hi.slice(-256)).toFixed(2)} in them`);
});

test('it is a meadow, not a net of lines: growth all over it, blades wide enough to see, and its tufts stand out of the short growth', () => {
  // how much of it is bare (as dark as the ground between), and how long the runs of light are across it
  let bare = 0, runs = 0, lit = 0; for (let y = 0; y < N; y += 2) for (let x = 1; x < N; x++) { const a = px[(y * N + x) * 4], b = px[(y * N + x - 1) * 4]; if (a < 12) bare++; if (a > 150) { lit++; if (b <= 150) runs++; } }
  bare /= N * N / 2; assert.ok(bare < 0.12, `${(bare * 100).toFixed(1)}% bare`); assert.ok(lit / runs > 3, `blades ${(lit / runs).toFixed(1)} dots wide`);
  assert.ok(SWARD.UNDER > 0.2 && SWARD.UNDER < 0.7 && SWARD.TUFT > 8);
});

test('the tile repeats without a seam: across its edge the picture changes no more than inside it', () => {
  for (const c of [0, 1]) {
    const at = (x, y) => px[(y * N + x) * 4 + c]; let edge = 0, inside = 0;
    for (let k = 0; k < N; k++) { edge += Math.abs(at(N - 1, k) - at(0, k)) + Math.abs(at(k, N - 1) - at(k, 0)); for (const m of [100, 300]) inside += (Math.abs(at(m, k) - at(m + 1, k)) + Math.abs(at(k, m) - at(k, m + 1))) / 2; }
    assert.ok(edge < inside * 1.25, `channel ${c}: edge ${(edge / 2 / N).toFixed(1)}, inside ${(inside / 2 / N).toFixed(1)}`);
  }
});

test('the texture starts plain, is painted once by the tile worker, and a failed paint is tried again', async () => {
  const t = swardTexture(); assert.ok(t.image.data.every((v, i) => v === (i % 4 === 3 ? 0 : 128)), 'plain: the photo as it is');
  const jobs = []; const loader = { request: (j) => { jobs.push(j); return Promise.resolve(jobs.length === 1 ? { ok: false } : { ok: true, px }); } };
  growSward(loader); await new Promise((r) => setTimeout(r)); growSward(loader); await new Promise((r) => setTimeout(r)); growSward(loader);
  assert.deepEqual(jobs.map((j) => j.kind), ['sward', 'sward']); assert.equal(t.image.data, px);
});

test('changing the sharpness re-uploads the texture once, and only when it changes', () => {
  const t = swardTexture(), v = t.version; setGrain(4); assert.equal(t.anisotropy, 4); assert.equal(t.version, v + 1); setGrain(4); assert.equal(t.version, v + 1); setGrain(1);
});

// one round stone, 12 pixels in radius, in the middle of flat ground
const M = 128, dome = Float32Array.from({ length: M * M }, (_, i) => { const d = Math.hypot(i % M - 64, (i / M | 0) - 64) / 12; return d < 1 ? 12 * (SWARD.M / M) * 0.5 * Math.sqrt(1 - d * d) : 0; });
const at = (S, x, z) => S[(64 + Math.round(z)) * M + 64 + Math.round(x)];
test('the sun is painted in: a stone is bright on the side the sun is on, dark on the other, its shadow away from it and longer in the evening', () => {
  for (let k = 0; k < 8; k++) {
    const a = k * Math.PI / 4, x = Math.cos(a), z = Math.sin(a), S = relight(dome, M, [x, 0.8, z, 1]); assert.ok(Math.abs(at(S, 40 * x, 40 * z) - 1) < 0.01, 'flat ground as it was');
    assert.ok(at(S, 7 * x, 7 * z) > 1.2 && at(S, -7 * x, -7 * z) < 0.75, `sun at ${k * 45}: ${at(S, 7 * x, 7 * z).toFixed(2)} / ${at(S, -7 * x, -7 * z).toFixed(2)}`);
  }
  const long = (y) => { const S = relight(dome, M, [1, y, 0, 1]); let n = 0; for (let x = 13; x < 50; x++) if (at(S, -x, 0) < 0.6) n++; for (let x = 14; x < 50; x++) assert.ok(at(S, x, 0) > 0.98, 'none toward the sun'); return n; };
  assert.equal(long(1.6), 0); assert.ok(long(0.45) >= 2, String(long(0.45)));
  const soft = relight(dome, M, [1, 0.8, 0, 0.45]), hard = relight(dome, M, [1, 0.8, 0, 1]), gap = (S) => at(S, 7, 0) - at(S, -7, 0); assert.ok(gap(soft) < gap(hard) * 0.6 && gap(soft) > 0, 'under cloud hardly any');
  for (const v of relight(dome, M, [0, -1, 0, 1])) assert.ok(v >= 0 && v <= 1.5, 'a sun below the ground breaks nothing');
});

test('the same ground in every light: as bright on the whole, the same stones, lit from the other side when the sun is there', () => {
  const [x, y, z, s] = NOON, east = paintSward(N, SWARD.BLADES, SWARD.STONES, [-x, y, -z, s]), mean = (p, c) => { let t = 0; for (let i = c; i < p.length; i += 4) t += p[i]; return t / (N * N) / 255; };
  for (const c of [0, 1, 2]) assert.ok(Math.abs(mean(east, c) - 0.5) < 0.003); for (let i = 0; i < px.length; i += 4) assert.ok(px[i + 3] === east[i + 3] && Math.abs(px[i + 2] - east[i + 2]) < 2);
  // across the bigger stones, 4 pixels toward the sun against 4 away from it
  const l = Math.hypot(x, z), dx = Math.round(4 * x / l), dz = Math.round(4 * z / l), P = (p, u, v, c) => p[(v * N + u) * 4 + c]; let toward = 0, away = 0, n = 0;
  for (let v = 5; v < N - 5; v++) for (let u = 5; u < N - 5; u++) { if (Math.min(P(px, u, v, 3), P(px, u + dx, v + dz, 3), P(px, u - dx, v - dz, 3)) < 250) continue; n++; toward += P(px, u + dx, v + dz, 1) > P(px, u - dx, v - dz, 1); away += P(east, u + dx, v + dz, 1) < P(east, u - dx, v - dz, 1); }
  assert.ok(n > 200 && toward / n > 0.75 && away / n > 0.75, `${n} spots: ${toward} lit from the sun, ${away} from the other`);
});

test('painted again only when the sun has moved or its shadows have softened, one at a time, and never before the first paint', async () => {
  const day = [0, 1, 0, 1], by = (a, s = 1) => [Math.sin(a), Math.cos(a), 0, s]; assert.ok(relit(null, day)); assert.ok(!relit(day, by(TURN * 0.9)) && relit(day, by(TURN * 1.1)) && relit(day, by(0, 0.45)));
  const t = swardTexture(), jobs = [], tick = () => new Promise((r) => setTimeout(r)), loader = { request: (j) => { jobs.push(j.light); return Promise.resolve({ ok: true, px }); } }, sun = (a) => { const [x, y, z] = by(a); return { x, y, z }; };
  lightSward(sun(1), 1, loader); lightSward(sun(1.5), 1, loader); await tick(); assert.equal(jobs.length, 1, 'one at a time'); const v = t.version;
  lightSward(sun(1.5), 1, loader); await tick(); assert.equal(jobs.length, 2); assert.equal(t.version, v + 1); for (let i = 0; i < 50; i++) lightSward(sun(1.5 + i * 0.001), 1, loader); await tick(); assert.equal(jobs.length, 2);
});
