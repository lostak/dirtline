// What an open panel leaves to be pressed, on a desktop: the whole row of buttons over the ride, each of them doing its thing with any panel
// open, and the map's zoom buttons beside the Daily. (On a phone a panel is a sheet, with a row of its own: tests/browser/phone.smoke.mjs)
// Run: node tests/browser/panels.smoke.mjs
import assert from 'node:assert/strict';
import { chromium, serve, boot, WHISTLER } from './harness.mjs';

const { srv, origin } = await serve(), browser = await chromium.launch(), errors = [];
try {
  const { page: p, ctx } = await boot(browser, origin, 'desktop', WHISTLER, errors, { renderEvery: 8 });
  await p.waitForFunction(() => { const d = window.__dirtline; return d && d.ride && !d.ride.hold; }, null, { timeout: 60000 }); await p.evaluate(() => document.getElementById('tutSkip')?.click());
  const row = () => p.evaluate(() => [...document.querySelectorAll('#hudTR button')].filter((b) => window.__shown(b)).map((b) => [b.id, window.__probe(b)])), open = () => p.evaluate(() => [...document.querySelectorAll('.panel:not(.hide)')].map((e) => e.id));
  for (const [button, panel] of [['bTrails', 'trails'], ['bProf', 'prof'], ['bSettings', 'settings']]) {
    await p.click(`#${button}`); assert.deepEqual(await open(), [panel], 'this one, and only this one'); await p.waitForTimeout(300);
    const r = await row(); assert.ok(r.length >= 6, `${r.length} buttons`); for (const [id, bad] of r) assert.deepEqual(bad, [], `${panel} open: ${id}`);
    assert.deepEqual(await p.evaluate((id) => window.__probe(document.querySelector(`#${id} [data-close]`)), panel), [], `${panel}: its own way out`);
  }
  // pressed with a panel open: a second press closes it, the camera changes, the replay takes its place
  await p.click('#bSettings'); assert.deepEqual(await open(), []); await p.click('#bProf'); await p.click('#bCam'); await p.click('#bReplay'); await p.waitForTimeout(500); assert.deepEqual(await open(), [], 'no panel over the replay');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300); await p.click('#bProf'); await p.click('#bExit'); await p.waitForSelector('#rail:not(.hide)'); assert.deepEqual(await open(), [], 'nor over the map');
  const zoom = '#map .maplibregl-ctrl-zoom-in'; await p.waitForSelector(zoom, { timeout: 30000 });
  await p.waitForSelector('#dailyCal', { timeout: 30000 }); await p.click('#dailyCal');
  await p.waitForTimeout(600); assert.deepEqual(await open(), ['dailyp']); for (const c of ['in', 'out']) assert.deepEqual(await p.evaluate((c) => window.__probe(`#map .maplibregl-ctrl-zoom-${c}`), c), [], `zoom ${c}`);
  await p.click(zoom); await p.click('#dailyp [data-close]'); await p.waitForTimeout(400); assert.deepEqual(await p.evaluate((z) => window.__probe(z), zoom), []);
  assert.deepEqual(errors, []); await ctx.close();
} finally { await browser.close(); srv.close(); }
