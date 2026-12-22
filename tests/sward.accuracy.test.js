// The painted ground grain (src/sward-paint.js): brightness-neutral, seamless, and really blades and stones.
import test from 'node:test';
import assert from 'node:assert/strict';
import { paintSward, SWARD } from '../src/sward-paint.js';
import { swardTexture, setGrain, growSward } from '../src/sward.js';

const N = SWARD.SIZE, px = paintSward();
const stat = (c) => { let s = 0, q = 0; for (let i = c; i < px.length; i += 4) { s += px[i]; q += px[i] ** 2; } const n = N * N, m = s / n; return { mean: m / 255, sd: Math.sqrt(q / n - m * m) / 255 }; };

test('grass, soil and dryness each average a half, so the ground keeps the photo\'s brightness', () => {
  for (const c of [0, 1, 2]) { const { mean, sd } = stat(c); assert.ok(Math.abs(mean - 0.5) < 0.003, `channel ${c}: ${mean}`); assert.ok(sd > 0.08 && sd < 0.3, `channel ${c} has contrast: ${sd}`); }
  const stones = stat(3).mean; assert.ok(stones > 0.03 && stones < 0.15, `gravel covers ${(stones * 100).toFixed(1)}%`);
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
