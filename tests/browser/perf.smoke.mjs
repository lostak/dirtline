// Performance budgets (Dec 18 2026, "GeoPeaks-level performance is the standard, we want to surpass it").
// Boots the real game offline (synthetic terrain, baked Whistler trails) in headless Chromium and measures
// what software GL can measure fairly: time to ride, draw calls and triangles per frame, the rider's mesh
// count, the cost of one physics step on the real streamed world, and the game's own CPU time per frame
// (update + render submit). GPU frame rate needs a real GPU: the F3 overlay shows it live.
// Run: node tests/browser/perf.smoke.mjs   (prints the numbers as JSON; fails if a budget is broken)
import assert from 'node:assert/strict';
import { serve, chromium, boot, WHISTLER } from './harness.mjs';

const BUDGET = {
  loadMs: 25000,          // goto → riding (software GL, synthetic tiles answered instantly)
  riderMeshes: 46,        // the rider + bike: 76 meshes before merging rigid parts
  stepUs: 120,            // one 1/120 s physics step on the real world (height, normals, surface, trees)
  calls: { low: 220, high: 420 },
};
const { srv, origin } = await serve();
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [], out = {};
try {
  for (const quality of ['low', 'high']) {
    const t0 = Date.now();
    const { page, ctx } = await boot(browser, origin, 'desktop', WHISTLER, errors, { quality });
    const loadMs = Date.now() - t0;
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(4000);
    await page.keyboard.up('KeyW');
    const m = await page.evaluate(async () => {
      const d = window.__dirtline, info = d.renderer.info.render;
      let meshes = 0; d.rider.traverse((o) => { if (o.isMesh) meshes++; });
      // physics cost on the live world: step a copy of the bike 2400 times
      const { step, newBike, placeBike } = await import('/src/bike.js');
      const b = newBike(0, 0, 0, 0); placeBike(d.world, b, d.bike.p.x, d.bike.p.z, d.bike.yaw);
      const inp = { pedal: 1, brake: 0, steer: 0.2, lean: 0, hop: false, trick: false, tuck: false, sprint: false };
      const t = performance.now(); for (let i = 0; i < 2400; i++) step(d.world, b, inp, 1 / 120);
      const stepUs = ((performance.now() - t) / 2400) * 1000;
      return { calls: info.calls, tris: info.triangles, meshes, stepUs, cpuMs: d.stats.cpuMs(), fps: d.stats.fps(), frames: d.stats.count };
    });
    out[quality] = { loadMs, ...m };
    assert.ok(loadMs < BUDGET.loadMs, `${quality}: load ${loadMs} ms`);
    assert.ok(m.meshes <= BUDGET.riderMeshes, `${quality}: rider meshes ${m.meshes}`);
    assert.ok(m.stepUs < BUDGET.stepUs, `${quality}: physics step ${m.stepUs.toFixed(1)} µs`);
    assert.ok(m.calls > 10 && m.calls < BUDGET.calls[quality], `${quality}: ${m.calls} draw calls`);
    assert.ok(m.frames > 5 && Number.isFinite(m.cpuMs) && m.cpuMs > 0, 'frame stats running');
    await ctx.close();
  }
  assert.deepEqual(errors, [], 'no page errors');
  console.log('perf ok', JSON.stringify(out));
} finally {
  await browser.close();
  srv.close();
}
