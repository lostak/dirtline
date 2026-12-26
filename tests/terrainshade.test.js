// Terrain shadows (src/terrainshade.js): the lit height a ridge casts, the march's shortcuts, the shader hook and
// the driver that keeps the fields current.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { SHADE, HGrid, litHeight, shadeRows, shadeAt, softFor, SHADE_TEX, SHADE_N, SHADE_F, TerrainShade } from '../src/terrainshade.js';
import '../src/scene.js';   // installs the cloud + terrain shade hooks

// flat valley at 1000 m with a 500 m wall across x = 1000..1100 (the sun is to the +x side)
const wall = (x) => (x >= 1000 && x <= 1100 ? 1500 : 1000);
const sunAt = (deg) => ({ x: Math.cos((deg * Math.PI) / 180), y: Math.sin((deg * Math.PI) / 180), z: 0 });

test('HGrid: bilinear inside, NaN outside or unknown', () => {
  const g = new HGrid(5, 10, 0, 0).fill((x, z) => 2 * x + 3 * z + 7);
  assert.equal(g.at(13, 21), 2 * 13 + 3 * 21 + 7);
  assert.ok(Number.isNaN(g.at(-1, 5)) && Number.isNaN(g.at(5, 40.5)));
  const u = new HGrid(3, 10, 0, 0).fill((x) => (x > 15 ? null : 1));
  assert.ok(Number.isNaN(u.at(12, 5)), 'a corner unknown');
  assert.equal(g.max(), 2 * 40 + 3 * 40 + 7);
});

test('litHeight: a wall shades the ground up to height / tan(sun) away from it, and nothing beyond', () => {
  const g = new HGrid(400, 10, -2000, -500).fill((x) => wall(x));
  for (const deg of [10, 25, 40]) {
    const s = sunAt(deg), tan = Math.tan((deg * Math.PI) / 180), reach = 500 / tan;
    const L = (x) => litHeight(x, 0, s, [g], null, 1500, 10);
    assert.ok(L(1000 - reach * 0.5) > 1000 + 2 * softFor(10), `${deg}°: half way in the shadow is well below the lit height`);
    // the march steps grow by 5% of the distance: the first sample on the wall may be one step past its face
    const want = 1500 - reach * 0.5 * tan, got = L(1000 - reach * 0.5);
    assert.ok(got <= want + 1e-6 && got >= want - (SHADE.GROW * reach * 0.5 + 10) * tan, `the shadow surface slopes down at the sun's angle: ${got.toFixed(1)} vs ${want.toFixed(1)}`);
    assert.ok(L(1000 - reach - 60) < 1000, `${deg}°: past the shadow's tip, open sun`);
    // a tree top (or a rider) up in the sun's path over shaded ground is lit
    assert.ok(1000 + reach * 0.6 * tan > L(1000 - reach * 0.4) - 1e-6);
  }
  assert.equal(litHeight(0, 0, sunAt(0.5), [g], null, 1500, 10), -Infinity, 'sun on the horizon: no direct light to shade');
});

test('litHeight: the early stop (nothing farther can rise into the sun) never changes the answer', () => {
  const H = (x, z) => 1000 + 600 * Math.max(0, Math.sin(x / 700) * Math.cos(z / 900)) + 40 * Math.sin(x / 37 + z / 53);
  const g = new HGrid(256, 40, -5120, -5120).fill(H), top = g.max() + 1;
  for (const deg of [6, 18, 35]) for (let k = 0; k < 40; k++) {
    const x = -4000 + k * 197, z = 3000 - k * 151, s = { x: 0.6 * Math.cos((deg * Math.PI) / 180), y: Math.sin((deg * Math.PI) / 180), z: 0.8 * Math.cos((deg * Math.PI) / 180) };
    assert.equal(litHeight(x, z, s, [g], null, top, 40), litHeight(x, z, s, [g], null, Infinity, 40));
  }
});

