// Hips (src/hips.js) in the real page, at Leogang as baked: a jump built in a bend is ridden, the bike turned with it in the air by the keys.
// It rides away the way the trail goes on, it is told and it counts; with hands off it goes only part of the way round and doesn't.
// Run: node tests/browser/hip.smoke.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium, serve, boot, HILL } from './harness.mjs';

HILL.fall = 0.5; HILL.top = 4000;
const spot = JSON.parse(await readFile(new URL('../../data/trails/leogang.json', import.meta.url), 'utf8'));
const { srv, origin } = await serve(), browser = await chromium.launch(), errors = [], renderEvery = process.env.CI ? 8 : 2;
try {
  const { page: p, ctx } = await boot(browser, origin, 'portrait', `?at=${spot.lat.toFixed(5)},${spot.lon.toFixed(5)}&n=Leogang&s=leogang`, errors, { renderEvery });
  await p.waitForFunction(() => { const d = window.__dirtline; return !d.ride.hold && !d.paused() && d.world.featureList && d.world.terrain.tiles.size > 3; }, null, { timeout: 60000 });
  const n = await p.evaluate(() => {
    document.getElementById('tutSkip')?.click(); const d = window.__dirtline, b = d.bike.p, H = d.world.featureList.filter((f) => f.ex !== undefined).sort((a, c) => Math.hypot(a.x - b.x, a.z - b.z) - Math.hypot(c.x - b.x, c.z - b.z)), f = H[0]; if (!f) return { hips: 0 };
    d.together.h.teleport(f.x, f.z, 0); window.__hip = f; return { hips: H.length, h: f.h, len: f.len };
  });
  assert.ok(n.hips > 10, `${n.hips} hips`);
  await p.waitForFunction(() => { const d = window.__dirtline, f = window.__hip; return !d.ride.hold && !d.paused() && d.world.height(f.x, f.z) != null; }, null, { timeout: 60000 });
  // at it the way the hill falls, held on its line up to the lip; from there on only the keys
  const ride = (steer) => p.evaluate((steer) => new Promise((ok) => {
    const d = window.__dirtline, f = window.__hip, b = d.bike, T = d.world.terrain, s = T.base(f.x - f.dx * 9, f.z - f.dz * 9) >= T.base(f.x + f.ex * 9, f.z + f.ez * 9) ? 1 : -1, [dx, dz, ex, ez] = s > 0 ? [f.dx, f.dz, f.ex, f.ez] : [-f.ex, -f.ez, -f.dx, -f.dz], lip = f.len / 2 - f.ramp;
    const turn = Math.atan2(dx * ez - dz * ex, dx * ex + dz * ez), code = turn > 0 ? 'KeyD' : 'KeyA', key = (type) => window.dispatchEvent(new KeyboardEvent(type, { code, key: code[3].toLowerCase(), bubbles: true })), round = (x, z) => Math.atan2(dx * z - dz * x, dx * x + dz * z);
    const out = { turn, air: 0, frames: 0, top: d.world.features.height(f.x, f.z) }; d.together.h.teleport(f.x - dx * (f.len / 2 + 1), f.z - dz * (f.len / 2 + 1), Math.atan2(-dx, -dz)); let down = false, left = false;
    const go = () => {
      const X = b.p.x - f.x, Z = b.p.z - f.z, a = X * dx + Z * dz; if (!b.grounded && a > -lip - 1) { left = true; out.air++; }
      if (++out.frames > 2500 || b.crashed || (left && b.grounded)) { if (down) key('keyup'); return ok({ ...out, a: X * ex + Z * ez, crashed: b.crashed, goes: round(b.v.x, b.v.z) }); }
      if (!left && a < -lip) { b.yaw = Math.atan2(-dx, -dz); b.v.x = dx * 10.5; b.v.z = dz * 10.5; b.p.x = f.x + dx * a; b.p.z = f.z + dz * a; }
      const want = steer && left && round(-Math.sin(b.yaw), -Math.cos(b.yaw)) / turn < 0.95; if (want !== down) { key(want ? 'keydown' : 'keyup'); down = want; }
      requestAnimationFrame(go);
    }; go();
  }), steer);
  const count = () => p.evaluate(() => window.__dirtline.progress ? window.__dirtline.progress.stats.hips : +(JSON.stringify(Object.fromEntries(Object.entries(localStorage))).match(/hips\\+":(\d+)/) || [0, 0])[1]);
  const none = await ride(false); console.log(JSON.stringify({ n, none })); assert.ok(!none.crashed && none.air > 3 && none.a > 0, `over it: ${JSON.stringify(none)}`); assert.ok(Math.abs(none.top - n.h) < 0.01); assert.ok(none.goes / none.turn > 0.45 && none.goes / none.turn < 0.78, 'part of the way by itself'); assert.equal(await count(), 0);
  const mine = await ride(true); console.log(JSON.stringify({ mine })); assert.ok(!mine.crashed && mine.goes / mine.turn > 0.85 && mine.goes / mine.turn < 1.15, `round with it: ${JSON.stringify(mine)}`);
  await p.waitForFunction(() => /hips\\*":[1-9]/.test(JSON.stringify(Object.fromEntries(Object.entries(localStorage)))) || [...document.querySelectorAll('*')].some((e) => !e.children.length && /^Hip|\+ Hip/.test(e.textContent) && e.closest('#hud,.toast,#toast')), null, { timeout: 20000 });
  assert.deepEqual(errors, []); await ctx.close();
} finally { await browser.close(); srv.close(); }
