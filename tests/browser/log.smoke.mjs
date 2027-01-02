// A log ride (src/logs.js) in the real page, at the North Shore as baked, and a thunderstorm over it (src/storm.js): one lies where it is planned; the bike, steered
// onto its ramp by its keys and then let go, rolls along the trunk to the far end and it is told; the storm comes with its light, flashes, draws its bolt
// and is gone with it again.
// Run: node tests/browser/log.smoke.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium, serve, boot } from './harness.mjs';

const spot = JSON.parse(await readFile(new URL('../../data/trails/northshore.json', import.meta.url), 'utf8'));
const { srv, origin } = await serve(), browser = await chromium.launch(), errors = [], renderEvery = process.env.CI ? 8 : 2;
try {
  const { page: p, ctx } = await boot(browser, origin, 'portrait', `?at=${spot.lat.toFixed(5)},${spot.lon.toFixed(5)}&n=North%20Shore&s=northshore`, errors, { renderEvery });
  await p.waitForFunction(() => { const d = window.__dirtline; return !d.ride.hold && !d.paused() && d.world.bridges.logs.length; }, null, { timeout: 60000 }); await p.evaluate(() => { document.getElementById('tutSkip')?.click(); });
  const n = await p.evaluate(() => { const d = window.__dirtline, b = d.bike.p; window.__logs = d.world.bridges.logs.slice().sort((a, c) => Math.hypot(a.cx - b.x, a.cz - b.z) - Math.hypot(c.cx - b.x, c.cz - b.z)); return window.__logs.length; }); let at = null;
  for (let k = 0; k < n && !at; k++) {
    await p.evaluate((k) => { const s = window.__log = window.__logs[k], a = s.path[0]; window.__dirtline.together.h.teleport(a.x - a.dx * 9 + a.dz * s.off * s.side, a.z - a.dz * 9 - a.dx * s.off * s.side, Math.atan2(-a.dx, -a.dz)); }, k);
    await p.waitForFunction(() => { const d = window.__dirtline; return window.__log.geo && !d.ride.hold && !d.paused(); }, null, { timeout: 60000 }); at = await p.evaluate(() => (window.__log.none ? null : { trail: window.__log.trail, trunk: window.__log.trunk, side: window.__log.side, L: window.__log.L }));
  }
  assert.ok(at, `${n} planned, none lies there`);
  // from the trail beside it: toward its line by the bars, and hands off once there
  const r = await p.evaluate(() => new Promise((ok) => {
    const d = window.__dirtline, s = window.__log, a = s.path[0], b = d.bike, out = { on: 0, high: 0, off: 0, wide: 0, free: 0, frames: 0, held: 0 }, down = {}, key = (c, k, v) => { if (!!down[c] !== v) { down[c] = v; window.dispatchEvent(new KeyboardEvent(v ? 'keydown' : 'keyup', { code: c, key: k, bubbles: true })); } };
    b.yaw = Math.atan2(-a.dx, -a.dz); const f = () => {
      const X = b.p.x - a.x, Z = b.p.z - a.z, u = X * a.dx + Z * a.dz, c = Z * a.dx - X * a.dz; if (++out.frames > 5000 || b.crashed || u > s.L + 3) { for (const [q, k] of [['KeyW', 'w'], ['KeyA', 'a'], ['KeyD', 'd']]) key(q, k, false); return ok({ ...out, u, crashed: b.crashed }); }
      key('KeyW', 'w', b.speed < 3.5); if (u < -2) { b.yaw = Math.atan2(-a.dx, -a.dz) + Math.max(-0.5, Math.min(0.5, c * 0.6)); } else { key('KeyA', 'a', false); key('KeyD', 'd', false); out.free++; }
      const h = d.world.bridges.holdAt(b.p.x, b.p.z); if (h) out.held = Math.max(out.held, h.k);
      if (u > s.ramp && u < s.L - s.ramp) { out.wide = Math.max(out.wide, Math.abs(c)); if (b.grounded) { out.on++; out.high = Math.max(out.high, b.p.y - d.world.terrain.height(b.p.x, b.p.z, true)); out.off = Math.max(out.off, Math.abs(b.p.y - d.world.terrain.height(b.p.x, b.p.z))); } } requestAnimationFrame(f);
    }; f();
  }));
  console.log(JSON.stringify({ n, at, r })); assert.ok(!r.crashed && r.u > at.L, 'to its far end'); assert.ok(r.on > 3 && r.high > 0.35, `${r.high} m up`); assert.ok(r.wide < 0.27 && r.held === 1, `${r.wide} m from its middle`); assert.ok(r.off < 0.1, `wheels ${r.off} m off it`);
  await p.waitForFunction(() => /"ladders\\?":1/.test(JSON.stringify(localStorage)), null, { timeout: 20000 });
  // a thunderstorm
  const calm = await p.evaluate(() => window.__dirtline.stage.renderer.toneMappingExposure); await p.evaluate(() => { document.querySelector('[data-set="light"] [data-v="storm"]').click(); }); await p.waitForFunction(() => window.__dirtline.storming && window.__dirtline.storm.key, null, { timeout: 15000 });
  // (by a clock that goes 50 ms a frame from just before one strikes: this page draws a frame or two a second)
  const flash = await p.evaluate(async () => {
    const d = window.__dirtline, M = await import(new URL('src/storm.js', location.href)), key = d.storm.key, R = d.stage.renderer, c = d.stage.camera.position; let n = Math.floor(Date.now() / 1000 / M.STORM.SLOT), s = null; while (!(s = M.strikeIn(key, n)) || Math.hypot(s.x - c.x, s.z - c.z) > 3500) n++;
    const tick = d.storm.tick.bind(d.storm), out = { dark: R.toneMappingExposure, lit: 1, bolt: 0, heard: 0, after: 0 }; let T = s.at - 0.3; const far = Math.hypot(s.x - c.x, s.z - c.z) / 343;
    return new Promise((ok) => { d.storm.tick = (k, t, x, z) => {
      let b = false; d.stage.scene.traverse((o) => { if (o.visible && o.material && o.material.uniforms && o.material.uniforms.tint && o.geometry.attributes.side) b = true; }); out.lit = Math.max(out.lit, R.toneMappingExposure / out.dark); if (b) out.bolt++; if (T - s.at > 1.6 && T < s.at + far - 1) { out.after = R.toneMappingExposure / out.dark; T = s.at + far - 0.1; }
      const r = tick(k, T += 0.05, x, z); out.heard += r.heard.filter((h) => h.s.seed === s.seed).length; if (T > s.at + far + 0.4) { d.storm.tick = tick; ok({ ...out, still: b }); } return r; }; });
  });
  console.log('storm', JSON.stringify(flash)); assert.ok(flash.lit > 1.2 && flash.lit < 1.9 && flash.bolt > 3, 'it lightens'); assert.ok(Math.abs(flash.after - 1) < 0.05 && !flash.still, 'and is dark again'); assert.equal(flash.heard, 1, 'its thunder, once'); await p.evaluate(() => { document.querySelector('[data-set="light"] [data-v="day"]').click(); }); await p.waitForFunction((c) => !window.__dirtline.storming && !window.__dirtline.storm.key && Math.abs(window.__dirtline.stage.renderer.toneMappingExposure / c - 1) < 0.4, calm, { timeout: 15000 });
  assert.deepEqual(errors, []); console.log('log smoke OK'); await ctx.close();
} finally { await browser.close(); srv.close(); }