test('litHeight: finest grid first, then the coarse one, then the stores beyond', () => {
  const fine = new HGrid(50, 10, 0, -250).fill(() => 1000);     // x 0..490: flat
  const coarse = new HGrid(50, 100, -500, -2500).fill((x) => (x > 3000 && x < 3200 ? 1800 : 1000));
  const outer = (x) => (x > 6000 && x < 6200 ? 2500 : 1000);
  const s = sunAt(10), tan = Math.tan((10 * Math.PI) / 180);
  const L = litHeight(100, 0, s, [fine, coarse], outer, 2600, 10);
  assert.ok(Math.abs(L - Math.max(1800 - 2900 * tan, 2500 - 5900 * tan)) < 0.05 * 5900 * tan + 15, `${L.toFixed(0)}`);
  assert.ok(L > 1000 + 30, 'the far peak beyond every grid still shades');
});

test('shadeAt (the shader\'s twin): full sun at or above the lit height, shade 2 x soft below, smooth between', () => {
  const g = new HGrid(400, 10, -2000, -500).fill((x) => wall(x)), s = sunAt(15);
  const f = { n: 400, cell: 10, x0: -2000, z0: -500, soft: softFor(10) };
  const it = shadeRows(f, s, [g], null, 1500); while (!it.next().done);
  const tan = Math.tan((15 * Math.PI) / 180), edge = 1000 - 500 / tan;
  assert.equal(shadeAt(f, 600, 1000, 0), 0, 'deep in the wall\'s shadow');
  assert.equal(shadeAt(f, edge - 200, 1000, 0), 1, 'past the tip of the shadow');
  const mid = [...Array(40)].map((_, i) => shadeAt(f, edge - 30 + i * 2, 1000, 0));
  assert.ok(mid.every((v, i) => i === 0 || v <= mid[i - 1] + 1e-9), 'darkens steadily toward the wall');
  assert.equal(shadeAt(null, 0, 0, 0), 1); assert.equal(shadeAt(f, 99999, 0, 0), 1, 'off the field: sun');
});

