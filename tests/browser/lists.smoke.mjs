// Lists on a phone, upright and held sideways: the mountains begin on the first screen and can be had by part of the world; sideways the
// trails and the trophies stand beside their controls, several at a time. Run: node tests/browser/lists.smoke.mjs
import assert from 'node:assert/strict';
import { chromium, serve, boot, bootPicker, WHISTLER } from './harness.mjs';
import { FEATURED } from '../../src/spots.js';
import { AREAS, areaOf } from '../../src/areas.js';

const { srv, origin } = await serve(), browser = await chromium.launch(), errors = [];
// how many of these are on screen in full inside their own list
const whole = (p, list, row) => p.evaluate(([list, row]) => { const L = document.querySelector(list).getBoundingClientRect(), top = Math.max(L.top, 0), end = Math.min(L.bottom, innerHeight); return [...document.querySelectorAll(row)].filter((e) => { const r = e.getBoundingClientRect(); return r.height > 1 && r.top >= top - 0.5 && r.bottom <= end + 0.5; }).length; }, [list, row]);
try {
  for (const view of ['portrait', 'landscape']) {
    const { page: p, ctx } = await bootPicker(browser, origin, view, '', errors, { today: '2027-01-02' }); await p.waitForSelector('#list .area');
    assert.deepEqual(await p.evaluate(() => ['#dailyGo', '#dailyCal', '#list .areas button', '#list .area'].flatMap((s) => window.__probe(s).map((b) => `${s}: ${b}`))), [], view);
    assert.equal(await p.locator('#list .card').count(), FEATURED.length); assert.equal(await p.textContent('#list .areas button'), `All ${FEATURED.length}`);
    // the cup and the season are a swipe away, each in full
    for (const s of ['#cupGo', '[data-season="go"]']) { await p.evaluate((s) => document.querySelector(`#list ${s}`).scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'instant' }), s); await p.waitForTimeout(400); assert.deepEqual(await p.evaluate((s) => window.__probe(`#list ${s}`), s), [], `${view}: ${s}`); }
    // from far down the list to one part of the world: its first mountain is at the top, and only its own are listed
    for (const id of ['alps', 'south']) {
      const want = FEATURED.filter((s) => areaOf(s).id === id).map((s) => s.name).sort();
      await p.evaluate(() => { const L = document.getElementById('list'); L.scrollTop = L.scrollHeight; }); await p.evaluate((id) => document.querySelector(`[data-area="${id}"]`).scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'instant' }), id);
      await p.tap(`[data-area="${id}"]`); assert.deepEqual((await p.locator('#list .card b').allTextContents()).sort(), want, id); assert.equal(await p.textContent('#list .area'), AREAS.find((a) => a.id === id).name + want.length);
      assert.deepEqual(await p.evaluate((id) => [`[data-area="${id}"]`, '#list .area', '#list .card'].flatMap((s) => window.__probe(s).map((b) => `${s}: ${b}`)), id), [], `${view}, ${id}`);
    }
    // the card that is pressed is the mountain that is shown
    const name = await p.textContent('#list .card b'); await p.tap('#list .card'); await p.waitForFunction((n) => (document.getElementById('place') || document.body).textContent.includes(n), name); await ctx.close();
  }
  const { page: p, ctx } = await boot(browser, origin, 'landscape', WHISTLER, errors, { renderEvery: 8 }); await p.evaluate(() => document.getElementById('tutSkip')?.click());
  await p.tap('#bTrails'); await p.waitForSelector('#trailList .trow'); await p.waitForTimeout(500); const t = await whole(p, '#trails', '#trailList .trow'); assert.ok(t >= 4, `${t} trails at a time`);
  await p.tap('#trails [data-close]'); await p.tap('#bProf'); await p.waitForSelector('#profBody .ach'); await p.waitForTimeout(500); const a = await whole(p, '#prof', '#profBody .ach'); assert.ok(a >= 2, `${a} trophies at a time`);
  console.log(`${t} trails and ${a} trophies at a time, held sideways`); assert.deepEqual(errors, []); await ctx.close();
} finally { await browser.close(); srv.close(); }
