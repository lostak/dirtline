// Gap jumps (src/trails.js GAP) in the real page, at Leogang as baked: one is dug, staked and ridden. Fast over it, it says so and counts.
// Its flag stands where the wheels came down.
// Run: node tests/browser/gap.smoke.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium, serve, boot } from './harness.mjs';

const spot = JSON.parse(await readFile(new URL('../../data/spots/leogang.json', import.meta.url), 'utf8'));
const { srv, origin } = await serve(), browser = await chromium.launch(), errors = [], renderEvery = process.env.CI ? 8 : 2;
try {
  const { page: p, ctx } = await boot(browser, origin, 'portrait', `?at=${spot.lat.toFixed(5)},${spot.lon.toFixed(5)}&n=Leogang&s=leogang`, errors, { renderEvery });
  await p.waitForFunction(() => { const d = window.__dirtline; return !d.ride.hold && !d.paused() && d.world.featureList; }, null, { timeout: 60000 });
  const n = await p.evaluate(() => {
    document.getElementById('tutSkip')?.click(); const d = window.__dirtline, b = d.bike.p, G = d.world.featureList.filter((f) => f.gap).sort((a, c) => Math.hypot(a.x - b.x, a.z - b.z) - Math.hypot(c.x - b.x, c.z - b.z)), f = window.__gap = G[0];
    d.together.h.teleport(f.x, f.z, 0); return { gaps: G.length, h: f.h, gap: f.gap };
  });
  assert.ok(n.gaps > 10, `${n.gaps} gap jumps`);
  await p.waitForFunction(() => { const d = window.__dirtline, f = window.__gap; return !d.ride.hold && !d.paused() && d.world.terrain.ready !== false && d.world.height(f.x, f.z) != null; }, null, { timeout: 60000 });
  // down the hill at it, held on its line up to the lip; from there it flies by itself
  const r = await p.evaluate(() => new Promise((ok) => {
    const d = window.__dirtline, f = window.__gap, b = d.bike, T = d.world.terrain, s = T.base(f.x - f.dx * 9, f.z - f.dz * 9) > T.base(f.x + f.dx * 9, f.z + f.dz * 9) ? 1 : -1, dx = f.dx * s, dz = f.dz * s, half = f.len / 2, out = { frames: 0, pit: null, flew: 0 };
    out.pit = featureDip(); function featureDip() { const y = (a) => d.world.features.height(f.x + dx * a, f.z + dz * a); return y(half - f.ramp) - y(0); }
    d.together.h.teleport(f.x - dx * (half + 1), f.z - dz * (half + 1), Math.atan2(-dx, -dz));
    const go = () => {
      const a = (b.p.x - f.x) * dx + (b.p.z - f.z) * dz; if (++out.frames > 2000 || b.crashed || a > half + 8) return ok({ ...out, a, crashed: b.crashed });
      if (b.grounded && a < -(half - f.ramp)) { b.yaw = Math.atan2(-dx, -dz); b.v.x = dx * 11.5; b.v.z = dz * 11.5; b.p.x = f.x + dx * a; b.p.z = f.z + dz * a; } if (!b.grounded && Math.abs(a) < 0.8) out.flew++;
      requestAnimationFrame(go);
    }; go();
  }));
  console.log(JSON.stringify({ n, r })); assert.ok(!r.crashed && r.a > 0, 'over it in one piece'); assert.ok(Math.abs(r.pit - n.gap) < 0.05, `dug ${n.gap.toFixed(2)} m deep: ${r.pit.toFixed(2)}`); assert.ok(r.flew > 0, 'in the air over the pit');
  await p.waitForFunction(() => /"gaps\\?":[1-9]/.test(JSON.stringify(localStorage)) || [...document.querySelectorAll('*')].some((e) => !e.children.length && /Gap cleared|\+ Gap/.test(e.textContent)), null, { timeout: 20000 });
  // and a flag stands where the wheels came down (src/farflag.js), kept for the next ride
  const flag = await p.waitForFunction(() => { let c = 0; window.__dirtline.stage.scene.traverse((o) => { if (o.name === 'distance flag' && o.visible) c += o.count; }); const kept = JSON.parse(localStorage.getItem('dirtline:far') || '[]'); return c >= 2 && kept.length ? kept[0][3] / 10 : 0; }, null, { timeout: 20000 }).then((h) => h.jsonValue());
  assert.ok(flag >= 5 && flag < 25, `${flag} m`); console.log(`flag at ${flag} m`);
  assert.deepEqual(errors, []); await ctx.close();
} finally { await browser.close(); srv.close(); }
