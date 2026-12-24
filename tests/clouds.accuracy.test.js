// The sky's clouds (src/cloudpaint.js, src/clouds.js): heaps with flat bases and lit tops, smaller toward the horizon,
// with no seam, over a veil that keeps the look of the noise it replaced.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CLOUDP, cloudPlan, stacked, paintPuffs, paintVeil } from '../src/cloudpaint.js';
import { CLOUD_U, CLOUD_SKY_GLSL, SKYC, growClouds, fadeClouds } from '../src/clouds.js';
import { Loader } from '../src/loader.js';

const { W, H, UP } = CLOUDP, px = paintPuffs(), at = (x, y, c) => px[(y * W + ((x % W) + W) % W) * 4 + c], plan = cloudPlan();
const mean = (a) => a.reduce((t, v) => t + v, 0) / a.length;

test('clouds: all their bases at one height, so the lower ones are farther off and smaller, and the farthest is drawn first', () => {
  for (let i = 1; i < plan.length; i++) assert.ok(plan[i].y >= plan[i - 1].y);
  const far = plan.filter((c) => c.y / H * UP < 0.1), near = plan.filter((c) => c.y / H * UP > 0.3); assert.ok(far.length >= 8 && near.length >= 6, `${far.length} far, ${near.length} near`);
  assert.ok(mean(near.map((c) => c.w)) > 2.5 * mean(far.map((c) => c.w)));
  for (const c of plan) assert.ok(c.y + c.h <= H - 3 && c.w < W / 4 && c.h > 0.3 * c.w && c.h < 0.7 * c.w, JSON.stringify(c));
});

test('clouds: none stands on another one like a mushroom on its stem, but where the great ones meet high up', () => {
  const pairs = plan.flatMap((a, i) => plan.slice(i + 1).map((b) => [stacked(a, b), a, b])).filter(([v]) => v > 0.35);
  assert.ok(pairs.length <= 6, `${pairs.length} stacks`); for (const [, a, b] of pairs) assert.ok(Math.max(a.w, b.w) > 100 && Math.min(a.y, b.y) > 70, JSON.stringify([a, b]));
  const c = { x: 100, y: 50, w: 40, h: 20 }; assert.equal(stacked(c, { ...c, y: 70 }), 1); assert.equal(stacked(c, { ...c, x: 120, y: 70 }), 0.5); assert.equal(stacked(c, { ...c, y: 90 }), 0); assert.equal(stacked({ ...c, x: 5 }, { ...c, x: W - 5, y: 60 }), 0.75, 'also where the strip meets itself');
});

test('clouds: broken sky, not overcast and not bare, in every direction a phone looks', () => {
  const cover = (x0, x1) => { let n = 0, t = 0; for (let y = 10; y < H; y += 2) for (let x = x0; x < x1; x += 2) { t++; if (at(x, y, 3) > 110) n++; } return n / t; };
  const all = cover(0, W); assert.ok(all > 0.15 && all < 0.4, `${(all * 100).toFixed(0)}% covered`);
  // 36 degrees across, as wide as a phone sees
  for (let k = 0; k < 5; k++) { const x = k * 204, c = cover(x, x + 204); assert.ok(c > 0.08 && c < 0.65, `from ${x}: ${(c * 100).toFixed(0)}%`); }
});

test('clouds: flat dark bases and tops open to the light, billows that face up at the top and out at the sides', () => {
  // the biggest cloud of all, unhidden: the last one drawn is in front of the rest
  const c = plan[plan.length - 1], base = [], top = [], left = [], right = [];
  for (let y = Math.ceil(c.y); y < c.y + c.h * 1.1 && y < H; y++) for (let x = Math.ceil(c.x - c.w / 2); x < c.x + c.w / 2; x++) {
    if (at(x, y, 3) < 200) continue; const v = (y - c.y) / c.h, u = (x - c.x) / (c.w / 2);
    if (v < 0.15) base.push(at(x, y, 2)); if (v > 0.6) top.push([at(x, y, 2), at(x, y, 1)]); if (u < -0.6) left.push(at(x, y, 0)); if (u > 0.6) right.push(at(x, y, 0));
  }
  assert.ok(mean(base) < 90 && mean(top.map((t) => t[0])) > 150, `base ${mean(base).toFixed(0)}, top ${mean(top.map((t) => t[0])).toFixed(0)}`);
  assert.ok(mean(top.map((t) => t[1])) > 140, 'the tops face up'); assert.ok(mean(left) < 128 && mean(right) > 128, `left ${mean(left).toFixed(0)}, right ${mean(right).toFixed(0)}`);
  // flat: along the whole of a base there is cloud just over it and nothing under it (of those with no other cloud near)
  const apart = (a, b) => Math.abs(((a.x - b.x + W * 1.5) % W) - W / 2) > (a.w + b.w) / 2 + 4 || a.y > b.y + b.h * 1.3 + 4 || b.y > a.y + a.h * 1.3 + 4, alone = plan.filter((a) => a.h > 12 && plan.every((b) => a === b || apart(a, b))); assert.ok(alone.length >= 3, `${alone.length} stand alone`);
  for (const a of alone) for (let x = Math.ceil(a.x - a.w / 4); x < a.x + a.w / 4; x++) assert.ok(at(x, Math.floor(a.y) - 3, 3) === 0 && Math.max(...[1, 2, 3, 4].map((k) => at(x, Math.floor(a.y) + k, 3))) > 80, `at ${x}`);
});

