// The golf course at Whistler in the real page, on a phone: the park's own file is asked for and laid out where you ride, nothing grows on it, a
// bunker stops a bike, a parked cart is something to run into; under snow there is none of it, and a park without a course never loads the code.
// Run: node tests/browser/golf.smoke.mjs   (SHOT=dir keeps a picture)
import assert from 'node:assert/strict';
import { chromium, serve, boot, WHISTLER } from './harness.mjs';

const { srv, origin } = await serve(), browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }), errors = [], SHOT = process.env.SHOT;
const ride = async (season, url = WHISTLER) => { const asked = [], s = await boot(browser, origin, 'portrait', url, errors, { season, renderEvery: SHOT ? 1 : 6 }); s.page.on('request', (r) => asked.push(r.url())); return s; };
const laid = (page) => page.waitForFunction(() => { const g = window.__dirtline.world.golf; return g && g.course && !g.work && g.here && Math.hypot(g.here[0] - window.__dirtline.bike.p.x, g.here[1] - window.__dirtline.bike.p.z) < 45 && !g.wait; }, null, { timeout: 60000 });
try {
  const { page, ctx } = await ride('summer'); await page.waitForFunction(() => window.__dirtline.world.golf, null, { timeout: 30000 });
  // to a bunker by a green: standing just before it, looking over it
  const at = await page.evaluate(() => {
    const d = window.__dirtline, c = d.world.golf.course, mid = (p) => [(p.box[0] + p.box[2]) / 2, (p.box[1] + p.box[3]) / 2], G = c.parts.filter((p) => p.kind === 2);
    for (const b of c.parts.filter((p) => p.kind === 3)) { const [x, z] = mid(b), w = Math.min(b.box[2] - b.box[0], b.box[3] - b.box[1]); if (w < 7 || c.at(x, z, -2) !== 3 || !G.some((g) => Math.hypot(mid(g)[0] - x, mid(g)[1] - z) < 40)) continue; d.together.h.teleport(x, z + 12, 0); return { x, z }; } return null;
  });
  assert.ok(at, 'a bunker by a green'); await laid(page);
  const seen = await page.evaluate(({ x, z }) => {
    const d = window.__dirtline, w = d.world, m = w.golf.meshes, turf = m.find((o) => o.name === 'golf'), flags = m.find((o) => o.name === 'golf-flags'), p = turf.geometry.attributes.position, off = []; for (let i = 0; i < p.count; i += 7) off.push(p.getY(i) - w.terrain.ground(p.getX(i), p.getZ(i)));
    let grown = 0; const g = w.golf.course; for (const c of d.grass ? d.grass.chunks.values() : []) for (let i = 0; i < c.n; i++) if (g.at(c.mat[i * 16 + 12], c.mat[i * 16 + 14], -0.2) >= 0) grown++;
    return { n: p.count, off: [Math.min(...off), Math.max(...off)], flags: flags.geometry.attributes.position.count, sand: w.surface(x, z), beside: w.surface(x, z + 60), wet: w.wet(x, z), grown, lift: turf.renderOrder };
  }, at);
  assert.ok(seen.n > 200 && seen.flags > 50, JSON.stringify(seen)); assert.ok(seen.off[0] > 0 && seen.off[1] < 0.2, `just over the ground: ${seen.off}`); assert.ok(seen.sand.sand && seen.sand.roll > 0.1 && seen.wet); assert.equal(seen.grown, 0, 'no tuft on it');
  if (SHOT) { await page.waitForTimeout(3000); await page.screenshot({ path: `${SHOT}/golf.png` }); }
  // a cart: you can't ride through one
  const cart = await page.evaluate(() => { const g = window.__dirtline.world.golf, p = g.course.parts.find((q) => q.cart); if (!p) return null; const y = window.__dirtline.world.ground(p.cart.x, p.cart.z); return [g.hit(p.cart.x, y + 0.5, p.cart.z), g.hit(p.cart.x + 6, y + 0.5, p.cart.z), g.hit(p.cart.x, y + 4, p.cart.z)]; });
  if (cart) assert.deepEqual(cart, ['a golf cart', null, null]); await ctx.close();

  const W = await ride('winter'); await W.page.waitForFunction(() => window.__dirtline.world.golf, null, { timeout: 30000 }); await W.page.evaluate(({ x, z }) => window.__dirtline.together.h.teleport(x, z + 12, 0), at); await laid(W.page);
  const snow = await W.page.evaluate(({ x, z }) => { const w = window.__dirtline.world; return [w.golf.meshes.length, !!w.surface(x, z).sand]; }, at); assert.deepEqual(snow, [0, false], 'all of it is under the snow'); await W.ctx.close();
  assert.deepEqual(errors, []); console.log('golf smoke OK', JSON.stringify(seen.off), seen.n);
} finally { await browser.close(); srv.close(); }
