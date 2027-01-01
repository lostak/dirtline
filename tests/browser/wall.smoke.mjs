// Wall rides (src/wallride.js) in the real page, at Leogang as baked: a wall of planks is ridden hands off and with a push of the keys toward it.
// It carries you round, higher with the push; its timber is drawn where the tyres are, and the ride is told and counts.
// Run: node tests/browser/wall.smoke.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium, serve, boot, HILL } from './harness.mjs';

HILL.fall = 0.1; HILL.top = 4000;
const spot = JSON.parse(await readFile(new URL('../../data/trails/leogang.json', import.meta.url), 'utf8'));
const { srv, origin } = await serve(), browser = await chromium.launch(), errors = [], renderEvery = process.env.CI ? 8 : 2;
try {
  const { page: p, ctx } = await boot(browser, origin, 'portrait', `?at=${spot.lat.toFixed(5)},${spot.lon.toFixed(5)}&n=Leogang&s=leogang`, errors, { renderEvery });
  await p.waitForFunction(() => { const d = window.__dirtline; return !d.ride.hold && !d.paused() && d.world.featureList && d.world.terrain.tiles.size > 3; }, null, { timeout: 60000 });
  const n = await p.evaluate(() => {
    document.getElementById('tutSkip')?.click(); const d = window.__dirtline, b = d.bike.p, W = d.world.featureList.filter((f) => f.wall && f.R > 12 && f.len > 15).sort((a, c) => Math.hypot(a.x - b.x, a.z - b.z) - Math.hypot(c.x - b.x, c.z - b.z)), f = W[0]; if (!f) return { walls: 0 };
    d.together.h.teleport(f.x, f.z, 0); window.__wall = f; return { walls: W.length, h: f.h, R: f.R };
  });
  assert.ok(n.walls > 3, `${n.walls} walls`);
  await p.waitForFunction(() => { const d = window.__dirtline, f = window.__wall; return !d.ride.hold && !d.paused() && d.world.height(f.x, f.z) != null && [...d.world.tiles.values()].some((t) => (t.dress || []).some((c) => c.b && f.x >= c.b[0] && f.x < c.b[1] && f.z >= c.b[2] && f.z < c.b[3] && c.geo[0] && c.geo[0].wood)); }, null, { timeout: 60000 });
  // along the bend's circle up to its foot; from there on only the keys
  const ride = (push) => p.evaluate((push) => new Promise((ok) => {
    const d = window.__dirtline, f = window.__wall, b = d.bike, T = d.world.terrain, at = (a, r = f.R) => { const th = f.a0 + a / f.R; return [f.cx + Math.cos(th) * r, f.cz + Math.sin(th) * r, -Math.sin(th), Math.cos(th)]; }, L = f.len / 2, [ax, az] = at(-L), [bx, bz] = at(L), s = T.base(ax, az) >= T.base(bx, bz) ? 1 : -1;
    const along = () => { const q = Math.atan2(b.p.z - f.cz, b.p.x - f.cx) - f.a0; return Math.atan2(Math.sin(q), Math.cos(q)) * f.R * s; }, [sx, sz, tx, tz] = at(-s * (L + 1)), dx = tx * s, dz = tz * s;
    const right = (f.x - f.cx) * -(f.dz * Math.sign(f.dx * at(0)[2] + f.dz * at(0)[3]) * s) + (f.z - f.cz) * (f.dx * Math.sign(f.dx * at(0)[2] + f.dz * at(0)[3]) * s) > 0, code = right ? 'KeyD' : 'KeyA', key = (type) => window.dispatchEvent(new KeyboardEvent(type, { code, key: code[3].toLowerCase(), bubbles: true }));
    const out = { up: 0, far: 0, frames: 0, on: 0 }; d.together.h.teleport(sx, sz, Math.atan2(-dx, -dz)); let down = false, free = false;
    const go = () => {
      const a = along(), r = Math.hypot(b.p.x - f.cx, b.p.z - f.cz) - f.R; if (a > -L + 0.5) free = true;
      if (++out.frames > 2500 || b.crashed || a > L - 1.5) { if (down) key('keyup'); return ok({ ...out, a, end: L, crashed: b.crashed }); }
      if (!free) { const [x, z, ux, uz] = at(a * s); b.yaw = Math.atan2(-ux * s, -uz * s); b.v.x = ux * s * 9; b.v.z = uz * s * 9; b.p.x = x; b.p.z = z; }
      else { out.far = Math.max(out.far, Math.abs(r)); if (b.boards) { out.on++; out.up = Math.max(out.up, b.boards.up); } }
      const want = push && free && a > -L + 0.8 && a < -L + 3.4; if (want !== down) { key(want ? 'keydown' : 'keyup'); down = want; }
      requestAnimationFrame(go);
    }; go();
  }), push);
  const none = await ride(false); console.log(JSON.stringify({ n, none })); assert.ok(!none.crashed && none.a > none.end - 2 && none.far < 2.7, `round it: ${JSON.stringify(none)}`);
  const mine = await ride(true); console.log(JSON.stringify({ mine })); assert.ok(!mine.crashed && mine.a > mine.end - 2 && mine.far < 3, `round it: ${JSON.stringify(mine)}`); assert.ok(mine.up > none.up + 0.2 && mine.up > 1.1 && mine.up <= n.h + 0.01, `higher: ${mine.up} m, ${none.up} without`);
  // told, and counted
  await p.waitForFunction(() => /walls\\*":[1-9]/.test(JSON.stringify(Object.fromEntries(Object.entries(localStorage)))) || [...document.querySelectorAll('*')].some((e) => !e.children.length && /^Wall ride$/.test(e.textContent) && e.closest('#hud,.toast,#toast')), null, { timeout: 20000 });
  assert.deepEqual(errors, []); await ctx.close();
} finally { await browser.close(); srv.close(); }
