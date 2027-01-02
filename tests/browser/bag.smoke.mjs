// The air bag (src/airbag.js) in the real page, on a phone's screen: put up from the list of tricks, ridden with the keys, landed on, fallen into, and taken down.
// Run: node tests/browser/bag.smoke.mjs
import assert from 'node:assert/strict';
import { chromium, serve, boot, WHISTLER, HILL } from './harness.mjs';

HILL.fall = 1.15; HILL.top = 4000; const { srv, origin } = await serve(), browser = await chromium.launch(), errors = [], renderEvery = process.env.CI ? 8 : 2;
try {
  const { page: p, ctx } = await boot(browser, origin, 'portrait', WHISTLER, errors, { renderEvery }); await p.waitForFunction(() => { const d = window.__dirtline; return !d.ride.hold && !d.paused() && d.world.terrain.tiles.size > 3; }, null, { timeout: 60000 });
  await p.evaluate(() => { document.getElementById('tutSkip')?.click(); document.getElementById('bProf').click(); document.querySelector('#profTabs [data-k="tricks"]').click(); }); await p.click('[data-practise]');
  await p.waitForFunction(() => { const d = window.__dirtline; return d.bags.look && d.bags.look.at.size === 1 && !d.ride.hold; }, null, { timeout: 45000 });
  const put = await p.evaluate(() => { const d = window.__dirtline, B = d.bags.all[0], b = d.bike.p, a = (b.x - B.x) * B.d[0] + (b.z - B.z) * B.d[1], c = []; for (let s = -B.run; s < 38; s += 2) { const x = B.x + B.d[0] * s, z = B.z + B.d[1] * s, y = d.world.ground(x, z); if (d.world.treeHit(x, y + 0.6, z) || d.world.water.wet(x, z)) c.push(s); } return { run: B.run, a, c, panel: document.getElementById('prof')?.classList.contains('hide') }; }); console.log(JSON.stringify(put)); assert.deepEqual(put.c, [], 'nothing stands in the way'); assert.ok(put.a < -put.run + 4, 'you stand at its start');
  // from a few metres before the kicker with the speed the run-up gives; lean: what is held in the air
  const ride = (code) => p.evaluate((code) => new Promise((ok) => {
    const d = window.__dirtline, B = d.bags.all[0], b = d.bike, out = { air: 0, dent: 0, frames: 0, sunk: false }, key = (t) => window.dispatchEvent(new KeyboardEvent(t, { code, key: code[3].toLowerCase(), bubbles: true })); d.together.h.teleport(B.x - B.d[0] * 5, B.z - B.d[1] * 5, B.yaw); let st = 0, down = false;
    const go = () => {
      const s = (b.p.x - B.x) * B.d[0] + (b.p.z - B.z) * B.d[1]; if (st === 0) { b.v.x = B.d[0] * 11; b.v.z = B.d[1] * 11; st = 1; }
      if (b.air && st < 3) { out.air = Math.max(out.air, b.air.t); if (code && !down) { key('keydown'); down = true; } st = 2; } else if (st === 2) { st = 3; if (down) key('keyup'); out.at = s; out.sunk = b.crashed > 0; out.said = [...document.querySelectorAll('#hud *')].map((e) => e.children.length ? '' : e.textContent).find((t) => /short|too far|too high|too low/.test(t)) || ''; }
      if (st === 3) { out.dent = Math.max(out.dent, d.bags.dents.length ? d.bags.dents[0].d : 0); out.said ||= [...document.querySelectorAll('small, span, div')].map((e) => (e.children.length ? '' : e.textContent)).find((t) => /° (short|too)/.test(t)) || ''; }
      if (++out.frames > 3000 || (st === 3 && s > 37 && !b.crashed)) return ok({ ...out, s, crashed: b.crashed > 0 }); requestAnimationFrame(go);
    }; go();
  }), code);
  const clean = await ride(''); console.log(JSON.stringify({ clean })); assert.ok(clean.air > 1 && clean.at > 9 && clean.at < 32 && !clean.sunk && clean.dent > 0.3 && clean.s > 37, JSON.stringify(clean));
  const fell = await ride('KeyA'); console.log(JSON.stringify({ fell })); assert.ok(fell.sunk && fell.dent > 0.3 && !fell.crashed && fell.s > 37, JSON.stringify(fell)); assert.match(fell.said, /^Spin \d+° (short|too far)/);
  await p.evaluate(() => window.__dirtline.bagUp(true)); await p.waitForFunction(() => { const d = window.__dirtline; return !d.bags.all.length && !d.bags.look.at.size; }, null, { timeout: 10000 });
  assert.deepEqual(errors, []); await ctx.close(); console.log('bag smoke OK');
} finally { await browser.close(); srv.close(); }
