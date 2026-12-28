// Water in the real page, on a phone: the wind's waves go over a lake while it is in the picture and only then, a bike ridden into it leaves a wake that is
// drawn, puddles and creeks move too, every shader compiles, and dry ground costs nothing.
// Run: node tests/browser/water.smoke.mjs   (SHOT=dir keeps a picture)
import assert from 'node:assert/strict';
import { chromium, serve, boot, WHISTLER } from './harness.mjs';

const { srv, origin } = await serve(), browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }), errors = [], SHOT = process.env.SHOT;
try {
  const { page, ctx } = await boot(browser, origin, 'portrait', WHISTLER, errors, { season: 'summer', quality: 'low', renderEvery: 3 });
  const D = (f, ...a) => page.evaluate(f, ...a); await page.waitForTimeout(1500);
  const dry = await D(() => { const w = __dirtline.world; return { near: w.stir.near, wet: w.stir.sim.wetN, waves: !!w.water.waves.waves }; }); assert.deepEqual(dry, { near: false, wet: 0, waves: false }, 'no water about: nothing is worked out');
  // a lake just ahead of the rider, and a creek across the way behind them
  const at = await D(() => { const d = __dirtline, w = d.world, p = d.bike.p, yaw = d.bike.yaw, f = [-Math.sin(yaw), -Math.cos(yaw)], s = [f[1], -f[0]], q = (a, b) => [p.x + f[0] * a + s[0] * b, p.z + f[1] * a + s[1] * b], k = 18;
    w.water.set({ polys: [{ cls: 'lake', flat: true, outer: [q(3, -30), q(63, -30), q(63, 30), q(3, 30)], holes: [] }], lines: [{ cls: 'stream', w: 2.2, pts: [q(-k, -40), q(-k, 0), q(-k, 40)] }] }); w.waterEpoch = -1; return { x: p.x, z: p.z, yaw, f }; });
  await page.waitForFunction(() => { const w = __dirtline.world.water; return w.mesh && w.waves.waves && w.creeks.mesh; }, null, { timeout: 15000 }).catch(async (e) => { throw new Error(JSON.stringify(await D(() => { const w = __dirtline.world.water; return { mesh: !!w.mesh, waves: !!w.waves.waves, creeks: !!w.creeks.mesh, dirty: w.dirty, pending: w.pending }; }))); });
  const waves = await D(async () => { const w = __dirtline.world.water.waves, a = w.waves.px.slice(), v = w.tex.value.version; for (let n = 0; w.tex.value.version < v + 3 && n < 400; n++) await new Promise((r) => requestAnimationFrame(r)); let moved = 0; for (let i = 0; i < a.length; i++) if (a[i] !== w.waves.px[i]) moved++; return moved / a.length; }); assert.ok(waves > 0.4, `the waves run (${waves})`);
  // into the lake: its own wheels stir it
  const ride = await D(async ({ x, z, yaw, f }) => { const d = __dirtline, w = d.world, S = w.stir, go = (m) => [x + f[0] * m, z + f[1] * m], L = w.water.lakeAt(...go(10)); const out = [0, 0, 0]; let deep = 0; for (let m = 4; m < 20; m++) deep = Math.max(deep, w.standing(...go(m), out)); d.together.h.teleport(...go(-4), yaw);
    let hit = 0, high = 0; const was = S.wheels.bind(S); S.wheels = (...a) => { const h = was(...a); if (h) { hit++; high = Math.max(high, S.sim.high); } return h; }; for (let n = 0; n < 300 && hit < 12; n++) { d.bike.v.x = f[0] * 6; d.bike.v.z = f[1] * 6; await new Promise((r) => requestAnimationFrame(r)); } delete S.wheels; return { lake: !!L, deep, hit, high, wet: S.sim.wetN }; }, at);
  if (ride.deep > 0.03) assert.ok(ride.hit >= 12 && ride.high > 0.01, JSON.stringify(ride)); assert.ok(ride.lake, JSON.stringify(ride));
  // the creek: it runs, and the page that draws it reads what moves in it
  await D(({ x, z, yaw, f }) => { __dirtline.together.h.teleport(x - f[0] * 16.4, z - f[1] * 16.4, yaw); }, at); await page.waitForFunction(() => { const s = __dirtline.world.stir; return s.near && s.sim.runs > 200 && s.sim.high > 0.001 && s.on === 1; }, null, { timeout: 20000 });
  if (SHOT) await page.screenshot({ path: `${SHOT}/water.png` });
  const reads = await D(() => { const r = __dirtline.stage.renderer, g = r.getContext(), has = (p, n) => !!g.getUniformLocation(p.program, n); return { fluid: r.info.programs.filter((p) => has(p, 'fluidT')).length, waves: r.info.programs.filter((p) => has(p, 'waveT')).length, most: Math.max(...r.info.programs.map((p) => { let n = 0; for (let i = 0; i < g.getProgramParameter(p.program, g.ACTIVE_UNIFORMS); i++) { const u = g.getActiveUniform(p.program, i); if ([g.SAMPLER_2D, g.SAMPLER_CUBE, g.SAMPLER_2D_ARRAY, g.SAMPLER_2D_SHADOW].includes(u.type)) n += u.size; } return n; })) }; });
  assert.ok(reads.fluid >= 2 && reads.waves >= 1, JSON.stringify(reads)); assert.ok(reads.most <= 16, `${reads.most} pictures in one shader: a phone has 16`);
  assert.deepEqual(errors, []); console.log('water smoke OK', JSON.stringify({ waves, ...ride, ...reads })); await ctx.close();
} finally { await browser.close(); srv.close(); }
