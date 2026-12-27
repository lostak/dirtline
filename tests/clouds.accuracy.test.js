// The sky's clouds: built as volumes and lit from every side by scripts/bake-clouds.mjs, kept in data/clouds.webp, worn by
// src/clouds.js. (The file itself is opened and looked at in tests/browser/phototrue.smoke.mjs: it takes a browser to read it.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CLOUDP, SHEET, openClouds, paintVeil } from '../src/cloudpaint.js';
import { cloudPlan, stacked, inLine, light, seeCloud, sheet } from '../scripts/bake-clouds.mjs';
import { CLOUD_U, CLOUD_SKY_GLSL, HEAP_GLSL, SKYC, cloudLit, deckTone, growClouds, fadeClouds } from '../src/clouds.js';

const { W, H, UP } = CLOUDP, plan = cloudPlan();
const mean = (a) => a.reduce((t, v) => t + v, 0) / a.length, near = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m || ''} ${a} vs ${b}`);

test('clouds: all their bases at one height, so the lower ones are farther off and smaller, and the farthest is drawn first', () => {
  for (let i = 1; i < plan.length; i++) assert.ok(plan[i].y >= plan[i - 1].y);
  const far = plan.filter((c) => c.y / H * UP < 0.1), near = plan.filter((c) => c.y / H * UP > 0.3); assert.ok(far.length >= 8 && near.length >= 6, `${far.length} far, ${near.length} near`);
  assert.ok(mean(near.map((c) => c.w)) > 2.5 * mean(far.map((c) => c.w)));
  for (const c of plan) assert.ok(c.y + c.h <= H - 3 && c.w < W / 4 && c.h > 0.15 * c.w && c.h < 0.45 * c.w, JSON.stringify(c));
  // a cloud is as big on the strip as its size and how far off it is make it
  for (const c of plan) { const e = c.y / H * UP; assert.ok(Math.abs(c.w / H * UP - Math.min(0.62, 2 * Math.atan(c.size * Math.sin(e) / 2))) < 1e-9, 'its width'); }
});

test('clouds: many small ones and few great, in groups with open sky between them, and torn scraps among them', () => {
  assert.equal(plan.length, CLOUDP.N); const small = plan.filter((c) => c.size < 0.8).length, great = plan.filter((c) => c.size > 1.6).length, torn = plan.filter((c) => c.ragged).length;
  assert.ok(small > plan.length * 0.4 && great >= 4 && great < plan.length * 0.25, `${small} small, ${great} great`); assert.ok(torn > plan.length * 0.12 && torn < plan.length * 0.45, `${torn} torn`);
  // the high ones leave a good part of the sky's round free, and one wide gap at least
  const cols = new Uint8Array(W); for (const c of plan) if (c.y / H * UP > 0.3) for (let x = Math.floor(c.x - c.w / 2); x < c.x + c.w / 2; x++) cols[((x % W) + W) % W] = 1;
  let gap = 0, run = 0; for (let x = 0; x < W * 2; x++) { run = cols[x % W] ? 0 : run + 1; gap = Math.max(gap, run); } const free = cols.filter((v) => !v).length / W; assert.ok(free > 0.2 && free < 0.75 && gap > W * 0.08, `${free.toFixed(2)} free, the widest gap ${gap}`);
});

test('clouds: few stand on another like a mushroom on its stem, and those are the great ones that meet high up', () => {
  const high = plan.filter((c) => c.y / H * UP > CLOUDP.CLEAR), pairs = high.flatMap((a, i) => high.slice(i + 1).map((b) => [stacked(a, b), a, b])).filter(([v]) => v > 0.35);
  assert.ok(pairs.length <= 6, `${pairs.length} stacks`); for (const [, a, b] of pairs) assert.ok(Math.max(a.w, b.w) > 200 && Math.min(a.y, b.y) > 120, JSON.stringify([a, b]));
  const c = { x: 100, y: 50, w: 40, h: 20 }; assert.equal(stacked(c, { ...c, y: 70 }), 1); assert.equal(stacked(c, { ...c, x: 120, y: 70 }), 0.5); assert.equal(stacked(c, { ...c, y: 90 }), 0); assert.equal(stacked({ ...c, x: 5 }, { ...c, x: W - 5, y: 60 }), 0.75, 'also where the strip meets itself');
});

test('clouds: no three stand one over the other up the sky', () => {
  const high = plan.filter((c) => c.y / H * UP > CLOUDP.CLEAR), over = high.map((a, i) => high.filter((b, j) => j !== i && inLine(a, b) > 0.4).length), n = over.filter((v) => v > 1).length; assert.ok(n <= 1, over.join()); const c = { x: 100, y: 50, w: 40, h: 20 }; assert.equal(inLine(c, { ...c, y: 80 }), 1); assert.equal(inLine(c, { ...c, x: 110, y: 80 }), 0.5); assert.equal(inLine(c, { ...c, y: 130 }), 0); assert.equal(inLine(c, { ...c, x: 125, y: 80 }), 0);
});

test('clouds: light goes into an even cloud as deep as the law of absorption says, scattered light deeper', () => {
  const n = 12, S = 0.1, k = 7, V = { D: new Float32Array(n * n * n).fill(k), nx: n, ny: n, nz: n, S };
  for (const [axis, dir] of [[0, 1], [1, -1], [2, 1]]) {
    const L = light(V, axis, dir), st = [1, n, n * n], o = [0, 1, 2].filter((a) => a !== axis), at = (d) => L[(dir > 0 ? d : n - 1 - d) * st[axis] + 5 * st[o[0]] + 5 * st[o[1]]];
    for (let d = 0; d < n; d++) { const t = (d + 0.5) * S * k; near(at(d), 0.42 * Math.exp(-0.8 * t) + 0.3 * Math.exp(-0.2 * t) + 0.28 * Math.exp(-0.035 * t), 1e-3, `${d} deep`); if (d) assert.ok(at(d) < at(d - 1)); }
  }
  const clear = light({ D: new Float32Array(27), nx: 3, ny: 3, nz: 3, S }, 1, 1); for (const v of clear) near(v, 1, 1e-6, 'clear air');
});

test('clouds: a cloud seen from the ground has a flat, dark base where the plan puts it, a lit top, and each side its own light', () => {
  const q = plan.findIndex((c) => c.w > 90 && !c.ragged && c.size > 1), c = plan[q], { x0, y0, bw, bh, px } = seeCloud(c, q), top = [], base = [], left = [], right = [], lows = []; let ours = 0, behind = 0, n = 0;
  for (let x = 0; x < bw; x++) {
    let low = null; for (let y = 0; y < bh; y++) {
      const k = (y * bw + x) * 7, a = px[k]; if (x === 0 || x === bw - 1 || y === bh - 1) assert.ok(a < 0.02, 'nothing is cut off'); if (a < 0.9) continue; low ??= y + y0;
      const l = (s) => px[k + 1 + s] / a, u = (x + x0 - c.x) / (c.w / 2), v = (y + y0 - c.y) / c.h; for (let s = 0; s < 6; s++) assert.ok(l(s) > 0 && l(s) <= 1.001); n++; ours += l(4); behind += l(5);
      if (v > 0.6) top.push(l(2)); if (v < 0.15) base.push(l(2)); if (u < -0.5) left.push(l(1) - l(0)); if (u > 0.5) right.push(l(0) - l(1));
    }
    if (low !== null && Math.abs(x + x0 - c.x) < c.w * 0.3) lows.push(low);
  }
  assert.ok(n > c.w * c.h * 0.3, `${n} texels of cloud`); assert.ok(mean(top) > 1.7 * mean(base), `top ${mean(top)}, base ${mean(base)}`); assert.ok(mean(left) > 0.05 && mean(right) > 0.05, `${mean(left)} ${mean(right)}`); assert.ok(ours > behind * 1.3);
  assert.ok(Math.max(...lows) - Math.min(...lows) < c.h * 0.35 && Math.abs(mean(lows) - c.y) < c.h * 0.25, `its base from ${Math.min(...lows)} to ${Math.max(...lows)}, planned at ${c.y.toFixed(0)}`);
});

test('clouds: what is baked is what the game reads back: each picture in its place, the right way up, no dark rims', () => {
  const all = new Float32Array(W * H * 7), put = (x, y, a, six) => { const k = (y * W + x) * 7; all[k] = a; six.forEach((v, i) => { all[k + 1 + i] = v * a; }); };
  for (let y = 100; y < 140; y++) for (let x = 300; x < 360; x++) put(x, y, x < 302 ? 0.25 : 1, [0.9, 0.1, 0.8, 0, 0.6, 0.2]);
  const g = sheet(all), read = (y, h) => { const d = new Uint8Array(SHEET.W * h * 4); for (let i = 0; i < SHEET.W * h; i++) d[i * 4] = g[y * SHEET.W + i]; return d; }, { px, side } = openClouds(read), at = (x, y) => [...px.slice((y * W + x) * 4, (y * W + x) * 4 + 4)], s = (x, y) => [...side.slice((y * W / 2 + x) * 2, (y * W / 2 + x) * 2 + 2)];
  assert.deepEqual(at(330, 110), [204, 229, 153, 255]); assert.deepEqual(at(300, 110), [204, 229, 153, 64], 'a thin edge is as bright as the rest'); assert.equal(at(330, 99)[3], 0); assert.equal(at(330, 140)[3], 0); assert.ok(at(330, 99)[0] > 150, 'and so is what lies just past it');
  assert.deepEqual(s(165, 55), [128, 51]);
});

test('clouds: the file is the sheet the game expects, and small', () => {
  const b = readFileSync(new URL('../data/clouds.webp', import.meta.url)); assert.equal(b.toString('latin1', 0, 4) + b.toString('latin1', 8, 16), 'RIFFWEBPVP8X'); assert.deepEqual([b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1], [SHEET.W, SHEET.H]); assert.ok(b.length < 260 * 1024, `${b.length} bytes`);
});

test('clouds: lit by a sun on any side as that side was baked, and in between by the share of each', () => {
  const p = [0.8, 0.5 + 0.2, 0.6], s = [0.4, 0.1];   // above, right less left, ours; the sides' average, behind
  near(cloudLit([1, 0, 0], p, s), 0.6, 1e-9, 'right'); near(cloudLit([-1, 0, 0], p, s), 0.2, 1e-9, 'left'); near(cloudLit([0, 1, 0], p, s), 0.8, 1e-9, 'above'); near(cloudLit([0, 0, 1], p, s), 0.6, 1e-9, 'ours'); near(cloudLit([0, 0, -1], p, s), 0.1, 1e-9, 'behind');
  const r = Math.SQRT1_2; near(cloudLit([r, r, 0], p, s), 0.7, 1e-9); assert.ok(CLOUD_SKY_GLSL.includes('l.x * l.x * (s.x + sign(l.x) * (p.g - 0.5)) + l.y * l.y * p.r + l.z * l.z * (l.z > 0.0 ? p.b : s.y)'));
  // the shader's sun as a heap sees it: along the strip, up, and toward us. Due north (0, 0, -1) the strip runs west to east... whichever way the angle grows
  const along = (d) => { const l = Math.hypot(d[0], d[2]), o = [d[0] / l, d[2] / l], e = 1e-4, a = Math.atan2(d[0], d[2]) + e; return [(Math.sin(a) - o[0]) / e, 0, (Math.cos(a) - o[1]) / e]; };
  for (const d of [[0, 0.1, -1], [0.7, 0.2, 0.7], [-1, 0.3, 0.2]]) { const l = Math.hypot(d[0], d[2]), o = [d[0] / l, d[2] / l], g = along(d), sn = [0.3, 0.5, -0.8]; near(sn[0] * o[1] - sn[2] * o[0], sn[0] * g[0] + sn[2] * g[2], 1e-3, 'right is where the strip goes on'); }
  assert.ok(CLOUD_SKY_GLSL.includes('vec3(sn.x * o.y - sn.z * o.x, sn.y, -dot(sn.xz, o))'));
});

test('clouds: the finer noise frays an edge and leaves clear sky clear and the middle solid; it goes round with the strip', () => {
  const line = CLOUD_SKY_GLSL.match(/p\.a = clamp\(p\.a \+ fray \* ([\d.]+) \* p\.a \* \(1\.0 - p\.a\), 0\.0, 1\.0\)/); assert.ok(line); assert.equal(+line[1], SKYC.TEAR);
  const torn = (a, n) => Math.max(0, Math.min(1, a + (n - 0.5) * SKYC.TEAR * a * (1 - a))); for (const n of [0, 0.5, 1]) { assert.equal(torn(0, n), 0); assert.equal(torn(1, n), 1); } assert.ok(torn(0.5, 0.75) > 0.65 && torn(0.5, 0.25) < 0.35);
  for (let a = 0.05; a < 1; a += 0.05) for (const n of [0.15, 0.85]) assert.ok(torn(a + 0.02, n) >= torn(a, n) - 1e-9, 'no hole just inside an edge');
  assert.ok(Number.isInteger(SKYC.FRAY * 4) && CLOUD_SKY_GLSL.includes(`uv * vec2(${(SKYC.FRAY * 4).toFixed(4)}, ${SKYC.FRAY.toFixed(4)})`), 'whole repeats, as long as they are high: the strip is four times as long as it is high');
});

test('clouds: a veil that tiles', () => {
  const N = CLOUDP.VEIL, v = paintVeil(), ch = [0, 1].map((c) => Array.from({ length: N * N }, (_, i) => v[i * 2 + c] / 255));
  for (const F of ch) {
    assert.ok(Math.abs(mean(F) - 0.5) < 0.03, `mean ${mean(F).toFixed(3)}`); assert.ok(Math.min(...F.slice(0, 9000)) < 0.25 && Math.max(...F.slice(0, 9000)) > 0.75);
    let e = 0, k = 0; for (let y = 0; y < N; y++) { e += Math.abs(F[y * N] - F[y * N + N - 1]) + Math.abs(F[y] - F[(N - 1) * N + y]); k += Math.abs(F[y * N + 77] - F[y * N + 78]) + Math.abs(F[77 * N + y] - F[78 * N + y]); } assert.ok(e < k * 1.6, `${e.toFixed(1)} at the edge, ${k.toFixed(1)} inside`);
  }
});

test('clouds: the shader finds the strip where it was painted: an angle up the sky, nearly exactly', () => {
  const m = HEAP_GLSL.match(/d\.y \* \(1\.0 \+ d\.y \* d\.y \* \(([\d.]+) \+ ([\d.]+) \* d\.y \* d\.y\)\)/).slice(1).map(Number);
  for (let a = 0; a <= UP; a += 0.02) { const y = Math.sin(a), g = y * (1 + y * y * (m[0] + m[1] * y * y)); assert.ok(Math.abs(g - a) < 0.012, `${a.toFixed(2)}: ${g.toFixed(3)}`); }
  assert.ok(SKYC.DECK[0] > 0.55 && SKYC.DECK[1] < 1, 'heaps on a fair day (cloud 0.55), one grey deck under full cloud');
});

test('clouds: a dull day is one grey lid with light and dark rolls, no heaps and no holes, lighter toward the sun side of each', () => {
  assert.equal(deckTone(0.5, 0.5), 0.5); assert.ok(deckTone(0.6, 0.5) > deckTone(0.6, 0.6) && deckTone(0.6, 0.6) > deckTone(0.4, 0.4)); assert.equal(deckTone(1, 0), 1); assert.equal(deckTone(0, 1), 0);
  assert.ok(CLOUD_SKY_GLSL.includes(`clamp(0.5 + 1.3 * (a - 0.5) + (a - b) * ${(0.4 / SKYC.RELIEF).toFixed(4)}, 0.0, 1.0)`) && CLOUD_SKY_GLSL.includes('b = veil(p + normalize(sn.xz + 1e-5)'));
  // the veil as the lid wears it: seen all over it goes from dark to light, evenly round the middle, seldom flat out at either end
  const N = CLOUDP.VEIL, v = paintVeil(), step = Math.round(SKYC.RELIEF / CLOUDP.UNITS * N), T = []; for (let y = 0; y < N; y += 3) for (let x = 0; x < N; x += 3) T.push(deckTone(v[(y * N + x) * 2] / 255, v[(y * N + (x + step) % N) * 2] / 255));
  T.sort((a, b) => a - b); assert.ok(Math.abs(mean(T) - 0.5) < 0.05, `${mean(T)}`); assert.ok(T[T.length * 0.1 | 0] < 0.3 && T[T.length * 0.9 | 0] > 0.7, 'rolls one can see'); assert.ok(T.filter((t) => t === 0 || t === 1).length < T.length * 0.08, 'and not blotches');
  // full cloud never reads the heaps (which also saves the phone their three textures)
  const over = CLOUD_SKY_GLSL.slice(CLOUD_SKY_GLSL.indexOf('vec3 cloudOver(')); assert.ok(over.indexOf('if (deck >= 1.0) return grey;') > 0 && over.indexOf('if (deck >= 1.0) return grey;') < over.indexOf('tPuff')); assert.match(over, /return mix\(c, grey, deck\);/);
});

test('clouds: due south, where the angle jumps by a full turn, the strip has gone round a whole number of times', () => {
  const [, turn] = HEAP_GLSL.match(/atan\(d\.x, d\.z\) \* ([\d.]+)/), jump = 2 * Math.PI * turn; near(jump, 2, 0.001); assert.ok(!CLOUD_U.tPuff.value.generateMipmaps && !CLOUD_U.tSide.value.generateMipmaps, 'and no smaller copy is read there');
});

test('clouds: a plain sky until the worker has them ready, once; then they fade in; when it fails they are asked for again', async () => {
  const jobs = [], tick = () => new Promise((r) => setTimeout(r)), ans = { ok: true, px: new Uint8Array(W * H * 4), side: new Uint8Array(W * H / 2), veil: paintVeil() };
  assert.equal(CLOUD_U.tPuff.value.image.data[3], 0); fadeClouds(1e9); assert.equal(CLOUD_U.skyIn.value, 0);
  const loader = { request: (j) => { jobs.push(j.kind); return Promise.resolve(jobs.length === 1 ? { ok: false } : ans); } };
  for (let k = 0; k < 4; k++) { growClouds(loader); await tick(); } assert.deepEqual(jobs, ['clouds', 'clouds']); for (const [t, k] of [['tPuff', 'px'], ['tSide', 'side'], ['tVeil', 'veil']]) assert.equal(CLOUD_U[t].value.image.data, ans[k]);
  const W2 = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8'); assert.ok(W2.includes("mark('riding'); world.growSky();"), 'the start does not wait for them');
  const t = performance.now(); fadeClouds(t + SKYC.FADE * 500); assert.ok(CLOUD_U.skyIn.value > 0.4 && CLOUD_U.skyIn.value < 0.6); fadeClouds(t + SKYC.FADE * 1100); assert.equal(CLOUD_U.skyIn.value, 1);
});
