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
  readyMs: 12000,         // the loading itself, up to the first picture (the game's own mark 'dl:riding')
  firstPicture: 9,        // the first picture, for which a software GL makes machine code of some 50 shaders, against one picture later on: 4 to 6 times it
  overLow: 2.4,           // High may take so many times as long as Low did just before, on the same machine, where that is more: a hosted runner is at times
                          // half as fast as an hour before (Dec 25: every check took twice as long, High 29 s, and here it was level with the version before)
  riderMeshes: 46,        // the rider + bike: 76 meshes before merging rigid parts
  stepUs: 120,            // one 1/120 s physics step on the real world (height, normals, surface, trees)
  calls: { low: 220, high: 420 },
  tris: { low: 1.0e6, high: 1.6e6 },   // Whistler, synthetic forests: 1.17M / 2.53M before chunked dressing + RTIN terrain, ~0.5M / ~0.85M after
};
const { srv, origin } = await serve();
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [], out = {};
try {
  for (const quality of ['low', 'high']) {
    // How long the loading takes, not the pictures drawn meanwhile: a hosted runner draws one in 3 to 6 s, and the same load happens to draw two or six
    // (Dec 26: Low drew few, High many, and High was "2.6 times slower" with the same code as the day before). A load over the budget is done once
    // more and the quicker of the two counts: loading that has really become slower is slow both times.
    const most = Math.max(BUDGET.loadMs, quality === 'high' ? BUDGET.overLow * out.low.loadMs : 0), loads = [], readies = []; let page, ctx;
    for (;;) {
      const t0 = Date.now(); ({ page, ctx } = await boot(browser, origin, 'desktop', WHISTLER, errors, { quality, imagery: true, renderEvery: 6 }));
      await page.waitForFunction(() => window.__dirtline.world.stats.trees > 0, null, { timeout: 60000 }).catch(() => {});
      loads.push(Date.now() - t0); readies.push(await page.evaluate(() => performance.getEntriesByName('dl:riding')[0].startTime)); if (loads.length > 1 || loads[0] < most) break; await ctx.close();
    }
    const loadMs = Math.min(...loads); await page.evaluate(() => { window.__dirtline.renderEvery = 1; });
    await page.keyboard.down('KeyW');
    // the most draw calls in any one frame of the first seconds, while land is still arriving: that is where a hitch would be
    const peak = await page.evaluate(async () => { const info = window.__dirtline.renderer.info.render, T = performance.now(); let hi = 0; while (performance.now() - T < 4000) { await new Promise((q) => requestAnimationFrame(q)); hi = Math.max(hi, info.calls); } return hi; });
    assert.ok(peak < BUDGET.calls[quality], `${quality}: ${peak} draw calls in one frame while loading`);
    await page.keyboard.up('KeyW');
    // a few frames to measure: on a hosted runner's software GL a frame can take over a second, and the world is
    // ready sooner than it was, so 4 s of riding alone may hold fewer than 6
    await page.waitForFunction(() => window.__dirtline.stats.count > 5, null, { timeout: 45000 }).catch(() => {});
    const m = await page.evaluate(async () => {
      const d = window.__dirtline, info = d.renderer.info.render;
      let meshes = 0; d.rider.traverse((o) => { if (o.isMesh) meshes++; });
      // physics cost on the live world: step a copy of the bike 2400 times
      const { step, newBike, placeBike } = await import('/src/bike.js');
      const b = newBike(0, 0, 0, 0); placeBike(d.world, b, d.bike.p.x, d.bike.p.z, d.bike.yaw);
      const inp = { pedal: 1, brake: 0, steer: 0.2, lean: 0, hop: false, trick: false, tuck: false, sprint: false };
      const t = performance.now(); for (let i = 0; i < 2400; i++) step(d.world, b, inp, 1 / 120);
      const stepUs = ((performance.now() - t) / 2400) * 1000;
      return { trees: d.world.stats.trees, calls: info.calls, tris: info.triangles, meshes, stepUs, cpuMs: d.stats.cpuMs(), fps: d.stats.fps(), frames: d.stats.count };
    });
    out[quality] = { loadMs, peak, ...m };
    console.log(`${quality}: riding after ${loads.join(', then ')} ms`);
    assert.ok(m.trees > 1000, `${quality}: forests planted from the imagery (${m.trees} trees)`);
    assert.ok(m.tris < BUDGET.tris[quality], `${quality}: ${m.tris} triangles`);
    assert.ok(m.meshes <= BUDGET.riderMeshes, `${quality}: rider meshes ${m.meshes}`);
    assert.ok(m.stepUs < BUDGET.stepUs, `${quality}: physics step ${m.stepUs.toFixed(1)} µs`);
    assert.ok(m.calls > 10 && m.calls < BUDGET.calls[quality], `${quality}: ${m.calls} draw calls`);
    // a tile planted this instant draws only what the far forest doesn't stand in for (not every piece until the next pass)
    const late = await page.evaluate(async () => {
      const { treesShown } = await import('/src/world.js'), { rectDist } = await import('/src/lod.js'), w = window.__dirtline.world, S = w.q.spires;
      let n = 0, drawn = 0; for (const t of [...w.tiles.values()].filter((q) => q.trees && q.spires)) { w.plantTrees(t, t.treeRaw); for (const im of t.trees.children) { if (im.visible) drawn++; if (im.visible !== treesShown(rectDist(im.userData.b, w.focus.x, w.focus.z), t.spires, S)) n++; } }
      return { n, drawn };
    });
    assert.ok(late.drawn > 0 && late.n === 0, `${quality}: ${late.n} pieces of newly planted forest drawn that should not be`);
    // FrameStats drops frames over 1 s as stalls (by design). A hosted runner's software GL can take longer than
    // that for every high-quality frame, so there the stats legitimately stay empty: check a frame's length first.
    const frameMs = await page.evaluate(() => new Promise((r) => requestAnimationFrame((a) => requestAnimationFrame((b) => r(b - a)))));
    out[quality].frameMs = Math.round(frameMs);
    // Over the budget: is it the game, or a machine that draws a picture in 5 s? (Dec 28: 26 s twice on such a runner, with a version that loads as fast as the one before it.)
    // Then the loading up to the first picture has its own budget, and that picture is held against how long this machine takes over any
    if (loadMs >= most) { const k = loads.indexOf(loadMs), first = loadMs - readies[k]; console.log(`${quality}: ready to draw after ${readies[k].toFixed(0)} ms, the first picture ${first.toFixed(0)} ms, one now ${frameMs.toFixed(0)} ms`); assert.ok(readies[k] < BUDGET.readyMs && first < BUDGET.firstPicture * frameMs, `${quality}: load ${loadMs} ms, at most ${Math.round(most)}`); }
    if (frameMs < 900) assert.ok(m.frames > 5 && Number.isFinite(m.cpuMs) && m.cpuMs > 0, `${quality}: frame stats running (${m.frames} frames)`);
    else console.log(`${quality}: frames take ${Math.round(frameMs)} ms on this GL (over FrameStats' 1 s stall cut): stats check skipped`);
    await ctx.close();
  }
  assert.deepEqual(errors, [], 'no page errors');
  console.log('perf ok', JSON.stringify(out));
} finally {
  await browser.close();
  srv.close();
}
