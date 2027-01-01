// Drops (src/drops.js) in the real page, at Leogang as baked: the land that is in makes some of its rollers into them, and one is ridden.
// Fast you fly off its edge, it says so and counts, and the trail map shows it; slowly you roll down it.
// Run: node tests/browser/drop.smoke.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium, serve, boot, HILL } from './harness.mjs';

HILL.fall = 1.3; HILL.top = 5600;   // 20 in 100
const spot = JSON.parse(await readFile(new URL('../../data/trails/leogang.json', import.meta.url), 'utf8'));
const { srv, origin } = await serve(), browser = await chromium.launch(), errors = [], renderEvery = process.env.CI ? 8 : 2;
try {
  const { page: p, ctx } = await boot(browser, origin, 'portrait', `?at=${spot.lat.toFixed(5)},${spot.lon.toFixed(5)}&n=Leogang&s=leogang`, errors, { renderEvery });
  await p.waitForFunction(() => { const d = window.__dirtline; return !d.ride.hold && !d.paused() && d.world.featureList && d.world.terrain.tiles.size > 3; }, null, { timeout: 60000 });
  const n = await p.evaluate(() => {
    document.getElementById('tutSkip')?.click(); const d = window.__dirtline, b = d.bike.p, D = d.world.knownDrops().sort((a, c) => Math.hypot(a.x - b.x, a.z - b.z) - Math.hypot(c.x - b.x, c.z - b.z)), f = window.__drop = D[0]; if (!f) return { drops: 0, left: d.world.featureList.filter((f) => f.step).length };
    d.together.h.teleport(f.x, f.z, 0); return { drops: D.length, h: f.h, run: f.run, len: f.len, wood: f.wood };
  });
  console.log(JSON.stringify(n)); assert.ok(n.drops > 2, `${n.drops} drops`);
  await p.waitForFunction(() => { const d = window.__dirtline; return !d.ride.hold && !d.paused(); }, null, { timeout: 60000 });
  // down the trail at it, held on its line and at v up to the edge; from there it goes by itself
  const ride = (v) => p.evaluate((v) => new Promise((ok) => {
    const d = window.__dirtline, f = window.__drop, b = d.bike, { dx, dz } = f, edge = f.run - f.len / 2, out = { frames: 0, over: 0, high: 0 }; d.together.h.teleport(f.x - dx * (f.len / 2 + 1), f.z - dz * (f.len / 2 + 1), Math.atan2(-dx, -dz));
    out.step = d.world.features.height(f.x + dx * edge, f.z + dz * edge);
    const go = () => {
      const a = (b.p.x - f.x) * dx + (b.p.z - f.z) * dz; if (++out.frames > 3000 || b.crashed || a > f.len / 2 + 9) return ok({ ...out, a, crashed: b.crashed, flown: d.progress ? d.progress.stats.drops : null });
      if (b.grounded && (a < edge || v < 3)) { b.yaw = Math.atan2(-dx, -dz); b.v.x = dx * v; b.v.z = dz * v; b.p.x = f.x + dx * a; b.p.z = f.z + dz * a; } if (!b.grounded && a > edge) { out.over++; out.high = Math.max(out.high, b.p.y - d.world.height(b.p.x, b.p.z)); }
      requestAnimationFrame(go);
    }; go();
  }), v);
  const count = () => p.evaluate(() => { const m = JSON.stringify(Object.fromEntries(Object.entries(localStorage))).match(/drops\\+":(\d+)/); return m ? +m[1] : 0; });
  const slow = await ride(2); assert.ok(!slow.crashed && slow.a > 0 && slow.over < 3, `rolled: ${JSON.stringify(slow)}`); assert.ok(Math.abs(slow.step - n.h) < 0.35, `as high as it says: ${slow.step} ${n.h}`); assert.equal(await count(), 0);
  const fast = await ride(8); console.log(JSON.stringify({ slow, fast })); assert.ok(!fast.crashed && fast.a > 0, 'off it in one piece'); assert.ok(fast.over > 3 && fast.high > n.h * 0.6, `flown: ${JSON.stringify(fast)}`);
  await p.waitForFunction(() => /drops\\*":[1-9]/.test(JSON.stringify(Object.fromEntries(Object.entries(localStorage)))) || [...document.querySelectorAll('*')].some((e) => !e.children.length && /^Drop|\+ Drop/.test(e.textContent) && e.closest('#hud,.toast,#toast')), null, { timeout: 20000 });
  assert.deepEqual(errors, []); await ctx.close();
} finally { await browser.close(); srv.close(); }
