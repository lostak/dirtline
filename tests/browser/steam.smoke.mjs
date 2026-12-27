// Rotorua in the real page, on a phone: the vents, springs and geysers are asked for and stand where the map has them, off the trails; a geyser goes
// off by the clock and its water is drawn; every shader compiles; a park without any never loads the code.
// Run: node tests/browser/steam.smoke.mjs   (SHOT=dir keeps a picture)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium, serve, boot, WHISTLER } from './harness.mjs';

const P = JSON.parse(readFileSync(new URL('../../data/trails/rotorua.json', import.meta.url), 'utf8')), ROTORUA = `?at=${P.lat},${P.lon}&n=Rotorua&s=rotorua`;
const { srv, origin } = await serve(), browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }), errors = [], SHOT = process.env.SHOT;
try {
  const { page, ctx } = await boot(browser, origin, 'portrait', ROTORUA, errors, { season: 'summer', renderEvery: SHOT ? 1 : 6 }); await page.waitForFunction(() => window.__dirtline.world.steam, null, { timeout: 30000 });
  await page.evaluate(() => { const d = window.__dirtline, s = d.world.steam; window.__t = 0; s.o.now = () => window.__t; d.together.h.teleport(-1346, 362, 1.72); });
  await page.waitForFunction(() => { const s = window.__dirtline.world.steam; return s.plumes && s.ground && s.out.some((v) => v.kind === 3) && !s.wait; }, null, { timeout: 60000 });
  const seen = await page.evaluate(async () => {
    const d = window.__dirtline, w = d.world, s = w.steam, { geyserAt, geyserIn } = await import('/src/steam.js'), i = s.out.findIndex((v) => v.kind === 3), v = s.out[i], W = () => s.plumes.geometry.attributes.spot.getW(i); while (geyserAt(window.__t, v.id) > 0) window.__t++; s.blow(); const rest = W(); window.__t += geyserIn(window.__t, v.id) + 20; s.blow(); const up = W();
    const on = s.list.filter((q) => { const n = w.index.nearest(q.x, q.z, 6, (t) => t.kind !== 'run'); return n && n.dist < n.trail.width / 2 + 0.6; }).length;
    return { n: s.out.length, all: s.list.length, rest, up, on, y: v.y - w.ground(v.x, v.z), wet: w.wet(v.x, v.z), mesh: s.plumes.visible && s.plumes.geometry.instanceCount };
  });
  assert.ok(seen.all > 100 && seen.n > 3 && seen.mesh === seen.n, JSON.stringify(seen)); assert.equal(seen.rest, 3); assert.ok(seen.up > 3.5 && seen.up < 4, `${seen.up}`); assert.ok(seen.on <= 2, `${seen.on} stand on a trail`); assert.ok(Math.abs(seen.y) < 0.01 && seen.wet);
  await page.waitForTimeout(SHOT ? 4000 : 1200); if (SHOT) await page.screenshot({ path: `${SHOT}/steam.png` }); await ctx.close();
  const S = await boot(browser, origin, 'portrait', WHISTLER, errors, { season: 'summer', renderEvery: 6 }); await S.page.waitForTimeout(4500);
  assert.equal(await S.page.evaluate(() => performance.getEntriesByType('resource').some((r) => /steam\.js|data\/steam/.test(r.name))), false, 'no vents, no code for them'); await S.ctx.close();
  assert.deepEqual(errors, []); console.log('steam smoke OK', seen.n, seen.on);
} finally { await browser.close(); srv.close(); }
