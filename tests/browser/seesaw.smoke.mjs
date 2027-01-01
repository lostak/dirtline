// See-saws (src/seesaw.js) in the real page, at the North Shore as baked: one stands where it is planned, the bike rides up it by its own pedals,
// it tips once the bike is past its middle, the plank drawn lies as it is ridden, it is told, and in the replay it turns again.
// Run: node tests/browser/seesaw.smoke.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium, serve, boot } from './harness.mjs';

const spot = JSON.parse(await readFile(new URL('../../data/trails/northshore.json', import.meta.url), 'utf8'));
const { srv, origin } = await serve(), browser = await chromium.launch(), errors = [], renderEvery = process.env.CI ? 8 : 2;
try {
  const { page: p, ctx } = await boot(browser, origin, 'portrait', `?at=${spot.lat.toFixed(5)},${spot.lon.toFixed(5)}&n=North%20Shore&s=northshore`, errors, { renderEvery });
  await p.waitForFunction(() => { const d = window.__dirtline; return !d.ride.hold && !d.paused() && d.world.bridges.saws.length; }, null, { timeout: 60000 }); await p.evaluate(() => { document.getElementById('tutSkip')?.click(); });
  // the nearest one that somebody built (none where the ground turned out too steep)
  const n = await p.evaluate(() => { const d = window.__dirtline, b = d.bike.p; window.__saws = d.world.bridges.saws.slice().sort((a, c) => Math.hypot(a.cx - b.x, a.cz - b.z) - Math.hypot(c.cx - b.x, c.cz - b.z)); return window.__saws.length; }); let at = null;
  for (let k = 0; k < n && !at; k++) {
    await p.evaluate((k) => { const s = window.__saw = window.__saws[k], a = s.path[0]; window.__dirtline.together.h.teleport(a.x - a.dx * 6, a.z - a.dz * 6, Math.atan2(-a.dx, -a.dz)); }, k);
    await p.waitForFunction(() => { const d = window.__dirtline; return window.__saw.geo && !d.ride.hold && !d.paused(); }, null, { timeout: 60000 }); at = await p.evaluate(() => (window.__saw.none ? null : { trail: window.__saw.trail, ends: window.__saw.ends }));
  }
  assert.ok(at, `${n} planned, none stands`);
  const r = await p.evaluate(() => new Promise((ok) => {
    const d = window.__dirtline, s = window.__saw, m = s.path[1], b = d.bike, out = { high: 0, off: 0, drawn: 0, turned: 0, first: null, early: 0, frames: 0 }, key = (t) => window.dispatchEvent(new KeyboardEvent(t, { code: 'KeyW', key: 'w', bubbles: true }));
    const f = () => {
      const u = (b.p.x - m.x) * m.dx + (b.p.z - m.z) * m.dz, c = (b.p.z - m.z) * m.dx - (b.p.x - m.x) * m.dz; if (++out.frames > 4000 || b.crashed || u > 8) { key('keyup'); return ok({ ...out, u, crashed: b.crashed }); }
      b.yaw = Math.atan2(-m.dx, -m.dz) + c * 0.3; key(b.speed < 3 ? 'keydown' : 'keyup'); const plank = d.world.bridges.planks.get(s); if (plank) out.drawn = Math.max(out.drawn, Math.abs(plank.rotation.z - s.tilt));
      if (Math.abs(u) < s.L / 2 && b.grounded) { out.high = Math.max(out.high, b.p.y - d.world.terrain.height(b.p.x, b.p.z, true)); out.off = Math.max(out.off, Math.abs(b.p.y - d.world.terrain.height(b.p.x, b.p.z))); }
      if (u < -0.3) out.early = Math.max(out.early, Math.abs(s.tilt - s.ends[0])); if (u > 0) out.turned = Math.max(out.turned, s.ends[0] - s.tilt); requestAnimationFrame(f);
    }; f();
  }));
  console.log(JSON.stringify({ n, at, r })); const all = at.ends[0] - at.ends[1];
  assert.ok(!r.crashed && r.u > 8, 'over it'); assert.ok(r.high > 0.5, `${r.high} m up`); assert.ok(r.off < 0.1, `wheels ${r.off} m off it`); assert.ok(r.early < 0.03, 'it lies still till the middle'); assert.ok(r.turned > all - 0.02, `turned by ${r.turned} of ${all}`); assert.ok(r.drawn < 0.12, `drawn ${r.drawn} rad off`);
  await p.waitForFunction(() => [...document.querySelectorAll('*')].some((e) => !e.children.length && /See-saw ridden/.test(e.textContent)) || /"ladders\\?":1/.test(JSON.stringify(localStorage)), null, { timeout: 20000 });
  // once more in the replay, the bike on its plank all the way
  await p.evaluate(() => { document.getElementById('bReplay').click(); }); await p.waitForFunction(() => window.__dirtline.replay, null, { timeout: 20000 });
  const q = await p.evaluate(() => new Promise((ok) => { const d = window.__dirtline, s = window.__saw, m = s.path[1], t0 = performance.now(), out = { lo: 9, hi: -9, off: 0, n: 0 }; const f = () => { const R = d.replay; if (!R || performance.now() - t0 > 25000 || (out.n > 3 && (R.f.x - m.x) * m.dx + (R.f.z - m.z) * m.dz > 5)) return ok(out); const u = (R.f.x - m.x) * m.dx + (R.f.z - m.z) * m.dz; if (Math.abs(u) < s.L / 2 - 0.1 && Math.abs(u) > 0.6) { out.n++; out.lo = Math.min(out.lo, s.tilt); out.hi = Math.max(out.hi, s.tilt); out.off = Math.max(out.off, Math.abs(R.f.y - d.world.terrain.height(R.f.x, R.f.z))); } requestAnimationFrame(f); }; f(); }));
  console.log('replay', JSON.stringify(q)); assert.ok(q.n > 3 && q.hi - q.lo > all * 0.8 && q.off < 0.12, 'it turns in the replay as it did');
  assert.deepEqual(errors, []); console.log('seesaw smoke OK'); await ctx.close();
} finally { await browser.close(); srv.close(); }