test('clouds: no seam where the strip meets itself, none at its upper end, and a veil that tiles', () => {
  let edge = 0, inside = 0; for (let y = 0; y < H; y++) { edge += Math.abs(at(-1, y, 3) - at(0, y, 3)); for (const x of [200, 400, 600, 800]) inside += Math.abs(at(x, y, 3) - at(x + 1, y, 3)) / 4; } assert.ok(edge < inside * 3 + 60, `${edge} at the seam, ${inside} inside`);
  for (let x = 0; x < W; x++) assert.ok(at(x, H - 1, 3) === 0, 'no cloud is cut off at the top');
  const N = CLOUDP.VEIL, v = paintVeil(), ch = [0, 1].map((c) => Array.from({ length: N * N }, (_, i) => v[i * 2 + c] / 255));
  for (const F of ch) {
    assert.ok(Math.abs(mean(F) - 0.5) < 0.03, `mean ${mean(F).toFixed(3)}`); assert.ok(Math.min(...F.slice(0, 9000)) < 0.25 && Math.max(...F.slice(0, 9000)) > 0.75);
    let e = 0, k = 0; for (let y = 0; y < N; y++) { e += Math.abs(F[y * N] - F[y * N + N - 1]) + Math.abs(F[y] - F[(N - 1) * N + y]); k += Math.abs(F[y * N + 77] - F[y * N + 78]) + Math.abs(F[77 * N + y] - F[78 * N + y]); } assert.ok(e < k * 1.6, `${e.toFixed(1)} at the edge, ${k.toFixed(1)} inside`);
  }
});

test('clouds: due south, where the angle jumps by a full turn, the noise that shapes the heaps goes on without a cut', () => {
  const [, turn] = CLOUD_SKY_GLSL.match(/atan\(d\.x, d\.z\) \* ([\d.]+)/), [, k, lod] = CLOUD_SKY_GLSL.match(/textureLod\(tVeil, uv \* vec2\(([\d.]+), [\d.]+\), ([\d.]+)\)/), jump = 2 * Math.PI * turn * k;
  assert.ok(Math.abs(jump - Math.round(jump)) < 0.002 && jump > 5, `${jump} tiles round the sky`); assert.equal(+lod, 0, 'and no blurred copy is read there'); assert.ok(!/texture2D\(tVeil, (uv|q)/.test(CLOUD_SKY_GLSL));
});

test('clouds: the shader finds the strip where it was painted: an angle up the sky, nearly exactly', () => {
  const m = CLOUD_SKY_GLSL.match(/d\.y \* \(1\.0 \+ d\.y \* d\.y \* \(([\d.]+) \+ ([\d.]+) \* d\.y \* d\.y\)\)/).slice(1).map(Number);
  for (let a = 0; a <= UP; a += 0.02) { const y = Math.sin(a), g = y * (1 + y * y * (m[0] + m[1] * y * y)); assert.ok(Math.abs(g - a) < 0.012, `${a.toFixed(2)}: ${g.toFixed(3)}`); }
  assert.ok(SKYC.DECK[0] > 0.55 && SKYC.DECK[1] < 1, 'heaps on a fair day (cloud 0.55), one grey deck under full cloud');
});

test('clouds: a plain sky until the worker has painted them, once; then they fade in; a failed paint is tried again', async () => {
  const jobs = [], tick = () => new Promise((r) => setTimeout(r)), ans = await new Loader().request({ kind: 'clouds', urgent: true }); assert.ok(ans.ok && ans.px.length === W * H * 4 && ans.veil.length === CLOUDP.VEIL ** 2 * 2);
  assert.equal(CLOUD_U.tPuff.value.image.data[3], 0); fadeClouds(1e9); assert.equal(CLOUD_U.skyIn.value, 0);
  const loader = { request: (j) => { jobs.push(j.kind); return Promise.resolve(jobs.length === 1 ? { ok: false } : ans); } };
  for (let k = 0; k < 4; k++) { growClouds(loader); await tick(); } assert.deepEqual(jobs, ['clouds', 'clouds']); assert.equal(CLOUD_U.tPuff.value.image.data, ans.px); assert.equal(CLOUD_U.tVeil.value.image.data, ans.veil);
  const t = performance.now(); fadeClouds(t + SKYC.FADE * 500); assert.ok(CLOUD_U.skyIn.value > 0.4 && CLOUD_U.skyIn.value < 0.6); fadeClouds(t + SKYC.FADE * 1100); assert.equal(CLOUD_U.skyIn.value, 1);
});