test('the hook: every lit material dims direct sun by terrainShade, beside the cloud shadows, sharing one field', () => {
  const ch = THREE.ShaderChunk.lights_fragment_begin;
  assert.ok(/cloudShade\([^;]*\);\s*directLight\.color \*= terrainShade\(/.test(ch));
  assert.ok(THREE.ShaderChunk.lights_pars_begin.includes('float terrainShade(vec3 wp)'));
  const u = THREE.UniformsUtils.clone(THREE.ShaderLib.lambert.uniforms);
  assert.equal(u.shadeN.value, SHADE_N, 'rects by reference'); assert.equal(u.shadeF.value, SHADE_F);
  assert.equal(u.tShadeN.value.source, SHADE_TEX.near.source, 'a cloned texture shares the image, so one upload reaches all');
  assert.equal(THREE.UniformsUtils.clone(THREE.ShaderLib.standard.uniforms).tShadeF.value.source, SHADE_TEX.far.source);
});

test('TerrainShade: builds both fields round the rider within its budget, uploads them, rebuilds when the sun moves', () => {
  const world = { shadeHeight: (x) => wall(x), shadeEpoch: () => 'e1', shadeTop: () => 1500 };
  const uploads = [], r = { initTexture: (t) => uploads.push(t) };
  const T = new TerrainShade(r), sun = new THREE.Vector3(1, Math.tan((12 * Math.PI) / 180), 0).normalize();
  let frames = 0, now = 0;
  while (frames < 5000) { T.update(world, 0, 0, sun, (now += 16)); frames++; if (!T.job && T.fields.near) break; }
  assert.ok(T.fields.near && T.fields.far, `built in ${frames} frames`);
  assert.ok(frames > 3, 'sliced over frames, not one long stall');
  assert.deepEqual(uploads, [SHADE_TEX.near, SHADE_TEX.far]);
  assert.ok(SHADE_F[3] > 0 && SHADE_N[3] > 0, 'on');
  // the near rect is centred on the rider, 256 cells of 16 m; texel centres on the samples
  assert.ok(Math.abs(SHADE_N[0] + SHADE_N[2] ** -1 / 2) <= SHADE.NEAR_CELL, `${SHADE_N[0]}`);
  assert.ok(Math.abs(1 / SHADE_N[2] - SHADE.N * SHADE.NEAR_CELL) < 1e-6);
  // the stored half floats decode to the lit heights (relative to the base)
  const f = T.fields.near, d = SHADE_TEX.near.image.data;
  const i = Math.round((600 - f.x0) / f.cell), j = Math.round((0 - f.z0) / f.cell), base = f.lit[j * f.n + i] - THREE.DataUtils.fromHalfFloat(d[2 * (j * f.n + i)]);
  for (const [x, z] of [[600, 0], [-1500, 200], [900, -800]]) {
    const ii = Math.round((x - f.x0) / f.cell), jj = Math.round((z - f.z0) / f.cell), k = jj * f.n + ii;
    if (f.lit[k] > -1e30) assert.ok(Math.abs(THREE.DataUtils.fromHalfFloat(d[2 * k]) + base - f.lit[k]) < 1, `${x},${z}`);
    // the second channel: the ground itself (for rays over the land)
    assert.ok(Math.abs(THREE.DataUtils.fromHalfFloat(d[2 * k + 1]) + base - wall(x)) < 1, `ground ${x},${z}`);
  }
  // idle while nothing changes; a new sun starts a rebuild; a new tile (after the wait) too
  T.update(world, 0, 0, sun, (now += 16)); assert.equal(T.job, null);
  T.update(world, 0, 0, new THREE.Vector3(1, 0.5, 0.2).normalize(), (now += 16)); assert.ok(T.job, 'sun moved');
  while (T.job) T.update(world, 0, 0, new THREE.Vector3(1, 0.5, 0.2).normalize(), (now += 16));
  world.shadeEpoch = () => 'e2';
  T.update(world, 0, 0, new THREE.Vector3(1, 0.5, 0.2).normalize(), (now += 16)); assert.equal(T.job, null, 'waits a moment: tiles come in bursts');
  T.update(world, 0, 0, new THREE.Vector3(1, 0.5, 0.2).normalize(), (now += SHADE.WAIT + 1)); assert.ok(T.job);
  while (T.job) T.update(world, 0, 0, new THREE.Vector3(1, 0.5, 0.2).normalize(), (now += 16));
  // riding away re-centres
  T.update(world, 1200, 0, new THREE.Vector3(1, 0.5, 0.2).normalize(), (now += 16)); assert.ok(T.job, 'moved a fifth of the near field');
  // off (Low): nothing shaded
  T.on = false; T.update(world, 0, 0, sun, (now += 16)); assert.equal(SHADE_F[3], 0); assert.equal(T.job, null);
});

test('shadeSweep: the one-pass recurrence matches marching every cell (exact on a ridge-free slope, close in the mountains)', async () => {
  const { shadeSweep } = await import('../src/terrainshade.js');
  const H = (x, z) => 1200 + 900 * Math.max(0, Math.sin(x / 1900) * Math.cos(z / 2300)) + 60 * Math.sin(x / 97 + z / 131);
  for (const [name, d] of [['day', [-0.45, 0.62, 0.64]], ['golden', [-0.78, 0.2, 0.6]], ['dusk', [0.7, 0.07, 0.7]], ['dusk, z-major', [0.2, 0.07, -0.95]]]) {
    const L = Math.hypot(...d), sun = { x: d[0] / L, y: d[1] / L, z: d[2] / L };
    const G = new HGrid(96, 40, -1900, -1900).fill(H), top = G.max() + 1;
    const a = { n: 96, cell: 40, x0: G.x0, z0: G.z0 }, b = { ...a };
    const march = (x, z) => litHeight(x, z, sun, [G], H, top, 40);
    let it = shadeSweep(a, G, sun, march); while (!it.next().done);
    it = shadeRows(b, sun, [G], H, top); while (!it.next().done);
    let worst = 0, sum = 0, n = 0, agreeShade = 0, cells = 0;
    for (let k = 0; k < a.lit.length; k++) {
      const g = G.h[k], x = Math.max(a.lit[k], g), y = Math.max(b.lit[k], g);
      worst = Math.max(worst, Math.abs(x - y)); sum += Math.abs(x - y); n++;
      // the verdict that matters: is the ground there in shade (2 x soft under) or not
      const s1 = g < a.lit[k] - 2 * softFor(40), s2 = g < b.lit[k] - 2 * softFor(40);
      cells++; if (s1 === s2) agreeShade++;
    }
    assert.ok(sum / n < 6, `${name}: mean gap ${(sum / n).toFixed(2)} m`);
    assert.ok(agreeShade / cells > 0.97, `${name}: shade verdicts agree on ${(100 * agreeShade / cells).toFixed(1)}%`);
    if (name === 'day') assert.ok(worst < 1e-3, 'high sun: identical');
  }
});

// ---- rays over the land (water reflects the hills round it) ----
import { RAY, terrainRay, fieldAt } from '../src/terrainshade.js';
function rayFields(ground, lit = ground) {
  const mk = (n, cell) => {
    const x0 = -((n - 1) * cell) / 2, z0 = x0, g = new Float32Array(n * n), l = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { g[j * n + i] = ground(x0 + i * cell, z0 + j * cell); l[j * n + i] = lit(x0 + i * cell, z0 + j * cell); }
    return { n, cell, x0, z0, ground: g, lit: l };
  };
  return { near: mk(256, 16), far: mk(256, 160) };
}
const ridge = (x) => (x >= 1000 && x <= 1300 ? 400 : 100);   // a 300 m ridge 1 km east of a lake at 100 m
const dir = (deg, east = 1) => ({ x: east * Math.cos((deg * Math.PI) / 180), y: Math.sin((deg * Math.PI) / 180), z: 0 });
const O = { x: 0, y: 100.5, z: 0 };

test('terrainRay: a low ray off the lake meets the ridge 1 km away; a steep one clears it to the sky', () => {
  const F = rayFields(ridge);
  assert.deepEqual(fieldAt(F, 0, 0).map(Math.round), [100, 100]);
  assert.deepEqual(fieldAt(F, 1150, 0).map(Math.round), [400, 400]);
  const r = terrainRay(F, 400, O, dir(5));
  assert.ok(Math.abs(r.t * Math.cos((5 * Math.PI) / 180) - 1000) < 60, `hit at ${r.t}`);
  assert.equal(r.lit, 1, 'sunlit ridge');
  // 15°: 268 m up by the ridge's foot, under its 400 m top: still a hit; 20° (364 m): still; 30° (577 m): sky
  assert.ok(terrainRay(F, 400, O, dir(15)).t > 0);
  assert.equal(terrainRay(F, 400, O, dir(30)).t, -1, 'over the top: sky');
  // how closely a miss cleared the ridge, m a m (with higher land elsewhere, so the ray is followed past it): less and less of it the higher the ray (the soft outline in the water)
  { let was = -1; const all = []; for (let a = 15; a <= 40; a += 0.5) { const r = terrainRay(F, 900, O, dir(a)); if (r.t !== -1) continue; all.push(+r.by.toFixed(3)); assert.ok(r.by >= was - 0.03, `${a}: ${r.by}`); was = r.by; } assert.ok(all[0] < 0.12 && was > 0.2, `${all}`); }
  // looking the other way over flat land: nothing to hit, the ray climbs past the highest ground
  assert.equal(terrainRay(F, 400, O, dir(3, -1)).t, -1);
});

test('terrainRay: the lake bed and the shore just above the water are not banks; shade and edges are reported', () => {
  // DEM noise in the lake: ground 2 m above the water for 200 m round the start
  const bed = (x, z) => (Math.hypot(x, z) < 200 ? 102 : ridge(x));
  const r = terrainRay(rayFields(bed), 400, O, dir(0.5));
  assert.ok(r.t > 900, `skipped the bed, hit the ridge at ${r.t}`);
  // the ridge in the shade of something to the west: lit height 100 m over it
  const shade = terrainRay(rayFields(ridge, (x) => ridge(x) + (x >= 1000 && x <= 1300 ? 100 : 0)), 400, O, dir(5));
  assert.ok(shade.t > 0 && shade.lit === 0, `in shade: ${shade.lit}`);
  // a ray that runs off the far field before it rises clear: unknown, so the water falls back to its old sky
  const far = rayFields(() => 100), edge = { x: far.far.x0 + 160 * 250, y: 100.5, z: 0 };
  assert.equal(terrainRay(far, 5000, edge, dir(0.2)).t, -2);
  assert.equal(terrainRay({ near: null, far: null }, 400, O, dir(5)).t, -2, 'no fields (Low quality)');
});

test('terrainRay: the GLSL march is the same march (constants and bank rule)', () => {
  const g = THREE.ShaderChunk.lights_pars_begin;
  assert.ok(g.includes('vec2 terrainRay(vec3 o, vec3 d)') && g.includes('#define TERRAIN_RAY'));
  assert.ok(g.includes(`i < ${RAY.STEPS}`) && g.includes(`st *= ${RAY.GROW.toFixed(3)}`) && g.includes(`smoothstep(${RAY.BANK.toFixed(1)}, ${RAY.HILL.toFixed(1)}, g.x - o.y)`) && g.includes(`(1.0 - full) * ${RAY.LOW.toFixed(2)}`));
  assert.ok(g.includes('texture2D(tShadeN, u).gr') && g.includes('uniform vec4 shadeH'));
  assert.equal(SHADE_TEX.near.format, THREE.RGFormat, 'lit height + ground');
});

test('base and top reach materials compiled BEFORE the first field (the water compiles at boot)', async () => {
  const { SHADE_H } = await import('../src/terrainshade.js');
  // what three does when a material compiles: its uniforms are a clone of the ShaderLib ones
  const early = ['phong', 'standard', 'lambert'].map((k) => THREE.UniformsUtils.clone(THREE.ShaderLib[k].uniforms));
  const world = { shadeHeight: (x) => wall(x) + 700, shadeEpoch: () => 'h', shadeTop: () => 2300 };
  const T = new TerrainShade(null), sun = new THREE.Vector3(1, 0.2, 0).normalize();
  let now = 0; while (!T.fields.near || T.job) T.update(world, 0, 0, sun, (now += 16));
  for (const u of early) {
    assert.equal(u.shadeH.value, SHADE_H, 'by reference, not a copy of the number');
    assert.ok(Math.abs(u.shadeH.value[0] - 1712) < 5, `base ${u.shadeH.value[0]}: the mean ground round the rider (1700, the wall adds 12)`);
    assert.equal(u.shadeH.value[1], 2300, 'top');
  }
});

test('TerrainShade: no frame overruns its budget even when every height lookup is slow and half the land is unknown', async () => {
  const { SHADE_STATS } = await import('../src/terrainshade.js');
  // The job is a generator the driver steps until the frame's 1.5 ms are spent, so a frame overruns by at most one
  // step: count the height lookups in each step (deterministic; wall time on a shared CI runner is not)
  let calls = 0, maxCalls = 0, steps = 0;
  const spin = (us) => { const e = performance.now() + us / 1000; while (performance.now() < e); };
  // a slow machine: 15 µs a lookup; the west half not loaded yet (every cell beside it marches in full)
  const world = { shadeHeight: (x, z) => { calls++; spin(15); return x < 0 ? null : 1000 + 300 * Math.sin(x / 900) * Math.cos(z / 700); }, shadeEpoch: () => 1, shadeTop: () => 1300 };
  const T = new TerrainShade(null), sun = new THREE.Vector3(-1, 0.12, 0.3).normalize();
  SHADE_STATS.maxFrame = 0; const took = [];
  let now = 0, frames = 0;
  while (frames < 20000) {
    if (T.job && !T.job.it.wrapped) {
      const it = T.job.it, next = it.next.bind(it);
      it.next = () => { calls = 0; const r = next(); steps++; if (calls > maxCalls) maxCalls = calls; return r; }; it.wrapped = true;
    }
    const t0 = performance.now(); T.update(world, 0, 0, sun, (now += 16)); took.push(performance.now() - t0); frames++;
    if (!T.job && T.fields.near) break;
  }
  assert.ok(T.fields.near, 'built');
  assert.ok(steps > 100, `${steps} steps`);
  // one step: at most one full march (~120 lookups out to 30 km) or one 64-lookup run of sampling.
  // (Before: a step was 16 rows of 256 lookups, or 8 rows of sweep with marches, ~80 ms on a slow machine.)
  assert.ok(maxCalls <= 160, `largest step ${maxCalls} lookups (${(maxCalls * 0.015).toFixed(1)} ms here)`);
  // and the frames stayed near the budget: all but a few within one such step of it (a shared runner can stall any one frame for
  // as long as it likes, so the longest one says nothing about the code)
  took.sort((a, b) => a - b); const most = took[Math.floor(took.length * 0.95)]; assert.ok(took.length > 50 && most < SHADE.BUDGET + maxCalls * 0.015 * 1.5 + 1, `95% of ${took.length} frames within ${most.toFixed(2)} ms`);
  assert.ok(SHADE_STATS.maxFrame > 0, 'and it is measured');
});
