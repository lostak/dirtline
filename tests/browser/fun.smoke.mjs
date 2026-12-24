// Fun maps (src/funmaps.js) in the real page, on a phone: the Fun maps tab lists all of them, a tap on one goes straight into
// a ride on its own trail, the bike rolls off, the trail list has every trail and the lift, and nothing about the place is
// asked of a map server (offline it all still works). Then the forest and the desert map: trees on one, none on the other.
// Run: node tests/browser/fun.smoke.mjs
import assert from 'node:assert/strict';
import { chromium, serve, bootPicker, boot, rolled } from './harness.mjs';
import { FUN, funArea } from '../../src/funmaps.js';

const { srv, origin } = await serve(), browser = await chromium.launch(), errors = [], renderEvery = process.env.CI ? 8 : 2;
try {
  const { page, ctx } = await bootPicker(browser, origin, 'portrait', '', errors, { renderEvery });
  await page.locator('#rail [data-tab="fun"]').click();
  assert.deepEqual(await page.locator('#list .card b').allTextContents(), FUN.map((m) => m.name));
  assert.deepEqual(await page.evaluate(() => window.__probe('#rail [data-tab="fun"]')), []);
  const asked = []; page.on('request', (r) => { if (!r.url().startsWith(origin) && !/^(blob|data):/.test(r.url())) asked.push(r.url()); });
  await page.locator('#list .card').first().click();
  await page.waitForFunction(() => window.__dirtline.mode === 'ride' && !document.getElementById('hud').classList.contains('hide'), null, { timeout: 90000 });
  const st = await page.evaluate(() => { const r = window.__dirtline.ride; return { place: r.place.name, trail: r.run && r.run.route.name, names: r.listed.map((x) => x.name).sort(), lifts: r.lifts.length, p: { ...window.__dirtline.bike.p }, url: location.search }; });
  const want = funArea(FUN[0]).elements.filter((e) => !e.tags.aerialway).map((e) => e.tags.name).sort();
  assert.equal(st.place, FUN[0].name); assert.equal(st.trail, FUN[0].trail); assert.deepEqual(st.names, want); assert.equal(st.lifts, 1);
  assert.equal(new URLSearchParams(st.url).get('s'), FUN[0].id, 'the link brings a friend to the same map');
  await page.keyboard.down('KeyW'); await rolled(page, st.p, 6); await page.keyboard.up('KeyW');
  assert.deepEqual(asked.filter((u) => /terrarium|openfreemap|overpass|World_Imagery|eox/.test(u)), [], 'its ground, map and photos are not downloaded');
  await ctx.close();
  for (const [id, trees] of [['fun-corkscrew', true], ['fun-sidewinder', false]]) {
    const m = FUN.find((x) => x.id === id), b = await boot(browser, origin, 'desktop', `?at=${m.lat.toFixed(5)},${m.lon.toFixed(5)}&n=${encodeURIComponent(m.name)}&s=${m.id}`, errors, { renderEvery });
    const cover = await b.page.waitForFunction(() => { const t = [...window.__dirtline.world.tiles.values()].filter((x) => x.ring === 0 && x.canopy); return t.length && { share: t[0].canopy.reduce((s, v) => s + v, 0) / t[0].canopy.length / 255 }; }, null, { timeout: 60000 }).then((h) => h.jsonValue());
    assert.ok(trees ? cover.share > 0.3 : cover.share < 0.01, `${id}: ${cover.share} forest`);
    assert.equal(await b.page.evaluate(() => window.__dirtline.ride.run.route.name), m.trail, 'the map starts on its own trail'); await b.ctx.close();
  }
  assert.deepEqual(errors, []); console.log('fun smoke ok', JSON.stringify({ trail: st.trail, trails: st.names.length }));
} finally { await browser.close(); srv.close(); }
