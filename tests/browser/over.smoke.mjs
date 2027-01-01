// Bridges over other trails (src/overpass.js) in the real page, at Winterberg as baked: no tree stands on one, a bike rides through under each and
// over it, and the game's own rider under one is on the ground, in sight of a camera that is under the boards too.
// Run: node tests/browser/over.smoke.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium, serve, boot } from './harness.mjs';

const spot = JSON.parse(await readFile(new URL('../../data/trails/winterberg.json', import.meta.url), 'utf8'));
const { srv, origin } = await serve(), browser = await chromium.launch(), errors = [], renderEvery = process.env.CI ? 8 : 2;
try {
  const { page: p, ctx } = await boot(browser, origin, 'portrait', `?at=${spot.lat.toFixed(5)},${spot.lon.toFixed(5)}&n=Winterberg&s=winterberg`, errors, { renderEvery });
  await p.waitForFunction(() => { const d = window.__dirtline; return !d.ride.hold && !d.paused() && d.world.bridges.overs.length; }, null, { timeout: 60000 }); await p.evaluate(() => { document.getElementById('tutSkip')?.click(); });
  const n = await p.evaluate(() => window.__dirtline.world.bridges.overs.length); assert.ok(n >= 3, `${n} of them`);
  for (let k = 0; k < n; k++) {
    await p.evaluate((k) => { const d = window.__dirtline, o = d.world.bridges.overs[k]; d.together.h.teleport(o.cx, o.cz, 0); }, k);
    await p.waitForFunction((k) => { const d = window.__dirtline, w = d.world, o = w.bridges.overs[k]; return o.y && o.geo && !d.ride.hold && !d.paused() && !w.tileAt?.planting; }, k, { timeout: 60000 }); await p.waitForTimeout(1500);
    const r = await p.evaluate(async (k) => {
      const d = window.__dirtline, w = d.world, B = await import('/src/bike.js'), T = await import('/src/trails.js'), o = w.bridges.overs[k], c = o.over[0], low = w.trails.find((t) => t.id === c.id), out = { name: o.trail, trees: 0 }, base = (q) => w.terrain.base(q.x, q.z), keep = w.bridges.level;
      for (const q of o.path) for (const a of [-1, 0, 1]) if (w.trunkNear(q.x - q.dz * a, q.z + q.dx * a, 0.6)) out.trees++;
      const ride = (pts, under) => { if (base(pts[0]) < base(pts.at(-1))) pts.reverse(); const L = T.polyLen(pts), a = T.pointAt(pts, 0.5), b = B.newBike(a.x, 0, a.z, 0, 'trail'), ev = []; b.assist = true; B.placeBike(w, b, a.x, a.z, Math.atan2(-a.dx, -a.dz)); if (under) { w.level(base(a)); b.p.y = w.height(a.x, a.z); } b.v = { x: a.dx * 5, y: 0, z: a.dz * 5 };
        let far = 0, high = -9, slow = 9; for (let i = 0; i < 120 * 14 && far < L - 1.5; i++) { let m = 1e9, at = far; for (let q = Math.max(0, far - 3); q < far + 5; q += 0.5) { const s = T.pointAt(pts, q), e = Math.hypot(s.x - b.p.x, s.z - b.p.z); if (e < m) { m = e; at = q; } } far = at;
          const s = T.pointAt(pts, Math.min(L, far + 3 + b.speed * 0.4)), er = Math.atan2(-(s.x - b.p.x), -(s.z - b.p.z)) - b.yaw; ev.push(...B.step(w, b, { pedal: b.speed < 6 ? 1 : 0, brake: b.speed > 7.5 ? 0.5 : 0, steer: Math.max(-1, Math.min(1, -Math.atan2(Math.sin(er), Math.cos(er)) * 2.2)), lean: 0 }, 1 / 120).filter((e) => e.type === 'crash').map((e) => e.why)); slow = Math.min(slow, b.speed); if (Math.hypot(b.p.x - c.x, b.p.z - c.z) < 1) high = Math.max(high, b.p.y - base(c)); }
        return { done: far >= L - 1.6, high: +high.toFixed(2), slow: +slow.toFixed(1), ev }; };
      let s = 0, m = 1e9; for (let a = 0; a < low.len; a += 0.5) { const q = T.pointAt(low.pts, a), e = Math.hypot(q.x - c.x, q.z - c.z); if (e < m) { m = e; s = a; } } const pts = []; for (let a = Math.max(0, s - 18); a <= Math.min(low.len, s + 18); a += 1) { const q = T.pointAt(low.pts, a); pts.push({ x: q.x, z: q.z }); }
      out.under = ride(pts, true); out.over = ride(o.path.map((q) => ({ x: q.x, z: q.z })), false); w.level(keep); return out;
    }, k); console.log(JSON.stringify(r));
    assert.equal(r.trees, 0, 'no tree on it'); assert.ok(r.under.done && !r.under.ev.length && r.under.high < 0.6, 'through under it, on the ground'); assert.ok(r.over.done && !r.over.ev.length && r.over.high > 2, 'over it');
  }
  // the game's own rider, held under the boards: on the ground, and the camera comes down under them too
  const at = await p.evaluate(() => { const d = window.__dirtline, w = d.world, o = w.bridges.overs.at(-1), c = o.over[0], t = w.trails.find((q) => q.id === c.id); let m = 1e9, q; for (let i = 0; i + 1 < t.pts.length; i++) { const a = t.pts[i], b = t.pts[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z) || 1, s = Math.max(0, Math.min(L, ((c.x - a.x) * (b.x - a.x) + (c.z - a.z) * (b.z - a.z)) / L)), e = Math.hypot(a.x + (b.x - a.x) * s / L - c.x, a.z + (b.z - a.z) * s / L - c.z); if (e < m) { m = e; q = [(b.x - a.x) / L, (b.z - a.z) / L]; } }
    const yaw = Math.atan2(-q[0], -q[1]), g = w.terrain.base(c.x, c.z); d.together.h.teleport(c.x, c.z, yaw); w.level(g); d.bike.p.y = g; window.__hold = { x: c.x, z: c.z, g, deck: o.y[Math.round(c.s / o.L * (o.path.length - 1))] }; window.__n = 0; const hold = () => { const b = d.bike; b.p.x = window.__hold.x; b.p.z = window.__hold.z; b.v.x = b.v.z = 0; b.yaw = yaw; if (!window.__n++) b.p.y = g; if (window.__n < 1e5) requestAnimationFrame(hold); }; hold(); return window.__hold; });
  await p.waitForFunction(() => window.__n > 90, null, { timeout: 60000 });
  const s = await p.evaluate(() => { const d = window.__dirtline; return { bike: d.bike.p.y - window.__hold.g, cam: d.camera.position.y - window.__hold.g, deck: window.__hold.deck - window.__hold.g, far: Math.hypot(d.camera.position.x - window.__hold.x, d.camera.position.z - window.__hold.z) }; }); console.log(JSON.stringify(s));
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  assert.ok(Math.abs(s.bike) < 0.5, 'they stand on the ground, not on the boards'); assert.ok(1.2 + (s.cam - 1.2) * 1.5 / s.far < s.deck - 0.3, `the boards are not in the way of the camera: ${s.cam}`);
  // rolling on, the camera passes there itself: it goes down under them
  const low = await p.evaluate(() => new Promise((ok) => { const d = window.__dirtline, h = window.__hold, x0 = h.x, z0 = h.z; let a = 0, top = -9; const f = () => { a += 0.1; const b = d.bike; h.x = x0 - Math.sin(b.yaw) * a; h.z = z0 - Math.cos(b.yaw) * a; const c = d.camera.position; if (Math.hypot(c.x - x0, c.z - z0) < 0.8) top = Math.max(top, c.y - h.g); if (a > 9) return ok(top); requestAnimationFrame(f); }; f(); }));
  console.log('under the boards the camera is', low.toFixed(2), 'm up'); assert.ok(low > 0.4 && low < s.deck - 0.3, `${low}`);
  assert.deepEqual(errors, []); await ctx.close();
} finally { await browser.close(); srv.close(); }
