// The hay meadows at Leogang in the real page, on a phone: the park's own file is asked for, the bales lie where the plan says and stop a bike, the
// grass is short there; under snow there is none of it, and a park without meadows never loads the code.
// Run: node tests/browser/hay.smoke.mjs   (SHOT=dir keeps a picture)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium, serve, boot, WHISTLER } from './harness.mjs';

const P = JSON.parse(readFileSync(new URL('../../data/trails/leogang.json', import.meta.url), 'utf8')), LEOGANG = `?at=${P.lat},${P.lon}&n=Leogang&s=leogang`;
const { srv, origin } = await serve(), browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }), errors = [], SHOT = process.env.SHOT;
const ride = async (season, url = LEOGANG) => { const s = await boot(browser, origin, 'portrait', url, errors, { season, renderEvery: SHOT ? 1 : 6 }); return s; };
const laid = (page) => page.waitForFunction(() => { const h = window.__dirtline.world.hay, b = window.__dirtline.bike.p; return h && h.fields.length && !h.work && h.here && Math.hypot(h.here[0] - b.x, h.here[1] - b.z) < 30 && !h.wait; }, null, { timeout: 60000 });
const there = (page) => page.evaluate(() => { const d = window.__dirtline; d.together.h.teleport(1997, 372, 0.44); });
try {
  const { page, ctx } = await ride('summer'); await page.waitForFunction(() => window.__dirtline.world.hay, null, { timeout: 30000 }); await there(page); await laid(page);
  const seen = await page.evaluate(() => {
    const d = window.__dirtline, w = d.world, h = w.hay, b = h.out[0]; if (!b) return { n: 0 }; const y = w.ground(b.x, b.z), p = h.mesh.geometry.attributes.position, off = []; for (let i = 0; i < p.count; i += 5) off.push(p.getY(i) - w.terrain.ground(p.getX(i), p.getZ(i)));
    return { n: h.out.length, in: h.root.children.includes(h.mesh), low: Math.min(...off), high: Math.max(...off), hit: h.hit(b.x, y + 0.5, b.z), past: h.hit(b.x + 4, y + 0.5, b.z + 4), mown: w.mown(b.x, b.z), on: h.out.filter((q) => { const n = w.index.nearest(q.x, q.z, 6, (t) => t.kind !== 'run'); return n && n.dist < n.trail.width / 2 + 0.7; }).length };
  });
  assert.ok(seen.n > 3 && seen.in, JSON.stringify(seen)); assert.ok(seen.low > -0.6 && seen.high < 2.6, `on the ground: ${seen.low} .. ${seen.high}`); assert.match(seen.hit, /^a hay/); assert.equal(seen.past, null); assert.equal(seen.on, 0, 'none on a trail'); assert.ok(seen.mown);
  if (SHOT) { await page.waitForTimeout(3000); await page.screenshot({ path: `${SHOT}/hay.png` }); } await ctx.close();

  const W = await ride('winter'); await W.page.waitForFunction(() => window.__dirtline.world.hay, null, { timeout: 30000 }); await there(W.page); await laid(W.page);
  assert.deepEqual(await W.page.evaluate(() => { const h = window.__dirtline.world.hay; return [h.out.length, h.mesh]; }), [0, null], 'none of it lies out in the snow'); await W.ctx.close();

  const S = await ride('summer', WHISTLER); await S.page.waitForTimeout(4500);
  assert.equal(await S.page.evaluate(() => performance.getEntriesByType('resource').some((r) => /hay\.js|data\/hay/.test(r.name))), false, 'no meadows, no code for them'); await S.ctx.close();
  assert.deepEqual(errors, []); console.log('hay smoke OK', seen.n, seen.low.toFixed(2), seen.high.toFixed(2));
} finally { await browser.close(); srv.close(); }
