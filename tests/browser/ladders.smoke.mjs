// Ladder bridges (src/ladders.js) in the real page, at the North Shore as baked: they are planned, stand where the rider is, hold
// the bike up off the ground, count once ridden from end to end, and off the side it is down to the ground.
// Run: node tests/browser/ladders.smoke.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium, serve, boot } from './harness.mjs';

const spot = JSON.parse(await readFile(new URL('../../data/trails/northshore.json', import.meta.url), 'utf8'));
const { srv, origin } = await serve(), browser = await chromium.launch(), errors = [], renderEvery = process.env.CI ? 8 : 2;
try {
  const { page: p, ctx } = await boot(browser, origin, 'portrait', `?at=${spot.lat.toFixed(5)},${spot.lon.toFixed(5)}&n=North%20Shore&s=northshore`, errors, { renderEvery });
  await p.waitForFunction(() => { const d = window.__dirtline; return !d.ride.hold && !d.paused() && d.world.ladders; }, null, { timeout: 60000 });
  await p.evaluate(() => { document.getElementById('tutSkip')?.click(); });
  // the nearest one that stands, long enough to be a ride
  const at = await p.evaluate(() => { const d = window.__dirtline, b = d.bike.p, L = d.world.ladders.filter((l) => l.L > 8).sort((a, c) => Math.hypot(a.cx - b.x, a.cz - b.z) - Math.hypot(c.cx - b.x, c.cz - b.z)); window.__ladder = L[0]; const q = L[0].path[L[0].path.length >> 1]; d.together.h.teleport(q.x, q.z, 0); return { n: d.world.ladders.length, L: L[0].L }; });
  assert.ok(at.n > 20, `${at.n} ladder bridges`);
  await p.waitForFunction(() => { const d = window.__dirtline, l = window.__ladder; return l.y && l.geo && d.world.bridges.meshes.size && !d.ride.hold && !d.paused(); }, null, { timeout: 60000 });
  // from before one end to past the other: held on its line at 4 m/s, as a rider would steer
  const r = await p.evaluate(() => new Promise((ok) => {
    const d = window.__dirtline, l = window.__ladder, P = l.path, n = P.length, b = d.bike, W = d.world, out = { high: 0, worst: 0, frames: 0 };
    const line = [{ x: P[0].x - P[0].dx * 5, z: P[0].z - P[0].dz * 5 }, ...P, { x: P[n - 1].x + P[n - 1].dx * 5, z: P[n - 1].z + P[n - 1].dz * 5 }];
    d.together.h.teleport(line[0].x, line[0].z, Math.atan2(-P[0].dx, -P[0].dz)); let i = 1;
    const f = () => {
      if (++out.frames > 3000 || b.crashed) return ok({ ...out, crashed: b.crashed, i, n });
      while (i < line.length && (line[i].x - b.p.x) * (line[i].x - line[i - 1].x) + (line[i].z - b.p.z) * (line[i].z - line[i - 1].z) < 0.8) i++;
      if (i >= line.length) return ok({ ...out, i, n });
      const x = line[i].x - b.p.x, z = line[i].z - b.p.z, m = Math.hypot(x, z) || 1; b.yaw = Math.atan2(-x, -z); b.v.x = x / m * 4; b.v.z = z / m * 4;
      const on = W.bridges.ladderAt(b.p.x, b.p.z);
      if (on) { const g = W.terrain.height(b.p.x, b.p.z, true), y = W.terrain.height(b.p.x, b.p.z); out.high = Math.max(out.high, b.p.y - g); if (b.grounded) out.worst = Math.max(out.worst, Math.abs(b.p.y - y)); }
      requestAnimationFrame(f);
    }; f();
  }));
  console.log(JSON.stringify({ at, r }));
  assert.ok(!r.crashed && r.i > r.n, `ridden to the end (${r.i} of ${r.n})`); assert.ok(r.high > 0.4, `up on it: ${r.high.toFixed(2)} m over the ground`);
  assert.ok(r.worst < 0.35, `the wheels are on the deck (${r.worst.toFixed(2)} m off)`);
  await p.waitForFunction(() => [...document.querySelectorAll('*')].some((e) => !e.children.length && /Ladder ridden/.test(e.textContent)) || JSON.stringify(localStorage).includes('"ladders":1') || JSON.stringify(localStorage).includes('ladders\\":1'), null, { timeout: 20000 });
  assert.deepEqual(errors, []); await ctx.close();
} finally { await browser.close(); srv.close(); }
